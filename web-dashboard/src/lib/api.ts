import { io } from "socket.io-client";
import { z } from "zod";
import {
  ApiError,
  schemas,
  type Command,
  type Repository,
  type User,
  type Member,
  type Alert,
  type Point,
  type Ticket,
  type Detail,
  type Insights,
} from "./domain";
export const samples = false;
export const api = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:3100"
).replace(/\/+$/, "");
export const supaURL = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = !!(
  supaURL &&
  key &&
  z.url().safeParse(supaURL).success
);
export const local = () =>
  typeof window !== "undefined" &&
  ["localhost", "127.0.0.1"].includes(window.location.hostname);
export function validateApi() {
  if (!z.url().safeParse(api).success) throw Error("Set a valid API URL.");
  const u = new URL(api);
  if (
    !["https:", "http:"].includes(u.protocol) ||
    (!local() &&
      (u.protocol !== "https:" ||
        ["localhost", "127.0.0.1"].includes(u.hostname)))
  )
    throw Error("Configure a reachable HTTPS API for this site.");
}
export async function health() {
  validateApi();
  const r = await fetch(api + "/health", {
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!r.ok) throw Error("API unavailable");
  return z
    .object({
      service: z.literal("paani-alert"),
      mode: z.enum(["local", "supabase"]),
    })
    .parse(await r.json());
}
const enc = encodeURIComponent;
export class Live implements Repository {
  constructor(
    private token: () => string,
    private refresh: () => Promise<boolean>,
    private expire: (status: number) => void,
  ) {}
  private async request<T>(
    path: string,
    body?: unknown,
    blob = false,
    retry = true,
  ): Promise<T> {
    validateApi();
    const used = this.token();
    if (!used) throw new ApiError(401, "Sign in again.");
    const response = await fetch(api + path, {
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        Authorization: "Bearer " + used,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    if (
      response.status === 401 &&
      retry &&
      (used !== this.token() || (await this.refresh()))
    )
      return this.request<T>(path, body, blob, false);
    if (!response.ok) {
      const code = response.status;
      if (code === 401 || code === 403) this.expire(code);
      const messages: Record<number, string> = {
        401: "Session expired. Sign in again.",
        403: "Access denied. Administrator access is required.",
        404: "This record is missing or has been removed.",
        409: "The record changed or the technician has an active repair. Review the refreshed information and try again.",
        429: "Too many requests. Please wait a minute before retrying.",
      };
      throw new ApiError(
        code,
        messages[code] ||
          "Request failed (" + code + "). Check the details and try again.",
      );
    }
    if (body) return undefined as T;
    return blob ? (response.blob() as Promise<T>) : response.json();
  }
  me = () => this.request<User>("/me");
  reports = () => this.request<Ticket[]>("/reports");
  points = () => this.request<Point[]>("/points");
  members = () => this.request<Member[]>("/members");
  alerts = () => this.request<Alert[]>("/alerts");
  insights = () => this.request<Insights>("/insights");
  detail = (id: string) => this.request<Detail>("/reports/" + enc(id));
  contact = (id: string) =>
    this.request<Pick<Member, "id" | "name" | "phone">>(
      "/reports/" + enc(id) + "/contact",
    );
  qr = (id: string) =>
    this.request<Blob>("/points/" + enc(id) + "/qr", undefined, true);
  media = (id: string) =>
    this.request<Blob>("/media/" + enc(id), undefined, true);
  async save(c: Command) {
    const path =
      c.action === "member"
        ? "/members"
        : c.action === "reply"
          ? "/alerts/" + enc(c.id) + "/reply"
          : "/reports/" + enc(c.id) + "/" + c.action;
    await this.request(path, schemas[c.action].parse(c.data));
  }
  subscribe(refresh: () => void) {
    const socket = io(api, { auth: { token: this.token() } });
    let timer: ReturnType<typeof setTimeout>;
    const change = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 300);
    };
    socket.on("changed", change);
    const interval = setInterval(change, 30000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      socket.disconnect();
    };
  }
}
