import davClient from "~/server/utils/davClient";
import { parseTask } from "~/server/utils/parseTask";
import { requireProject } from "~/server/utils/projectAccess";

export default defineEventHandler(async (event) => {
  const project = requireProject(event, getRouterParam(event, "slug"));
  const rawTasks = await davClient.getTasks(project.calendar);
  const tasks: Task[] = rawTasks
    .map(parseTask)
    .sort((a, b) => b.created.getTime() - a.created.getTime());

  return {
    data: tasks,
  };
});
