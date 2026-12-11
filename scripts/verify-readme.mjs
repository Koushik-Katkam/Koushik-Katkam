// Validates README.md integrity: zero emojis, zero legacy username URLs, stack-checked HTML
// nesting, <picture> dark/light theme parity, directory parity, standards-compliant XML parsing
// (via Python stdlib xml.etree.ElementTree when available + strict fallback), animated WebP
// RIFF/VP8X/ANIM/ANMF chunk decoding, exact 365-day calendar cell parity, per-group freshness
// schema invariants, activity marker ordering/content, and `--check-links` GitHub API checks.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const README_PATH = join(ROOT, "README.md");
const TELEMETRY_PATH = join(ROOT, "data", "telemetry.json");
const CHECK_LINKS = process.argv.includes("--check-links");
const CHECK_EXTERNAL = process.argv.includes("--check-external");

const readme = readFileSync(README_PATH, "utf8");
const errors = [];

function diffDaysYmd(a, b) {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

function stripFencedCodeBlocks(md) {
  return md.replace(/```[\s\S]*?```/g, "");
}

function validateHtmlNesting(htmlText, tagsToCheck) {
  const tracked = new Set(tagsToCheck);
  const stack = [];
  const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*?)?>/g;
  for (const m of htmlText.matchAll(tagRe)) {
    const raw = m[0];
    const tag = m[1].toLowerCase();
    if (!tracked.has(tag)) continue;
    const isClose = raw.startsWith("</");
    const isSelfClose = raw.endsWith("/>");
    if (isSelfClose) continue;
    if (!isClose) {
      stack.push(tag);
    } else {
      const top = stack.pop();
      if (top !== tag) {
        errors.push(`HTML nesting mismatch: expected </${top || "none"}>, found </${tag}>`);
        return;
      }
    }
  }
  if (stack.length > 0) {
    errors.push(`Unclosed HTML tag(s): ${stack.join(", ")}`);
  }
}

function validateSvgMetadata(rel, svg) {
  if (!svg.trimStart().startsWith("<svg ")) {
    errors.push(`Expected <svg> root element in ${rel}`);
  }
  if (!/viewBox="\d+\s+\d+\s+\d+\s+\d+"/.test(svg)) {
    errors.push(`Missing valid viewBox attribute in ${rel}`);
  }
  if (!/role="img"/.test(svg) || !/aria-label="[^"]+"/.test(svg)) {
    errors.push(`Missing role="img" or aria-label in ${rel}`);
  }
}

function validateSvgsWithPythonXml(fullPaths) {
  if (fullPaths.length === 0) return;
  const pyCode = [
    "import sys, xml.etree.ElementTree as ET",
    "for p in sys.argv[1:]:",
    "  root = ET.parse(p).getroot()",
    "  if not root.tag.endswith('svg'): sys.exit(f'Root not svg: {p}')",
  ].join("\n");

  for (const bin of ["python3", "python"]) {
    const probe = spawnSync(bin, ["-c", "import xml.etree.ElementTree"], { encoding: "utf8" });
    if (probe.error || probe.status !== 0) continue;
    const res = spawnSync(bin, ["-c", pyCode, ...fullPaths], { encoding: "utf8" });
    if (res.status !== 0) {
      errors.push(`XML parser (${bin} xml.etree.ElementTree) failed: ${(res.stderr || res.stdout || "").trim()}`);
    }
    return;
  }
  errors.push("Could not locate a working python3 or python interpreter for compliant XML parsing of SVGs.");
}

function validateAnimatedWebp(rel, buf) {
  if (buf.length < 30) {
    errors.push(`WebP file too small: ${rel}`);
    return;
  }
  if (buf.subarray(0, 4).toString("ascii") !== "RIFF" || buf.subarray(8, 12).toString("ascii") !== "WEBP") {
    errors.push(`Invalid RIFF/WEBP header in ${rel}`);
    return;
  }
  const riffSize = buf.readUInt32LE(4);
  if (riffSize + 8 !== buf.length) {
    errors.push(`Corrupt RIFF length in ${rel}: header=${riffSize + 8}, actual=${buf.length}`);
    return;
  }

  let offset = 12;
  let hasVp8x = false;
  let hasAnim = false;
  let frameCount = 0;

  while (offset + 8 <= buf.length) {
    const fourcc = buf.subarray(offset, offset + 4).toString("ascii");
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkSize;
    if (dataEnd > buf.length) {
      errors.push(`Truncated WebP chunk ${fourcc} in ${rel}`);
      return;
    }

    if (fourcc === "VP8X" && chunkSize >= 10) {
      hasVp8x = true;
      const flags = buf[dataStart];
      const animBit = (flags & 0x02) !== 0;
      const widthMinus1 = buf.readUIntLE(dataStart + 4, 3);
      const heightMinus1 = buf.readUIntLE(dataStart + 7, 3);
      if (!animBit || widthMinus1 === 0 || heightMinus1 === 0) {
        errors.push(`WebP VP8X missing animation flag or dimensions in ${rel}`);
      }
    } else if (fourcc === "ANIM") {
      hasAnim = true;
    } else if (fourcc === "ANMF") {
      frameCount += 1;
    }

    offset = dataEnd + (chunkSize % 2);
  }

  if (!hasVp8x || !hasAnim || frameCount < 2) {
    errors.push(`WebP ${rel} is not a valid multi-frame animation (VP8X=${hasVp8x}, ANIM=${hasAnim}, frames=${frameCount})`);
  }
}

// 1. Zero emojis check
const emojiMatch = readme.match(/\p{Extended_Pictographic}/gu);
if (emojiMatch) {
  errors.push(`Found ${emojiMatch.length} emoji(s) in README.md: ${emojiMatch.join(" ")}`);
}

// 2. Zero legacy KatkamKoushik URLs
if (/github\.com\/KatkamKoushik/i.test(readme)) {
  errors.push("Found legacy github.com/KatkamKoushik URL in README.md");
}

// 3. Stack-based HTML nesting validation
validateHtmlNesting(stripFencedCodeBlocks(readme), ["table", "tr", "td", "picture", "a"]);

// 4. Activity marker ordering and content validation
const startMatches = [...readme.matchAll(/<!--START_SECTION:activity-->/g)];
const endMatches = [...readme.matchAll(/<!--END_SECTION:activity-->/g)];
if (startMatches.length !== 1 || endMatches.length !== 1) {
  errors.push(`Expected exactly 1 activity marker pair, found start=${startMatches.length}, end=${endMatches.length}`);
} else if (startMatches[0].index >= endMatches[0].index) {
  errors.push("Activity END marker appears before START marker");
} else {
  const section = readme.slice(startMatches[0].index, endMatches[0].index);
  if (!/^- \*\*\[(Merged|Consolidated|Open)\]\*\* /m.test(section)) {
    errors.push("Activity section missing formatted PR entry");
  }
  if (!/Synced from GitHub API on \d{4}-\d{2}-\d{2}\./.test(section)) {
    errors.push("Activity section missing sync date stamp");
  }
}

// 5. Dark/light <picture> parity and directory parity
for (const m of readme.matchAll(/<picture>([\s\S]*?)<\/picture>/g)) {
  const block = m[1];
  const darkMatch = block.match(/media="\(prefers-color-scheme:\s*dark\)"\s+srcset="([^"]+)"/);
  const lightMatch = block.match(/media="\(prefers-color-scheme:\s*light\)"\s+srcset="([^"]+)"/);
  const imgMatch = block.match(/<img\s+[^>]*src="([^"]+)"/);
  if (!darkMatch || !lightMatch || !imgMatch) {
    errors.push(`Incomplete dark/light <picture> block: ${block.trim().slice(0, 80)}`);
    continue;
  }
  if (darkMatch[1].startsWith("assets/obsidian/") && !lightMatch[1].startsWith("assets/paper/")) {
    errors.push(`Theme mismatch in <picture>: ${darkMatch[1]} vs ${lightMatch[1]}`);
  }
  if (darkMatch[1].replace("assets/obsidian/", "") !== lightMatch[1].replace("assets/paper/", "")) {
    if (!darkMatch[1].endsWith("-dark.webp") || !lightMatch[1].endsWith("-light.webp")) {
      errors.push(`Asset basename mismatch in <picture>: ${darkMatch[1]} vs ${lightMatch[1]}`);
    }
  }
}

const obsidianFiles = readdirSync(join(ROOT, "assets", "obsidian")).sort();
const paperFiles = readdirSync(join(ROOT, "assets", "paper")).sort();
if (JSON.stringify(obsidianFiles) !== JSON.stringify(paperFiles)) {
  errors.push(`Dark/light asset directory mismatch: obsidian=[${obsidianFiles.join(",")}] vs paper=[${paperFiles.join(",")}]`);
}

// 6. Validate all referenced SVG and WebP assets
const assetRefs = new Set([
  ...[...readme.matchAll(/src="(assets\/[^"]+)"/g)].map((m) => m[1]),
  ...[...readme.matchAll(/srcset="(assets\/[^"]+)"/g)].map((m) => m[1]),
]);

if (assetRefs.size === 0) {
  errors.push("Expected local assets referenced in README.md, found none.");
}

const svgPathsToParse = [];
for (const rel of assetRefs) {
  const full = join(ROOT, rel);
  if (!existsSync(full)) {
    errors.push(`Missing referenced asset: ${rel}`);
    continue;
  }
  if (rel.endsWith(".svg")) {
    svgPathsToParse.push(full);
    validateSvgMetadata(rel, readFileSync(full, "utf8"));
  } else if (rel.endsWith(".webp")) {
    validateAnimatedWebp(rel, readFileSync(full));
  }
}
validateSvgsWithPythonXml(svgPathsToParse);

// 7. Validate telemetry.json provenance schema, freshness groups, and exact 365-day cell parity
const telemetry = JSON.parse(readFileSync(TELEMETRY_PATH, "utf8"));
if (!telemetry.live || !telemetry.verifiedManual || !telemetry.projectBenchmarks) {
  errors.push("data/telemetry.json must separate live, verifiedManual, and projectBenchmarks.");
} else {
  const f = telemetry.live.freshness;
  for (const group of ["profile", "upstream", "contributions", "recentActivity"]) {
    const entry = f?.[group];
    if (!entry?.lastSuccessfulSync || !["live", "stale-fallback"].includes(entry?.status)) {
      errors.push(`telemetry.json live.freshness.${group} missing valid lastSuccessfulSync/status`);
    }
  }
  const u = telemetry.live.upstream;
  if (u.skillsMergedPrs !== u.skillsDirectMergedPrs + u.skillsConsolidatedMergedPrs) {
    errors.push("telemetry.json PR sum invariant violated: skillsMergedPrs !== direct + consolidated");
  }
  const c = telemetry.live.contributions;
  if (!c?.windowStart || !c?.windowEnd || !Array.isArray(c.weeks) || c.weeks.length === 0) {
    errors.push("telemetry.json missing explicit contribution date bounds or weeks.");
  } else {
    if (c.weeks.some((w) => !/^[0-4.]{7}$/.test(w))) {
      errors.push("telemetry.json contribution week contains invalid cell symbol or length !== 7.");
    }
    const expectedDays = diffDaysYmd(c.windowStart, c.windowEnd) + 1;
    const populatedCells = c.weeks.join("").replace(/\./g, "").length;
    if (expectedDays !== 365 || populatedCells !== expectedDays) {
      errors.push(
        `telemetry.json calendar window mismatch: expectedDays=${expectedDays} (must be 365), populatedCells=${populatedCells}`
      );
    }
  }
  for (const [k, item] of Object.entries(telemetry.projectBenchmarks)) {
    if (!item?.sourceUrl || !item?.verifiedAt || !item?.limitation) {
      errors.push(`projectBenchmarks.${k} missing sourceUrl, verifiedAt, or limitation`);
    }
  }
}

// 8. Verify Markdown & HTML link formatting
const allUrls = [];
for (const m of readme.matchAll(/\[([^\]]+)\]\(([^)]*)\)/g)) {
  const url = m[2];
  if (!url || /\s/.test(url)) {
    errors.push(`Invalid Markdown link target for [${m[1]}]: "${url}"`);
  } else {
    allUrls.push(url);
  }
}
for (const m of readme.matchAll(/href="([^"]*)"/g)) {
  const url = m[1];
  if (!url || /\s/.test(url)) {
    errors.push(`Invalid HTML href target: "${url}"`);
  } else {
    allUrls.push(url);
  }
}

async function checkLiveLinks() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
  const ghUrls = [...new Set(allUrls.filter((u) => u.startsWith("https://github.com/")))];
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "Koushik-Katkam-Verify" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let checked = 0;
  for (const url of ghUrls) {
    const clean = url.split("?")[0];
    const parts = clean.replace("https://github.com/", "").split("/").filter(Boolean);
    if (parts.length < 1) continue;

    if (parts.length === 1) {
      const res = await fetch(`https://api.github.com/users/${parts[0]}`, { headers });
      if (!res.ok) errors.push(`GitHub user link failed (${res.status}): ${url}`);
      checked += 1;
    } else if (parts.length === 2 && parts[1] !== "pulls") {
      const res = await fetch(`https://api.github.com/repos/${parts[0]}/${parts[1]}`, { headers });
      if (!res.ok) errors.push(`GitHub repo link failed (${res.status}): ${url}`);
      checked += 1;
    } else if (parts.length === 3 && parts[2] === "wiki") {
      const repoRes = await fetch(`https://api.github.com/repos/${parts[0]}/${parts[1]}`, { headers });
      if (!repoRes.ok) {
        errors.push(`GitHub wiki repo failed (${repoRes.status}): ${url}`);
      } else {
        const repoJson = await repoRes.json();
        if (!repoJson.has_wiki) {
          errors.push(`GitHub repo has_wiki=false for linked wiki: ${url}`);
        } else {
          const wikiRes = await fetch(url, { method: "HEAD", redirect: "manual" });
          if (wikiRes.status !== 200) {
            errors.push(`GitHub wiki page did not return 200 OK (got ${wikiRes.status}): ${url}`);
          }
        }
      }
      checked += 1;
    } else if (parts.length === 5 && parts[2] === "releases" && parts[3] === "tag") {
      const tag = parts[4];
      const res = await fetch(
        `https://api.github.com/repos/${parts[0]}/${parts[1]}/releases/tags/${encodeURIComponent(tag)}`,
        { headers }
      );
      if (!res.ok) errors.push(`GitHub release tag link failed (${res.status}): ${url}`);
      checked += 1;
    } else if (parts.length === 4 && parts[2] === "pull") {
      const res = await fetch(`https://api.github.com/repos/${parts[0]}/${parts[1]}/pulls/${parts[3]}`, { headers });
      if (!res.ok) errors.push(`GitHub PR link failed (${res.status}): ${url}`);
      checked += 1;
    }
  }

  if (CHECK_EXTERNAL) {
    const extUrls = [...new Set(allUrls.filter((u) => u.startsWith("https://") && !u.startsWith("https://github.com/")))];
    for (const url of extUrls) {
      try {
        const res = await fetch(url, {
          method: "HEAD",
          headers: { "User-Agent": "Mozilla/5.0 (compatible; LinkChecker/1.0)" },
        });
        console.log(`[external] ${res.status} ${url}`);
      } catch (err) {
        console.warn(`[external error] ${url}: ${err.message}`);
      }
    }
  }

  return checked;
}

if (CHECK_LINKS) {
  const checked = await checkLiveLinks();
  console.log(`Live checked ${checked} GitHub targets (users, repos, PRs, wikis, and release tags).`);
}

if (errors.length > 0) {
  console.error("README verification failed:\n - " + errors.join("\n - "));
  process.exit(1);
}

console.log(
  `Verified README.md cleanly (${assetRefs.size} assets across dual themes/media, W3C XML parsed SVGs, WebP chunks, exact 365-day calendar, stacked HTML nesting, 0 emojis, 0 malformed links).`
);
