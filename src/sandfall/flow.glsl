// All phases refer to the time a grain arrived at the summit. The cone,
// free stream, splash and spill therefore agree at their shared boundaries.
uniform float time, cycles, duration, ridges, relief, size, seed, strength;
uniform vec3 base, accent, sun;
const float tau=6.283185307;
const float radius=2.85;
float sq(float x){return x*x;}
float band(float age){return (time-age)*cycles/duration+.17;}
vec2 axis(float a){return vec2(sin(a),cos(a));}
float folds(float a){
  return sin(a*ridges+seed)+.28*sin(a*(ridges+2.)-1.7*seed)+.16*cos(3.*a+.5)
    +.044*sin(23.*a+seed)+.019*cos(39.*a-1.);
}
float lane(float a){
  // Grain paths slow in the channels between ridges.
  return min(4.12,duration*.70)*(1.+.16*relief*folds(a));
}
float transit(float x,float a){
  return x*(.54+.46*x)*lane(a);
}
float apex(float age){
  return 2.07+.095*sin(tau*band(age))+.038*cos(2.*tau*band(age));
}
float mound(float x,float a){
  float age=transit(x,a);
  float phase=tau*band(age);
  float crown=apex(age)*(1.-x);
  float flute=folds(a)*.23*relief*sin(3.14159*x);
  float surge=.049*sin(phase*2.+.8*folds(a))*sin(3.14159*x);
  float ripple=.009*sin(phase*6.+.51*sin(a*19.+1.8*x))+.006*cos(a*35.+x*7.);
  return crown+flute+surge+smoothstep(.015,.24,x)*ripple-.03*exp(-x*x*780.);
}
vec3 pigment(float age,float scatter){
  float f=fract(band(age)+scatter);
  // A narrower seam of pale quartz separates successive coloured pours.
  float vein=smoothstep(.42,.455,f)*(1.-smoothstep(.505,.53,f));
  float pigmentMix=smoothstep(.015,.062,f)*(1.-smoothstep(.46,.51,f));
  vec3 pigment=mix(base,accent,strength*pigmentMix);
  pigment=mix(pigment,vec3(1.,.87,.66),strength*vein*.94);
  float streak=1.-smoothstep(.012,.037,abs(f-.82));
  pigment*=1.+strength*(.21*cos(f*tau*2.)-.46*streak);
  return pigment;
}
vec3 illuminate(vec3 n,vec3 eye,vec3 colour) {
  float fill=.145+.125*n.y;
  float diffuse=max(dot(sun,n),0.);
  float rim=pow(1.-clamp(dot(eye,n),0.,1.),3.);
  return colour*(vec3(.83,.93,1.)*fill+vec3(1.34,1.19,1.04)*diffuse)+
      (colour+.14)*rim*.61;
}
