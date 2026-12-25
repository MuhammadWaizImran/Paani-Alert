import { randomUUID } from 'node:crypto'
import type { Server } from 'node:http'
import { WebSocket, WebSocketServer } from 'ws'
import { z } from 'zod'
import { active, type Actor } from './contracts'
import { Store, local } from './store'
import { onSessionEnd } from './owner'

// Browser uses a single-use pass so the HttpOnly owner token stays server-side.
const passes = new Map<string,{token:string,expires:number}>()
export function callPass(token:string) {
  const pass = 'call.'+randomUUID()
  passes.set(pass,{token,expires:Date.now()+30000})
  setTimeout(()=>passes.delete(pass),30000).unref()
  return {pass}
}
function resolvePass(value:string) {
  if(!value.startsWith('call.'))return value
  const p=passes.get(value)
  passes.delete(value)
  if(!p || p.expires<=Date.now()) throw Error('Expired pass')
  return p.token
}

type Peer = {
  ws: WebSocket
  actor: Actor
  token: string
  call?: Call
  dialAfter: number
  expires: number
  refreshAt: number
}
type Call = {
  id: string
  ticketId: string
  assigned: number
  from: Peer
  to: Peer
  accepted: boolean
  until: number
  checked: number
  verifying: boolean
}
const auth = z
  .object({ type: z.literal('auth'), token: z.string().min(1).max(6000) })
  .strict()
const control = z.discriminatedUnion('type', [
  z.object({ type: z.literal('dial'), ticketId: z.uuid() }).strict(),
  z.object({ type: z.literal('accept'), id: z.uuid() }).strict(),
  z.object({ type: z.literal('end'), id: z.uuid() }).strict(),
])
function send(ws: WebSocket, type: string, extra = {}) {
  if (ws.readyState === WebSocket.OPEN)
    ws.send(JSON.stringify({ type, ...extra }))
}
function current(c: Call) {
  return c.from.call === c && c.to.call === c
}
function end(c: Call, reason: string) {
  if (!current(c)) return
  for (const p of [c.from, c.to]) {
    p.call = undefined
    send(p.ws, 'ended', { id: c.id, reason })
  }
}

// One process, foreground clients. Binary packets are live microphone PCM, never written to storage.
export function calls(server: Server, db: Store, origin: string) {
  const hub = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false,
  })
  const peers = new Map<string, Peer>()
  server.on('upgrade', (req, socket, head) => {
    if (req.url?.startsWith('/socket.io/')) return
    if (
      req.url !== '/calls' ||
      (req.headers.origin && req.headers.origin !== origin &&
       !(server.address() && typeof server.address()==='object' && (server.address() as import('net').AddressInfo).address==='127.0.0.1' &&
         /^http:\/\/(localhost|127\.0\.0\.1):3010$/.test(req.headers.origin))) ||
      hub.clients.size >= 100
    ) {
      socket.destroy()
      return
    }
    hub.handleUpgrade(req, socket, head, (ws) =>
      hub.emit('connection', ws, req),
    )
  })
  async function valid(c: Call, reauth = false) {
    const tech = c.from.actor.role === 'tech' ? c.from : c.to
    const owner = tech === c.from ? c.to : c.from
    if (reauth || Math.min(tech.refreshAt, owner.refreshAt) <= Date.now()) {
      const users = await Promise.all(
        [tech, owner].map((p) => db.auth(p.token)),
      )
      if (
        users[0].id !== tech.actor.id ||
        users[0].role !== 'tech' ||
        users[1].id !== owner.actor.id ||
        users[1].role !== 'admin'
      )
        return false
      tech.refreshAt = owner.refreshAt = Date.now() + 60000
    }
    const t = await db.ticket.findUnique({
      where: { id: c.ticketId },
      select: { tech: true, status: true, assigned: true },
    })
    return (
      t?.tech === tech.actor.id &&
      active.includes(t.status) &&
      t.assigned?.getTime() === c.assigned
    )
  }
  async function processControl(p: Peer, raw: unknown) {
    const msg = control.parse(raw)
    if (msg.type === 'dial') {
      if (p.call || p.dialAfter > Date.now()) return send(p.ws, 'unavailable')
      p.dialAfter = Date.now() + 5000
      const t = await db.ticket.findUnique({
        where: { id: msg.ticketId },
        select: { tech: true, status: true, assigned: true },
      })
      if (
        !t?.tech ||
        !t.assigned ||
        !active.includes(t.status) ||
        (p.actor.role === 'tech' && p.actor.id !== t.tech)
      )
        return send(p.ws, 'unavailable')
      const to =
        p.actor.role === 'admin'
          ? peers.get(t.tech)
          : [...peers.values()].find((q) => q.actor.role === 'admin')
      if (
        !to ||
        to === p ||
        to.call ||
        p.call ||
        to.ws.readyState !== 1 ||
        p.ws.readyState !== 1
      )
        return send(p.ws, 'unavailable')
      const c: Call = {
        id: randomUUID(),
        ticketId: msg.ticketId,
        from: p,
        to,
        assigned: +t.assigned,
        accepted: false,
        until: Date.now() + 30000,
        checked: Date.now(),
        verifying: false,
      }
      p.call = to.call = c
      try {
        if (!(await valid(c, true))) return end(c, 'unavailable')
      } catch {
        return end(c, 'unavailable')
      }
      if (!current(c)) return
      const ref = { id: c.id, ticketId: c.ticketId }
      send(p.ws, 'ringing', ref)
      send(to.ws, 'incoming', ref)
      return
    }
    const c = p.call
    if (!c || c.id !== msg.id) return send(p.ws, 'unavailable')
    if (msg.type === 'end')
      return end(
        c,
        c.accepted ? 'hangup' : p === c.to ? 'declined' : 'cancelled',
      )
    if (c.to !== p || c.accepted) return
    if (!(await valid(c, true)) || c.until <= Date.now())
      return end(c, 'unavailable')
    if (!current(c)) return
    c.accepted = true
    c.checked = Date.now()
    c.until = Date.now() + 15 * 60 * 1000
    for (const q of [p, c.from])
      send(q.ws, 'connected', { id: c.id, ticketId: c.ticketId })
  }
  hub.on('connection', (ws) => {
    let peer: Peer | undefined
    let cleanup: (() => void) | undefined
    const timeout = setTimeout(() => ws.terminate(), 12000)
    let pending = false,
      windowStart = Date.now(),
      packets = 0,
      commands = 0
    ws.on('error', () => ws.terminate())
    ws.on('pong', () => {
      if (peer) peer.expires = Date.now() + 45000
    })
    ws.on('close', () => {
      clearTimeout(timeout)
      cleanup?.()
      if (peer?.call) end(peer.call, 'disconnected')
      if (peer && peers.get(peer.actor.id) === peer) peers.delete(peer.actor.id)
    })
    ws.on('message', async (data, binary) => {
      if (Date.now() - windowStart >= 1000) {
        packets = commands = 0
        windowStart = Date.now()
      }
      if (binary) {
        const c = peer?.call
        if (++packets > 85 || !Buffer.isBuffer(data) || data.length !== 640)
          return ws.terminate()
        if (
          !c?.accepted ||
          Date.now() >= c.until ||
          Date.now() - c.checked > 8500
        )
          return
        const dst = (c.from === peer ? c.to : c.from).ws
        if (dst.readyState === 1 && dst.bufferedAmount < 640 * 10)
          dst.send(data, { binary: true })
        return
      }
      if (pending || ++commands > 8) return ws.close(1008)
      pending = true
      try {
        const msg = JSON.parse(data.toString())
        if (peer) return await processControl(peer, msg)
        const token = resolvePass(auth.parse(msg).token)
        const actor = await db.auth(token)
        if (ws.readyState !== 1) return
        if (!['admin', 'tech'].includes(actor.role)) return ws.close(1008)
        const old = peers.get(actor.id)
        if (old?.call) return ws.close(1008)
        old?.ws.close(1000)
        peer = {
          ws,
          actor,
          token,
          dialAfter: 0,
          expires: Date.now() + 45000,
          refreshAt: Date.now() + 60000,
        }
        peers.set(actor.id, peer)
        if (local) cleanup = onSessionEnd(token, () => ws.terminate())
        clearTimeout(timeout)
        send(ws, 'ready')
      } catch {
        ws.close(1008)
      } finally {
        pending = false
      }
    })
  })
  let ping = Date.now()
  function check(force = false) {
    const now = Date.now()
    for (const p of peers.values()) {
      if (now >= p.expires) {
        p.ws.terminate()
        continue
      }
      if (now - ping >= 15000) p.ws.ping()
      const c = p.call
      if (!c || c.from !== p) continue
      if (now >= c.until) {
        end(c, 'timeout')
        continue
      }
      if (c.verifying || (!force && now - c.checked < 4000)) continue
      c.verifying = true
      void valid(c)
        .then((ok) => {
          if (!ok) end(c, 'assignment_changed')
          else c.checked = now
        })
        .catch(() => end(c, 'unavailable'))
        .finally(() => {
          c.verifying = false
        })
    }
    if (now - ping >= 15000) ping = now
  }
  const timer = setInterval(check, 1000)
  timer.unref()
  server.once('close', () => {
    clearInterval(timer)
    for (const ws of hub.clients) ws.terminate()
    hub.close()
  })
  return {
    listeners: () => [...peers.values()].filter(p=>!p.call&&p.ws.readyState===WebSocket.OPEN).map(p=>p.actor.id),
    check: () => check(true),
    prompt: (uid: string, alertId: string) => {
      const peer = peers.get(uid)
      if (peer && peer.refreshAt > Date.now())
        send(peer.ws, 'prompt', { alertId })
      else if (peer)
        void db
          .auth(peer.token)
          .then((actor) => {
            if (actor.id !== uid || actor.role !== peer.actor.role) {
              peer.ws.terminate()
              return
            }
            peer.refreshAt = Date.now() + 60000
            send(peer.ws, 'prompt', { alertId })
          })
          .catch(() => peer.ws.terminate())
    },
  }
}
