import {
  getAccessibleProjects,
  toPublicProject,
} from "~/server/utils/projectAccess";

export default defineEventHandler((event) => {
  return { data: getAccessibleProjects(event).map(toPublicProject) };
});
