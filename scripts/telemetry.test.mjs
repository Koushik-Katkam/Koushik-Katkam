// Automated zero-dependency regression tests for telemetry boundary math,
// partial-week alignment, streak continuity, PR evidence extraction, and schema invariants.
import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysYmd,
  buildCalendarStats,
  diffDaysYmd,
  extractTargetPrNumbers,
  tzBoundaryIso,
} from "./sync-telemetry.mjs";

function makeSyntheticCalendar(startYmd, numDays, countsByDate = {}) {
  const weeksMap = new Map();
  let curWeek = [];
  for (let i = 0; i < numDays; i++) {
    const date = addDaysYmd(startYmd, i);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const count = countsByDate[date] ?? 0;
    const contributionLevel =
      count === 0
        ? "NONE"
        : count >= 10
          ? "FOURTH_QUARTILE"
          : count >= 5
            ? "THIRD_QUARTILE"
            : count >= 2
              ? "SECOND_QUARTILE"
              : "FIRST_QUARTILE";
    curWeek.push({ date, weekday, contributionCount: count, contributionLevel });
    if (weekday === 6 || i === numDays - 1) {
      weeksMap.set(weeksMap.size, { contributionDays: curWeek });
      curWeek = [];
    }
  }
  return { totalContributions: 999, weeks: [...weeksMap.values()] };
}

test("buildCalendarStats clips 366-day GitHub response down to strict 365 days", () => {
  // Simulate GitHub returning 366 days starting 2025-12-11 (UTC shift before IST 2025-12-12)
  const rawCal = makeSyntheticCalendar("2025-12-11", 366, {
    "2025-12-11": 9, // Out-of-window day that must NOT be counted
    "2026-12-09": 5,
    "2026-12-10": 2,
    "2026-12-11": 0, // Incomplete current day
  });

  const stats = buildCalendarStats(rawCal, {
    windowStart: "2025-12-12",
    windowEnd: "2026-12-11",
    timeZone: "Asia/Kolkata",
    restrictedCount: 3,
  });

  const populatedCells = stats.weeks.join("").replace(/\./g, "").length;
  assert.equal(diffDaysYmd(stats.windowStart, stats.windowEnd) + 1, 365);
  assert.equal(populatedCells, 365);
  assert.equal(stats.weeks[0], ".....00"); // 2025-12-12 Fri + 2025-12-13 Sat
  assert.equal(stats.weeks[stats.weeks.length - 1], "000320."); // Sun..Fri
  assert.equal(stats.total, 7);
  assert.equal(stats.publicContributionsCount, 4);
  assert.equal(stats.restrictedContributionsCount, 3);
  assert.equal(stats.activeDays, 2);
  assert.equal(stats.longestStreak, 2);
  assert.equal(stats.currentStreak, 2);
});

test("buildCalendarStats breaks streak cleanly when yesterday was zero", () => {
  const rawCal = makeSyntheticCalendar("2025-12-12", 365, {
    "2026-12-07": 4,
    "2026-12-08": 4,
    "2026-12-09": 4,
    "2026-12-10": 0,
    "2026-12-11": 0,
  });

  const stats = buildCalendarStats(rawCal, {
    windowStart: "2025-12-12",
    windowEnd: "2026-12-11",
    timeZone: "Asia/Kolkata",
    restrictedCount: 0,
  });

  assert.equal(stats.longestStreak, 3);
  assert.equal(stats.currentStreak, 0);
  assert.equal(stats.scope, "public-only");
});

test("tzBoundaryIso produces exact IST UTC boundaries", () => {
  assert.equal(tzBoundaryIso("2025-12-12", "Asia/Kolkata", false), "2025-12-11T18:30:00Z");
  assert.equal(tzBoundaryIso("2026-12-11", "Asia/Kolkata", true), "2026-12-11T18:29:59Z");
});

test("extractTargetPrNumbers extracts target consolidation PRs and excludes self PR", () => {
  const body =
    "<!-- aas-cycle-close:abc -->\nConsolidated and merged into main via #2972 (also see /pull/2873, excluding #2936).";
  const nums = extractTargetPrNumbers(body, 2936);
  assert.deepEqual(nums, [2972, 2873]);
});
