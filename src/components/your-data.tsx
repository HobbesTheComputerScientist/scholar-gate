"use client";

import { Download, Trash2 } from "lucide-react";
import { useState } from "react";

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
import { api, messageOf } from "@/lib/client/api";
import { clearDrafts } from "@/lib/client/use-draft";
import { ErrorNote, Working } from "@/src/components/ui-bits";

/** Download or delete everything, on the privacy page. */
export function YourData() {
  const [busy, setBusy] = useState<"download" | "delete" | null>(null);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function download() {
    setBusy("download");
    setError(null);
    try {
      const data = await api<unknown>("/api/me/data");
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "research-coach-data.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(messageOf(downloadError));
    } finally {
      setBusy(null);
    }
  }

  async function erase() {
    setBusy("delete");
    setError(null);
    try {
      const result = await api<{ account: boolean }>("/api/me/data", {
        method: "DELETE",
        body: { confirm: "delete" },
      });
      clearDrafts();
      setAsking(false);
      setDone(
        result.account
          ? "Your projects and your account are deleted."
          : "Your projects are deleted and you're signed out. Your email and sign-in are still on file: ask the person who runs this site to remove them.",
      );
    } catch (eraseError) {
      setError(messageOf(eraseError));
    } finally {
      setBusy(null);
    }
  }

  if (done) {
    return (
      <p role="status" className="leading-relaxed text-emerald-200">
        {done}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy !== null} onClick={() => void download()}>
          {busy === "download" ? <Working>Getting your data</Working> : <><Download aria-hidden /> Download my data</>}
        </Button>
        <Button
          variant="outline"
          disabled={busy !== null}
          onClick={() => {
            setTyped("");
            setError(null);
            setAsking(true);
          }}
        >
          <Trash2 aria-hidden /> Delete everything
        </Button>
      </div>
      {error && !asking ? <ErrorNote>{error}</ErrorNote> : null}
      <Dialog open={asking} onOpenChange={(open) => busy === null && setAsking(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete everything?</DialogTitle>
            <DialogDescription>
              This deletes all your projects, chats, papers, and quizzes, then signs you out. You
              can&apos;t undo it. Download your data first if you want a copy.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="confirm-delete" className="text-sm">
              Type <strong>delete</strong> to confirm
            </label>
            <Input
              id="confirm-delete"
              autoComplete="off"
              autoCapitalize="none"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          {error ? <ErrorNote>{error}</ErrorNote> : null}
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="outline" disabled={busy !== null} onClick={() => setAsking(false)}>
              Keep my work
            </Button>
            <Button
              variant="destructive"
              disabled={busy !== null || typed.trim().toLowerCase() !== "delete"}
              onClick={() => void erase()}
            >
              {busy === "delete" ? <Working>Deleting</Working> : "Delete everything"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
