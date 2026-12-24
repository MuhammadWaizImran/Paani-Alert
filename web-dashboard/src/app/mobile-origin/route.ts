export const dynamic = 'force-dynamic'

export function GET() {
  const origin = process.env.PAANI_API_URL?.trim()
  const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  if (process.env.PAANI_DASHBOARD_CLOUD !== '1' ||
      !origin || !/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin)) {
    return new Response('Pilot unavailable', { status: 503, headers })
  }
  return new Response(origin, { headers })
}
