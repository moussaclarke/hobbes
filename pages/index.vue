<template>
  <div class="box stack flow">
    <template v-if="projects.length === 0">
      <h1>No projects</h1>
      <p class="muted medium">You don't have access to any projects yet.</p>
    </template>
    <template v-else-if="projects.length > 1">
      <h1>Projects</h1>
      <ul class="stack flow">
        <li v-for="project in projects" :key="project.slug">
          <NuxtLink :to="`/${project.slug}`">{{ project.name }}</NuxtLink>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
useHead({
  title: "Hobbes | Projects",
});
const { projects } = await useProjects();
if (projects.value.length === 1) {
  await navigateTo(`/${projects.value[0].slug}`, { replace: true });
}
</script>
