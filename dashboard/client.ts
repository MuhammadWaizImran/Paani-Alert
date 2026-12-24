/** Headless adapter for the owner's Next.js client. Inject the current session, never the service key. */
import { io } from 'socket.io-client'
export type Status =
  | 'review'
  | 'retake'
  | 'rejected'
  | 'ready'
  | 'assigned'
  | 'on_site'
  | 'proof_review'
  | 'verified'
export type Fault =
  | 'leak'
  | 'no_flow'
  | 'broken_fixture'
  | 'drainage'
  | 'low_flow'
  | 'other'
  | 'unknown'
export type Member = {
  id: string
  name: string
  phone?: string | null
  active: boolean
  worker: boolean
  role: 'admin' | 'tech' | 'citizen'
}
export type Ticket = {
  id: string
  point: string | null
  lat: number
  lng: number
  accuracy: number
  created: string
  captured: string
  status: Status
  fault: Fault
  priority: number
  minutes: number
  tech: string | null
  arrived: string | null
  assigned: string | null
  deadline: string | null
  repaired: string | null
  verified: string | null
  lastGps: string | null
  gpsLat: number | null
  gpsLng: number | null
  gpsOff: boolean
  gpsWarnings: number
  misses: number
}
export type Detail = Ticket & {
  evidence: {
    id: string
    kind: 'before' | 'after'
    round: number
    created: string
  }[]
  history: {
    action: string
    actor: string
    created: string
    detail: Record<string, unknown>
  }[]
}
export type Alert = {
  id: string
  ticketId: string
  kind: string
  text: string
  created: string
  reply: string | null
}
export type Insights = {
  total: number
  open: number
  verified: number
  reopened: number
  failedTasks: number
  medianMinutes: number | null
  averageMinutes: number | null
  byStatus: Partial<Record<Status, number>>
  byFault: { fault: Fault; count: number; medianMinutes: number | null }[]
}
export type Triage = {
  decision: 'accept' | 'invalid' | 'uncertain'
  priority: 1 | 2 | 3
  minutes: number
  reason: string
  fault: Fault
}
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}
const path = (id: string) => '/reports/' + encodeURIComponent(id)
export class PaaniClient {
  constructor(
    private base: string,
    private token: () => Promise<string>,
  ) {}
  private async fetch(route: string, data?: unknown) {
    const res = await fetch(this.base + route, {
      method: data === undefined ? 'GET' : 'POST',
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + (await this.token()),
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      throw new ApiError(res.status, String(err.message || res.statusText))
    }
    return res
  }
  private async json<T>(route: string, body?: unknown): Promise<T> {
    return (await this.fetch(route, body)).json()
  }
  me = () => this.json<Pick<Member, 'id' | 'role'>>('/me')
  points = () =>
    this.json<{ id: string; name: string; lat: number; lng: number }[]>(
      '/points',
    )
  qr = async (code: string) =>
    (await this.fetch('/points/' + encodeURIComponent(code) + '/qr')).blob()
  reports = () => this.json<Ticket[]>('/reports')
  detail = (id: string) => this.json<Detail>(path(id))
  contact = (id: string) => this.json<Partial<Member>>(path(id) + '/contact')
  media = async (id: string) =>
    (await this.fetch('/media/' + encodeURIComponent(id))).blob()
  members = () => this.json<Member[]>('/members')
  setMember = (m: Member) => this.json<Member>('/members', m)
  triage = (id: string, data: Triage) =>
    this.json<Ticket>(path(id) + '/triage', data)
  assign = (id: string, tech: string, minutes?: number) =>
    this.json<Ticket>(path(id) + '/assign', { tech, minutes })
  verify = (id: string, approved: boolean, reason: string) =>
    this.json<Ticket>(path(id) + '/verify', { approved, reason })
  insights = () => this.json<Insights>('/insights')
  alerts = () => this.json<Alert[]>('/alerts')
  reply = (id: string, text: string, extraMinutes?: number) =>
    this.json<Alert>('/alerts/' + encodeURIComponent(id) + '/reply', {
      text,
      extraMinutes,
    })
  async overview() {
    const [tickets, members, stats, alerts] = await Promise.all([
      this.reports(),
      this.members(),
      this.insights(),
      this.alerts(),
    ])
    const busy = new Set(
      tickets
        .filter((t) =>
          ['assigned', 'on_site', 'proof_review'].includes(t.status),
        )
        .map((t) => t.tech),
    )
    const available = members.filter(
      (m) => m.role === 'tech' && m.active && !busy.has(m.id),
    )
    return { tickets, members, stats, alerts, available }
  }
  subscribe(refresh: () => void) {
    const socket = io(this.base, {
      auth: (cb) =>
        void this.token()
          .then((token) => cb({ token }))
          .catch(() => cb({})),
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    const trigger = () => {
      if (!timer)
        timer = setTimeout(() => {
          timer = undefined
          refresh()
        }, 300)
    }
    socket.on('connect', trigger).on('changed', trigger)
    const fallback = setInterval(trigger, 30000)
    return () => {
      clearTimeout(timer)
      clearInterval(fallback)
      socket.disconnect()
    }
  }
}
export function locationState(t: Ticket, now = Date.now()) {
  if (!['on_site', 'assigned'].includes(t.status)) return 'inactive'
  if (t.gpsOff) return 'disabled'
  if (!t.lastGps || now - Date.parse(t.lastGps) > 60000) return 'stale'
  return 'live'
}
