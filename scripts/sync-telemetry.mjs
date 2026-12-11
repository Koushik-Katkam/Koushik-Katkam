// Fetches live public GitHub telemetry for Koushik-Katkam, including directly merged PRs,
// maintainer-consolidated PRs, and the 365-day contribution calendar, then updates
// data/telemetry.json and injects <!--START_SECTION:activity--> into README.md.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = join(ROOT, "data", "telemetry.json");
const README_PATH = join(ROOT, "README.md");
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

const LEVEL_MAP = {
  NONE: "0",
  FIRST_QUARTILE: "1",
  SECOND_QUARTILE: "2",
  THIRD_QUARTILE: "3",
  FOURTH_QUARTILE: "4",
};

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

async function searchPrs(q, perPage = 1) {
  return ghJson(`https://api.github.com/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=${perPage}`);
}

async function getConsolidatedPrs(username, repoWithOwner) {
  const owner = repoWithOwner.split("/")[0];
  if (TOKEN) {
    const query = `
      query($q: String!) {
        search(query: $q, type: ISSUE, first: 50) {
          nodes {
            ... on PullRequest {
              number
              title
              url
              closedAt
              comments(last: 10) {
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
    const gql = await ghJson("https://api.github.com/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        variables: { q: `is:pr is:closed is:unmerged author:${username} repo:${repoWithOwner}` },
      }),
    });
    const nodes = gql?.data?.search?.nodes || [];
    return nodes
      .filter((pr) =>
        (pr.comments?.nodes || []).some(
          (c) => c.author?.login === owner && /Consolidated and merged into/i.test(c.body || "")
        )
      )
      .map((pr) => ({
        repo: repoWithOwner,
        number: pr.number,
        state: "consolidated",
        title: pr.title,
        url: pr.url,
        date: (pr.closedAt || "").slice(0, 10),
      }));
  }

  const search = await searchPrs(`is:pr is:closed is:unmerged author:${username} repo:${repoWithOwner}`, 30);
  const out = [];
  for (const item of search.items || []) {
    const comments = await ghJson(item.comments_url);
    const hit = (comments || []).some(
      (c) => c.user?.login === owner && /Consolidated and merged into/i.test(c.body || "")
    );
    if (hit) {
      out.push({
        repo: repoWithOwner,
        number: item.number,
        state: "consolidated",
        title: item.title,
        url: item.html_url,
        date: (item.closed_at || item.updated_at || "").slice(0, 10),
      });
    }
  }
  return out;
}

async function getContributionCalendar(username) {
  if (!TOKEN) return null;
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
  `;
  const gql = await ghJson("https://api.github.com/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: username } }),
  });
  const cal = gql?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!cal) return null;

  let activeDays = 0;
  let longestStreak = 0;
  let currentStreak = 0;
  const weeks = [];

  for (const week of cal.weeks || []) {
    let row = "";
    for (const day of week.contributionDays || []) {
      row += LEVEL_MAP[day.contributionLevel] || "0";
      if (day.contributionCount > 0) {
        activeDays += 1;
        currentStreak += 1;
        if (currentStreak > longestStreak) longestStreak = currentStreak;
      } else {
        currentStreak = 0;
      }
    }
    weeks.push(row);
  }

  return {
    total: cal.totalContributions ?? 0,
    activeDays,
    longestStreak,
    currentStreak,
    weeks,
  };
}

function repoFromApiUrl(apiRepoUrl) {
  return apiRepoUrl.replace("https://api.github.com/repos/", "");
}

function formatActivityMarkdown(items, updatedAt) {
  const lines = items.map((it) => {
    const tag =
      it.state === "consolidated"
        ? "Consolidated"
        : it.state === "merged"
          ? "Merged"
          : "Open";
    return `- **[${tag}]** [${it.repo}#${it.number}](${it.url}) (${it.date}) — ${it.title}`;
  });
  lines.push(`- <sub>Synced from GitHub API on ${updatedAt.slice(0, 10)}.</sub>`);
  return lines.join("\n");
}

function updateReadmeFeed(items, updatedAt) {
  const startTag = "<!--START_SECTION:activity-->";
  const endTag = "<!--END_SECTION:activity-->";
  const readme = readFileSync(README_PATH, "utf8");
  const startIdx = readme.indexOf(startTag);
  const endIdx = readme.indexOf(endTag);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return false;

  const replacement = `${startTag}\n${formatActivityMarkdown(items, updatedAt)}\n${endTag}`;
  const nextReadme = readme.slice(0, startIdx) + replacement + readme.slice(endIdx + endTag.length);
  if (nextReadme !== readme) {
    writeFileSync(README_PATH, nextReadme, "utf8");
    return true;
  }
  return false;
}

async function main() {
  const prev = JSON.parse(readFileSync(DATA_PATH, "utf8"));
  const user = await ghJson(`https://api.github.com/users/${prev.username}`);

  const [skillsMerged, skillsOpen, latestMergedFeed, latestOpenFeed, consolidated, calendar] = await Promise.all([
    searchPrs(`is:pr is:merged author:${prev.username} repo:${prev.opensource.skillsRepo}`, 1),
    searchPrs(`is:pr is:open author:${prev.username} repo:${prev.opensource.skillsRepo}`, 1),
    searchPrs(`is:pr is:merged author:${prev.username} -user:${prev.username}`, 5),
    searchPrs(`is:pr is:open author:${prev.username} -user:${prev.username}`, 3),
    getConsolidatedPrs(prev.username, prev.opensource.skillsRepo),
    getContributionCalendar(prev.username),
  ]);

  const mapPr = (item, state) => ({
    repo: repoFromApiUrl(item.repository_url),
    number: item.number,
    state,
    title: item.title,
    url: item.html_url,
    date: (item.closed_at || item.updated_at || item.created_at).slice(0, 10),
  });

  const directMergedItems = (latestMergedFeed.items || []).map((i) => mapPr(i, "merged"));
  const landedItems = [...consolidated, ...directMergedItems].sort(
    (a, b) => b.date.localeCompare(a.date) || b.number - a.number
  );
  const openItems = (latestOpenFeed.items || []).map((i) => mapPr(i, "open"));
  const recentActivity = [...openItems.slice(0, 2), ...landedItems].slice(0, 5);

  const skillsDirectMergedPrs = skillsMerged.total_count ?? prev.opensource.skillsDirectMergedPrs ?? 0;
  const skillsConsolidatedMergedPrs = consolidated.length;
  const skillsMergedPrs = skillsDirectMergedPrs + skillsConsolidatedMergedPrs;
  const skillsOpenPrs = skillsOpen.total_count ?? prev.opensource.skillsOpenPrs;

  const next = {
    ...prev,
    publicRepos: user.public_repos ?? prev.publicRepos,
    opensource: {
      ...prev.opensource,
      skillsDirectMergedPrs,
      skillsConsolidatedMergedPrs,
      skillsMergedPrs,
      skillsOpenPrs,
      totalMergedUpstreamPrs: skillsMergedPrs,
      totalOpenUpstreamPrs: skillsOpenPrs,
    },
    contributions: calendar || prev.contributions,
    recentActivity: recentActivity.length > 0 ? recentActivity : prev.recentActivity,
  };

  const changed = JSON.stringify({ ...prev, updatedAt: "" }) !== JSON.stringify({ ...next, updatedAt: "" });
  if (changed) {
    next.updatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    writeFileSync(DATA_PATH, JSON.stringify(next, null, 2) + "\n", "utf8");
    console.log("Telemetry updated:", next.opensource);
  } else {
    console.log("Telemetry unchanged; keeping existing data/telemetry.json.");
  }

  const readmeUpdated = updateReadmeFeed(next.recentActivity, next.updatedAt);
  if (readmeUpdated) {
    console.log("Updated README.md live activity section.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
