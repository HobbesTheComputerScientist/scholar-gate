"use client";

import { createContext, useContext } from "react";

import type {
  Decision,
  Paper,
  Project,
  ProjectState,
} from "@/lib/db/types";
import type { Step, StepId } from "@/lib/phases/steps";

export type StateEdit = Partial<Omit<ProjectState, "phase" | "milestones" | "keyConcepts" | "discussions">> & {
  understoodConcepts?: string[];
};

export type Workspace = {
  project: Project;
  papers: Paper[];
  decisions: Decision[];
  steps: Step[];
  /** Saves right away and updates the page; failures show at the top. */
  save: (edit: StateEdit) => Promise<void>;
  reload: () => Promise<void>;
  /** Shows a project the server just returned, without another request. */
  setProject: (project: Project) => void;
  goTo: (step: StepId) => void;
  /** Sends a message to the coach and brings the chat into view. */
  ask: (message: string) => void;
  coachBusy: boolean;
  savePaperById: (openAlexId: string) => Promise<void>;
};

const WorkspaceContext = createContext<Workspace | null>(null);
export const WorkspaceProvider = WorkspaceContext.Provider;

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("useWorkspace needs a WorkspaceProvider.");
  return workspace;
}
