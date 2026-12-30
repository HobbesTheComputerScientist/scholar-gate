import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { lockQuestionSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
import { isCopied } from "@/lib/own-words";
import { PAPERS_NEEDED, canChooseQuestion } from "@/lib/phases/gates";

type Ctx = { params: Promise<{ id: string }> };

/** The student commits to a question, its gap, and their reason. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const input = lockQuestionSchema.parse(await request.json());
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) return jsonError("Project not found.", 404);
    if (project.state.phase !== "find_question") {
      return jsonError("Finish Part 1 first.", 400);
    }
    const [papers, earlier, chat] = await Promise.all([
      repo.listPapers(user.id, id),
      repo.listDecisions(user.id, id),
      repo.listRecentMessages(user.id, id, 40),
    ]);
    if (!canChooseQuestion(project.state, papers, earlier.length)) {
      return jsonError(
        `Save and discuss ${PAPERS_NEEDED} papers, then compare them, before you choose.`,
        400,
      );
    }
    const said = (role: "user" | "assistant") =>
      chat.filter((row) => row.role === role).map((row) => row.content);
    const theirs = [...papers.flatMap((paper) => paper.abstract ?? []), ...said("assistant")];
    const { state } = project;
    const mine = [
      ...said("user"),
      ...state.candidateQuestions.map((idea) => idea.text),
      ...[...state.discussions, ...(state.synthesis ? [state.synthesis] : [])].flatMap((row) =>
        row.turns.map((turn) => turn.answer),
      ),
    ];
    for (const [text, name] of [
      [input.question, "question"],
      [input.gap, "answer about what's still unknown"],
      [input.why, "reason"],
    ]) {
      if (isCopied(text, theirs, mine)) {
        return jsonError(
          `Your ${name} is mostly word for word from a paper or your coach. This is your plan, so put it in your own words.`,
          400,
        );
      }
    }
    const updated = await repo.mutateProjectState(user.id, id, (state) => ({
      ...state,
      chosenQuestion: input.question,
      noveltyClaim: input.gap,
    }));
    const last = earlier.at(-1);
    const summary = `Chose the question: ${input.question}`;
    if (last?.summary !== summary || last.rationale !== input.why) {
      await repo.insertDecision({
        userId: user.id,
        projectId: id,
        summary,
        rationale: input.why,
      });
    }
    return Response.json({ project: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
