"use client";

import ReactMarkdown, { type Components } from "react-markdown";
import { useState } from "react";
import remarkGfm from "remark-gfm";

import { SAVE_LINK_PREFIX } from "@/lib/papers/save-link";
import { useWorkspace } from "@/src/components/workspace-context";

/** One-tap save for papers the coach lists. */
function SavePaperButton({ openAlexId }: { openAlexId: string }) {
  const { papers, savePaperById } = useWorkspace();
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const saved = papers.some((paper) => paper.externalId === openAlexId);
  return (
    <button
      type="button"
      disabled={saved || state === "saving"}
      className="ml-1 rounded-full border border-sky-400/50 px-2.5 py-0.5 text-xs font-medium pointer-coarse:px-4 pointer-coarse:py-3 text-sky-200 hover:bg-sky-400/10 disabled:border-slate-700 disabled:text-slate-400"
      onClick={async () => {
        setState("saving");
        try {
          await savePaperById(openAlexId);
          setState("idle");
        } catch {
          setState("failed");
        }
      }}
    >
      {saved ? "Saved" : state === "saving" ? "Saving" : state === "failed" ? "Try again" : "Save"}
    </button>
  );
}

const components: Components = {
  h1: ({ children }) => (
    <h3 className="mb-2 mt-4 text-base font-semibold text-slate-50 first:mt-0">{children}</h3>
  ),
  h2: ({ children }) => (
    <h3 className="mb-2 mt-4 text-base font-semibold text-slate-50 first:mt-0">{children}</h3>
  ),
  h3: ({ children }) => (
    <h4 className="mb-1.5 mt-3 text-sm font-semibold text-slate-50 first:mt-0">{children}</h4>
  ),
  h4: ({ children }) => (
    <h5 className="mb-1 mt-3 text-sm font-semibold text-slate-100 first:mt-0">{children}</h5>
  ),
  p: ({ children }) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed marker:text-slate-500">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-slate-50">{children}</strong>,
  a: ({ href, children }) =>
    href?.startsWith(SAVE_LINK_PREFIX) ? (
      <SavePaperButton openAlexId={href.slice(SAVE_LINK_PREFIX.length)} />
    ) : (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sky-300 underline decoration-sky-400/40 underline-offset-2 hover:decoration-sky-300"
      >
        {children}
      </a>
    ),
  blockquote: ({ children }) => (
    <blockquote className="my-2 border-l-2 border-indigo-400/60 pl-3 text-slate-300">
      {children}
    </blockquote>
  ),
  code: ({ className, children }) =>
    className ? (
      <code className={`${className} block`}>{children}</code>
    ) : (
      <code className="rounded bg-slate-800 px-1 py-0.5 font-mono text-[0.85em] text-sky-200">
        {children}
      </code>
    ),
  pre: ({ children }) => (
    <pre className="my-2 overflow-x-auto rounded-md bg-slate-950 p-3 font-mono text-xs">
      {children}
    </pre>
  ),
  hr: () => <hr className="my-3 border-slate-700" />,
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-xs">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border border-slate-700 bg-slate-800/60 px-2 py-1 text-left font-semibold">
      {children}
    </th>
  ),
  td: ({ children }) => <td className="border border-slate-700 px-2 py-1">{children}</td>,
};

/** Renders coach replies. Raw HTML is not rendered (react-markdown default). */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="break-words text-sm">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
