"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type AuthMode = "signIn" | "signUp";

export type AuthModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAuthed: () => Promise<void> | void;
  defaultMode?: AuthMode;
};

export function AuthModal({
  open,
  onOpenChange,
  onAuthed,
  defaultMode = "signIn",
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);

  // Reset when the dialog opens (adjust state during render, not in an effect).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setMode(defaultMode);
      setError(null);
      setNotice(null);
    }
  }

  function resetForm() {
    setEmail("");
    setPassword("");
    setAgeConfirmed(false);
    setIsSubmitting(false);
    setError(null);
    setNotice(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetForm();
    }
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          email: email.trim(),
          password,
          ...(mode === "signUp" ? { ageConfirmed } : {}),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        needsConfirmation?: boolean;
      };
      if (!response.ok) {
        throw new Error(body.error ?? "Could not authenticate.");
      }
      if (body.needsConfirmation) {
        setPassword("");
        setIsSubmitting(false);
        setMode("signIn");
        setNotice(
          `Check ${email.trim()} for a confirmation link. After you open it you'll be signed in here.`,
        );
        return;
      }
      resetForm();
      onOpenChange(false);
      await onAuthed();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not authenticate.",
      );
      setIsSubmitting(false);
    }
  }

  const isSignIn = mode === "signIn";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isSignIn ? "Sign in" : "Create account"}</DialogTitle>
          <DialogDescription>
            {isSignIn
              ? "Welcome back! Pick up where you left off."
              : "It's free. Your projects come with you to any device."}
          </DialogDescription>
        </DialogHeader>

        <form className="grid gap-4" onSubmit={handleSubmit}>
          <div className="grid gap-2">
            <label className="text-sm font-medium leading-none" htmlFor="auth-email">
              Email
            </label>
            <Input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@school.edu"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>
          <div className="grid gap-2">
            <label
              className="text-sm font-medium leading-none"
              htmlFor="auth-password"
            >
              Password
            </label>
            <Input
              id="auth-password"
              name="password"
              type="password"
              autoComplete={isSignIn ? "current-password" : "new-password"}
              placeholder={isSignIn ? "" : "At least 6 characters"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isSubmitting}
              required
              minLength={6}
            />
          </div>

          {isSignIn ? null : (
            <div className="space-y-2 text-sm leading-relaxed">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  name="ageConfirmed"
                  className="mt-1 size-4 shrink-0 accent-sky-400"
                  checked={ageConfirmed}
                  onChange={(event) => setAgeConfirmed(event.target.checked)}
                  disabled={isSubmitting}
                  required
                />
                <span>
                  I&apos;m 13 or older. If I&apos;m under 18, my parent or guardian said I can use
                  this app.
                </span>
              </label>
              <p className="pl-7 text-slate-400">
                What you write is sent to an AI company.{" "}
                <Link
                  href="/privacy"
                  target="_blank"
                  className="underline underline-offset-4 hover:text-slate-200"
                >
                  Privacy and AI
                </Link>
              </p>
            </div>
          )}

          {error ? (
            <p className="text-sm text-red-300" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p
              className="rounded-md border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-sm text-sky-200"
              role="status"
            >
              {notice}
            </p>
          ) : null}

          <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting
                ? isSignIn
                  ? "Signing in…"
                  : "Creating account…"
                : isSignIn
                  ? "Sign in"
                  : "Create account"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              disabled={isSubmitting}
              onClick={() => {
                setMode(isSignIn ? "signUp" : "signIn");
                setError(null);
                setNotice(null);
              }}
            >
              {isSignIn
                ? "New here? Create an account"
                : "Already have an account? Sign in"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
