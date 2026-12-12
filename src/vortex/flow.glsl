// Head is the flight time still to go before a grain goes over the edge.
// A path is labelled by its azimuth there, and the time it will arrive.
// Use these same coordinates for grain motion and for the stratified bed.
uniform float arms, depth, strength, scale, cycles, seconds, period, seed;
uniform vec3 sand, accent, lightDir;
const float TAU = 6.283185307;
const float lip = .94;
float head(float x) { return x*(.41+.035*x); }
float winding(float x) { return .72*log(1.+x/lip)+.042*x; }
float layers(float az,float arrival) {
  float angle=TAU*arrival/period;
  return arms*az+cycles*angle+seed+.24*sin(3.*az-angle+.87*seed)+.11*cos(5.*az+angle);
}
float rim(float az) {
  return .045*sin(5.*az+seed)+.016*cos(9.*az-seed)+.008*sin(17.*az);
}
vec3 shape(float x,float az,float stripe) {
  float a=az-winding(x);
  float r=lip+x+rim(az)*exp(-x*2.);
  float throat=(.64+depth*1.3)*exp(-.78*x);
  float groove=.5+.5*sin(stripe-.49);
  float bank=.85*groove-.32*groove*groove+.26*cos(2.*stripe+.96);
  float dunes=(.14+.39*depth)*bank*smoothstep(.0,1.1,x);
  float ridges=.026*cos(5.*stripe+.5*sin(7.*az))+.009*cos(9.*stripe+sin(11.*az));
  float y=.4-throat+dunes+ridges*smoothstep(.12,1.6,x);
  return vec3(r*sin(a),y,r*cos(a));
}
vec3 pigment(float f) {
  float band=.5+.5*sin(f);
  float field=smoothstep(.43,.59,band);
  vec3 c=mix(sand,accent,strength*field);
  float seam=smoothstep(.975,.998,cos(f+1.05));
  float silk=smoothstep(.72,.98,cos(f-2.85));
  c=mix(c,vec3(1.,.84,.59),strength*(.88*seam+.72*silk));
  c*=.97+.10*cos(f*4.+1.)+.07*cos(f*9.)+.045*sin(f*17.);
  return c;
}
vec3 shade(vec3 n,float f,float x,vec3 p) {
  vec3 eye=normalize(cameraPosition-p);
  float direct=max(0.,dot(n,lightDir));
  float bounce=.22+.16*n.y;
  float ao=.12+.88*smoothstep(-.03,1.45,x);
  vec3 warm=vec3(1.76,1.58,1.42)*direct+vec3(.82,.93,1.11)*bounce;
  vec3 c=pigment(f);
  float edge=pow(1.-clamp(dot(eye,n),0.,1.),3.);
  return ao*(c*warm+edge*(c+.12)*.45);
}
