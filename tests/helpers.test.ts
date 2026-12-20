import { describe, expect, it } from "vitest";
import { colorFilterId, colorMatrix, applyColorMatrix } from "../src/shared/colorMatrix";
import { mergeTokensIntoWords, wordsToCaptions } from "../src/shared/captions";
import { IDENTITY_TRANSFORM, NEUTRAL_COLOR } from "../src/shared/project";
import { isIdentityTransform, transformStyle } from "../src/shared/transform";
import { ClaudeStreamParser } from "../src/server/agents/claudeStream";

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

describe("colorFilterId", () => {
  it("changes when the grade changes and stays the same when it does not", () => {
    const dark = colorMatrix({ ...NEUTRAL_COLOR, brightness: 0.3 });
    const bright = colorMatrix({ ...NEUTRAL_COLOR, brightness: 1.9 });
    expect(colorFilterId("clip_1", dark)).not.toBe(colorFilterId("clip_1", bright));
    expect(colorFilterId("clip_1", dark)).toBe(colorFilterId("clip_1", [...dark]));
    expect(colorFilterId("clip_1", dark)).not.toBe(colorFilterId("clip_2", dark));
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

describe("mergeTokensIntoWords", () => {
  it("joins sub-word tokens and punctuation onto the word before; a leading space starts a new word", () => {
    const tokens = [
      { text: " scales", start: 1, end: 1.3 },
      { text: " workload", start: 1.3, end: 1.6 },
      { text: "s", start: 1.6, end: 1.7 },
      { text: ",", start: 1.7, end: 1.7 },
      { text: " it", start: 2, end: 2.1 },
      { text: " rest", start: 2.1, end: 2.3 },
      { text: "arts", start: 2.3, end: 2.5 },
      { text: ".", start: 2.5, end: 2.55 },
    ];
    expect(mergeTokensIntoWords(tokens)).toEqual([
      { text: "scales", start: 1, end: 1.3 },
      { text: "workloads,", start: 1.3, end: 1.7 },
      { text: "it", start: 2, end: 2.1 },
      { text: "restarts.", start: 2.1, end: 2.55 },
    ]);
  });

  it("drops non-speech tags such as (eerie music) and [MUSIC]", () => {
    const tokens = [
      { text: " (", start: 0, end: 0.1 },
      { text: "e", start: 0.1, end: 0.2 },
      { text: "erie", start: 0.2, end: 0.4 },
      { text: " music", start: 0.4, end: 0.8 },
      { text: ")", start: 0.8, end: 0.9 },
      { text: " Hello", start: 1, end: 1.3 },
      { text: " [MUSIC]", start: 1.3, end: 2 },
    ];
    expect(mergeTokensIntoWords(tokens)).toEqual([{ text: "Hello", start: 1, end: 1.3 }]);
  });

  it("drops empty tokens and whisper markers like [_BEG_]", () => {
    const tokens = [
      { text: "[_BEG_]", start: 0, end: 0 },
      { text: " Hello", start: 0, end: 0.5 },
      { text: " ", start: 0.5, end: 0.5 },
    ];
    expect(mergeTokensIntoWords(tokens)).toEqual([{ text: "Hello", start: 0, end: 0.5 }]);
  });
});

describe("ClaudeStreamParser", () => {
  it("turns stream-json lines into text, tool call, tool result and done events", () => {
    const parser = new ClaudeStreamParser();
    const lines = [
      { type: "system", subtype: "init", session_id: "s1" },
      {
        type: "assistant",
        message: {
          content: [
            { type: "text", text: "Moving the intro." },
            { type: "tool_use", id: "t1", name: "mcp__video-editor__move_clip", input: { clipId: "a", timelineStart: 0 } },
          ],
        },
      },
      {
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: "t1", is_error: false, content: [{ type: "text", text: "Done." }] }],
        },
      },
      { type: "rate_limit_event" },
      { type: "result", subtype: "success", is_error: false, session_id: "s1", result: "Moved." },
    ];
    const events = lines.flatMap((line) => parser.parseLine(JSON.stringify(line)));
    expect(events).toEqual([
      { kind: "text", text: "Moving the intro." },
      { kind: "tool_call", id: "t1", name: "move_clip", input: { clipId: "a", timelineStart: 0 } },
      { kind: "tool_result", id: "t1", isError: false, text: "Done." },
      { kind: "done", sessionId: "s1" },
    ]);
  });

  it("reports an error result and ignores lines that are not JSON", () => {
    const parser = new ClaudeStreamParser();
    expect(parser.parseLine("warning: something")).toEqual([]);
    expect(
      parser.parseLine(JSON.stringify({ type: "result", is_error: true, session_id: "s2", result: "Usage limit reached" })),
    ).toEqual([{ kind: "done", sessionId: "s2", error: "Usage limit reached" }]);
  });

  it("warns when the editor tools did not connect", () => {
    const parser = new ClaudeStreamParser();
    const line = { type: "system", subtype: "init", mcp_servers: [{ name: "video-editor", status: "failed" }] };
    expect(parser.parseLine(JSON.stringify(line))).toEqual([
      { kind: "text", text: 'Warning: the editor tools ("video-editor") did not connect (failed). The agent can not edit.' },
    ]);
  });

  it("gives a plain string tool result as text", () => {
    const parser = new ClaudeStreamParser();
    const line = {
      type: "user",
      message: { content: [{ type: "tool_result", tool_use_id: "t9", is_error: true, content: "No clip" }] },
    };
    expect(parser.parseLine(JSON.stringify(line))).toEqual([{ kind: "tool_result", id: "t9", isError: true, text: "No clip" }]);
  });
});

describe("transformStyle", () => {
  it("gives no style for the identity transform", () => {
    expect(isIdentityTransform(IDENTITY_TRANSFORM)).toBe(true);
    expect(transformStyle(IDENTITY_TRANSFORM)).toEqual({});
  });

  it("translates in composition pixels from the centre, then scales about the centre", () => {
    const style = transformStyle({ ...IDENTITY_TRANSFORM, x: 480, y: -270, scale: 0.4 });
    expect(style).toEqual({ transform: "translate(480px, -270px) scale(0.4)", transformOrigin: "50% 50%" });
    expect(isIdentityTransform({ ...IDENTITY_TRANSFORM, x: 480 })).toBe(false);
  });

  it("sets opacity only when it is not 1", () => {
    expect(transformStyle({ ...IDENTITY_TRANSFORM, opacity: 0.25 })).toEqual({ opacity: 0.25 });
  });
});
