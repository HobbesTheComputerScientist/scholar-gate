import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { replyInDiscussion } from "@/lib/ai/discuss";
import { discussInputSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
import {
  SYNTHESIS_TARGET,
  advanceDiscussion,
  findDiscussion,
  saidElsewhere,
  saveDiscussion,
} from "@/lib/discussions";
import { isCopied, isRepeat } from "@/lib/own-words";
import { PAPERS_NEEDED, canSynthesize, withUnlockedPhase } from "@/lib/phases/gates";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

const MOVED_ON = "This discussion moved on in another tab. Refresh to catch up.";

const FROM_PAPER =
  "Most of this is word for word from a paper's summary. Close the summary and say it the way you'd tell a friend. Rough is fine.";
const FROM_COACH =
  "This is mostly your coach's words. What do you think? Say it your own way, even if you're not sure.";

const SAID_BEFORE =
  "You said the same thing about another paper. What is true of this one in particular? Look for a detail in its summary.";

/** One answer in the discussion of an idea, a paper, or all the papers together. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const input = discussInputSchema.parse(await request.json());
    const repo = await getRepo(user);
    const [project, papers, chat] = await Promise.all([
      repo.getProject(user.id, id),
      repo.listPapers(user.id, id),
      repo.listRecentMessages(user.id, id, 20),
    ]);
    if (!project) return jsonError("Project not found.", 404);
    const { state } = project;
    if (input.kind === "synthesis" && !canSynthesize(state, papers)) {
      return jsonError(`Discuss ${PAPERS_NEEDED} papers first, then compare them.`, 400);
    }
    const exists = {
      idea: () => state.candidateQuestions.some((q) => q.id === input.targetId && q.text.trim()),
      paper: () =>
        state.phase === "find_question" &&
        papers.some((paper) => paper.externalId === input.targetId),
      synthesis: () => state.phase === "find_question" && input.targetId === SYNTHESIS_TARGET,
    }[input.kind]();
    if (!exists) return jsonError("That's no longer in your project. Refresh the page.", 404);

    const discussion = findDiscussion(state, input.kind, input.targetId);
    if (discussion.next?.question !== input.question) return jsonError(MOVED_ON, 409);

    // Checked before the AI, so a pasted answer never uses up a request.
    const said = (role: "user" | "assistant") =>
      chat.filter((row) => row.role === role).map((row) => row.content);
    const abstracts = papers.flatMap((paper) => paper.abstract ?? []);
    if (input.kind !== "idea" && isCopied(input.answer, abstracts)) {
      return jsonError(FROM_PAPER, 400);
    }
    const coach = [...said("assistant"), ...discussion.turns.map((turn) => turn.feedback)];
    const mine = [...said("user"), ...discussion.turns.map((turn) => turn.answer)];
    if (isCopied(input.answer, coach, mine)) return jsonError(FROM_COACH, 400);

    if (
      input.kind === "paper" &&
      isRepeat(input.answer, saidElsewhere(state, input.targetId, discussion.next.lens))
    ) {
      return jsonError(SAID_BEFORE, 400);
    }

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
