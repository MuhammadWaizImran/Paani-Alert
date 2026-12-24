"use client";
import { useState, useEffect } from "react";
import { ArrowRight, CirclePlay, ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { samples, local, configured, health } from "@/lib/api";
import { Button, Logo } from "@/components/ui";
import { useSession } from "@/components/session";
export default function Login() {
  const { start, loading, account, message, logout } = useSession(),
    [dev, setDev] = useState(false);
  const check = useQuery({
    queryKey: ["health"],
    queryFn: health,
    enabled: !account,
  });
  useEffect(() => {
    setDev(process.env.NODE_ENV === "development" && local());
  }, []);
  return (
    <main className="login">
      <section>
        <Logo />
        <div className="stack">
          <ShieldCheck size={34} color="var(--blue)" />
          <h1>Admin sign in</h1>
          <p>Manage water reports and repairs in Karachi.</p>
          {message && (
            <div className="notice" role="alert">
              {message}{" "}
              <button className="link" onClick={logout}>
                Sign out
              </button>
            </div>
          )}
          {configured ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void start(
                  "email",
                  String(f.get("email")),
                  String(f.get("password")),
                );
                e.currentTarget.reset();
              }}
            >
              <label>
                Email
                <input
                  required
                  type="email"
                  name="email"
                  autoComplete="email"
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  required
                  name="password"
                  autoComplete="current-password"
                />
              </label>
              <Button type="submit" disabled={loading}>
                Sign in <ArrowRight />
              </Button>
            </form>
          ) : (
            <p className="muted">
              Email sign-in is not configured for this installation.
            </p>
          )}
          {dev && check.data?.mode === "local" && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void start(
                  "local",
                  "",
                  String(new FormData(e.currentTarget).get("token")),
                );
                e.currentTarget.reset();
              }}
            >
              <label>
                Temporary admin token
                <input
                  name="token"
                  type="password"
                  required
                  autoComplete="off"
                  placeholder="Local development only"
                />
              </label>
              <Button type="submit" disabled={loading}>
                Start local session <ArrowRight />
              </Button>
            </form>
          )}
          {samples && (
            <Button
              variant="outline"
              disabled={loading}
              onClick={() => start("sample")}
            >
              <CirclePlay />
              Explore sample workspace
            </Button>
          )}
          <small role="status">
            {loading ? (
              "Checking session…"
            ) : check.isError ? (
              <>
                API unavailable.{" "}
                <button className="link" onClick={() => check.refetch()}>
                  Retry
                </button>
              </>
            ) : check.data ? (
              "API connected · " + check.data.mode
            ) : (
              "Checking API…"
            )}
          </small>
        </div>
        <Link className="row" href="/">
          <ArrowLeft size={16} />
          Back to home
        </Link>
      </section>
      <div className="loginArt" />
    </main>
  );
}
