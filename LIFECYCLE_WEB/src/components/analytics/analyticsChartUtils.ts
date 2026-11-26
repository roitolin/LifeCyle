import { useEffect, useRef, useState } from 'react'

export function useAnimatedNumber(target: number, duration = 800) {
  const [display, setDisplay] = useState(target)
  const prevRef = useRef(target)
  const rafRef = useRef(0)

  useEffect(() => {
    const from = prevRef.current
    prevRef.current = target
    if (from === target) return

    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)   // ease-out cubic
      setDisplay(Math.round(from + (target - from) * eased))
      if (progress < 1) rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [target, duration])

  return display
}

export function formatCompact(value: number) {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

export function lineCoordinates(values: number[], maxValue: number) {
  const width = 720
  const height = 190
  const left = 22
  const top = 16
  const usableWidth = width - left * 2
  const usableHeight = height - top * 2
  return values.map((value, index) => {
    const x = left + (values.length <= 1 ? usableWidth / 2 : (index / (values.length - 1)) * usableWidth)
    const y = top + usableHeight - (value / Math.max(maxValue, 1)) * usableHeight
    return { x, y, value }
  })
}
