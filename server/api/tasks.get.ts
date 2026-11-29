import davClient from "~/server/utils/davClient";
import { parseTask } from "~/server/utils/parseTask";

export default defineEventHandler(async () => {
  // TEMP: removed when this route moves under /api/projects/[slug]
  const rawTasks = await davClient.getTasks(useRuntimeConfig().davCalName);
  const tasks: Task[] = rawTasks
    .map(parseTask)
    .sort((a, b) => b.created.getTime() - a.created.getTime());

  return {
    data: tasks,
  };
});
