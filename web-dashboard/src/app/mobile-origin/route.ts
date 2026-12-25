import {voiceOrigin} from '@/server'
export const dynamic = 'force-dynamic'

export async function GET() {
  const origin = await voiceOrigin()
  const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
  if (process.env.PAANI_DASHBOARD_CLOUD !== '1' ||
      !origin || !(origin==='https://paani-alert-api-karachi.vercel.app' || /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin))) {
    return new Response('Pilot unavailable', { status: 503, headers })
  }
  return new Response(origin, { headers })
}
