import { scale } from './film.ts'

// All skin markings follow the rest mesh. Lighting and glass reflections
// use the articulated surface and the light transmitted by the sand.
export const vertexShader = `
attribute vec3 rest;
varying vec3 p, n, pos;
void main() {
  p = rest;
  n = normalMatrix * normal;
  pos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`
export const fragmentShader = `
uniform sampler2D tray;
uniform float contactZ, tension;
uniform vec4 flame;
uniform vec3 dust;
uniform vec3 joints[25];
varying vec3 p, n, pos;
float hash(vec3 a) {
  a = fract(a*vec3(.1031,.11369,.13787));
  a += dot(a,a.yzx+19.19);
  return fract((a.x + a.y)*a.z);
}
float noise(vec3 q) {
  vec3 s = floor(q), f = fract(q);
  f = f*f*(3.-2.*f);
  vec3 u=vec3(1.,0.,0.), v=u.yxz, w=u.zyx;
  return mix(mix(mix(hash(s),hash(s+u),f.x),mix(hash(s+v),hash(s+v+u),f.x),f.y),
             mix(mix(hash(s+w),hash(s+w+u),f.x),mix(hash(s+w+v),hash(s+w+v+u),f.x),f.y),f.z);
}
float bell(float x) {return exp(-x*x);}
float pad(vec2 d,vec2 r) { vec2 q=d/r;return exp(-dot(q,q)); }

// Evaluate creases, a raised plate, cuticle and translucent free edge in
// each finger's local frame. The palm side of the mesh must stay clear.
void finger(vec3 d, vec2 size, float tilt, vec2 creases, inout vec4 plate, inout float folds) {
  float across=d.x-tilt*d.y;
  vec2 uv=vec2(across,d.y)/size;
  float shape=length(uv*uv*vec2(1.+.12*uv.y,1.));
  float dorsal=smoothstep(-4.5,-1.1,d.z);
  float mask=(1.-smoothstep(.78,1.10,shape))*dorsal;
  plate+=vec4(mask,bell((shape-1.095)*6.5)*dorsal,mask*smoothstep(.71,.88,uv.y),
    mask*max(0.,1.-uv.x*uv.x)*.48);
  float u=d.y+.052*across*across;
  vec2 q=vec2(u)+creases;
  float ridges=bell(q.x*.29)+bell(q.y*.23);
  float fold=u+.27*sin(.67*across);
  folds+=ridges*bell(across/6.8)*dorsal*(.47+.31*sin(fold*3.45)+.22*sin(fold*5.9));
}

// Estimate soft occlusion from the finger bones. The term vanishes
// on the outside of the hand, and builds up between curled fingers.
float occlusion(vec3 normal) {
  float shade=0.;
  for(int i=2;i<25;i++) {
    if(i%5<2)continue;
    vec3 d=joints[i]-pos;
    vec3 axis=joints[i-1]-joints[i];
    vec3 delta=d+axis*clamp(-dot(d,axis)/max(1.,dot(axis,axis)),0.,1.);
    float d2=max(25.,dot(delta,delta));
    shade+=max(0.,dot(normal,delta)*inversesqrt(d2))*min(.68,68./d2);
  }
  return exp(-.94*shade);
}

void main() {
  vec3 normal=normalize(n);
  float ao=occlusion(normal);
  float pores=noise(p*1.19)-.5;
  float freckle=noise(p*.43)-.5;
  float warmth=noise(p*.087)-.5;
  float fine=noise(p*.8)-.5;
  float back=smoothstep(-9.,4.,p.z);
  float palm=back*smoothstep(-25.,20.,p.y)*(1.-smoothstep(81.,114.,p.y));
  float y=p.y;
  float arm=(1.-smoothstep(-25.,20.,y))*back;
  float wrist=arm*bell((y+48.)/71.);
  float elbow=arm*bell((y+264.)/24.);
  float tendons=0., knuckles=0.;
  vec4 knuckleX=vec4(-23.,-2.,18.,35.);
  vec4 knuckleY=vec4(89.,92.,85.,74.);
  for(int i=0;i<4;i++) {
    float dx=p.x-mix(knuckleX[i]*.54,knuckleX[i],(y+16.)/(knuckleY[i]+16.));
    tendons+=bell((dx+.32*warmth)/3.6);
    knuckles+=pad(vec2(dx,y-knuckleY[i]),vec2(7.4,9.));
  }
  float vein=abs(noise(vec3(p.x*.072+.002*y,y*.015,.5+warmth*.18))-.54);
  float veins=bell(vein*13.)*(palm+.52*wrist);
  float extensor=bell((p.x+8.+.027*y)/3.5)+.65*bell((p.x-6.+.047*y)/4.);
  float elbowFolds=noise(vec3(.074*p.x,.45*(y+.014*p.x*p.x)+.32*warmth,.071*p.z));
  vec4 nail=vec4(0.);
  float crease=0.;
  // The thumbnail faces away from the other nail plates. Resolve it
  // in an oblique tangent frame along the distal thumb phalanx.
  vec3 thumb=p-vec3(-79.9,88.2,-45.9);
  vec3 axis=normalize(vec3(-.74,.58,-.34));
  vec3 across=normalize(cross(axis,vec3(-.63,-.67,.39)));
  vec3 d=vec3(dot(thumb,across),dot(thumb,axis),dot(thumb,cross(across,axis)));
  finger(d,vec2(6.1,7.1),0.,vec2(14.,44.),nail,crease);
  finger(p-vec3(-19.,171.5,-6.),vec2(5.15,6.8),.09,vec2(14.,38.),nail,crease);
  finger(p-vec3(8.4,180.,-2.),vec2(5.5,7.2),.12,vec2(14.,42.),nail,crease);
  finger(p-vec3(36.3,165.,-9.),vec2(5.1,6.6),.21,vec2(14.,38.),nail,crease);
  finger(p-vec3(53.,138.5,-16.),vec2(4.45,5.8),.29,vec2(11.,30.),nail,crease);
  float height=palm*(2.1*knuckles+(.42+.56*tension)*tendons)+.24*veins
    +.74*wrist*extensor-.22*elbow*elbowFolds
    +nail.w-.11*nail.y-.27*crease+(.046*pores+.048*freckle+.055*fine)*(1.-nail.x);
  // Perturb the normal in millimetres rather than screen coordinates.
  vec3 a=dFdx(pos),b=dFdy(pos);
  vec3 u=cross(b,normal),v=cross(normal,a);
  float det=dot(a,u);
  vec3 gradient=(u*dFdx(height)+v*dFdy(height))*sign(det)/max(.12,abs(det));
  normal=normalize(normal-gradient*.76);
  vec3 key=normalize(vec3(-.72,.43,.63));
  float light=max(0.,.32+.68*dot(normal,key));
  float shine=max(0.,dot(normal,normalize(key+vec3(0.,0.,1.))));
  float edge=pow(1.-clamp(normal.z,0.,1.),2.);
  float tips=max(smoothstep(99.,177.,p.y),.65*smoothstep(53.,83.,-p.x));
  float falloff=smoothstep(-270.,90.,p.y);
  float distance=max(0.,pos.z-contactZ);
  vec2 uv=(gl_FragCoord.xy-vec2(78.,280.)+normal.xy*(12.+distance*.36))/vec2(924.,1360.);
  float border=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  vec3 spill=texture2D(tray,uv,1.+distance*.022).rgb*smoothstep(-.075,.015,border);
  float bounce=spill.g*exp(-distance*.009);
  float ambient=.57+.43*falloff;
  vec3 skin=vec3(.394,.222,.159)*(1.+.146*warmth+.087*freckle+.071*pores);
  skin+=vec3(.055,.006,.003)*(knuckles*palm+tips+.85*crease+.34*elbow);
  skin-=vec3(.043,.008,.003)*veins;
  skin=mix(skin,vec3(.552,.334,.271)+.054*warmth,nail.x);
  skin+=nail.z*vec3(.108,.128,.11);
  skin*=1.-.176*nail.y-.29*crease-.081*elbow*elbowFolds;
  vec3 color=vec3(.031,.023,.025)+skin*(.16+.84*light*light);
  color+=vec3(.131,.101,.085)*pow(shine,22.)*(.54+pores*.46+freckle*.18);
  color+=vec3(.42,.35,.28)*nail.x*pow(shine,72.);
  color*=ambient;
  // Diffuse light through the thin edges of the fingers, strongest
  // where a stroke has just removed the sand under the hand.
  color+=vec3(.39,.173,.072)*bounce*(.13+.46*tips+1.04*edge);
  color+=vec3(.57,.293,.127)*edge*(.17+.26*falloff+.58*bounce);
  color+=vec3(.07,.026,.011)*tips*(1.-normal.z);
  // The same unsteady light that catches the brass rim grazes the
  // arm as it passes the candle. Distances are full-frame pixels.
  vec3 source=flame.xyz-vec3(gl_FragCoord.xy,distance*${scale});
  float lamp=flame.w/(1.+dot(source,source)/22400.);
  float side=max(0.,dot(normal,normalize(source)));
  color+=vec3(.235,.102,.028)*lamp*(.086+side+.23*edge);
  color*=.17+.83*ao;
  // A few grains cling in the folds and next to the nails.
  float sand=step(.979,hash(floor(p*1.34)))*smoothstep(.62,.91,noise(p*1.34));
  color+=sand*dust*(tips+crease);
  color+=(hash(vec3(gl_FragCoord.xy,0.))-.5)*.015;
  gl_FragColor=vec4(color,1.);
}`
