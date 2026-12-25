import { runRollingSummary } from "@/lib/ai/run-coach";
import type { DbRepo } from "@/lib/db/repo";
import type { Project } from "@/lib/db/types";

export const SUMMARY_EVERY = 20;

export function shouldWriteSummary(messageCount: number) {
  return messageCount > 0 && messageCount % SUMMARY_EVERY === 0;
}

export async function maybeWriteRollingSummary(
  repo: DbRepo,
  userId: string,
  project: Project,
): Promise<void> {
  const messageCount = await repo.countMessages(userId, project.id);
  if (!shouldWriteSummary(messageCount)) {
    return;
  }

  const [papers, decisions, recent, latest] = await Promise.all([
    repo.listPapers(userId, project.id),
    repo.listDecisions(userId, project.id),
    repo.listRecentMessages(userId, project.id, SUMMARY_EVERY),
    repo.latestSummary(userId, project.id),
  ]);

  const assembledInput = {
    projectName: project.name,
    state: project.state,
    papers,
    decisions,
    latestSummary: latest?.content ?? null,
    recentMessages: recent,
    userMessage:
      "Summarize my progress so far.",
  };

  // A busy model must not break the chat turn; fall back to the plain recap.
  const modelSummary = await runRollingSummary(assembledInput).catch(
    () => null,
  );

  const fallback = [
    `Summary at ${messageCount} messages.`,
    `Phase: ${project.state.phase}.`,
    `Interest: ${project.state.interest || "(none)"}.`,
    `Chosen question: ${project.state.chosenQuestion || "(none)"}.`,
    `Papers saved: ${papers.length}. Decisions: ${decisions.length}.`,
    latest ? `Previous summary: ${latest.content}` : "",
    "Recent thread:",
    recent.map((m) => `${m.role}: ${m.content.slice(0, 280)}`).join("\n"),
  ]
    .filter(Boolean)
    .join("\n");

  await repo.insertSummary({
    userId,
    projectId: project.id,
    content: modelSummary ?? fallback,
    messageCountAt: messageCount,
  });
}
