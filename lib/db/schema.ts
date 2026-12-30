import { z } from "zod";

import { PAPER_SEARCH_MODES } from "@/lib/papers/openalex";

import {
  DISCUSSION_KINDS,
  EFFORTS,
  EXPERIENCE_LEVELS,
  MILESTONES,
  MILESTONE_STATUSES,
  PAPER_STANCES,
  PATCH_TOOLS,
  PHASES,
  SERVER_OWNED_MILESTONES,
  emptyMilestones,
  emptyProjectState,
  type Milestones,
  type ProjectState,
} from "@/lib/db/types";

export const experienceLevelSchema = z.enum(EXPERIENCE_LEVELS);
export const phaseSchema = z.enum(PHASES);

export const candidateQuestionSchema = z.object({
  id: z.string().min(1),
  text: z.string(),
  notes: z.string(),
});

export const milestoneIdSchema = z.enum(MILESTONES);
export const milestoneStatusSchema = z.enum(MILESTONE_STATUSES);
export const paperStanceSchema = z.enum(PAPER_STANCES);

/** Missing keys (older Brain rows) default to not_started. */
const milestonesSchema = z
  .record(z.string(), z.unknown())
  .default({})
  .transform((raw): Milestones => {
    const base = emptyMilestones();
    for (const id of MILESTONES) {
      const parsed = milestoneStatusSchema.safeParse(raw[id]);
      if (parsed.success) base[id] = parsed.data;
    }
    return base;
  });

export const keyConceptSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  example: z.string().default(""),
  misconception: z.string().default(""),
  predict: z.string().default(""),
  check: z
    .object({
      question: z.string(),
      options: z.array(z.string()),
      answer: z.string(),
      why: z.string(),
    })
    .nullable()
    .default(null),
  task: z.string().default(""),
  resources: z
    .array(
      z.object({
        kind: z.enum(["video", "article"]),
        title: z.string(),
        source: z.string(),
        url: z.string(),
      }),
    )
    .default([]),
  guess: z.string().default(""),
  response: z.string().default(""),
  feedback: z.string().default(""),
  understood: z.boolean().default(false),
});

const discussionSchema = z.object({
  kind: z.enum(DISCUSSION_KINDS),
  targetId: z.string(),
  turns: z.array(
    z.object({
      lens: z.string(),
      question: z.string(),
      answer: z.string(),
      feedback: z.string(),
      effort: z.enum(EFFORTS),
    }),
  ),
  next: z.object({ lens: z.string(), question: z.string() }).nullable(),
});

const stringList = z.array(z.string());

/**
 * Fields added after launch use `.default` so Brain rows written before the
 * upgrade still parse instead of falling back to an empty Brain.
 */
export const projectStateSchema = z.object({
  phase: phaseSchema,
  interest: z.string(),
  background: z.string(),
  experienceLevel: experienceLevelSchema,
  constraints: stringList,
  candidateQuestions: z.array(candidateQuestionSchema),
  chosenQuestion: z.string().nullable(),
  noveltyClaim: z.string().nullable(),
  openQuestions: stringList,
  milestones: milestonesSchema,
  keyConcepts: z.array(keyConceptSchema).default([]),
  discussions: z.array(discussionSchema).default([]),
  synthesis: discussionSchema.nullable().default(null),
  studentTakeaways: stringList.default([]),
  identifiedGaps: stringList.default([]),
  conflictingEvidenceNotes: stringList.default([]),
}) satisfies z.ZodType<ProjectState, unknown>;

/** Milestone updates the coach or student may propose (not server-owned ones). */
export const milestonesPatchSchema = z
  .partialRecord(milestoneIdSchema, milestoneStatusSchema)
  .refine(
    (value) => SERVER_OWNED_MILESTONES.every((id) => !(id in value)),
    {
      message:
        "orient_check is set only by passing the comprehension check.",
    },
  );

export const updateStatePayloadSchema = z
  .object({
    interest: z.string().optional(),
    background: z.string().optional(),
    experienceLevel: experienceLevelSchema.optional(),
    constraints: stringList.optional(),
    candidateQuestions: z.array(candidateQuestionSchema).optional(),
    chosenQuestion: z.string().nullable().optional(),
    noveltyClaim: z.string().nullable().optional(),
    openQuestions: stringList.optional(),
    milestones: milestonesPatchSchema.optional(),
    studentTakeaways: stringList.optional(),
    identifiedGaps: stringList.optional(),
    conflictingEvidenceNotes: stringList.optional(),
  })
  .strict();

/** Student profile fields the coach may fill in directly (no review step). */
export const updateProfilePayloadSchema = z
  .object({
    interest: z.string().trim().min(1).optional(),
    background: z.string().trim().min(1).optional(),
    experienceLevel: experienceLevelSchema.optional(),
    constraints: z.array(z.string().trim().min(1)).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "update_profile needs at least one field.",
  });

export const recommendReadingsPayloadSchema = z
  .object({
    queries: z.array(z.string().trim().min(2).max(200)).min(1).max(3),
  })
  .strict();

export const addPaperPayloadSchema = z
  .object({
    source: z.enum(["semantic_scholar", "openalex", "arxiv"]),
    externalId: z.string().min(1),
    title: z.string().min(1),
    authors: z.array(z.string()).default([]),
    year: z.number().int().nullable().optional(),
    abstract: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
    citationCount: z.number().int().nullable().optional(),
    stance: paperStanceSchema.default("neutral"),
    doi: z.string().nullable().optional(),
    publicationYear: z.number().int().nullable().optional(),
    openAccessUrl: z.string().nullable().optional(),
  })
  .strict();

export const logDecisionPayloadSchema = z
  .object({
    summary: z.string().min(1),
    rationale: z.string().nullable().optional(),
  })
  .strict();

export const proposedPatchPayloadSchema = z.discriminatedUnion("tool", [
  z.object({
    tool: z.literal("update_state"),
    payload: updateStatePayloadSchema,
  }),
  z.object({
    tool: z.literal("add_paper"),
    payload: addPaperPayloadSchema,
  }),
  z.object({
    tool: z.literal("log_decision"),
    payload: logDecisionPayloadSchema,
  }),
]);

export const createProjectInputSchema = z.object({
  /** Optional: made from the topic when missing. */
  name: z.string().trim().max(120).optional(),
  interest: z.string().trim().min(2, "Tell us what you're curious about.").max(500),
  experienceLevel: experienceLevelSchema,
});

export const authInputSchema = z.object({
  email: z.string().trim().email("Enter a full email address, like you@school.edu."),
  password: z.string().min(6, "Use at least 6 characters for your password."),
});

export const signUpInputSchema = authInputSchema.extend({
  mode: z.literal("signUp"),
  /** 13 or older, with a parent's or guardian's OK if under 18. */
  ageConfirmed: z.literal(true, {
    error: "Check the age box to create an account.",
  }),
});

export const chatInputSchema = z.object({
  projectId: z.string().uuid(),
  message: z.string().trim().min(1).max(8000),
});

export const paperSearchInputSchema = z.object({
  query: z.string().trim().min(2).max(300),
  limit: z.number().int().min(1).max(20).optional(),
  mode: z.enum(PAPER_SEARCH_MODES).default("general"),
});

export const savePaperInputSchema = addPaperPayloadSchema.extend({
  projectId: z.string().uuid(),
});

export const updatePaperStanceInputSchema = z.object({
  stance: paperStanceSchema,
});

export const orientCheckQuestionSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(1),
  rubric: z.string(),
  hint: z.string().optional(),
  kind: z.enum(["subject", "project"]).optional(),
  type: z.enum(["choice", "short"]).optional(),
  options: z.array(z.string()).optional(),
  correctOption: z.string().optional(),
  explanation: z.string().optional(),
  concept: z.string().optional(),
});

export const orientCheckAnswerSchema = z.object({
  questionId: z.string().min(1),
  answer: z.string().max(4000),
});

export const orientCheckSubmitSchema = z.object({
  checkId: z.string().min(1),
  answers: z.array(orientCheckAnswerSchema).min(1).max(20),
});

export const patchActionSchema = z.object({
  action: z.enum(["accepted", "rejected"]),
});

/** What the student may change directly: everything the coach may propose. */
export const projectStatePatchSchema = updateStatePayloadSchema
  // Chosen only through the question route, which checks the reading is done.
  .omit({ chosenQuestion: true, noveltyClaim: true })
  .extend({
  /** Which lesson cards the student has understood, by concept id. */
  understoodConcepts: stringList.max(30).optional(),
});

export const lockQuestionSchema = z.object({
  question: z.string().trim().min(20, "Write your question as a full sentence.").max(600),
  gap: z.string().trim().min(20, "Say a little more about what's still unknown.").max(2000),
  why: z.string().trim().min(10, "Add a sentence on why you picked this question.").max(2000),
});

export const lessonResponseSchema = z.object({
  conceptId: z.string().min(1),
  guess: z.string().trim().max(1000).default(""),
  answer: z.string().trim().min(1, "Write an answer first.").max(2000),
});

export const discussInputSchema = z.object({
  kind: z.enum(DISCUSSION_KINDS),
  targetId: z.string().min(1),
  /** The question being answered, so two open tabs can't mix up answers. */
  question: z.string().min(1).max(2000),
  answer: z.string().trim().min(1, "Write an answer first.").max(2000),
});

export const searchPlanSchema = z.object({
  question: z.string().trim().min(5).max(600),
  words: z.string().trim().min(2, "Try a few search words first.").max(200),
});

export const saveByOpenAlexIdSchema = z.object({
  projectId: z.string().uuid(),
  openAlexId: z.string().regex(/^W\d+$/),
});

export const explainPaperSchema = z.object({
  title: z.string().trim().min(1).max(500),
  abstract: z.string().trim().min(40).max(12000),
});

/**
 * Reads a saved project. If one part is damaged or from a newer version, only
 * that part is dropped: falling back to an empty project would let the next
 * save erase everything the student wrote.
 */
export function parseProjectState(value: unknown): ProjectState {
  const parsed = projectStateSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const empty = emptyProjectState();
  if (!value || typeof value !== "object" || Array.isArray(value)) return empty;

  const saved = value as Record<string, unknown>;
  const dropped: string[] = [];
  const rescued = Object.fromEntries(
    Object.entries(projectStateSchema.shape).map(([key, schema]) => {
      const whole = schema.safeParse(saved[key]);
      if (whole.success) return [key, whole.data];
      if (saved[key] !== undefined) dropped.push(key);
      const items = saved[key];
      return [
        key,
        Array.isArray(items)
          ? items.flatMap((item) => {
              const one = schema.safeParse([item]);
              return one.success ? (one.data as unknown[]) : [];
            })
          : empty[key as keyof ProjectState],
      ];
    }),
  ) as ProjectState;
  if (dropped.length > 0) {
    // Field names only: never log what a student wrote.
    console.warn(`[db] Unreadable parts of a project were skipped: ${dropped.join(", ")}.`);
  }
  return rescued;
}

export function validateToolOutput(tool: string, payload: unknown) {
  if (!PATCH_TOOLS.includes(tool as (typeof PATCH_TOOLS)[number])) {
    throw new Error(`Unknown tool: ${tool}`);
  }
  return proposedPatchPayloadSchema.parse({ tool, payload });
}
