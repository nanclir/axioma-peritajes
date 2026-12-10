import ExpertInterview from "@/components/paj/ExpertInterview";

export const metadata = {
  title: "Entrevista de Valoración Experta PAJ / AHP | ACUMEN INGENIERÍA S.A.S.",
  description:
    "Portal de evaluación por pares (escala de T.L. Saaty con enteros y fracciones) y verificación automática de consistencia.",
};

export default async function ExpertInterviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <ExpertInterview token={token} />;
}
