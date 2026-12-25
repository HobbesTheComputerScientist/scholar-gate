import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { getRepo } from "@/lib/db/server";
import { applyStudentEdit } from "@/lib/patches/apply";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) {
      return jsonError("Project not found.", 404);
    }
    const [papers, decisions, messages, patches, summary] = await Promise.all([
      repo.listPapers(user.id, id),
      repo.listDecisions(user.id, id),
      repo.listRecentMessages(user.id, id, 100),
      repo.listPendingPatches(user.id, id),
      repo.latestSummary(user.id, id),
    ]);
    return Response.json({
      project,
      papers,
      decisions,
      messages,
      patches,
      latestSummary: summary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) {
      return jsonError("Project not found.", 404);
    }
    const edit: unknown = await request.json();
    const updated = await repo.mutateProjectState(user.id, id, (state) =>
      applyStudentEdit(state, edit),
    );
    return Response.json({ project: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const repo = await getRepo(user);
    await repo.deleteProject(user.id, id);
    return Response.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
