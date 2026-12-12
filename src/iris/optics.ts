import * as T from 'three'

// Mirror the actual moving sculpture in the orb, then add the softbox panels
// outside the set. Work in linear light until the final lens pass.
export function gilt(map: T.CubeTexture) {
  return new T.ShaderMaterial({
    uniforms: { reflection: { value: map } },
    vertexShader: `
      varying vec3 world;
      varying vec3 axis;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        world=p.xyz;
        axis=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      uniform samplerCube reflection;
      varying vec3 world;
      varying vec3 axis;
      float panel(vec3 r, vec3 direction, vec2 extent, float softness){
        vec3 d=normalize(direction);
        vec3 u=normalize(cross(vec3(0.,1.,0.),d));
        vec3 v=cross(d,u);
        vec2 local=abs(vec2(dot(r,u),dot(r,v)))-extent;
        return step(0.,dot(r,d))*(1.-smoothstep(-softness,softness,max(local.x,local.y)));
      }
      void main(){
        vec3 n=normalize(axis);
        vec3 view=normalize(cameraPosition-world);
        vec3 r=reflect(-view,n);
        vec3 gold=vec3(1.,.49,.119);
        vec3 env=textureCube(reflection,r).rgb;
        float f=pow(1.-max(0.,dot(view,n)),4.);
        float sky=smoothstep(-.4,.91,r.y);
        vec3 c=.055+sky*vec3(1.18,1.05,.98)+env*1.25;
        c+=panel(r,vec3(-.85,.85,.62),vec2(.52,.20),.048)*5.2;
        c+=panel(r,vec3(.92,.23,-.35),vec2(.088,.83),.035)*3.7;
        c+=panel(r,vec3(-.9,.08,-.53),vec2(.077,.63),.03)*2.1;
        c+=panel(r,vec3(.16,.74,-.92),vec2(.68,.08),.025)*3.9;
        c*=1.-.86*panel(r,vec3(.56,.32,.63),vec2(.20,.57),.11);
        c*=mix(gold,vec3(1.),f);
        gl_FragColor=vec4(c+vec3(.45,.26,.09)*f,1.);
      }`,
  })
}
