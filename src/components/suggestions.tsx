"use client";

import { Button } from "@/components/ui/button";
import type { ProposedPatch } from "@/lib/db/types";
import { useWorkspace } from "@/src/components/workspace-context";

const FIELD_LABELS: Record<string, string> = {
  interest: "Topic",
  background: "What you know",
  experienceLevel: "Experience",
  constraints: "Limits",
  candidateQuestions: "Question ideas",
  chosenQuestion: "Your question",
  noveltyClaim: "What's still unknown",
  openQuestions: "Open questions",
  studentTakeaways: "Your takeaways",
  identifiedGaps: "What's missing in the research",
  conflictingEvidenceNotes: "Where papers disagree",
};

const textOf = (item: unknown) =>
  typeof item === "object" && item && "text" in item
    ? String((item as { text: unknown }).text)
    : String(item);

/** Only what accepting would add; the rest is already in the project. */
function newItems(items: unknown[], existing: unknown): string[] {
  const have = Array.isArray(existing) ? existing.map(textOf) : [];
  return items.map(textOf).filter((text) => !have.includes(text));
}

/** The coach never changes research notes itself; the student decides. */
export function Suggestions({
  patches,
  busyId,
  onResolve,
}: {
  patches: ProposedPatch[];
  busyId: string | null;
  onResolve: (id: string, action: "accepted" | "rejected") => void;
}) {
  return patches.map((patch) => (
    <section
      key={patch.id}
      aria-label="Suggestion from your coach"
      className="space-y-3 rounded-xl border border-indigo-400/40 bg-indigo-500/10 p-4 text-sm"
    >
      <p className="font-medium text-indigo-100">Save this to your project?</p>
      <Body patch={patch} />
      <div className="flex gap-2">
        <Button size="sm" disabled={busyId !== null} onClick={() => onResolve(patch.id, "accepted")}>
          Save
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busyId !== null}
          onClick={() => onResolve(patch.id, "rejected")}
        >
          No thanks
        </Button>
      </div>
    </section>
  ));
}

function Body({ patch }: { patch: ProposedPatch }) {
  const { project } = useWorkspace();
  const { payload } = patch;
  const current = project.state as unknown as Record<string, unknown>;
  if (patch.tool === "add_paper") {
    return (
      <p>
        Paper: {String(payload.title ?? "Untitled")}
        {payload.year ? ` (${String(payload.year)})` : ""}
      </p>
    );
  }
  if (patch.tool === "log_decision") {
    return (
      <div className="space-y-1">
        <p>{String(payload.summary ?? "")}</p>
        {payload.rationale ? <p className="text-slate-300">Why: {String(payload.rationale)}</p> : null}
      </div>
    );
  }
  return (
    <dl className="space-y-2">
      {Object.entries(payload)
        .filter(([key]) => key in FIELD_LABELS)
        .map(([key, value]) => (
          <div key={key}>
            <dt className="text-slate-400">{FIELD_LABELS[key]}</dt>
            <dd>
              {Array.isArray(value) ? (
                <ul className="list-disc pl-5">
                  {newItems(value, current[key]).map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              ) : (
                String(value ?? "(clear it)")
              )}
            </dd>
          </div>
        ))}
    </dl>
  );
}
