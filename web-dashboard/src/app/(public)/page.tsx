"use client";
import { UniverseHeader } from "@/components/universe-header";
import { useSession } from "@/components/session";

export default function Home() {
  const { account } = useSession();
  if (account) return <div className="empty">Opening workspace…</div>;
  return (
    <main>
      <UniverseHeader />
    </main>
  );
}
