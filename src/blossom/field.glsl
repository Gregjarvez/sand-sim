// Polar height, pigment, ambient occlusion and launch energy. Each whorl is
// offset by half a petal and responds later as the pulse travels outwards.
uniform float phase, pulse, lobes, amount, seed;
const float tau=6.28318530718;
float sq(float x){ return x*x; }
float bell(float x){return exp(-x*x);}
void main(){
  float a=gl_FragCoord.x*tau/768.;
  float r=gl_FragCoord.y*6./384.;
  float beat=pulse-r*1.57;
  float swell=.5+.5*cos(beat);
  float turn=.38*sin(phase+.5)+.22*sin(beat+.5)*amount;
  float theta=(a+turn)*lobes+seed;
  float arc=.5+.5*cos(theta-.75*r);
  float wave=cos(11.*r-2.*pulse+.69*arc);
  float bed=.035+.023*wave+.011*cos(29.*r+2.3*arc-beat)+.007*sin(61.*r-2.*pulse);
  float outer=1.-smoothstep(2.28,3.98,r);
  float h=bed*(.32+.68*outer)*(.54+amount);
  float pigment=.19+.10*wave;
  float vitality=0.;
  float bounce=0.;
  for(int j=0;j<3;j++){
    float i=float(j);
    float size=1.-i*.262;
    float lobe=theta+.46*r+.68*i-3.14159265*i;
    float mid=(1.69+.16*sin(beat))*size;
    float lengthwise=(r-mid)/(size*1.04);
    float crosswise=sin(.5*lobe)*1.28;
    // Fold the outer end into a point, with a narrow secondary vein
    // running back down the crown of each ridge.
    float d=sqrt(sq(lengthwise)+sq(crosswise)*(1.+.62*lengthwise)+.0001);
    float rise=1.-smoothstep(.05,1.04,d);
    float lip=bell((d-.80)*8.);
    float line=bell((d-.69)*29.);
    float rib=bell(crosswise*11.)*(1.-smoothstep(.44,.86,d));
    float sheet=rise+.145*lip+.115*rib;
    float height=sheet*(.76+.091*i)*(.17+amount*(.24+1.14*swell));
    float cover=smoothstep(-.055,.075,height-h)*smoothstep(.002,.12,sheet);
    // Pigment layers exposed where the petal breaks the surface.
    float colour=.015+.06*rise+.66*lip+.39*line+.86*rib
       +.09*cos(d*27.+1.6*cos(beat))+.28*bell((d-.34)*8.);
    pigment=mix(pigment,colour,cover);
    vitality=max(vitality,sheet);
    bounce=max(bounce,(.3*lip+.84*rise+.42*rib)*pow(swell,3.));
    h=max(h,height)+.027*bell((height-h)*13.)*rise;
  }
  float bud=bell(r*2.8);
  float heart=bud*(.48+amount*(.36+1.29*swell));
  h=max(h,heart);
  pigment=mix(pigment,.86+.12*cos(55.*r),smoothstep(.01,.3,bud));
  vitality=max(vitality,bud);
  bounce=max(bounce,bud*pow(swell,3.));
  float rim=bell((r-2.91-.04*cos(theta))/.038)+.6*bell((r-3.06)/.024);
  h+=rim*.058+.019*outer*sin(44.*r+.86*cos(theta));
  pigment+=rim*.71;
  // Store in a unit range so WebGL 2 devices without float targets work too.
  gl_FragColor=vec4((h+.18)/3.,clamp(pigment,0.,1.),clamp(vitality,0.,1.),clamp(bounce,0.,1.));
}
