import { describe, expect, it } from "vitest";
import { applyColorMatrix, colorMatrix, colorMatrixUniforms } from "../src/shared/colorMatrix";
import { NEUTRAL_COLOR, type ColorAdjustments } from "../src/shared/project";

/** What the fragment shader computes: clamp(mat4 * rgba + offset, 0, 1), mat4 column-major. */
function shaderColor(uniforms: { matrix: number[]; offset: number[] }, rgba: number[]): number[] {
  return [0, 1, 2, 3].map((row) => {
    const sum = [0, 1, 2, 3].reduce((total, col) => total + uniforms.matrix[col * 4 + row]! * rgba[col]!, 0);
    return Math.min(1, Math.max(0, sum + uniforms.offset[row]!));
  });
}

const clamp01 = (values: number[]) => values.map((v) => Math.min(1, Math.max(0, v)));

const grades: ColorAdjustments[] = [
  NEUTRAL_COLOR,
  { ...NEUTRAL_COLOR, saturation: 0 },
  { ...NEUTRAL_COLOR, brightness: 0.3 },
  { ...NEUTRAL_COLOR, contrast: 1.8, temperature: 60 },
  { ...NEUTRAL_COLOR, hue: 120, exposure: -0.5, saturation: 1.6 },
  { brightness: 1.4, contrast: 0.6, saturation: 0.3, exposure: 0.7, temperature: -80, hue: -45 },
];

const colors = [
  [0, 0, 0],
  [1, 1, 1],
  [0.2, 0.4, 0.9],
  [0.95, 0.1, 0.3],
  [0.5, 0.5, 0.5],
];

describe("colorMatrixUniforms", () => {
  it("gives a 16-value matrix and a 4-value offset", () => {
    const uniforms = colorMatrixUniforms(colorMatrix(NEUTRAL_COLOR));
    expect(uniforms.matrix).toHaveLength(16);
    expect(uniforms.offset).toHaveLength(4);
    expect(uniforms.matrix).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    expect(uniforms.offset).toEqual([0, 0, 0, 0]);
  });

  it("puts the offset column in the offset and transposes into column-major order", () => {
    const matrix = Array.from({ length: 20 }, (_, i) => i + 1);
    const uniforms = colorMatrixUniforms(matrix);
    expect(uniforms.offset).toEqual([5, 10, 15, 20]);
    expect(uniforms.matrix.slice(0, 4)).toEqual([1, 6, 11, 16]);
  });

  it("makes the shader math give the same colour as applyColorMatrix, clamped", () => {
    for (const grade of grades) {
      const matrix = colorMatrix(grade);
      const uniforms = colorMatrixUniforms(matrix);
      for (const rgb of colors) {
        const shader = shaderColor(uniforms, [...rgb, 1]);
        const reference = clamp01(applyColorMatrix(matrix, rgb));
        shader.slice(0, 3).forEach((value, i) => expect(value).toBeCloseTo(reference[i]!, 6));
        expect(shader[3]).toBeCloseTo(1, 6);
      }
    }
  });
});
