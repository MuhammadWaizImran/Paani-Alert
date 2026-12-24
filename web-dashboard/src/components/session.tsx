"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import { useRouter, usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  configured,
  supaURL,
  key,
  Live,
  samples,
  health,
  local,
} from "@/lib/api";
import { ApiError, type User, type Repository } from "@/lib/domain";
import { errorText } from "./ui";
type Account = { me: User; label: string; sample: boolean; repo: Repository };
type Session = {
  account: Account | null;
  loading: boolean;
  message: string;
  start: (
    kind: "email" | "sample" | "local",
    email?: string,
    secret?: string,
  ) => Promise<void>;
  logout: () => void;
  revision: number;
};
const Context = createContext<Session>(null!);
export const useSession = () => useContext(Context);
const sampleFlag = "paani.demo";
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [cache] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (count, e) =>
              count < 1 && (!(e instanceof ApiError) || e.status >= 500),
            staleTime: 15000,
            refetchOnWindowFocus: false,
            networkMode: "always",
          },
          mutations: { networkMode: "always" },
        },
      }),
  );
  const [account, setAccount] = useState<Account | null>(null),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(true),
    [revision, tick] = useState(0);
  const token = useRef(""),
    client = useRef<SupabaseClient | null>(null),
    method = useRef(""),
    generation = useRef(0),
    refreshing = useRef<Promise<boolean> | null>(null);
  const router = useRouter(),
    path = usePathname();
  const clear = useCallback(
    (message = "") => {
      generation.current++;
      token.current = "";
      method.current = "";
      sessionStorage.removeItem(sampleFlag);
      cache.clear();
      setAccount(null);
      setMessage(message);
      setLoading(false);
    },
    [cache],
  );
  const logout = () => {
    const was = method.current;
    clear();
    if (was === "email" || message)
      void client.current?.auth.signOut({ scope: "local" });
    router.replace("/login");
  };
  const start = useCallback(
    async (
      kind: "sample" | "local" | "email" | "restore",
      email = "",
      secret = "",
    ) => {
      const epoch = ++generation.current;
      setLoading(true);
      setMessage("");
      try {
        if (
          kind === "sample" ||
          (kind === "restore" && sessionStorage.getItem(sampleFlag) && samples)
        ) {
          if (!samples) throw Error("Sample mode is disabled.");
          const { sample, sampleId } = await import("@/lib/sample");
          if (epoch !== generation.current) return;
          method.current = "sample";
          sessionStorage.setItem(sampleFlag, "1");
          cache.clear();
          setAccount({
            me: { id: sampleId, role: "admin" },
            label: "Sample admin",
            sample: true,
            repo: sample,
          });
          return;
        }
        let label = "";
        if (kind === "local") {
          if (
            process.env.NODE_ENV !== "development" ||
            !local() ||
            (await health()).mode !== "local"
          )
            throw Error("Local sign-in requires a local development API.");
          if (epoch !== generation.current) return;
          token.current = secret.trim();
          method.current = "local";
        } else {
          if (!configured) {
            if (kind === "restore") return;
            throw Error("Email sign-in is not configured.");
          }
          const { createClient } = await import("@supabase/supabase-js");
          if (epoch !== generation.current) return;
          const sb = (client.current ??= createClient(supaURL!, key!));
          const { data, error } =
            kind === "restore"
              ? await sb.auth.getSession()
              : await sb.auth.signInWithPassword({ email, password: secret });
          if (epoch !== generation.current) return;
          if (error) throw error;
          if (!data.session) return;
          method.current = "email";
          token.current = data.session.access_token;
          label = data.session.user.email || "";
        }
        const refresh = async () => {
          if (method.current !== "email" || !client.current) return false;
          if (!refreshing.current)
            refreshing.current = client.current.auth
              .refreshSession()
              .then(({ data }) => {
                if (!data.session || generation.current !== epoch) return false;
                token.current = data.session.access_token;
                tick((v) => v + 1);
                return true;
              })
              .catch(() => false)
              .finally(() => {
                refreshing.current = null;
              });
          return refreshing.current;
        };
        const repo = new Live(
          () => (epoch === generation.current ? token.current : ""),
          refresh,
          (code) => {
            if (epoch === generation.current)
              clear(
                code === 403
                  ? "Access denied. This account needs the admin role."
                  : "Session expired. Sign in again.",
              );
          },
        );
        const me = await repo.me();
        if (epoch !== generation.current) return;
        if (me.role !== "admin")
          throw Error("Access denied. This account needs the admin role.");
        cache.clear();
        setAccount({ repo, me, label: label || me.id, sample: false });
      } catch (e) {
        if (epoch === generation.current) clear(errorText(e));
      } finally {
        if (epoch === generation.current) setLoading(false);
      }
    },
    [cache, clear],
  );
  useEffect(() => {
    const activeGeneration = generation;
    void start("restore");
    return () => {
      activeGeneration.current++;
    };
  }, [start]);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(
      () => clear("Sign-in timed out. Check the connection and retry."),
      25000,
    );
    return () => clearTimeout(timer);
  }, [loading, clear]);
  useEffect(() => {
    if (!account || method.current !== "email") return;
    const sub = client.current?.auth.onAuthStateChange((event, session) => {
      if (
        event === "SIGNED_OUT" ||
        (session && session.user.email !== account.label)
      )
        clear("Session ended. Sign in again.");
      else if (session && session.access_token !== token.current) {
        token.current = session.access_token;
        tick((v) => v + 1);
      }
    });
    return () => sub?.data.subscription.unsubscribe();
  }, [account, clear]);
  useEffect(() => {
    if (loading) return;
    if (account && (path === "/" || path === "/login")) {
      const next = new URLSearchParams(location.search).get("next");
      router.replace(
        next &&
          /^\/(overview|repairs|points|map|team|workers|alerts|insights|settings)([/?]|$)/.test(
            next,
          ) &&
          !next.includes("\\")
          ? next
          : "/overview",
      );
    } else if (
      !account &&
      path !== "/" &&
      path !== "/login" &&
      path !== "/universe"
    )
      router.replace(
        "/login?next=" + encodeURIComponent(path + location.search),
      );
  }, [account, path, loading, router]);
  return (
    <Context.Provider
      value={{ account, loading, message, start, logout, revision }}
    >
      <QueryClientProvider client={cache}>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </QueryClientProvider>
    </Context.Provider>
  );
}
