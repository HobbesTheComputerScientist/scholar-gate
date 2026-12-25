import { authInputSchema, signUpInputSchema } from "@/lib/db/schema";
import { handleApiError, jsonError } from "@/lib/api/http";
import { isSupabaseConfigured } from "@/lib/db/repo";
import { moveLocalProjects } from "@/lib/db/move-projects";
import { getRepo } from "@/lib/db/server";
import { getGuestUser, getSessionUser } from "@/lib/auth/session";
import { localUsers } from "@/lib/db/local-store";
import {
  clearLocalSessionCookie,
  createGuest,
  createLocalUser,
  guestsAllowed,
  setLocalSessionCookie,
  verifyLocalUser,
} from "@/lib/auth/local-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { z } from "zod";

const bodySchema = z.discriminatedUnion("mode", [
  authInputSchema.extend({ mode: z.literal("signIn") }),
  signUpInputSchema,
  z.object({ mode: z.literal("signOut") }),
  z.object({ mode: z.literal("guest") }),
]);

function sessionUser(
  user: { id: string; email?: string | null } | null,
) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email ?? null,
    displayName: user.email?.split("@")[0] ?? null,
  };
}

/** Supabase errors, in words a student can act on. */
function authMessage(error: { message: string; code?: string }): string {
  if (error.code === "email_not_confirmed") {
    return "Confirm your email first: open the link we sent you, then sign in.";
  }
  if (error.code === "invalid_credentials") {
    return "That email and password don't match. Check for typos, or create an account.";
  }
  if (error.code === "over_email_send_rate_limit") {
    return "Too many confirmation emails were sent. Wait an hour, then try again.";
  }
  if (/fetch failed|network|ENOTFOUND|timed? ?out/i.test(error.message)) {
    return "Accounts are unavailable right now. You can keep working without one and sign in later.";
  }
  return error.message;
}

export async function POST(request: Request) {
  try {
    const json = bodySchema.parse(await request.json());

    if (json.mode === "signOut") {
      if (isSupabaseConfigured()) {
        const supabase = await createSupabaseServerClient();
        await supabase?.auth.signOut();
      }
      await clearLocalSessionCookie();
      return Response.json({ ok: true });
    }

    if (json.mode === "guest") {
      const current = await getSessionUser();
      if (current) return Response.json({ user: current });
      if (!guestsAllowed()) {
        return jsonError("Create a free account to start a project.", 400);
      }
      const guest = createGuest();
      await setLocalSessionCookie(guest.id);
      return Response.json({
        user: { id: guest.id, email: null, displayName: "Guest", guest: true },
      });
    }

    if (isSupabaseConfigured()) {
      const supabase = await createSupabaseServerClient();
      if (!supabase) {
        return jsonError("Supabase is not configured.", 500);
      }
      if (json.mode === "signUp") {
        const { data, error } = await supabase.auth.signUp({
          email: json.email,
          password: json.password,
          options: {
            emailRedirectTo: new URL("/", request.url).toString(),
            // A record of when they confirmed their age and permission.
            data: { ageConfirmedAt: new Date().toISOString() },
          },
        });
        if (error) {
          return jsonError(authMessage(error), 400);
        }
        if (!data.session) {
          // Email confirmation is on: no session until the link is clicked.
          return Response.json({ ok: true, needsConfirmation: true });
        }
        return Response.json({ ok: true, user: sessionUser(data.user) });
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: json.email,
        password: json.password,
      });
      if (error) {
        return jsonError(
          authMessage(error),
          400,
        );
      }
      return Response.json({ ok: true, user: sessionUser(data.user) });
    }

    const user =
      json.mode === "signUp"
        ? createLocalUser(json.email, json.password)
        : verifyLocalUser(json.email, json.password);
    const guest = await getGuestUser();
    await setLocalSessionCookie(user.id);
    const repo = await getRepo();
    if (guest) {
      await moveLocalProjects(guest.id, user.id, repo);
      localUsers.remove(guest.id);
    }
    await repo.upsertProfile({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
    });
    return Response.json({
      user: { id: user.id, email: user.email, displayName: user.displayName },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
