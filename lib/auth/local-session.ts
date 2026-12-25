import { createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

import { localUsers, type LocalUser } from "@/lib/db/local-store";

const COOKIE = "rc_local_session";

/** Without a configured secret, production sessions end when the server restarts. */
const globalForSecret = globalThis as typeof globalThis & {
  __researchCoachSecret?: string;
};

function secret() {
  if (process.env.LOCAL_AUTH_SECRET) return process.env.LOCAL_AUTH_SECRET;
  if (process.env.NODE_ENV !== "production") return "dev-only-not-for-production";
  return (globalForSecret.__researchCoachSecret ??= randomBytes(32).toString("hex"));
}

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 32).toString("hex");
}

export function createLocalUser(email: string, password: string): LocalUser {
  const normalized = email.trim().toLowerCase();
  if (localUsers.findByEmail(normalized)) {
    throw new Error("An account with that email already exists. Try signing in.");
  }
  const id = randomUUID();
  const passwordHash = `${id}:${hashPassword(password, id)}`;
  const user: LocalUser = {
    id,
    email: normalized,
    passwordHash,
    displayName: normalized.split("@")[0] ?? "student",
  };
  localUsers.add(user);
  return user;
}

export function verifyLocalUser(email: string, password: string): LocalUser {
  const normalized = email.trim().toLowerCase();
  const user = localUsers.findByEmail(normalized);
  if (!user) {
    throw new Error("Invalid email or password.");
  }
  const expected = hashPassword(password, user.id);
  const actual = user.passwordHash.split(":")[1] ?? "";
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(actual, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("Invalid email or password.");
  }
  return user;
}

/**
 * Guests keep their work in the server's local store, so they are only
 * offered where that store survives (not on serverless hosts).
 */
export function guestsAllowed(): boolean {
  return !process.env.VERCEL;
}

export function createGuest(): LocalUser {
  const guest: LocalUser = {
    id: randomUUID(),
    email: "",
    passwordHash: "",
    displayName: "Guest",
    guest: true,
  };
  localUsers.add(guest);
  return guest;
}

function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("hex");
}

export function serializeLocalSession(userId: string) {
  const payload = Buffer.from(JSON.stringify({ userId }), "utf8").toString(
    "base64url",
  );
  return `${payload}.${sign(payload)}`;
}

export function parseLocalSession(token: string | undefined): string | null {
  if (!token) {
    return null;
  }
  const [payload, signature] = token.split(".");
  if (!payload || !signature) {
    return null;
  }
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { userId?: string };
    return data.userId ?? null;
  } catch {
    return null;
  }
}

export async function setLocalSessionCookie(userId: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE, serializeLocalSession(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearLocalSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE);
}

export async function readLocalUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  return parseLocalSession(cookieStore.get(COOKIE)?.value);
}

export function getLocalUser(userId: string): LocalUser | null {
  return localUsers.get(userId);
}
