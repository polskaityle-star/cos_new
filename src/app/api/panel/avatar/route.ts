import { assertSameOrigin } from "@/lib/csrf";
import { detectUploadKind } from "@/lib/files";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const ALLOWED_GET_MIME = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const ALLOWED_REDIRECT_HOSTS = ["cdn.discordapp.com", "media.discordapp.net", "images.unsplash.com"];
const MAX_AVATAR_BYTES = 1.5 * 1024 * 1024; // ~1.5 MB
const MAX_AVATAR_URL_LENGTH = 512;

function isValidImageBufferForMime(buffer: Buffer, mime: string): boolean {
  if (buffer.length === 0) return false;
  if (mime === "image/gif") {
    const header = buffer.subarray(0, 6).toString("ascii");
    return header === "GIF87a" || header === "GIF89a";
  }
  const detected = detectUploadKind(buffer);
  return Boolean(detected && `image/${detected}` === mime);
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return new NextResponse("Brak ID użytkownika", {
        status: 400,
        headers: { "X-Content-Type-Options": "nosniff" },
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { avatar: true },
    });

    if (!user || !user.avatar) {
      return new NextResponse("Brak awatara", {
        status: 404,
        headers: { "X-Content-Type-Options": "nosniff" },
      });
    }

    // Jeśli to zewnętrzny URL
    if (user.avatar.startsWith("https://") || user.avatar.startsWith("http://")) {
      try {
        const url = new URL(user.avatar);
        if (url.protocol === "https:" && ALLOWED_REDIRECT_HOSTS.includes(url.hostname)) {
          return NextResponse.redirect(url.toString(), 307);
        }
      } catch {
        // nieprawidłowy URL
      }

      return new NextResponse("Nieprawidłowy format", {
        status: 400,
        headers: { "X-Content-Type-Options": "nosniff" },
      });
    }

    // Jeśli to base64 data URL
    if (user.avatar.startsWith("data:")) {
      const commaIndex = user.avatar.indexOf(",");
      if (commaIndex !== -1) {
        const header = user.avatar.substring(0, commaIndex);
        const base64Data = user.avatar.substring(commaIndex + 1);
        const mimeMatch = header.match(/data:([^;]+)/);
        const mime = mimeMatch ? mimeMatch[1].toLowerCase() : "";

        if (!ALLOWED_GET_MIME.includes(mime)) {
          return new NextResponse("Niedozwolony format MIME", {
            status: 400,
            headers: { "X-Content-Type-Options": "nosniff" },
          });
        }

        const buffer = Buffer.from(base64Data, "base64");
        if (!isValidImageBufferForMime(buffer, mime)) {
          return new NextResponse("Nieprawidłowa zawartość obrazu", {
            status: 400,
            headers: { "X-Content-Type-Options": "nosniff" },
          });
        }

        return new NextResponse(buffer, {
          headers: {
            "Content-Type": mime,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=86400, stale-while-revalidate=43200",
          },
        });
      }
    }

    return new NextResponse("Nieprawidłowy format", {
      status: 400,
      headers: { "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    console.error("GET AVATAR ERROR", error);
    return new NextResponse("Błąd serwera", {
      status: 500,
      headers: { "X-Content-Type-Options": "nosniff" },
    });
  }
}

export async function POST(req: Request) {
  const csrfError = assertSameOrigin(req);
  if (csrfError) return csrfError;

  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user) {
      return NextResponse.json({ message: "Brak autoryzacji" }, { status: 401 });
    }

    const body = await req.json();
    const avatar = body?.avatar;
    if (!avatar || typeof avatar !== "string") {
      return NextResponse.json({ message: "Nieprawidłowy format zdjęcia" }, { status: 400 });
    }

    const trimmed = avatar.trim();

    // Akceptujemy wyłącznie dozwolone hosty https:// (do 512 znaków) lub bezpieczne data URI obrazów
    let isValidHttps = false;
    if (trimmed.startsWith("https://")) {
      if (trimmed.length > MAX_AVATAR_URL_LENGTH) {
        return NextResponse.json(
          { message: `Adres URL awatara nie może przekraczać ${MAX_AVATAR_URL_LENGTH} znaków.` },
          { status: 400 }
        );
      }
      try {
        const parsed = new URL(trimmed);
        isValidHttps =
          parsed.protocol === "https:" &&
          !parsed.username &&
          !parsed.password &&
          ALLOWED_REDIRECT_HOSTS.includes(parsed.hostname);
      } catch {
        isValidHttps = false;
      }
    }

    const dataUriMatch = trimmed.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
    let isValidDataUri = false;
    if (dataUriMatch) {
      const mime = dataUriMatch[1].toLowerCase();
      const buffer = Buffer.from(dataUriMatch[2], "base64");
      if (buffer.length > MAX_AVATAR_BYTES) {
        return NextResponse.json(
          { message: "Rozmiar awatara przekracza dopuszczalny limit (~1.5 MB)." },
          { status: 400 }
        );
      }
      isValidDataUri = isValidImageBufferForMime(buffer, mime);
    }

    if (!isValidHttps && !isValidDataUri) {
      return NextResponse.json(
        {
          message:
            "Niedozwolony format awatara. Dozwolone wyłącznie linki https:// (Discord / Unsplash) lub obrazy PNG/JPEG/WebP/GIF.",
        },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: session.user.id },
      data: { avatar: trimmed },
    });

    const publicUrl = isValidHttps
      ? trimmed
      : `/api/panel/avatar?userId=${session.user.id}&t=${Date.now()}`;

    return NextResponse.json({ success: true, avatar: publicUrl });
  } catch (error) {
    console.error("AVATAR UPDATE ERROR", error);
    return NextResponse.json({ message: "Błąd zapisu zdjęcia profilowego" }, { status: 500 });
  }
}
