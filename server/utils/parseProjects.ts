const RESERVED_SLUGS = ["api", "_nuxt", "cdn-cgi"];
const SLUG_PATTERN = /^[a-z0-9-]+$/;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export function parseProjects(
  rawProjects: string,
  rawPrompts: string,
): Project[] {
  const projects: Project[] = [];

  if (rawProjects && rawProjects.trim() !== "") {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawProjects);
    } catch {
      throw new Error("projects is not valid JSON");
    }
    if (!Array.isArray(parsed)) {
      throw new Error("projects must be a JSON array");
    }

    const slugs = new Set<string>();
    const calendars = new Set<string>();

    parsed.forEach((item: unknown, index: number) => {
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        throw new Error(`projects[${index}] must be an object`);
      }
      const entry = item as Record<string, unknown>;

      if (!isNonEmptyString(entry.slug)) {
        throw new Error(`projects[${index}].slug must be a non-empty string`);
      }
      const slug = entry.slug;
      if (!SLUG_PATTERN.test(slug) || slug.length > 64) {
        throw new Error(
          `projects[${index}] slug "${slug}" is invalid (a-z, 0-9, "-", max 64 chars)`,
        );
      }
      if (RESERVED_SLUGS.includes(slug)) {
        throw new Error(`projects[${index}] slug "${slug}" is reserved`);
      }
      if (slugs.has(slug)) {
        throw new Error(`projects[${index}] duplicate slug "${slug}"`);
      }
      slugs.add(slug);

      if (!isNonEmptyString(entry.calendar)) {
        throw new Error(
          `projects[${index}] (${slug}).calendar must be a non-empty string`,
        );
      }
      const calendar = entry.calendar;
      if (calendars.has(calendar)) {
        throw new Error(`projects[${index}] (${slug}) duplicate calendar`);
      }
      calendars.add(calendar);

      if (!Array.isArray(entry.users)) {
        throw new Error(`projects[${index}] (${slug}).users must be an array`);
      }
      const users: string[] = [];
      for (const user of entry.users) {
        if (typeof user !== "string") {
          throw new Error(
            `projects[${index}] (${slug}).users must contain only strings`,
          );
        }
        const email = user.trim().toLowerCase();
        if (!email.includes("@")) {
          throw new Error(
            `projects[${index}] (${slug}).users contains an invalid email`,
          );
        }
        if (!users.includes(email)) users.push(email);
      }

      const project: Project = { slug, calendar, users };

      if (entry.notificationEmail !== undefined) {
        if (
          typeof entry.notificationEmail !== "string" ||
          !entry.notificationEmail.includes("@")
        ) {
          throw new Error(
            `projects[${index}] (${slug}).notificationEmail is invalid`,
          );
        }
        project.notificationEmail = entry.notificationEmail.trim();
      }

      projects.push(project);
    });
  }

  if (rawPrompts && rawPrompts.trim() !== "") {
    let prompts: unknown;
    try {
      prompts = JSON.parse(rawPrompts);
    } catch {
      throw new Error("projectPrompts is not valid JSON");
    }
    if (
      typeof prompts !== "object" ||
      prompts === null ||
      Array.isArray(prompts)
    ) {
      throw new Error("projectPrompts must be a JSON object");
    }
    for (const [key, value] of Object.entries(prompts)) {
      if (typeof value !== "string") {
        throw new Error(`projectPrompts["${key}"] must be a string`);
      }
      const project = projects.find((p) => p.slug === key);
      if (!project) {
        throw new Error(`projectPrompts key "${key}" is not a known slug`);
      }
      project.prompt = value;
    }
  }

  return projects;
}
