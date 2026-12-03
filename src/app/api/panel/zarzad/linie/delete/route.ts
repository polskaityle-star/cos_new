import { assertSameOrigin } from "@/lib/csrf";
import { NextResponse } from "next/server";
import { requireManagementSession } from "@/lib/guards";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canManageLines } from "@/lib/roles";

export async function POST(req: Request) {
  const csrfError = assertSameOrigin(req);
  if (csrfError) return csrfError;

  const guard = await requireManagementSession(canManageLines);
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");

  if (!id) {
    return NextResponse.json({ message: "Brak ID linii" }, { status: 400 });
  }

  const [dutiesCount, brigadesCount] = await Promise.all([
    prisma.duty.count({ where: { lineId: id } }),
    prisma.brigadeSchedule.count({ where: { lineId: id } }),
  ]);

  if (dutiesCount > 0 || brigadesCount > 0) {
    return NextResponse.json(
      {
        message: `Nie można usunąć linii: ma powiązane służby (${dutiesCount}) lub brygady (${brigadesCount}).`,
      },
      { status: 409 }
    );
  }

  try {
    await prisma.line.delete({
      where: { id },
    });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "P2025") {
      return NextResponse.json({ message: "Linia nie istnieje." }, { status: 404 });
    }
    if (code === "P2003") {
      return NextResponse.json({ message: "Nie można usunąć linii powiązanej z innymi rekordami." }, { status: 409 });
    }
    throw err;
  }

  revalidatePath("/linie");
  revalidatePath("/brygady");
  revalidatePath("/panel/zarzad");

  redirect("/panel/zarzad");
}
