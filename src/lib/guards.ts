import { NextResponse } from "next/server";
import { getServerSession, type Session } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type RoleCheckFn = (role?: string | null, username?: string | null) => boolean;

export type SessionGuardResult =
  | { ok: true; session: Session }
  | { ok: false; response: NextResponse };

/** Sprawdza w bazie, czy użytkownik jest zaakceptowany i nie jest zawieszony. */
export async function isUserSuspendedOrInactiveInDb(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { status: true, suspended: true },
  });
  return !user || user.status !== "ACCEPTED" || user.suspended;
}

/**
 * Wymaga aktywnej, niezawieszonej sesji kierowcy (do akcji mutujących poza wnioskiem ODWIESZENIE).
 */
export async function requireActiveDriverSession(): Promise<SessionGuardResult> {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return {
      ok: false,
      response: NextResponse.json({ message: "Brak autoryzacji" }, { status: 401 }),
    };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { status: true, suspended: true },
  });

  if (!dbUser || dbUser.status !== "ACCEPTED") {
    return {
      ok: false,
      response: NextResponse.json({ message: "Konto nie jest aktywne." }, { status: 403 }),
    };
  }

  if (dbUser.suspended) {
    return {
      ok: false,
      response: NextResponse.json(
        { message: "Twoje konto jest zawieszone. Możesz złożyć wyłącznie wniosek o odwieszenie." },
        { status: 403 }
      ),
    };
  }

  return { ok: true, session };
}

/**
 * Wymaga uprawnień zarządu/personelu oraz weryfikuje w bazie, że konto jest ACCEPTED i nie jest zawieszone.
 */
export async function requireManagementSession(
  hasRole: RoleCheckFn,
  forbiddenMessage = "Brak uprawnień"
): Promise<SessionGuardResult> {
  const session = await getServerSession(authOptions);
  if (!session?.user || !hasRole(session.user.role, session.user.username)) {
    return {
      ok: false,
      response: NextResponse.json({ message: forbiddenMessage }, { status: 403 }),
    };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { status: true, suspended: true, role: true },
  });

  if (!dbUser || dbUser.status !== "ACCEPTED") {
    return {
      ok: false,
      response: NextResponse.json({ message: "Konto nie jest aktywne." }, { status: 403 }),
    };
  }

  if (dbUser.suspended) {
    return {
      ok: false,
      response: NextResponse.json(
        { message: "Konto jest zawieszone. Brak dostępu do panelu zarządu." },
        { status: 403 }
      ),
    };
  }

  if (!hasRole(dbUser.role, session.user.username)) {
    return {
      ok: false,
      response: NextResponse.json({ message: forbiddenMessage }, { status: 403 }),
    };
  }

  return { ok: true, session };
}
