import { useEffect, useState } from 'react'
import { formatCompact, useAnimatedNumber } from './analyticsChartUtils'

export type AnalyticsDonutSegment = {
  label: string
  value: number
  color: string
}

export default function AnalyticsDonutChart({ segments, total, centreLabel, ariaLabel }: {
  segments: AnalyticsDonutSegment[]
  total: number
  centreLabel: string
  ariaLabel: string
}) {
  const radius = 44
  const circumference = 2 * Math.PI * radius
  const visibleSegments = segments.filter((segment) => segment.value > 0)
  const [progress, setProgress] = useState(0)
  const animatedTotal = useAnimatedNumber(total, 1000)
  const segmentKey = visibleSegments.map((s) => `${s.label}:${s.value}`).join('|')

  useEffect(() => {
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const elapsed = Math.min((now - start) / 1000, 1)
      const eased = elapsed < 0.5
        ? 4 * elapsed * elapsed * elapsed
        : 1 - Math.pow(-2 * elapsed + 2, 3) / 2  // ease-in-out cubic
      setProgress(eased)
      if (elapsed < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [segmentKey])

  return (
    <div className="analytics-donut">
      <svg viewBox="0 0 120 120" role="img" aria-label={ariaLabel}>
        <circle className="analytics-donut-track" cx="60" cy="60" r={radius} />
        {visibleSegments.map((segment, index) => {
          const fraction = total > 0 ? segment.value / total : 0
          const length = fraction * circumference * progress
          const elapsed = visibleSegments
            .slice(0, index)
            .reduce((sum, previous) => sum + (total > 0 ? previous.value / total : 0), 0)
          const offset = -elapsed * circumference * progress
          return (
            <circle
              key={segment.label}
              className="analytics-donut-segment"
              cx="60"
              cy="60"
              r={radius}
              stroke={segment.color}
              strokeDasharray={length + ' ' + (circumference - length)}
              strokeDashoffset={offset}
              transform="rotate(-90 60 60)"
              style={{ opacity: Math.min(progress * 4, 1), transition: 'opacity 0.15s ease' }}
            >
              <title>{segment.label}: {segment.value}</title>
            </circle>
          )
        })}
        <text x="60" y="58" textAnchor="middle" className="analytics-donut-number">{formatCompact(animatedTotal)}</text>
        <text x="60" y="73" textAnchor="middle" className="analytics-donut-label">{centreLabel}</text>
      </svg>
    </div>
  )
}
