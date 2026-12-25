import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { writeLesson } from "@/lib/ai/study-aids";
import { getRepo } from "@/lib/db/server";
import { isInterestSpecific } from "@/lib/phases/gates";

type Ctx = { params: Promise<{ id: string }> };

/** Writes (or rewrites) the key ideas for the student's topic. */
export async function POST(_request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) return jsonError("Project not found.", 404);
    if (!isInterestSpecific(project.state.interest)) {
      return jsonError("Make your topic a bit more specific first.", 400);
    }
    const keyConcepts = await writeLesson(project.state);
    const updated = await repo.mutateProjectState(user.id, id, (state) => ({
      ...state,
      keyConcepts,
    }));
    return Response.json({ project: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
