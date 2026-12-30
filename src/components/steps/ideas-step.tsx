"use client";

import { Trash2 } from "lucide-react";
import { FormEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { findDiscussion, isDiscussed } from "@/lib/discussions";
import { AutoField } from "@/src/components/auto-field";
import { DiscussionThread } from "@/src/components/discussion";
import { Chip, ConfirmBox, FieldLabel, StepIntro } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

const FRAMES = [
  "How does ___ affect ___ among ___?",
  "Is there a link between ___ and ___?",
  "How is ___ different from ___ when it comes to ___?",
  "Why do some ___ do ___ while others don't?",
];

export function IdeasStep() {
  const { project, save, ask, coachBusy } = useWorkspace();
  const ideas = project.state.candidateQuestions;
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const hasBlanks = draft.includes("___");
  const done = ideas.filter((idea) => isDiscussed(project.state, "idea", idea.id));
  const [openId, setOpenId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function remove(id: string) {
    setDeletingId(null);
    save({ candidateQuestions: ideas.filter((row) => row.id !== id) });
  }

  function pickFrame(frame: string) {
    setDraft(frame);
    // Select the first blank so typing replaces it.
    requestAnimationFrame(() => {
      const start = frame.indexOf("___");
      input.current?.focus();
      input.current?.setSelectionRange(start, start + 3);
    });
  }

  function add(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || hasBlanks) return;
    save({
      candidateQuestions: [...ideas, { id: crypto.randomUUID(), text, notes: "" }],
    });
    setDraft("");
    input.current?.focus();
  }

  return (
    <div className="space-y-9">
      <StepIntro title="What do you wonder?">
        Write at least two questions you&apos;d love to know the answer to. Rough is fine. Then pick
        your favorite and think it through with your coach.
      </StepIntro>

      <form className="space-y-3" onSubmit={add}>
        <FieldLabel
          htmlFor="idea"
          label={ideas.length === 0 ? "Your first question" : "Another question"}
          help="Not sure how to start? Tap a pattern and fill in the blanks."
        />
        <div className="flex flex-wrap gap-2">
          {FRAMES.map((frame) => (
            <Chip key={frame} onClick={() => pickFrame(frame)}>
              {frame}
            </Chip>
          ))}
        </div>
        <Textarea
          id="idea"
          ref={input}
          rows={2}
          value={draft}
          maxLength={500}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Tab hops to the next blank while there is one ahead.
            const blank = draft.indexOf("___", event.currentTarget.selectionEnd);
            if (event.key === "Tab" && !event.shiftKey && blank !== -1) {
              event.preventDefault();
              event.currentTarget.setSelectionRange(blank, blank + 3);
              return;
            }
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              add(event);
            }
          }}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!draft.trim() || hasBlanks}>
            Add question
          </Button>
          {hasBlanks ? (
            <p className="text-sm text-slate-400">Replace each ___ with your own words. Press Tab to jump to the next one.</p>
          ) : null}
        </div>
      </form>

      {ideas.length > 0 ? (
        <section className="space-y-3">
          <h3 className="font-medium">
            Your questions{" "}
            <span className="font-normal text-slate-400">
              {ideas.length < 2
                ? "1 of 2"
                : done.length === 0
                  ? "Now think one through"
                  : `${done.length} thought through`}
            </span>
          </h3>
          <ul className="space-y-3">
            {ideas.map((idea, index) => (
              <li key={idea.id} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-3 sm:p-4">
                <div className="flex items-start gap-2">
                <div className="flex-1">
                  <AutoField
                    value={idea.text}
                    rows={2}
                    maxLength={500}
                    label={`Question ${index + 1}`}
                    onSave={(text) =>
                      save({
                        candidateQuestions: ideas.map((row) =>
                          row.id === idea.id ? { ...row, text } : row,
                        ),
                      })
                    }
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete question ${index + 1}`}
                  onClick={() =>
                    findDiscussion(project.state, "idea", idea.id).turns.length > 0
                      ? setDeletingId(idea.id)
                      : remove(idea.id)
                  }
                >
                  <Trash2 className="text-slate-400" aria-hidden />
                </Button>
                </div>
                {deletingId === idea.id ? (
                  <ConfirmBox
                    question="Delete a question you've thought about?"
                    detail="What you wrote with your coach about it goes too. You can't get it back. To change the question, just edit it."
                    confirm="Delete question"
                    cancel="Keep it"
                    onConfirm={() => remove(idea.id)}
                    onCancel={() => setDeletingId(null)}
                  />
                ) : null}
                <Button
                  size="sm"
                  variant={done.length === 0 && openId !== idea.id ? "default" : "outline"}
                  aria-expanded={openId === idea.id}
                  onClick={() => setOpenId(openId === idea.id ? null : idea.id)}
                >
                  {openId === idea.id
                    ? "Hide"
                    : done.includes(idea)
                      ? "See how I thought it through"
                      : "Think it through with my coach"}
                </Button>
                {openId === idea.id ? (
                  <DiscussionThread
                    kind="idea"
                    targetId={idea.id}
                    finished="You've predicted, doubted, and planned a test. Would you word your question differently now? Edit it above."
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-2 border-t border-slate-800 pt-6">
        <h3 className="font-medium">Stuck?</h3>
        <div className="flex flex-wrap gap-2">
          <Chip
            disabled={coachBusy}
            onClick={() => ask("I'm stuck coming up with question ideas. Can you ask me a few things to get me thinking?")}
          >
            Brainstorm with the coach
          </Chip>
          <Chip
            disabled={coachBusy || ideas.length === 0}
            onClick={() => ask(`What do you think of my question ideas so far? ${ideas.map((q, i) => `${i + 1}. ${q.text}`).join(" ")}`)}
          >
            Get feedback on my ideas
          </Chip>
        </div>
      </section>
    </div>
  );
}
