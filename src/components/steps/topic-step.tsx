"use client";

import { Plus, X } from "lucide-react";
import { FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TopicAngle } from "@/lib/ai/study-aids";
import { api, messageOf } from "@/lib/client/api";
import { isInterestSpecific } from "@/lib/phases/gates";
import { AutoField } from "@/src/components/auto-field";
import { Chip, ErrorNote, FieldLabel, StepIntro, Working } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

const BACKGROUND_IDEAS = [
  "I'm completely new to this topic.",
  "I learned a bit about this in class.",
  "I've watched videos about it.",
];

const LIMIT_IDEAS = [
  "About 4 weeks to finish",
  "No lab or special equipment",
  "No budget",
  "Only free online sources",
  "I can survey classmates",
];

export function TopicStep() {
  const { project, save } = useWorkspace();
  const { state } = project;
  const specific = isInterestSpecific(state.interest);
  const [angles, setAngles] = useState<TopicAngle[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState("");

  async function narrow() {
    setLoading(true);
    setError(null);
    try {
      const body = await api<{ angles: TopicAngle[] }>("/api/angles", {
        body: { interest: state.interest },
      });
      setAngles(body.angles);
    } catch (narrowError) {
      setError(messageOf(narrowError));
    } finally {
      setLoading(false);
    }
  }

  function addLimit(text: string) {
    const value = text.trim();
    if (!value || state.constraints.includes(value)) return;
    save({ constraints: [...state.constraints, value] });
  }

  function handleLimit(event: FormEvent) {
    event.preventDefault();
    addLimit(limit);
    setLimit("");
  }

  return (
    <div className="space-y-9">
      <StepIntro title="Let's set up your topic">
        Three quick things so your coach can fit everything to you. You can change them any time,
        and everything saves by itself.
      </StepIntro>

      <section className="space-y-3">
        <FieldLabel
          htmlFor="interest"
          label="What's your topic?"
          help="The best topics name a specific thing and a group or place."
        />
        <AutoField
          id="interest"
          value={state.interest}
          rows={2}
          maxLength={500}
          onSave={(interest) => save({ interest })}
        />
        {!specific && state.interest.trim() ? (
          <p className="text-sm text-amber-200">
            That&apos;s a big area. Pick one part of it so you can go deep.
          </p>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant={specific ? "outline" : "default"}
          disabled={loading || state.interest.trim().length < 2}
          onClick={() => void narrow()}
        >
          {loading ? <Working>Finding ideas</Working> : specific ? "Show me narrower ideas" : "Help me narrow it down"}
        </Button>
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        {angles ? (
          <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800" aria-label="Narrower topics">
            {angles.map((angle) => {
              const chosen = state.interest === angle.topic;
              return (
                <li key={angle.topic}>
                  <button
                    type="button"
                    aria-pressed={chosen}
                    className={`w-full space-y-0.5 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${chosen ? "bg-sky-400/10" : "hover:bg-slate-800/50"}`}
                    onClick={() => save({ interest: angle.topic })}
                  >
                    <span className="block font-medium">
                      {angle.topic}
                      {chosen ? <span className="ml-2 text-sm text-sky-300">Chosen</span> : null}
                    </span>
                    <span className="block text-sm text-slate-400">{angle.why}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>

      <section className="space-y-3">
        <FieldLabel
          htmlFor="background"
          label="What do you already know about it?"
          help="Classes, videos, books, or things you've noticed. “Nothing yet” is a fine answer."
        />
        <AutoField
          id="background"
          value={state.background}
          rows={3}
          onSave={(background) => save({ background })}
        />
        {state.background.trim() ? null : (
          <div className="flex flex-wrap gap-2">
            {BACKGROUND_IDEAS.map((idea) => (
              <Chip key={idea} onClick={() => save({ background: idea })}>
                {idea}
              </Chip>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <FieldLabel
          htmlFor="limit"
          label="What are your limits?"
          help="This keeps your project something you can really finish. Tap any that fit, or add your own."
        />
        {state.constraints.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Your limits">
            {state.constraints.map((item) => (
              <li
                key={item}
                className="flex items-center gap-1 rounded-full bg-sky-400/15 py-1 pl-3 pr-1 text-sm text-sky-100"
              >
                {item}
                <button
                  type="button"
                  aria-label={`Remove ${item}`}
                  className="rounded-full p-1.5 hover:bg-sky-400/20 pointer-coarse:-my-2 pointer-coarse:p-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() =>
                    save({ constraints: state.constraints.filter((row) => row !== item) })
                  }
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {LIMIT_IDEAS.filter((idea) => !state.constraints.includes(idea)).map((idea) => (
            <Chip key={idea} onClick={() => addLimit(idea)}>
              <Plus className="-ml-0.5 mr-1 inline size-3.5" aria-hidden />
              {idea}
            </Chip>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={handleLimit}>
          <Input
            id="limit"
            value={limit}
            maxLength={200}
            placeholder="Something else, like “it's for a science fair”"
            onChange={(event) => setLimit(event.target.value)}
          />
          <Button type="submit" variant="outline" disabled={!limit.trim()}>
            Add
          </Button>
        </form>
      </section>
    </div>
  );
}
