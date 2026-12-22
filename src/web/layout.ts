/** Editor layout state (open panels, active side panel section, panel sizes) and its reducer. Pure. */

export type SectionId = "projects" | "media" | "scenes" | "assistant";
export type PanelId = "sidebar" | "inspector" | "timeline";

export const SECTIONS: SectionId[] = ["projects", "media", "scenes", "assistant"];

export interface LayoutState {
  sidebar: { open: boolean; section: SectionId; width: number };
  inspector: { open: boolean; width: number };
  timeline: { open: boolean; height: number };
}

export type LayoutAction =
  | { type: "toggle"; panel: PanelId }
  | { type: "clickSection"; section: SectionId }
  | { type: "showSection"; section: SectionId }
  | { type: "resize"; panel: PanelId; size: number };

export const LAYOUT_LIMITS: Record<PanelId, { min: number; max: number }> = {
  sidebar: { min: 180, max: 640 },
  inspector: { min: 240, max: 640 },
  timeline: { min: 120, max: 640 },
};

export const DEFAULT_LAYOUT: LayoutState = {
  sidebar: { open: true, section: "media", width: 280 },
  inspector: { open: true, width: 320 },
  timeline: { open: true, height: 260 },
};

function clamp(panel: PanelId, size: number): number {
  const { min, max } = LAYOUT_LIMITS[panel];
  return Math.round(Math.min(max, Math.max(min, size)));
}

export function layoutReducer(state: LayoutState, action: LayoutAction): LayoutState {
  switch (action.type) {
    case "toggle":
      return { ...state, [action.panel]: { ...state[action.panel], open: !state[action.panel].open } };
    case "clickSection": {
      const closes = state.sidebar.open && state.sidebar.section === action.section;
      return { ...state, sidebar: { ...state.sidebar, section: action.section, open: !closes } };
    }
    case "showSection":
      return { ...state, sidebar: { ...state.sidebar, section: action.section, open: true } };
    case "resize":
      if (action.panel === "timeline") return { ...state, timeline: { ...state.timeline, height: clamp("timeline", action.size) } };
      return { ...state, [action.panel]: { ...state[action.panel], width: clamp(action.panel, action.size) } };
  }
}

/** Reads a stored layout. Fields that are missing or invalid take the default. */
export function parseLayout(json: string | null): LayoutState {
  let value: unknown;
  try {
    value = json ? JSON.parse(json) : null;
  } catch {
    value = null;
  }
  const stored = isObject(value) ? value : {};
  const sidebar = isObject(stored.sidebar) ? stored.sidebar : {};
  const inspector = isObject(stored.inspector) ? stored.inspector : {};
  const timeline = isObject(stored.timeline) ? stored.timeline : {};
  return {
    sidebar: {
      open: bool(sidebar.open, DEFAULT_LAYOUT.sidebar.open),
      section: SECTIONS.includes(sidebar.section as SectionId) ? (sidebar.section as SectionId) : DEFAULT_LAYOUT.sidebar.section,
      width: size("sidebar", sidebar.width, DEFAULT_LAYOUT.sidebar.width),
    },
    inspector: {
      open: bool(inspector.open, DEFAULT_LAYOUT.inspector.open),
      width: size("inspector", inspector.width, DEFAULT_LAYOUT.inspector.width),
    },
    timeline: {
      open: bool(timeline.open, DEFAULT_LAYOUT.timeline.open),
      height: size("timeline", timeline.height, DEFAULT_LAYOUT.timeline.height),
    },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function size(panel: PanelId, value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? clamp(panel, value) : fallback;
}
