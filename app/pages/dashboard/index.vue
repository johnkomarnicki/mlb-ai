<script setup lang="ts">
// SEO Meta Data
useSeoMeta({
  title: "Dashboard - Edge AI Bets",
  description:
    "Your personalized dashboard for AI-powered MLB predictions and analytics",
  robots: "noindex, nofollow",
});

const user = useSupabaseUser();

const navigationItems = [
  {
    label: "MLB",
    icon: "ion-baseball-outline",
    to: "/dashboard/mlb",
  },
  {
    label: "NFL",
    icon: "ion-american-football-outline",
    to: "/dashboard/nfl",
  },
  {
    label: "CBB",
    icon: "ion-basketball-outline",
    to: "/dashboard/cbb",
  },
];
</script>

<template>
  <div class="min-h-screen bg-gray-50">
    <div class="container mx-auto pb-8 pt-11 px-4">
      <!-- Header -->
      <h1 class="text-lg sm:text-2xl text-gray-900 font-medium mb-8 truncate">
        Welcome back, <span class="font-semibold">{{ user?.email }}</span>
      </h1>

      <!-- Tab Navigation -->
      <div class="border-b border-gray-200 mb-8">
        <UNavigationMenu
          color="neutral"
          variant="link"
          :items="navigationItems"
          class="w-full"
          :ui="{
            list: 'gap-2',
          }"
        />
      </div>

      <!-- Main Content -->
      <NuxtPage />
    </div>
  </div>
</template>
