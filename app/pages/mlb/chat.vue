<script setup lang="ts">
import { Chat } from "@ai-sdk/vue";
import { DefaultChatTransport } from "ai";
import { marked } from "marked";

definePageMeta({ ssr: false });

useSeoMeta({
  title: "MLB AI Chat - Edge AI Bets",
  description:
    "Ask anything about MLB games, team stats, pitching matchups, and AI predictions",
  robots: "noindex, nofollow",
});

marked.setOptions({ breaks: true });

const WELCOME_MESSAGE = {
  id: "welcome",
  role: "assistant" as const,
  content: "",
  parts: [
    {
      type: "text" as const,
      text: "Hey! I'm your MLB analytics assistant. I have access to your live database — ask me about today's predictions, how a team has been hitting, a pitcher's recent starts, or past game results.",
    },
  ],
};

const SUGGESTIONS = [
  "What are today's best-graded predictions?",
  "How has the Yankees offense been lately?",
  "Show me the last 10 game results",
  "Which pitchers have the best ERA recently?",
];

const chat = new Chat({
  transport: new DefaultChatTransport({ api: "/api/chat" }),
  messages: [WELCOME_MESSAGE],
});

const input = ref("");

function renderMarkdown(text: string): string {
  return marked(text) as string;
}

async function handleSubmit() {
  const text = input.value.trim();
  if (!text || chat.status === "streaming" || chat.status === "submitted") return;
  input.value = "";
  await chat.sendMessage({ text });
}

function sendSuggestion(text: string) {
  input.value = text;
  nextTick(() => handleSubmit());
}
</script>

<template>
  <div class="flex flex-col h-[calc(100vh-73px)] bg-gray-50">
    <!-- Header -->
    <div class="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-3 shrink-0">
      <div class="bg-primary/10 rounded-full p-2">
        <UIcon name="i-lucide-bot" class="w-5 h-5 text-primary" />
      </div>
      <div>
        <h1 class="font-semibold text-gray-900">MLB Analytics Chat</h1>
        <p class="text-xs text-gray-500">Powered by your live game database</p>
      </div>
    </div>

    <!-- Messages -->
    <UChatMessages
      :messages="chat.messages"
      :status="chat.status"
      class="flex-1 overflow-y-auto px-4 py-6"
      :assistant="{
        side: 'left',
        variant: 'naked',
        avatar: { icon: 'i-lucide-bot', color: 'primary' },
      }"
      :user="{ side: 'right', variant: 'soft' }"
    >
      <template #content="{ role, parts }">
        <!-- User messages: plain text -->
        <template v-if="role === 'user'">
          <p v-for="(part, i) in (parts as any[]).filter(p => p.type === 'text')" :key="i" class="text-sm">
            {{ part.text }}
          </p>
        </template>
        <!-- Assistant messages: rendered markdown -->
        <template v-else>
          <div
            v-for="(part, i) in (parts as any[]).filter(p => p.type === 'text')"
            :key="i"
            class="chat-markdown text-sm text-gray-800 leading-relaxed"
            v-html="renderMarkdown(part.text)"
          />
        </template>
      </template>

      <!-- Suggestion chips — shown only when only the welcome message exists -->
      <template v-if="chat.messages.length === 1">
        <UChatMessage v-bind="WELCOME_MESSAGE" :avatar="{ icon: 'i-lucide-bot', color: 'primary' }" side="left" variant="naked" />
        <div class="flex flex-wrap gap-2 mt-4 pl-11">
          <button
            v-for="suggestion in SUGGESTIONS"
            :key="suggestion"
            class="text-sm px-3 py-1.5 rounded-full border border-gray-200 bg-white text-gray-700 hover:border-primary hover:text-primary transition-colors"
            @click="sendSuggestion(suggestion)"
          >
            {{ suggestion }}
          </button>
        </div>
      </template>
    </UChatMessages>

    <!-- Input -->
    <div class="shrink-0 px-4 pb-4 pt-2 bg-white border-t border-gray-200">
      <UChatPrompt
        v-model="input"
        placeholder="Ask about games, teams, pitchers, predictions..."
        :error="chat.error"
        @submit="handleSubmit"
      >
        <template #footer>
          <div class="flex items-center justify-between w-full">
            <p class="text-xs text-gray-400">Queries your live Supabase data</p>
            <UChatPromptSubmit :status="chat.status" color="primary" />
          </div>
        </template>
      </UChatPrompt>
    </div>
  </div>
</template>

<style>
.chat-markdown p {
  margin-bottom: 0.5rem;
}
.chat-markdown p:last-child {
  margin-bottom: 0;
}
.chat-markdown strong {
  font-weight: 600;
  color: #111827;
}
.chat-markdown ul,
.chat-markdown ol {
  padding-left: 1.25rem;
  margin-bottom: 0.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.chat-markdown ul {
  list-style-type: disc;
}
.chat-markdown ol {
  list-style-type: decimal;
}
.chat-markdown li {
  line-height: 1.6;
}
.chat-markdown h1,
.chat-markdown h2,
.chat-markdown h3 {
  font-weight: 600;
  color: #111827;
  margin-bottom: 0.375rem;
}
.chat-markdown h2 {
  font-size: 1rem;
}
.chat-markdown h3 {
  font-size: 0.9rem;
}
.chat-markdown code {
  background: #f3f4f6;
  padding: 0.1rem 0.3rem;
  border-radius: 0.25rem;
  font-size: 0.8rem;
  font-family: ui-monospace, monospace;
}
.chat-markdown pre {
  background: #f3f4f6;
  padding: 0.75rem;
  border-radius: 0.5rem;
  overflow-x: auto;
  margin-bottom: 0.5rem;
}
.chat-markdown pre code {
  background: none;
  padding: 0;
}
.chat-markdown hr {
  border-color: #e5e7eb;
  margin: 0.5rem 0;
}
</style>
