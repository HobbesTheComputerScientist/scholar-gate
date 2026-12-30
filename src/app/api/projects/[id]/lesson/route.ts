import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { once } from "@/lib/api/once";
import { writeLesson } from "@/lib/ai/study-aids";
import { experienceLevelSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
import { isInterestSpecific } from "@/lib/phases/gates";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

const bodySchema = z.object({ level: experienceLevelSchema.optional() });

/** Writes (or rewrites) the lesson, optionally at a new difficulty. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const { level } = bodySchema.parse(await request.json().catch(() => ({})));
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) return jsonError("Project not found.", 404);
    if (!isInterestSpecific(project.state.interest)) {
      return jsonError("Make your topic a bit more specific first.", 400);
    }
    const experienceLevel = level ?? project.state.experienceLevel;
    const updated = await once(`lesson:${user.id}:${id}:${experienceLevel}`, async () => {
      guardAi(user.id);
      const keyConcepts = await writeLesson({ ...project.state, experienceLevel });
      return repo.mutateProjectState(user.id, id, (state) => ({
        ...state,
        experienceLevel,
        keyConcepts,
      }));
    });
    return Response.json({ project: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
