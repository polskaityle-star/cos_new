export const SUSPENSION_THRESHOLD = 10;

export const AUTO_SUSPENSION_EXEMPT_ROLES = ["WLASCICIEL", "ZARZAD"] as const;

export interface DutyForSuspensionCheck {
  date: Date;
  status: string;
  isExtra?: boolean;
  notes?: string | null;
  report?: { status?: string | null } | null;
}

export interface MissedDutyStats {
  grossMissedCount: number;
  compensatedExtraCount: number;
  netUnfulfilledCount: number;
}

function getWarsawDateStr(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(date);
}

/**
 * Sprawdza, czy rola użytkownika jest wyłączona z automatycznego zawieszania
 * (Właściciel i Zarząd nie podlegają auto-zawieszeniu w cronie ani po odrzuceniu raportu).
 */
export function isExemptFromAutoSuspension(role?: string | null): boolean {
  if (!role) return false;
  const normalized = role.trim().toUpperCase();
  return (AUTO_SUSPENSION_EXEMPT_ROLES as readonly string[]).includes(normalized);
}

/**
 * Wspólna funkcja licząca niezaliczone służby netto:
 * - pomija służby CANCELLED,
 * - pomija służby dodatkowe,
 * - traktuje raporty ACCEPTED oraz PENDING jako rozliczone (nie karze kierowcy za raport czekający na zarząd),
 * - odejmuje zaliczone służby dodatkowe (1:1).
 */
export function computeMissedDutyStats(
  duties: DutyForSuspensionCheck[],
  todayStr: string = getWarsawDateStr(new Date())
): MissedDutyStats {
  const grossMissedDuties = duties.filter((d) => {
    if (d.status === "CANCELLED") return false;
    const dDateStr = getWarsawDateStr(new Date(d.date));
    const isExtraDuty = Boolean(d.isExtra || d.notes?.toLowerCase().includes("dodatkow"));
    if (dDateStr < todayStr && !isExtraDuty) {
      const isAcceptedOrPending = d.report?.status === "ACCEPTED" || d.report?.status === "PENDING";
      return !isAcceptedOrPending;
    }
    return false;
  });

  const compensatedExtraDuties = duties.filter((d) => {
    if (d.status === "CANCELLED") return false;
    const isExtraDuty = Boolean(d.isExtra || d.notes?.toLowerCase().includes("dodatkow"));
    return isExtraDuty && d.report?.status === "ACCEPTED";
  });

  const netUnfulfilledCount = Math.max(0, grossMissedDuties.length - compensatedExtraDuties.length);

  return {
    grossMissedCount: grossMissedDuties.length,
    compensatedExtraCount: compensatedExtraDuties.length,
    netUnfulfilledCount,
  };
}

/**
 * Wspólna decyzja o automatycznym zawieszeniu konta (używana przez reviewReport oraz cron):
 * pomija użytkowników niezaakceptowanych oraz role WLASCICIEL i ZARZAD.
 */
export function evaluateAutoSuspensionEligibility(
  user: {
    role?: string | null;
    status?: string | null;
    duties: DutyForSuspensionCheck[];
  },
  todayStr?: string
): { shouldSuspend: boolean; skippedReason: "not_accepted" | "exempt_role" | null; stats: MissedDutyStats } {
  const emptyStats: MissedDutyStats = {
    grossMissedCount: 0,
    compensatedExtraCount: 0,
    netUnfulfilledCount: 0,
  };

  if (user.status !== "ACCEPTED") {
    return { shouldSuspend: false, skippedReason: "not_accepted", stats: emptyStats };
  }

  if (isExemptFromAutoSuspension(user.role)) {
    return { shouldSuspend: false, skippedReason: "exempt_role", stats: emptyStats };
  }

  const stats = computeMissedDutyStats(user.duties, todayStr);
  return {
    shouldSuspend: stats.netUnfulfilledCount >= SUSPENSION_THRESHOLD,
    skippedReason: null,
    stats,
  };
}
