import test from "node:test";
import assert from "node:assert/strict";
import {
  SUSPENSION_THRESHOLD,
  computeMissedDutyStats,
  evaluateAutoSuspensionEligibility,
  isExemptFromAutoSuspension,
} from "../src/lib/missedDuties.ts";

test("computeMissedDutyStats: pomija CANCELLED, ACCEPTED i PENDING", () => {
  const today = "2026-12-03";
  const stats = computeMissedDutyStats(
    [
      // Przeszła bez raportu -> zaliczona do zaległych
      { date: new Date("2026-12-01T00:00:00.000Z"), status: "SCHEDULED", report: null },
      // Przeszła z odrzuconym raportem -> zaliczona do zaległych
      { date: new Date("2026-11-30T00:00:00.000Z"), status: "COMPLETED", report: { status: "REJECTED" } },
      // Przeszła anulowana -> pominięta
      { date: new Date("2026-11-29T00:00:00.000Z"), status: "CANCELLED", report: null },
      // Przeszła z raportem PENDING -> pominięta (czeka na zarząd)
      { date: new Date("2026-11-28T00:00:00.000Z"), status: "COMPLETED", report: { status: "PENDING" } },
      // Przeszła z raportem ACCEPTED -> pominięta
      { date: new Date("2026-11-27T00:00:00.000Z"), status: "COMPLETED", report: { status: "ACCEPTED" } },
      // Dzisiejsza bez raportu -> jeszcze nie jest zaległa
      { date: new Date("2026-12-03T00:00:00.000Z"), status: "SCHEDULED", report: null },
    ],
    today
  );

  assert.equal(stats.grossMissedCount, 2);
  assert.equal(stats.compensatedExtraCount, 0);
  assert.equal(stats.netUnfulfilledCount, 2);
});

test("computeMissedDutyStats: służby dodatkowe 1:1 redukują zaległości (tylko ACCEPTED)", () => {
  const today = "2026-12-03";
  const stats = computeMissedDutyStats(
    [
      { date: new Date("2026-11-20T00:00:00.000Z"), status: "MISSED", report: null },
      { date: new Date("2026-11-21T00:00:00.000Z"), status: "MISSED", report: null },
      { date: new Date("2026-11-22T00:00:00.000Z"), status: "MISSED", report: null },
      // Dodatkowa zaakceptowana (-1)
      { date: new Date("2026-11-25T00:00:00.000Z"), status: "COMPLETED", isExtra: true, report: { status: "ACCEPTED" } },
      // Dodatkowa PENDING (nie redukuje jeszcze)
      { date: new Date("2026-11-26T00:00:00.000Z"), status: "COMPLETED", isExtra: true, report: { status: "PENDING" } },
      // Dodatkowa CANCELLED (nie redukuje)
      { date: new Date("2026-11-27T00:00:00.000Z"), status: "CANCELLED", isExtra: true, report: { status: "ACCEPTED" } },
    ],
    today
  );

  assert.equal(stats.grossMissedCount, 3);
  assert.equal(stats.compensatedExtraCount, 1);
  assert.equal(stats.netUnfulfilledCount, 2);
});

test("auto-zawieszanie pomija role WLASCICIEL i ZARZAD nawet przy >= 10 niezaliczonych służbach", () => {
  const today = "2026-12-03";
  const tenMissedDuties = Array.from({ length: SUSPENSION_THRESHOLD }, (_, i) => ({
    date: new Date(Date.UTC(2026, 10, 10 + i)),
    status: "MISSED",
    report: null,
  }));

  assert.equal(isExemptFromAutoSuspension("WLASCICIEL"), true);
  assert.equal(isExemptFromAutoSuspension("ZARZAD"), true);
  assert.equal(isExemptFromAutoSuspension("zarzad"), true);
  assert.equal(isExemptFromAutoSuspension("KIEROWCA"), false);
  assert.equal(isExemptFromAutoSuspension("DYSPOZYTOR"), false);

  const ownerDecision = evaluateAutoSuspensionEligibility(
    { role: "WLASCICIEL", status: "ACCEPTED", duties: tenMissedDuties },
    today
  );
  assert.equal(ownerDecision.shouldSuspend, false);
  assert.equal(ownerDecision.skippedReason, "exempt_role");

  const zarzadDecision = evaluateAutoSuspensionEligibility(
    { role: "ZARZAD", status: "ACCEPTED", duties: tenMissedDuties },
    today
  );
  assert.equal(zarzadDecision.shouldSuspend, false);
  assert.equal(zarzadDecision.skippedReason, "exempt_role");

  const driverDecision = evaluateAutoSuspensionEligibility(
    { role: "KIEROWCA", status: "ACCEPTED", duties: tenMissedDuties },
    today
  );
  assert.equal(driverDecision.shouldSuspend, true);
  assert.equal(driverDecision.skippedReason, null);
  assert.equal(driverDecision.stats.netUnfulfilledCount, SUSPENSION_THRESHOLD);

  const dispatcherDecision = evaluateAutoSuspensionEligibility(
    { role: "DYSPOZYTOR", status: "ACCEPTED", duties: tenMissedDuties },
    today
  );
  assert.equal(dispatcherDecision.shouldSuspend, true);
  assert.equal(dispatcherDecision.skippedReason, null);
});
