import { Suspense } from "react";
import Dashboard from "@/components/dashboard";
export default function Page() {
  return (
    <Suspense fallback={<p>Opening workspace…</p>}>
      <Dashboard />
    </Suspense>
  );
}
