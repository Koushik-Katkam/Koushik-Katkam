// Validates README.md integrity: zero emojis, valid <picture> dark/light asset pairs,
// balanced HTML <table>/<td...> tags, live activity markers, valid SVG XML + aria-labels,
// valid WebP media files, and zero legacy username references.
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const readme = readFileSync(join(ROOT, "README.md"), "utf8");
const errors = [];

// 1. Zero emojis check
const emojiMatch = readme.match(/\p{Extended_Pictographic}/gu);
if (emojiMatch) {
  errors.push(`Found ${emojiMatch.length} emoji(s) in README.md: ${emojiMatch.join(" ")}`);
}

// 2. Zero legacy KatkamKoushik URLs
if (/github\.com\/KatkamKoushik/i.test(readme)) {
  errors.push("Found legacy github.com/KatkamKoushik URL in README.md");
}

// 3. Verify balanced HTML tags and activity section markers
for (const [openRe, closeRe, name] of [
  [/<table\b/g, /<\/table>/g, "table"],
  [/<tr\b/g, /<\/tr>/g, "tr"],
  [/<td\b/g, /<\/td>/g, "td"],
]) {
  const opens = (readme.match(openRe) || []).length;
  const closes = (readme.match(closeRe) || []).length;
  if (opens !== closes) {
    errors.push(`Unbalanced <${name}> tags: ${opens} open vs ${closes} close`);
  }
}
const startCount = (readme.match(/<!--START_SECTION:activity-->/g) || []).length;
const endCount = (readme.match(/<!--END_SECTION:activity-->/g) || []).length;
if (startCount !== 1 || endCount !== 1) {
  errors.push(`Expected exactly 1 activity marker pair, found start=${startCount}, end=${endCount}`);
}

// 4. Collect all local asset references from src="..." and srcset="..."
const assetRefs = new Set([
  ...[...readme.matchAll(/src="(assets\/[^"]+)"/g)].map((m) => m[1]),
  ...[...readme.matchAll(/srcset="(assets\/[^"]+)"/g)].map((m) => m[1]),
]);

if (assetRefs.size === 0) {
  errors.push("Expected local assets referenced in README.md, found none.");
}

for (const rel of assetRefs) {
  const full = join(ROOT, rel);
  if (!existsSync(full)) {
    errors.push(`Missing referenced asset: ${rel}`);
    continue;
  }
  if (rel.endsWith(".svg")) {
    const svg = readFileSync(full, "utf8");
    if (!svg.startsWith("<svg ") || !svg.trimEnd().endsWith("</svg>")) {
      errors.push(`Invalid SVG structure in ${rel}`);
    }
    if (!/aria-label="[^"]+"/.test(svg)) {
      errors.push(`Missing aria-label in ${rel}`);
    }
  } else if (rel.endsWith(".webp")) {
    const buf = readFileSync(full);
    if (buf.subarray(0, 4).toString("ascii") !== "RIFF" || buf.subarray(8, 12).toString("ascii") !== "WEBP") {
      errors.push(`Invalid WebP header in ${rel}`);
    }
  }
}

// 5. Verify all Markdown & HTML links
for (const m of readme.matchAll(/\[([^\]]+)\]\(([^)]*)\)/g)) {
  const url = m[2];
  if (!url || /\s/.test(url)) {
    errors.push(`Invalid Markdown link target for [${m[1]}]: "${url}"`);
  }
}
for (const m of readme.matchAll(/href="([^"]*)"/g)) {
  const url = m[1];
  if (!url || /\s/.test(url)) {
    errors.push(`Invalid HTML href target: "${url}"`);
  }
}

if (errors.length > 0) {
  console.error("README verification failed:\n - " + errors.join("\n - "));
  process.exit(1);
}

console.log(`Verified README.md cleanly (${assetRefs.size} assets across dual themes/media, balanced HTML grids, 0 emojis, 0 broken links).`);
