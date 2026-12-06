<script setup lang="ts">
const route = useRoute();

const tabs = [
  { label: "Moneyline", to: "/nfl/moneyline", icon: "i-lucide-trophy" },
  { label: "Anytime TD", to: "/nfl/touchdowns", icon: "i-lucide-target" },
  { label: "Team Ratings", to: "/nfl/ratings", icon: "i-lucide-bar-chart-3" },
];
</script>

<template>
  <div class="flex items-center gap-1 border-b border-gray-200 mb-4">
    <NuxtLink
      v-for="tab in tabs"
      :key="tab.to"
      :to="{ path: tab.to, query: route.query }"
      class="flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 transition-colors"
      :class="
        route.path === tab.to
          ? 'border-primary-500 text-primary-600'
          : 'border-transparent text-gray-500 hover:text-gray-800'
      "
    >
      <UIcon :name="tab.icon" class="w-4 h-4" />
      {{ tab.label }}
    </NuxtLink>
  </div>
</template>
