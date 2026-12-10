import { NextResponse } from "next/server";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { evaluateCollectiveAhp } from "@/lib/paj/math";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, context: { params: Promise<{ shareToken: string }> }) {
  try {
    const { shareToken } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.findStudyByShareToken(shareToken);
    if (!study) {
      return NextResponse.json(
        { error: "Este enlace de descarga no es válido o fue desactivado por el coordinador del estudio." },
        { status: 404 }
      );
    }

    const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);
    const approvedExperts = study.experts
      .filter((e) => e.status === "approved" && e.individualResult)
      .map((e) => ({
        code: e.code,
        name: e.name,
        specialty: e.specialty,
        cr: e.individualResult!.cr,
        submittedAt: e.submittedAt,
        hasCv: Boolean(e.cvStoragePath),
        hasSummary: Boolean(e.cvRelevanceSummary),
      }));

    return NextResponse.json({
      study: {
        code: study.code,
        title: study.title,
        clientOrganization: study.clientOrganization,
        responsiblePerson: study.responsiblePerson,
        responsibleRole: study.responsibleRole,
        expertWeightMode: study.expertWeightMode,
        criteriaCount: study.criteria.length,
        totalExpertsCount: study.experts.length,
        updatedAt: study.updatedAt,
      },
      approvedExperts,
      collective: collective
        ? {
            approvedExpertCount: collective.approvedExpertCount,
            lambdaMax: collective.lambdaMax,
            ci: collective.ci,
            ri: collective.ri,
            cr: collective.cr,
            isConsistent: collective.isConsistent,
            ranking: collective.ranking,
          }
        : null,
    });
  } catch (err) {
    console.error("GET public results error:", err);
    return NextResponse.json({ error: "No fue posible consultar los resultados del estudio." }, { status: 500 });
  }
}
