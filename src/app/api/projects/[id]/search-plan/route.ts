import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { planSearch } from "@/lib/ai/study-aids";
import { searchPlanSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

/** Feedback on the student's search words, and three searches. Not saved. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const input = searchPlanSchema.parse(await request.json());
    const repo = await getRepo(user);
    const [project, papers] = await Promise.all([
      repo.getProject(user.id, id),
      repo.listPapers(user.id, id),
    ]);
    if (!project) return jsonError("Project not found.", 404);
    guardAi(user.id);
    const plan = await planSearch(
      project.state,
      input,
      papers.slice(-8).map((paper) => paper.title),
    );
    return Response.json({ plan });
  } catch (error) {
    return handleApiError(error);
  }
}
