/**
 * Turns colour adjustments into one 4x5 colour matrix, in SVG
 * <feColorMatrix type="matrix"> order. The export applies it as an SVG filter,
 * the browser preview as WebGL uniforms (colorMatrixUniforms).
 */
import type { ColorAdjustments } from "./project";

/** A 5x5 homogeneous colour matrix, row-major. Rows: R, G, B, A, 1. */
type Matrix5 = number[][];

/** Rec.709 luma weights. */
const LUMA_R = 0.2126;
const LUMA_G = 0.7152;
const LUMA_B = 0.0722;

/** How much red/blue gain a full warm or cool temperature (±100) gives. */
const TEMPERATURE_STRENGTH = 0.2;

function identity(): Matrix5 {
  return [0, 1, 2, 3, 4].map((row) => [0, 1, 2, 3, 4].map((col) => (row === col ? 1 : 0)));
}

function multiply(left: Matrix5, right: Matrix5): Matrix5 {
  return left.map((row) => [0, 1, 2, 3, 4].map((col) => row.reduce((sum, value, k) => sum + value * right[k]![col]!, 0)));
}

/** Multiplies R, G and B by separate gains. */
function gainMatrix(red: number, green: number, blue: number): Matrix5 {
  const matrix = identity();
  matrix[0]![0] = red;
  matrix[1]![1] = green;
  matrix[2]![2] = blue;
  return matrix;
}

function saturationMatrix(saturation: number): Matrix5 {
  const s = saturation;
  return [
    [LUMA_R + (1 - LUMA_R) * s, LUMA_G - LUMA_G * s, LUMA_B - LUMA_B * s, 0, 0],
    [LUMA_R - LUMA_R * s, LUMA_G + (1 - LUMA_G) * s, LUMA_B - LUMA_B * s, 0, 0],
    [LUMA_R - LUMA_R * s, LUMA_G - LUMA_G * s, LUMA_B + (1 - LUMA_B) * s, 0, 0],
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 1],
  ];
}

/** Rotates hue around the luma axis, as the SVG hueRotate filter does. */
function hueMatrix(degrees: number): Matrix5 {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [
    [
      LUMA_R + cos * (1 - LUMA_R) - sin * LUMA_R,
      LUMA_G - cos * LUMA_G - sin * LUMA_G,
      LUMA_B - cos * LUMA_B + sin * (1 - LUMA_B),
      0,
      0,
    ],
    [
      LUMA_R - cos * LUMA_R + sin * 0.143,
      LUMA_G + cos * (1 - LUMA_G) + sin * 0.14,
      LUMA_B - cos * LUMA_B - sin * 0.283,
      0,
      0,
    ],
    [
      LUMA_R - cos * LUMA_R - sin * (1 - LUMA_R),
      LUMA_G - cos * LUMA_G + sin * LUMA_G,
      LUMA_B + cos * (1 - LUMA_B) + sin * LUMA_B,
      0,
      0,
    ],
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 1],
  ];
}

/** Scales values around mid-grey (0.5). */
function contrastMatrix(contrast: number): Matrix5 {
  const offset = 0.5 * (1 - contrast);
  const matrix = gainMatrix(contrast, contrast, contrast);
  matrix[0]![4] = offset;
  matrix[1]![4] = offset;
  matrix[2]![4] = offset;
  return matrix;
}

/**
 * The 20 values of an SVG feColorMatrix for the given adjustments. Applied in
 * this order: exposure and brightness, temperature, saturation, hue, contrast.
 */
export function colorMatrix(adjustments: ColorAdjustments): number[] {
  const gain = adjustments.brightness * 2 ** adjustments.exposure;
  const warmth = (adjustments.temperature / 100) * TEMPERATURE_STRENGTH;
  const steps: Matrix5[] = [
    gainMatrix(gain, gain, gain),
    gainMatrix(1 + warmth, 1, 1 - warmth),
    saturationMatrix(adjustments.saturation),
    hueMatrix(adjustments.hue),
    contrastMatrix(adjustments.contrast),
  ];
  // Each later step is applied after the earlier ones, so it multiplies on the left.
  const combined = steps.reduce((total, step) => multiply(step, total), identity());
  return combined.slice(0, 4).flat();
}

/** Applies a 4x5 colour matrix to an RGB colour (alpha 1), without clamping. */
export function applyColorMatrix(matrix: number[], rgb: number[]): number[] {
  const input = [rgb[0]!, rgb[1]!, rgb[2]!, 1, 1];
  return [0, 1, 2].map((row) => input.reduce((sum, value, col) => sum + value * matrix[row * 5 + col]!, 0));
}

/**
 * The element id for a clip's SVG colour filter. It holds a hash of the matrix
 * values, so a different grade gives a different id.
 */
export function colorFilterId(clipId: string, matrix: number[]): string {
  let hash = 0x811c9dc5;
  for (const char of matrix.join(" ")) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  }
  return `color-${clipId}-${(hash >>> 0).toString(36)}`;
}

/** True if the adjustments change nothing, so no filter is needed. */
export function isNeutral(adjustments: ColorAdjustments): boolean {
  return (
    adjustments.brightness === 1 &&
    adjustments.contrast === 1 &&
    adjustments.saturation === 1 &&
    adjustments.exposure === 0 &&
    adjustments.temperature === 0 &&
    adjustments.hue === 0
  );
}

/** WebGL uniforms for a 4x5 colour matrix: a column-major mat4 and the offset column as a vec4. */
export interface ColorMatrixUniforms {
  matrix: number[];
  offset: number[];
}

/** Splits the 20 feColorMatrix values into a column-major mat4 (R, G, B, A columns) and a vec4 offset. */
export function colorMatrixUniforms(matrix: number[]): ColorMatrixUniforms {
  const rows = [0, 1, 2, 3];
  return {
    matrix: rows.flatMap((col) => rows.map((row) => matrix[row * 5 + col]!)),
    offset: rows.map((row) => matrix[row * 5 + 4]!),
  };
}
