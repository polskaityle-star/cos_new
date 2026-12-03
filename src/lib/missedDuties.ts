export const SUSPENSION_THRESHOLD = 10;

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
