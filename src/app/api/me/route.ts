import {
  clearLocalSessionCookie,
  guestsAllowed,
} from "@/lib/auth/local-session";
import { ensureProfile, getGuestUser, getSessionUser } from "@/lib/auth/session";
import { localUsers } from "@/lib/db/local-store";
import { moveLocalProjects } from "@/lib/db/move-projects";
import {
  databaseRefusedWrites,
  getPersistence,
  getRepo,
  type Persistence,
} from "@/lib/db/server";

export async function GET() {
  let persistence: Persistence = "local";
  try {
    const user = await getSessionUser();
    if (user) persistence = await getPersistence(user);

    if (user && !user.guest && persistence !== "local") {
      await ensureProfile(user);
      const repo = await getRepo(user);
      // Signed in with guest work in this browser: bring it along.
      const guest = await getGuestUser();
      if (guest) {
        await moveLocalProjects(guest.id, user.id, repo);
        localUsers.remove(guest.id);
        await clearLocalSessionCookie();
      }
      // Work kept here while the database was unavailable.
      if (!databaseRefusedWrites()) {
        await moveLocalProjects(user.id, user.id, repo);
      }
    }

    return Response.json({
      user,
      persistence:
        persistence === "documents" && databaseRefusedWrites()
          ? "local"
          : persistence,
      guestsAllowed: guestsAllowed(),
      feedbackUrl: process.env.FEEDBACK_URL?.trim() || null,
    });
  } catch (error) {
    return Response.json(
      {
        user: null,
        persistence,
        guestsAllowed: guestsAllowed(),
        error:
          error instanceof Error ? error.message : "Could not read session.",
      },
      { status: 500 },
    );
  }
}
