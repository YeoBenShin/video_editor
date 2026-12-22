/**
 * The command registry: every editor action with its title, category and
 * default bindings. Data only; App maps each command id to a handler.
 *
 * Default bindings use "Cmd" for the platform command key (Meta on a Mac, Ctrl elsewhere).
 */

export interface CommandDef {
  id: CommandId;
  title: string;
  category: string;
  defaultBindings: string[];
  /** The command may run while a text field has focus, when its chord uses Cmd. */
  allowInTextInput?: boolean;
  /** The command runs again while the key is held down. */
  repeat?: boolean;
}

export type CommandId =
  | "playback.togglePlay"
  | "playhead.previousFrame"
  | "playhead.nextFrame"
  | "playhead.backSecond"
  | "playhead.forwardSecond"
  | "playhead.start"
  | "playhead.end"
  | "playhead.previousEditPoint"
  | "playhead.nextEditPoint"
  | "clip.split"
  | "clip.delete"
  | "edit.undo"
  | "edit.redo"
  | "selection.clear"
  | "timeline.toggleSnap"
  | "timeline.zoomIn"
  | "timeline.zoomOut"
  | "view.toggleSidebar"
  | "view.toggleInspector"
  | "view.toggleTimeline"
  | "view.showMedia"
  | "view.showScenes"
  | "view.showAssistant"
  | "view.showProjects"
  | "view.keyboardShortcuts";

export const COMMANDS: CommandDef[] = [
  { id: "playback.togglePlay", title: "Play / pause", category: "Playback", defaultBindings: ["Space"] },
  { id: "playhead.previousFrame", title: "Step back one frame", category: "Playback", defaultBindings: ["Left"], repeat: true },
  { id: "playhead.nextFrame", title: "Step forward one frame", category: "Playback", defaultBindings: ["Right"], repeat: true },
  { id: "playhead.backSecond", title: "Step back one second", category: "Playback", defaultBindings: ["Shift+Left"], repeat: true },
  { id: "playhead.forwardSecond", title: "Step forward one second", category: "Playback", defaultBindings: ["Shift+Right"], repeat: true },
  { id: "playhead.start", title: "Go to start", category: "Playback", defaultBindings: ["Home"] },
  { id: "playhead.end", title: "Go to end", category: "Playback", defaultBindings: ["End"] },
  { id: "playhead.previousEditPoint", title: "Previous edit point", category: "Playback", defaultBindings: ["Up"], repeat: true },
  { id: "playhead.nextEditPoint", title: "Next edit point", category: "Playback", defaultBindings: ["Down"], repeat: true },
  { id: "clip.split", title: "Split selected clip at playhead", category: "Edit", defaultBindings: ["S"] },
  { id: "clip.delete", title: "Delete selected clip", category: "Edit", defaultBindings: ["Delete", "Backspace"] },
  { id: "edit.undo", title: "Undo", category: "Edit", defaultBindings: ["Cmd+Z"], repeat: true },
  { id: "edit.redo", title: "Redo", category: "Edit", defaultBindings: ["Cmd+Shift+Z"], repeat: true },
  { id: "selection.clear", title: "Deselect", category: "Edit", defaultBindings: ["Escape"] },
  { id: "timeline.toggleSnap", title: "Toggle snapping", category: "Timeline", defaultBindings: ["N"] },
  { id: "timeline.zoomIn", title: "Zoom in", category: "Timeline", defaultBindings: ["="], repeat: true },
  { id: "timeline.zoomOut", title: "Zoom out", category: "Timeline", defaultBindings: ["-"], repeat: true },
  { id: "view.toggleSidebar", title: "Toggle side panel", category: "View", defaultBindings: ["Cmd+B"], allowInTextInput: true },
  { id: "view.toggleInspector", title: "Toggle inspector", category: "View", defaultBindings: ["Cmd+Alt+B"], allowInTextInput: true },
  { id: "view.toggleTimeline", title: "Toggle timeline", category: "View", defaultBindings: ["Cmd+J"], allowInTextInput: true },
  { id: "view.showMedia", title: "Show Media", category: "View", defaultBindings: ["Alt+1"] },
  { id: "view.showScenes", title: "Show Scenes", category: "View", defaultBindings: ["Alt+2"] },
  { id: "view.showAssistant", title: "Show AI Assistant", category: "View", defaultBindings: ["Alt+3"] },
  { id: "view.showProjects", title: "Show Projects", category: "View", defaultBindings: ["Alt+4"] },
  { id: "view.keyboardShortcuts", title: "Keyboard shortcuts", category: "View", defaultBindings: ["Cmd+/"], allowInTextInput: true },
];

export const COMMANDS_BY_ID = new Map<string, CommandDef>(COMMANDS.map((command) => [command.id, command]));

export type CommandHandlers = Record<CommandId, () => void>;
