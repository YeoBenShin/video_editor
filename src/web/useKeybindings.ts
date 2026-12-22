/** User keybindings kept in localStorage, and the window key handler that runs commands. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COMMANDS, COMMANDS_BY_ID, type CommandHandlers } from "./commands";
import {
  allowedInTextField,
  chordFromEvent,
  commandForChord,
  detectMac,
  formatChordText,
  parseOverrides,
  resolveBindings,
  withBindings,
  type Bindings,
  type Overrides,
} from "./keybindings";
import { readStorage, writeStorage } from "./useLayout";

const STORAGE_KEY = "videoEditor.keybindings";

export const IS_MAC = typeof navigator !== "undefined" && detectMac(navigator.platform || navigator.userAgent);

export interface KeybindingsState {
  bindings: Bindings;
  overrides: Overrides;
  setCommandBindings: (commandId: string, chords: string[]) => void;
  resetCommand: (commandId: string) => void;
  resetAll: () => void;
}

export function useKeybindings(): KeybindingsState {
  const [overrides, setOverrides] = useState<Overrides>(() => parseOverrides(readStorage(STORAGE_KEY)));
  useEffect(() => writeStorage(STORAGE_KEY, JSON.stringify(overrides)), [overrides]);
  const bindings = useMemo(() => resolveBindings(COMMANDS, overrides), [overrides]);

  const setCommandBindings = useCallback((commandId: string, chords: string[]) => {
    setOverrides((current) => withBindings(current, COMMANDS, commandId, chords));
  }, []);
  const resetCommand = useCallback((commandId: string) => {
    setOverrides((current) => {
      const next = { ...current };
      delete next[commandId];
      return next;
    });
  }, []);
  const resetAll = useCallback(() => setOverrides({}), []);

  return { bindings, overrides, setCommandBindings, resetCommand, resetAll };
}

const TEXT_FIELD = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

/** Runs the bound command for each key press on the window while `enabled`. */
export function useShortcutDispatch(bindings: Bindings, handlers: CommandHandlers, enabled: boolean) {
  const latest = useRef({ bindings, handlers, enabled });
  latest.current = { bindings, handlers, enabled };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { bindings, handlers, enabled } = latest.current;
      if (!enabled || event.defaultPrevented || event.isComposing) return;
      const chord = chordFromEvent(event, IS_MAC);
      if (!chord) return;
      const id = commandForChord(bindings, chord);
      const command = id ? COMMANDS_BY_ID.get(id) : undefined;
      if (!command) return;
      const target = event.target as HTMLElement | null;
      const inTextField = !!target?.closest?.(TEXT_FIELD);
      if (inTextField && !allowedInTextField(chord, command.allowInTextInput ?? false)) return;
      event.preventDefault();
      if (event.repeat && !command.repeat) return;
      handlers[command.id]();
    };
    // A press outside text fields ends typing, so shortcuts work again even where pointerdown keeps focus.
    const onPointerDown = (event: PointerEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const target = event.target as HTMLElement | null;
      if (active?.matches?.(TEXT_FIELD) && !target?.closest?.(TEXT_FIELD)) active.blur();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, []);
}

/** A tooltip: the title, then the first binding of the command, e.g. "Undo (⌘Z)". */
export function withShortcut(title: string, bindings: Bindings, commandId: string): string {
  const chord = bindings.get(commandId)?.[0];
  return chord ? `${title} (${formatChordText(chord, IS_MAC)})` : title;
}
