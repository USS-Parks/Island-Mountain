(function () {
  'use strict'

  const steps = document.querySelector('.credo-steps')
  if (!steps) return

  const cards = Array.from(steps.querySelectorAll('.credo-card'))
  const connectors = Array.from(steps.querySelectorAll('.credo-connector'))
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
  let frame = 0
  let current = -1

  function paint() {
    frame = 0
    const centers = cards.map(function (card) {
      const box = card.getBoundingClientRect()
      return box.top + box.height / 2
    })

    // Start the connector at the first card even when the whole sequence fits on screen.
    const readingLine = Math.min(window.innerHeight * .68, centers[0] + window.scrollY)

    let next = 0
    connectors.forEach(function (connector, index) {
      const distance = centers[index + 1] - centers[index]
      const progress = Math.max(0, Math.min(1, (readingLine - centers[index]) / distance))
      connector.style.setProperty('--credo-progress', String(progress))
      if (progress >= .55) next = index + 1
    })

    if (next !== current) {
      if (current !== -1) cards[current].removeAttribute('data-current')
      cards[next].setAttribute('data-current', '')
      current = next
    }
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(paint)
  }

  function updateMotion() {
    steps.classList.toggle('is-scroll-linked', motion.matches)
    if (motion.matches) {
      window.addEventListener('scroll', schedule, { passive: true })
      window.addEventListener('resize', schedule)
      schedule()
    } else {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      window.cancelAnimationFrame(frame)
      frame = 0
    }
  }

  motion.addEventListener('change', updateMotion)
  updateMotion()
})()
