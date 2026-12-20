/**
 * Runs chat turns from the in-app chat panel through an agent provider, one
 * turn at a time, and keeps each provider's conversation going between turns.
 */
import { randomUUID } from "node:crypto";
import { OperationError } from "../shared/operations";
import type { AgentEvent, ServerMessage } from "../shared/messages";
import type { AgentProvider } from "./agents/types";

type ChatMessage = Extract<ServerMessage, { type: "chat" | "chat_user" }>;

export class ChatBusyError extends OperationError {
  constructor() {
    super("The agent is still working on the last message. Wait or stop it first.");
    this.name = "ChatBusyError";
  }
}

export class ChatService {
  private readonly sessions = new Map<string, string>();
  private readonly history: ChatMessage[] = [];
  private running: AbortController | undefined;

  constructor(
    private readonly providers: AgentProvider[],
    private readonly broadcast: (message: ChatMessage) => void,
  ) {}

  listProviders(): { id: string; displayName: string }[] {
    return this.providers.map(({ id, displayName }) => ({ id, displayName }));
  }

  getHistory(): ChatMessage[] {
    return this.history;
  }

  isBusy(): boolean {
    return this.running !== undefined;
  }

  /** Starts a turn and returns its id at once; events follow through broadcast. */
  send(providerId: string, text: string): string {
    const provider = this.providers.find((candidate) => candidate.id === providerId);
    if (!provider) throw new OperationError(`No agent provider "${providerId}".`);
    if (this.running) throw new ChatBusyError();
    const turnId = randomUUID();
    const controller = new AbortController();
    this.running = controller;
    this.emit({ type: "chat_user", turnId, providerId, text });

    const onEvent = (event: AgentEvent) => {
      if (event.kind === "done" && event.sessionId) this.sessions.set(providerId, event.sessionId);
      this.emit({ type: "chat", turnId, providerId, event });
    };
    provider
      .run({ prompt: text, sessionId: this.sessions.get(providerId), signal: controller.signal }, onEvent)
      .catch((error: Error) => onEvent({ kind: "done", error: error.message }))
      .finally(() => {
        if (this.running === controller) this.running = undefined;
      });
    return turnId;
  }

  cancel(): void {
    this.running?.abort();
  }

  /** Forgets all conversations, so the next message starts fresh. */
  reset(): void {
    this.sessions.clear();
    this.history.length = 0;
  }

  private emit(message: ChatMessage): void {
    this.history.push(message);
    this.broadcast(message);
  }
}
