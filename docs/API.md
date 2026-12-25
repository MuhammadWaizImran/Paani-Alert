# Paani Alert | Client contract

Base URL http://127.0.0.1:3100. Local desktop Next.js uses http://localhost:3000 as the default allowed origin. For USB Android use `adb reverse tcp:3100 tcp:3100`. This does not publish the app or server. No /api prefix. Pass `Authorization: Bearer <access token>` except for health. The server accepts JSON. Standard GET success 200 and POST success 201. API errors have statusCode and message. 400 means check input, 401 sign in, 403 forbidden, 404 missing or hidden, 409 refresh before retry, 429 slow down. Only retry idempotent operations blindly.

## Staff voice and worker alerts

Use the [staff call client guide](STAFF-CALLS.md) for the foreground /calls WebSocket, accept and decline controls, audio permissions and alertId handling. Use /alerts/{id}/prompt for the worker reminder, then fetch authorized ticket details. Live staff calls require both clients connected. There is no automatic microphone activation.

## Sessions

Local demo tokens in `.local/local.json` are laptop-only. Keys are citizen, citizen2, admin, tech and tech2. Supply one token to the test client at runtime. Never copy the file into a client bundle. Production clients use Supabase Auth sign-up/login and send the current access token. A new authenticated identity starts as citizen. An administrator promotes a registered identity. Root administrator must be provisioned via a privileged database connection.

## Endpoints

The database enforces at most one admin. For the local owner, run `npm.cmd run owner:code` on the host. Exchange the private 10-minute code once using POST /owner/exchange with JSON `{"code":"..."}` and no bearer header. The returned token is valid for eight hours or until logout, another successful exchange, or an API restart. POST /owner/logout with the local bearer to end that session. Do not embed a local demo token, issue a code from the website or expose the CLI in a web route. Use the verified Supabase owner's UUID in SUPABASE_ADMIN_ID for cloud mode. Cloud sign-out belongs to the Supabase client.

The two worker endpoints are admin-only. GET /workers returns `{waiting, enabled, workers, eligible}`. Each worker has a stable techId, name, state, ticketId and deadline. States are idle, travelling, repairing, awaiting_review and escalated. Each eligible entry has a techId and name. POST /workers/:id takes only `{"enabled":true}` or `{"enabled":false}` for an active technician. Repeat requests are safe. Enabling permits automatic dispatch. Disabling removes the worker from future automatic dispatch and leaves the current repair assigned. Refresh GET /workers after a change. Keep technician IDs stable across animation and navigation.

| Method | Path | Body or result |
|---|---|---|
| GET | /health | service and mode |
| GET | /push/key | Public VAPID key on the hosted project |
| POST | /push/link | Authenticated. Returns a one-use pairing code valid for three minutes. |
| POST | /push/subscribe | A pairing code and the browser subscription. Never put an authorization token in a URL. |
| POST | /push/unsubscribe | Exact browser subscription, including the endpoint and keys |
| POST | /internal/tick | Hosted scheduled worker only. Requires a separate Vault credential. |
| GET | /me | id and role (admin, citizen, tech) |
| GET | /operations/attention | Admin. {total, escalated, items}. One row per ticket needing assignment, review or an escalation decision |
| GET | /operations/status | Admin. {mode, jobs, configuration}. Local settings and queue health only. No secrets or external connectivity claims |
| GET | /points | Seeded pilot points with id, code, name, lat and lng. The code matches the id. |
| GET | /points/WP-001/qr | PNG encoding paani://point/WP-001 |
| POST | /reports | Citizen body below. Identical retries return the existing ticket. An ID reused with a changed capture returns 409 |
| GET | /reports | Role-scoped records. Newest first |
| GET | /reports/:id | Detail with evidence[] and history[] |
| GET | /media/:id | Authorized image/webp bytes. Use evidence ID |
| POST | /reports/:id/triage | Admin. {decision: accept/invalid/uncertain, fault, priority: 1..3, minutes: 5..1440, reason} |
| POST | /reports/:id/retake | Citizen. {photos, note?, submissionId?, expectedVersion?} once, after retake request |
| GET | /members | Admin. Team roster including worker and available flags. Only active technicians without assigned, on_site or proof_review work are available. The server rechecks during assignment. |
| POST | /members | Admin. {id, role: tech/citizen, name, phone?, worker, active}. No administrator grants |
| POST | /reports/:id/assign | Admin. {tech: UUID, minutes?} |
| POST | /reports/:id/reassign | Admin. {expectedVersion, expectedTech, tech, minutes?, reason}. Move an assigned or on-site job to a different available technician |
| POST | /reports/:id/confirm-arrival | Admin. {expectedVersion, expectedTech, reason}. Confirm a nearby technician with a fresh position |
| POST | /reports/:id/extend-deadline | Admin. {expectedVersion, expectedTech, extraMinutes, reason}. Grant 5–90 minutes on a deadline escalation |
| GET | /reports/:id/contact | Admin. Assigned technician contact |
| POST | /reports/:id/location | Technician. {enabled:true,lat,lng,accuracy,captured} or {enabled:false,captured} |
| POST | /reports/:id/proof | Assigned on-site technician. {photos, note?, submissionId?, expectedVersion?} |
| POST | /reports/:id/verify | Admin. {approved:boolean,reason:string,expectedVersion?}. Send the version of the photos being compared |
| POST | /reports/:id/reopen | Owner. {} after verified |
| GET | /insights | Admin. Counts, per-fault breakdown, average and median minutes, reopened events, failed tasks |
| GET | /alerts | Current user's latest alerts first. reportId matches ticketId. acknowledged is true once a reply is saved. |
| GET | /alerts/:id/prompt | Recipient only. Recheck a worker reminder before showing or replaying it. Returns {active:false} or {active:true,id,ticketId,kind,text,canRequestTime,deadline}. A different recipient receives 404. |
| POST | /devices | {token: FCM registration token, enabled: boolean}. Register on login or refresh and disable before logout |
| POST | /alerts/:id/reply | {text,extraMinutes?}. Extra minutes only for the current overdue warning, 5..90 from warning time |

~~~json
{
  "id":"7abc1eed-f35e-44a0-9fae-8e759d0ec362",
  "point":"WP-001",
  "lat":24.9241,
  "lng":67.0941,
  "accuracy":12,
  "captured":"2026-12-24T15:02:30.000Z",
  "fault":"unknown",
  "photos":["REPLACE_WITH_RAW_BASE64_JPEG"]
}
~~~

Use a fresh UUID per incident. Omit point for a street report. Optional fault defaults to unknown. Categories are leak, no_flow, broken_fixture, drainage, low_flow, other and unknown. One to four JPEG, PNG or WebP images as raw base64 without a prefix. Cap each at 4,200,000 encoded characters and 24 megapixels. Aim for less than 2 MB each. Location accuracy is metres. Supply ISO 8601 timestamps with zone. Never upload a fresh GPS fix in place of offline capture data.

Persist a new submissionId (UUID) per retake or proof capture and reuse it with the same bytes, photo order, note and expectedVersion on retries. The response to an exact replay contains the current ticket, even if its state has since changed. A different payload under an existing ID, a legacy ticket without a matching upload receipt, or a stale version can return 409. Keep local evidence until the conflict is resolved.

## Admin intervention

For Gemini analysis, inspect the authorized report history. A classification event has `detail.source === "gemini"` and includes model, round, decision, fault, priority and reason. Use the latest relevant round. For repair comparison use the `proof_suggestion` event with the current round. A suggestion of accept is advisory while the ticket remains in proof_review. The admin still needs to compare the images and submit a verification decision. A manual review event without a model source is not an AI verdict. Do not show a made-up confidence score or expose an API key in the client.

Attention items include ticketId, version, point, status, priority, created, fault, reasons, tech, contact, misses, gpsWarnings and lastReply. Reasons are gps_escalated, deadline_escalated, proof_review, review and dispatch. Show both escalation reasons on one ticket. Escalations come first, then priority descending and oldest receipt first. Contact and the latest technician reply for the current assignment are included only on escalated rows. A stale position alone never triggers an escalation.

For a handover, set expectedTech and expectedVersion from the reviewed ticket. Select an idle technician and provide a reason of 1 to 350 characters. Reassignment clears the former technician's coordinates, deadline, reminders and access to that ticket. The new technician starts in assigned. The original report, evidence and history stay intact.

### Give an escalated job more time

When an attention item contains `deadline_escalated`, an administrator can keep the current assignment and grant more time. Send `POST /reports/:id/extend-deadline` with the technician UUID and version from that item. Replace the sample values with the reviewed assignment.

~~~json
{
  "expectedTech": "00000000-0000-4000-8000-000000000003",
  "expectedVersion": 12,
  "extraMinutes": 25,
  "reason": "Replacement valve is on the way."
}
~~~

The reason must contain 1–350 characters after trimming. This action applies only to an on-site job with three or more misses and no active deadline. HTTP 201 returns the updated ticket. Display the returned UTC deadline, calculated from the server decision time. The technician receives a `deadline_extended` alert. Staff history keeps the reason and deadline. Residents cannot read this internal decision.

The same version cannot grant time twice. On HTTP 409 reload the attention queue and ticket, even if the previous response was lost. A missed extension goes back to admin immediately. Any GPS escalation stays open independently. During the first two reminders a technician uses the alert reply route instead.

### Fields for client integration

- Staff report lists and details include `locationState`, `lastLocation` and `escalated`. The location state is `inactive` outside travel or repair, `waiting` before the first fix, `disabled` for a reported GPS-off event, `recent` for a fix up to 60 seconds old, or `stale` afterward. Use `lastLocation.captured` to age a displayed fix between refreshes. Only recent and stale records have a lastLocation object with lat, lng and captured. Incident accuracy describes the original report. The technician fix accuracy is used for arrival checks and is not persisted.
- The resident receives no technician location, contact or escalation flags. Detail `reason` explains a requested retake or rejection. Staff also see the current reason for returning repair proof. History retains previous rounds.
- `GET /insights` gives `sampleCount` overall and on each `byFault` row. This is the number of currently verified reports with accepted proof contributing to duration calculations. It can differ from the total fault count.

Manual arrival is an exception for an administrator who has confirmed the visit. It requires a position at most 60 seconds old, GPS enabled and a distance at most 100 metres plus the original report accuracy, capped at 500 metres. Automatic arrival remains stricter. A 409 requires refreshing the ticket. Never submit an automatic override.

FCM data contains only the alert ID and action (`prompt` or `inbox`). Treat push as a hint. Authenticate and refetch the prompt on open. Stop if inactive or unavailable. Use the same flow for a selected inbox reminder when no push service is configured. The current text is English. Only read it after explicit acceptance. Submit a confirmed text reply to the reply route. A stale warning, a completed repair or a repeated acknowledgment may return 409. Refresh the inbox before offering another action. The administrator can use the separate contact endpoint for the assigned technician.

The states are review, retake, rejected, ready, assigned, on_site, proof_review and verified. A dispute returns to ready. Times for repair metrics start at server receipt and end at the last proof accepted. Technician coordinates are cleared on proof submission. Active last fixes older than 60 seconds are stale, never infer GPS OFF from network silence.

Use `dashboard/client.ts` as a TypeScript contract. Socket.IO uses default path and handshake auth {token}. On changed, re-fetch authorized data. A 30-second foreground poll and refresh on reconnect cover missed events. Never put privileged credentials into NEXT_PUBLIC variables.
