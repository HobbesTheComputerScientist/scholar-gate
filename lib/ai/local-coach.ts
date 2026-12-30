import { randomUUID } from "crypto";

import type { PatchTool } from "@/lib/db/types";
import { currentStep, getSteps, type StepId } from "@/lib/phases/steps";
import type { AssembleInput } from "@/lib/prompt/assemble";

export type LocalCoachResult = {
  text: string;
  patches: Array<{ tool: PatchTool; payload: Record<string, unknown> }>;
};

const TIPS: Record<StepId, string> = {
  topic:
    "A good topic names a specific thing and a specific group or place. \"Sleep\" is huge; \"how phone use at night affects teens' sleep\" is something you can study. What part of your topic are you most curious about?",
  learn:
    "Open the lesson cards in **Learn the basics** and read them one at a time. After each one, try saying the idea out loud without looking. Which idea is the most confusing so far?",
  ideas:
    "Try this frame: \"How does ___ affect ___ among ___?\" A strong idea has something you can measure or compare. What surprised you while learning about your topic?",
  quiz:
    "Before the quiz, reread the lesson cards and explain each one in your own words. You can retry as often as you like, with new questions each time. Which idea do you want to review?",
  papers:
    "You need five papers, a short discussion of each, and then a comparison of all of them. Search with two or three key words, not a full sentence. Read the abstract first, then the figures, then the conclusion. What words describe what you're looking for?",
  question:
    "Check your question four ways: is it clear, focused, doable with your time and tools, and not already answered by the papers you saved? Which one worries you most?",
  plan:
    "Your plan is ready. Download it and show a teacher or mentor, and ask them what they would change. Who could you show it to?",
};

/** Backup replies when no AI model can answer. Never writes work for them. */
export function localCoach(input: AssembleInput): LocalCoachResult {
  const { state, papers, decisions } = input;
  const message = input.userMessage.trim();
  const step = currentStep(getSteps(state, papers, decisions.length));

  // A student who types a question idea can still save it.
  if (step === "ideas" && message.endsWith("?") && message.length >= 25) {
    return {
      text: "That sounds like it could be one of your question ideas, so I've suggested saving it. What could you measure or compare to find an answer?",
      patches: [
        {
          tool: "update_state",
          payload: {
            candidateQuestions: [
              ...state.candidateQuestions,
              { id: randomUUID(), text: message, notes: "" },
            ],
          },
        },
      ],
    };
  }
  return { text: TIPS[step], patches: [] };
}
