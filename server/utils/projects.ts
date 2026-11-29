import { parseProjects } from "~/server/utils/parseProjects";

let cacheKey: string | null = null;
let cached: Project[] = [];

export function getProjects(): Project[] {
  const config = useRuntimeConfig();
  const rawProjects = String(config.projects ?? "");
  const rawPrompts = String(config.projectPrompts ?? "");
  const key = JSON.stringify([rawProjects, rawPrompts]);

  if (cacheKey === key) return cached;

  try {
    cached = parseProjects(rawProjects, rawPrompts);
    cacheKey = key;
    return cached;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[projects] invalid configuration:", message);
    throw createError({
      statusCode: 500,
      message: "Server configuration error",
    });
  }
}

export function getProjectNotificationEmail(project: Project): string {
  return project.notificationEmail ?? useRuntimeConfig().notificationEmail;
}

export function getProjectPrompt(project: Project): string | undefined {
  return project.prompt ?? useRuntimeConfig().projectPrompt;
}
