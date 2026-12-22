import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, LAYOUT_LIMITS, layoutReducer, parseLayout, type LayoutState } from "../src/web/layout";

const open: LayoutState = DEFAULT_LAYOUT;

describe("layoutReducer", () => {
  it("toggles each panel", () => {
    const closed = layoutReducer(open, { type: "toggle", panel: "sidebar" });
    expect(closed.sidebar.open).toBe(!open.sidebar.open);
    expect(layoutReducer(closed, { type: "toggle", panel: "sidebar" }).sidebar.open).toBe(open.sidebar.open);
    expect(layoutReducer(open, { type: "toggle", panel: "inspector" }).inspector.open).toBe(!open.inspector.open);
    expect(layoutReducer(open, { type: "toggle", panel: "timeline" }).timeline.open).toBe(!open.timeline.open);
  });

  it("clicking another section shows it and opens the side panel", () => {
    const state = { ...open, sidebar: { ...open.sidebar, open: false, section: "media" as const } };
    const next = layoutReducer(state, { type: "clickSection", section: "assistant" });
    expect(next.sidebar).toMatchObject({ open: true, section: "assistant" });
  });

  it("clicking the active section of an open side panel closes it", () => {
    const state = { ...open, sidebar: { ...open.sidebar, open: true, section: "scenes" as const } };
    const next = layoutReducer(state, { type: "clickSection", section: "scenes" });
    expect(next.sidebar).toMatchObject({ open: false, section: "scenes" });
  });

  it("clicking the active section of a closed side panel opens it", () => {
    const state = { ...open, sidebar: { ...open.sidebar, open: false, section: "scenes" as const } };
    expect(layoutReducer(state, { type: "clickSection", section: "scenes" }).sidebar.open).toBe(true);
  });

  it("showSection always leaves the section open", () => {
    const state = { ...open, sidebar: { ...open.sidebar, open: true, section: "media" as const } };
    expect(layoutReducer(state, { type: "showSection", section: "media" }).sidebar).toMatchObject({
      open: true,
      section: "media",
    });
  });

  it("resizes within the limits", () => {
    expect(layoutReducer(open, { type: "resize", panel: "sidebar", size: 333 }).sidebar.width).toBe(333);
    expect(layoutReducer(open, { type: "resize", panel: "sidebar", size: 1 }).sidebar.width).toBe(LAYOUT_LIMITS.sidebar.min);
    expect(layoutReducer(open, { type: "resize", panel: "inspector", size: 99999 }).inspector.width).toBe(
      LAYOUT_LIMITS.inspector.max,
    );
    expect(layoutReducer(open, { type: "resize", panel: "timeline", size: 0 }).timeline.height).toBe(
      LAYOUT_LIMITS.timeline.min,
    );
  });

  it("rounds sizes to whole pixels", () => {
    expect(layoutReducer(open, { type: "resize", panel: "timeline", size: 250.6 }).timeline.height).toBe(251);
  });
});

describe("parseLayout", () => {
  it("reads a stored layout", () => {
    const stored: LayoutState = {
      sidebar: { open: false, section: "assistant", width: 400 },
      inspector: { open: false, width: 300 },
      timeline: { open: true, height: 200 },
    };
    expect(parseLayout(JSON.stringify(stored))).toEqual(stored);
  });

  it("falls back to the default for missing or bad data", () => {
    expect(parseLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(parseLayout("{oops")).toEqual(DEFAULT_LAYOUT);
    expect(parseLayout("42")).toEqual(DEFAULT_LAYOUT);
  });

  it("keeps the good fields and replaces bad ones with defaults", () => {
    const parsed = parseLayout(
      JSON.stringify({ sidebar: { open: false, section: "nope", width: "wide" }, inspector: { width: 99999 } }),
    );
    expect(parsed.sidebar).toEqual({ ...DEFAULT_LAYOUT.sidebar, open: false });
    expect(parsed.inspector).toEqual({ open: DEFAULT_LAYOUT.inspector.open, width: LAYOUT_LIMITS.inspector.max });
    expect(parsed.timeline).toEqual(DEFAULT_LAYOUT.timeline);
  });
});
