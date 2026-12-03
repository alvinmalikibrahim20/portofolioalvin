// Studio scenes use the same story timeline on pointer and touch devices.
import { onMounted, onBeforeUnmount } from 'vue'

const rupiah = new Intl.NumberFormat('id-ID')
const formatRupiah = (amount) => 'Rp ' + rupiah.format(amount)
const readings = new Intl.NumberFormat('en-US')
const bids = [
  [0, 120000000], [0.45, 124000000], [1.05, 128500000],
  [1.7, 131000000], [2.4, 135000000],
]

export function useSceneStory(root, kind) {
  let cleanup
  let disposed = false
  onMounted(async () => {
    const { default: gsap } = await import('gsap')
    if (disposed) return
    const el = root.value
    const counter = el.querySelector('.price, .count')
    const stamp = el.querySelector('.stamp')
    const steps = [...el.querySelectorAll('[data-at]')]
    const history = [...el.querySelectorAll('.history li')].reverse()
    const finalText = counter.textContent
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const timeline = gsap.timeline({ paused: true })
      const opening = kind === 'finance' ? 24 : 0
      const state = { value: opening }
      const reset = () => {
        counter.textContent = kind === 'auction' ? formatRupiah(bids[0][1]) : String(opening)
        steps.forEach(step => step.classList.remove('done'))
        stamp.classList.remove('is-on')
        history.forEach(row => { row.style.opacity = '0' })
      }
      reset()
      if (kind === 'auction') {
        bids.forEach(([time, amount], index) => {
          timeline.call(() => {
            counter.textContent = formatRupiah(amount)
            if (index >= 2) history[index - 2].style.opacity = '1'
          }, null, time)
        })
      } else {
        timeline.to(state, {
          value: kind === 'finance' ? 0 : 1248, duration: 2.5, ease: 'power1.inOut',
          onUpdate: () => { counter.textContent = readings.format(Math.round(state.value)) },
        }, 0)
        steps.forEach(step => timeline.call(() => step.classList.add('done'), null, Number(step.dataset.at) * 2.7))
      }
      timeline.call(() => stamp.classList.add('is-on'), null, 2.85)
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) timeline.play()
        else { timeline.pause(0, true); reset() }
      }, { threshold: 0.12 })
      observer.observe(el)
      return () => {
        observer.disconnect()
        timeline.kill()
        steps.forEach(step => step.classList.add('done'))
        history.forEach(row => row.style.removeProperty('opacity'))
        stamp.classList.add('is-on')
        counter.textContent = finalText
      }
    })
    cleanup = () => media.revert()
  })
  onBeforeUnmount(() => { disposed = true; cleanup?.() })
}
