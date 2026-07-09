<script setup lang="ts">
const route = useRoute();

const tabs = [
  { label: "AI Predictions", to: "/mlb/predictions" },
  { label: "Monte Carlo Simulation", to: "/mlb/simulation" },
];
</script>

<template>
  <div class="flex items-center gap-1 border-b border-gray-200 mb-4">
    <NuxtLink
      v-for="tab in tabs"
      :key="tab.to"
      :to="tab.to"
      class="px-4 py-2 text-sm font-medium border-b-2 transition-colors"
      :class="
        route.path === tab.to
          ? 'border-primary-500 text-primary-600'
          : 'border-transparent text-gray-500 hover:text-gray-800'
      "
    >
      {{ tab.label }}
    </NuxtLink>
  </div>
</template>
