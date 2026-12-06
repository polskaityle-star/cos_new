import { assertSameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import { requireActiveDriverSession } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export async function POST(req: Request) {
  const csrfError = assertSameOrigin(req);
  if (csrfError) return csrfError;

  const guard = await requireActiveDriverSession();
  if (!guard.ok) return guard.response;
  const session = guard.session;

  const formData = await req.formData();
  const rawNotificationId = formData.get("notificationId");
  const notificationId = typeof rawNotificationId === "string" ? rawNotificationId.trim() : "";
  const rawReplyText = formData.get("replyText");
  const replyText = typeof rawReplyText === "string" ? rawReplyText.trim() : "";

  if (!notificationId || !replyText) {
    return NextResponse.json({ message: "Brak ID wiadomości lub treści odpowiedzi" }, { status: 400 });
  }
  if (replyText.length > 2000) {
    return NextResponse.json({ message: "Odpowiedź może mieć maksymalnie 2000 znaków" }, { status: 400 });
  }

  const notification = await prisma.driverNotification.findUnique({
    where: { id: notificationId },
  });

  if (!notification || notification.userId !== session.user.id || notification.direction !== "TO_DRIVER") {
    return NextResponse.json({ message: "Nie znaleziono wiadomości lub brak uprawnień" }, { status: 404 });
  }
  if (notification.reply) {
    return NextResponse.json({ message: "Na tę wiadomość udzielono już odpowiedzi" }, { status: 409 });
  }

  const senderBadge = session.user.badgeNumber ? ` [${session.user.badgeNumber}]` : "";
  const replyAuthor = `${session.user.username}${senderBadge}`;

  await prisma.driverNotification.update({
    where: { id: notificationId },
    data: {
      reply: replyText,
      repliedAt: new Date(),
      replyBy: replyAuthor,
    },
  });

  revalidatePath("/panel/kierowca");
  revalidatePath("/panel/zarzad");

  redirect("/panel/kierowca#wiadomosci");
}
