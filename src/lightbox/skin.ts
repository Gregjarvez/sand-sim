// Shading in camera space. Rest coordinates keep skin detail and nail beds
// attached to the surface as the fingers articulate.
export const vertexShader = `
attribute vec3 rest;
varying vec3 p, n;
void main() {
  p = rest;
  n = normalMatrix * normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`
export const fragmentShader = `
varying vec3 p, n;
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
float nail(vec3 center, vec2 size, float tilt) {
  vec3 d = p-center;
  vec2 uv = vec2(d.x-tilt*d.y,d.y)/size;
  vec2 q = abs(uv);
  return (1.-smoothstep(.81,1.08,length(q*q))) * smoothstep(-4.,-1.,d.z);
}
void main() {
  vec3 normal = normalize(n);
  float pores = noise(p*1.71)-.5;
  float warmth = noise(p*.094)-.5;
  float grain = hash(vec3(gl_FragCoord.xy,0.))-.5;
  float nails = nail(vec3(-18.8,172.,-6.),vec2(4.95,6.65),.08)
        +nail(vec3(8.5,181.,-2.),vec2(5.2,7.),.12)
        +nail(vec3(36.5,166.,-9.),vec2(4.9,6.5),.19)
        +nail(vec3(53.,139.,-16.),vec2(3.95,5.1),.22);
  vec3 key = normalize(vec3(-.84,.43,.19));
  float light = max(0.,.44+.56*dot(normal,key));
  float shine = max(0.,dot(normal,normalize(key+vec3(0.,0.,1.))));
  float edge = pow(max(0.,1.-normal.z),2.);
  float falloff = smoothstep(-240.,80.,p.y);
  float tips = smoothstep(94.,181.,p.y);
  vec3 skin = vec3(.162,.074,.051) * (.76 + warmth*.14+pores*.14);
  skin += vec3(.07,.029,.018)*tips;
  skin += vec3(.18,.124,.084)*nails;
  vec3 color = vec3(.036,.029,.032)+skin*(.32+1.7*light*light);
  color += vec3(.20,.121,.075)*pow(shine,19.)*(.62+pores);
  color += vec3(.39,.24,.17)*nails*pow(shine,57.);
  color += vec3(.44,.236,.097)*edge*(.27+.69*falloff);
  color += vec3(.12,.052,.023)*tips*(1.-normal.z);
  color *= .41+.59*falloff;
  color *= .94 + .06*noise(.021*p);
  color += grain*.024;
  gl_FragColor = vec4(color,1.);
}`
