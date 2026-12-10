"use client";

import { usePathname } from "next/navigation";
import Navbar from "./Navbar";
import Footer from "./Footer";
import WhatsAppButton from "./WhatsAppButton";

export default function LayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOsRoute = pathname === "/os";
  const isPajIsolatedRoute =
    pathname.startsWith("/decision-intelligence-lab/paj/entrevista") ||
    pathname.startsWith("/decision-intelligence-lab/paj/resultados");
  const hideGlobalChrome = isOsRoute || isPajIsolatedRoute;

  return (
    <>
      {!hideGlobalChrome && <Navbar />}
      <main className="flex-1">
        {children}
      </main>
      {!hideGlobalChrome && <Footer />}
      {!isPajIsolatedRoute && <WhatsAppButton />}
    </>
  );
}
