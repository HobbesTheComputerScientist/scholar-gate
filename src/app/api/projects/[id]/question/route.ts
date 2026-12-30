import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { lockQuestionSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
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
    const [papers, earlier] = await Promise.all([
      repo.listPapers(user.id, id),
      repo.listDecisions(user.id, id),
    ]);
    if (!canChooseQuestion(project.state, papers, earlier.length)) {
      return jsonError(
        `Save and discuss ${PAPERS_NEEDED} papers, then compare them, before you choose.`,
        400,
      );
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
