import type { Project } from "@/lib/db/types";
import type { StateEdit } from "@/src/components/workspace-context";

/** The project as it will look once these edits are saved. */
export function withEdit(project: Project, edit: StateEdit | null): Project {
  if (!edit) return project;
  const { understoodConcepts, ...fields } = edit;
  const state = { ...project.state, ...fields };
  if (understoodConcepts) {
    state.keyConcepts = state.keyConcepts.map((concept) => ({
      ...concept,
      understood: understoodConcepts.includes(concept.id),
    }));
  }
  return { ...project, state };
}

/** Trying again can't help: the server read this edit and said no. */
function refused(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status ?? 0;
  return status >= 400 && status < 500 && ![401, 408, 409, 429].includes(status);
}

export type SaveQueue = {
  push: (edit: StateEdit) => void;
  /** Sends whatever a dropped connection left behind. */
  retry: () => void;
  /** Edits the server doesn't have yet. */
  unsaved: () => StateEdit | null;
};

/**
 * Sends edits one at a time, so an older one can never land last. If a save
 * fails, its edits stay here and go out with the next one.
 */
export function createSaveQueue(options: {
  send: (edit: StateEdit) => Promise<Project>;
  onStart: () => void;
  onSaved: (project: Project) => void;
  onError: (error: unknown, kept: boolean) => void;
}): SaveQueue {
  let waiting: StateEdit | null = null;
  let sending: StateEdit | null = null;

  async function run() {
    if (sending || !waiting) return;
    const batch: StateEdit = waiting;
    sending = batch;
    waiting = null;
    options.onStart();
    try {
      const project = await options.send(batch);
      sending = null;
      if (waiting) return void run();
      options.onSaved(project);
    } catch (error) {
      const kept = !refused(error);
      if (kept) waiting = { ...batch, ...(waiting as StateEdit | null) };
      sending = null;
      options.onError(error, kept);
      // A refused edit must not hold up what was typed after it.
      if (!kept) void run();
    }
  }

  return {
    push(edit) {
      waiting = { ...waiting, ...edit };
      void run();
    },
    retry: () => void run(),
    unsaved: () => (sending || waiting ? { ...sending, ...waiting } : null),
  };
}
