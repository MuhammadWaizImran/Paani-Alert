# Paani Alert | CodeStorm product requirements

The pilot answers three questions for a Karachi water point. What broke? Who owns the repair? How long did a verified fix take? This document covers product logic. The product owner supplies screen designs, copy and interactions for Android and the web dashboard.

## People and access

| Principal | Can do | Cannot do |
|---|---|---|
| Resident | Sign in, submit from a QR or current location, retake evidence, read own history, dispute a verified fix | Read another resident's ticket or staff location |
| Technician | Accept work by starting tracking, send an active job position, attach repair proof, reply to a reminder | Choose another technician's job or self-verify |
| Administrator | Manage staff, triage, dispatch, review evidence, see alerts, queue and metrics | Infer misconduct from a silent phone |
| Worker | Manage one enabled technician through backend rules | Change authorization, ignore capacity, or invent proof |

Keep first-time registration online. Bind each offline draft to the authenticated account. Collect citizen location once at capture. The technician consents to active-job tracking only. Notification delivery requires connectivity.

## Acceptance scenarios

1. Scan a registered QR or select a point on a map. Capture one to four photos in the camera. Keep original coordinates, accuracy, capture timestamp and a client UUID with the draft. A GPS-only report without a registered point is valid. Defer video until the image path passes on hardware.
2. Kill and reopen the app offline. The draft survives. Restore connectivity and retry. The server acknowledges only after private media and ticket metadata persist. Repeating the same upload returns one ticket. Never sync under a second account. Distinguish saved locally, received and verified.
3. Gemini suggests a likely visible fault from equipment images. If unsure or unavailable, keep the ticket available to an administrator. First invalid submission requests another capture. Second invalid submission ends the report with a reason. Model failure never counts as invalid evidence.
4. Manual mode offers the manager a dispatch alert. Auto mode pairs one worker per enabled technician. A shared queue serves highest priority first, then oldest. A busy technician gets no second active job. With 10 ready reports and 5 idle workers, 5 remain ready.
5. Keep travel separate from repair time. A fresh fix near the incident starts the repair clock. On a confirmed location-off signal send three reminders before escalation. Silence means stale telemetry. Ask about delay on the first and second missed deadlines, allow extra time, and escalate the third to the administrator with the technician's contact, job and prior responses. Record facts rather than blame.
6. Compare original and replacement images. Send uncertain results to staff. Verified repairs notify the resident and admin. Allow the resident to reopen the same ticket while preserving the previous history. Water flow evidence does not certify water quality.
7. Managers see fault counts, workload and median elapsed minutes from report receipt to final proof for verified tickets. Show how many repairs contribute. Exclude unfinished, rejected and disputed tickets from duration.
8. Workers can send in-app voice prompts and receive a spoken or typed reply. When speech or push fails the alert remains in the inbox. The eventual email links to authorized repair media. Do not disclose GPS, phone numbers or photos in push payloads.

## Pilot defaults to validate

- Reach the point within 100 m with a recent technician fix accurate to 50 m or better. Inaccurate report fixes need staff follow-up. These are proposed tolerances.
- Default 60 minutes from arrival, then 30 and 40 minute grace periods. Check GPS every five minutes after explicit disablement. The third reminder has its own grace period.
- A worker is a backend policy paired to a technician. Human reviews are always available. One architecture serves both manual and worker modes.
- Demo uses synthetic points and no identifying media. No paid infrastructure or reliance on a permanent Kaggle session.
- Required task coverage is QR or map photo capture, assignment through repair, common faults and elapsed repair times. Gemini photo suggestion is the bonus. See the [task cards](https://www.linkedin.com/feed/update/urn:li:activity:7541451861522980865/).

See README for actual implementation and verification status. This PRD describes target behaviour.
