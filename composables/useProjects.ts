export const useProjects = async () => {
  const { data, status, error } = await useFetch<{ data: PublicProject[] }>(
    "/api/projects",
    { key: "projects" },
  );

  const projects = computed<PublicProject[]>(() => data.value?.data ?? []);

  return { projects, status, error };
};

export const useCurrentProject = async () => {
  const route = useRoute();
  const { projects } = await useProjects();

  return computed<PublicProject | undefined>(() =>
    projects.value.find((p) => p.slug === route.params.slug),
  );
};
