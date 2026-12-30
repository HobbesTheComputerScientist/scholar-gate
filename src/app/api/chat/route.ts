import { randomUUID } from "crypto";

import { statedQuestion } from "@/lib/orient/stated-question";
import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { formatReadings } from "@/lib/ai/readings";
import type { PaperHit } from "@/lib/papers/openalex";
import { runCoach } from "@/lib/ai/run-coach";
import {
  chatInputSchema,
  updateProfilePayloadSchema,
  validateToolOutput,
} from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
import type { LearningLink, ProjectState } from "@/lib/db/types";
import { isInterestSpecific, withUnlockedPhase } from "@/lib/phases/gates";
import { maybeWriteRollingSummary } from "@/lib/summaries/rolling";

function changedFields(
  state: ProjectState,
  payload: Partial<ProjectState>,
): Partial<ProjectState> {
  return Object.fromEntries(
    Object.entries(payload).filter(
      ([key, value]) =>
        JSON.stringify(state[key as keyof ProjectState]) !== JSON.stringify(value),
    ),
  );
}

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    guardAi(user.id);
    const { projectId, message } = chatInputSchema.parse(await request.json());
    const repo = await getRepo(user);
    const [project, before] = await Promise.all([
      repo.getProject(user.id, projectId),
      repo.listRecentMessages(user.id, projectId, 1),
    ]);
    if (!project) {
      return jsonError("Project not found.", 404);
    }

    // "Send it again" after a failure: the first copy is already saved.
    const last = before.at(-1);
    if (last?.role !== "user" || last.content !== message) {
      await repo.insertMessage({
        userId: user.id,
        projectId,
        role: "user",
        content: message,
      });
    }

    const [papers, decisions, recent, latest] = await Promise.all([
      repo.listPapers(user.id, projectId),
      repo.listDecisions(user.id, projectId),
      repo.listRecentMessages(user.id, projectId, 12),
      repo.latestSummary(user.id, projectId),
    ]);

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        // If the student leaves mid-answer, keep going so the reply is saved.
        const send = (payload: unknown) => {
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
            );
          } catch {
            // The browser is gone.
          }
        };

        let assistant = "";
        let currentProject = project;
        const idea = statedQuestion(message);
        let offeredIdea = false;
        const readingQueries: string[] = [];
        const readingHits: PaperHit[] = [];
        const readingLinks: LearningLink[] = [];
        try {
          for await (const event of runCoach({
            projectName: project.name,
            state: project.state,
            papers,
            decisions,
            latestSummary: latest?.content ?? null,
            recentMessages: recent,
            userMessage: message,
          })) {
            if (event.type === "text") {
              assistant += event.delta;
              send({ type: "text", delta: event.delta });
            } else if (event.type === "notice") {
              send({ type: "notice", message: event.message });
            } else if (event.type === "readings") {
              readingQueries.push(...event.queries);
              if (readingLinks.length === 0) readingLinks.push(...event.links);
              for (const hit of event.hits) {
                if (!readingHits.some((row) => row.externalId === hit.externalId)) {
                  readingHits.push(hit);
                }
              }
            } else if (event.type === "profile") {
              // Profile fields are filled in directly at the student's request.
              // Models sometimes resend everything; keep only real changes.
              const profile = changedFields(
                currentProject.state,
                updateProfilePayloadSchema.parse(event.payload),
              );
              // Never replace a topic they already settled on without asking.
              if (
                profile.interest &&
                isInterestSpecific(currentProject.state.interest)
              ) {
                // A question idea often gets mistaken for a new topic.
                if (!idea) {
                  const patch = await repo.insertPatch({
                    userId: user.id,
                    projectId,
                    tool: "update_state",
                    payload: { interest: profile.interest },
                  });
                  send({ type: "patch", patch });
                }
                delete profile.interest;
              }
              if (Object.keys(profile).length === 0) continue;
              currentProject = await repo.mutateProjectState(
                user.id,
                projectId,
                (state) => withUnlockedPhase({ ...state, ...profile }),
              );
              send({ type: "profile", fields: Object.keys(profile) });
            } else {
              try {
                const validated = validateToolOutput(event.tool, event.payload);
                const patch = await repo.insertPatch({
                  userId: user.id,
                  projectId,
                  tool: validated.tool,
                  payload: validated.payload as Record<string, unknown>,
                });
                if ("candidateQuestions" in patch.payload) offeredIdea = true;
                send({ type: "patch", patch });
              } catch (error) {
                console.warn("[chat] dropped an invalid suggestion:", error);
              }
            }
          }

          if (
            idea &&
            !offeredIdea &&
            currentProject.state.phase === "orient" &&
            !currentProject.state.candidateQuestions.some((q) => q.text === idea)
          ) {
            const patch = await repo.insertPatch({
              userId: user.id,
              projectId,
              tool: "update_state",
              payload: {
                candidateQuestions: [{ id: randomUUID(), text: idea, notes: "" }],
              },
            });
            send({ type: "patch", patch });
          }

          if (readingQueries.length > 0) {
            const unique = [...new Set(readingQueries)];
            const block = formatReadings(unique, readingHits.slice(0, 8), readingLinks);
            assistant += block;
            send({ type: "text", delta: block });
          }

          if (assistant.trim()) {
            await repo.insertMessage({
              userId: user.id,
              projectId,
              role: "assistant",
              content: assistant,
            });
          }

          await maybeWriteRollingSummary(repo, user.id, currentProject);
          send({ type: "done" });
        } catch (error) {
          // Save whatever the coach managed to write so it is not lost.
          if (assistant.trim()) {
            await repo
              .insertMessage({
                userId: user.id,
                projectId,
                role: "assistant",
                content: assistant,
              })
              .catch(() => undefined);
          }
          send({
            type: "error",
            message:
              error instanceof Error ? error.message : "Coach failed.",
          });
        } finally {
          try {
            controller.close();
          } catch {
            // Already closed by the browser.
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
