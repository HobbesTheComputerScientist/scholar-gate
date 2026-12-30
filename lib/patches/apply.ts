import { randomUUID } from "crypto";

import {
  addPaperPayloadSchema,
  logDecisionPayloadSchema,
  projectStatePatchSchema,
  updateStatePayloadSchema,
} from "@/lib/db/schema";
import { asIdeas } from "@/lib/patches/as-ideas";
import { withUnlockedPhase } from "@/lib/phases/gates";
import type { DbRepo } from "@/lib/db/repo";
import type { Project, ProjectState, ProposedPatch } from "@/lib/db/types";

export function applyStatePatch(
  current: ProjectState,
  payload: unknown,
): ProjectState {
  const { milestones, ...patch } = updateStatePayloadSchema.parse(payload);
  return withUnlockedPhase({
    ...current,
    ...patch,
    // Partial merge; server-owned milestones are rejected by the schema.
    milestones: { ...current.milestones, ...milestones },
    phase: current.phase,
  });
}

/** A student's own edit: like a patch, plus lesson progress. */
export function applyStudentEdit(
  current: ProjectState,
  payload: unknown,
): ProjectState {
  const { understoodConcepts, ...patch } = projectStatePatchSchema.parse(payload);
  const next = applyStatePatch(current, patch);
  if (!understoodConcepts) return next;
  return {
    ...next,
    keyConcepts: next.keyConcepts.map((concept) => ({
      ...concept,
      understood: understoodConcepts.includes(concept.id),
    })),
  };
}

const LIST_FIELDS = [
  "openQuestions",
  "studentTakeaways",
  "identifiedGaps",
  "conflictingEvidenceNotes",
] as const;

const sameText = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Accepting a coach suggestion only ever adds to lists. The suggestion may be
 * old, so replacing a list would drop what the student added since.
 */
export function applySuggestion(
  current: ProjectState,
  payload: unknown,
): ProjectState {
  const patch = updateStatePayloadSchema.parse(asIdeas(updateStatePayloadSchema.parse(payload)));
  const merged = { ...patch };
  for (const field of LIST_FIELDS) {
    const added = patch[field];
    if (!added) continue;
    merged[field] = [
      ...current[field],
      ...added.filter((text) => !current[field].some((row) => sameText(row, text))),
    ];
  }
  if (patch.candidateQuestions) {
    merged.candidateQuestions = [
      ...current.candidateQuestions,
      ...patch.candidateQuestions
        .filter(
          (idea) =>
            !current.candidateQuestions.some((row) => sameText(row.text, idea.text)),
        )
        .map((idea) => ({ ...idea, id: randomUUID() })),
    ];
  }
  return applyStatePatch(current, merged);
}

export async function applyAcceptedPatch(
  repo: DbRepo,
  userId: string,
  project: Project,
  patch: ProposedPatch,
): Promise<Project> {
  if (patch.tool === "update_state") {
    return repo.mutateProjectState(userId, project.id, (state) =>
      applySuggestion(state, patch.payload),
    );
  }

  if (patch.tool === "add_paper") {
    const paper = addPaperPayloadSchema.parse(patch.payload);
    const existing = await repo.listPapers(userId, project.id);
    const duplicate = existing.find(
      (row) =>
        row.source === paper.source && row.externalId === paper.externalId,
    );
    if (!duplicate) {
      await repo.insertPaper({
        userId,
        projectId: project.id,
        source: paper.source,
        externalId: paper.externalId,
        title: paper.title,
        authors: paper.authors,
        year: paper.year ?? null,
        abstract: paper.abstract ?? null,
        url: paper.url ?? null,
        citationCount: paper.citationCount ?? null,
        stance: paper.stance,
        doi: paper.doi ?? null,
        publicationYear: paper.publicationYear ?? paper.year ?? null,
        openAccessUrl: paper.openAccessUrl ?? null,
      });
    }
    return project;
  }

  const decision = logDecisionPayloadSchema.parse(patch.payload);
  await repo.insertDecision({
    userId,
    projectId: project.id,
    summary: decision.summary,
    rationale: decision.rationale ?? null,
  });
  return project;
}
