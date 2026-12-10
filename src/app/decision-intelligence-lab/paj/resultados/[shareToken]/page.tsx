import { Metadata } from "next";
import SharedResultsPortal from "@/components/paj/SharedResultsPortal";

export const metadata: Metadata = {
  title: "Paquete de Resultados PAJ / AHP | ACUMEN Decision Intelligence Lab",
  description:
    "Portal privado de descarga de informes (PDF, Word, Excel, CSV, JSON y ZIP) generados con la Plataforma PAJ / AHP de ACUMEN INGENIERÍA S.A.S.",
  robots: { index: false, follow: false },
};

export default async function PajSharedResultsPage({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  const { shareToken } = await params;
  return <SharedResultsPortal shareToken={shareToken} />;
}
