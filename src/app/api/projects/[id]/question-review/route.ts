import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { handleApiError, jsonError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { reviewQuestion } from "@/lib/ai/study-aids";
import { getRepo } from "@/lib/db/server";

type Ctx = { params: Promise<{ id: string }> };

const inputSchema = z.object({
  question: z.string().trim().min(10, "Write your question first.").max(600),
});

export const maxDuration = 60;

/** Feedback on the student's question. Nothing is saved or rewritten. */
export async function POST(request: Request, context: Ctx) {
  try {
    const user = await requireUser();
    guardAi(user.id);
    const { id } = await context.params;
    const { question } = inputSchema.parse(await request.json());
    const repo = await getRepo(user);
    const project = await repo.getProject(user.id, id);
    if (!project) return jsonError("Project not found.", 404);
    const papers = await repo.listPapers(user.id, id);
    const review = await reviewQuestion(
      question,
      project.state,
      papers.map((paper) => paper.title),
    );
    return Response.json({ review });
  } catch (error) {
    return handleApiError(error);
  }
}
