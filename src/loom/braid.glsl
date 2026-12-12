uniform float t,cycles,laps,strands,twist,seed,scale,strength;
uniform vec3 base,accent,sun;
attribute vec3 grain;
varying vec3 albedo;
varying float glint;
varying vec2 lightDir;
const float tau=6.283185307;

void main() {
  float i=floor(position.x*strands);
  float start=tau*i/strands;
  // Grains move through the braid continuously. Recycle only past the
  // edge of the frame on an integral number of passes per shot.
  float y=14.*(.5-fract(position.y+t*laps/tau));
  float w=.58+.92*twist;
  float beat=t*cycles;
  float pulse=.5+.5*cos(1.42*y+beat+seed);
  float az=w*y+.15*seed+start+.32*sin(beat+.88*y)+t;
  vec3 outward=vec3(sin(az),0.,cos(az));
  vec3 across=vec3(outward.z,0.,-outward.x);
  float span=.98-.19*smoothstep(3.,7.,strands);
  float radius=span*(.71+.51*pulse)+.053*sin(2.1*y+beat+start);
  vec3 center=outward*radius+vec3(.105*sin(.78*y+t),y,.087*cos(.75*y+t));
  vec3 tangent=normalize(vec3(0.,1.,0.)+across*radius*(w+.2816*cos(beat+.88*y)));
  vec3 binormal=cross(tangent,outward);
  // Roll the flattened cross section about the tangent. Ridge lines
  // stay attached to the strand as it turns from blade to broad face.
  float roll=.76+.81*sin(1.47*y+start+beat+.7*sin(.67*y+seed));
  vec3 wide=outward*cos(roll)+binormal*sin(roll);
  vec3 slim=binormal*cos(roll)-outward*sin(roll);
  float u=position.z*2.-1.;
  float h=sqrt(max(0.,1.-u*u));
  float v=(grain.x*2.-1.)*h;
  float width=(.52+.085*pulse)*min(1.28,sqrt(3./strands));
  float ridge=sin(16.*u+1.57*sin(y*2.+beat+start));
  float thickness=.143+.023*ridge+.023*cos(38.*u);
  vec3 point=center+wide*(u*width)+slim*(v*thickness);
  float mist=pow(grain.y,14.)*(.3+1.28*pulse*pulse);
  float a=tau*grain.z+1.8*y+t;
  point+=mist*(outward*cos(a)*.52+binormal*sin(a)*.44);
  vec4 camera=viewMatrix*vec4(point,1.);
  gl_Position=projectionMatrix*camera;
  float grainSize=fract(109.4*grain.y+173.1*grain.x);
  gl_PointSize=clamp((.0105+.010*grainSize)*scale/-camera.z,1.,17.);

  vec3 eye=normalize(cameraPosition-point);
  vec3 normal=normalize(wide*(u*.53-.19*ridge)+slim*(v+.002));
  float diffuse=max(0.,dot(sun,normal));
  float rim=pow(1.-abs(dot(normal,eye)),2.);
  float bounce=.26+.14*normal.y;
  float luster=smoothstep(.4,.94,grain.y);
  float rank=mod(i,3.);
  float line=u+.038*sin(4.*y+beat*2.+start)+.023*grain.z;
  float edge=smoothstep(.69,.74,abs(line));
  float vein=1.-smoothstep(.024,.041,abs(line+.41));
  vec3 tint=mix(base,accent,strength);
  vec3 pale=mix(tint,vec3(1.,.83,.56),strength*.88);
  vec3 primary=rank<.5?base:(rank<1.5?tint:mix(base,pale,.74*strength));
  vec3 paint=mix(primary,rank<.5?tint:base,.91*edge);
  paint=mix(paint,pale,max(vein,.49*edge));
  float band=.9+.19*ridge+.12*cos(u*38.);
  float occlusion=.48+.52*smoothstep(-1.3,.65,point.z);
  vec3 reflected=vec3(1.4,1.17,1.)*diffuse+vec3(.78,.92,1.)*bounce;
  albedo=(paint*(reflected+.5*rim)+.042*rim)*band*occlusion*(.58+.83*grain.z);
  glint=(.29+1.89*pow(grainSize,11.))*luster*occlusion;
  lightDir=normalize((viewMatrix*vec4(sun,0.)).xy);
}
