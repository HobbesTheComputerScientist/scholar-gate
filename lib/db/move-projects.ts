import { localBackend, takeLocalProjects } from "@/lib/db/local-store";
import type { DbRepo } from "@/lib/db/repo";

/**
 * Moves projects kept on this server (guest work, or work saved while the
 * database was unavailable) into a user's account. Anything that fails to
 * copy is put back, so no work is lost.
 */
export async function moveLocalProjects(
  fromUserId: string,
  toUserId: string,
  repo: DbRepo,
): Promise<number> {
  let moved = 0;
  for (const doc of takeLocalProjects(fromUserId)) {
    let createdId: string | null = null;
    try {
      const project = await repo.createProject({
        userId: toUserId,
        name: doc.project.name,
        state: doc.project.state,
      });
      createdId = project.id;
      const owner = { userId: toUserId, projectId: project.id };
      // One at a time: rows are ordered by when they were created.
      for (const row of doc.papers) await repo.insertPaper({ ...row, ...owner });
      for (const row of doc.decisions) await repo.insertDecision({ ...row, ...owner });
      for (const row of doc.messages) await repo.insertMessage({ ...row, ...owner });
      for (const row of doc.summaries) await repo.insertSummary({ ...row, ...owner });
      for (const row of doc.orientChecks) await repo.insertOrientCheck({ ...row, ...owner });
      for (const row of doc.patches) {
        if (row.status === "pending") await repo.insertPatch({ ...row, ...owner });
      }
      moved += 1;
    } catch (error) {
      console.error("[db] could not move a local project:", error);
      if (createdId) {
        await repo.deleteProject(toUserId, createdId).catch(() => undefined);
      }
      await localBackend.insert(doc);
    }
  }
  return moved;
}
