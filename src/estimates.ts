import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { median } from './contracts'

export function durationFromHistory(
  rows: { arrived: Date | null; repaired: Date | null }[],
) {
  const times = rows.flatMap(({ arrived, repaired }) => {
    if (!arrived || !repaired) return []
    const value = (+repaired - +arrived) / 60000
    return value >= 5 && value <= 1440 ? [value] : []
  })
  return times.length >= 3 ? median(times) : null
}

const scope = {
  leak: ['replacement', 45],
  broken_fixture: ['replacement', 45],
  low_flow: ['cleaning', 20],
  no_flow: ['diagnosis', 60],
  drainage: ['clearance', 90],
} as const

const plan = z.object({
  model: z.literal('Qwen3-1.7B'),
  mode: z.literal('kaggle-batch'),
  method: z.literal('scope_allowance').optional(),
  classes: z.record(z.string(), z.string()).optional(),
  minutes: z.record(
    z.enum(['leak', 'no_flow', 'drainage', 'broken_fixture', 'low_flow']),
    z.int().min(5).max(1440),
  ),
})

// A batch run is advisory. Uniform predictions are uninformative for dispatch.
export function inspectEstimates(data: unknown) {
  const p = plan.safeParse(data)
  if (!p.success) return { status: 'missing_or_invalid' as const }
  if (new Set(Object.values(p.data.minutes)).size < 2)
    return { status: 'uniform_output' as const }
  if (p.data.method || p.data.classes) {
    for (const key of Object.keys(scope) as (keyof typeof scope)[]) {
      const [name, minutes] = scope[key]
      if (
        p.data.method !== 'scope_allowance' ||
        p.data.classes?.[key] !== name ||
        p.data.minutes[key] !== minutes
      )
        return { status: 'mismatched_scope' as const }
    }
  }
  return { status: 'available' as const, minutes: p.data.minutes }
}
export function batchEstimates() {
  try {
    return inspectEstimates(
      JSON.parse(
        readFileSync(
          process.env.NODE_ENV === 'production'
            ? 'ai/approved.json'
            : '.local/estimates/estimates.json',
          'utf8',
        ),
      ),
    )
  } catch {
    return inspectEstimates(null)
  }
}
