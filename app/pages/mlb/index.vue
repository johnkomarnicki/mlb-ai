<script setup lang="ts">
// /mlb now just hosts the two sibling prediction views — redirect to the
// default one so existing links (homepage CTAs, etc.) keep working.
await navigateTo("/mlb/predictions", { redirectCode: 301 });
</script>

<template>
  <div />
</template>
