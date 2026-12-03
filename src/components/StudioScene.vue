<template>
  <div ref="stage" class="studio-scene" :class="{ visible }">
    <div class="camera">
      <img ref="photo" :src="src" :alt="alt" :width="width" :height="height" :loading="hero ? 'eager' : 'lazy'" decoding="async" />
      <canvas ref="surface" aria-hidden="true"></canvas>
      <span :class="['activity', scene]" aria-hidden="true"></span>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { createDepthView } from '../studio-depth.js'

const props = defineProps({
  src: String, alt: String, scene: String, width: Number, height: Number, hero: Boolean,
})
const stage = ref(), photo = ref(), surface = ref(), visible = ref(false)
let cleanup
onMounted(() => {
  const el = stage.value
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let view, loading = false, disposed = false, frame = 0, pointerX = 0, pointerY = 0
  let x = 0, y = 0, previous = 0, time = 0
  async function load() {
    if (loading || view) return
    loading = true
    try {
      const depth = new Image()
      depth.src = '/images/depth/' + props.scene + '.png'
      await Promise.all([depth.decode(), photo.value.decode()])
      if (disposed) return
      if (motion.matches) { loading = false; return }
      view = createDepthView(surface.value, photo.value, depth)
    } catch { /* The studio camera also works with the HTML image. */ }
  }
  function draw(now) {
    const dt = Math.min((now - previous) / 1000, 0.05)
    previous = now
    time += dt
    const box = el.getBoundingClientRect()
    const scroll = Math.min(1, Math.max(-1, (innerHeight - 2 * box.top - box.height) / (innerHeight + box.height)))
    const ease = 1 - Math.exp(-5 * dt)
    x += (0.62 * Math.sin(time * 0.72) + pointerX * 0.65 - x) * ease
    y += (0.26 * Math.sin(time * 0.88) + scroll * 0.8 + pointerY * 0.45 - y) * ease
    el.style.setProperty('--camera-x', x.toFixed(3))
    el.style.setProperty('--camera-y', y.toFixed(3))
    view?.draw(x, y, box.width, box.height)
    frame = requestAnimationFrame(draw)
  }
  function sync() {
    cancelAnimationFrame(frame)
    if (!visible.value || motion.matches || document.hidden) return
    load()
    previous = performance.now()
    frame = requestAnimationFrame(draw)
  }
  const pointer = (event) => {
    if (event.pointerType === 'touch') return
    const box = el.getBoundingClientRect()
    pointerX = 2 * (event.clientX - box.left) / box.width - 1
    pointerY = 2 * (event.clientY - box.top) / box.height - 1
  }
  const reset = () => { pointerX = pointerY = 0 }
  const io = new IntersectionObserver(([entry]) => { visible.value = entry.isIntersecting; sync() })
  io.observe(el)
  // The transparent story overlay is a sibling of this layer.
  const target = el.parentElement
  target.addEventListener('pointermove', pointer)
  target.addEventListener('pointerleave', reset)
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  cleanup = () => {
    disposed = true
    io.disconnect()
    cancelAnimationFrame(frame)
    view?.dispose()
    motion.removeEventListener('change', sync)
    document.removeEventListener('visibilitychange', sync)
    target.removeEventListener('pointermove', pointer)
    target.removeEventListener('pointerleave', reset)
  }
})
onBeforeUnmount(() => cleanup?.())
</script>

<style scoped>
.studio-scene, .camera, img, canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.studio-scene { overflow: hidden; border-radius: inherit; }
img { display: block; object-fit: cover; }
canvas { opacity: 0; pointer-events: none; }
canvas.ready { opacity: 1; }
@media (prefers-reduced-motion: no-preference) {
  .visible .camera { transform: scale(1.055) translate(calc(var(--camera-x, 0) * 1.25%), calc(var(--camera-y, 0) * 1.25%)); }
}
/* Local light cues are anchored to the photographed hardware. */
.activity { display: none; position: absolute; pointer-events: none; }
@media (prefers-reduced-motion: no-preference) {
  .visible .activity { display: block; }
  .visible .camera img { animation: photographic-pan 7s ease-in-out infinite alternate; }
  .visible .camera:has(canvas.ready) img { animation: none; }
  .hero, .auction {
    inset: 0; background: linear-gradient(112deg, transparent 40%, rgb(255 255 255 / .33) 50%, transparent 60%);
    background-size: 260% 100%; animation: reflection 5.5s ease-in-out infinite;
  }
  .hero { clip-path: polygon(25.7% 20.5%, 72.1% 21.3%, 69.6% 64.4%, 21.1% 62.3%); }
  .auction { clip-path: polygon(20.5% 48%, 28% 42.5%, 45% 39%, 51% 41%, 49% 45%, 32% 49%, 22% 51%); }
  .finance { left: 87.6%; top: 45%; width: .65%; aspect-ratio: 1; border-radius: 50%; background: #b9ff88; box-shadow: 0 0 8px 3px #92e571; animation: status 2.4s ease-in-out infinite; }
  .robotics { left: 28%; top: 73%; width: 20%; height: 11%; transform-origin: 50% 0; clip-path: polygon(13% 0, 100% 40%, 89% 100%, 0 51%); background: linear-gradient(15deg, transparent 10%, rgb(255 121 46 / .5) 48%, transparent 78%); animation: sense 1.9s ease-in-out infinite; }
}
@keyframes photographic-pan { from { transform: scale(1); } to { transform: scale(1.045) translateX(-.7%); } }
@keyframes reflection { 0%, 15% { background-position: 100% 0; } 75%, 100% { background-position: 0 0; } }
@keyframes status { 0%, 65%, 100% { opacity: .1; } 35%, 80% { opacity: .9; } }
@keyframes sense { 0%, 100% { opacity: .1; transform: scaleY(.32); } 50% { opacity: .9; transform: scaleY(1); } }
@media (prefers-reduced-motion: reduce) { canvas { display: none; } }
</style>
