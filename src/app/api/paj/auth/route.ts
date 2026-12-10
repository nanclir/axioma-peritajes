import { NextResponse } from "next/server";
import {
  attachAdminCookie,
  clearAdminCookie,
  isAdminRequest,
  verifyPasscode,
} from "@/lib/paj/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return NextResponse.json({
    authenticated: isAdminRequest(req),
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const passcode = typeof body.passcode === "string" ? body.passcode : "";
    if (!verifyPasscode(passcode)) {
      return NextResponse.json(
        { error: "Clave de administrador incorrecta." },
        { status: 401 }
      );
    }
    const res = NextResponse.json({ authenticated: true });
    return attachAdminCookie(res);
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  return clearAdminCookie(res);
}
