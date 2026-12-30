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

/** The student's finished plan, built only from what they wrote and saved. */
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
    ...section(
      "Other questions I considered",
      bullets(
        state.candidateQuestions
          .map((q) => q.text)
          .filter((text) => text.trim() !== state.chosenQuestion?.trim()),
      ),
    ),
  ].join("\n\n");
}
