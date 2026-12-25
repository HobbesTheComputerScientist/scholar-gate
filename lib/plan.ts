import type { Decision, Paper, Project } from "@/lib/db/types";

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

/** The student's finished plan, built only from what they wrote and saved. */
export function buildPlan(
  project: Project,
  papers: Paper[],
  decisions: Decision[],
): string {
  const { state } = project;
  const section = (title: string, body: string | null | undefined) =>
    body?.trim() ? [`## ${title}`, body.trim()] : [];
  const bullets = (items: string[]) =>
    items.filter((item) => item.trim()).map((item) => `- ${item.trim()}`).join("\n");

  return [
    `# ${project.name}`,
    ...section("My research question", state.chosenQuestion),
    ...section("What's still unknown", state.noveltyClaim),
    ...section("Why I picked this question", decisions.at(-1)?.rationale),
    ...section("My topic", state.interest),
    ...section("What I already know", state.background),
    ...section("My limits", bullets(state.constraints)),
    ...section(
      "Papers I'm building on",
      papers
        .map((paper) => {
          const note = STANCE_NOTE[paper.stance];
          return `- ${formatReference(paper)}${note ? ` *(${note})*` : ""}`;
        })
        .join("\n"),
    ),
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
