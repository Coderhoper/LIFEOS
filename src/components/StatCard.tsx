import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

type NumericPresentation = { prefix: string; number: number; suffix: string; decimals: number; grouping: boolean }

function parseNumericValue(value: ReactNode): NumericPresentation | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { prefix: '', number: value, suffix: '', decimals: 0, grouping: false }
  }
  if (typeof value !== 'string') return null
  const match = value.match(/^(\s*[^\d-]*)(-?\d[\d,]*(?:\.\d+)?)(.*)$/)
  if (!match) return null
  const number = Number(match[2].replaceAll(',', ''))
  if (!Number.isFinite(number)) return null
  return {
    prefix: match[1],
    number,
    suffix: match[3],
    decimals: match[2].split('.')[1]?.length ?? 0,
    grouping: match[2].includes(','),
  }
}

function AnimatedValue({ value, presentation }: { value: ReactNode; presentation: NumericPresentation }) {
  const [current, setCurrent] = useState(0)
  const animated = useRef(false)

  useEffect(() => {
    let frame = 0
    frame = requestAnimationFrame(() => {
      if (animated.current) {
        setCurrent(presentation.number)
        return
      }
      if (presentation.number === 0) return

      animated.current = true
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setCurrent(presentation.number)
        return
      }

      const startedAt = performance.now()
      const tick = (now: number) => {
        const progress = Math.min((now - startedAt) / 240, 1)
        const eased = 1 - (1 - progress) ** 3
        setCurrent(presentation.number * eased)
        if (progress < 1) frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [presentation])

  const formatted = current.toLocaleString('en-US', {
    useGrouping: presentation.grouping,
    minimumFractionDigits: presentation.decimals,
    maximumFractionDigits: presentation.decimals,
  })

  return <span aria-label={String(value)}>{presentation.prefix}{formatted}{presentation.suffix}</span>
}

export function StatCard({ label, value, note, icon }: { label: string; value: ReactNode; note?: string; icon?: ReactNode }) {
  const presentation = useMemo(() => parseNumericValue(value), [value])
  return <section className="stat-card"><div className="stat-label">{label}{icon}</div><strong className="stat-value">{presentation ? <AnimatedValue value={value} presentation={presentation} /> : value}</strong>{note && <span>{note}</span>}</section>
}
