import { NextResponse } from "next/server";
import { requireAdminOr401 } from "@/lib/paj/auth";
import { getPajRepository } from "@/lib/paj/storage/repository";
import { evaluateCollectiveAhp } from "@/lib/paj/math";
import { MailerConfigError, sendExpertInvitationEmail } from "@/lib/paj/mailer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolvePublicOrigin(req: Request): string {
  const configured = (process.env.PAJ_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (process.env.VERCEL === "1") {
    return "https://www.acumeningenieria.com";
  }
  try {
    return new URL(req.url).origin;
  } catch {
    return "https://www.acumeningenieria.com";
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; expertId: string }> }
) {
  const denied = requireAdminOr401(req);
  if (denied) return denied;

  try {
    const { id, expertId } = await context.params;
    const repo = await getPajRepository();
    const study = await repo.getStudy(id);
    if (!study) {
      return NextResponse.json({ error: "Estudio no encontrado." }, { status: 404 });
    }

    const idx = study.experts.findIndex((e) => e.id === expertId);
    if (idx === -1) {
      return NextResponse.json({ error: "Experto no encontrado." }, { status: 404 });
    }

    let body: { email?: string } = {};
    try {
      body = (await req.json()) as { email?: string };
    } catch {
      body = {};
    }

    const expert = study.experts[idx];
    const targetEmail = (body.email !== undefined ? String(body.email) : expert.email || "").trim();

    if (!targetEmail || !SIMPLE_EMAIL_REGEX.test(targetEmail)) {
      return NextResponse.json(
        { error: "Debe indicar un correo electrónico válido para enviar la invitación." },
        { status: 400 }
      );
    }

    // Persistir el correo si se ingresó o actualizó al momento de enviar
    if (targetEmail !== expert.email) {
      expert.email = targetEmail;
    }

    const origin = resolvePublicOrigin(req);
    const interviewUrl = `${origin}/decision-intelligence-lab/paj/entrevista/${expert.token}`;

    const mailResult = await sendExpertInvitationEmail({
      study,
      expert,
      recipientEmail: targetEmail,
      interviewUrl,
    });

    const now = new Date().toISOString();
    expert.lastInvitedAt = now;
    expert.inviteCount = (expert.inviteCount || 0) + 1;

    study.auditLog.push({
      timestamp: now,
      actor: "admin",
      action: `Invitación enviada por correo (${expert.code})`,
      details: `Destinatario: ${mailResult.sentTo} · Remitente: ${mailResult.fromAddress}${
        mailResult.attachedTutorial ? " · Adjunto: Tutorial PDF" : ""
      }`,
    });
    study.updatedAt = now;

    await repo.saveStudy(study);
    const collective = evaluateCollectiveAhp(study.criteria, study.experts, study.expertWeightMode);

    return NextResponse.json({
      ok: true,
      sentTo: mailResult.sentTo,
      fromAddress: mailResult.fromAddress,
      attachedTutorial: mailResult.attachedTutorial,
      messageId: mailResult.messageId,
      expert,
      study,
      collective,
    });
  } catch (err) {
    if (err instanceof MailerConfigError) {
      return NextResponse.json({ error: err.message, code: "SMTP_NOT_CONFIGURED" }, { status: 503 });
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error("POST invite expert error:", err);

    if (/535|Invalid login|Username and Password not accepted|EAUTH/i.test(rawMsg)) {
      return NextResponse.json(
        {
          error:
            "Google rechazó las credenciales SMTP (verifique SMTP_USER y que SMTP_APP_PASSWORD sea una Contraseña de Aplicación de 16 letras válida en Vercel).",
          code: "SMTP_AUTH_FAILED",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { error: `No se pudo enviar el correo de invitación: ${rawMsg.slice(0, 220)}` },
      { status: 500 }
    );
  }
}
