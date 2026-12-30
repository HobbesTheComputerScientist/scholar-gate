import type { Decision, DiscussionKind, Paper, Project } from "@/lib/db/types";
import { LENSES, SYNTHESIS_TARGET, answerFor, findDiscussion } from "@/lib/discussions";

/** One reference line, close to APA style. */
export function formatReference(paper: Paper): string {
  const authors =
    paper.authors.length === 0
      ? "Unknown author"
      : paper.authors.length > 6
        ? `${paper.authors.slice(0, 6).join(", ")}, et al.`
        : paper.authors.join(", ");
  const link = paper.doi ? `https://doi.org/${paper.doi}` : paper.url;
  return `${authors} (${paper.publicationYear ?? paper.year ?? "n.d."}). ${paper.title.replace(/\.$/, "")}.${link ? ` ${link}` : ""}`;
}

const STANCE_NOTE: Record<Paper["stance"], string> = {
  supporting: "supports my idea",
  conflicting: "disagrees or complicates it",
  foundational: "key background",
  neutral: "",
};

/** The plan is the student's document, so labels speak as them. */
const mine = (label: string) =>
  label.replace(/^Your\b/, "My").replace(/\byou'd\b/, "I'd").replace(/\bfor you$/, "for me");

/** What the student said in a discussion, one indented line per lens. */
function notes(
  project: Project,
  kind: DiscussionKind,
  targetId: string,
  indent = "",
): string {
  const discussion = findDiscussion(project.state, kind, targetId);
  return LENSES[kind]
    .flatMap((lens) => {
      const answer = answerFor(discussion, lens.id)?.replace(/\s+/g, " ").trim();
      return answer ? [`${indent}- **${mine(lens.label)}:** ${answer}`] : [];
    })
    .join("\n");
}

const MAX_CHANGES = 3;
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Where a second look changed the student's answer: their first try next to
 * their next one. A pasted-in finished answer has nothing to show here.
 */
function changes(project: Project, papers: Paper[]): string {
  const { state } = project;
  const about = (kind: DiscussionKind, id: string) =>
    kind === "synthesis"
      ? "Comparing my papers"
      : kind === "paper"
        ? papers.find((paper) => paper.externalId === id)?.title
        : state.candidateQuestions.find((idea) => idea.id === id)?.text;
  return [...(state.synthesis ? [state.synthesis] : []), ...state.discussions]
    .flatMap((discussion) => {
      const title = about(discussion.kind, discussion.targetId);
      if (!title) return [];
      return LENSES[discussion.kind].flatMap((lens) => {
        const tries = discussion.turns.filter((turn) => turn.lens === lens.id && turn.effort !== "none");
        if (tries.length < 2) return [];
        return [
          `- *${oneLine(title)}* (${mine(lens.label)})\n  - **First I wrote:** ${oneLine(tries[0].answer)}\n  - **After a question from the coach:** ${oneLine(tries.at(-1)!.answer)}`,
        ];
      });
    })
    .slice(0, MAX_CHANGES)
    .join("\n");
}

/** True for every project, whatever the student wrote. */
const AI_NOTE =
  "I used Research Coach, an AI tutor, to learn about my topic and get questions and feedback on my ideas. It is designed not to write my question, my notes, or my comparison of the papers for me. AI can make mistakes, so I should check important facts in the papers themselves.";

/**
 * The student's finished plan: what they wrote and saved, plus a short note
 * saying that AI was used, so whoever reads it knows.
 */
export function buildPlan(
  project: Project,
  papers: Paper[],
  decisions: Decision[],
): string {
  const { state } = project;
  const section = (title: string, body: string | null | undefined) =>
    body?.trim() ? [`## ${title}`, body.trim()] : [];
  const mine = state.candidateQuestions.find(
    (q) => q.text.trim() === state.chosenQuestion?.trim(),
  );
  const thinking =
    [mine, ...state.candidateQuestions]
      .filter((q) => q !== undefined)
      .map((q) => ({ q, text: notes(project, "idea", q.id) }))
      .find((row) => row.text);
  const bullets = (items: string[]) =>
    items.filter((item) => item.trim()).map((item) => `- ${item.trim()}`).join("\n");

  return [
    `# ${project.name}`,
    ...section("My research question", state.chosenQuestion),
    ...section("What's still unknown", state.noveltyClaim),
    ...section("Why I picked this question", decisions.at(-1)?.rationale),
    ...section(
      "How I thought it through",
      thinking && `*${thinking.q.text.trim()}*\n\n${thinking.text}`,
    ),
    ...section("My topic", state.interest),
    ...section("What I already know", state.background),
    ...section("My limits", bullets(state.constraints)),
    ...section(
      "Papers I'm building on",
      papers
        .map((paper) => {
          const note = STANCE_NOTE[paper.stance];
          const said = notes(project, "paper", paper.externalId, "  ");
          return `- ${formatReference(paper)}${note ? ` *(${note})*` : ""}${said ? `\n${said}` : ""}`;
        })
        .join("\n"),
    ),
    ...section("How my papers fit together", notes(project, "synthesis", SYNTHESIS_TARGET)),
    ...section("How my thinking changed", changes(project, papers)),
    ...section(
      "Other questions I considered",
      bullets(
        state.candidateQuestions
          .map((q) => q.text)
          .filter((text) => text.trim() !== state.chosenQuestion?.trim()),
      ),
    ),
    ...section("How I used AI", state.chosenQuestion ? AI_NOTE : null),
  ].join("\n\n");
}
