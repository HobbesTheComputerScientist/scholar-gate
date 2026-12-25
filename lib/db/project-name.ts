import type { Project, ProjectState } from "@/lib/db/types";

/** "how sleep affects memory in teens" → "How sleep affects memory in teens" */
export function nameFromTopic(topic: string): string {
  const line = topic.trim().replace(/\s+/g, " ");
  if (!line) return "Untitled project";
  const short = line.length > 70 ? `${line.slice(0, 67).trimEnd()}…` : line;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

/** Keeps an automatic name in step with the topic; a custom name stays. */
export function nameAfterEdit(
  project: Pick<Project, "name" | "state">,
  next: ProjectState,
): string {
  return project.name === nameFromTopic(project.state.interest)
    ? nameFromTopic(next.interest)
    : project.name;
}
