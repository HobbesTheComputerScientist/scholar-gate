import { createHash } from "node:crypto";

import { requireUser } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api/http";
import { guardAi } from "@/lib/api/limit";
import { explainPaper } from "@/lib/ai/study-aids";
import { explainPaperSchema } from "@/lib/db/schema";
import { remember } from "@/lib/papers/cache";

export const maxDuration = 60;

/** Plain-English explanation of an abstract. Nothing is saved. */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const { title, abstract } = explainPaperSchema.parse(await request.json());
    // The same paper reads the same for everyone, so a class shares one answer.
    const paper = createHash("sha256").update(`${title}\n${abstract}`).digest("hex");
    const explanation = await remember(`explain:${paper}`, () => {
      guardAi(user.id);
      return explainPaper({ title, abstract });
    });
    return Response.json({ explanation });
  } catch (error) {
    return handleApiError(error);
  }
}
