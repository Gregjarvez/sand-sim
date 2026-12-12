import * as T from 'three'
import flow from './flow.glsl?raw'

export function dune(uniforms: Record<string, T.IUniform>) {
  // Under the freely moving top layer is a continuous packed bed.
  const geometry = new T.PlaneGeometry(1, 1, 512, 176)
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader:
      flow +
      `
      varying vec3 point;
      varying float age;
      varying vec2 grainUV;
      void main(){
        float a=uv.x*tau;
        float x=uv.y;
        vec2 p=axis(a)*x*radius;
        age=transit(x,a);
        point=vec3(p.x,mound(x,a),p.y);
        grainUV=vec2(uv.x,age);
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:
      flow +
      `
      varying vec3 point;
      varying float age;
      varying vec2 grainUV;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      void main(){
        vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
        vec3 eye=normalize(cameraPosition-point);
        // Sample the packed crystals in a moving coordinate system to keep
        // the roughness attached to the sand during a camera move.
        float r=length(point.xz);
        vec2 grid=vec2(grainUV.x*round(1420./size),(age-time)*round(110./size));
        float g=hash(mod(floor(grid),vec2(round(1420./size),duration*round(110./size))));
        vec3 colour=pigment(age,(g-.5)*.024);
        float grit=.54+.76*g+.3*pow(g,9.);
        float occlusion=.66+.34*smoothstep(.12,.33,r);
        gl_FragColor=vec4(illuminate(normal,eye,colour)*grit*occlusion,1.);
      }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  return mesh
}
