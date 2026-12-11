import fs from "fs/promises";
import path from "path";
import nodemailer from "nodemailer";
import { ExpertRecord, StudyRecord } from "./types";
import { getPairsCount } from "./math";

export interface SendInvitationInput {
  study: StudyRecord;
  expert: ExpertRecord;
  recipientEmail: string;
  interviewUrl: string;
}

export interface SendInvitationResult {
  messageId: string;
  sentTo: string;
  fromAddress: string;
  attachedTutorial: boolean;
}

export class MailerConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailerConfigError";
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateColombia(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function loadTutorialPdfAttachment(): Promise<{ filename: string; content: Buffer } | null> {
  const pdfPath = path.join(process.cwd(), "public", "paj", "tutorial-paj-ahp-acumen.pdf");
  try {
    const content = await fs.readFile(pdfPath);
    if (content.length > 0) {
      return {
        filename: "Tutorial-PAJ-AHP-ACUMEN.pdf",
        content,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function isSmtpConfigured(): boolean {
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_APP_PASSWORD || "").replace(/\s+/g, "").trim();
  return Boolean(user && pass);
}

export async function sendExpertInvitationEmail(
  input: SendInvitationInput
): Promise<SendInvitationResult> {
  const smtpUser = (process.env.SMTP_USER || "").trim();
  const smtpPass = (process.env.SMTP_APP_PASSWORD || "").replace(/\s+/g, "").trim();

  if (!smtpUser || !smtpPass) {
    throw new MailerConfigError(
      "El envío automático de correo aún no está configurado en el servidor. Agregue las variables SMTP_USER y SMTP_APP_PASSWORD en Vercel (Settings → Environment Variables) y realice un Redeploy."
    );
  }

  const smtpHost = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const smtpPort = Number(process.env.SMTP_PORT || "465");
  const secure = smtpPort === 465;

  const { study, expert, recipientEmail, interviewUrl } = input;
  const effectiveDeadline = expert.deadlineOverride || study.deadlineIso;
  const deadlineFormatted = formatDateColombia(effectiveDeadline);
  const pairsCount = getPairsCount(study.criteria.length);
  const entityName = (study.clientOrganization || "Estudio Multicriterio PAJ/AHP").trim();
  const fromDisplayName = (
    process.env.SMTP_FROM_NAME || `${entityName} — Plataforma PAJ/AHP`
  )
    .replace(/[\r\n"<>]/g, "")
    .trim();

  const tutorialAttachment = await loadTutorialPdfAttachment();
  const attachedTutorial = Boolean(tutorialAttachment);

  const subject = `Invitación Evaluación Experta PAJ/AHP — ${study.title} (${study.code})`;

  const textBody = [
    `Estimado(a) ${expert.name},`,
    ``,
    `En el marco del estudio "${study.title}" (${study.code}), adelantado por ${entityName}, le invitamos cordialmente a participar como experto(a) evaluador(a) (${expert.code} — ${expert.specialty}) en la ponderación multicriterio mediante el Proceso Analítico Jerárquico (PAJ / AHP de T.L. Saaty).`,
    ``,
    `DATOS CLAVE DE SU VALORACIÓN`,
    `• Plazo límite de diligenciamiento: ${deadlineFormatted} (hora Colombia).`,
    `• Tiempo estimado: ~${study.estimatedMinutes} minutos (${pairsCount} comparaciones por pares entre ${study.criteria.length} criterios).`,
    `• Modalidad: 100% en línea (computador, tableta o celular), sin necesidad de contraseña y con guardado automático de avance.`,
    ``,
    `INGRESE A SU ENLACE PERSONAL DE ENTREVISTA:`,
    interviewUrl,
    ``,
    `¿QUÉ ENCONTRARÁ EN LA PLATAFORMA?`,
    `1. Contexto metodológico, criterios del estudio y video tutorial breve.`,
    `2. Registro rápido de su ficha profesional y carga de Hoja de Vida (PDF).`,
    `3. Comparaciones por pares con escala de Saaty (1/9 a 9) y verificación automática de consistencia (CR ≤ 10%).`,
    `4. Revisión de sus pesos resultantes, confirmación final y sello de trazabilidad.`,
    attachedTutorial
      ? `\nAdjunto encontrará el Tutorial PDF oficial de referencia rápida para su consulta.`
      : ``,
    ``,
    `Cordialmente,`,
    study.responsiblePerson || "Coordinación del Estudio",
    study.responsibleRole || "Coordinador del Estudio Multicriterio PAJ/AHP",
    entityName,
    ``,
    `---`,
    `Enviado automáticamente desde la Plataforma PAJ / AHP — ACUMEN Decision Intelligence Lab® (https://www.acumeningenieria.com)`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const htmlBody = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e4e4e7;box-shadow:0 4px 18px rgba(0,0,0,0.05);">
          <!-- Encabezado institucional -->
          <tr>
            <td style="background-color:#18181b;padding:24px 28px;border-bottom:4px solid #c5a059;">
              <div style="font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#d8b774;margin-bottom:6px;">
                ${escapeHtml(entityName)} &bull; ${escapeHtml(study.code)}
              </div>
              <h1 style="margin:0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">
                Invitación a Valoración Experta (PAJ / AHP)
              </h1>
              <p style="margin:6px 0 0 0;font-size:13px;line-height:1.45;color:#d4d4d8;">
                ${escapeHtml(study.title)}
              </p>
            </td>
          </tr>

          <!-- Cuerpo -->
          <tr>
            <td style="padding:26px 28px 20px 28px;">
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#18181b;">
                Estimado(a) <strong>${escapeHtml(expert.name)}</strong>,
              </p>
              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.65;color:#3f3f46;">
                En el marco del estudio <strong>${escapeHtml(study.title)}</strong>, adelantado por <strong>${escapeHtml(entityName)}</strong>, le invitamos cordialmente a participar como experto(a) evaluador(a) (<strong>${escapeHtml(expert.code)}</strong> — ${escapeHtml(expert.specialty)}) mediante la metodología del <strong>Proceso Analítico Jerárquico (PAJ / AHP de T.L. Saaty)</strong>.
              </p>

              <!-- Caja de Plazo y Tiempo -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#fffbeb;border:1px solid #f59e0b;border-left:4px solid #d97706;border-radius:8px;margin-bottom:22px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;color:#92400e;margin-bottom:6px;">
                      &#9201; Plazo y Dedicación Estimada
                    </div>
                    <div style="font-size:13.5px;line-height:1.55;color:#78350f;">
                      <strong>Plazo límite:</strong> ${escapeHtml(deadlineFormatted)} (hora Colombia).<br />
                      <strong>Tiempo estimado:</strong> ~${study.estimatedMinutes} minutos (${pairsCount} comparaciones por pares entre ${study.criteria.length} criterios).<br />
                      <strong>Acceso directo:</strong> Desde computador, tableta o celular, sin contraseña y con autoguardado permanente.
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Botón principal -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:22px;">
                <tr>
                  <td align="center">
                    <a href="${escapeHtml(interviewUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#18181b;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;padding:14px 28px;border-radius:8px;border-bottom:3px solid #c5a059;">
                      Ingresar a mi Entrevista PAJ / AHP &rarr;
                    </a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding-top:10px;">
                    <div style="font-size:11.5px;color:#71717a;word-break:break-all;">
                      Si el botón no abre, copie y pegue este enlace personal en su navegador:<br />
                      <a href="${escapeHtml(interviewUrl)}" style="color:#18181b;text-decoration:underline;">${escapeHtml(interviewUrl)}</a>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- 4 pasos -->
              <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:15px 18px;margin-bottom:18px;">
                <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#18181b;margin-bottom:8px;">
                  Recorrido Guiado en 4 Pasos
                </div>
                <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.6;color:#3f3f46;">
                  <li><strong>Contexto y pedagogía:</strong> criterios del estudio y video tutorial breve.</li>
                  <li><strong>Ficha profesional y Hoja de Vida (PDF):</strong> soporte de idoneidad técnica.</li>
                  <li><strong>Comparaciones por pares (${pairsCount} pares):</strong> escala de Saaty (1/9 a 9) con verificación en vivo de consistencia (CR &le; 10%) y guía automática de ajuste si se requiere.</li>
                  <li><strong>Confirmación final:</strong> revisión de pesos resultantes y sello digital de trazabilidad.</li>
                </ol>
              </div>

              ${
                attachedTutorial
                  ? `<p style="margin:0 0 18px 0;font-size:13px;line-height:1.55;color:#3f3f46;">
                &#128206; <strong>Adjunto a este correo:</strong> le compartimos el <em>Tutorial PDF oficial</em> de referencia rápida sobre la escala de Saaty y el manejo de consistencia.
              </p>`
                  : ""
              }

              <!-- Firma -->
              <div style="border-top:1px solid #e4e4e7;padding-top:16px;margin-top:8px;">
                <p style="margin:0;font-size:13.5px;color:#18181b;font-weight:700;">
                  ${escapeHtml(study.responsiblePerson || "Coordinación del Estudio")}
                </p>
                <p style="margin:2px 0 0 0;font-size:12.5px;color:#52525b;">
                  ${escapeHtml(study.responsibleRole || "Coordinador del Estudio Multicriterio PAJ/AHP")}
                </p>
                <p style="margin:2px 0 0 0;font-size:12.5px;color:#52525b;font-weight:600;">
                  ${escapeHtml(entityName)}
                </p>
              </div>
            </td>
          </tr>

          <!-- Pie sutil plataforma -->
          <tr>
            <td style="background-color:#f4f4f5;padding:14px 28px;border-top:1px solid #e4e4e7;text-align:center;">
              <p style="margin:0;font-size:11px;line-height:1.5;color:#71717a;">
                Este enlace es personal e intransferible para <strong>${escapeHtml(expert.name)} (${escapeHtml(expert.code)})</strong>.<br />
                Procesado mediante la Plataforma PAJ / AHP &mdash; <a href="https://www.acumeningenieria.com/decision-intelligence-lab" style="color:#52525b;text-decoration:underline;">ACUMEN Decision Intelligence Lab&reg;</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
    connectionTimeout: 12000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  const info = await transporter.sendMail({
    from: `"${fromDisplayName}" <${smtpUser}>`,
    to: recipientEmail,
    replyTo: (process.env.SMTP_REPLY_TO || smtpUser).trim(),
    subject,
    text: textBody,
    html: htmlBody,
    attachments: tutorialAttachment
      ? [
          {
            filename: tutorialAttachment.filename,
            content: tutorialAttachment.content,
            contentType: "application/pdf",
          },
        ]
      : [],
  });

  return {
    messageId: info.messageId || "",
    sentTo: recipientEmail,
    fromAddress: smtpUser,
    attachedTutorial,
  };
}
