import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { respondToTask } from "@/lib/ai/study-aids";
import { lessonResponseSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
import { isCopied } from "@/lib/own-words";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

const PASTED =
  "This is mostly word for word from the lesson or your coach. Look away from it and explain it like you're telling a friend. Rough is fine.";

/** The student's written work on one lesson idea, with the coach's reply. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const { conceptId, guess, answer } = lessonResponseSchema.parse(await request.json());
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) return jsonError("Project not found.", 404);
    const concept = project.state.keyConcepts.find((row) => row.id === conceptId);
    if (!concept) return jsonError("That lesson was replaced. Refresh to see the new one.", 409);

    // Checked before the AI, so a pasted answer never uses up a request.
    const chat = await repo.listRecentMessages(user.id, id, 20);
    const said = (role: "user" | "assistant") =>
      chat.filter((row) => row.role === role).map((row) => row.content);
    const lesson = [concept.summary, concept.example, concept.misconception, concept.check?.why ?? ""];
    if (isCopied(answer, [...lesson, concept.feedback, ...said("assistant")], [concept.response, ...said("user")])) {
      return jsonError(PASTED, 400);
    }

    guardAi(user.id);
    const { effort, feedback } = await respondToTask(project.state, concept, guess, answer);
    const updated = await repo.mutateProjectState(user.id, id, (state) => ({
      ...state,
      keyConcepts: state.keyConcepts.map((row) =>
        row.id === conceptId
          ? {
              ...row,
              guess,
              response: answer,
              feedback,
              understood: row.understood || effort !== "none",
            }
          : row,
      ),
    }));
    return Response.json({ project: updated, effort });
  } catch (error) {
    return handleApiError(error);
  }
}
