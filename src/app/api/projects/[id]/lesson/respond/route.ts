import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { respondToTask } from "@/lib/ai/study-aids";
import { lessonResponseSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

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
