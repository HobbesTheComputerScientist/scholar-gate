import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { once } from "@/lib/api/once";
import { writeIdea } from "@/lib/ai/study-aids";
import { getRepo } from "@/lib/db/server";
import { MAX_IDEAS, MIN_IDEAS } from "@/lib/lesson";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

const FULL = `A lesson can have up to ${MAX_IDEAS} ideas. Remove one to make room.`;
const addSchema = z.object({ wants: z.string().trim().max(200).default("") });
const removeSchema = z.object({ conceptId: z.string().min(1) });

/** Adds one idea to the lesson. Everything already answered stays. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const { wants } = addSchema.parse(await request.json().catch(() => ({})));
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) return jsonError("Project not found.", 404);
    const { keyConcepts } = project.state;
    if (keyConcepts.length === 0) return jsonError("Start your lesson first.", 400);
    if (keyConcepts.length >= MAX_IDEAS) return jsonError(FULL, 400);
    const updated = await once(`idea:${user.id}:${id}`, async () => {
      guardAi(user.id);
      const idea = await writeIdea(project.state, wants);
      return repo.mutateProjectState(user.id, id, (state) => {
        if (state.keyConcepts.length >= MAX_IDEAS) throw new Error(FULL);
        return { ...state, keyConcepts: [...state.keyConcepts, idea] };
      });
    });
    return Response.json({ project: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Takes one idea out, with the student's answer to it. */
export async function DELETE(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const { conceptId } = removeSchema.parse(await request.json());
    const repo = await getRepo(user);
    const updated = await repo.mutateProjectState(user.id, id, (state) => {
      const keyConcepts = state.keyConcepts.filter((row) => row.id !== conceptId);
      if (keyConcepts.length === state.keyConcepts.length) return state;
      if (keyConcepts.length < MIN_IDEAS) {
        throw new Error(`Keep at least ${MIN_IDEAS} ideas, so your quiz has something to ask about.`);
      }
      return { ...state, keyConcepts };
    });
    return Response.json({ project: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
