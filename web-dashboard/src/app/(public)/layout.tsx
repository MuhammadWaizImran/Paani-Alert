import "@fontsource-variable/inter";
import "leaflet/dist/leaflet.css";
import "../globals.css";
import { SessionProvider } from "@/components/session";
export const metadata = {
  title: "Paani Alert | Karachi water repairs",
  description: "Report water problems offline and follow repairs in Karachi.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
