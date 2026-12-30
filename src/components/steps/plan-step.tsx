"use client";

import { Copy, Download, Printer, Share2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { buildPlan } from "@/lib/plan";
import { Markdown } from "@/src/components/markdown";
import { Chip, StepIntro } from "@/src/components/ui-bits";
import { useWorkspace } from "@/src/components/workspace-context";

export function PlanStep() {
  const { project, papers, decisions, steps, goTo, ask, coachBusy } = useWorkspace();
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const step = steps.find((row) => row.id === "plan")!;
  const plan = buildPlan(project, papers, decisions);

  async function copy() {
    try {
      await navigator.clipboard.writeText(plan);
      setCopied("yes");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied("failed");
    }
  }

  /** The phone's own share sheet: messages, email, Drive, or AirDrop. */
  async function share() {
    try {
      await navigator.share({ title: project.name, text: plan });
    } catch {
      // They closed the share sheet.
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([plan], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project.name.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 60) || "research-plan"}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-7">
      <div className="print:hidden">
        <StepIntro title={step.done ? "You did it. Here's your research plan." : "Your research plan"}>
          {step.done
            ? "Everything here is your own thinking, backed by real papers. Show it to a teacher or mentor and ask what they'd change."
            : "This fills in as you go. A few things are still missing."}
        </StepIntro>
      </div>

      {step.done ? (
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button onClick={() => window.print()}>
            <Printer aria-hidden /> Print or save as PDF
          </Button>
          {typeof navigator !== "undefined" && "share" in navigator ? (
            <Button variant="outline" onClick={() => void share()}>
              <Share2 aria-hidden /> Share
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => void copy()}>
            <Copy aria-hidden /> {copied === "yes" ? "Copied" : copied === "failed" ? "Couldn't copy. Try Download" : "Copy text"}
          </Button>
          <Button variant="outline" onClick={download}>
            <Download aria-hidden /> Download
          </Button>
        </div>
      ) : (
        <ul className="space-y-1 text-sm text-slate-300 print:hidden">
          {step.missing.map((item) => (
            <li key={item}>
              Still to do: {item.charAt(0).toLowerCase() + item.slice(1)}{" "}
              <button
                type="button"
                className="text-sky-300 underline pointer-coarse:py-3 underline-offset-4"
                onClick={() => goTo(/papers/.test(item) ? "papers" : "question")}
              >
                Go there
              </button>
            </li>
          ))}
        </ul>
      )}

      <article className="print-area rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-8">
        <Markdown>{plan}</Markdown>
      </article>

      {step.done ? (
        <p className="text-sm leading-relaxed text-slate-300 print:hidden">
          Your plan ends with a note about using AI. Keep it when you share your plan, and check your
          school&apos;s rules about AI before you turn anything in.
        </p>
      ) : null}

      {step.done ? (
        <section className="space-y-2 print:hidden">
          <h3 className="font-medium">What next?</h3>
          <div className="flex flex-wrap gap-2">
            <Chip disabled={coachBusy} onClick={() => ask("How do I ask a teacher or mentor to look at my research plan?")}>
              How do I show this to a teacher?
            </Chip>
            <Chip disabled={coachBusy} onClick={() => ask("What tough questions might someone ask about my plan?")}>
              Practice tough questions
            </Chip>
          </div>
        </section>
      ) : null}
    </div>
  );
}
