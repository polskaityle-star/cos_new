import { assertSameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { isUserAdminOrOwner } from "@/lib/roles";
import { warsawTodayStr } from "@/lib/dates";
import { notifyUser, runAfter, COLORS } from "@/lib/discord";

export async function POST(req: Request) {
  const csrfError = assertSameOrigin(req);
  if (csrfError) return csrfError;

  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Brak autoryzacji" }, { status: 401 });
    }

    const formData = await req.formData();
    const requestId = formData.get("requestId") as string;
    const dateStartStr = formData.get("dateStart") as string;
    const dateEndStr = formData.get("dateEnd") as string;
    const reason = formData.get("reason") as string;

    if (!requestId || !dateStartStr || !dateEndStr) {
      return NextResponse.json({ message: "Brak wymaganych danych urlopu." }, { status: 400 });
    }

    if (reason && reason.length > 1000) {
      return NextResponse.json(
        { message: "Uzasadnienie urlopu nie może przekraczać 1000 znaków." },
        { status: 400 }
      );
    }

    const request = await prisma.driverRequest.findUnique({
      where: { id: requestId },
    });

    if (!request || request.type !== "URLOP") {
      return NextResponse.json({ message: "Wniosek urlopowy nie został odnaleziony." }, { status: 404 });
    }

    // Kierowca może edytować swój urlop, a Zarząd/Właściciel każdy urlop
    const isPrivileged = isUserAdminOrOwner(session.user.role);
    if (request.userId !== session.user.id && !isPrivileged) {
      return NextResponse.json({ message: "Brak uprawnień do edycji tego urlopu." }, { status: 403 });
    }

    // Zwykły kierowca może edytować wniosek TYLKO w statusie PENDING
    if (!isPrivileged && request.status !== "PENDING") {
      return NextResponse.json(
        { message: "Możesz edytować wniosek urlopowy tylko w statusie oczekującym (PENDING)." },
        { status: 400 }
      );
    }

    const dStart = new Date(dateStartStr);
    const dEnd = new Date(dateEndStr);

    if (isNaN(dStart.getTime()) || isNaN(dEnd.getTime())) {
      return NextResponse.json({ message: "Nieprawidłowy format daty." }, { status: 400 });
    }

    if (dEnd < dStart) {
      return NextResponse.json(
        { message: "Data zakończenia urlopu nie może być wcześniejsza niż data rozpoczęcia." },
        { status: 400 }
      );
    }

    // Obie daty nie w przeszłości (porównanie napisów YYYY-MM-DD w strefie Europe/Warsaw)
    const todayStr = warsawTodayStr();
    if (dateStartStr.slice(0, 10) < todayStr) {
      return NextResponse.json(
        { message: "Data rozpoczęcia urlopu nie może być w przeszłości." },
        { status: 400 }
      );
    }

    const diffTime = Math.abs(dEnd.getTime() - dStart.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    if (diffDays > 14 && (!reason || reason.trim().length < 5)) {
      return NextResponse.json(
        {
          message: `Urlop przekracza standardowe 14 dni (${diffDays} dni). Wymagane jest szczegółowe uzasadnienie.`,
        },
        { status: 400 }
      );
    }

    const datesChanged =
      request.dateStart?.getTime() !== dStart.getTime() || request.dateEnd?.getTime() !== dEnd.getTime();
    await prisma.driverRequest.update({
      where: { id: requestId },
      data: {
        dateStart: dStart,
        dateEnd: dEnd,
        reason: reason || request.reason,
      },
    });

    // Gdy urlop edytuje ktoś inny niż autor (Zarząd/Właściciel) i zmienił daty - powiadom kierowcę
    if (isPrivileged && request.userId !== session.user.id && datesChanged) {
      await runAfter(async () => {
        await notifyUser(request.userId, [
          {
            title: "Zmiana urlopu",
            color: COLORS.warn,
            fields: [
              { name: "Nowy termin", value: `${dateStartStr} – ${dateEndStr}` },
            ],
          },
        ]);
      });
    }

    revalidatePath("/panel/kierowca");
    revalidatePath("/panel/zarzad");

    const referer = req.headers.get("referer");
    let targetPath = "/panel/kierowca";
    if (referer) {
      try {
        const refUrl = new URL(referer);
        if (refUrl.pathname.startsWith("/panel/zarzad")) {
          targetPath = "/panel/zarzad";
        }
      } catch {
        // ignoruj nieprawidłowy nagłówek Referer
      }
    }
    return NextResponse.redirect(new URL(targetPath, req.url), 303);
  } catch (error) {
    console.error("EDIT VACATION ERROR", error);
    return NextResponse.json({ message: "Błąd serwera podczas edycji urlopu." }, { status: 500 });
  }
}
