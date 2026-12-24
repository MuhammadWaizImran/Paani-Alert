import { ArrowRight, ArrowDown } from "lucide-react";
import type { Ref } from "react";
import { formations, cardProgress } from "./waypoints";
import "@fontsource/anton/latin-400.css";
import styles from "./cards.module.css";

// The camera and cards read the same eased progress in both scroll directions.
export function syncCards(
  cards: HTMLElement[],
  progress: number,
  points: readonly number[],
) {
  cards.forEach((card, i) => {
    const delta = cardProgress(progress, i, points);
    const ratio = 1 - Math.abs(delta);
    if (ratio <= 0) {
      if (card.style.visibility === "visible") {
        card.style.removeProperty("visibility");
        card.style.removeProperty("opacity");
        card.style.removeProperty("transform");
        card.inert = true;
      }
      return;
    }
    const opacity = Math.min(1, 1.5 * ratio ** 1.1);
    card.style.visibility = "visible";
    card.style.opacity = String(opacity);
    card.style.transform = `translateY(${-30 * delta}px) scale(${0.95 + 0.05 * ratio})`;
    if (card.inert !== opacity <= 0.5) card.inert = opacity <= 0.5;
  });
}

export function FormationCards({
  ref,
  hidden,
  navigate,
}: {
  ref: Ref<HTMLDivElement>;
  hidden: boolean;
  navigate: (index: number) => void;
}) {
  return (
    <div
      ref={ref}
      id="formation-layer"
      className={styles.layer}
      hidden={hidden}
    >
      {formations.map(({ category, side, edge, title, text, tags }, i) => {
        const last = i === formations.length - 1;
        return (
          <article
            key={category}
            className={styles.card}
            data-side={side}
            data-edge={edge}
            aria-labelledby={`formation-${i}`}
            inert
          >
            <div className={styles.meta}>
              <span>{category}</span>
              <span>
                {String(i + 1).padStart(2, "0")} / {formations.length}
              </span>
            </div>
            <h2 id={`formation-${i}`}>
              {title[0]} <span>{title[1]}</span>
            </h2>
            <p>{text}</p>
            <ul>
              {tags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
            <button type="button" onClick={() => navigate(last ? -1 : i + 1)}>
              {last ? (
                <>
                  Explore Karachi <ArrowDown aria-hidden size={16} />
                </>
              ) : (
                <>
                  Next formation <ArrowRight aria-hidden size={16} />
                </>
              )}
            </button>
          </article>
        );
      })}
    </div>
  );
}
