import { describe, expect, it } from "vitest";
import {
  allowedInTextField,
  chordFromEvent,
  commandForChord,
  conflictsFor,
  formatChord,
  normalizeChord,
  parseOverrides,
  resolveBindings,
  withBindings,
  type KeyInput,
} from "../src/web/keybindings";

function key(code: string, keyValue: string, modifiers: Partial<KeyInput> = {}): KeyInput {
  return { code, key: keyValue, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...modifiers };
}

const commands = [
  { id: "edit.undo", defaultBindings: ["Cmd+Z"] },
  { id: "edit.redo", defaultBindings: ["Cmd+Shift+Z"] },
  { id: "clip.delete", defaultBindings: ["Delete", "Backspace"] },
  { id: "clip.split", defaultBindings: ["S"] },
];

describe("chordFromEvent", () => {
  it("uses the physical key for letters, so Shift does not change the letter", () => {
    expect(chordFromEvent(key("KeyZ", "Z", { metaKey: true, shiftKey: true }), true)).toBe("Cmd+Shift+Z");
  });

  it("uses the physical key for digits, so Alt+1 on a Mac is not '¡'", () => {
    expect(chordFromEvent(key("Digit1", "¡", { altKey: true }), true)).toBe("Alt+1");
  });

  it("treats Meta as Cmd on a Mac and keeps Ctrl as Ctrl", () => {
    expect(chordFromEvent(key("KeyB", "b", { metaKey: true }), true)).toBe("Cmd+B");
    expect(chordFromEvent(key("KeyB", "b", { ctrlKey: true }), true)).toBe("Ctrl+B");
  });

  it("treats Ctrl as Cmd on other platforms", () => {
    expect(chordFromEvent(key("KeyB", "b", { ctrlKey: true }), false)).toBe("Cmd+B");
  });

  it("puts modifiers in a fixed order", () => {
    expect(chordFromEvent(key("KeyB", "b", { shiftKey: true, altKey: true, metaKey: true, ctrlKey: true }), true)).toBe(
      "Cmd+Ctrl+Alt+Shift+B",
    );
  });

  it("names arrows, space and punctuation", () => {
    expect(chordFromEvent(key("ArrowLeft", "ArrowLeft", { shiftKey: true }), true)).toBe("Shift+Left");
    expect(chordFromEvent(key("Space", " "), true)).toBe("Space");
    expect(chordFromEvent(key("Equal", "="), true)).toBe("=");
    expect(chordFromEvent(key("Minus", "-"), true)).toBe("-");
    expect(chordFromEvent(key("Slash", "/", { metaKey: true }), true)).toBe("Cmd+/");
    expect(chordFromEvent(key("Escape", "Escape"), true)).toBe("Escape");
    expect(chordFromEvent(key("Delete", "Delete"), true)).toBe("Delete");
    expect(chordFromEvent(key("Home", "Home"), true)).toBe("Home");
  });

  it("returns null for a modifier key alone", () => {
    expect(chordFromEvent(key("ShiftLeft", "Shift", { shiftKey: true }), true)).toBeNull();
    expect(chordFromEvent(key("MetaLeft", "Meta", { metaKey: true }), true)).toBeNull();
  });
});

describe("normalizeChord", () => {
  it("reorders modifiers and capitalises names", () => {
    expect(normalizeChord("shift+cmd+z")).toBe("Cmd+Shift+Z");
    expect(normalizeChord("alt+cmd+b")).toBe("Cmd+Alt+B");
    expect(normalizeChord("space")).toBe("Space");
  });
});

describe("resolveBindings and lookup", () => {
  it("uses the defaults when there are no overrides", () => {
    const bindings = resolveBindings(commands, {});
    expect(bindings.get("clip.delete")).toEqual(["Delete", "Backspace"]);
    expect(commandForChord(bindings, "Backspace")).toBe("clip.delete");
    expect(commandForChord(bindings, "Cmd+Shift+Z")).toBe("edit.redo");
    expect(commandForChord(bindings, "X")).toBeUndefined();
  });

  it("an override replaces the whole binding list of its command", () => {
    const bindings = resolveBindings(commands, { "clip.split": ["Cmd+K", "C"] });
    expect(bindings.get("clip.split")).toEqual(["Cmd+K", "C"]);
    expect(commandForChord(bindings, "S")).toBeUndefined();
    expect(commandForChord(bindings, "C")).toBe("clip.split");
  });

  it("an empty override leaves the command without bindings", () => {
    const bindings = resolveBindings(commands, { "clip.delete": [] });
    expect(bindings.get("clip.delete")).toEqual([]);
    expect(commandForChord(bindings, "Delete")).toBeUndefined();
  });

  it("ignores overrides for unknown commands", () => {
    const bindings = resolveBindings(commands, { "gone.command": ["S"] });
    expect(bindings.has("gone.command")).toBe(false);
    expect(commandForChord(bindings, "S")).toBe("clip.split");
  });
});

describe("conflictsFor", () => {
  it("names the other commands that use a chord", () => {
    const bindings = resolveBindings(commands, {});
    expect(conflictsFor(bindings, "Cmd+Z", "clip.split")).toEqual(["edit.undo"]);
    expect(conflictsFor(bindings, "Cmd+Z", "edit.undo")).toEqual([]);
    expect(conflictsFor(bindings, "Cmd+Y", "edit.undo")).toEqual([]);
  });
});

describe("withBindings", () => {
  it("stores a changed list and drops it again when it equals the defaults", () => {
    const changed = withBindings({}, commands, "clip.split", ["C"]);
    expect(changed).toEqual({ "clip.split": ["C"] });
    expect(withBindings(changed, commands, "clip.split", ["S"])).toEqual({});
  });

  it("removes duplicate chords", () => {
    expect(withBindings({}, commands, "clip.split", ["C", "C"])).toEqual({ "clip.split": ["C"] });
  });
});

describe("parseOverrides", () => {
  it("reads stored overrides", () => {
    expect(parseOverrides('{"clip.split":["C"]}')).toEqual({ "clip.split": ["C"] });
  });

  it("returns no overrides for missing or bad data", () => {
    expect(parseOverrides(null)).toEqual({});
    expect(parseOverrides("not json")).toEqual({});
    expect(parseOverrides("[1,2]")).toEqual({});
    expect(parseOverrides('{"clip.split":"C","edit.undo":[1,"Cmd+Y"]}')).toEqual({ "edit.undo": ["Cmd+Y"] });
  });
});

describe("formatChord", () => {
  it("uses glyphs on a Mac", () => {
    expect(formatChord("Cmd+Shift+Z", true)).toEqual(["⌘", "⇧", "Z"]);
    expect(formatChord("Cmd+Alt+B", true)).toEqual(["⌘", "⌥", "B"]);
    expect(formatChord("Shift+Left", true)).toEqual(["⇧", "←"]);
  });

  it("uses names elsewhere and shows Cmd as Ctrl", () => {
    expect(formatChord("Cmd+Shift+Z", false)).toEqual(["Ctrl", "Shift", "Z"]);
    expect(formatChord("Alt+1", false)).toEqual(["Alt", "1"]);
  });
});

describe("allowedInTextField", () => {
  it("lets only flagged Cmd chords through while typing", () => {
    expect(allowedInTextField("Cmd+B", true)).toBe(true);
    expect(allowedInTextField("Cmd+Z", false)).toBe(false);
    expect(allowedInTextField("S", true)).toBe(false);
    expect(allowedInTextField("Alt+1", true)).toBe(false);
    expect(allowedInTextField("Space", false)).toBe(false);
  });
});
