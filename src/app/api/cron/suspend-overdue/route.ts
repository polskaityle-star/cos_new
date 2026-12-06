import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { suspendOverdueDrivers } from "@/lib/suspension";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization") || "";
  const expectedHeader = cronSecret ? `Bearer ${cronSecret}` : "";

  if (!cronSecret || !expectedHeader) {
    return NextResponse.json({ message: "Brak konfiguracji CRON_SECRET" }, { status: 401 });
  }

  const a = Buffer.from(authHeader);
  const b = Buffer.from(expectedHeader);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ message: "Brak autoryzacji" }, { status: 401 });
  }

  try {
    const result = await suspendOverdueDrivers();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[cron/suspend-overdue] error:", err);
    return NextResponse.json({ message: "Błąd wykonania zadania cron" }, { status: 500 });
  }
}
