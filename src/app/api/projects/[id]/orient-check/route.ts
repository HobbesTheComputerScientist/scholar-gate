import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { once } from "@/lib/api/once";
import { orientCheckSubmitSchema } from "@/lib/db/schema";
import { getRepo } from "@/lib/db/server";
import { generateQuiz, gradeQuiz } from "@/lib/orient/ai-check";
import type { OrientCheck } from "@/lib/db/types";
import { isInterestSpecific, withUnlockedPhase } from "@/lib/phases/gates";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

/** Answers and rubrics never go to the browser before grading. */
function forClient(check: OrientCheck) {
  return {
    ...check,
    questions: check.questions.map((question) => ({
      id: question.id,
      prompt: question.prompt,
      kind: question.kind,
      type: question.type ?? "short",
      options: question.options,
      concept: question.concept,
    })),
  };
}

const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  orientCheckSubmitSchema.extend({ action: z.literal("submit") }),
]);

export async function GET(_request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) {
      return jsonError("Project not found.", 404);
    }
    const checks = await repo.listOrientChecks(user.id, id);
    return Response.json({ checks: checks.map(forClient) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) {
      return jsonError("Project not found.", 404);
    }
    const input = postSchema.parse(await request.json());

    if (input.action === "start") {
      if (!isInterestSpecific(project.state.interest)) {
        return jsonError(
          "Make your topic a bit more specific first.",
          400,
        );
      }
      const check = await once(`quiz:${user.id}:${id}`, async () => {
        guardAi(user.id);
        const previous = await repo.listOrientChecks(user.id, id);
        const questions = await generateQuiz(project.state, previous);
        return repo.insertOrientCheck({
          userId: user.id,
          projectId: id,
          topic: project.state.interest.trim(),
          questions,
          studentAnswers: [],
          score: 0,
          passed: false,
        });
      });
      return Response.json(
        { check: forClient(check) },
        { status: 201 },
      );
    }

    const existing = await repo.getOrientCheck(user.id, input.checkId);
    if (!existing || existing.projectId !== id) {
      return jsonError("Quiz not found.", 404);
    }
    // Results show the right answers, so every quiz counts once.
    if (existing.studentAnswers.length > 0) {
      return jsonError("This quiz was already graded. Start a new one.", 409);
    }

    guardAi(user.id);
    const grade = await gradeQuiz(
      existing.questions,
      input.answers,
      project.state,
    );
    const check = await repo.gradeOrientCheck(user.id, existing.id, {
      studentAnswers: input.answers,
      score: grade.score,
      passed: grade.passed,
    });

    const updatedProject = grade.passed
      ? await repo.mutateProjectState(user.id, id, (state) =>
          withUnlockedPhase({
            ...state,
            milestones: { ...state.milestones, orient_check: "complete" },
          }),
        )
      : project;

    return Response.json({
      check: forClient(check),
      perQuestion: grade.perQuestion,
      project: updatedProject,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
