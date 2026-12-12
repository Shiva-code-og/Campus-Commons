import '/vendor/gsap.js'

const gsap = globalThis.gsap

export function enter(container) {
  gsap.fromTo(container, { opacity: .8 }, {
    opacity: 1, duration: .14, ease: 'power1.out', clearProps: 'opacity', overwrite: 'auto',
  })
}
