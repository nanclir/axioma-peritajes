"use client";

import { usePathname } from "next/navigation";
import Navbar from "./Navbar";
import Footer from "./Footer";
import WhatsAppButton from "./WhatsAppButton";

export default function LayoutWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isOsRoute = pathname === "/os";
  const isPajInterviewRoute = pathname.startsWith("/decision-intelligence-lab/paj/entrevista");
  const hideGlobalChrome = isOsRoute || isPajInterviewRoute;

  return (
    <>
      {!hideGlobalChrome && <Navbar />}
      <main className="flex-1">
        {children}
      </main>
      {!hideGlobalChrome && <Footer />}
      {!isPajInterviewRoute && <WhatsAppButton />}
    </>
  );
}
