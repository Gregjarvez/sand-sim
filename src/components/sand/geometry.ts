// Tray and rake geometry shared by the CPU, the sand simulation, and the
// renderer. World units: the tray's sand is a disc of radius ~0.96 in xz,
// with height along y.
export const TEETH = 12;
export const INNER_TOOTH = 0.12;
export const TOOTH_SPACING = 0.073;
export const TOOTH_RADIUS = 0.008;
export const TOOTH_TIP = -0.013;
// The alternative tool: a thin flat plate on each arm whose lower edge is cut
// into V-shaped lobes. The edge averages just below the tray's mean sand level,
// so the sand it scrapes from the troughs builds the ridges between them.
export const BLADE_INNER = 0.105;
export const BLADE_OUTER = 0.935;
export const BLADE_HALF_THICKNESS = 0.003;
export const BLADE_EDGE = -0.0002;
const BLADE_LOBES = 9;
export const BLADE_SCALLOP = (BLADE_OUTER - BLADE_INNER) / BLADE_LOBES;
// Crest to trough, before the lobe's rounded tip. The flanks are cut just
// under the angle dry sand can hold, so the ridges they leave stand.
export const BLADE_SCALLOP_DEPTH = 0.022;
// The rounded part of each lobe, as a fraction of its half-width.
const BLADE_TIP = 0.2;
export const HUB_RADIUS = 0.078;
export const SAND_RADIUS = 0.965;

// The height field covers [-1, 1]² in square cells (~0.6 mm on a 30 cm tray).
// Heights are integers of HEIGHT_UNIT around ZERO, packed into two bytes.
export const CELLS = 512;
export const CELL = 2 / CELLS;
export const HEIGHT_UNIT = 2e-6;

// Relaxation runs at a fixed rate, so slips take the same time at any frame
// rate. Faster rake motion adds passes until each tooth advances <0.8 cells.
const PASSES_PER_SECOND = 240;
const MAX_PASSES = 40;
const OUTER_TOOTH = INNER_TOOTH + (TEETH - 1) * TOOTH_SPACING;

export function planPasses(fromAngle: number, toAngle: number, dt: number) {
  const travel = Math.abs(toAngle - fromAngle) * (OUTER_TOOTH + TOOTH_RADIUS);
  return Math.min(MAX_PASSES, Math.max(1, Math.ceil(dt * PASSES_PER_SECOND), Math.ceil(travel / (0.8 * CELL))));
}

// Play in the hub shifts the rigid rake along its bar. Odd harmonics keep both
// arms on one slightly eccentric path; the small even term separates them.
export function rakeOffset(angle: number) {
  return 0.0011 * Math.sin(angle + 0.4) + 0.0005 * Math.sin(3 * angle + 1.9) + 0.0002 * Math.sin(2 * angle + 0.3);
}

const float = (value: number) => (Number.isInteger(value) ? `${value}.0` : `${value}`);

export const sharedGlsl = `
const float TEETH=${float(TEETH)};
const float INNER_TOOTH=${float(INNER_TOOTH)};
const float TOOTH_SPACING=${float(TOOTH_SPACING)};
const float TOOTH_RADIUS=${float(TOOTH_RADIUS)};
const float TOOTH_TIP=${float(TOOTH_TIP)};
const float BLADE_INNER=${float(BLADE_INNER)};
const float BLADE_OUTER=${float(BLADE_OUTER)};
const float BLADE_HALF_THICKNESS=${float(BLADE_HALF_THICKNESS)};
const float BLADE_EDGE=${float(BLADE_EDGE)};
const float BLADE_SCALLOP=${float(BLADE_SCALLOP)};
const float BLADE_SCALLOP_DEPTH=${float(BLADE_SCALLOP_DEPTH)};
const float BLADE_TIP=${float(BLADE_TIP)};
const float HUB_RADIUS=${float(HUB_RADIUS)};
const float SAND_RADIUS=${float(SAND_RADIUS)};
const float CELLS=${float(CELLS)};
const float CELL=${float(CELL)};
const float HEIGHT_UNIT=${float(HEIGHT_UNIT)};
const float ZERO=32768.0;
float hash(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*0.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
    mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
// The blade's lower edge at a distance along an arm: straight flanks rising
// from rounded lobe tips to sharp notches, averaging BLADE_EDGE.
float bladeEdge(float along, float arm) {
  float lobes=(along-BLADE_INNER)/BLADE_SCALLOP;
  float u=abs(2.0*fract(lobes)-1.0);
  // Hand-cut lobes differ slightly in depth.
  float depth=BLADE_SCALLOP_DEPTH*(0.92+0.16*hash(vec2(floor(lobes),arm)));
  float shape=u>BLADE_TIP ? u : (u*u+BLADE_TIP*BLADE_TIP)/(2.0*BLADE_TIP);
  return BLADE_EDGE+depth*(shape-0.5-BLADE_TIP*BLADE_TIP/6.0);
}`;

// Shared lighting, mineral palette, and scene SDF used by both the sand bed
// renderer and the discrete 3D sand particle renderer so they match exactly.
export const sceneCommonGlsl = `
const vec3 LIGHT=vec3(-0.48,0.79,-0.38);
const vec3 SUN=vec3(1.06,0.99,0.90);
const vec3 SKY=vec3(0.90,0.95,1.04);

vec2 rakeSpace(vec2 p, float a) {
  float c=cos(a), s=sin(a);
  return vec2(c*p.x+s*p.y, -s*p.x+c*p.y);
}
float cylinder(vec3 p, float radius, float halfHeight) {
  vec2 d=abs(vec2(length(p.xz),p.y))-vec2(radius,halfHeight);
  return min(max(d.x,d.y),0.0)+length(max(d,0.0));
}
vec2 sceneObjects(vec3 p, float a, float rOffset, float isBlade) {
  vec2 rim=abs(vec2(length(p.xz)-1.015,p.y+0.047))-vec2(0.047,0.073);
  float wood=min(max(rim.x,rim.y),0.0)+length(max(rim,0.0))-0.008;
  vec2 q=rakeSpace(p.xz,a);
  q.x-=rOffset;
  float bar=length(vec3(q.x-clamp(q.x,-0.945,0.945),p.y-0.055,q.y))-0.012;
  float cap=cylinder(p-vec3(0,0.075,0),0.071,0.019)-0.003;
  float tool;
  if(isBlade>0.5) {
    float along=abs(q.x);
    float edgeY=bladeEdge(clamp(along,BLADE_INNER,BLADE_OUTER),sign(q.x));
    tool=max(max(abs(q.y)-BLADE_HALF_THICKNESS-CELL,max(BLADE_INNER-along,along-BLADE_OUTER)),
      max((edgeY-p.y)*0.6,p.y-0.055));
  } else {
    float toothX=mod(abs(q.x)-INNER_TOOTH+TOOTH_SPACING*0.5,TOOTH_SPACING)-TOOTH_SPACING*0.5;
    tool=length(vec3(toothX,p.y-clamp(p.y,TOOTH_TIP,0.055),q.y))-TOOTH_RADIUS;
    tool=max(tool,max(INNER_TOOTH-0.015-abs(q.x),abs(q.x)-(INNER_TOOTH+(TEETH-1.0)*TOOTH_SPACING+0.017)));
  }
  float brass=min(min(bar,cap),tool);
  return wood<brass ? vec2(wood,1.0) : vec2(brass,2.0);
}
// Natural dry silica & Shirakawa zen sand mineralogy with authentic grain-to-grain
// contrast so every particle reads distinctly rather than blending into paste:
//   0.00-0.055  dark biotite, hornblende & umber mineral specks
//   0.055-0.18  smoky & warm taupe-gray quartz
//   0.18-0.44   warm honey/buff/ochre feldspar
//   0.44-0.88   dry milky-ivory quartz
//   0.88-1.00   bright clear vitreous quartz (crisp specular facets)
vec3 mineralAlbedo(float species, float tintVar, vec2 worldP) {
  float batch=0.975+0.05*noise(worldP*2.8+vec2(4.0,1.0));
  vec3 col;
  if(species<0.055) {
    float t=species/0.055;
    col=mix(vec3(0.22,0.18,0.14),vec3(0.42,0.35,0.28),t);
  } else if(species<0.18) {
    float t=(species-0.055)/0.125;
    col=mix(vec3(0.56,0.51,0.44),vec3(0.69,0.62,0.53),t);
  } else if(species<0.44) {
    float t=(species-0.18)/0.26;
    col=mix(vec3(0.71,0.62,0.49),vec3(0.83,0.74,0.61),t);
  } else if(species<0.88) {
    float t=(species-0.44)/0.44;
    col=mix(vec3(0.77,0.72,0.63),vec3(0.89,0.85,0.76),t);
  } else {
    float t=(species-0.88)/0.12;
    col=mix(vec3(0.90,0.88,0.82),vec3(0.98,0.96,0.91),t);
  }
  return col*(0.90+0.20*tintVar)*batch;
}
float mineralTranslucency(float species) {
  if(species<0.055) return 0.06;
  if(species<0.44) return 0.32;
  if(species<0.88) return 0.60;
  return 0.90;
}
// Rough diffuse (Oren-Nayar, sigma = 0.42 rad) for micro-rough grain surfaces.
float roughDiffuse(vec3 n, vec3 l, vec3 v) {
  const float A=0.825, B=0.305;
  float nl=max(dot(n,l),0.0), nv=max(dot(n,v),0.001);
  vec3 lt=l-n*dot(n,l), vt=v-n*dot(n,v);
  float cosPhi=max(dot(lt,vt),0.0)/max(length(lt)*length(vt),1e-4);
  float thetaI=acos(clamp(nl,0.0,1.0)), thetaR=acos(clamp(nv,0.0,1.0));
  float alpha=max(thetaI,thetaR), beta=min(min(thetaI,thetaR),1.5);
  return nl*(A+B*cosPhi*sin(alpha)*tan(beta));
}
vec3 shoulder(vec3 c) {
  vec3 over=max(c-0.82,0.0);
  return min(c,0.82)+over/(1.0+over/0.18);
}`;
