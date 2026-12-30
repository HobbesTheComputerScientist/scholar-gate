import { z } from "zod";

import { deleteAllProjects, exportData } from "@/lib/account";
import { handleApiError } from "@/lib/api/http";
import { clearLocalSessionCookie } from "@/lib/auth/local-session";
import { requireUser } from "@/lib/auth/session";
import { localUsers } from "@/lib/db/local-store";
import { getPersistence, getRepo } from "@/lib/db/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Downloads everything the app keeps about the signed-in person. */
export async function GET() {
  try {
    const user = await requireUser();
    const data = await exportData(await getRepo(user), user);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="research-coach-data.json"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const deleteSchema = z.object({
  confirm: z.literal("delete", { error: "Type delete to confirm." }),
});

/** Deletes all their projects, then their account where the database allows it. */
export async function DELETE(request: Request) {
  try {
    const user = await requireUser();
    deleteSchema.parse(await request.json().catch(() => ({})));
    const projects = await deleteAllProjects(await getRepo(user), user.id);

    let account = false;
    const supabase =
      (await getPersistence(user)) === "local" ? null : await createSupabaseServerClient();
    if (supabase) {
      // Added by migration 0004; without it the sign-in itself stays.
      const { error } = await supabase.rpc("delete_own_account");
      account = !error;
      if (error) console.warn("[account] sign-in not deleted:", error.message);
      await supabase.auth.signOut();
    } else {
      localUsers.remove(user.id);
      account = true;
    }
    await clearLocalSessionCookie();
    return Response.json({ projects, account });
  } catch (error) {
    return handleApiError(error);
  }
}
