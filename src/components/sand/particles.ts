import type { ExpoWebGLRenderingContext } from 'expo-gl';

import { rakeOffset } from './geometry';
import {
  DENSITY_GRID,
  PARTICLE_COUNT,
  PARTICLE_GRID,
  densitySplatFragmentShader,
  densitySplatVertexShader,
  hopShadowFragmentShader,
  hopShadowVertexShader,
  particleFragmentShader,
  particleInitPosShader,
  particleInitVelShader,
  particleStepPosShader,
  particleStepVelShader,
  particleVertexShader,
} from './particle-shaders';
import { SCREEN_QUAD, createCustomProgram, createProgram, drawQuad } from './program';

function createTarget(gl: ExpoWebGLRenderingContext, size: number, filter: number) {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const framebuffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(texture);
    return null;
  }
  return { texture, framebuffer };
}

export type ParticleSystem = ReturnType<typeof createParticleSystem>;

// Full-surface GPU discrete 3D sand bed: 147,456 (384×384) individual grains with
// additive density-balanced packing pressure, burial/exhumation, and hardware depth testing.
export function createParticleSystem(gl: ExpoWebGLRenderingContext) {
  const maxVtf = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) as number | null;
  if (!maxVtf || maxVtf < 3) {
    return {
      active: false,
      reset() {},
      step() {},
      draw() {},
      dispose() {},
    };
  }

  const posTargets = [createTarget(gl, PARTICLE_GRID, gl.NEAREST), createTarget(gl, PARTICLE_GRID, gl.NEAREST)];
  const velTargets = [createTarget(gl, PARTICLE_GRID, gl.NEAREST), createTarget(gl, PARTICLE_GRID, gl.NEAREST)];
  const densityTarget = createTarget(gl, DENSITY_GRID, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  if (posTargets.some((t) => !t) || velTargets.some((t) => !t) || !densityTarget) {
    for (const t of [...posTargets, ...velTargets, densityTarget]) {
      if (!t) continue;
      gl.deleteFramebuffer(t.framebuffer);
      gl.deleteTexture(t.texture);
    }
    return {
      active: false,
      reset() {},
      step() {},
      draw() {},
      dispose() {},
    };
  }

  const pos = posTargets as { texture: WebGLTexture; framebuffer: WebGLFramebuffer }[];
  const vel = velTargets as { texture: WebGLTexture; framebuffer: WebGLFramebuffer }[];
  const density = densityTarget;

  const initPos = createProgram(gl, particleInitPosShader, []);
  const initVel = createProgram(gl, particleInitVelShader, []);
  const densitySplat = createCustomProgram(
    gl,
    densitySplatVertexShader,
    densitySplatFragmentShader,
    'particleUv',
    ['posTex'] as const,
  );
  const stepUniforms = [
    'posTex', 'velTex', 'sandTex', 'densityTex', 'barFrom', 'barTo',
    'offsetFrom', 'offsetTo', 'direction', 'sweep', 'dt', 'blade', 'seed',
  ] as const;
  const stepVel = createProgram(gl, particleStepVelShader, stepUniforms);
  const stepPos = createProgram(gl, particleStepPosShader, stepUniforms);
  const hopShadow = createCustomProgram(
    gl,
    hopShadowVertexShader,
    hopShadowFragmentShader,
    'particleUv',
    ['posTex', 'velTex', 'sandTex', 'resolution'] as const,
  );
  const render = createCustomProgram(
    gl,
    particleVertexShader,
    particleFragmentShader,
    'particleUv',
    ['posTex', 'velTex', 'sandTex', 'resolution', 'angle', 'rakeOffset', 'blade'] as const,
  );

  gl.useProgram(densitySplat.program);
  gl.uniform1i(densitySplat.uniforms.posTex, 0);
  for (const prog of [stepVel, stepPos]) {
    gl.useProgram(prog.program);
    gl.uniform1i(prog.uniforms.posTex, 0);
    gl.uniform1i(prog.uniforms.velTex, 1);
    gl.uniform1i(prog.uniforms.sandTex, 2);
    gl.uniform1i(prog.uniforms.densityTex, 3);
  }
  for (const prog of [hopShadow, render]) {
    gl.useProgram(prog.program);
    gl.uniform1i(prog.uniforms.posTex, 0);
    gl.uniform1i(prog.uniforms.velTex, 1);
    gl.uniform1i(prog.uniforms.sandTex, 2);
  }

  const screen = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, screen);
  gl.bufferData(gl.ARRAY_BUFFER, SCREEN_QUAD, gl.STATIC_DRAW);

  const uvs = new Float32Array(PARTICLE_COUNT * 2);
  for (let y = 0; y < PARTICLE_GRID; y++) {
    for (let x = 0; x < PARTICLE_GRID; x++) {
      const i = (y * PARTICLE_GRID + x) * 2;
      uvs[i] = (x + 0.5) / PARTICLE_GRID;
      uvs[i + 1] = (y + 0.5) / PARTICLE_GRID;
    }
  }
  const uvBuffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

  let posCur = 0;
  let velCur = 0;
  let tickCount = 0;

  function drawState(framebuffer: WebGLFramebuffer) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, PARTICLE_GRID, PARTICLE_GRID);
    drawQuad(gl, screen);
  }

  function bindParticleUvs() {
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  function splatDensity() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, density.framebuffer);
    gl.viewport(0, 0, DENSITY_GRID, DENSITY_GRID);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(densitySplat.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pos[posCur].texture);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    bindParticleUvs();
    gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);
    gl.disable(gl.BLEND);
  }

  function bindStepUniforms(
    prog: typeof stepVel,
    sandTexture: WebGLTexture,
    fromAngle: number,
    toAngle: number,
    direction: number,
    dt: number,
    blade: boolean,
    seed: number,
  ) {
    gl.useProgram(prog.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pos[posCur].texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, vel[velCur].texture);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, sandTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, density.texture);
    gl.uniform2f(prog.uniforms.barFrom, Math.cos(fromAngle), Math.sin(fromAngle));
    gl.uniform2f(prog.uniforms.barTo, Math.cos(toAngle), Math.sin(toAngle));
    gl.uniform1f(prog.uniforms.offsetFrom, rakeOffset(fromAngle));
    gl.uniform1f(prog.uniforms.offsetTo, rakeOffset(toAngle));
    gl.uniform1f(prog.uniforms.direction, direction);
    gl.uniform1f(prog.uniforms.sweep, Math.abs(toAngle - fromAngle));
    gl.uniform1f(prog.uniforms.dt, dt);
    gl.uniform1f(prog.uniforms.blade, blade ? 1 : 0);
    gl.uniform1f(prog.uniforms.seed, seed);
  }

  return {
    active: true,
    reset() {
      gl.useProgram(initPos.program);
      drawState(pos[posCur].framebuffer);
      gl.useProgram(initVel.program);
      drawState(vel[velCur].framebuffer);
      tickCount = 0;
    },
    step(
      sandTexture: WebGLTexture,
      fromAngle: number,
      toAngle: number,
      dt: number,
      direction: number,
      blade: boolean,
    ) {
      if (dt <= 0) return;
      const substeps = Math.abs(toAngle - fromAngle) > 0.015 ? 3 : 2;
      const subDt = dt / substeps;
      for (let i = 1; i <= substeps; i++) {
        tickCount = (tickCount + 1) % 4096;
        const a0 = fromAngle + (toAngle - fromAngle) * (i - 1) / substeps;
        const a1 = fromAngle + (toAngle - fromAngle) * i / substeps;
        const seed = tickCount * 0.137;

        splatDensity();

        bindStepUniforms(stepVel, sandTexture, a0, a1, direction, subDt, blade, seed);
        drawState(vel[1 - velCur].framebuffer);
        velCur = 1 - velCur;

        bindStepUniforms(stepPos, sandTexture, a0, a1, direction, subDt, blade, seed);
        drawState(pos[1 - posCur].framebuffer);
        posCur = 1 - posCur;
      }
    },
    draw(
      sandTexture: WebGLTexture,
      width: number,
      height: number,
      angle: number,
      blade: boolean,
    ) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pos[posCur].texture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, vel[velCur].texture);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, sandTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      bindParticleUvs();

      // 1. Cast shadows on the bed ONLY for airborne hopping grains (resting grains culled in VS).
      gl.useProgram(hopShadow.program);
      gl.uniform2f(hopShadow.uniforms.resolution, width, height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);
      gl.disable(gl.BLEND);

      // 2. All 147,456 solid 3D mineral grains sorted cleanly by hardware depth buffer.
      gl.useProgram(render.program);
      gl.uniform2f(render.uniforms.resolution, width, height);
      gl.uniform1f(render.uniforms.angle, angle);
      gl.uniform1f(render.uniforms.rakeOffset, rakeOffset(angle));
      gl.uniform1f(render.uniforms.blade, blade ? 1 : 0);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);
      gl.disable(gl.DEPTH_TEST);
    },
    dispose() {
      for (const { texture, framebuffer } of [...pos, ...vel, density]) {
        gl.deleteFramebuffer(framebuffer);
        gl.deleteTexture(texture);
      }
      gl.deleteBuffer(screen);
      gl.deleteBuffer(uvBuffer);
      gl.deleteProgram(initPos.program);
      gl.deleteProgram(initVel.program);
      gl.deleteProgram(densitySplat.program);
      gl.deleteProgram(stepVel.program);
      gl.deleteProgram(stepPos.program);
      gl.deleteProgram(hopShadow.program);
      gl.deleteProgram(render.program);
    },
  };
}
