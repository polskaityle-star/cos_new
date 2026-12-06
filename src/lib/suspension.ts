import { prisma } from "./prisma";
import { warsawTodayStr } from "./dates";
import { COLORS, notifyUser, syncDiscordRoles } from "./discord";
import {
  AUTO_SUSPENSION_EXEMPT_ROLES,
  SUSPENSION_THRESHOLD,
  computeMissedDutyStats,
  evaluateAutoSuspensionEligibility,
  isExemptFromAutoSuspension,
  type DutyForSuspensionCheck,
  type MissedDutyStats,
} from "./missedDuties";

export {
  AUTO_SUSPENSION_EXEMPT_ROLES,
  SUSPENSION_THRESHOLD,
  computeMissedDutyStats,
  evaluateAutoSuspensionEligibility,
  isExemptFromAutoSuspension,
  type DutyForSuspensionCheck,
  type MissedDutyStats,
};

/**
 * Sprawdza jednego użytkownika i w razie osiągnięcia progu >= 10 niezaliczonych służb netto
 * zawiesza konto oraz zwalnia stały pojazd, logując każdą decyzję.
 * Role WLASCICIEL i ZARZAD są wyłączone z automatycznego zawieszania.
 */
export async function evaluateAndSuspendDriver(
  userId: string,
  reasonSource: string,
  notify = true
): Promise<{ suspended: boolean; netUnfulfilledCount: number }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      role: true,
      status: true,
      suspended: true,
      assignedVehicleId: true,
      duties: {
        select: {
          date: true,
          status: true,
          isExtra: true,
          notes: true,
          report: { select: { status: true } },
        },
      },
    },
  });

  if (!user) {
    return { suspended: false, netUnfulfilledCount: 0 };
  }

  const decision = evaluateAutoSuspensionEligibility(user);
  if (decision.skippedReason !== null) {
    return { suspended: false, netUnfulfilledCount: 0 };
  }

  const { stats } = decision;
  if (!decision.shouldSuspend) {
    return { suspended: false, netUnfulfilledCount: stats.netUnfulfilledCount };
  }

  if (!user.suspended || user.assignedVehicleId) {
    const res = await prisma.user.updateMany({
      where: {
        id: user.id,
        role: { notIn: [...AUTO_SUSPENSION_EXEMPT_ROLES] },
        OR: [{ suspended: false }, { assignedVehicleId: { not: null } }],
      },
      data: {
        suspended: true,
        assignedVehicleId: null,
      },
    });

    if (res.count > 0) {
      console.info(
        `[suspension] Zawieszono konto userId=${user.id} username=${user.username} source=${reasonSource} net=${stats.netUnfulfilledCount} gross=${stats.grossMissedCount} compensated=${stats.compensatedExtraCount}`
      );
      if (notify) {
        try {
          await syncDiscordRoles(user.id);
          await notifyUser(user.id, [
            {
              title: "Konto kierowcy zawieszone",
              color: COLORS.bad,
              description: `Przekroczono limit ${SUSPENSION_THRESHOLD} niezaliczonych służb netto (${stats.netUnfulfilledCount}). Stały pojazd został zwolniony. Możesz złożyć wniosek o odwieszenie (ODWIESZENIE) w panelu kierowcy lub przez Discord.`,
            },
          ]);
        } catch (err) {
          console.error("[suspension] Błąd powiadomienia Discord:", (err as Error)?.message);
        }
      }
      return { suspended: true, netUnfulfilledCount: stats.netUnfulfilledCount };
    }
  }

  return { suspended: user.suspended, netUnfulfilledCount: stats.netUnfulfilledCount };
}

/**
 * Zadanie okresowe (Cron): sprawdza aktywnych użytkowników i zawiesza konta z >= 10 niezaliczonymi służbami netto.
 */
export async function suspendOverdueDrivers(): Promise<{
  checked: number;
  suspendedCount: number;
  suspendedUserIds: string[];
}> {
  const todayStr = warsawTodayStr();
  const candidates = await prisma.user.findMany({
    where: {
      status: "ACCEPTED",
      suspended: false,
      role: { notIn: [...AUTO_SUSPENSION_EXEMPT_ROLES] },
    },
    select: {
      id: true,
      username: true,
      role: true,
      status: true,
      duties: {
        select: {
          date: true,
          status: true,
          isExtra: true,
          notes: true,
          report: { select: { status: true } },
        },
      },
    },
  });

  const suspendedUserIds: string[] = [];

  for (const user of candidates) {
    const decision = evaluateAutoSuspensionEligibility(user, todayStr);
    if (!decision.shouldSuspend) continue;

    const { stats } = decision;
    const updated = await prisma.user.updateMany({
      where: {
        id: user.id,
        suspended: false,
        role: { notIn: [...AUTO_SUSPENSION_EXEMPT_ROLES] },
      },
      data: {
        suspended: true,
        assignedVehicleId: null,
      },
    });
    if (updated.count > 0) {
      suspendedUserIds.push(user.id);
      console.info(
        `[suspension] Zawieszono konto userId=${user.id} username=${user.username} source=cron net=${stats.netUnfulfilledCount} gross=${stats.grossMissedCount} compensated=${stats.compensatedExtraCount}`
      );
      try {
        await syncDiscordRoles(user.id);
        await notifyUser(user.id, [
          {
            title: "Konto kierowcy zawieszone",
            color: COLORS.bad,
            description: `Przekroczono limit ${SUSPENSION_THRESHOLD} niezaliczonych służb netto (${stats.netUnfulfilledCount}). Stały pojazd został zwolniony. Możesz złożyć wniosek o odwieszenie (ODWIESZENIE) w panelu kierowcy lub przez Discord.`,
          },
        ]);
      } catch (err) {
        console.error("[suspension] Błąd powiadomienia Discord (cron):", (err as Error)?.message);
      }
    }
  }

  return {
    checked: candidates.length,
    suspendedCount: suspendedUserIds.length,
    suspendedUserIds,
  };
}
