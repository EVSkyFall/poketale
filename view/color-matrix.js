// from pokerogue src/pipelines/field-sprite.ts (onBind uniforms; flushed per object there, per matrix change here) @ 7d7da4a8 (AGPL-3.0-only)
// Modified for PokeTale on 2026-12-01. See view/LICENSE-NOTE.md.

export const COLOR_MATRIX_PIPELINE = 'SpriteColorMatrix';
/** Phaser ColorMatrix.brightness(0): color to black, alpha kept */
export const BLACK = Object.freeze([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]);

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uMainSampler;
uniform float uColorMatrix[20];
varying vec2 outTexCoord;
varying float outTintEffect;
varying vec4 outTint;

void main() {
  vec4 texture = texture2D(uMainSampler, outTexCoord);
  vec4 texel = vec4(outTint.bgr * outTint.a, outTint.a);
  vec4 c = texture * texel;
  if (outTintEffect == 1.0) c.rgb = mix(texture.rgb, outTint.bgr * outTint.a, texture.a);
  else if (outTintEffect == 2.0) c = texel;

  if (c.a > 0.0) c.rgb /= c.a;
  vec4 result;
  result.r = (uColorMatrix[0] * c.r) + (uColorMatrix[1] * c.g) + (uColorMatrix[2] * c.b) + (uColorMatrix[3] * c.a) + uColorMatrix[4];
  result.g = (uColorMatrix[5] * c.r) + (uColorMatrix[6] * c.g) + (uColorMatrix[7] * c.b) + (uColorMatrix[8] * c.a) + uColorMatrix[9];
  result.b = (uColorMatrix[10] * c.r) + (uColorMatrix[11] * c.g) + (uColorMatrix[12] * c.b) + (uColorMatrix[13] * c.a) + uColorMatrix[14];
  result.a = (uColorMatrix[15] * c.r) + (uColorMatrix[16] * c.g) + (uColorMatrix[17] * c.b) + (uColorMatrix[18] * c.a) + uColorMatrix[19];
  gl_FragColor = vec4(result.rgb * result.a, result.a);
}`;

export function hueMatrix(deg) {
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0, 0,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283, 0, 0,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

let ColorMatrixPipeline;
const sameMatrix = (a, b) => a === b || (!!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

function pipelineClass(Phaser) {
  return ColorMatrixPipeline ??= class extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
    constructor(game) { super({ game, fragShader: FRAG }); }

    onBind(gameObject) {
      super.onBind();
      const matrix = gameObject.pipelineData.colorMatrix, shader = this.currentShader;
      if (shader === this.matrixShader && sameMatrix(matrix, this.batchMatrix)) return; // the shader already holds these values
      this.flush();
      this.set1fv('uColorMatrix', matrix);
      this.batchMatrix = matrix; this.matrixShader = shader;
    }

    restoreContext() { super.restoreContext(); this.batchMatrix = this.matrixShader = null; }
  };
}

export function rendererConfig(Phaser) {
  return { disablePreFX: true, pipeline: { [COLOR_MATRIX_PIPELINE]: pipelineClass(Phaser) } };
}

export const matrixData = matrix => Float32Array.from(matrix, (v, i) => (i % 5 === 4 ? v / 255 : v));

export function setColorMatrixData(sprite, data) {
  if (!data) { sprite.resetPipeline(true); return sprite; }
  return sprite.setPipeline(COLOR_MATRIX_PIPELINE, { colorMatrix: data });
}

export function setColorMatrix(sprite, matrix) { return setColorMatrixData(sprite, matrix ? matrixData(matrix) : null); }
