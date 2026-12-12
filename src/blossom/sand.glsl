uniform sampler2D relief;
uniform vec3 base, accent, key;
uniform float pulse, phase, size, pixels, amount, strength;
varying vec3 colour;
varying float sparkle;
varying vec2 lightDir;
const float tau=6.28318530718;
void main(){
  #ifdef GRAINS
    float az=position.x;
    // Dense crystals at the centre, scattered dust in the unlit margin.
    float r=3.52*sqrt(position.y)+2.25*pow(position.y,25.);
    float z=position.z;
    float grit=fract(z*389.11);
    float beat=pulse-r*1.57;
    float shuffle=amount*(.6+.4*z);
    r+=.024*shuffle*sin(beat+.25*z)*smoothstep(.0,.3,r);
    az+=.009*shuffle*sin(beat+phase);
  #else
    float az=uv.x;
    float r=uv.y*6.;
    float z=.32;
    float grit=.42;
  #endif
  vec2 at=vec2(az,r/6.);
  vec4 field=texture2D(relief,at);
  float h=field.x*3.-.18;
  vec2 x=vec2(1./768.,0.),y=vec2(0.,1./384.);
  float da=3.*(texture2D(relief,at+x).x-texture2D(relief,at-x).x)/(2.*x.x*tau*max(r,.08));
  float dr=3.*(texture2D(relief,at+y).x-texture2D(relief,at-y).x)/(12.*y.y);
  vec2 radial=vec2(sin(az*tau),cos(az*tau));
  vec2 tangent=vec2(radial.y,-radial.x);
  vec2 slope=radial*dr+tangent*da;
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  vec2 p=r*radial;
  float jump=0.;
  #ifdef GRAINS
    float t=fract(beat/tau+.075+.19*(z-.5));
    float flight=.17+.17*grit;
    float u=min(t/flight,1.);
    float arc=4.*u*(1.-u);
    float scatter=fract(z*92.41+position.y*513.);
    jump=amount*arc*pow(scatter,24.)*(.1+1.28*field.w);
    h+=.004+.016*z+jump;
    p+=jump*(radial*(.17+.25*grit)+tangent*(z-.5)*.51);
  #endif
  vec3 point=vec3(p.x,h,p.y);
  vec3 eye=normalize(cameraPosition-point);
  vec4 camera=viewMatrix*vec4(point,1.);
  gl_Position=projectionMatrix*camera;
  gl_PointSize=clamp(pixels*size*(.009+.0105*grit)/(-camera.z),1.,18.);
  float amountOfGold=smoothstep(.06,.76,field.y+(z-.5)*.16+.32*jump);
  vec3 dye=mix(base,accent,amountOfGold*strength);
  float edge=1.-smoothstep(2.53,3.57,r);
  float floorLight=.025+.975*edge;
  float occlusion=.33+.67*smoothstep(.0,.65,field.z);
  float scatterLight=.21+.21*max(0.,n.y);
  float front=max(0.,dot(n,key));
  float back=pow(1.-max(dot(n,eye),0.),2.);
  float diffuse=scatterLight+1.38*front+.55*back;
  colour=dye*floorLight*mix(.35,1.,edge)*occlusion*diffuse;
  colour*=1.-.75*smoothstep(3.20,4.5,r);
  colour+=.21*accent*pow(grit,12.)*(1.-edge)*(1.-smoothstep(3.23,4.74,r));
  colour+=jump*(accent*.84+.26);
  colour*=.57+.67*z+.17*grit;
  sparkle=pow(grit,27.)*(.65+.35*sin(17.*dot(n,eye)+z*27.))*floorLight;
  lightDir=normalize((viewMatrix*vec4(key,0.)).xy);
}
