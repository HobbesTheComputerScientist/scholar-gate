"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/src/components/markdown";
import type { ChatMessage, ProposedPatch } from "@/lib/db/types";

export function ChatPanel({
  topic,
  messages,
  sending,
  notices,
  onSend,
}: {
  /** The project's topic, used in the opening message. */
  topic: string;
  messages: ChatMessage[];
  sending: boolean;
  /** Short status lines from the last turn (fallbacks, profile updates). */
  notices: string[];
  onSend: (message: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Scroll only the message list. scrollIntoView would also scroll the page.
  useEffect(() => {
    const list = scrollRef.current;
    if (list) {
      list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
    }
  }, [messages, sending]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) {
      return;
    }
    setDraft("");
    await onSend(text);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1"
      >
        <OpeningMessage topic={topic} />
        {messages.map((message) => (
          <article
            key={message.id}
            className={
              message.role === "user"
                ? "ml-8 rounded-xl rounded-br-sm border border-sky-400/25 bg-sky-400/10 px-3 py-2 text-sm"
                : "mr-8 rounded-xl rounded-bl-sm border border-slate-800 bg-slate-950/60 px-3 py-2 text-sm"
            }
          >
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {message.role === "user" ? "You" : "Coach"}
            </p>
            {message.role === "assistant" ? (
              message.content ? (
                <Markdown>{message.content}</Markdown>
              ) : (
                <ThinkingDots />
              )
            ) : (
              <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
            )}
          </article>
        ))}
        {notices.map((notice) => (
          <p
            key={notice}
            role="status"
            className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs text-indigo-100"
          >
            {notice}
          </p>
        ))}
      </div>
      <form className="mt-3 space-y-2 border-t border-slate-800 pt-3" onSubmit={handleSubmit}>
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={
            messages.length === 0
              ? "What do you already know, and what are you curious about?"
              : "Write in your own words…"
          }
          disabled={sending}
          rows={3}
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={sending || draft.trim().length === 0}>
            Send
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Fixed welcome shown at the top of every project chat (not stored). */
function OpeningMessage({ topic }: { topic: string }) {
  return (
    <article className="mr-8 space-y-2 rounded-xl rounded-bl-sm border border-slate-800 bg-slate-950/60 px-3 py-2 text-sm leading-relaxed">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        Coach
      </p>
      <p>
        Welcome! I&apos;m your research coach. I&apos;ll help you learn{" "}
        {topic.trim() ? (
          <span className="font-medium text-sky-300">{topic.trim()}</span>
        ) : (
          "your topic"
        )}{" "}
        and find a research question of your own.
      </p>
      <p>To get started, send me a message with:</p>
      <ol className="list-decimal space-y-0.5 pl-5">
        <li>what you already know about the topic (nothing yet is fine)</li>
        <li>what makes you curious about it</li>
        <li>any limits, like your deadline or the tools and data you have</li>
      </ol>
      <p className="text-muted-foreground">
        I&apos;ll explain the key ideas and suggest real papers to read. When you
        feel ready, take the comprehension check to work toward Phase 2.
      </p>
    </article>
  );
}

function ThinkingDots() {
  return (
    <span className="flex items-center gap-1 py-1" aria-label="Coach is thinking">
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          className="size-1.5 animate-bounce rounded-full bg-sky-400"
          style={{ animationDelay: `${dot * 150}ms` }}
        />
      ))}
    </span>
  );
}

export async function streamChat(
  projectId: string,
  message: string,
  onEvent: (event: {
    type: string;
    delta?: string;
    patch?: ProposedPatch;
    message?: string;
    fields?: string[];
  }) => void,
) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectId, message }),
  });
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(body.error ?? "Chat request failed.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";
    for (const chunk of chunks) {
      const line = chunk
        .split("\n")
        .find((entry) => entry.startsWith("data: "));
      if (!line) {
        continue;
      }
      onEvent(JSON.parse(line.slice(6)) as Parameters<typeof onEvent>[0]);
    }
  }
}
