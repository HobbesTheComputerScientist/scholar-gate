import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Logo } from "@/src/components/logo";

export const metadata: Metadata = { title: "See an example | Research Coach" };

const PROJECT_ID = /^[0-9a-f-]{36}$/i;

/** A finished walkthrough of the hardest part. No AI, no account. */
export default async function ExamplePage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  // Opened from a project: every way out leads back to it.
  const { project } = await searchParams;
  const from = typeof project === "string" && PROJECT_ID.test(project) ? project : null;
  const back = from ? `/projects/${from}?step=papers` : "/";
  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" aria-label="Research Coach home" className="pointer-coarse:py-2">
          <Logo />
        </Link>
        <Button asChild size="sm" variant="ghost">
          <Link href={back}>Skip</Link>
        </Button>
      </header>
      <main className="space-y-10 pb-20 pt-8">
        <div className="space-y-3">
          <h1 className="text-balance text-3xl font-semibold tracking-tight">
            How Maya questioned two studies
          </h1>
          <p className="text-pretty leading-relaxed text-slate-300">
            Two minutes, no account. Maya wonders if music helps plants grow. Read what she read, think
            for yourself, then tap to see what she wrote.
          </p>
          <p className="rounded-lg border border-amber-300/40 bg-amber-300/5 px-3 py-2 text-sm text-amber-100">
            Maya and both studies are made up for practice. In your project, every paper is real.
          </p>
        </div>

        <Part number={1} title="Read the first study">
          <Study name="Study A">
            Twelve bean plants grew in a classroom for three weeks. Six stood next to a speaker on the
            windowsill that played music. Six stood on a shelf at the back. The plants by the speaker
            grew 3 cm taller.
          </Study>
          <Think question="So music helps plants grow. What makes you doubt that?">
            <Said who="Maya">The study was small.</Said>
            <Said who="Coach">
              Twelve plants is small, yes. Now picture the room. What else was different for the
              plants next to the speaker?
            </Said>
            <Said who="Maya">
              Oh, the speaker was on the windowsill! Those plants got more sun, so the music might not
              have done anything.
            </Said>
            <Note>
              &ldquo;It was small&rdquo; fits almost any study. Maya&apos;s second answer only fits this one. That&apos;s
              what makes it a strong critique. The coach asked, but she spotted it.
            </Note>
          </Think>
        </Part>

        <Part number={2} title="Put a second study next to it">
          <Study name="Study B">
            Forty bean plants grew in a lab for three weeks, all under the same lamps. Half heard music
            for eight hours a day. Both groups grew the same amount.
          </Study>
          <Think question="Where do the two studies agree? Where do they differ, and why might that be?">
            <Said who="Maya">
              They both used bean plants for three weeks. But A says music helps and B says it
              doesn&apos;t. In B the light was the same for everyone, so I think the sun made the
              difference in A.
            </Said>
            <Said who="Coach">
              You used one study to explain the other, which is the hard part. What does neither study
              tell you?
            </Said>
            <Said who="Maya">
              They only tried beans, and only music. Maybe other plants, or just shaking them, would be
              different.
            </Said>
            <Note>
              This is where new questions come from: not from one study, but from the space between two.
            </Note>
          </Think>
        </Part>

        <Part number={3} title="Turn it into a question">
          <Think question="What could Maya ask that these studies haven't answered?">
            <Said who="Maya">
              Does gentle shaking change how tall pea plants grow when they all get the same light?
            </Said>
            <Note>
              It&apos;s clear, she can test it on a shelf at home, and neither study answers it. Every word
              is hers.
            </Note>
          </Think>
        </Part>

        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="font-semibold">What if Maya asks the coach to do it for her?</h2>
          <Said who="Maya">Just tell me what the gap is.</Said>
          <Said who="Coach">
            That part is yours, and I&apos;ll help you find it. Look at Study A and Study B: which plants
            did each one use?
          </Said>
          <Note>
            The coach asks, explains, and gives feedback. It&apos;s built not to write your question, your
            notes, or your comparison. It&apos;s an AI, so it can still get things wrong.
          </Note>
        </section>

        <Button asChild size="lg">
          <Link href={back}>{from ? "Back to my papers" : "Start with my own topic"}</Link>
        </Button>
      </main>
    </div>
  );
}

function Part({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">
        <span className="mr-2 text-sky-300">{number}.</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Study({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="space-y-1 rounded-xl border border-slate-800 bg-slate-900 p-4">
      <h3 className="text-sm font-medium text-sky-300">{name} (made up)</h3>
      <p className="text-pretty leading-relaxed">{children}</p>
    </div>
  );
}

function Think({ question, children }: { question: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <p className="text-pretty font-medium leading-snug">{question}</p>
      <details className="group">
        <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-slate-700 px-4 text-sm text-sky-200 hover:border-sky-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="group-open:hidden">I have an idea. Show me Maya&apos;s</span>
          <span className="hidden group-open:inline">Hide</span>
        </summary>
        <div className="mt-4 space-y-3">{children}</div>
      </details>
    </div>
  );
}

function Said({ who, children }: { who: "Maya" | "Coach"; children: ReactNode }) {
  return (
    <p
      className={`text-pretty leading-relaxed ${who === "Maya" ? "border-l-2 border-sky-400/50 pl-3" : "text-slate-200"}`}
    >
      <span className="font-medium text-sky-300">{who}: </span>
      {children}
    </p>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-pretty text-sm leading-relaxed text-slate-400">{children}</p>;
}
