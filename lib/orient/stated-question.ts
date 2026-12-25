const MY_QUESTION =
  /\bmy (?:research )?question (?:is|would be|could be|might be)[:,]?\s+(.{15,300})$/i;
const I_WONDER = /\b(i(?:'m| am)? wonder(?:ing)? (?:if|whether|how|why|what|do|does|is|are)\b.{10,300})$/i;

/**
 * A question idea the student states in chat, in their exact words, or null.
 * Backs up the model, which does not always offer to save one.
 */
export function statedQuestion(message: string): string | null {
  const line = message.trim().replace(/\s+/g, " ");
  const text = (MY_QUESTION.exec(line) ?? I_WONDER.exec(line))?.[1]?.trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
}
