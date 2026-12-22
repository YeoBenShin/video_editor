/**
 * Live connection to the editor server. Keeps the latest open project, the
 * project list, the media library, scenes, jobs and chat messages, and reconnects if the connection drops.
 */
import { useEffect, useRef, useState } from "react";
import type { Job, LibraryEntry, ProjectChangeInfo, ProjectList, SceneMeta, ServerMessage } from "../shared/messages";
import type { Project } from "../shared/project";

export type ChatMessage = Extract<ServerMessage, { type: "chat" | "chat_user" }>;

export interface EditorState {
  connected: boolean;
  /** The open project. */
  project: Project | null;
  projects: ProjectList | null;
  library: LibraryEntry[];
  lastChange: ProjectChangeInfo | null;
  /** Clip ids an agent changed in its last edit, to highlight them. */
  agentTouchedClipIds: Set<string>;
  scenes: SceneMeta[];
  jobs: Job[];
  chat: ChatMessage[];
}

const RECONNECT_DELAY_MS = 1000;

export function useEditor(): EditorState {
  const [state, setState] = useState<EditorState>({
    connected: false,
    project: null,
    projects: null,
    library: [],
    lastChange: null,
    agentTouchedClipIds: new Set(),
    scenes: [],
    jobs: [],
    chat: [],
  });
  const projectRef = useRef<Project | null>(null);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    void fetch("/api/chat")
      .then((response) => response.json())
      .then((history: ChatMessage[]) => setState((s) => (s.chat.length ? s : { ...s, chat: history })));

    const connect = () => {
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${protocol}://${location.host}/ws`);
      socket.onopen = () => setState((s) => ({ ...s, connected: true }));
      socket.onclose = () => {
        setState((s) => ({ ...s, connected: false }));
        if (!stopped) retry = setTimeout(connect, RECONNECT_DELAY_MS);
      };
      socket.onmessage = (event) => {
        const message = JSON.parse(event.data as string) as ServerMessage;
        setState((s) => reduce(s, message, projectRef.current));
        if (message.type === "project") projectRef.current = message.project;
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, []);

  return state;
}

function reduce(state: EditorState, message: ServerMessage, previous: Project | null): EditorState {
  switch (message.type) {
    case "project": {
      const byAgent = message.change?.actor.startsWith("agent") ?? false;
      return {
        ...state,
        project: message.project,
        lastChange: message.change,
        agentTouchedClipIds:
          byAgent && previous?.id === message.project.id ? changedClipIds(previous, message.project) : new Set(),
      };
    }
    case "projects":
      return { ...state, projects: message.list };
    case "library":
      return { ...state, library: message.media };
    case "scenes":
      return { ...state, scenes: message.scenes };
    case "job":
      return { ...state, jobs: [...state.jobs.filter((job) => job.id !== message.job.id), message.job] };
    case "chat":
    case "chat_user":
      return { ...state, chat: [...state.chat, message] };
  }
}

/** Ids of clips that are new or different in `next`. */
function changedClipIds(previous: Project, next: Project): Set<string> {
  const before = new Map(previous.tracks.flatMap((t) => t.clips.map((c) => [c.id, JSON.stringify(c) + t.id])));
  const changed = new Set<string>();
  for (const track of next.tracks) {
    for (const clip of track.clips) {
      if (before.get(clip.id) !== JSON.stringify(clip) + track.id) changed.add(clip.id);
    }
  }
  return changed;
}
