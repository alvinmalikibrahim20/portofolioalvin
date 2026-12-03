<template>
  <div class="hero-stage" aria-hidden="true">
    <StudioScene scene="hero" src="/images/hero-studio.webp" alt="" :width="1200" :height="900" hero />
  </div>
</template>

<script setup>
import StudioScene from './StudioScene.vue'
</script>

<style scoped>
.hero-stage { position: relative; aspect-ratio: 4 / 3; border-radius: 1.25rem; }
</style>
