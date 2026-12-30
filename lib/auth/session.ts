import { isAuthRetryableFetchError } from "@supabase/supabase-js";

import { DatabaseUnavailableError, isSupabaseConfigured } from "@/lib/db/repo";
import { getRepo } from "@/lib/db/server";
import {
  getLocalUser,
  readLocalUserId,
} from "@/lib/auth/local-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SessionUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  /** Using the app without an account. */
  guest?: boolean;
};

/** A guest cookie, if this browser has one. */
export async function getGuestUser(): Promise<SessionUser | null> {
  const userId = await readLocalUserId();
  const local = userId ? getLocalUser(userId) : null;
  return local?.guest
    ? { id: local.id, email: null, displayName: "Guest", guest: true }
    : null;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return getGuestUser();
    }
    const { data, error } = await supabase.auth.getUser();
    // Unreachable is not signed out: don't tell someone their session ended.
    const unreachable = isAuthRetryableFetchError(error) || (error?.status ?? 0) >= 500;
    if (unreachable && process.env.VERCEL) {
      throw new DatabaseUnavailableError();
    }
    if (error || !data.user) {
      return getGuestUser();
    }
    return {
      id: data.user.id,
      email: data.user.email ?? null,
      displayName:
        (data.user.user_metadata?.display_name as string | undefined) ??
        data.user.email?.split("@")[0] ??
        null,
    };
  }

  const userId = await readLocalUserId();
  if (!userId) {
    return null;
  }
  const local = getLocalUser(userId);
  if (!local) {
    return null;
  }
  if (local.guest) {
    return getGuestUser();
  }
  return {
    id: local.id,
    email: local.email,
    displayName: local.displayName,
  };
}

/**
 * Makes sure an account has its profiles row. Called when a session loads,
 * not on every request. Failing is fine: the auth session decides who is
 * signed in.
 */
export async function ensureProfile(user: SessionUser): Promise<void> {
  if (user.guest) return;
  try {
    const repo = await getRepo(user);
    if (!(await repo.getProfile(user.id))) await repo.upsertProfile(user);
  } catch (error) {
    console.error(
      "[auth] could not read or write the profile:",
      error instanceof Error ? error.message : error,
    );
  }
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new AuthRequiredError();
  }
  return user;
}

export class AuthRequiredError extends Error {
  constructor() {
    super("Authentication required.");
    this.name = "AuthRequiredError";
  }
}
