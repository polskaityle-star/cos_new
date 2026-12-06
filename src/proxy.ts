import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isPanelApi = pathname.startsWith("/api/panel");
  const isPanelPage = pathname.startsWith("/panel");

  // Sprawdzamy wyłącznie ścieżki panelu i API panelu
  if (!isPanelPage && !isPanelApi) {
    return NextResponse.next();
  }

  // Pobranie tokenu sesji NextAuth (JWT)
  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
  });

  // Brak sesji: 401 dla API, przekierowanie do /login dla stron panelu
  if (!token || !token.id) {
    if (isPanelApi) {
      return NextResponse.json({ message: "Brak autoryzacji" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const role = ((token.role as string) || "").toUpperCase();
  const isSuspended = Boolean(token.suspended);

  // Konto zawieszone nie ma dostępu do panelu ani API zarządu (może korzystać tylko z /panel/kierowca w celu odwieszenia)
  if (isSuspended) {
    if (pathname.startsWith("/panel/zarzad")) {
      return NextResponse.redirect(new URL("/panel/kierowca", req.url));
    }
    if (pathname.startsWith("/api/panel/zarzad")) {
      return NextResponse.json({ message: "Konto jest zawieszone. Brak dostępu do panelu zarządu." }, { status: 403 });
    }
  }

  // Model uprawnień (G9):
  // Rola KIEROWCA ma dostęp wyłącznie do /panel/kierowca oraz /api/panel/kierowca/*.
  // Próba wejścia do /panel/zarzad przekierowuje do /panel/kierowca, a do /api/panel/zarzad zwraca 403.
  // Jest to dodatkowa, początkowa warstwa blokady w edge middleware -
  // rola czytana stąd pochodzi z tokena (sesji) i może być nieaktualna z bazą (zostanie odświeżona podczas getServerSession niżej, jednak samo wejście bez odświeżenia tokena dla 'KIEROWCA' tu zostanie obcięte).
  if (role === "KIEROWCA") {
    if (pathname.startsWith("/panel/zarzad")) {
      return NextResponse.redirect(new URL("/panel/kierowca", req.url));
    }
    if (pathname.startsWith("/api/panel/zarzad")) {
      return NextResponse.json({ message: "Brak uprawnień do panelu zarządu" }, { status: 403 });
    }
  }

  return NextResponse.next();
}

export default proxy;

export const config = {
  matcher: ["/panel/:path*", "/api/panel/:path*"],
};
