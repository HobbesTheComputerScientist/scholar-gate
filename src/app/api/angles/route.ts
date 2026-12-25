import { z } from "zod";

import { requireUser } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api/http";
import { suggestAngles } from "@/lib/ai/study-aids";

const inputSchema = z.object({ interest: z.string().trim().min(2).max(500) });

/** Narrower topics for a broad interest. Nothing is saved. */
export async function POST(request: Request) {
  try {
    await requireUser();
    const { interest } = inputSchema.parse(await request.json());
    return Response.json({ angles: await suggestAngles(interest) });
  } catch (error) {
    return handleApiError(error);
  }
}
