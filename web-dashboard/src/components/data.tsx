import { createContext, useContext, useState, useEffect } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import {
  ApiError,
  relative,
  type Repository,
  type Member,
  type Point,
  type Alert,
  type Ticket,
  type Insights,
  type Command,
} from "@/lib/domain";
import { Button, errorText } from "./ui";
import { ZodError } from "zod";
export type Data = {
  repo: Repository;
  list: Ticket[];
  points: Point[];
  members: Member[];
  alerts: Alert[];
  insights?: Insights;
  now: number;
  selected: string;
  select: (id: string) => void;
  full: boolean;
  toggle: () => void;
  connection: string;
};
export const Context = createContext<Data>(null!);
export const useData = () => useContext(Context);
export function useAction() {
  const cache = useQueryClient(),
    { repo } = useData();
  return useMutation({
    mutationFn: (c: Command | (() => Promise<void>)) =>
      typeof c === "function" ? c() : repo.save(c),
    onSettled: async () => {
      await cache.invalidateQueries({
        // The contact query is scoped to the assignment. Reopening clears it.
        predicate: (q) => !["image", "contact"].includes(String(q.queryKey[0])),
      });
    },
  });
}
export function Feedback({ state }: { state: ReturnType<typeof useAction> }) {
  return state.isError ? (
    <div className="notice" role="alert">
      {state.error instanceof ZodError
        ? state.error.issues[0].message
        : errorText(state.error)}
    </div>
  ) : state.isSuccess ? (
    <span className="good" role="status">
      Saved
    </span>
  ) : state.isPending ? (
    <span role="status">Saving…</span>
  ) : null;
}
export function Time({
  date,
  exact = false,
}: {
  date?: string | null;
  exact?: boolean;
}) {
  const { now, full } = useData();
  if (!date) return <>—</>;
  const stamp =
    new Date(date).toLocaleString("en-GB", {
      timeZone: "Asia/Karachi",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) + " PKT";
  return (
    <time dateTime={date} title={stamp} aria-label={stamp}>
      {full || exact ? stamp : relative(date, now)}
    </time>
  );
}
export function Asset({
  id,
  qr = false,
  alt,
  zoom,
}: {
  id: string;
  qr?: boolean;
  alt: string;
  zoom?: () => void;
}) {
  const { repo } = useData();
  const [src, setSrc] = useState("");
  const image = useQuery({
    queryKey: ["image", qr, id],
    queryFn: () => (qr ? repo.qr(id) : repo.media(id)),
    staleTime: Infinity,
    gcTime: 0,
  });
  useEffect(() => {
    if (image.data) {
      const url = URL.createObjectURL(image.data);
      setSrc(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [image.data]);
  if (image.error)
    return (
      <Button variant="outline" onClick={() => image.refetch()}>
        Image unavailable · Retry
      </Button>
    );
  if (!src) return <div className="empty">Loading image…</div>;
  const img = <img src={src} alt={alt} />;
  return qr ? (
    <div className="qr">
      {img}
      <Button asChild variant="outline">
        <a href={src} download={id + ".png"}>
          Download PNG
        </a>
      </Button>
    </div>
  ) : zoom ? (
    <button type="button" aria-label={"Zoom " + alt} onClick={zoom}>
      {img}
    </button>
  ) : (
    img
  );
}
export function Problem({
  error,
  retry,
  stale = false,
}: {
  error: Error | null;
  retry: () => void;
  stale?: boolean;
}) {
  if (!error) return null;
  return (
    <div className="notice" role="alert">
      {stale ? "Showing last known data. " : ""}
      {error instanceof ApiError
        ? error.message
        : "Connection failed. Check the API or network."}{" "}
      <button className="link" onClick={retry}>
        Retry
      </button>
    </div>
  );
}
