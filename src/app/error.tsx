"use client";

import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto max-w-md space-y-5 px-4 py-24">
      <h1 className="text-2xl font-semibold tracking-tight">This page hit a problem</h1>
      <p className="leading-relaxed text-slate-300">
        Your saved work is safe. Try loading the page again.
      </p>
      <div className="flex gap-2">
        <Button onClick={() => unstable_retry()}>Try again</Button>
        <Button asChild variant="outline">
          <Link href="/">Back to your projects</Link>
        </Button>
      </div>
    </main>
  );
}
