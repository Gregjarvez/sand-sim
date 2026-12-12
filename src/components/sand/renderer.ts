import type { ExpoWebGLRenderingContext } from 'expo-gl';

import { rakeOffset } from './geometry';
import { createHeightField } from './height-field';
import { createParticleSystem } from './particles';
import { SCREEN_QUAD, createProgram, drawQuad } from './program';
import { fragmentShader, objectsFragmentShader } from './shaders';

// Small slips and rolling surface particles finish in a fraction of a second;
// keep simulating briefly after the rake stops so abandoned heaps collapse and
// cascading grains come fully to rest, then sleep until the next movement.
const SETTLE_SECONDS = 1.8;

// Twelve-toothed rake arms, or a flat blade on each arm.
export type RakeTool = 'teeth' | 'blade';

export type SandState = {
  tool: RakeTool;
  angle: number;
  direction: number;
  resetId: number;
  playing: boolean;
  speed: number;
};

export function turnRake(state: SandState, delta: number) {
  if (delta !== 0) state.direction = Math.sign(delta);
  state.angle += delta;
}

export function createRenderer(gl: ExpoWebGLRenderingContext, state: SandState) {
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, SCREEN_QUAD, gl.STATIC_DRAW);
  const field = createHeightField(gl);
  const particles = createParticleSystem(gl);
  const scene = createProgram(
    gl,
    fragmentShader,
    ['resolution', 'angle', 'rakeOffset', 'direction', 'blade', 'poreMode', 'sand', 'grainField'] as const,
  );
  const foreground = createProgram(
    gl,
    objectsFragmentShader,
    ['resolution', 'angle', 'rakeOffset', 'blade', 'sand'] as const,
  );
  gl.useProgram(scene.program);
  gl.uniform1i(scene.uniforms.sand, 0);
  gl.uniform1i(scene.uniforms.grainField, 1);
  gl.useProgram(foreground.program);
  gl.uniform1i(foreground.uniforms.sand, 0);
  field.reset();
  particles.reset();
  let simulatedAngle = state.angle;
  let resetId = state.resetId;
  let quiet = 0;

  return {
    // Returns whether the sand or particles changed.
    advance(dt: number) {
      if (state.resetId !== resetId) {
        resetId = state.resetId;
        field.reset();
        particles.reset();
        simulatedAngle = state.angle;
        quiet = 0;
      }
      quiet = state.angle === simulatedAngle ? quiet + dt : 0;
      if (quiet > SETTLE_SECONDS) return false;
      const isBlade = state.tool === 'blade';
      field.move(simulatedAngle, state.angle, dt, state.direction, isBlade);
      particles.step(field.texture, simulatedAngle, state.angle, dt, state.direction, isBlade);
      simulatedAngle = state.angle;
      return true;
    },
    draw() {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      const offset = rakeOffset(state.angle);
      const isBlade = state.tool === 'blade' ? 1 : 0;

      // Pass 1: Studio floor + deep inter-grain pore sand bed.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(scene.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, field.texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, field.grainTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.uniform2f(scene.uniforms.resolution, width, height);
      gl.uniform1f(scene.uniforms.angle, state.angle);
      gl.uniform1f(scene.uniforms.rakeOffset, offset);
      gl.uniform1f(scene.uniforms.direction, state.direction);
      gl.uniform1f(scene.uniforms.blade, isBlade);
      gl.uniform1f(scene.uniforms.poreMode, particles.active ? 1 : 0);
      drawQuad(gl, buffer);

      if (particles.active) {
        // Pass 2: All 147,456 real depth-tested 3D sand particles covering the tray.
        particles.draw(field.texture, width, height, state.angle, state.tool === 'blade');

        // Pass 3: Foreground walnut rim and exposed brass rake over the grain bed.
        gl.useProgram(foreground.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, field.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.uniform2f(foreground.uniforms.resolution, width, height);
        gl.uniform1f(foreground.uniforms.angle, state.angle);
        gl.uniform1f(foreground.uniforms.rakeOffset, offset);
        gl.uniform1f(foreground.uniforms.blade, isBlade);
        drawQuad(gl, buffer);
      }

      gl.flush();
      gl.endFrameEXP();
    },
    dispose() {
      particles.dispose();
      field.dispose();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(scene.program);
      gl.deleteProgram(foreground.program);
    },
  };
}
