import type { ExperienceLevel } from "@/lib/db/types";

/** How hard to make lessons, quizzes, and feedback at each level. */
export const LEVELS: Record<
  ExperienceLevel,
  { name: string; about: string; teach: string; test: string }
> = {
  brand_new: {
    name: "Starter",
    about: "Everyday words, no background needed",
    teach:
      "They have never studied this. Use only everyday words and very short sentences. Explain each idea with a comparison to something familiar. Introduce at most one technical term per idea and define it.",
    test: "Ask about everyday situations. Test the main idea, never vocabulary.",
  },
  some_familiarity: {
    name: "Standard",
    about: "High school level, key terms explained",
    teach:
      "They know a little. Teach like a good 10th-grade teacher: conversational, with the cause-and-effect steps spelled out. Use at most two technical terms per idea, each explained in plain words.",
    test: "Mix 'why does this happen' with 'what would happen if' questions about realistic situations.",
  },
  intermediate: {
    name: "Challenge",
    about: "Honors or AP level, how scientists know",
    teach:
      "They know the basics, so do not re-teach them. Work at AP or first-year college level: explain mechanisms precisely, name the variables involved, and say how researchers measure them and what makes that hard.",
    test: "Require two-step reasoning: interpret a small study or data pattern, spot a confounding variable, or predict what a change would do and why.",
  },
  advanced: {
    name: "Expert",
    about: "College level, open debates and methods",
    teach:
      "They know a lot. Work at college seminar level: compare competing explanations, the assumptions behind them, trade-offs between research designs, and where experts disagree. Use correct technical terms, each with a brief definition.",
    test: "Require analysis: compare explanations, evaluate a study design, or judge which conclusion the evidence really supports.",
  },
};
