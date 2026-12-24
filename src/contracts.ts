import { z } from 'zod'
export const id = z.string().uuid()
export const fault = z.enum([
  'leak',
  'no_flow',
  'broken_fixture',
  'drainage',
  'low_flow',
  'other',
  'unknown',
])
export const location = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().positive().max(5000),
  captured: z.iso
    .datetime({ offset: true })
    .transform((s) => new Date(s))
    .refine((d) => d.getTime() <= Date.now() + 120000, 'Check device clock'),
})
export const picture = z
  .string()
  .min(12)
  .max(4200000)
  .regex(/^[A-Za-z0-9+/]+=*$/)
export const photos = z.array(picture).min(1).max(4)
export const report = location
  .extend({
    id,
    point: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,64}$/)
      .optional(),
    fault: fault.default('unknown'),
    photos,
  })
  .strict()
export const triage = z
  .object({
    decision: z.enum(['accept', 'invalid', 'uncertain']),
    fault,
    priority: z.int().min(1).max(3),
    minutes: z.int().min(5).max(1440).default(60),
    reason: z.string().trim().max(350).default(''),
  })
  .strict()
export const assignment = z.object({
  tech: id,
  minutes: z.int().min(5).max(1440).optional(),
})
const intervention = z.object({
  expectedVersion: z.int().nonnegative(),
  expectedTech: id,
  reason: z.string().trim().min(1).max(350),
})
export const reassign = intervention.extend(assignment.shape).strict()
export const confirmArrival = intervention.strict()
export const extendDeadline = intervention
  .extend({ extraMinutes: z.int().min(5).max(90) })
  .strict()
export const ping = z.discriminatedUnion('enabled', [
  location.extend({ enabled: z.literal(true) }),
  z.object({ enabled: z.literal(false), captured: location.shape.captured }).strict(),
])
export const evidence = z.object({
  photos,
  note: z.string().trim().max(350).default(''),
  submissionId: id.optional(),
  expectedVersion: z.int().nonnegative().optional(),
})
export const review = z.object({
  approved: z.boolean(),
  reason: z.string().trim().min(1).max(350),
  expectedVersion: z.int().nonnegative().optional(),
})
export const reply = z.object({
  text: z.string().trim().min(1).max(350),
  extraMinutes: z.int().min(5).max(90).optional(),
})
export const profile = z.object({
  id,
  role: z.enum(['citizen', 'tech', 'admin']),
  name: z.string().trim().min(1).max(80),
  phone: z
    .string()
    .regex(/^\+?[0-9]{7,15}$/)
    .nullable()
    .optional(),
  worker: z.boolean().default(false),
  active: z.boolean().default(true),
})
export type Actor = { id: string; role: string }
export const active = ['assigned', 'on_site', 'proof_review']
export const points = [
  { id: 'WP-001', name: 'Gulshan Block 7', lat: 24.9241, lng: 67.0941 },
  { id: 'WP-002', name: 'Nazimabad', lat: 24.9142, lng: 67.0353 },
  { id: 'WP-003', name: 'Saddar', lat: 24.8574, lng: 67.0269 },
]
export function distance(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) {
  const r = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) *
      Math.cos(b.lat * r) *
      Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return Math.round(12742000 * Math.asin(Math.sqrt(Math.min(h, 1))))
}
export function median(xs: number[]) {
  const a = xs.slice().sort((x, y) => x - y),
    i = Math.floor(a.length / 2)
  return a.length ? Math.round((a[i] + a[(a.length - 1) >> 1]) / 2) : null
}
