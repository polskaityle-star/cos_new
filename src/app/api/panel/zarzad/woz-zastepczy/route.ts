import { assertSameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import { requireManagementSession } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canAssignReplacementVehicle, getRoleLabel } from "@/lib/roles";
import { COLORS, notifyUser, runAfter } from "@/lib/discord";

export async function POST(req: Request) {
  const csrfError = assertSameOrigin(req);
  if (csrfError) return csrfError;

  const guard = await requireManagementSession(
    canAssignReplacementVehicle,
    "Brak uprawnień do wyznaczania wozu zastępczego (wymagana rola Mechanik, Sprawdzający, Dyspozytor lub Właściciel)"
  );
  if (!guard.ok) return guard.response;
  const session = guard.session;

  const formData = await req.formData();
  const rawDutyId = formData.get("dutyId");
  const dutyId = typeof rawDutyId === "string" ? rawDutyId.trim() : "";
  const rawRepVehicleId = formData.get("replacementVehicleId");
  const replacementVehicleId = typeof rawRepVehicleId === "string" ? rawRepVehicleId.trim() : "";
  const rawReason = formData.get("reason");
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";

  if (!dutyId) {
    return NextResponse.json({ message: "Brak ID służby" }, { status: 400 });
  }
  if (reason.length > 500) {
    return NextResponse.json({ message: "Powód podmiany może mieć maksymalnie 500 znaków" }, { status: 400 });
  }

  const duty = await prisma.duty.findUnique({
    where: { id: dutyId },
    include: { user: true, vehicle: true, line: true },
  });

  if (!duty) {
    return NextResponse.json({ message: "Służba nie istnieje" }, { status: 404 });
  }

  let repVehicle = null;
  if (replacementVehicleId) {
    repVehicle = await prisma.vehicle.findUnique({
      where: { id: replacementVehicleId },
    });
    if (!repVehicle) {
      return NextResponse.json({ message: "Wskazany pojazd zastępczy nie istnieje" }, { status: 404 });
    }
    if (repVehicle.status !== "SPRAWNY") {
      return NextResponse.json({ message: "Pojazd zastępczy musi mieć status SPRAWNY" }, { status: 400 });
    }
    if (duty.user?.carrier && repVehicle.carrier !== duty.user.carrier) {
      return NextResponse.json({ message: "Pojazd zastępczy należy do innego przewoźnika" }, { status: 400 });
    }
  }

  try {
    await prisma.duty.update({
      where: { id: dutyId },
      data: {
        replacementVehicleId: replacementVehicleId || null,
      },
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2025") {
      return NextResponse.json({ message: "Służba nie istnieje" }, { status: 404 });
    }
    if (code === "P2003") {
      return NextResponse.json({ message: "Nieprawidłowy pojazd zastępczy" }, { status: 400 });
    }
    throw err;
  }

  // Jeśli przydzielono wóz zastępczy, wyślij kierowcy powiadomienie w panelu i na Discorda
  if (repVehicle && duty.user) {
    const senderRole = getRoleLabel(session.user.role);
    const title = `🔄 Przydzielono wóz zastępczy: #${repVehicle.fleetNumber}`;
    const message = `W związku z awarią na linii ${duty.line.number} (brygada: ${duty.brigade || "b/d"}), wyznaczono dla Ciebie pojazd zastępczy: #${repVehicle.fleetNumber} - ${repVehicle.model} (${repVehicle.registration}). ${reason ? `Powód/informacja: ${reason}` : ""}`;
    await prisma.driverNotification.create({
      data: {
        userId: duty.user.id,
        sender: `${session.user.username} (${senderRole})`,
        title,
        message,
      },
    });
    await runAfter(() =>
      notifyUser(duty.user.id, [{ title, description: message, color: COLORS.warn }])
    );
  }

  revalidatePath("/panel/zarzad");
  revalidatePath("/panel/kierowca");

  redirect("/panel/zarzad");
}
