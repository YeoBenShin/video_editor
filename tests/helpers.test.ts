import { describe, expect, it } from "vitest";
import { colorMatrix, applyColorMatrix } from "../src/shared/colorMatrix";
import { wordsToCaptions } from "../src/shared/captions";
import { NEUTRAL_COLOR } from "../src/shared/project";

const grey = [0.5, 0.5, 0.5] as const;
const red = [1, 0, 0] as const;

function closeTo(actual: number[], expected: number[]) {
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 3));
}

describe("colorMatrix", () => {
  it("neutral adjustments leave a colour unchanged", () => {
    closeTo(applyColorMatrix(colorMatrix(NEUTRAL_COLOR), [0.2, 0.4, 0.9]), [0.2, 0.4, 0.9]);
  });

  it("saturation 0 turns red into its Rec.709 luma grey", () => {
    closeTo(applyColorMatrix(colorMatrix({ ...NEUTRAL_COLOR, saturation: 0 }), [...red]), [0.2126, 0.2126, 0.2126]);
  });

  it("contrast keeps mid-grey fixed and pushes other values away from it", () => {
    const matrix = colorMatrix({ ...NEUTRAL_COLOR, contrast: 2 });
    closeTo(applyColorMatrix(matrix, [...grey]), [0.5, 0.5, 0.5]);
    closeTo(applyColorMatrix(matrix, [0.75, 0.25, 0.5]), [1, 0, 0.5]);
  });

  it("one stop of exposure doubles a value", () => {
    closeTo(applyColorMatrix(colorMatrix({ ...NEUTRAL_COLOR, exposure: 1 }), [0.2, 0.1, 0.3]), [0.4, 0.2, 0.6]);
  });

  it("brightness multiplies values", () => {
    closeTo(applyColorMatrix(colorMatrix({ ...NEUTRAL_COLOR, brightness: 1.5 }), [0.2, 0.4, 0.6]), [0.3, 0.6, 0.9]);
  });

  it("warm temperature adds red and removes blue; cool does the reverse", () => {
    const [warmR, , warmB] = applyColorMatrix(colorMatrix({ ...NEUTRAL_COLOR, temperature: 100 }), [...grey]);
    expect(warmR).toBeGreaterThan(0.5);
    expect(warmB).toBeLessThan(0.5);
    const [coolR, , coolB] = applyColorMatrix(colorMatrix({ ...NEUTRAL_COLOR, temperature: -100 }), [...grey]);
    expect(coolR).toBeLessThan(0.5);
    expect(coolB).toBeGreaterThan(0.5);
  });

  it("hue rotation of 180 degrees does not change a grey", () => {
    closeTo(applyColorMatrix(colorMatrix({ ...NEUTRAL_COLOR, hue: 180 }), [...grey]), [0.5, 0.5, 0.5]);
  });

  it("gives 20 numbers for an SVG feColorMatrix", () => {
    expect(colorMatrix(NEUTRAL_COLOR)).toHaveLength(20);
  });
});

describe("wordsToCaptions", () => {
  // A clip that plays source 10 s to 20 s at timeline 5 s.
  const clip = { sourceStart: 10, sourceEnd: 20, timelineStart: 5 };
  const words = [
    { text: "before", start: 8, end: 9 },
    { text: "Kubernetes", start: 10.5, end: 11 },
    { text: "scales", start: 11, end: 11.4 },
    { text: "workloads.", start: 11.4, end: 12 },
    { text: "It", start: 14, end: 14.2 },
    { text: "works", start: 14.2, end: 14.6 },
    { text: "after", start: 21, end: 22 },
  ];

  it("keeps words inside the clip, moves them to timeline time and groups them", () => {
    expect(wordsToCaptions(words, clip, { maxWords: 6, maxGap: 1 })).toEqual([
      { text: "Kubernetes scales workloads.", start: 5.5, end: 7 },
      { text: "It works", start: 9, end: 9.6 },
    ]);
  });

  it("starts a new caption when a group reaches the maximum word count", () => {
    const captions = wordsToCaptions(words, clip, { maxWords: 2, maxGap: 5 });
    expect(captions.map((c) => c.text)).toEqual(["Kubernetes scales", "workloads.", "It works"]);
  });

  it("cuts words that cross the clip edges to the clip", () => {
    const captions = wordsToCaptions([{ text: "edge", start: 19.5, end: 20.5 }], clip, { maxWords: 6, maxGap: 1 });
    expect(captions).toEqual([{ text: "edge", start: 14.5, end: 15 }]);
  });
});
