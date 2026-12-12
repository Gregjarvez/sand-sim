import { sceneCommonGlsl, sharedGlsl } from './geometry';

export const PARTICLE_GRID = 384;
export const PARTICLE_COUNT = PARTICLE_GRID * PARTICLE_GRID; // 147,456 real 3D sand particles
export const DENSITY_GRID = 128;

const particleCodecGlsl = `
${sharedGlsl}
const float P_GRID=${PARTICLE_GRID}.0;
const float D_GRID=${DENSITY_GRID}.0;
const float V_MAX=1.2;

vec2 pack16(float t) {
  float q=floor(clamp(t,0.0,1.0)*65535.0+0.5);
  float hi=floor(q/256.0);
  float lo=q-hi*256.0;
  return vec2(hi/255.0,lo/255.0);
}
float unpack16(vec2 b) {
  return (floor(b.x*255.0+0.5)*256.0+floor(b.y*255.0+0.5))/65535.0;
}
vec2 decodePos(vec4 p) {
  return vec2(unpack16(p.rg),unpack16(p.ba))*2.0-1.0;
}
vec4 encodePos(vec2 pos) {
  return vec4(pack16(pos.x*0.5+0.5),pack16(pos.y*0.5+0.5));
}
float encodeVelComp(float v) {
  float s=v<0.0 ? -1.0 : 1.0;
  float u=s*sqrt(min(abs(v)/V_MAX,1.0));
  return floor(clamp(u,-1.0,1.0)*127.0+128.0+0.5)/255.0;
}
float decodeVelComp(float b) {
  float u=(floor(b*255.0+0.5)-128.0)/127.0;
  return (u<0.0 ? -1.0 : 1.0)*u*u*V_MAX;
}
vec2 decodeVel(vec4 v) {
  return vec2(decodeVelComp(v.r),decodeVelComp(v.g));
}
float sampleHeight(sampler2D sandTex, vec2 p) {
  vec4 s=texture2D(sandTex,p*0.5+0.5);
  return (s.r*65280.0+s.g*255.0-ZERO)*HEIGHT_UNIT;
}
// Exact distance, push normal, and tip height of the moving blade or teeth at world XZ p.
vec4 toolContact(vec2 p, vec2 barFrom, vec2 barTo, float offsetFrom, float offsetTo, float direction, float blade) {
  float arm=dot(p,barTo)<0.0 ? -1.0 : 1.0;
  float along=length(p)-arm*offsetTo;
  float radius, tip, reach;
  if(blade>0.5) {
    radius=clamp(along,BLADE_INNER,BLADE_OUTER);
    tip=bladeEdge(radius,arm);
    reach=BLADE_HALF_THICKNESS+0.0025;
  } else {
    float k=clamp(floor((along-INNER_TOOTH)/TOOTH_SPACING+0.5),0.0,TEETH-1.0);
    vec2 id=vec2(k,arm);
    radius=INNER_TOOTH+k*TOOTH_SPACING+(hash(id)-0.5)*0.0012;
    tip=TOOTH_TIP+(hash(id+7.3)-0.5)*0.0016;
    reach=TOOTH_RADIUS+0.002;
  }
  vec2 a=(arm*radius+offsetFrom)*barFrom;
  vec2 b=(arm*radius+offsetTo)*barTo;
  vec2 forward=arm*direction*vec2(-barTo.y,barTo.x);
  vec2 ab=b-a;
  float t=clamp(dot(p-a,ab)/max(dot(ab,ab),1e-12),0.0,1.0);
  vec2 away=p-a-ab*t;
  float dist=length(away)-reach;
  vec2 dir=length(away)>1e-5 && (blade<0.5 || radius!=along) ? normalize(away) : forward;
  dir=normalize(mix(dir,forward,0.58));
  return vec4(dist,dir,tip);
}`;

// Initial stratified area-uniform placement of 147,456 grains blanketing the entire tray.
export const particleInitPosShader = `
precision highp float;
${particleCodecGlsl}
void main() {
  vec2 cell=floor(gl_FragCoord.xy);
  float u1=(cell.x+hash(cell+vec2(3.1,17.9)))/P_GRID;
  float u2=(cell.y+hash(cell+vec2(29.7,5.3)))/P_GRID;
  float r0=HUB_RADIUS+0.004;
  float r1=SAND_RADIUS-0.004;
  float r=sqrt(mix(r0*r0,r1*r1,u1));
  float theta=u2*6.2831853;
  gl_FragColor=encodePos(vec2(cos(theta),sin(theta))*r);
}`;

// Initial velocity (0), loft (0), and random crystal rest orientation.
export const particleInitVelShader = `
precision highp float;
${particleCodecGlsl}
void main() {
  vec2 cell=floor(gl_FragCoord.xy);
  float spin=hash(cell+vec2(71.3,19.1));
  gl_FragColor=vec4(128.0/255.0,128.0/255.0,0.0,spin);
}`;

// Additive GPU surface-density splat pass (128x128): counts grains per patch so
// packing pressure spreads grains evenly and burial/exhumation prevents bald spots.
export const densitySplatVertexShader = `
precision highp float;
attribute vec2 particleUv;
uniform sampler2D posTex;
${particleCodecGlsl}
void main() {
  vec2 p=decodePos(texture2D(posTex,particleUv));
  gl_Position=vec4(p.x,p.y,0.0,1.0);
  gl_PointSize=1.0;
}`;

export const densitySplatFragmentShader = `
precision highp float;
void main() {
  // Exact 8/255 increment per particle (ideal uniform monolayer ~12.4 grains = 0.39).
  gl_FragColor=vec4(8.0/255.0,0.0,0.0,1.0);
}`;

// Updates velocity, loft, and spin for all 147,456 grains from height-field
// gradients, granular packing pressure (density gradient), Coulomb friction, and rake contact.
export const particleStepVelShader = `
precision highp float;
uniform sampler2D posTex;
uniform sampler2D velTex;
uniform sampler2D sandTex;
uniform sampler2D densityTex;
uniform vec2 barFrom;
uniform vec2 barTo;
uniform float offsetFrom;
uniform float offsetTo;
uniform float direction;
uniform float sweep;
uniform float dt;
uniform float blade;
uniform float seed;
${particleCodecGlsl}

void main() {
  vec2 cell=floor(gl_FragCoord.xy);
  vec2 uv=(cell+0.5)/P_GRID;
  vec2 p=decodePos(texture2D(posTex,uv));
  vec4 vData=texture2D(velTex,uv);
  vec2 v=decodeVel(vData);
  float loft=vData.b;
  float spin=vData.a;

  // Per-grain friction hysteresis (~29°-35° static, ~20°-26° kinetic).
  float sizeRank=pow(hash(cell+vec2(41.3,83.1)),1.45);
  float staticMu=mix(0.55,0.70,1.0-sizeRank*0.55);
  float kineticMu=mix(0.36,0.48,1.0-sizeRank*0.55);

  vec2 sandUv=p*0.5+0.5;
  vec4 bed=texture2D(sandTex,sandUv);
  float h=sampleHeight(sandTex,p);
  float flowing=step(127.5,floor(bed.a*255.0+0.5));
  float hL=sampleHeight(sandTex,p-vec2(CELL,0.0));
  float hR=sampleHeight(sandTex,p+vec2(CELL,0.0));
  float hD=sampleHeight(sandTex,p-vec2(0.0,CELL));
  float hU=sampleHeight(sandTex,p+vec2(0.0,CELL));
  vec2 grad=vec2(hR-hL,hU-hD)/(2.0*CELL);
  float slope=length(grad);

  // Continuum granular packing pressure from live surface-density field.
  float dStep=1.0/D_GRID;
  float dens=texture2D(densityTex,sandUv).r;
  float dL=texture2D(densityTex,sandUv-vec2(dStep,0.0)).r;
  float dR=texture2D(densityTex,sandUv+vec2(dStep,0.0)).r;
  float dD=texture2D(densityTex,sandUv-vec2(0.0,dStep)).r;
  float dU=texture2D(densityTex,sandUv+vec2(0.0,dStep)).r;
  vec2 dGrad=vec2(dR-dL,dU-dD)*(0.5*D_GRID*0.5);

  // Check collision with the moving blade/teeth AND active berm shear zone ahead of it.
  vec4 contact=toolContact(p,barFrom,barTo,offsetFrom,offsetTo,direction,blade);
  float rNow=length(p);
  float toolSpeed=sweep/max(dt,0.006)*rNow;
  float reachZone=blade>0.5 ? 0.032 : 0.018;
  bool hitTool=sweep>1e-5 && contact.x<reachZone && h>=contact.w-0.0045;

  if(hitTool) {
    float rnd1=hash(cell+vec2(seed*13.7,1.9))-0.5;
    float rnd2=hash(cell+vec2(seed*7.3,53.1))-0.5;
    vec2 push=contact.yz;
    vec2 lateral=vec2(-push.y,push.x);
    float proximity=1.0-smoothstep(0.0,reachZone,max(contact.x,0.0));
    float boost=max(toolSpeed*1.55,0.13)*mix(0.55,1.20,proximity);
    v=push*(boost*(0.85+0.45*rnd1))+lateral*(boost*0.46*rnd2)-grad*(0.30*proximity)-dGrad*(0.06*proximity);
    // Occasional brief micro-hops on brisk sweeps/plowing.
    if(hash(cell+vec2(seed*29.1,4.7))>0.65 || toolSpeed>0.35) {
      loft=max(loft,clamp(toolSpeed*1.35+0.12*proximity*(0.5+rnd2),0.05,0.88));
    }
  } else {
    float speed=length(v);
    if(loft>0.015) {
      v*=exp(-dt*1.7);
      v-=grad*(dt*0.75);
      loft=max(0.0,loft-dt*2.9);
    } else {
      loft=0.0;
      float overcrowded=smoothstep(0.50,0.82,dens);
      if(speed<0.002 && slope<staticMu && flowing<0.5 && overcrowded<0.01) {
        // Static Coulomb friction holds resting grains 100% still.
        v=vec2(0.0);
      } else {
        const float G=2.8;
        vec2 acc=-grad*G;
        if(flowing>0.5 && slope>0.02) {
          acc+=(-grad/slope)*(0.45*G*max(slope,0.35));
        }
        // Packing pressure spreads grains naturally out of overcrowded berms/troughs.
        acc-=dGrad*(0.24*smoothstep(0.32,0.72,dens)+0.10*step(0.01,speed));
        v+=acc*dt;

        float nextSpeed=length(v);
        if(nextSpeed>0.015) {
          float jitter=(hash(cell+vec2(seed*19.3,floor(p.x*360.0)))-0.5)*0.22;
          vec2 perp=vec2(-v.y,v.x)/nextSpeed;
          v+=perp*(nextSpeed*jitter*min(dt*12.0,0.38));
          if(slope>0.46 && nextSpeed>0.14 && hash(cell+vec2(seed*31.1,9.7))>0.84) {
            loft=clamp(nextSpeed*0.85,0.05,0.32);
          }
        }
        // Kinetic Coulomb friction with gentle trough-floor jamming.
        float spd=length(v);
        float jamBoost=slope<0.30 ? 1.50 : 1.0;
        float decel=kineticMu*jamBoost*G*dt;
        if(spd<=decel && slope<staticMu && overcrowded<0.05) {
          v=vec2(0.0);
        } else if(spd>1e-5) {
          v*=max(0.0,spd-decel)/spd;
        }
      }
    }
  }

  float spdFinal=length(v);
  if(spdFinal>V_MAX) v*=V_MAX/spdFinal;
  float nextSpin=fract(spin+spdFinal*dt*(14.0-5.5*sizeRank));

  gl_FragColor=vec4(encodeVelComp(v.x),encodeVelComp(v.y),clamp(loft,0.0,1.0),nextSpin);
}`;

// Integrates positions, enforces tool/wall boundaries, and performs density-guided
// burial & exhumation so scraped paths behind the blade stay 100% covered in real grains.
export const particleStepPosShader = `
precision highp float;
uniform sampler2D posTex;
uniform sampler2D velTex;
uniform sampler2D sandTex;
uniform sampler2D densityTex;
uniform vec2 barFrom;
uniform vec2 barTo;
uniform float offsetFrom;
uniform float offsetTo;
uniform float direction;
uniform float sweep;
uniform float dt;
uniform float blade;
uniform float seed;
${particleCodecGlsl}

void main() {
  vec2 cell=floor(gl_FragCoord.xy);
  vec2 uv=(cell+0.5)/P_GRID;
  vec2 p=decodePos(texture2D(posTex,uv));
  vec4 vData=texture2D(velTex,uv);
  vec2 v=decodeVel(vData);

  vec2 nextP=p+v*dt;
  float rMin=HUB_RADIUS+0.004;
  float rMax=SAND_RADIUS-0.004;

  bool needsExhume=false;
  if(sweep>1e-5) {
    float h=sampleHeight(sandTex,nextP);
    vec4 contact=toolContact(nextP,barFrom,barTo,offsetFrom,offsetTo,direction,blade);
    if(contact.x<0.001 && h>=contact.w-0.003) {
      nextP+=contact.yz*(0.0025-contact.x);
    }
    float dens=texture2D(densityTex,nextP*0.5+0.5).r;
    // Grains buried deep in overcrowded piles (> ~19 grains/cell) recycle smoothly
    // into freshly uncovered low-density spots right behind the blade/teeth.
    if(dens>0.58 && hash(cell+vec2(seed*43.1,11.7))<smoothstep(0.56,0.92,dens)*0.45) {
      needsExhume=true;
    }
  }

  float r=length(nextP);
  if(r<rMin || r>rMax) {
    if(sweep>1e-5) {
      needsExhume=true;
    } else {
      nextP*=clamp(r,rMin,rMax)/max(r,1e-4);
    }
  }

  if(needsExhume) {
    // Probe 8 candidate locations (6 in the freshly scraped wake behind the tool
    // + 2 tray-wide spots) and place the newly uncovered grain in the sparsest cell.
    vec2 bestP=nextP;
    float bestD=99.0;
    for(int i=0;i<8;i++) {
      float fi=float(i);
      vec2 cand;
      if(i<6) {
        float uR=hash(cell+vec2(seed*17.3+fi*5.1,3.7+fi*11.3));
        float uSide=hash(cell+vec2(seed*23.9+fi*7.3,41.1))>0.5 ? 1.0 : -1.0;
        float uWake=hash(cell+vec2(seed*59.3+fi*13.1,7.1));
        float rad=sqrt(mix(rMin*rMin,rMax*rMax,uR));
        vec2 fwd=uSide*direction*vec2(-barTo.y,barTo.x);
        // Right behind the moving blade/teeth where fresh sub-surface sand is exposed.
        float behind=-mix(0.005,0.065+sweep*rad*1.5,uWake);
        cand=(uSide*rad+offsetTo)*barTo+fwd*behind;
      } else {
        float u1=hash(cell+vec2(seed*31.7+fi*9.3,19.1));
        float u2=hash(cell+vec2(seed*11.9+fi*3.7,67.3));
        float rad=sqrt(mix(rMin*rMin,rMax*rMax,u1));
        float th=u2*6.2831853;
        cand=vec2(cos(th),sin(th))*rad;
      }
      float rc=length(cand);
      if(rc>=rMin && rc<=rMax) {
        float dc=texture2D(densityTex,cand*0.5+0.5).r;
        if(dc<bestD) {
          bestD=dc;
          bestP=cand;
        }
      }
    }
    if(bestD<0.50 || r<rMin || r>rMax) {
      nextP=bestP;
    }
    float rr=length(nextP);
    if(rr<rMin || rr>rMax) nextP*=clamp(rr,rMin,rMax)/max(rr,1e-4);
  }

  gl_FragColor=encodePos(nextP);
}`;

// Lightweight cast shadow pass ONLY for airborne hopping grains (resting grains are culled in VS).
export const hopShadowVertexShader = `
precision highp float;
attribute vec2 particleUv;
uniform sampler2D posTex;
uniform sampler2D velTex;
uniform sampler2D sandTex;
uniform vec2 resolution;
${particleCodecGlsl}
varying float vHopNorm;

void main() {
  vec4 vData=texture2D(velTex,particleUv);
  float loft=vData.b;
  if(loft<0.12) {
    gl_Position=vec4(2.0,2.0,0.0,1.0);
    gl_PointSize=0.0;
    vHopNorm=0.0;
    return;
  }
  vec2 cell=floor(particleUv*P_GRID);
  vec2 p=decodePos(texture2D(posTex,particleUv));
  float hop=loft*loft*0.011;
  float h=sampleHeight(sandTex,p);
  float sizeRank=pow(hash(cell+vec2(41.3,83.1)),1.45);
  float radius=mix(0.0020,0.0038,sizeRank);

  // Project shadow onto the sand bed shifted away from LIGHT.
  vec2 shXZ=p+vec2(0.608,0.481)*hop;
  vec3 bedPos=vec3(shXZ.x,h+0.0005,shXZ.y);
  float aspectScreen=resolution.x/resolution.y;
  float ndcX=bedPos.x/(1.04*aspectScreen);
  float ndcY=(0.60*bedPos.y-0.80*bedPos.z)/1.04;
  gl_Position=vec4(ndcX,ndcY,0.0,1.0);
  gl_PointSize=clamp(radius*2.6*(resolution.y/2.08),2.0,12.0);
  vHopNorm=clamp(loft,0.0,1.0);
}`;

export const hopShadowFragmentShader = `
precision highp float;
varying float vHopNorm;
void main() {
  vec2 q=(gl_PointCoord-0.5)*2.0;
  float r=length(q);
  if(r>1.0) discard;
  float a=(1.0-smoothstep(0.2,1.0,r))*0.28*vHopNorm;
  vec3 tint=vec3(0.42,0.37,0.30);
  gl_FragColor=vec4(tint*a,a);
}`;

// Vertex-lit, hardware depth-tested renderer for all 147,456 real 3D sand particles.
// All shadow raymarches and height lookups run ONCE per grain in the vertex shader;
// the fragment shader executes zero texture fetches and zero raymarches.
export const particleVertexShader = `
precision highp float;
attribute vec2 particleUv;
uniform sampler2D posTex;
uniform sampler2D velTex;
uniform sampler2D sandTex;
uniform vec2 resolution;
uniform float angle;
uniform float rakeOffset;
uniform float blade;
${particleCodecGlsl}
${sceneCommonGlsl}

varying vec3 vBedNormal;
varying vec3 vAlbedo;
varying vec4 vLightInfo; // x: shade, y: cavity, z: ao, w: translucency
varying vec4 vGrainInfo; // x: spin, y: aspect, z: shapeSeed, w: glintChance
varying vec2 vPixelInfo; // x: pointPx, y: loose

float sandShadowAt(vec3 p) {
  float shade=1.0;
  for(int i=1;i<=9;i++) {
    float fi=float(i);
    vec3 sp=p+LIGHT*(fi*0.0052);
    float clearance=sp.y-sampleHeight(sandTex,sp.xz);
    float penumbra=0.0022+fi*0.00024;
    shade=min(shade,smoothstep(-0.0014,penumbra,clearance));
  }
  return shade;
}
float objectShadowAt(vec3 p) {
  float result=1.0, t=0.014;
  for(int i=0;i<12;i++) {
    float d=sceneObjects(p+LIGHT*t,angle,rakeOffset,blade).x;
    result=min(result,14.0*d/t);
    t+=clamp(d,0.012,0.075);
    if(result<0.02 || t>0.48) break;
  }
  return clamp(result,0.0,1.0);
}

void main() {
  vec2 cell=floor(particleUv*P_GRID);
  vec2 p=decodePos(texture2D(posTex,particleUv));
  vec4 vData=texture2D(velTex,particleUv);
  float loft=vData.b;
  float spin=vData.a;
  float hop=loft*loft*0.011;

  vec4 bed=texture2D(sandTex,p*0.5+0.5);
  float h=sampleHeight(sandTex,p);
  float loose=bed.b;
  float hL=sampleHeight(sandTex,p-vec2(CELL,0.0));
  float hR=sampleHeight(sandTex,p+vec2(CELL,0.0));
  float hD=sampleHeight(sandTex,p-vec2(0.0,CELL));
  float hU=sampleHeight(sandTex,p+vec2(0.0,CELL));
  vec3 bedN=normalize(vec3(hL-hR,2.0*CELL,hD-hU));
  vBedNormal=bedN;

  // Local trough cavity (4-tap around p) for warm multi-bounce trough fill.
  float a=3.0*CELL;
  float hAround=0.25*(
    sampleHeight(sandTex,p+vec2(a,0.0))+sampleHeight(sandTex,p-vec2(a,0.0))+
    sampleHeight(sandTex,p+vec2(0.0,a))+sampleHeight(sandTex,p-vec2(0.0,a))
  );
  float cavity=smoothstep(0.0,0.0040,hAround-h);

  // Full-coverage natural sand grain size distribution (~0.62 mm - 1.15 mm on 30 cm tray).
  float sizeRank=pow(hash(cell+vec2(41.3,83.1)),1.35);
  float radius=mix(0.00205,0.00385,sizeRank);
  float species=hash(cell+vec2(13.7,61.9));
  if(species<0.055) radius*=0.78;
  float aspect=mix(0.68,0.96,hash(cell+vec2(91.1,27.3)));
  float shapeSeed=hash(cell+vec2(5.9,113.7));
  float tintVar=fract(shapeSeed*29.7);

  // Slight random vertical nesting so touching grains interlock organically in 3D.
  float nest=(hash(cell+vec2(19.7,53.3))-0.5)*0.0014;
  float sit=radius*mix(0.35,0.58,loose)+nest;
  vec3 worldPos=vec3(p.x,h+sit+hop,p.y);

  // Compute shadows & AO ONCE per grain in vertex shader.
  float objShade=objectShadowAt(worldPos+vec3(0.0,0.0035,0.0));
  float bedShade=sandShadowAt(worldPos);
  // Real dry-sand ridge flanks (~25°-33°) span dot(bedN, LIGHT) from ~0.42 to ~0.96.
  float slopeLit=smoothstep(0.32,0.88,dot(bedN,LIGHT));
  float shade=min(objShade,mix(0.28,1.0,bedShade))*mix(0.54,1.0,slopeLit);

  float r=length(p);
  float rimAO=1.0-smoothstep(0.913,0.963,r);
  float hubAO=smoothstep(0.062,0.105,r);
  float ao=mix(0.56,1.0,rimAO)*mix(0.50,1.0,hubAO);

  vAlbedo=mineralAlbedo(species,tintVar,p);
  float translucency=mineralTranslucency(species);
  float glintChance=species>0.88 ? 1.0 : (species<0.024 ? 0.50 : 0.0);

  vLightInfo=vec4(shade,cavity,ao,translucency);
  vGrainInfo=vec4(spin,aspect,shapeSeed,glintChance);

  // Exact orthographic projection + true 3D camera depth for hardware GL_DEPTH_TEST.
  float aspectScreen=resolution.x/resolution.y;
  float ndcX=worldPos.x/(1.04*aspectScreen);
  float ndcY=(0.60*worldPos.y-0.80*worldPos.z)/1.04;
  float camT=3.50-0.80*worldPos.y-0.60*worldPos.z;
  float depthJitter=(hash(cell+vec2(88.1,12.7))-0.5)*0.0012;
  float ndcZ=clamp((camT-2.6)/1.8*2.0-1.0+depthJitter,-0.98,0.98);
  gl_Position=vec4(ndcX,ndcY,ndcZ,1.0);

  // Tight crystal point sprite (1.12x grain radius so depth-tested crystals pack cleanly).
  float pxPerUnit=resolution.y/2.08;
  float px=radius*2.24*pxPerUnit;
  float pointPx=clamp(px,2.4,14.0);
  gl_PointSize=pointPx;
  vPixelInfo=vec2(pointPx,loose);
}`;

export const particleFragmentShader = `
precision highp float;
${sharedGlsl}
${sceneCommonGlsl}

varying vec3 vBedNormal;
varying vec3 vAlbedo;
varying vec4 vLightInfo;
varying vec4 vGrainInfo;
varying vec2 vPixelInfo;

// Sub-angular organic quartz/feldspar contour (non-circular crystal pebble).
float crystalRadius(float phi, float seed) {
  float p2=seed*6.28318;
  float p3=fract(seed*17.3)*6.28318;
  float p4=fract(seed*41.7)*6.28318;
  return 0.96+0.11*cos(2.0*phi+p2)+0.08*cos(3.0*phi+p3)+0.045*cos(4.0*phi+p4);
}

void main() {
  float spin=vGrainInfo.x;
  float aspect=vGrainInfo.y;
  float shapeSeed=vGrainInfo.z;
  float glintChance=vGrainInfo.w;

  vec2 sp=(gl_PointCoord-0.5)*2.24;
  float theta=spin*6.2831853;
  float c=cos(theta), s=sin(theta);
  vec2 rot=vec2(c*sp.x+s*sp.y,-s*sp.x+c*sp.y);
  vec2 q=vec2(rot.x,rot.y/aspect);
  float rQ=length(q);
  float phi=atan(q.y,q.x);
  float edgeR=crystalRadius(phi,shapeSeed);
  if(rQ>edgeR) discard;

  float shade=vLightInfo.x;
  float cavity=vLightInfo.y;
  float ao=vLightInfo.z;
  float translucency=vLightInfo.w;
  float loose=vPixelInfo.y;

  // 3D convex + faceted mineral normal, coupled to macro ridge normal.
  float rNorm=min(rQ/max(edgeR,0.5),0.99);
  float zDome=sqrt(max(0.02,1.0-rNorm*rNorm));
  vec2 facetGrad=vec2(cos(shapeSeed*19.1+theta),sin(shapeSeed*19.1+theta))*0.28;
  vec2 nXZ=sp/max(edgeR,0.5)*0.88+facetGrad*(0.30+0.42*translucency);
  vec3 n=normalize(vec3(nXZ.x,zDome*1.12,nXZ.y*0.95));
  n=normalize(mix(n,vBedNormal,0.38));

  vec3 view=vec3(0.0,0.80,0.60);
  vec3 halfway=normalize(LIGHT+view);

  // Oren-Nayar rough diffuse + subtle warm quartz subsurface wrap.
  float direct=roughDiffuse(n,LIGHT,view)*0.94*mix(0.24,1.0,shade);
  float wrapLight=max((dot(n,LIGHT)+0.30)/1.30,0.0)*translucency*0.13*mix(0.20,1.0,shade);
  vec3 sssTint=mix(vAlbedo,vec3(0.98,0.89,0.70),0.38);

  // Cool studio fill + warm sand-tinted multi-bounce light inside troughs.
  vec3 fill=SKY*(0.26+0.07*n.y)*(1.0-0.50*cavity)+vAlbedo*vec3(1.06,0.98,0.88)*(0.12*cavity+0.03*loose);

  // Dielectric quartz specular & tumbling cleavage-facet glint.
  float ndh=max(dot(n,halfway),0.0);
  float ndv=max(dot(n,view),0.001);
  float fresnel=0.045+0.955*pow(1.0-ndv,5.0);
  float sheen=pow(ndh,32.0)*0.10*(0.4+0.6*translucency);
  float glintSpec=0.0;
  if(glintChance>0.0) {
    vec3 facetN=normalize(n+vec3(cos(theta+shapeSeed*31.0),0.2,sin(theta+shapeSeed*31.0))*0.42);
    glintSpec=glintChance*pow(max(dot(facetN,halfway),0.0),145.0)*1.30;
  }

  vec3 color=vAlbedo*(SUN*direct+fill)+sssTint*SUN*wrapLight;
  color+=SUN*(sheen+glintSpec+fresnel*0.06*max(dot(n,LIGHT),0.0))*shade;
  color*=ao;

  // Directional inter-grain pore crevice darkening around the lower/shadowed perimeter
  // of every solid crystal (gives crisp grain separation and softens silhouette edges).
  float shadowRim=smoothstep(-0.3,0.65,dot(normalize(sp+vec2(1e-4)),vec2(0.78,0.62)));
  float crevice=mix(0.58-0.14*shadowRim,1.0,smoothstep(0.0,0.48,zDome));
  color*=crevice;

  color=shoulder(color);
  gl_FragColor=vec4(pow(max(color,0.0),vec3(1.0/2.2)),1.0);
}`;
