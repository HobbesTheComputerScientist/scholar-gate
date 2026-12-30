import type { SessionUser } from "@/lib/auth/session";
import type { DbRepo } from "@/lib/db/repo";

/**
 * Everything the app keeps about one person, in a form they can read. Quizzes
 * they have not handed in are left out, and hidden grading notes never appear.
 */
export async function exportData(repo: DbRepo, user: SessionUser) {
  const projects = await repo.listProjects(user.id);
  return {
    exportedAt: new Date().toISOString(),
    account: { email: user.email, name: user.displayName },
    projects: await Promise.all(
      projects.map(async (project) => {
        const messageCount = await repo.countMessages(user.id, project.id);
        const [papers, decisions, messages, summary, quizzes] = await Promise.all([
          repo.listPapers(user.id, project.id),
          repo.listDecisions(user.id, project.id),
          repo.listRecentMessages(user.id, project.id, Math.max(1, messageCount)),
          repo.latestSummary(user.id, project.id),
          repo.listOrientChecks(user.id, project.id),
        ]);
        return {
          name: project.name,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
          work: project.state,
          papers,
          decisions: decisions.map(({ summary, rationale, createdAt }) => ({ summary, rationale, createdAt })),
          chat: messages.map(({ role, content, createdAt }) => ({ role, content, createdAt })),
          chatRecap: summary?.content ?? null,
          quizzes: quizzes
            .filter((quiz) => quiz.studentAnswers.length > 0)
            .map((quiz) => ({
              takenAt: quiz.createdAt,
              score: quiz.score,
              passed: quiz.passed,
              answers: quiz.questions.map((question) => ({
                question: question.prompt,
                answer: quiz.studentAnswers.find((row) => row.questionId === question.id)?.answer ?? "",
              })),
            })),
        };
      }),
    ),
  };
}

/** Deletes every project a person has, with its papers, chat, and quizzes. */
export async function deleteAllProjects(repo: DbRepo, userId: string): Promise<number> {
  const projects = await repo.listProjects(userId);
  for (const project of projects) await repo.deleteProject(userId, project.id);
  return projects.length;
}
