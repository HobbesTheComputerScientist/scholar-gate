import { requireUser } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api/http";
import { paperSearchInputSchema } from "@/lib/db/schema";
import { searchOpenAlex } from "@/lib/papers/openalex";

export async function GET(request: Request) {
  try {
    await requireUser();
    const url = new URL(request.url);
    const input = paperSearchInputSchema.parse({
      query: url.searchParams.get("query") ?? "",
      limit: url.searchParams.get("limit")
        ? Number(url.searchParams.get("limit"))
        : undefined,
      mode: url.searchParams.get("mode") ?? undefined,
    });
    const hits = await searchOpenAlex(input.query, {
      mode: input.mode,
      limit: input.limit ?? 8,
    });
    // A paper with a summary can be understood and discussed, so it goes first.
    const results = [...hits.filter((hit) => hit.abstract), ...hits.filter((hit) => !hit.abstract)];
    return Response.json({ results, mode: input.mode });
  } catch (error) {
    return handleApiError(error);
  }
}
