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
void finger(vec3 tip, vec2 size, float tilt, vec2 creases, inout vec4 plate, inout float folds) {
  vec3 d=p-tip;
  float across=d.x-tilt*d.y;
  vec2 uv=vec2(across,d.y)/size;
  float shape=length(uv*uv*vec2(1.+.16*uv.y,1.));
  float dorsal=smoothstep(-4.5,-1.1,d.z);
  float mask=(1.-smoothstep(.85,1.05,shape))*dorsal;
  plate+=vec4(mask,bell((shape-1.095)*6.5)*dorsal,mask*smoothstep(.64,.86,uv.y),
    mask*max(0.,1.-uv.x*uv.x)*.48);
  float u=d.y+.052*across*across;
  vec2 q=vec2(u)+creases;
  float ridges=bell(q.x*.3)+bell(q.y*.26);
  folds+=ridges*bell(across/6.)*dorsal*(.52+.32*sin(u*3.55)+.16*sin(u*6.6));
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
  float pores=noise(p*1.48)-.5;
  float freckle=noise(p*.43)-.5;
  float warmth=noise(p*.087)-.5;
  float fine=noise(p*.8)-.5;
  float back=smoothstep(-6.,4.,p.z);
  float palm=back*smoothstep(-25.,20.,p.y)*(1.-smoothstep(81.,114.,p.y));
  float y=p.y;
  float tendons=0., knuckles=0.;
  vec4 knuckleX=vec4(-23.,-2.,18.,35.);
  vec4 knuckleY=vec4(89.,92.,85.,74.);
  for(int i=0;i<4;i++) {
    float dx=p.x-mix(knuckleX[i]*.54,knuckleX[i],(y+16.)/(knuckleY[i]+16.));
    tendons+=bell(dx/3.5);
    knuckles+=pad(vec2(dx,y-knuckleY[i]),vec2(7.4,9.));
  }
  float vein=abs(noise(vec3(p.x*.084+.002*y, y*.016, .5+warmth*.4))-.54);
  float veins=bell(vein*16.)*palm;
  vec4 nail=vec4(0.);
  float crease=0.;
  finger(vec3(-19.,171.5,-6.),vec2(5.15,6.8),.09,vec2(14.,38.),nail,crease);
  finger(vec3(8.4,180.,-2.),vec2(5.5,7.2),.12,vec2(14.,42.),nail,crease);
  finger(vec3(36.3,165.,-9.),vec2(5.1,6.6),.21,vec2(14.,38.),nail,crease);
  finger(vec3(53.,138.5,-16.),vec2(4.45,5.8),.29,vec2(11.,30.),nail,crease);
  float height=palm*(2.4*knuckles+(.57+.64*tension)*tendons)+.19*veins
    +nail.w-.072*nail.y-.175*crease+(.058*pores+.048*freckle+.063*fine)*(1.-nail.x);
  // Perturb the normal in millimetres rather than screen coordinates.
  vec3 a=dFdx(pos),b=dFdy(pos);
  vec3 u=cross(b,normal),v=cross(normal,a);
  float det=dot(a,u);
  vec3 gradient=(u*dFdx(height)+v*dFdy(height))*sign(det)/max(.12,abs(det));
  normal=normalize(normal-gradient*.76);
  vec3 key=normalize(vec3(-.75,.36,.45));
  float light=max(0.,.38+.62*dot(normal,key));
  float shine=max(0.,dot(normal,normalize(key+vec3(0.,0.,1.))));
  float edge=pow(1.-clamp(normal.z,0.,1.),2.);
  float tips=smoothstep(99.,177.,p.y);
  float falloff=smoothstep(-270.,90.,p.y);
  float distance=max(0.,pos.z-contactZ);
  vec2 uv=(gl_FragCoord.xy-vec2(78.,280.)+normal.xy*(12.+distance*.36))/vec2(924.,1360.);
  float border=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  vec3 spill=texture2D(tray,uv,1.+distance*.022).rgb*smoothstep(-.075,.015,border);
  float bounce=spill.g*exp(-distance*.009);
  float ambient=.54+.46*falloff;
  vec3 skin=vec3(.363,.193,.137)*(1.+.18*warmth+.09*freckle+.07*pores);
  skin+=vec3(.068,.008,.003)*(knuckles*palm+tips+.8*crease);
  skin-=vec3(.048,.009,.004)*veins;
  skin=mix(skin,vec3(.56,.328,.249)+.045*warmth,nail.x);
  skin+=nail.z*vec3(.105,.129,.10);
  skin*=1.-.156*nail.y-.25*crease;
  vec3 color=vec3(.031,.024,.028)+skin*(.135+.87*light*light);
  color+=vec3(.138,.099,.074)*pow(shine,23.)*(.65+pores*.34);
  color+=vec3(.45,.353,.255)*nail.x*pow(shine,92.);
  color*=ambient;
  // Diffuse light through the thin edges of the fingers, strongest
  // where a stroke has just removed the sand under the hand.
  color+=vec3(.45,.176,.064)*bounce*(.11+.57*tips+1.22*edge);
  color+=vec3(.68,.34,.14)*edge*(.14+.32*falloff+.7*bounce);
  color+=vec3(.07,.026,.011)*tips*(1.-normal.z);
  color*=.22+.78*ao;
  // A few grains cling in the folds and next to the nails.
  float sand=step(.979,hash(floor(p*1.34)))*smoothstep(.62,.91,noise(p*1.34));
  color+=sand*vec3(.24,.136,.062)*(tips+crease);
  color+=(hash(vec3(gl_FragCoord.xy,0.))-.5)*.015;
  gl_FragColor=vec4(color,1.);
}`
