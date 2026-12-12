import * as T from 'three'

// Both scene cameras use a 0.1–40 depth range for the depth of field pass.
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
