import { assertSameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import { requireManagementSession } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canManageLines } from "@/lib/roles";

const ALLOWED_CARRIERS = ["VMPK", "VBP"];

export async function POST(req: Request) {
  const csrfError = assertSameOrigin(req);
  if (csrfError) return csrfError;

  const guard = await requireManagementSession(canManageLines);
  if (!guard.ok) return guard.response;

  const formData = await req.formData();
  const getText = (key: string) => {
    const val = formData.get(key);
    return typeof val === "string" ? val.trim() : "";
  };

  const id = getText("id");
  const number = getText("number");
  const rawCarrier = getText("carrier");
  const hasStartStop = formData.has("startStop");
  const hasEndStop = formData.has("endStop");
  const startStop = getText("startStop");
  const endStop = getText("endStop");
  const directions = getText("directions");
  const brigades = getText("brigades");

  if (!id || !number || number.length > 10) {
    return NextResponse.json({ message: "Nieprawidłowe dane linii (wymagane ID i numer do 10 znaków)." }, { status: 400 });
  }

  let finalCarrier: string | null = null;
  if (rawCarrier) {
    if (!ALLOWED_CARRIERS.includes(rawCarrier)) {
      return NextResponse.json({ message: "Nieprawidłowy przewoźnik (dozwolone: VMPK, VBP)." }, { status: 400 });
    }
    finalCarrier = rawCarrier;
  }

  const updateData: Prisma.LineUpdateInput = {
    number,
    carrier: finalCarrier,
    directions: directions || null,
    brigades: brigades || null,
  };
  if (hasStartStop) updateData.startStop = startStop;
  if (hasEndStop) updateData.endStop = endStop;

  try {
    await prisma.line.update({
      where: { id },
      data: updateData,
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json({ message: "Linia o tym numerze już istnieje." }, { status: 409 });
    }
    if (code === "P2025") {
      return NextResponse.json({ message: "Linia nie istnieje." }, { status: 404 });
    }
    throw err;
  }

  revalidatePath("/linie");
  revalidatePath("/brygady");
  revalidatePath("/panel/zarzad");

  redirect("/panel/zarzad");
}
