<script setup lang="ts">
import type { DropdownMenuItem } from "@nuxt/ui";

const user = useSupabaseUser();
const { auth } = useSupabaseClient();
const toast = useToast();

// Mobile menu state
const isMobileMenuOpen = ref(false);

const items: DropdownMenuItem[][] = [
  [
    {
      label: user.value?.email || "",
      slot: "account",
      disabled: true,
    },
  ],
  [
    {
      label: "Sign out",
      icon: "i-mdi-logout",
      onSelect: logout,
    },
  ],
];

const isAdmin =
  user.value && user.value.email === "johnkomarnickicontact@gmail.com";

function toggleMobileMenu() {
  isMobileMenuOpen.value = !isMobileMenuOpen.value;
}

function closeMobileMenu() {
  isMobileMenuOpen.value = false;
}

async function logout() {
  try {
    const { error } = await auth.signOut();
    if (error) throw error;
    navigateTo("/login");
  } catch (error: any) {
    toast.add({
      color: "error",
      title: error.message,
    });
  }
}
</script>

<template>
  <header class="bg-white border-b border-gray-200">
    <nav class="container mx-auto flex items-center justify-between py-3">
      <!-- Logo -->
      <NuxtLink to="/" class="flex items-center gap-2" @click="closeMobileMenu">
        <img src="../assets/images/edge-sports-logo.png" class="h-14 w-full" />
      </NuxtLink>

      <!-- Desktop Navigation -->
      <div class="hidden lg:flex items-center space-x-8">
        <NuxtLink
          to="/dashboard/mlb"
          class="text-gray-600 hover:text-gray-900 transition-colors"
        >
          Home
        </NuxtLink>
        <NuxtLink
          to="/dashboard/mlb"
          class="text-gray-600 hover:text-gray-900 transition-colors"
        >
          MLB
        </NuxtLink>
        <NuxtLink
          to="/nfl/moneyline"
          class="text-gray-600 hover:text-gray-900 transition-colors"
        >
          NFL
        </NuxtLink>
        <NuxtLink
          to="/dashboard/cbb"
          class="text-gray-600 hover:text-gray-900 transition-colors"
        >
          College Basketball
        </NuxtLink>
        <NuxtLink
          v-if="isAdmin"
          to="/mlb/chat"
          class="flex items-center gap-1.5 text-gray-600 hover:text-gray-900 transition-colors"
        >
          <UIcon name="i-lucide-bot" class="w-4 h-4" />
          AI Chat
        </NuxtLink>
        <NuxtLink
          v-if="isAdmin"
          to="/mlb/simulation"
          class="flex items-center gap-1.5 text-gray-600 hover:text-gray-900 transition-colors"
        >
          <UIcon name="i-lucide-dice-5" class="w-4 h-4" />
          Simulation
        </NuxtLink>
        <NuxtLink
          v-if="isAdmin"
          to="/admin/dashboard"
          class="text-gray-600 hover:text-gray-900 transition-colors"
        >
          Admin
        </NuxtLink>
      </div>

      <!-- CTA Buttons -->
      <div class="flex items-center space-x-4">
        <UDropdownMenu
          v-if="user"
          :items="items"
          :content="{
            align: 'start',
            side: 'bottom',
            sideOffset: 8,
          }"
        >
          <UAvatar size="lg" :alt="user?.email" />
          <template #account="{ item }">
            <div class="truncate text-left">
              <p class="text-sm text-gray-500">Signed in as</p>
              <p class="truncate font-medium text-gray-900">
                {{ item.label }}
              </p>
            </div>
          </template>
        </UDropdownMenu>

        <UButton
          v-else
          color="primary"
          size="md"
          to="/login"
          class="hidden sm:block"
        >
          Get Started
        </UButton>

        <!-- Mobile menu button -->
        <UButton
          variant="ghost"
          color="primary"
          size="md"
          class="lg:hidden text-gray-900"
          :icon="isMobileMenuOpen ? 'i-heroicons-x-mark' : 'i-heroicons-bars-3'"
          @click="toggleMobileMenu"
        />
      </div>
    </nav>

    <!-- Mobile Navigation Menu -->
    <Transition
      enter-active-class="transition-all duration-300 ease-out"
      enter-from-class="max-h-0 opacity-0"
      enter-to-class="max-h-64 opacity-100"
      leave-active-class="transition-all duration-200 ease-in"
      leave-from-class="max-h-64 opacity-100"
      leave-to-class="max-h-0 opacity-0"
    >
      <div v-if="isMobileMenuOpen" class="lg:hidden overflow-hidden">
        <div class="container mx-auto px-4 pt-4 pb-4 space-y-4">
          <NuxtLink
            to="/dashboard/mlb"
            class="block text-gray-600 hover:text-gray-900 transition-colors py-2"
            @click="closeMobileMenu"
          >
            Home
          </NuxtLink>
          <NuxtLink
            to="/dashboard/mlb"
            class="block text-gray-600 hover:text-gray-900 transition-colors py-2"
            @click="closeMobileMenu"
          >
            MLB
          </NuxtLink>
          <NuxtLink
            to="/nfl/moneyline"
            class="block text-gray-600 hover:text-gray-900 transition-colors py-2"
            @click="closeMobileMenu"
          >
            NFL
          </NuxtLink>
          <NuxtLink
            to="/dashboard/cbb"
            class="block text-gray-600 hover:text-gray-900 transition-colors py-2"
            @click="closeMobileMenu"
          >
            College Basketball
          </NuxtLink>
          <NuxtLink
            v-if="isAdmin"
            to="/mlb/chat"
            class="flex items-center gap-1.5 text-gray-600 hover:text-gray-900 transition-colors py-2"
            @click="closeMobileMenu"
          >
            <UIcon name="i-lucide-bot" class="w-4 h-4" />
            AI Chat
          </NuxtLink>
          <NuxtLink
            v-if="isAdmin"
            to="/mlb/simulation"
            class="flex items-center gap-1.5 text-gray-600 hover:text-gray-900 transition-colors py-2"
            @click="closeMobileMenu"
          >
            <UIcon name="i-lucide-dice-5" class="w-4 h-4" />
            Simulation
          </NuxtLink>
          <NuxtLink
            v-if="isAdmin"
            to="/admin/dashboard"
            class="block text-gray-600 hover:text-gray-900 transition-colors py-2"
            @click="closeMobileMenu"
          >
            Admin
          </NuxtLink>
          <div
            v-if="!user"
            class="pt-2 border-t border-gray-300"
          >
            <UButton
              color="neutral"
              size="sm"
              to="/login"
              class="w-full"
              @click="closeMobileMenu"
            >
              Get Started
            </UButton>
          </div>
        </div>
      </div>
    </Transition>
  </header>
</template>
