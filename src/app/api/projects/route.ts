import { requireUser } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api/http";
import { createProjectInputSchema } from "@/lib/db/schema";
import { nameFromTopic } from "@/lib/db/project-name";
import { getRepo } from "@/lib/db/server";
import { emptyProjectState } from "@/lib/db/types";
import { getSteps } from "@/lib/phases/steps";

export async function GET() {
  try {
    const user = await requireUser();
    const repo = await getRepo(user);
    const projects = await repo.listProjects(user.id);
    const items = await Promise.all(
      projects.map(async (project) => {
        const [papers, decisions] = await Promise.all([
          repo.listPapers(user.id, project.id),
          repo.listDecisions(user.id, project.id),
        ]);
        return {
          project,
          steps: getSteps(project.state, papers, decisions.length),
        };
      }),
    );
    return Response.json({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const input = createProjectInputSchema.parse(await request.json());
    const repo = await getRepo(user);
    const project = await repo.createProject({
      userId: user.id,
      name: input.name || nameFromTopic(input.interest),
      state: {
        ...emptyProjectState(input.experienceLevel),
        interest: input.interest,
      },
    });
    return Response.json({ project }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
