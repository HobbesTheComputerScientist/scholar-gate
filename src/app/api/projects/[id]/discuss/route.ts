import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { replyInDiscussion } from "@/lib/ai/discuss";
import { discussInputSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
import { advanceDiscussion, findDiscussion, saveDiscussion } from "@/lib/discussions";
import { withUnlockedPhase } from "@/lib/phases/gates";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

const MOVED_ON = "This discussion moved on in another tab. Refresh to catch up.";

/** One answer in the discussion of a question idea or a saved paper. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const input = discussInputSchema.parse(await request.json());
    const repo = await getRepo(user);
    const [project, papers] = await Promise.all([
      repo.getProject(user.id, id),
      repo.listPapers(user.id, id),
    ]);
    if (!project) return jsonError("Project not found.", 404);
    const { state } = project;
    const exists =
      input.kind === "idea"
        ? state.candidateQuestions.some((q) => q.id === input.targetId && q.text.trim())
        : state.phase === "find_question" &&
          papers.some((paper) => paper.externalId === input.targetId);
    if (!exists) return jsonError("That's no longer in your project. Refresh the page.", 404);

    const discussion = findDiscussion(state, input.kind, input.targetId);
    if (discussion.next?.question !== input.question) return jsonError(MOVED_ON, 409);

    guardAi(user.id);
    const reply = await replyInDiscussion(state, discussion, papers, input.answer);
    const turn = {
      ...discussion.next,
      answer: input.answer,
      feedback: reply.feedback,
      effort: reply.effort,
    };
    const updated = await repo.mutateProjectState(user.id, id, (current) => {
      const latest = findDiscussion(current, input.kind, input.targetId);
      if (latest.next?.question !== input.question) throw new Error(MOVED_ON);
      return withUnlockedPhase(
        saveDiscussion(current, advanceDiscussion(latest, turn, reply)),
      );
    });
    return Response.json({ project: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
