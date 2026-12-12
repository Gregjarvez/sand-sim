import { sceneCommonGlsl, sharedGlsl } from './geometry';

// Renders the simulated height field with a 3-scale advected 3D micro-grain
// quartz surface, the walnut tray, and the brass rake.
export const fragmentShader = `
precision highp float;
varying vec2 uv;
uniform vec2 resolution;
uniform float angle;
uniform float rakeOffset;
uniform float direction;
uniform float blade;
uniform float poreMode;
uniform sampler2D sand;
uniform sampler2D grainField;
${sharedGlsl}
${sceneCommonGlsl}

// One layer of anisotropic, sub-angular 3D sand grains.
// Returns:
//   xy  grain dome gradient (for 3D normal perturbation)
//   z   pore clearance (0 at deep crevice between grains, ~0.5+ on grain crown)
//   w   mineral species id in [0, 1)
// Also outputs per-grain tint variation, relative crown height, and grain ID.
struct GrainSample {
  vec2 grad;
  float edge;
  float dome;
  float species;
  float tint;
  float crownH;
  float shadow;
  vec2 id;
};

GrainSample sampleGrainLayer(vec2 p, float period) {
  vec2 cell=floor(p), local=fract(p);
  float nearest=8.0, second=8.0;
  vec2 bestOffset=vec2(0.0), bestId=vec2(0.0);
  float bestCrown=0.5, lightNeighborCrown=0.5;
  // Light direction in 2D grain plane (points toward the key light).
  const vec2 LIGHT2D=normalize(vec2(-0.48,-0.38));

  for(int y=-1;y<=1;y++) {
    for(int x=-1;x<=1;x++) {
      vec2 neighbor=vec2(float(x),float(y));
      vec2 id=mod(cell+neighbor,period);
      vec2 jitter=vec2(hash(id+1.7),hash(id+37.2));
      vec2 center=0.14+0.72*jitter;
      vec2 delta=local-neighbor-center;
      // Subtle per-grain anisotropy & rotation for natural sub-angular crystals.
      float rot=hash(id+63.4)*6.28318;
      float c=cos(rot), s=sin(rot);
      vec2 rDelta=vec2(c*delta.x+s*delta.y,-s*delta.x+c*delta.y);
      float asp=mix(0.76,1.0,hash(id+81.9));
      vec2 warped=vec2(rDelta.x,rDelta.y/asp);
      float d=dot(warped,warped);
      float crown=0.35+0.65*hash(id+19.3);
      if(d<nearest) {
        second=nearest;
        nearest=d;
        bestOffset=delta;
        bestId=id;
        bestCrown=crown;
      } else if(d<second) {
        second=d;
      }
      // Track tallest neighbor on the sunlit side for inter-grain micro-shadowing.
      vec2 toNeighbor=neighbor+center-local;
      float towardLight=dot(toNeighbor,LIGHT2D);
      if(towardLight>0.15 && towardLight<1.05 && dot(toNeighbor,toNeighbor)<1.15) {
        lightNeighborCrown=max(lightNeighborCrown,crown*(1.0-abs(dot(toNeighbor,vec2(-LIGHT2D.y,LIGHT2D.x)))*0.7));
      }
    }
  }

  float r1=sqrt(nearest);
  float r2=sqrt(second);
  float edge=clamp(r2-r1,0.0,0.85);
  // Steep convex grain dome dropping sharply into dark inter-grain crevices.
  float dome=smoothstep(0.0,0.22,edge)*sqrt(max(0.02,1.0-min(nearest*2.2,0.96)));
  // Directional micro-shadowing: crisp dark crevice on the shadow side of each
  // grain and behind taller neighbors toward the key light.
  float selfSide=dot(bestOffset,LIGHT2D);
  float neighborOcc=smoothstep(0.02,0.42,lightNeighborCrown-bestCrown+0.12)*smoothstep(0.32,0.0,edge);
  float microSh=clamp(1.0-neighborOcc*0.44-smoothstep(0.05,0.40,-selfSide)*(1.0-dome)*0.28,0.50,1.0);

  GrainSample gs;
  gs.grad=bestOffset*(1.40+0.55*(1.0-dome));
  gs.edge=edge;
  gs.dome=dome;
  gs.species=hash(bestId+91.7);
  gs.tint=hash(bestId+47.1);
  gs.crownH=bestCrown;
  gs.shadow=microSh;
  gs.id=bestId;
  return gs;
}

// Crisp 3-scale sand grain evaluation (fine pore grit + primary medium quartz
// grains + segregated coarse hero grains) that stays distinctly granular even
// at 1x desktop/mobile resolutions instead of blurring into paste.
struct SandMaterial {
  vec2 normalDelta;
  vec3 albedo;
  float translucency;
  float poreAO;
  float microShadow;
  float domeHeight;
  float glint;
};

float facetGlint(GrainSample gs, vec3 n, vec3 halfway, float footprint) {
  float isCrystal=gs.species>0.88 ? 1.0 : (gs.species<0.024 ? 0.5 : 0.0);
  if(isCrystal<=0.0) return 0.0;
  vec2 tilt=(vec2(hash(gs.id+5.3),hash(gs.id+71.9))-0.5)*0.74;
  vec3 facet=normalize(n+vec3(tilt.x,0.08,tilt.y));
  float body=smoothstep(0.16,0.55,gs.dome);
  float spec=pow(max(dot(facet,halfway),0.0),140.0);
  float aaFade=1.0-smoothstep(1.4,3.0,footprint);
  return isCrystal*spec*body*aaFade;
}

SandMaterial evaluateSandBed(
  vec2 pWorld, vec2 pAdv, vec3 baseN, vec3 halfway,
  float footprint, float loose, float coarseness, float agitation
) {
  // Primary dry quartz grains (~0.85 mm): single crisp sample per pixel preserves
  // sharp individual grain boundaries and mineral color diversity without smearing.
  GrainSample med=sampleGrainLayer(pAdv*165.0,56.0);
  vec3 medAlbedo=mineralAlbedo(med.species,med.tint,pWorld);
  float medTrans=mineralTranslucency(med.species);

  // Coarse hero bed grains (~1.35 mm): always present across dry sand and further
  // enriched in troughs & raked slopes by kinetic sieving.
  GrainSample coarse=sampleGrainLayer(pAdv*98.0+vec2(11.3,7.1),36.0);
  float coarsePresence=mix(0.24,0.52,clamp(coarseness*0.7+loose*0.3,0.0,1.0));
  float coarsePick=step(1.0-coarsePresence,hash(coarse.id+12.9));
  float coarseMask=coarsePick*smoothstep(0.10,0.40,coarse.dome)*smoothstep(0.03,0.14,coarse.edge);
  vec3 coarseAlbedo=mineralAlbedo(coarse.species,coarse.tint,pWorld);
  float coarseTrans=mineralTranslucency(coarse.species);

  // Fine interstitial grit (~0.35 mm) sitting inside crevices between primary grains.
  float poreMask=1.0-smoothstep(0.02,0.20,med.edge);
  float fineNoise=noise(pAdv*340.0+vec2(3.7,19.2));
  vec3 fineAlbedo=mineralAlbedo(0.28+0.52*fineNoise,fineNoise,pWorld)*0.86;

  // Blend coarse -> medium -> fine pore matrix cleanly.
  vec3 albedo=mix(medAlbedo,fineAlbedo,poreMask*0.42);
  albedo=mix(albedo,coarseAlbedo,coarseMask*0.86);
  float trans=mix(medTrans,coarseTrans,coarseMask*0.85);
  vec2 grad=mix(med.grad,coarse.grad*1.12,coarseMask*0.85);
  float edge=mix(med.edge,coarse.edge,coarseMask*0.85);
  float dome=mix(med.dome,coarse.dome,coarseMask*0.85);
  float microSh=mix(med.shadow,coarse.shadow,coarseMask*0.85);

  // Only fade toward matte average when truly subpixel (very tiny canvases).
  float subpx=smoothstep(1.8,3.8,footprint);
  vec3 matteAvg=mineralAlbedo(0.55,0.5,pWorld);
  albedo=mix(albedo,matteAvg,subpx*0.55);
  grad*=1.0-subpx*0.7;
  microSh=mix(microSh,0.92,subpx);

  // Deep inter-grain pore crevices make dry sand read as discrete particles, not paste.
  float poreDepth=mix(0.28,0.44,clamp(loose*0.8+agitation*0.25,0.0,1.0));
  float poreAO=mix(1.0-poreDepth,1.0,smoothstep(0.015,0.22,edge));

  float gMed=facetGlint(med,baseN,halfway,footprint);
  float gCoarse=coarseMask*facetGlint(coarse,baseN,halfway,footprint*0.60)*1.20;

  SandMaterial mat;
  mat.normalDelta=grad;
  mat.albedo=albedo;
  mat.translucency=trans;
  mat.poreAO=poreAO;
  mat.microShadow=microSh;
  mat.domeHeight=dome;
  mat.glint=gMed+gCoarse;
  return mat;
}

// Bilinear filtering is linear, so the split 16-bit height interpolates exactly.
float heightAt(vec2 p) {
  vec4 s=texture2D(sand,p*0.5+0.5);
  return (s.r*65280.0+s.g*255.0-ZERO)*HEIGHT_UNIT;
}
float sandShadow(vec3 p, float grainRelief) {
  float shade=1.0;
  // Slightly perturb starting height by grain dome height so ridge shadow edges
  // break up organically at the grain scale instead of razor-smooth CG curves.
  vec3 startP=p+vec3(0.0,(grainRelief-0.45)*0.00075,0.0);
  for(int i=1;i<=14;i++) {
    float fi=float(i);
    vec3 sampleP=startP+LIGHT*(fi*0.0046);
    float clearance=sampleP.y-heightAt(sampleP.xz);
    float penumbra=0.0022+fi*0.00022;
    shade=min(shade,smoothstep(-0.0014,penumbra,clearance));
  }
  return shade;
}
// Height above (+) or below (-) the surrounding bed: troughs see less fill
// light and receive more warm multi-bounce light reflected between grains.
float localRelief(vec2 p, float h) {
  float a=2.5*CELL, b=6.0*CELL;
  float around=heightAt(p+vec2(a,0))+heightAt(p-vec2(a,0))+heightAt(p+vec2(0,a))+heightAt(p-vec2(0,a))
    +heightAt(p+vec2(b,b))+heightAt(p-vec2(b,b))+heightAt(p+vec2(b,-b))+heightAt(p-vec2(b,-b));
  return h-around*0.125;
}
vec2 microSlope(vec2 p) {
  const float E=0.002;
  float c=noise(p*118.0);
  return vec2(noise((p+vec2(E,0))*118.0)-c,noise((p+vec2(0,E))*118.0)-c)*(0.00065/E);
}
vec2 objects(vec3 p) {
  return sceneObjects(p,angle,rakeOffset,blade);
}
vec3 objectNormal(vec3 p) {
  vec2 e=vec2(0.0006,0);
  return normalize(vec3(objects(p+e.xyy).x-objects(p-e.xyy).x,
    objects(p+e.yxy).x-objects(p-e.yxy).x,
    objects(p+e.yyx).x-objects(p-e.yyx).x));
}
float shadow(vec3 p) {
  float result=1.0, t=0.012;
  for(int i=0;i<20;i++) {
    float d=objects(p+LIGHT*t).x;
    result=min(result,14.0*d/t);
    t+=clamp(d,0.008,0.065);
    if(result<0.02 || t>0.5) break;
  }
  return clamp(result,0.0,1.0);
}

void main() {
  vec2 screen=(uv-0.5)*2.0;
  screen.x*=resolution.x/resolution.y;
  // Orthographic product-photography camera, tilted to expose the wooden rim.
  vec3 ray=vec3(0,-0.80,-0.60);
  vec3 view=-ray;
  vec3 halfway=normalize(LIGHT+view);
  vec3 origin=vec3(screen.x*1.04,2.8+screen.y*1.04*0.60,2.10-screen.y*1.04*0.80);
  float floorT=(-0.145-origin.y)/ray.y;
  vec3 floorP=origin+ray*floorT;
  float contact=exp(-pow(length((floorP.xz-vec2(0.035,0.065))/vec2(1.04,1.01)),8.0)*1.6);
  float ambient=exp(-dot(floorP.xz-vec2(0.1,0.13),floorP.xz-vec2(0.1,0.13))*1.5);
  vec3 color=pow(vec3(0.949,0.937,0.910),vec3(2.2))*(1.0-contact*0.23-ambient*0.10);

  float sandT=-origin.y/ray.y;
  vec3 sandP=origin+ray*sandT;
  bool onSand=length(sandP.xz)<0.975;
  if(onSand) {
    // Find the first surface crossing, then refine it, so banks hide what lies behind them.
    float topT=(0.05-origin.y)/ray.y;
    float stepT=0.075/(-ray.y*40.0);
    float lowT=topT;
    float highT=topT;
    for(int i=1;i<=40;i++) {
      highT=topT+float(i)*stepT;
      vec3 sampleP=origin+ray*highT;
      if(sampleP.y<=heightAt(sampleP.xz)) break;
      lowT=highT;
    }
    for(int i=0;i<6;i++) {
      float midT=(lowT+highT)*0.5;
      vec3 sampleP=origin+ray*midT;
      if(sampleP.y>heightAt(sampleP.xz)) lowT=midT;
      else highT=midT;
    }
    sandT=(lowT+highT)*0.5;
    sandP=origin+ray*sandT;
    vec2 p=sandP.xz;
    float h=heightAt(p);
    // Smooth macro normal from central height differences.
    vec3 macroN=normalize(vec3(heightAt(p-vec2(CELL,0))-heightAt(p+vec2(CELL,0)),
      2.0*CELL,heightAt(p-vec2(0,CELL))-heightAt(p+vec2(0,CELL))));
    float loose=texture2D(sand,p*0.5+0.5).b;
    vec4 gField=texture2D(grainField,p*0.5+0.5);
    // Bounded elastic shear displacement (~1 grain diameter) avoids coordinate folding on steep ridges.
    vec2 advDisp=(gField.rg-0.5)*2.0*0.0045;
    float coarseness=gField.b;
    float agitation=gField.a;

    float relief=localRelief(p,h);
    float cavity=smoothstep(0.0,0.0042,-relief);
    float crest=smoothstep(0.0005,0.0045,relief);

    // Advect grain-space coordinate with simulated sand transport (plowing + avalanches).
    vec2 pAdv=p-advDisp;

    // Raked sand is looser and subtly lumpier at the 5-10 grain cluster scale.
    vec2 micro=microSlope(pAdv)*mix(0.50,1.35,loose);
    vec3 baseN=normalize(macroN-vec3(micro.x,0.0,micro.y));

    float footprint=2.08/resolution.y*165.0/max(baseN.y,0.35);
    SandMaterial mat=evaluateSandBed(p,pAdv,baseN,halfway,footprint,loose,coarseness,agitation);

    // Grains in the active berm pushed right in front of the blade/teeth travel with the tool.
    vec2 q=rakeSpace(p,angle);
    q.x-=rakeOffset;
    float tooth=clamp(floor((abs(q.x)-INNER_TOOTH)/TOOTH_SPACING+0.5),0.0,TEETH-1.0);
    float across=blade>0.5 ? max(max(BLADE_INNER-abs(q.x),abs(q.x)-BLADE_OUTER),0.0)
      : abs(q.x)-INNER_TOOTH-tooth*TOOTH_SPACING;
    float reach=blade>0.5 ? 0.048 : 0.026;
    float front=q.y*sign(q.x)*direction;
    float carried=(1.0-smoothstep(reach*0.35,reach,length(vec2(across,max(front,0.0)*0.8))))
      *smoothstep(-TOOTH_RADIUS,0.0,front)*smoothstep(0.0003,0.0022,relief);
    if(carried>0.01) {
      SandMaterial heap=evaluateSandBed(p,vec2(q.x,front),baseN,halfway,footprint,1.0,coarseness,agitation);
      vec2 hd=heap.normalDelta;
      hd.y*=sign(q.x)*direction;
      hd=vec2(cos(angle)*hd.x-sin(angle)*hd.y,sin(angle)*hd.x+cos(angle)*hd.y);
      mat.normalDelta=mix(mat.normalDelta,hd,carried);
      mat.albedo=mix(mat.albedo,heap.albedo,carried);
      mat.translucency=mix(mat.translucency,heap.translucency,carried);
      mat.poreAO=mix(mat.poreAO,heap.poreAO,carried);
      mat.microShadow=mix(mat.microShadow,heap.microShadow,carried);
      mat.domeHeight=mix(mat.domeHeight,heap.domeHeight,carried);
      mat.glint=mix(mat.glint,heap.glint,carried);
    }

    // Perturb surface normal with strong 3D grain domes while preserving sculptural ridge normals.
    float grainRelief=mix(0.46,0.66,clamp(loose*0.80+crest*0.22+agitation*0.18,0.0,1.0));
    vec3 n=normalize(baseN+vec3(mat.normalDelta.x,0.0,mat.normalDelta.y)*grainRelief+vec3(0.0,0.08,0.0));

    float objectShade=shadow(sandP+vec3(0,0.004,0));
    float bedShade=sandShadow(sandP,mat.domeHeight);
    float shade=min(objectShade,mix(0.32,1.0,bedShade));
    float rimAO=1.0-smoothstep(0.913,0.963,length(p));
    float hubAO=smoothstep(0.062,0.105,length(p));

    // Direct Oren-Nayar diffuse with strong inter-grain micro-shadowing for dry granular depth.
    float direct=roughDiffuse(n,LIGHT,view)*0.92*mix(0.24,1.0,shade)*mix(0.50,1.0,mat.microShadow);

    // Subtle quartz subsurface scatter keeps terminators warm without softening grain edges.
    float wrapDiffuse=max((dot(baseN,LIGHT)+0.30)/1.30,0.0)*mat.translucency*0.11*mix(0.22,1.0,shade);
    float crestTrans=crest*mat.translucency*0.05*mix(0.2,1.0,objectShade);
    vec3 sssColor=mix(mat.albedo,vec3(0.98,0.89,0.70),0.38);

    // Cool sky fill in open areas + warm sand-tinted multi-bounce light inside troughs.
    vec3 fill=SKY*(0.26+0.07*n.y)*(1.0-0.54*cavity)+mat.albedo*vec3(1.06,0.98,0.88)*(0.12*cavity+0.03*loose);

    // Subtle dielectric Fresnel sheen on sunlit quartz micro-domes.
    float ndh=max(dot(n,halfway),0.0);
    float microSheen=pow(ndh,30.0)*0.06*(0.35+0.65*mat.translucency)*shade*mat.microShadow;

    color=mat.albedo*mat.poreAO*(SUN*direct+fill)+sssColor*SUN*(wrapDiffuse+crestTrans);
    color+=SUN*(microSheen+mat.glint*1.15*shade);
    // Actively sheared/cascading loose sand catches slightly more airy scatter.
    color*=1.0+agitation*0.035;
    color*=mix(0.58,1.0,rimAO)*mix(0.52,1.0,hubAO);
    // When the 147k discrete 3D particle bed covers the surface, the underlying bed
    // acts as the shadowed inter-grain pore matrix so tiny micro-gaps read as deep
    // shaded sand crevices between touching crystals.
    if(poreMode>0.5) {
      color*=vec3(0.76,0.74,0.71);
    }
    color=shoulder(color);
  }

  // Only draw wood & brass in this pass when falling back to single-pass bed mode.
  if(poreMode<0.5) {
    float end=onSand ? sandT : floorT;
    float t=max(0.0,(0.14-origin.y)/ray.y);
    float material=0.0;
    vec3 p=origin+ray*t;
    for(int i=0;i<80;i++) {
      p=origin+ray*t;
      vec2 hit=objects(p);
      if(hit.x<0.0006) {material=hit.y; break;}
      t+=hit.x;
      if(t>end) break;
    }
    if(material>0.0 && t<end) {
      vec3 n=objectNormal(p);
      float diffuse=max(dot(n,LIGHT),0.0);
      float shade=shadow(p+n*0.003);
      if(material<1.5) {
        float warp=noise(p.xz*vec2(3.0,10.0));
        float grain=noise(vec2(p.x*14.0+warp*2.5,p.z*150.0+p.y*100.0));
        float lines=sin(p.z*390.0+p.x*22.0+warp*19.0+p.y*250.0);
        vec3 wood=mix(vec3(0.105,0.043,0.020),vec3(0.30,0.155,0.073),grain);
        wood*=0.90+0.10*lines;
        color=wood*(0.42+0.75*diffuse*shade);
        color+=vec3(0.10,0.073,0.045)*pow(max(dot(n,halfway),0.0),30.0)*shade;
      } else {
        float brushing=noise(p.xz*650.0)*0.025;
        vec3 brass=vec3(0.52,0.335,0.11);
        float spec=pow(max(dot(n,halfway),0.0),65.0);
        float broad=pow(max(dot(n,halfway),0.0),8.0);
        color=brass*(0.35+0.65*diffuse*shade+brushing);
        color+=vec3(0.75,0.62,0.35)*(spec*0.65+broad*0.22)*shade;
        color+=vec3(0.14,0.105,0.048)*pow(1.0-max(dot(n,view),0.0),3.0);
      }
      color=shoulder(color);
    }
  }
  gl_FragColor=vec4(pow(max(color,0.0),vec3(1.0/2.2)),1.0);
}`;

// Foreground pass rendered AFTER the 147,456 discrete 3D sand grains: draws the
// walnut rim and exposed brushed brass rake cleanly on top while letting piled
// sand grains bury the lower edge of the blade and teeth.
export const objectsFragmentShader = `
precision highp float;
varying vec2 uv;
uniform vec2 resolution;
uniform float angle;
uniform float rakeOffset;
uniform float blade;
uniform sampler2D sand;
${sharedGlsl}
${sceneCommonGlsl}

float heightAt(vec2 p) {
  vec4 s=texture2D(sand,p*0.5+0.5);
  return (s.r*65280.0+s.g*255.0-ZERO)*HEIGHT_UNIT;
}
vec2 objects(vec3 p) {
  return sceneObjects(p,angle,rakeOffset,blade);
}
vec3 objectNormal(vec3 p) {
  vec2 e=vec2(0.0006,0);
  return normalize(vec3(objects(p+e.xyy).x-objects(p-e.xyy).x,
    objects(p+e.yxy).x-objects(p-e.yxy).x,
    objects(p+e.yyx).x-objects(p-e.yyx).x));
}
float shadow(vec3 p) {
  float result=1.0, t=0.012;
  for(int i=0;i<20;i++) {
    float d=objects(p+LIGHT*t).x;
    result=min(result,14.0*d/t);
    t+=clamp(d,0.008,0.065);
    if(result<0.02 || t>0.5) break;
  }
  return clamp(result,0.0,1.0);
}

void main() {
  vec2 screen=(uv-0.5)*2.0;
  screen.x*=resolution.x/resolution.y;
  vec3 ray=vec3(0,-0.80,-0.60);
  vec3 view=-ray;
  vec3 halfway=normalize(LIGHT+view);
  vec3 origin=vec3(screen.x*1.04,2.8+screen.y*1.04*0.60,2.10-screen.y*1.04*0.80);

  float floorT=(-0.145-origin.y)/ray.y;
  float t=max(0.0,(0.14-origin.y)/ray.y);
  float material=0.0;
  vec3 p=origin+ray*t;
  for(int i=0;i<80;i++) {
    p=origin+ray*t;
    vec2 hit=objects(p);
    if(hit.x<0.0006) {material=hit.y; break;}
    t+=hit.x;
    if(t>floorT) break;
  }
  if(material<=0.0 || t>=floorT) discard;

  // For the brass rake (material > 1.5), hide any portion buried under the sand surface
  // (including the surface grain layer) so sand berms pile naturally against the brass.
  if(material>1.5 && length(p.xz)<0.975) {
    float h=heightAt(p.xz)+0.0014;
    if(p.y<h) discard;
  }

  vec3 n=objectNormal(p);
  float diffuse=max(dot(n,LIGHT),0.0);
  float shade=shadow(p+n*0.003);
  vec3 color;
  if(material<1.5) {
    float warp=noise(p.xz*vec2(3.0,10.0));
    float grain=noise(vec2(p.x*14.0+warp*2.5,p.z*150.0+p.y*100.0));
    float lines=sin(p.z*390.0+p.x*22.0+warp*19.0+p.y*250.0);
    vec3 wood=mix(vec3(0.105,0.043,0.020),vec3(0.30,0.155,0.073),grain);
    wood*=0.90+0.10*lines;
    color=wood*(0.42+0.75*diffuse*shade);
    color+=vec3(0.10,0.073,0.045)*pow(max(dot(n,halfway),0.0),30.0)*shade;
  } else {
    float brushing=noise(p.xz*650.0)*0.025;
    vec3 brass=vec3(0.52,0.335,0.11);
    float spec=pow(max(dot(n,halfway),0.0),65.0);
    float broad=pow(max(dot(n,halfway),0.0),8.0);
    color=brass*(0.35+0.65*diffuse*shade+brushing);
    color+=vec3(0.75,0.62,0.35)*(spec*0.65+broad*0.22)*shade;
    color+=vec3(0.14,0.105,0.048)*pow(1.0-max(dot(n,view),0.0),3.0);
  }
  color=shoulder(color);
  gl_FragColor=vec4(pow(max(color,0.0),vec3(1.0/2.2)),1.0);
}`;
