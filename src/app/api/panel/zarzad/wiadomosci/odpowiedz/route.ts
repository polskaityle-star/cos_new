import { assertSameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import { requireManagementSession } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { COLORS, notifyUser, runAfter } from "@/lib/discord";
import { canAccessManagementPanel, getRoleLabel } from "@/lib/roles";

export async function POST(req: Request) {
  const csrfError = assertSameOrigin(req);
  if (csrfError) return csrfError;

  const guard = await requireManagementSession(canAccessManagementPanel);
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

  const existing = await prisma.driverNotification.findUnique({
    where: { id: notificationId },
  });
  if (!existing) {
    return NextResponse.json({ message: "Wiadomość nie istnieje" }, { status: 404 });
  }
  if (existing.direction !== "TO_MANAGEMENT") {
    return NextResponse.json({ message: "Nieprawidłowy kierunek wiadomości" }, { status: 400 });
  }
  if (existing.reply) {
    return NextResponse.json({ message: "Na tę wiadomość udzielono już odpowiedzi" }, { status: 409 });
  }

  const roleLabel = getRoleLabel(session.user.role);
  const badge = session.user.badgeNumber ? ` [${session.user.badgeNumber}]` : "";
  const replyAuthor = `${session.user.username}${badge} (${roleLabel})`;

  const updated = await prisma.driverNotification.update({
    where: { id: notificationId },
    data: {
      reply: replyText,
      repliedAt: new Date(),
      replyBy: replyAuthor,
    },
  });

  await runAfter(() =>
    notifyUser(updated.userId, [
      { title: `Odpowiedź na: ${updated.title}`, description: replyText, color: COLORS.info, fields: [{ name: "Od", value: replyAuthor }] },
    ])
  );

  revalidatePath("/panel/zarzad");
  revalidatePath("/panel/kierowca");

  redirect("/panel/zarzad#wiadomosci");
}
