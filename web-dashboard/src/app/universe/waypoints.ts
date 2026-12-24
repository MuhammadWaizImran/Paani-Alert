// Each entry follows the corresponding mesh in constellations.ts. The camera
// sees a mesh just before it reaches its position along the path.
export const formations = [
  {
    at: 0.2,
    side: "left",
    edge: "bottom",
    category: "Public taps",
    title: ["Report a", "broken tap"],
    text: "If a public tap keeps dripping or the handle breaks, take a photo. The maintenance team can see what went wrong.",
    tags: ["Leaking joint", "Broken handle"],
  },
  {
    at: 0.29,
    side: "right",
    edge: "bottom",
    category: "Street reports",
    title: ["Flag a", "burst pipe"],
    text: "Water pouring into the street? Report the leak from where you are. You can send a street report even without a QR code.",
    tags: ["Street leak", "GPS location"],
  },
  {
    at: 0.38,
    side: "left",
    edge: "bottom",
    category: "Offline reporting",
    title: ["Save now,", "send later"],
    text: "After your first sign-in, you can report a leak offline. Your phone keeps the original time and sends the report when you reconnect.",
    tags: ["Saved on device", "Automatic upload"],
  },
  {
    at: 0.47,
    side: "right",
    edge: "top",
    category: "Photo evidence",
    title: ["Show", "the damage"],
    text: "Take a close-up of the fault and a wider photo of the site. Together they help the repair team see what needs attention.",
    tags: ["Close-up", "Site photo"],
  },
  {
    at: 0.56,
    side: "right",
    edge: "bottom",
    category: "Location",
    title: ["Pinpoint", "the leak"],
    text: "Paani Alert saves the location when you take the photo. If you upload it later from home, the pin stays at the leak.",
    tags: ["GPS coordinates", "Capture time"],
  },
  {
    at: 0.65,
    side: "right",
    edge: "top",
    category: "Water points",
    title: ["Identify the", "water point"],
    text: "Scan the QR code on a registered water point. The team can match your report to the right site and check its repair history.",
    tags: ["QR scan", "Site history"],
  },
  {
    at: 0.74,
    side: "left",
    edge: "bottom",
    category: "Repair timing",
    title: ["Track", "the visit"],
    text: "The dashboard shows travel time separately from repair time. If a job runs late, the technician can explain why and ask for more time.",
    tags: ["Arrival", "Time on site", "Delays"],
  },
  {
    at: 0.83,
    side: "left",
    edge: "top",
    category: "Repair team",
    title: ["Assign a", "technician"],
    text: "The maintenance team assigns each repair to an available technician. The job record shows who is responsible and when the repair is due.",
    tags: ["Assignment", "Due time"],
  },
  {
    at: 0.92,
    side: "left",
    edge: "bottom",
    category: "Verification",
    title: ["Check", "the repair"],
    text: "A reviewer compares the original photos with fresh ones from the technician. If the leak is still visible, the job goes back for more work.",
    tags: ["Before and after", "Review"],
  },
  {
    at: 0.96,
    side: "right",
    edge: "top",
    category: "Paani Alert",
    title: ["See what", "changed"],
    text: "Open your ticket to see the repair photos and the outcome. If the problem returns, reopen the same ticket and keep the full history.",
    tags: ["Repair history", "Reopen ticket"],
  },
] as const;

// Keep the last two closely spaced meshes from showing two cards at once.
export const centers = formations.map(
  ({ at }, i) => at - (i === 8 ? 0.04 : 0.036),
);
export function cardProgress(
  progress: number,
  index: number,
  points: readonly number[],
) {
  const center = points[index];
  const before = progress < center;
  const neighbor = points[index + (before ? -1 : 1)];
  const radius =
    neighbor === undefined
      ? 0.042
      : Math.min(0.042, Math.abs(neighbor - center) / 2);
  const delta = (progress - center) / radius;
  return index === points.length - 1 ? Math.min(0, delta) : delta;
}
