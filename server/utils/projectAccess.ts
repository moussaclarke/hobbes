import type { H3Event } from "h3";
import { getEmailFromEvent } from "~/server/utils/getEmailFromEvent";
import {
  getProjectNotificationEmail,
  getProjects,
} from "~/server/utils/projects";

export function normaliseEmail(
  email: string | null | undefined,
): string | null {
  if (typeof email !== "string") return null;
  const normalised = email.trim().toLowerCase();
  return normalised === "" ? null : normalised;
}

export function filterAccessible(
  projects: Project[],
  email: string | null,
): Project[] {
  const normalised = normaliseEmail(email);
  if (!normalised) return [];
  return projects.filter((project) => project.users.includes(normalised));
}

export function findAccessible(
  projects: Project[],
  email: string | null,
  slug: string | undefined,
): Project | undefined {
  if (!slug) return undefined;
  return filterAccessible(projects, email).find((p) => p.slug === slug);
}

export function getAccessibleProjects(event: H3Event): Project[] {
  const { email } = getEmailFromEvent(event);
  return filterAccessible(getProjects(), email);
}

export function requireProject(
  event: H3Event,
  slug: string | undefined,
): Project {
  const { email } = getEmailFromEvent(event);
  const project = findAccessible(getProjects(), email, slug);
  if (!project) {
    throw createError({ statusCode: 404, message: "Project not found" });
  }
  return project;
}

export function toPublicProject(project: Project): PublicProject {
  return {
    slug: project.slug,
    name: project.calendar,
    notificationEmail: getProjectNotificationEmail(project),
  };
}
