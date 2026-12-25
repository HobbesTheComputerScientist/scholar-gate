import { requireUser } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { explainPaper } from "@/lib/ai/study-aids";
import { explainPaperSchema } from "@/lib/db/schema";

export const maxDuration = 60;

/** Plain-English explanation of an abstract. Nothing is saved. */
export async function POST(request: Request) {
  try {
    guardAi((await requireUser()).id);
    const input = explainPaperSchema.parse(await request.json());
    return Response.json({ explanation: await explainPaper(input) });
  } catch (error) {
    return handleApiError(error);
  }
}
