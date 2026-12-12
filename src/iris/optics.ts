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

export function lens(renderer: T.WebGLRenderer, width: number, height: number) {
  const target = new T.WebGLRenderTarget(width, height, {
    depthTexture: new T.DepthTexture(width, height),
    samples: 4,
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
  })
  const material = new T.ShaderMaterial({
    uniforms: {
      frame: { value: target.texture },
      depth: { value: target.depthTexture },
      size: { value: new T.Vector2(width, height) },
      focus: { value: 10 },
    },
    vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
      varying vec2 st;
      uniform sampler2D frame;
      uniform sampler2D depth;
      uniform vec2 size;
      uniform float focus;
      float coc(vec2 p){
        float z=texture2D(depth,p).r;
        float d=4./(40.-39.9*z);
        float dist=abs(d-focus);
        return smoothstep(1.2,8.,dist);
      }
      void main(){
        float blur=coc(st);
        vec3 c=texture2D(frame,st).rgb;
        if(blur>.005){
          vec2 off=vec2(1.,0.);
          float weight=1.;
          float aperture=blur*.013*min(size.x,size.y);
          for(int i=0;i<24;i++){
            vec2 p=st+off*sqrt((float(i)+.5)/24.)*aperture/size;
            float w=smoothstep(.0,.6,coc(p)+.08);
            c+=texture2D(frame,p).rgb*w;
            weight+=w;
            off=mat2(-.737369,.67549,-.67549,-.737369)*off;
          }
          c/=weight;
        }
        vec2 xy=st-.5;
        c*=1.04-.66*dot(xy,xy);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5)/255.;
      }`,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  const screen = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  screen.add(quad)
  // Use a separate linear buffer only during export. The live path never
  // reads previous frames, so a seek cannot leave a ghost image.
  let sum: T.WebGLRenderTarget | undefined
  const add = new T.ShaderMaterial({
    blending: T.AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { image: { value: target.texture }, weight: { value: 1 } },
    vertexShader: material.vertexShader,
    fragmentShader: `
      varying vec2 st;
      uniform sampler2D image;
      uniform float weight;
      void main(){gl_FragColor=vec4(texture2D(image,st).rgb*weight,1.);}
    `,
  })
  return {
    render(scene: T.Scene, eye: T.PerspectiveCamera, focus: number, index: number, samples: number) {
      renderer.setRenderTarget(target)
      renderer.render(scene, eye)
      if (samples > 1) {
        sum ??= new T.WebGLRenderTarget(width, height, { depthBuffer: false, type: target.texture.type })
        renderer.setRenderTarget(sum)
        add.uniforms.weight.value = 1 / samples
        quad.material = add
        renderer.autoClear = index === 0
        renderer.render(screen, camera)
        renderer.autoClear = true
        quad.material = material
        if (index + 1 < samples) return
        material.uniforms.frame.value = sum.texture
      } else material.uniforms.frame.value = target.texture
      renderer.setRenderTarget(null)
      material.uniforms.focus.value = focus
      renderer.render(screen, camera)
    },
    dispose() {
      sum?.dispose()
      add.dispose()
      target.dispose()
      quad.geometry.dispose()
      material.dispose()
    },
  }
}
