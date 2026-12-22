/**
 * Keyboard shortcuts dialog: lists every command with its bindings. Search,
 * record a new binding, add or remove one, reset one command or all.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { COMMANDS, COMMANDS_BY_ID } from "../commands";
import { chordFromEvent, conflictsFor, formatChord, formatChordText } from "../keybindings";
import { IS_MAC, type KeybindingsState } from "../useKeybindings";
import { CloseIcon } from "./icons";

interface KeyboardShortcutsProps {
  keybindings: KeybindingsState;
  onClose: () => void;
}

/** The command being recorded and whether the new chord replaces its list or is added to it. */
interface Recording {
  commandId: string;
  mode: "change" | "add";
}

export function KeyboardShortcuts({ keybindings, onClose }: KeyboardShortcutsProps) {
  const { bindings, overrides, setCommandBindings, resetCommand, resetAll } = keybindings;
  const [query, setQuery] = useState("");
  const [recording, setRecording] = useState<Recording | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => searchRef.current?.focus(), []);

  // While recording, the next chord goes to the command; Escape cancels. Otherwise Escape closes.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (recording) {
        event.preventDefault();
        event.stopPropagation();
        const chord = chordFromEvent(event, IS_MAC);
        if (!chord) return;
        if (chord === "Escape") {
          setRecording(null);
          return;
        }
        const current = bindings.get(recording.commandId) ?? [];
        setCommandBindings(recording.commandId, recording.mode === "add" ? [...current, chord] : [chord]);
        setRecording(null);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recording, bindings, setCommandBindings, onClose]);

  const rows = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return COMMANDS.filter((command) => {
      const chords = bindings.get(command.id) ?? [];
      const haystack = [
        command.title,
        command.category,
        command.id,
        ...chords,
        ...chords.map((chord) => formatChordText(chord, IS_MAC)),
      ]
        .join(" ")
        .toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
  }, [query, bindings]);

  return (
    <div className="modal-backdrop" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal shortcuts" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <header className="modal-header">
          <h2>Keyboard Shortcuts</h2>
          <input
            ref={searchRef}
            type="search"
            placeholder="Search commands or keys"
            aria-label="Search shortcuts"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            className="small"
            disabled={Object.keys(overrides).length === 0}
            onClick={resetAll}
            title="Reset every command to its default keys"
          >
            Reset all
          </button>
          <button className="icon-button" aria-label="Close" title="Close (Esc)" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <div className="shortcuts-scroll">
          <table className="shortcuts-table">
            <thead>
              <tr>
                <th>Command</th>
                <th>Keys</th>
                <th>Category</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((command) => {
                const chords = bindings.get(command.id) ?? [];
                const isRecording = recording?.commandId === command.id;
                const customised = command.id in overrides;
                const conflicts = chords.flatMap((chord) =>
                  conflictsFor(bindings, chord, command.id).map((otherId) => ({ chord, otherId })),
                );
                return (
                  <tr key={command.id} data-command-id={command.id} className={isRecording ? "recording" : undefined}>
                    <td>
                      {command.title}
                      {customised && <span className="custom-dot" title="Changed from the default" />}
                      {conflicts.map(({ chord, otherId }) => (
                        <div key={chord + otherId} className="conflict" role="note">
                          ⚠ {formatChordText(chord, IS_MAC)} is also bound to “{COMMANDS_BY_ID.get(otherId)?.title ?? otherId}”
                        </div>
                      ))}
                    </td>
                    <td className="keys">
                      {isRecording ? (
                        <span className="recording-hint">Press keys… (Esc cancels)</span>
                      ) : chords.length === 0 ? (
                        <span className="muted">—</span>
                      ) : (
                        chords.map((chord) => (
                          <span key={chord} className="binding" data-chord={chord}>
                            {formatChord(chord, IS_MAC).map((cap, index) => (
                              <kbd key={index}>{cap}</kbd>
                            ))}
                            <button
                              className="remove-binding"
                              aria-label={`Remove ${formatChordText(chord, IS_MAC)} from ${command.title}`}
                              title="Remove"
                              onClick={() => setCommandBindings(command.id, chords.filter((other) => other !== chord))}
                            >
                              ×
                            </button>
                          </span>
                        ))
                      )}
                    </td>
                    <td className="muted">{command.category}</td>
                    <td className="row-actions">
                      <button
                        className="small"
                        aria-label={`Change keys of ${command.title}`}
                        title="Record a new key, replacing the current ones"
                        onClick={() => setRecording({ commandId: command.id, mode: "change" })}
                      >
                        Change
                      </button>
                      <button
                        className="small"
                        aria-label={`Add key to ${command.title}`}
                        title="Record another key"
                        onClick={() => setRecording({ commandId: command.id, mode: "add" })}
                      >
                        Add
                      </button>
                      <button
                        className="small"
                        aria-label={`Reset ${command.title}`}
                        title="Back to the default keys"
                        disabled={!customised}
                        onClick={() => resetCommand(command.id)}
                      >
                        Reset
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="muted empty">No command matches “{query}”.</p>}
        </div>
      </div>
    </div>
  );
}
