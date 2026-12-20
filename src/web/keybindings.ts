/**
 * Keyboard chords as strings, e.g. "Cmd+Shift+Z". Pure functions: build a chord
 * from a key event, merge default bindings with user overrides, look up the
 * command for a chord, find conflicts, and format a chord for display.
 *
 * "Cmd" is the platform command key: Meta on a Mac, Ctrl elsewhere.
 */

/** The fields of a KeyboardEvent that a chord uses. */
export interface KeyInput {
  key: string;
  code: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/** Command id -> its full binding list. Only commands the user changed are present. */
export type Overrides = Record<string, string[]>;

/** Command id -> the bindings in force. */
export type Bindings = Map<string, string[]>;

export interface BindableCommand {
  id: string;
  defaultBindings: string[];
}

const MODIFIERS = ["Cmd", "Ctrl", "Alt", "Shift"] as const;
type Modifier = (typeof MODIFIERS)[number];

const MODIFIER_KEYS = new Set(["Meta", "Control", "Alt", "Shift", "OS", "AltGraph", "CapsLock", "Fn", "Hyper", "Super"]);

const CODE_NAMES: Record<string, string> = {
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  Space: "Space",
  Equal: "=",
  Minus: "-",
  Slash: "/",
  Backslash: "\\",
  Comma: ",",
  Period: ".",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backquote: "`",
  NumpadAdd: "=",
  NumpadSubtract: "-",
  NumpadEnter: "Enter",
};

/** Builds a chord from a key event; null when only a modifier is pressed or the event has no usable key. */
export function chordFromEvent(event: KeyInput, isMac: boolean): string | null {
  if (MODIFIER_KEYS.has(event.key)) return null;
  const base = keyName(event);
  if (!base) return null;
  const modifiers = new Set<Modifier>();
  if (isMac) {
    if (event.metaKey) modifiers.add("Cmd");
    if (event.ctrlKey) modifiers.add("Ctrl");
  } else {
    if (event.metaKey) return null;
    if (event.ctrlKey) modifiers.add("Cmd");
  }
  if (event.altKey) modifiers.add("Alt");
  if (event.shiftKey) modifiers.add("Shift");
  return [...MODIFIERS.filter((modifier) => modifiers.has(modifier)), base].join("+");
}

function keyName(event: KeyInput): string | null {
  const { code, key } = event;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
  if (/^F[0-9]{1,2}$/.test(code)) return code;
  if (CODE_NAMES[code]) return CODE_NAMES[code]!;
  if (["Escape", "Enter", "Tab", "Backspace", "Delete", "Home", "End", "PageUp", "PageDown", "Insert"].includes(code)) {
    return code;
  }
  if (!key || key === "Unidentified" || key === "Dead") return null;
  if (key === " ") return "Space";
  return key.length === 1 ? key.toUpperCase() : key;
}

/** Writes a chord in canonical form: modifiers in fixed order, names capitalised. */
export function normalizeChord(chord: string): string {
  const parts = chord.split("+").filter((part) => part !== "");
  if (chord.endsWith("++") || chord === "+") parts.push("+");
  const modifiers = new Set<Modifier>();
  let base = "";
  for (const part of parts) {
    const modifier = MODIFIERS.find((name) => name.toLowerCase() === part.toLowerCase());
    if (modifier) modifiers.add(modifier);
    else base = part.length === 1 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1);
  }
  return [...MODIFIERS.filter((modifier) => modifiers.has(modifier)), base].join("+");
}

/** Merges defaults with overrides. An override replaces the command's whole list. */
export function resolveBindings(commands: BindableCommand[], overrides: Overrides): Bindings {
  const bindings: Bindings = new Map();
  for (const command of commands) {
    bindings.set(command.id, overrides[command.id] ?? command.defaultBindings);
  }
  return bindings;
}

/** The command bound to a chord; the first one in registry order on a conflict. */
export function commandForChord(bindings: Bindings, chord: string): string | undefined {
  for (const [id, chords] of bindings) {
    if (chords.includes(chord)) return id;
  }
  return undefined;
}

/** The commands other than `commandId` that use `chord`. */
export function conflictsFor(bindings: Bindings, chord: string, commandId: string): string[] {
  const ids: string[] = [];
  for (const [id, chords] of bindings) {
    if (id !== commandId && chords.includes(chord)) ids.push(id);
  }
  return ids;
}

/** Sets a command's binding list. Drops the override when the list equals the defaults. */
export function withBindings(
  overrides: Overrides,
  commands: BindableCommand[],
  commandId: string,
  chords: string[],
): Overrides {
  const unique = [...new Set(chords)];
  const next = { ...overrides };
  const defaults = commands.find((command) => command.id === commandId)?.defaultBindings ?? [];
  if (unique.length === defaults.length && unique.every((chord, index) => chord === defaults[index])) {
    delete next[commandId];
  } else {
    next[commandId] = unique;
  }
  return next;
}

/** Reads stored overrides; skips anything that is not a list of strings. */
export function parseOverrides(json: string | null): Overrides {
  if (!json) return {};
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const overrides: Overrides = {};
  for (const [id, chords] of Object.entries(value)) {
    if (!Array.isArray(chords)) continue;
    overrides[id] = chords.filter((chord): chord is string => typeof chord === "string" && chord !== "");
  }
  return overrides;
}

const MAC_GLYPHS: Record<string, string> = {
  Cmd: "⌘",
  Ctrl: "⌃",
  Alt: "⌥",
  Shift: "⇧",
  Left: "←",
  Right: "→",
  Up: "↑",
  Down: "↓",
  Backspace: "⌫",
  Delete: "⌦",
  Enter: "↵",
  Escape: "Esc",
};

const OTHER_NAMES: Record<string, string> = {
  Cmd: "Ctrl",
  Left: "←",
  Right: "→",
  Up: "↑",
  Down: "↓",
  Escape: "Esc",
};

/** The keycaps of a chord, with Mac glyphs on a Mac. */
export function formatChord(chord: string, isMac: boolean): string[] {
  const names = isMac ? MAC_GLYPHS : OTHER_NAMES;
  return splitChord(chord).map((part) => names[part] ?? part);
}

/** A chord as one short string, e.g. "⌘⇧Z" or "Ctrl+Shift+Z". */
export function formatChordText(chord: string, isMac: boolean): string {
  return formatChord(chord, isMac).join(isMac ? "" : "+");
}

function splitChord(chord: string): string[] {
  if (chord.endsWith("++")) return [...chord.slice(0, -2).split("+").filter(Boolean), "+"];
  return chord.split("+");
}

/** True when the chord may run while the user types in a text field. */
export function allowedInTextField(chord: string, allowInTextInput: boolean): boolean {
  return allowInTextInput && splitChord(chord).includes("Cmd");
}

/** True on macOS and iOS browsers. */
export function detectMac(platform: string): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}
