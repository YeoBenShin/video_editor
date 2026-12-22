/** Chat with the in-app AI agent. Shows its replies and each tool it calls. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentEvent } from "../../shared/messages";
import { api } from "../api";
import type { ChatMessage } from "../useEditor";

interface ChatPanelProps {
  chat: ChatMessage[];
  onError: (error: unknown) => void;
}

interface Turn {
  turnId: string;
  userText: string;
  events: AgentEvent[];
  done: boolean;
}

export function ChatPanel({ chat, onError }: ChatPanelProps) {
  const [providers, setProviders] = useState<{ id: string; displayName: string }[]>([]);
  const [providerId, setProviderId] = useState("");
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const turns = useMemo(() => groupTurns(chat), [chat]);
  const busy = turns.length > 0 && !turns[turns.length - 1]!.done;

  useEffect(() => {
    api
      .listAgents()
      .then(({ providers: list }) => {
        setProviders(list);
        setProviderId((current) => current || list[0]?.id || "");
      })
      .catch(onError);
  }, [onError]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat]);

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    try {
      await api.sendChat(providerId, text);
      setDraft("");
    } catch (error) {
      onError(error);
    }
  };

  return (
    <div className="chat" data-testid="chat">
      <header className="panel-header">
        <h2>AI Assistant</h2>
        <select value={providerId} onChange={(event) => setProviderId(event.target.value)} aria-label="Agent">
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.displayName}
            </option>
          ))}
        </select>
        <button
          className="small"
          onClick={() => api.resetChat().then(() => location.reload(), onError)}
          title="Start a new conversation"
        >
          New
        </button>
      </header>
      <div className="chat-log" ref={listRef}>
        {turns.length === 0 && (
          <p className="muted">
            Ask for edits, e.g. "Move the intro to the beginning and shorten it to 3 seconds", "Add captions", "Make it
            warmer", or "Make a title scene that says Kubernetes 101".
          </p>
        )}
        {turns.map((turn) => (
          <div key={turn.turnId} className="turn">
            <div className="bubble user">{turn.userText}</div>
            {turn.events.map((event, index) => (
              <EventView key={index} event={event} results={turn.events} />
            ))}
            {!turn.done && <div className="muted working">Working…</div>}
          </div>
        ))}
      </div>
      <form
        className="chat-input"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          value={draft}
          rows={2}
          placeholder="Tell the agent what to edit…"
          aria-label="Message"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void send();
            }
          }}
        />
        {busy ? (
          <button type="button" onClick={() => api.cancelChat().catch(onError)}>
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!draft.trim() || !providerId}>
            Send
          </button>
        )}
      </form>
    </div>
  );
}

function EventView({ event, results }: { event: AgentEvent; results: AgentEvent[] }) {
  switch (event.kind) {
    case "text":
      return <div className="bubble agent">{event.text}</div>;
    case "tool_call": {
      const result = results.find((r) => r.kind === "tool_result" && r.id === event.id) as
        | Extract<AgentEvent, { kind: "tool_result" }>
        | undefined;
      const status = !result ? "…" : result.isError ? "✗" : "✓";
      return (
        <details className={`tool ${result?.isError ? "error" : ""}`}>
          <summary>
            {status} {event.name}
          </summary>
          <pre>{JSON.stringify(event.input, null, 1)}</pre>
          {result && <pre>{result.text}</pre>}
        </details>
      );
    }
    case "tool_result":
      return null;
    case "done":
      return event.error ? <div className="bubble error">{event.error}</div> : null;
  }
}

function groupTurns(chat: ChatMessage[]): Turn[] {
  const turns = new Map<string, Turn>();
  for (const message of chat) {
    let turn = turns.get(message.turnId);
    if (!turn) {
      turn = { turnId: message.turnId, userText: "", events: [], done: false };
      turns.set(message.turnId, turn);
    }
    if (message.type === "chat_user") turn.userText = message.text;
    else {
      turn.events.push(message.event);
      if (message.event.kind === "done") turn.done = true;
    }
  }
  return [...turns.values()];
}
