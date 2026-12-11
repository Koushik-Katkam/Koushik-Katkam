// Fetches live public GitHub telemetry for Koushik-Katkam, including directly merged PRs,
// maintainer-consolidated PRs (verified against merged target PRs), and the timezone-bounded
// 365-day contribution calendar, then updates data/telemetry.json (`live` section only)
// and injects <!--START_SECTION:activity--> into README.md.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = join(ROOT, "data", "telemetry.json");
const README_PATH = join(ROOT, "README.md");
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

export const LEVEL_MAP = {
  NONE: "0",
  FIRST_QUARTILE: "1",
  SECOND_QUARTILE: "2",
  THIRD_QUARTILE: "3",
  FOURTH_QUARTILE: "4",
};

export function formatDateInTimeZone(date, timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function addDaysYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysYmd(a, b) {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  const ta = Date.UTC(ya, ma - 1, da);
  const tb = Date.UTC(yb, mb - 1, db);
  return Math.round((tb - ta) / 86400000);
}

function getTimeZoneOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === "24" ? "00" : map.hour;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(hour),
    Number(map.minute),
    Number(map.second)
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function tzBoundaryIso(ymd, timeZone, endOfDay = false) {
  const [y, m, d] = ymd.split("-").map(Number);
  const approxUtc = new Date(
    Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0)
  );
  const offset1 = getTimeZoneOffsetMs(approxUtc, timeZone);
  const adjusted = new Date(approxUtc.getTime() - offset1);
  const offset2 = getTimeZoneOffsetMs(adjusted, timeZone);
  const exact = new Date(approxUtc.getTime() - offset2);
  return exact.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function extractTargetPrNumbers(body, selfPrNumber) {
  const nums = new Set();
  for (const m of String(body || "").matchAll(/#(\d+)|\/pull\/(\d+)/g)) {
    const n = Number(m[1] || m[2]);
    if (Number.isInteger(n) && n > 0 && n !== selfPrNumber) {
      nums.add(n);
    }
  }
  return [...nums];
}

export function buildCalendarStats(cal, { windowStart, windowEnd, timeZone, restrictedCount = 0 }) {
  if (!cal || !Array.isArray(cal.weeks) || cal.weeks.length === 0) {
    throw new Error("Invalid contributionCalendar payload.");
  }

  const days = [];
  const weeks = [];

  for (const week of cal.weeks) {
    const slots = [".", ".", ".", ".", ".", ".", "."];
    let hasInWindowDay = false;

    for (const day of week.contributionDays || []) {
      if (
        typeof day.date !== "string" ||
        typeof day.weekday !== "number" ||
        day.weekday < 0 ||
        day.weekday > 6
      ) {
        throw new Error(`Invalid contribution day payload: ${JSON.stringify(day)}`);
      }
      // Strictly clip returned calendar days to the declared rolling window [windowStart, windowEnd]
      // so timezone boundary shifts cannot inflate 365 days into 366 cells.
      if (day.date < windowStart || day.date > windowEnd) {
        continue;
      }
      hasInWindowDay = true;
      slots[day.weekday] = LEVEL_MAP[day.contributionLevel] || "0";
      days.push({
        date: day.date,
        count: Number(day.contributionCount) || 0,
      });
    }

    if (hasInWindowDay) {
      weeks.push(slots.join(""));
    }
  }

  const expectedDays = diffDaysYmd(windowStart, windowEnd) + 1;
  if (days.length !== expectedDays) {
    throw new Error(`Expected ${expectedDays} calendar days in [${windowStart}, ${windowEnd}], got ${days.length}.`);
  }

  days.sort((a, b) => a.date.localeCompare(b.date));

  let total = 0;
  let activeDays = 0;
  let longestStreak = 0;
  let running = 0;
  let prevDate = null;

  for (const day of days) {
    total += day.count;
    if (day.count > 0) {
      activeDays += 1;
      if (prevDate && diffDaysYmd(prevDate, day.date) === 1) {
        running += 1;
      } else {
        running = 1;
      }
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
    prevDate = day.date;
  }

  // Compute current streak without breaking on an incomplete current day in target timezone.
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].date === windowEnd && days[idx].count === 0) {
    idx -= 1;
  }

  let currentStreak = 0;
  let expectedDate = idx >= 0 ? days[idx].date : null;
  while (idx >= 0 && days[idx].count > 0 && days[idx].date === expectedDate) {
    currentStreak += 1;
    expectedDate = addDaysYmd(days[idx].date, -1);
    idx -= 1;
  }

  const safeRestrictedCount = Number(restrictedCount) || 0;
  const publicContributionsCount = Math.max(0, total - safeRestrictedCount);

  return {
    windowStart,
    windowEnd,
    timezone: timeZone,
    scope: safeRestrictedCount > 0 ? "public-plus-restricted-account-setting" : "public-only",
    publicContributionsCount,
    restrictedContributionsCount: safeRestrictedCount,
    total,
    activeDays,
    longestStreak,
    currentStreak,
    weeks,
  };
}

async function ghJson(url, opts = {}) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Koushik-Katkam-Telemetry-Sync",
    ...(opts.headers || {}),
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const res = await fetch(url, { ...opts, headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} on ${url}: ${await res.text()}`);
  }
  return res.json();
}

async function ghGraphql(query, variables) {
  if (!TOKEN) {
    throw new Error("GitHub token required for GraphQL API calls.");
  }
  const json = await ghJson("https://api.github.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (Array.isArray(json.errors) && json.errors.length > 0) {
    const msgs = json.errors.map((e) => e.message || JSON.stringify(e)).join("; ");
    throw new Error(`GitHub GraphQL errors: ${msgs}`);
  }
  if (!json || typeof json.data !== "object" || json.data === null) {
    throw new Error("Invalid empty GraphQL response payload.");
  }
  return json.data;
}

async function searchPrs(q, perPage = 1, page = 1) {
  const data = await ghJson(
    `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=${perPage}&page=${page}`
  );
  if (typeof data?.total_count !== "number" || !Array.isArray(data?.items)) {
    throw new Error(`Malformed search response for query: ${q}`);
  }
  if (data.incomplete_results) {
    throw new Error(`Incomplete search results reported by GitHub for query: ${q}`);
  }
  return data;
}

async function fetchAllPrCommentsGraphql(prId, initialComments) {
  const all = [...(initialComments?.nodes || [])];
  let hasNextPage = Boolean(initialComments?.pageInfo?.hasNextPage);
  let after = initialComments?.pageInfo?.endCursor || null;

  const query = `
    query($id: ID!, $after: String) {
      node(id: $id) {
        ... on PullRequest {
          comments(first: 100, after: $after) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              author { login }
              body
            }
          }
        }
      }
    }
  `;

  while (hasNextPage && after) {
    const data = await ghGraphql(query, { id: prId, after });
    const page = data?.node?.comments;
    if (!page) break;
    all.push(...(page.nodes || []));
    hasNextPage = Boolean(page.pageInfo?.hasNextPage);
    after = page.pageInfo?.endCursor || null;
  }

  return all;
}

async function getConsolidatedPrs(username, repoWithOwner) {
  const [owner, repoName] = repoWithOwner.split("/");
  const targetMergedCache = new Map();

  if (TOKEN) {
    const isTargetPrMergedGql = async (targetNum) => {
      if (targetMergedCache.has(targetNum)) return targetMergedCache.get(targetNum);
      const q = `
        query($owner: String!, $repo: String!, $num: Int!) {
          repository(owner: $owner, name: $repo) {
            pullRequest(number: $num) {
              merged
              state
            }
          }
        }
      `;
      const data = await ghGraphql(q, { owner, repo: repoName, num: targetNum });
      const merged = Boolean(data?.repository?.pullRequest?.merged);
      targetMergedCache.set(targetNum, merged);
      return merged;
    };

    const searchQuery = `
      query($q: String!, $after: String) {
        search(query: $q, type: ISSUE, first: 50, after: $after) {
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            ... on PullRequest {
              id
              number
              title
              url
              closedAt
              repository {
                isPrivate
                nameWithOwner
              }
              comments(first: 100) {
                pageInfo {
                  hasNextPage
                  endCursor
                }
                nodes {
                  author { login }
                  body
                }
              }
            }
          }
        }
      }
    `;

    const allNodes = [];
    let hasNextPage = true;
    let after = null;
    while (hasNextPage) {
      const data = await ghGraphql(searchQuery, {
        q: `is:pr is:closed is:unmerged is:public author:${username} repo:${repoWithOwner}`,
        after,
      });
      const search = data?.search;
      if (!search || !Array.isArray(search.nodes)) {
        throw new Error("Malformed GraphQL search payload in getConsolidatedPrs.");
      }
      allNodes.push(...search.nodes);
      hasNextPage = Boolean(search.pageInfo?.hasNextPage);
      after = search.pageInfo?.endCursor || null;
    }

    const out = [];
    for (const pr of allNodes) {
      if (!pr || pr.repository?.isPrivate) continue;
      const comments = await fetchAllPrCommentsGraphql(pr.id, pr.comments);
      const matchingComments = comments.filter(
        (c) => c.author?.login === owner && /Consolidated and merged into/i.test(c.body || "")
      );
      if (matchingComments.length === 0) continue;

      const candidateTargets = [
        ...new Set(matchingComments.flatMap((c) => extractTargetPrNumbers(c.body, pr.number))),
      ];
      if (candidateTargets.length === 0) continue;

      let verifiedMerged = false;
      for (const targetNum of candidateTargets) {
        if (await isTargetPrMergedGql(targetNum)) {
          verifiedMerged = true;
          break;
        }
      }
      if (!verifiedMerged) continue;

      out.push({
        repo: pr.repository?.nameWithOwner || repoWithOwner,
        number: pr.number,
        state: "consolidated",
        title: pr.title,
        url: pr.url,
        date: (pr.closedAt || "").slice(0, 10),
      });
    }
    return out;
  }

  // REST fallback when running locally without GITHUB_TOKEN
  const isTargetPrMergedRest = async (targetNum) => {
    if (targetMergedCache.has(targetNum)) return targetMergedCache.get(targetNum);
    const prObj = await ghJson(`https://api.github.com/repos/${repoWithOwner}/pulls/${targetNum}`);
    const merged = Boolean(prObj?.merged);
    targetMergedCache.set(targetNum, merged);
    return merged;
  };

  const items = [];
  let page = 1;
  while (true) {
    const res = await searchPrs(
      `is:pr is:closed is:unmerged is:public author:${username} repo:${repoWithOwner}`,
      100,
      page
    );
    items.push(...res.items);
    if (items.length >= res.total_count || res.items.length < 100) break;
    page += 1;
  }

  const out = [];
  for (const item of items) {
    const comments = [];
    let cPage = 1;
    while (true) {
      const batch = await ghJson(`${item.comments_url}?per_page=100&page=${cPage}`);
      if (!Array.isArray(batch)) break;
      comments.push(...batch);
      if (batch.length < 100) break;
      cPage += 1;
    }

    const matchingComments = comments.filter(
      (c) => c.user?.login === owner && /Consolidated and merged into/i.test(c.body || "")
    );
    if (matchingComments.length === 0) continue;

    const candidateTargets = [
      ...new Set(matchingComments.flatMap((c) => extractTargetPrNumbers(c.body, item.number))),
    ];
    if (candidateTargets.length === 0) continue;

    let verifiedMerged = false;
    for (const targetNum of candidateTargets) {
      if (await isTargetPrMergedRest(targetNum)) {
        verifiedMerged = true;
        break;
      }
    }
    if (!verifiedMerged) continue;

    out.push({
      repo: repoWithOwner,
      number: item.number,
      state: "consolidated",
      title: item.title,
      url: item.html_url,
      date: (item.closed_at || item.updated_at || "").slice(0, 10),
    });
  }
  return out;
}

async function getContributionCalendar(username, timeZone) {
  if (!TOKEN) {
    throw new Error("GITHUB_TOKEN missing; skipping contribution calendar fetch.");
  }

  const windowEnd = formatDateInTimeZone(new Date(), timeZone);
  const windowStart = addDaysYmd(windowEnd, -364);
  const fromIso = tzBoundaryIso(windowStart, timeZone, false);
  const toIso = tzBoundaryIso(windowEnd, timeZone, true);

  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          hasAnyRestrictedContributions
          restrictedContributionsCount
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                weekday
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
  `;

  const data = await ghGraphql(query, { login: username, from: fromIso, to: toIso });
  const cc = data?.user?.contributionsCollection;
  return buildCalendarStats(cc?.contributionCalendar, {
    windowStart,
    windowEnd,
    timeZone,
    restrictedCount: cc?.restrictedContributionsCount || 0,
  });
}

function repoFromApiUrl(apiRepoUrl) {
  return String(apiRepoUrl || "").replace("https://api.github.com/repos/", "");
}

function formatActivityMarkdown(items, syncedAt) {
  const lines = items.map((it) => {
    const tag =
      it.state === "consolidated"
        ? "Consolidated"
        : it.state === "merged"
          ? "Merged"
          : "Open";
    return `- **[${tag}]** [${it.repo}#${it.number}](${it.url}) (${it.date}) — ${it.title}`;
  });
  lines.push(`- <sub>Synced from GitHub API on ${syncedAt.slice(0, 10)}.</sub>`);
  return lines.join("\n");
}

function updateReadmeFeed(items, syncedAt) {
  const startTag = "<!--START_SECTION:activity-->";
  const endTag = "<!--END_SECTION:activity-->";
  const readme = readFileSync(README_PATH, "utf8");
  const startIdx = readme.indexOf(startTag);
  const endIdx = readme.indexOf(endTag);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return false;

  const replacement = `${startTag}\n${formatActivityMarkdown(items, syncedAt)}\n${endTag}`;
  const nextReadme = readme.slice(0, startIdx) + replacement + readme.slice(endIdx + endTag.length);
  if (nextReadme !== readme) {
    writeFileSync(README_PATH, nextReadme, "utf8");
    return true;
  }
  return false;
}

async function safeFetch(label, fn) {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    console.warn(`[telemetry warning] ${label}: ${err.message}`);
    return { ok: false, error: err };
  }
}

async function main() {
  const prev = JSON.parse(readFileSync(DATA_PATH, "utf8"));
  if (!prev?.username || !prev?.live?.upstream?.skillsRepo) {
    throw new Error("Invalid data/telemetry.json schema: missing username or live.upstream.skillsRepo.");
  }

  const username = prev.username;
  const timeZone = prev.timezone || "Asia/Kolkata";
  const skillsRepo = prev.live.upstream.skillsRepo;

  const [userRes, mergedRes, openRes, latestMergedRes, latestOpenRes, consolidatedRes, calendarRes] =
    await Promise.all([
      safeFetch("user profile", async () => {
        const u = await ghJson(`https://api.github.com/users/${username}`);
        if (typeof u?.public_repos !== "number") {
          throw new Error("Missing numeric public_repos in user API response.");
        }
        return u;
      }),
      safeFetch("skills direct merged PRs", () =>
        searchPrs(`is:pr is:merged is:public author:${username} repo:${skillsRepo}`, 1)
      ),
      safeFetch("skills open PRs", () =>
        searchPrs(`is:pr is:open is:public author:${username} repo:${skillsRepo}`, 1)
      ),
      safeFetch("latest public merged PR feed", () =>
        searchPrs(`is:pr is:merged is:public author:${username} -user:${username}`, 5)
      ),
      safeFetch("latest public open PR feed", () =>
        searchPrs(`is:pr is:open is:public author:${username} -user:${username}`, 3)
      ),
      safeFetch("consolidated PRs", () => getConsolidatedPrs(username, skillsRepo)),
      safeFetch("contribution calendar", () => getContributionCalendar(username, timeZone)),
    ]);

  const anySucceeded = [
    userRes,
    mergedRes,
    openRes,
    latestMergedRes,
    latestOpenRes,
    consolidatedRes,
    calendarRes,
  ].some((r) => r.ok);
  if (!anySucceeded) {
    throw new Error("All telemetry API requests failed; aborting without modifying telemetry.json.");
  }

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const prevLive = prev.live;
  const prevUpstream = prevLive.upstream;
  const prevFreshness = prevLive.freshness || {};

  const skillsDirectMergedPrs = mergedRes.ok
    ? mergedRes.value.total_count
    : prevUpstream.skillsDirectMergedPrs;
  const consolidated = consolidatedRes.ok ? consolidatedRes.value : null;
  const skillsConsolidatedMergedPrs = consolidated
    ? consolidated.length
    : prevUpstream.skillsConsolidatedMergedPrs;
  const skillsMergedPrs = skillsDirectMergedPrs + skillsConsolidatedMergedPrs;
  const skillsOpenPrs = openRes.ok ? openRes.value.total_count : prevUpstream.skillsOpenPrs;

  const mapPr = (item, state) => ({
    repo: repoFromApiUrl(item.repository_url),
    number: item.number,
    state,
    title: item.title,
    url: item.html_url,
    date: (item.closed_at || item.updated_at || item.created_at).slice(0, 10),
  });

  let nextActivity = prevLive.recentActivity;
  const activityFresh = latestMergedRes.ok && latestOpenRes.ok && consolidatedRes.ok;
  if (latestMergedRes.ok || latestOpenRes.ok || consolidatedRes.ok) {
    const directMergedItems = latestMergedRes.ok
      ? (latestMergedRes.value.items || []).map((i) => mapPr(i, "merged"))
      : [];
    const openItems = latestOpenRes.ok
      ? (latestOpenRes.value.items || []).map((i) => mapPr(i, "open"))
      : [];
    const consolidatedItems = consolidated || prevLive.recentActivity.filter((i) => i.state === "consolidated");
    const landedItems = [...consolidatedItems, ...directMergedItems].sort(
      (a, b) => b.date.localeCompare(a.date) || b.number - a.number
    );
    const candidateActivity = [...openItems.slice(0, 2), ...landedItems].slice(0, 5);
    if (candidateActivity.length > 0) {
      nextActivity = candidateActivity;
    }
  }

  const upstreamFresh = mergedRes.ok && openRes.ok && consolidatedRes.ok;
  const fallbackSync = prevLive.syncedAt || prev.updatedAt;
  const freshness = {
    profile: {
      lastSuccessfulSync: userRes.ok ? nowIso : prevFreshness.profile?.lastSuccessfulSync || fallbackSync,
      status: userRes.ok ? "live" : "stale-fallback",
    },
    upstream: {
      lastSuccessfulSync: upstreamFresh
        ? nowIso
        : prevFreshness.upstream?.lastSuccessfulSync || fallbackSync,
      status: upstreamFresh ? "live" : "stale-fallback",
    },
    contributions: {
      lastSuccessfulSync: calendarRes.ok
        ? nowIso
        : prevFreshness.contributions?.lastSuccessfulSync || fallbackSync,
      status: calendarRes.ok ? "live" : "stale-fallback",
    },
    recentActivity: {
      lastSuccessfulSync: activityFresh
        ? nowIso
        : prevFreshness.recentActivity?.lastSuccessfulSync || fallbackSync,
      status: activityFresh ? "live" : "stale-fallback",
    },
  };

  const nextLive = {
    syncedAt: nowIso,
    source: prevLive.source,
    freshness,
    publicRepos: userRes.ok ? userRes.value.public_repos : prevLive.publicRepos,
    upstream: {
      ...prevUpstream,
      skillsDirectMergedPrs,
      skillsConsolidatedMergedPrs,
      skillsMergedPrs,
      skillsOpenPrs,
      totalMergedUpstreamPrs: skillsMergedPrs,
      totalOpenUpstreamPrs: skillsOpenPrs,
    },
    contributions: calendarRes.ok ? calendarRes.value : prevLive.contributions,
    recentActivity: nextActivity,
  };

  const stripTimestamps = (doc) =>
    JSON.stringify({
      ...doc,
      updatedAt: "",
      live: {
        ...doc.live,
        syncedAt: "",
        freshness: Object.fromEntries(
          Object.entries(doc.live.freshness || {}).map(([k, v]) => [k, { ...v, lastSuccessfulSync: "" }])
        ),
      },
    });

  const dataOrStatusChanged = stripTimestamps(prev) !== stripTimestamps({ ...prev, live: nextLive });
  let effectiveSyncedAt = prevLive.syncedAt || prev.updatedAt;

  if (dataOrStatusChanged) {
    effectiveSyncedAt = nowIso;
    const nextDoc = {
      ...prev,
      updatedAt: nowIso,
      live: nextLive,
    };
    writeFileSync(DATA_PATH, JSON.stringify(nextDoc, null, 2) + "\n", "utf8");
    console.log("Telemetry updated:", nextDoc.live.upstream);
  } else {
    console.log("Telemetry unchanged; keeping existing data/telemetry.json.");
  }

  const readmeUpdated = updateReadmeFeed(nextLive.recentActivity, effectiveSyncedAt);
  if (readmeUpdated) {
    console.log("Updated README.md live activity section.");
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
