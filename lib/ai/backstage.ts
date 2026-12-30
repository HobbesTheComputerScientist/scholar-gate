/** The model thinking out loud about its rules and tools, not talking to the student. */
const BACKSTAGE =
  /\b(update_state|update_profile|recommend_readings|log_decision|add_paper|candidateQuestions?|noveltyClaim|chosenQuestion|studentTakeaways)\b|\b(from|per|according to|check(ing)?) (the|my|these) (system )?(instructions|rules|prompt)\b|\bsystem prompt\b|\b(no|any|my) (earlier|previous|prior|internal|hidden) (thinking|reasoning)\b|\bthe student's (new |newest |last )?message\b|<\/?think>/i;

export const isBackstage = (line: string) => BACKSTAGE.test(line);

/**
 * Passes a streamed reply on one line at a time, leaving out backstage lines.
 * Lines are short and the models are fast, so it still reads as live typing.
 */
export function withoutBackstage() {
  let line = "";
  const keep = (text: string) => (isBackstage(text) ? "" : text);
  return {
    push(delta: string): string {
      line += delta;
      const end = line.lastIndexOf("\n") + 1;
      if (end === 0) return "";
      const ready = line.slice(0, end);
      line = line.slice(end);
      return ready.split(/(?<=\n)/).map(keep).join("");
    },
    end(): string {
      const rest = keep(line);
      line = "";
      return rest;
    },
  };
}
