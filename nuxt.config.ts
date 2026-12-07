// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  future: {
    compatibilityVersion: 4,
  },

  experimental: {
    sharedPrerenderData: false,
    compileTemplate: true,
    resetAsyncDataToUndefined: true,
    templateUtils: true,
    relativeWatchPaths: true,
    defaults: {
      useAsyncData: {
        deep: true,
      },
    },
  },

  supabase: {
    redirectOptions: {
      login: "/login",
      callback: "/confirm",
      exclude: ["/"],
    },
  },

  compatibilityDate: "2025-05-15",

  // Vercel: model runs (NFL/CBB/MLB) download data and simulate thousands of
  // games, so give the server function the 5-minute limit Fluid compute
  // allows on every plan (the old default could be as low as 10s).
  nitro: {
    vercel: {
      functions: {
        maxDuration: 300,
      },
    },
  },
  devtools: { enabled: true },
  modules: [
    "@nuxt/image",
    "@nuxt/ui",
    "@nuxtjs/supabase",
    "@nuxtjs/google-fonts",
  ],

  css: ["~/assets/css/main.css"],

  googleFonts: {
    families: {
      Montserrat: true,
    },
  },

  colorMode: {
    preference: "light",
  },

  runtimeConfig: {
    openweatherApiKey: process.env.OPENWEATHER_API_KEY,
    openaiApiKey: process.env.OPENAI_API_KEY,
    oddsApiKey: process.env.ODDS_API_KEY,
    nflCronSecret: process.env.NFL_CRON_SECRET,
    public: {
      apiBase: process.env.NUXT_PUBLIC_SITE_URL || "http://localhost:3000",
      supabaseUrl: process.env.SUPABASE_URL,
      supabaseAnonKey: process.env.SUPABASE_KEY,
    },
  },
});
