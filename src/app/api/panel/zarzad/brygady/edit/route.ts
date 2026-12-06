import { assertSameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import { requireManagementSession } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canManageLines } from "@/lib/roles";

const ALLOWED_CARRIERS = ["VMPK", "VBP"];
const ALLOWED_BRIGADE_TYPES = ["NORMALNA", "SZCZYTOWA"];
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isValidTime(val: string | null | undefined): boolean {
  if (!val) return true;
  return TIME_REGEX.test(val);
}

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
  const getOptionalText = (key: string) => {
    const val = formData.get(key);
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const id = getText("id");
  const lineId = getText("lineId");
  const rawCarrier = getText("carrier");
  const brigadeNumber = getText("brigadeNumber");
  const rawBrigadeType = getText("brigadeType") || "NORMALNA";
  const startTime = getText("startTime");
  const endTime = getText("endTime");
  const firstStopDeparture = getOptionalText("firstStopDeparture");
  const lastStopArrival = getOptionalText("lastStopArrival");
  const startLocation = getText("startLocation");
  const endLocation = getText("endLocation");

  // Pola dla brygady szczytowej (II wyjazd i zjazd)
  const startTime2 = getText("startTime2");
  const endTime2 = getText("endTime2");
  const firstStopDeparture2 = getOptionalText("firstStopDeparture2");
  const lastStopArrival2 = getOptionalText("lastStopArrival2");
  const startLocation2 = getText("startLocation2");
  const endLocation2 = getText("endLocation2");

  const driverChanges = getOptionalText("driverChanges");
  const notes = getOptionalText("notes");

  if (!id || !lineId || !brigadeNumber) {
    return NextResponse.json({ message: "Brak wymaganych pól brygady (id, lineId, brigadeNumber)." }, { status: 400 });
  }

  let finalCarrier: string | null = null;
  if (rawCarrier) {
    if (!ALLOWED_CARRIERS.includes(rawCarrier)) {
      return NextResponse.json({ message: "Nieprawidłowy przewoźnik (dozwolone: VMPK, VBP)." }, { status: 400 });
    }
    finalCarrier = rawCarrier;
  }

  const brigadeType = ALLOWED_BRIGADE_TYPES.includes(rawBrigadeType) ? rawBrigadeType : null;
  if (!brigadeType) {
    return NextResponse.json({ message: "Nieprawidłowy typ brygady." }, { status: 400 });
  }

  if (
    !isValidTime(startTime) ||
    !isValidTime(endTime) ||
    !isValidTime(firstStopDeparture) ||
    !isValidTime(lastStopArrival) ||
    !isValidTime(startTime2) ||
    !isValidTime(endTime2) ||
    !isValidTime(firstStopDeparture2) ||
    !isValidTime(lastStopArrival2)
  ) {
    return NextResponse.json({ message: "Nieprawidłowy format godziny (wymagany HH:MM)." }, { status: 400 });
  }

  const lineExists = await prisma.line.findUnique({ where: { id: lineId }, select: { id: true } });
  if (!lineExists) {
    return NextResponse.json({ message: "Wybrana linia nie istnieje." }, { status: 404 });
  }

  try {
    await prisma.brigadeSchedule.update({
      where: { id },
      data: {
        lineId,
        carrier: finalCarrier,
        brigadeType,
        brigadeNumber,
        startTime,
        endTime,
        firstStopDeparture,
        lastStopArrival,
        startLocation,
        endLocation,
        startTime2,
        endTime2,
        firstStopDeparture2,
        lastStopArrival2,
        startLocation2,
        endLocation2,
        driverChanges,
        notes,
      },
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json({ message: "Brygada o tym numerze już istnieje dla wybranej linii." }, { status: 409 });
    }
    if (code === "P2025") {
      return NextResponse.json({ message: "Brygada nie istnieje." }, { status: 404 });
    }
    throw err;
  }

  revalidatePath("/brygady");
  revalidatePath("/panel/zarzad");
  revalidatePath("/panel/kierowca");

  redirect("/panel/zarzad");
}
