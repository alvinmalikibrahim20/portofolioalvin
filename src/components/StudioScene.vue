<template>
  <div ref="stage" class="studio-scene">
    <img
      ref="photo"
      :src="src"
      :alt="alt"
      :width="width"
      :height="height"
      :loading="hero ? 'eager' : 'lazy'"
      decoding="async"
    />
    <div
      v-if="layered"
      class="layers"
      aria-hidden="true"
      :style="{ backgroundImage: 'url(' + (rig.plate || src) + ')' }"
    >
      <div v-for="part in rig.parts" :key="part.name" class="part" :style="partStyle(part)"></div>
    </div>
    <canvas ref="surface" aria-hidden="true"></canvas>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { rigs, poses } from '../studio-rig.js'

const props = defineProps({
  src: String,
  alt: String,
  scene: String,
  width: Number,
  height: Number,
  hero: Boolean,
})
const rig = rigs[props.scene]
const stage = ref(),
  photo = ref(),
  surface = ref(),
  layered = ref(false)
function partStyle(part) {
  const percent = ([x, y]) => (100 * x) / rig.width + '% ' + (100 * y) / rig.height + '%'
  return {
    backgroundImage: 'url(' + props.src + ')',
    clipPath: 'polygon(' + part.outline.map(percent).join(',') + ')',
    transformOrigin: percent(part.pivot),
  }
}

let cleanup
onMounted(() => {
  const el = stage.value,
    target = el.parentElement
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let view,
    loading = false,
    disposed = false,
    visible = false,
    frame = 0,
    previous = 0
  let time = 0,
    storyStart = 0,
    pointerX = 0,
    easedX = 0,
    parts = []
  async function load() {
    if (loading || disposed) return
    loading = true
    try {
      const plate = rig.plate ? new Image() : photo.value
      if (rig.plate) plate.src = rig.plate
      await Promise.all([photo.value.decode(), plate.decode()])
      if (disposed) return
      // CSS 3D articulation is also available while the GPU module is loading.
      layered.value = true
      const context = surface.value.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' })
      if (!context) return
      const { createModelView } = await import('../studio-model.js')
      if (!disposed) view = createModelView(surface.value, context, rig, photo.value, plate)
    } catch {
      /* A decoded stage plays with CSS transforms if WebGL is unavailable. */
    }
  }
  function draw(now) {
    const dt = Math.min((now - previous) / 1000, 0.08)
    previous = now
    time += dt
    const box = el.getBoundingClientRect()
    easedX += (pointerX - easedX) * (1 - Math.exp(-5 * dt))
    const scroll = clampSigned((innerHeight - box.height - 2 * box.top) / (innerHeight + box.height))
    const pose = poses(props.scene, time, easedX, scroll, time - storyStart)
    if (view) view.draw(pose, box.width, box.height)
    if (layered.value && !surface.value.classList.contains('ready')) {
      if (!parts.length) parts = [...el.querySelectorAll('.part')]
      pose.forEach(([dx, dy, dz, rx, ry, rz, scale], i) => {
        const unit = box.width / rig.width
        if (parts[i])
          parts[i].style.transform =
            `perspective(${box.width * 2}px) translate3d(${dx * unit}px,${dy * unit}px,${dz * unit}px) rotateZ(${rz}rad) rotateY(${ry}rad) rotateX(${rx}rad) scale(${scale})`
      })
    }
    frame = requestAnimationFrame(draw)
  }
  function sync() {
    cancelAnimationFrame(frame)
    if (!visible || motion.matches || document.hidden) return
    load()
    previous = performance.now()
    frame = requestAnimationFrame(draw)
  }
  const observer = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting
      if (visible) storyStart = time
      sync()
    },
    { threshold: 0.12 },
  )
  const move = (e) => {
    if (e.pointerType !== 'touch') {
      const rect = el.getBoundingClientRect()
      pointerX = clampSigned((2 * (e.clientX - rect.left)) / rect.width - 1)
    }
  }
  const leave = () => {
    pointerX = 0
  }
  observer.observe(el)
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerleave', leave)
  motion.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  cleanup = () => {
    disposed = true
    observer.disconnect()
    cancelAnimationFrame(frame)
    view?.dispose()
    target.removeEventListener('pointermove', move)
    target.removeEventListener('pointerleave', leave)
    motion.removeEventListener('change', sync)
    document.removeEventListener('visibilitychange', sync)
  }
})
function clampSigned(n) {
  return Math.max(-1, Math.min(1, n))
}
onBeforeUnmount(() => cleanup?.())
</script>

<style scoped>
.studio-scene,
img,
canvas,
.layers,
.part {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.studio-scene {
  overflow: hidden;
  border-radius: inherit;
}
img {
  display: block;
  object-fit: cover;
}
canvas {
  opacity: 0;
  pointer-events: none;
}
canvas.ready {
  opacity: 1;
}
.studio-scene:has(canvas.ready) .layers {
  visibility: hidden;
}
.layers,
.part {
  background-size: 100% 100%;
  background-repeat: no-repeat;
}
@media (prefers-reduced-motion: reduce) {
  canvas,
  .layers {
    display: none;
  }
}
</style>
