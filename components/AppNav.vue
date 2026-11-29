<template>
  <nav class="py-1em bg-inverse w-full sticky top-0 z-2">
    <div class="container cluster justify-between">
      <NuxtLink v-if="currentProject" :to="`/${currentProject.slug}`"
        >Project Management - {{ currentProject.name }}</NuxtLink
      >
      <NuxtLink v-else to="/">Project Management</NuxtLink>
      <div v-if="currentProject" class="cluster">
        <div v-if="projects.length > 1" class="form-group">
          <select
            :value="currentProject.slug"
            aria-label="Switch project"
            @change="switchProject"
          >
            <option v-for="p in projects" :key="p.slug" :value="p.slug">
              {{ p.name }}
            </option>
          </select>
        </div>
        <NuxtLink :to="`/${currentProject.slug}`">Task List</NuxtLink>
        <NuxtLink :to="`/${currentProject.slug}/form`">Open an Issue</NuxtLink>
      </div>
    </div>
  </nav>
</template>
<script setup lang="ts">
const { projects } = await useProjects();
const currentProject = await useCurrentProject();
const switchProject = (e: Event) => {
  navigateTo(`/${(e.target as HTMLSelectElement).value}`);
};
</script>
