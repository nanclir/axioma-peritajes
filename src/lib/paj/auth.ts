import crypto from "node:crypto";
import { NextResponse } from "next/server";

export const ADMIN_COOKIE_NAME = "paj_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 horas

function getAdminPasscode(): string {
  return process.env.PAJ_ADMIN_PASSCODE?.trim() || "acumen-paj-2026";
}

function getSigningSecret(): string {
  const configured = process.env.PAJ_ADMIN_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  // Derivación estable local basada en la clave configurada
  return crypto
    .createHash("sha256")
    .update(`acumen-paj-session-key::${getAdminPasscode()}`)
    .digest("hex");
}

export function verifyPasscode(candidate: string): boolean {
  const expected = getAdminPasscode();
  const a = Buffer.from(candidate.trim(), "utf-8");
  const b = Buffer.from(expected, "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAdminSessionToken(): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `admin.${exp}`;
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token?: string | null): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [role, expStr, providedSig] = parts;
  if (role !== "admin") return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${role}.${expStr}`)
    .digest("hex");

  const a = Buffer.from(providedSig, "utf-8");
  const b = Buffer.from(expectedSig, "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function readCookieFromRequest(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export function isAdminRequest(req: Request): boolean {
  const token = readCookieFromRequest(req, ADMIN_COOKIE_NAME);
  return verifyAdminSessionToken(token);
}

export function requireAdminOr401(req: Request): NextResponse | null {
  if (isAdminRequest(req)) return null;
  return NextResponse.json(
    { error: "Acceso restringido. Se requiere sesión de administrador." },
    { status: 401 }
  );
}

export function attachAdminCookie(res: NextResponse): NextResponse {
  const token = createAdminSessionToken();
  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.VERCEL === "1" || process.env.PAJ_FORCE_SECURE_COOKIE === "1",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}

export function clearAdminCookie(res: NextResponse): NextResponse {
  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
