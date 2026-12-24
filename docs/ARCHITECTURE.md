# Paani Alert | System design

~~~mermaid
flowchart LR
  camera[Android camera and GPS] --> phone[Room outbox and private files]
  phone -->|WorkManager and bearer token| api[NestJS]
  web[Next.js logic client] <-->|REST and Socket.IO| api
  api --> auth[Supabase Auth]
  api --> media[Private evidence]
  api --> db[(Postgres via Prisma)]
  db --> jobs[Durable task runner]
  jobs --> vision[Gemini fault suggestion]
  jobs --> qwen[Optional Qwen estimate]
  jobs --> alerts[Alerts and n8n webhook]
  alerts -.-> push[FCM and Gmail]
~~~

## Trust and consistency

The database is authoritative. Supabase verifies identity and the backend resolves role from Member on every request. No public table policies. Only the server connects with privileged credentials. Local mode binds loopback, uses random role tokens and a password-protected local Postgres cluster. Keep the two modes separate. Never expose local credentials in client source.

Ticket ID is also the resident's idempotency key. The first successful write wins. Media is validated, resized, stripped of metadata and re-encoded before commit. Failed or duplicate writes clean up their new files. A process crash during upload can leave orphan blobs. Reconcile orphans before a real pilot. No public object URLs.

A short Postgres advisory lock serializes pilot transitions across API instances. A partial unique index prevents concurrent assignment. Record state, audit events, alerts and jobs in one transaction. Network operations happen outside the lock. A bounded worker claims tasks with leases. After an interrupted attempt the lease expires and another consumer can retry. External delivery is at least once. Deduplicate using alert ID at the webhook receiver. Stale model results cannot overwrite a newer decision.

## State machine

~~~text
review -> retake -> review -> rejected (second invalid)
review -> ready -> assigned -> on_site -> proof_review -> verified
                                  ^              |           |
                                  +-- more proof-+           |
          ready <----------------------- resident dispute ---+
~~~

Only active assignments expose the last technician position to authorized staff. Original report coordinates do not change on retry. No route history is required. In-app notifications carry event IDs. Fetch details through authenticated APIs. A missing ping does not prove the technician disabled location. Queue delays and AI outages never stop deterministic deadlines.

## Deployment boundary

For the laptop demo, local PostgreSQL, the local evidence directory, a SQL task table and loopback bearer credentials avoid cloud prerequisites. With Supabase use server-only credentials, private storage and the server's database connection. A remote dashboard cannot call a localhost API on another device. Use one origin on the demo laptop or configure a trusted HTTPS API and dashboard origin. Use test data until media consent, retention, off-device processing and provider terms are reviewed. No screen layout assumptions.
