import * as T from 'three'
import flow from './flow.glsl?raw'

const vertex =
  flow +
  `
uniform float pixels;
varying vec3 colour;
varying float sparkle;
varying vec2 key;
void main(){
  float a=position.x*tau+seed;
  vec2 dir=axis(a);
  float rand=position.z;
  vec3 p;
  float age;
  float scale=1.;
  float light=1.;
  float grain=fract(117.71*rand+position.y*19.1);
  vec3 n=vec3(dir.x,.65,dir.y);
  #if defined(BED)
    // Invert the travel time integral so grains slow as the front widens.
    float window=duration/max(1.,floor(duration/5.25));
    age=fract(position.y+time/window)*window;
    float q=age/lane(a);
    if(q>1.){gl_Position=vec4(2.,2.,2.,1.);return;}
    float x=(sqrt(.2916+1.84*q)-.54)/.92;
    float h=mound(x,a);
    float dx=(mound(x+.003,a)-h)/(.003*radius);
    float da=(mound(x,a+.005)-h)/(.005*radius*max(.035,x));
    n=normalize(vec3(-dir.x*dx-dir.y*da,1.,-dir.y*dx+dir.x*da));
    float hop=max(0.,sin(age*63.+rand*tau));
    float lift=.004+.011*rand+.042*hop*pow(grain,12.)*exp(-age*.9);
    p=vec3(dir.x*x*radius,h+lift,dir.y*x*radius);
    scale=smoothstep(.004,.04,x);
    light=.59+.41*smoothstep(.05,.13,x);
  #elif defined(JET)
    // Work backwards from impact. The stream narrows as it accelerates.
    float window=duration/round(duration/.72);
    float left=fract(position.y+time/window)*window-window;
    age=left;
    float y=-left*(12.8+6.8*left);
    float width=.142+.029*sin(tau*band(age))+.012*sin(2.*tau*band(age)+1.);
    float r=width*sqrt(rand)*sqrt(12.8/max(2.,12.8+13.6*left));
    r+=.16*pow(grain,28.)*(.4+rand);
    vec2 drift=.014*axis(tau*band(age)*2.)+.009*axis(5.*tau*band(age));
    vec2 lateral=dir*r+drift;
    p=vec3(lateral.x,apex(age)+y-.065,lateral.y);
    light=.67+.67*rand;
    n=normalize(vec3(dir.x,.17+grain*.33,dir.y));
  #elif defined(SPLASH)
    float window=duration/round(duration/.57);
    age=fract(position.y+time/window)*window;
    float r=.105+(.33+1.27*grain)*age;
    float y=apex(age)-.073+age*(.21+2.26*pow(rand,3.)-7.7*age);
    p=vec3(dir.x*r,y,dir.y*r);
    scale=smoothstep(.0,.014,age)*(1.-smoothstep(.38,.5,age));
    light=1.18;
    n=normalize(n);
  #else
    // At the edge grains leave tangent to the slope, then accelerate freely.
    float window=duration/round(duration/.88);
    float fall=fract(position.y+time/window)*window;
    age=lane(a)+fall;
    float speed=radius/(1.46*lane(a));
    float groove=sin(a*67.+seed+1.66*sin(a*21.));
    float clump=.5+.24*groove+.14*cos(a*139.)+.12*sin(a*17.+.68*sin(band(age)*tau));
    float curtain=smoothstep(.18,.62,clump);
    if(grain>mix(.98,.26+.73*curtain,smoothstep(.01,.21,fall))){
      gl_Position=vec4(2.,2.,2.,1.);return;
    }
    float r=radius+fall*speed*(.72+.73*rand)+(.025+.095*fall)*(grain-.5);
    float y=mound(1.,a)-fall*(.75*speed+8.9*fall);
    p=vec3(dir.x*r,y,dir.y*r);
    n=normalize(vec3(dir.x,.22,dir.y));
    scale=(.81+.39*clump)*(1.-smoothstep(.57,.81,fall));
    light=(.55+.56*clump)*(.5+.62*rand);
  #endif
  vec4 camera=viewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*camera;
  float diameter=(.008+.0105*grain)*size;
  gl_PointSize=clamp(diameter*pixels*scale/(-camera.z),1.,18.);
  if(scale<.08){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 eye=normalize(cameraPosition-p);
  vec3 tint=pigment(age,(rand-.5)*.029+.072*(grain-.5)*pow(rand,8.));
  colour=illuminate(n,eye,tint)*light*(.64+.65*rand+.18*grain);
  sparkle=pow(grain,35.)*(.45+.55*cos(14.*dot(eye,n)+rand*32.))*light;
  key=normalize((viewMatrix*vec4(sun,0.)).xy);
}`
const fragment = `
varying vec3 colour;
varying float sparkle;
varying vec2 key;
void main(){
  vec2 q=(gl_PointCoord-.5)*vec2(2.,-2.);
  float r=dot(q,q);
  if(r>1.)discard;
  float facet=dot(q,key);
  float diffuse=.77+.37*sqrt(1.-r)+.38*facet;
  float glint=smoothstep(.29,.69,facet)*sparkle*.7;
  gl_FragColor=vec4(colour*diffuse+vec3(1.6,1.39,1.08)*glint,1.);
}`
export function grains(scene: T.Scene, uniforms: Record<string, T.IUniform>, small: boolean) {
  let state = 1173
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const pools = { BED: 395000, JET: 48000, SPLASH: 7800, SPILL: 225000 }
  for (const [kind, count] of Object.entries(pools)) {
    const geometry = new T.BufferGeometry()
    const data = Float32Array.from({ length: 3 * (small ? Math.round(count * 0.21) : count) }, random)
    geometry.setAttribute('position', new T.BufferAttribute(data, 3))
    const material = new T.ShaderMaterial({
      defines: { [kind]: 1 },
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
    })
    const points = new T.Points(geometry, material)
    points.frustumCulled = false
    scene.add(points)
  }
}
