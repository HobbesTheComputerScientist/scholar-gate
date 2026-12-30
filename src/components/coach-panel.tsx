"use client";

import { ArrowUp } from "lucide-react";
import { FormEvent, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useDraft } from "@/lib/client/use-draft";
import type { ChatMessage, ProposedPatch } from "@/lib/db/types";
import type { StepId } from "@/lib/phases/steps";
import { LogoMark } from "@/src/components/logo";
import { Markdown } from "@/src/components/markdown";
import { Suggestions } from "@/src/components/suggestions";
import { Chip } from "@/src/components/ui-bits";

const STARTERS: Record<StepId, string[]> = {
  topic: ["Help me pick a topic", "What makes a good research topic?"],
  learn: ["Explain that more simply", "Give me a real-life example", "Challenge me on this", "Find me a video or article"],
  ideas: ["Help me brainstorm", "Poke holes in my idea", "What makes a question researchable?", "Is my idea too big?"],
  quiz: ["Review the lesson with me", "Ask me a practice question"],
  papers: ["What kind of paper should I find next?", "Help me compare two papers", "Suggest some papers", "How do I read a research paper?"],
  question: ["What is a research gap?", "Do my papers already answer this?", "Is this doable for me?"],
  plan: ["What should I do next?", "What could go wrong with my idea?"],
};

export function CoachPanel({
  projectId,
  topic,
  step,
  messages,
  patches,
  busyPatchId,
  notices,
  failed,
  sending,
  visible,
  onSend,
  onResolve,
}: {
  projectId: string;
  topic: string;
  step: StepId;
  messages: ChatMessage[];
  patches: ProposedPatch[];
  busyPatchId: string | null;
  notices: string[];
  /** A message that got no answer. */
  failed: string | null;
  sending: boolean;
  /** On phones the chat is a tab; it can only scroll once it is showing. */
  visible: boolean;
  onSend: (message: string) => void;
  onResolve: (id: string, action: "accepted" | "rejected") => void;
}) {
  const [draft, setDraft] = useDraft(`chat-${projectId}`);
  const list = useRef<HTMLDivElement>(null);
  const lastId = messages.at(-1)?.id;
  const following = useRef(true);

  const question = useRef<HTMLDivElement>(null);
  const lastQuestion = messages.findLastIndex((message) => message.role === "user");

  // Follow a reply only until their question reaches the top, so a long answer
  // is read from its beginning. Scrolling by hand stops the following.
  useEffect(() => {
    following.current = true;
  }, [lastId, visible]);
  useEffect(() => {
    if (following.current && list.current) {
      const box = list.current;
      const bottom = box.scrollHeight - box.clientHeight;
      const top = question.current ? question.current.offsetTop - 16 : bottom;
      box.scrollTop = Math.min(bottom, top);
    }
  }, [messages, patches.length, notices.length, visible]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setDraft("");
    onSend(text);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-2.5 border-b border-slate-800 px-4 py-3">
        <LogoMark className="size-7" />
        <div>
          <h2 className="text-sm font-semibold leading-tight">Your coach</h2>
          <p className="text-xs text-slate-400">An AI tutor. It can make mistakes.</p>
        </div>
      </header>

      <div
        ref={list}
        className="relative min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5"
        onWheel={() => (following.current = false)}
        onTouchMove={() => (following.current = false)}
      >
        {messages.length === 0 ? (
          <div className="space-y-2 text-sm leading-relaxed">
            <p>
              Hi! I&apos;m here to help you explore{" "}
              {topic.trim() ? <span className="font-medium text-sky-300">{topic.trim()}</span> : "your topic"}.
            </p>
            <p>
              Follow the steps at your own pace. When something is confusing or you want to know more,
              ask me here. There are no silly questions.
            </p>
          </div>
        ) : null}
        {messages.map((message, index) =>
          message.role === "user" ? (
            <div
              key={message.id}
              ref={index === lastQuestion ? question : undefined}
              className="flex justify-end"
            >
              <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-sky-400/15 px-3.5 py-2 text-sm leading-relaxed">
                <span className="sr-only">You: </span>
                {message.content}
              </p>
            </div>
          ) : (
            <article key={message.id} aria-label="Coach" className="min-w-0 break-words">
              {message.content ? <Markdown>{message.content}</Markdown> : <ThinkingDots />}
            </article>
          ),
        )}
        {notices.map((notice) => (
          <p key={notice} role="status" className="text-sm text-slate-400">
            {notice}
          </p>
        ))}
        {failed && !sending ? (
          <Button size="sm" variant="outline" onClick={() => onSend(failed)}>
            Send it again
          </Button>
        ) : null}
      </div>

      {patches.length > 0 ? (
        <div className="max-h-[45%] shrink-0 space-y-3 overflow-y-auto border-t border-slate-800 p-3">
          {/* One at a time, so cards never bury the conversation. */}
          <Suggestions patches={patches.slice(0, 1)} busyId={busyPatchId} onResolve={onResolve} />
          {patches.length > 1 ? (
            <p className="text-xs text-slate-400">{patches.length - 1} more after this</p>
          ) : null}
        </div>
      ) : null}

      <div className="shrink-0 space-y-3 border-t border-slate-800 p-3">
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&>button]:shrink-0">
          {STARTERS[step].map((starter) => (
            <Chip key={starter} disabled={sending} onClick={() => onSend(starter)}>
              {starter}
            </Chip>
          ))}
        </div>
        <form className="flex items-end gap-2" onSubmit={submit}>
          <Textarea
            aria-label="Message your coach"
            className="max-h-40 min-h-11 resize-none [field-sizing:content]"
            rows={1}
            value={draft}
            maxLength={8000}
            placeholder="Ask your coach"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                submit(event);
              }
            }}
          />
          <Button type="submit" size="icon" className="size-11 shrink-0" aria-label="Send" disabled={sending || !draft.trim()}>
            <ArrowUp aria-hidden />
          </Button>
        </form>
      </div>
    </div>
  );
}

function ThinkingDots() {
  return (
    <span className="flex items-center gap-1 py-2" role="status" aria-label="Your coach is thinking">
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          className="size-1.5 animate-bounce rounded-full bg-sky-400 motion-reduce:animate-none"
          style={{ animationDelay: `${dot * 150}ms` }}
        />
      ))}
    </span>
  );
}
