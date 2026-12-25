import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md space-y-5 px-4 py-24">
      <h1 className="text-2xl font-semibold tracking-tight">We can&apos;t find that page</h1>
      <p className="leading-relaxed text-slate-300">
        The link may be old, or the project was deleted.
      </p>
      <Button asChild>
        <Link href="/">Back to your projects</Link>
      </Button>
    </main>
  );
}
