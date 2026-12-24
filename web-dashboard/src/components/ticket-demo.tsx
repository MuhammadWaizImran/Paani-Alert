import { useState, type CSSProperties } from "react";
import Image from "next/image";
import {
  ArrowRight,
  Camera,
  Check,
  ChevronsLeftRight,
  CloudOff,
  MapPin,
  RotateCcw,
  Signal,
  Wifi,
  WifiOff,
  Wrench,
  ShieldCheck,
  CloudCheck,
  ArrowDown,
  ScanLine,
} from "lucide-react";
import s from "./water-story.module.css";

const phases = [
  {
    label: "Offline",
    headline: "No signal?",
    line: "Take the photo.",
    text: "You’re at a leaking public tap in Gulshan. Try taking a sample photo in the Android app. You won’t need your camera or mobile data for this demo.",
    action: "Take sample photo",
    icon: Camera,
  },
  {
    label: "Saved on this phone",
    headline: "Saved here.",
    line: "Ready to send.",
    text: "The photo, time and location are saved on the phone. The team hasn’t received anything yet. Turn on the sample connection to see what happens next.",
    action: "Reconnect",
    icon: CloudOff,
  },
  {
    label: "Received",
    headline: "One report.",
    line: "One ticket.",
    text: "The upload succeeded. The team can now see the leak and the original capture time. Try assigning this ticket to an available technician.",
    action: "Assign technician",
    icon: CloudCheck,
  },
  {
    label: "Assigned",
    headline: "Someone’s",
    line: "on the job.",
    text: "The technician has the site and original photo. After replacing the leaking tap, they take a fresh photo for the reviewer.",
    action: "Submit repair photo",
    icon: Wrench,
  },
  {
    label: "Awaiting review",
    headline: "A second",
    line: "look.",
    text: "The new photo shows the replacement tap. A reviewer checks it against the original before marking the repair verified.",
    action: "Verify sample repair",
    icon: ScanLine,
  },
  {
    label: "Verified",
    headline: "Repair",
    line: "verified.",
    text: "The reviewer accepted the new photo. You can still check the result yourself and reopen this ticket if the leak comes back.",
    action: "Compare the photos",
    icon: ShieldCheck,
  },
  {
    label: "Reopened",
    headline: "Same ticket.",
    line: "One more look.",
    text: "The team can see that the leak returned. Both photos and the first repair stay on the ticket for the next visit.",
    action: "Assign another visit",
    icon: RotateCcw,
  },
];

export function TicketDemo() {
  const [step, setStep] = useState(0);
  const [split, setSplit] = useState(50);
  const [revisit, setRevisit] = useState(false);
  const phase = phases[step];
  const offline = step <= 1;
  const fixed = step === 4 || step === 5;
  const check = step === 5;
  function restart() {
    setStep(0);
    setRevisit(false);
    setSplit(50);
  }
  function advance() {
    if (check) {
      document.getElementById("proof")?.scrollIntoView();
      return;
    }
    setStep(step === 6 ? 3 : step + 1);
  }
  const history = [
    "Photo saved offline",
    "Received by the team",
    revisit ? "Return visit assigned" : "Technician assigned",
    "Repair photo submitted",
    "Repair verified",
    "Resident reopened ticket",
  ];
  return (
    <>
      <section
        className={s.demo}
        id="demo"
        aria-label="Interactive sample report"
      >
        <div className={s.wrap}>
          <div className={s.explainer} data-enter>
            <div className={s.eyebrow}>
              <span className={s.dot} /> Interactive demo · Gulshan
            </div>
            <div aria-live="polite" aria-atomic="true">
              <div className={s.step} key={step}>
                <h2>
                  {phase.headline}
                  <br />
                  <em>{phase.line}</em>
                </h2>
                <p>{phase.text}</p>
              </div>
            </div>
            <div className={s.meter} aria-label={phase.label}>
              {phases.slice(0, 6).map((item, i) => (
                <i data-lit={step >= i} key={item.label} />
              ))}
            </div>
            <div className={s.buttons}>
              <button type="button" className={s.primary} onClick={advance}>
                {phase.action}{" "}
                {check ? <ArrowDown size={18} /> : <ArrowRight size={18} />}
              </button>
              <button
                className={s.reset}
                onClick={restart}
                disabled={!step}
                aria-label="Restart demo"
                title="Restart demo"
              >
                <RotateCcw size={18} />
              </button>
            </div>
          </div>
          <div className={s.deviceArea} data-enter>
            <div className={s.orbits} aria-hidden>
              <i />
              <i />
              <i />
            </div>
            <div className={s.phone}>
              <div className={s.screen}>
                <div className={s.status}>
                  <span>{offline ? "09:12" : "09:26"}</span>
                  <span>
                    {offline ? <WifiOff size={14} /> : <Wifi size={14} />}
                    <Signal size={14} />
                  </span>
                </div>
                <div className={s.application}>
                  <div className={s.ticketHead}>
                    <Image
                      src="/icon.svg"
                      alt=""
                      unoptimized
                      width={20}
                      height={24}
                    />
                    Paani Alert <span>Sample</span>
                  </div>
                  <div className={s.photo} data-camera={!step} key={step}>
                    <Image
                      unoptimized
                      loading="eager"
                      fill
                      src={fixed ? "/tap-after.webp" : "/tap-before.webp"}
                      alt={fixed ? "Replacement tap" : "Leaking tap"}
                    />
                    {!step && (
                      <>
                        <i />
                        <i />
                        <i />
                        <i />
                      </>
                    )}
                    {step === 1 && <div className={s.flash} />}
                  </div>
                  <div className={s.site}>
                    <MapPin size={14} /> Gulshan · Public tap
                  </div>
                  <div className={s.badge} data-fixed={check}>
                    <phase.icon size={16} />
                    {phase.label}
                  </div>
                  {step === 0 ? (
                    <button
                      type="button"
                      aria-label="Capture sample image"
                      className={s.shutter}
                      onClick={advance}
                    >
                      <Camera size={22} />
                    </button>
                  ) : (
                    <>
                      <div className={s.identifier}>
                        Sample ticket <strong>PA-014</strong>
                      </div>
                      <ol className={s.history} key={step}>
                        {history
                          .slice(0, step)
                          .slice(-3)
                          .map((label) => (
                            <li key={label}>
                              <Check size={13} />
                              {label}
                            </li>
                          ))}
                      </ol>
                    </>
                  )}
                </div>
                <div className={s.homeLine} />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={s.proof} id="proof">
        <div className={s.wrap}>
          <div className={s.compare} data-enter>
            <div
              className={s.pictures}
              style={{ "--split": split + "%" } as CSSProperties}
            >
              <Image
                unoptimized
                loading="eager"
                src="/tap-after.webp"
                fill
                alt="After repair, a replacement tap with the water off"
              />
              <Image
                unoptimized
                loading="eager"
                src="/tap-before.webp"
                fill
                className={s.before}
                alt="Before repair, water leaking from an old tap"
              />
              <span style={{ opacity: split < 25 ? 0 : 1 }}>Before</span>
              <span style={{ opacity: split > 75 ? 0 : 1 }}>After</span>
              <div className={s.divider}>
                <ChevronsLeftRight size={24} />
              </div>
              <input
                aria-label="Compare before and after photos"
                type="range"
                min="0"
                max="100"
                value={split}
                aria-valuetext={split + "% before repair"}
                onChange={(event) => setSplit(+event.target.value)}
              />
            </div>
            <div className={s.caption}>
              <span>Sample photos · PA-014</span>
              <span>
                <ChevronsLeftRight size={16} /> Drag to compare
              </span>
            </div>
          </div>
          <div className={s.proofText} data-enter>
            <div className={s.eyebrow}>Resident review</div>
            <h2>
              See what
              <br />
              changed<span>.</span>
            </h2>
            <p>
              Slide between the original leak and the replacement tap. If it’s
              still leaking, the resident can ask for another visit on the same
              ticket.
            </p>
            <div className={s.outcome} aria-live="polite">
              {step === 6 ? (
                <>
                  <strong>
                    <RotateCcw size={17} /> Sample ticket reopened
                  </strong>
                  <p>
                    PA-014 is back with the team. The original repair stays in
                    its history.
                  </p>
                  <a href="#demo">
                    Follow the next visit <ArrowRight size={17} />
                  </a>
                </>
              ) : step !== 5 && step !== 0 ? (
                <>
                  <strong>
                    <phase.icon size={17} />
                    {phase.label}
                  </strong>
                  <a href="#demo">
                    Continue the sample report <ArrowRight size={17} />
                  </a>
                </>
              ) : (
                <>
                  <strong>
                    <ShieldCheck size={18} /> Verified repair · Sample
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      setRevisit(true);
                      setStep(6);
                    }}
                  >
                    Still broken <RotateCcw size={16} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
