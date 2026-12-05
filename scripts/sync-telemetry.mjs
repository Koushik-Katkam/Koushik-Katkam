// Fetches live public GitHub telemetry for Koushik-Katkam (merged/open PRs & repo count)
// and updates data/telemetry.json without fabricating metrics.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = join(ROOT, "data", "telemetry.json");
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";

async function ghJson(url) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Koushik-Katkam-Telemetry-Sync",
  };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} on ${url}: ${await res.text()}`);
  }
  return res.json();
}

async function searchCount(q) {
  const data = await ghJson(`https://api.github.com/search/issues?q=${encodeURIComponent(q)}&per_page=1`);
  return data.total_count ?? 0;
}

async function main() {
  const prev = JSON.parse(readFileSync(DATA_PATH, "utf8"));
  const user = await ghJson(`https://api.github.com/users/${prev.username}`);

  const [skillsMergedPrs, skillsOpenPrs, fossasiaMergedPrs, fossasiaOpenPrs] = await Promise.all([
    searchCount(`is:pr is:merged author:${prev.username} repo:${prev.opensource.skillsRepo}`),
    searchCount(`is:pr is:open author:${prev.username} repo:${prev.opensource.skillsRepo}`),
    searchCount(`is:pr is:merged author:${prev.username} org:fossasia`),
    searchCount(`is:pr is:open author:${prev.username} org:fossasia`),
  ]);

  const next = {
    ...prev,
    publicRepos: user.public_repos ?? prev.publicRepos,
    opensource: {
      ...prev.opensource,
      fossasiaMergedPrs,
      fossasiaOpenPrs,
      skillsMergedPrs,
      skillsOpenPrs,
      totalMergedUpstreamPrs: skillsMergedPrs + fossasiaMergedPrs,
      totalOpenUpstreamPrs: skillsOpenPrs + fossasiaOpenPrs,
    },
  };

  // Preserve updatedAt only when counts actually change so CI doesn't create noisy commits
  const changed = JSON.stringify({ ...prev, updatedAt: "" }) !== JSON.stringify({ ...next, updatedAt: "" });
  if (changed) {
    next.updatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
    writeFileSync(DATA_PATH, JSON.stringify(next, null, 2) + "\n", "utf8");
    console.log("Telemetry updated:", next.opensource);
  } else {
    console.log("Telemetry unchanged; keeping existing data/telemetry.json.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
