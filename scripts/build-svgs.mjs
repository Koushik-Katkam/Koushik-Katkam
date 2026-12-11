// Generates deterministic dual-theme SVGs (assets/obsidian/*.svg + assets/paper/*.svg)
// driven by data/telemetry.json: full-width hero banner, 520x195 2-column bento cards,
// and pill action buttons. Zero external dependencies.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const telemetry = JSON.parse(readFileSync(join(ROOT, "data", "telemetry.json"), "utf8"));

const THEMES = {
  obsidian: {
    bg: "#07080d",
    surf: "#0e1017",
    line: "#1c1f2b",
    edge: "#2a2e3f",
    dot: "#181b26",
    w: "#f4f4f5",
    s: "#a1a1aa",
    m: "#71717a",
    t: "#e4e4e7",
    a: "#ffffff",
    pillText: "#d4d4d8",
    subText: "#a1a1aa",
    glowOp: ".08",
    heat: ["#141722", "#2a2e3f", "#52525b", "#a1a1aa", "#f4f4f5"],
  },
  paper: {
    bg: "#fafafa",
    surf: "#f4f4f5",
    line: "#e4e4e7",
    edge: "#d4d4d8",
    dot: "#e4e4e7",
    w: "#09090b",
    s: "#52525b",
    m: "#71717a",
    t: "#18181b",
    a: "#09090b",
    pillText: "#27272a",
    subText: "#52525b",
    glowOp: ".05",
    heat: ["#f4f4f5", "#d4d4d8", "#a1a1aa", "#52525b", "#09090b"],
  },
};

const SANS_STACK = `ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif`;
const MONO_STACK = `ui-monospace,"SFMono-Regular",Menlo,Consolas,"Liberation Mono",monospace`;

const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const MONO_EM = 0.61;
const monoW = (str, size) => str.length * size * MONO_EM;
const pillHalf = (label, size = 12) => Math.round(monoW(label, size) + 22) / 2;

const curve = (x1, y1, x2, y2) => {
  const k = (x2 - x1) / 2;
  return `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`;
};

const arrow = (x, y, color) =>
  `<path d="M${x} ${y}l6 -6M${x + 1.5} ${y - 6}h4.5v4.5" fill="none" stroke="${color}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`;

function buildThemeAssets(themeName, C) {
  const OUT = join(ROOT, "assets", themeName);
  mkdirSync(OUT, { recursive: true });

  const BASE_CSS = `.sans{font-family:${SANS_STACK}}
.mono{font-family:${MONO_STACK}}
.p{fill:none;stroke:${C.t};stroke-width:2;stroke-linecap:round;stroke-dasharray:6 200;stroke-dashoffset:8}
@keyframes breathe{50%{opacity:.35}}
.breathe{animation:breathe 2.8s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.p{opacity:0}}`;

  const svgDoc = (w, h, label, css, body) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">` +
    `<style>${BASE_CSS}${css}</style>${body}</svg>\n`;

  function surface(w, h, glow, uid) {
    const [gx, gy, gr] = glow;
    const id = `${themeName}-${uid}`;
    return (
      `<defs>` +
      `<pattern id="dots-${id}" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="1" fill="${C.dot}"/></pattern>` +
      `<radialGradient id="fade-${id}" cx="${gx}" cy="${gy}" r="${gr}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
      `<radialGradient id="glow-${id}" cx="${gx}" cy="${gy}" r="${gr}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${C.t}" stop-opacity="${C.glowOp}"/><stop offset="1" stop-color="${C.t}" stop-opacity="0"/></radialGradient>` +
      `<mask id="m-${id}"><rect width="${w}" height="${h}" fill="url(#fade-${id})"/></mask>` +
      `<filter id="blur-${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
      `</defs>` +
      `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="${C.bg}" stroke="${C.line}"/>` +
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="12" fill="url(#dots-${id})" mask="url(#m-${id})"/>` +
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="12" fill="url(#glow-${id})"/>`
    );
  }

  function pill(label, cx, cy, { size = 12, cls = "", stroke = C.edge, color = C.pillText, delay } = {}) {
    const w = Math.round(monoW(label, size) + 22);
    const h = size + 15;
    const st = delay === undefined ? "" : ` style="animation-delay:${delay.toFixed(2)}s"`;
    return (
      `<g class="${cls}">` +
      `<rect${st} x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="7" fill="${C.surf}" stroke="${stroke}"/>` +
      `<text class="mono" x="${cx}" y="${cy + size * 0.35}" font-size="${size}" fill="${color}" text-anchor="middle">${esc(label)}</text>` +
      `</g>`
    );
  }

  function banner() {
    const W = 960;
    const H = 330;
    const uid = "banner";
    const gid = `${themeName}-${uid}`;
    const src = [526, 165];
    const core = [604, 165];
    const hubs = [
      ["rust+py", 726, 108],
      ["ts+edge", 726, 224],
    ];
    const nodes = [
      ["schemasense", 0, 862, 66],
      ["k2-vision", 0, 862, 146],
      ["resq-vault", 1, 862, 218],
      ["guardai", 1, 862, 272],
    ];

    const cHalf = pillHalf("koushik", 12);
    const inEdge = curve(src[0] + 4, src[1], core[0] - cHalf, core[1]);
    const toHub = hubs.map(([n, x, y]) => curve(core[0] + cHalf, core[1], x - pillHalf(n), y));
    const toNode = nodes.map(([n, hi, x, y]) =>
      curve(hubs[hi][1] + pillHalf(hubs[hi][0]), hubs[hi][2], x - pillHalf(n), y)
    );
    const edges = [inEdge, ...toHub, ...toNode];

    const DUR = 4.8;
    const pulses = nodes
      .map((n, i) => {
        const delay = -(i * DUR) / nodes.length;
        const seg = [inEdge, toHub[n[1]], toNode[i]];
        return seg
          .map(
            (d, k) =>
              `<path class="p s${k}" pathLength="100" style="animation-delay:${delay.toFixed(2)}s" d="${d}"/>`
          )
          .join("");
      })
      .join("");

    const css = `.s0,.s1,.s2{animation:${DUR}s linear infinite}
.s0{animation-name:s0}.s1{animation-name:s1}.s2{animation-name:s2}
@keyframes s0{0%{stroke-dashoffset:8}22%,100%{stroke-dashoffset:-102}}
@keyframes s1{0%,22%{stroke-dashoffset:8}50%,100%{stroke-dashoffset:-102}}
@keyframes s2{0%,50%{stroke-dashoffset:8}78%,100%{stroke-dashoffset:-102}}
.hit rect{animation:hit ${DUR}s linear infinite}
@keyframes hit{0%,76%,100%{stroke:${C.edge}}82%{stroke:${C.t}}}
.ring{transform-box:fill-box;transform-origin:center;animation:ring 2.8s ease-out infinite}
@keyframes ring{0%{transform:scale(.6);opacity:.9}100%{transform:scale(2.6);opacity:0}}`;

    const body =
      surface(W, H, [715, 165, 340], uid) +
      `<text class="mono" x="48" y="96" font-size="12" fill="${C.t}" letter-spacing=".05em">github.com/Koushik-Katkam</text>` +
      `<text class="sans" x="46" y="152" font-size="48" font-weight="600" fill="${C.w}" letter-spacing="-.03em">Koushik Katkam</text>` +
      `<text class="sans" x="48" y="188" font-size="17" fill="${C.subText}">Applied AI, Systems &amp; Full-Stack Engineering</text>` +
      `<text class="mono" x="48" y="218" font-size="12" fill="${C.s}">Python · Rust · TypeScript · Flutter · Kotlin · Go</text>` +
      `<rect x="48.5" y="242.5" width="356" height="28" rx="14" fill="${C.surf}" stroke="${C.line}"/>` +
      `<circle class="ring" cx="65" cy="256.5" r="3.5" fill="none" stroke="${C.t}"/>` +
      `<circle cx="65" cy="256.5" r="3" fill="${C.t}"/>` +
      `<text class="mono" x="78" y="260.5" font-size="11" fill="${C.s}">B.Tech Data Science @ KUCET · <tspan fill="${C.w}">Open-Source</tspan> Builder</text>` +
      `<g fill="none" stroke="${C.edge}" stroke-width="1">${edges.map((d) => `<path d="${d}"/>`).join("")}</g>` +
      `<g filter="url(#blur-${gid})">${pulses}</g>` +
      `<circle cx="${src[0]}" cy="${src[1]}" r="4" fill="${C.a}"/>` +
      `<circle class="ring" style="stroke:${C.a}" cx="${src[0]}" cy="${src[1]}" r="4" fill="none" stroke="${C.a}"/>` +
      pill("koushik", core[0], core[1], { size: 12, stroke: C.t, color: C.w }) +
      hubs.map(([n, x, y]) => pill(n, x, y)).join("") +
      nodes
        .map(([n, , x, y], i) =>
          pill(n, x, y, { cls: "hit", color: C.s, delay: -(i * DUR) / nodes.length })
        )
        .join("");

    return svgDoc(
      W,
      H,
      "Koushik Katkam — Applied AI, Systems and Full-Stack Engineering. Python, Rust, TypeScript, Flutter, Kotlin, Go.",
      css,
      body
    );
  }

  // Compact corner artwork in bottom-right (x: 410..492, y: 144..174) for 520x195 bento cards
  function miniMatrixArt() {
    const cols = 7;
    const rows = 2;
    const step = 3.2 / (cols * rows);
    let out = "";
    for (let i = 0; i < cols * rows; i++) {
      const cx = 420 + (i % cols) * 11;
      const cy = 152 + Math.floor(i / cols) * 11;
      out += `<circle cx="${cx}" cy="${cy}" r="2.1" style="animation-delay:${(i * step).toFixed(2)}s"/>`;
    }
    return `<g class="mx" fill="${C.edge}">${out}</g>`;
  }
  const MATRIX_CSS = `.mx circle{animation:lit 3.2s linear infinite}@keyframes lit{0%{fill:${C.t}}16%,100%{fill:${C.edge}}}`;

  function miniTreeArt(uid) {
    const gid = `${themeName}-${uid}`;
    const d1 = curve(410, 158, 448, 148);
    const d2 = curve(410, 158, 448, 168);
    const d3 = curve(448, 148, 488, 144);
    const d4 = curve(448, 168, 488, 172);
    return (
      `<g fill="none" stroke="${C.edge}">${[d1, d2, d3, d4].map((d) => `<path d="${d}"/>`).join("")}</g>` +
      `<g filter="url(#blur-${gid})"><path class="p t0" pathLength="100" d="${d1}"/><path class="p t1" pathLength="100" d="${d3}"/></g>` +
      `<circle cx="410" cy="158" r="3.5" fill="${C.t}"/>` +
      `<circle cx="448" cy="148" r="2.5" fill="${C.bg}" stroke="${C.s}"/>` +
      `<circle cx="448" cy="168" r="2.5" fill="${C.bg}" stroke="${C.s}"/>` +
      `<circle cx="488" cy="144" r="2" fill="${C.m}"/>` +
      `<circle cx="488" cy="172" r="2" fill="${C.m}"/>`
    );
  }
  const TREE_CSS = `.t0,.t1{animation:3s linear infinite}.t0{animation-name:t0}.t1{animation-name:t1}
@keyframes t0{0%{stroke-dashoffset:8}40%,100%{stroke-dashoffset:-102}}
@keyframes t1{0%,40%{stroke-dashoffset:8}80%,100%{stroke-dashoffset:-102}}`;

  function miniCorridorArt(uid) {
    const gid = `${themeName}-${uid}`;
    const path1 = "M408 168 C430 144, 464 172, 488 148";
    return (
      `<path d="${path1}" fill="none" stroke="${C.edge}" stroke-width="1.4" stroke-dasharray="3 3"/>` +
      `<g filter="url(#blur-${gid})"><path class="p cr" pathLength="100" d="${path1}"/></g>` +
      `<circle cx="408" cy="168" r="3.2" fill="${C.bg}" stroke="${C.t}" stroke-width="1.4"/>` +
      `<circle class="breathe" cx="488" cy="148" r="3.5" fill="${C.bg}" stroke="${C.a}" stroke-width="1.4"/>`
    );
  }
  const CORRIDOR_CSS = `.cr{animation:cr 3.2s linear infinite}@keyframes cr{0%{stroke-dashoffset:8}75%,100%{stroke-dashoffset:-102}}`;

  function miniRadarArt() {
    const cx = 468;
    const cy = 156;
    return (
      `<circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="${C.line}"/>` +
      `<circle cx="${cx}" cy="${cy}" r="10" fill="none" stroke="${C.edge}" stroke-dasharray="2 3"/>` +
      `<g class="sweep"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - 18}" stroke="${C.t}" stroke-width="1.5"/></g>` +
      `<circle cx="${cx}" cy="${cy}" r="2.5" fill="${C.t}"/>`
    );
  }
  const RADAR_CSS = `.sweep{transform-origin:468px 156px;animation:sweep 5s linear infinite}@keyframes sweep{to{transform:rotate(360deg)}}`;

  function miniWaveArt() {
    const hs = [10, 18, 26, 14, 24, 16, 12, 22, 14];
    const out = hs
      .map(
        (h, i) =>
          `<rect x="${414 + i * 9}" y="${158 - h / 2}" width="4" height="${h}" rx="2" style="animation-delay:-${((i * 0.25) % 1.4).toFixed(2)}s"/>`
      )
      .join("");
    return `<g class="wv" fill="${C.t}">${out}</g>`;
  }
  const WAVE_CSS = `.wv rect{transform-box:fill-box;transform-origin:center;animation:wv 1.5s ease-in-out infinite}@keyframes wv{50%{transform:scaleY(.45)}}`;

  function miniCycloneArt() {
    const cx = 468;
    const cy = 156;
    return (
      `<g class="spin-slow">` +
      `<path d="M${cx} ${cy - 16} A16 16 0 0 1 ${cx + 16} ${cy}" fill="none" stroke="${C.t}" stroke-width="1.5" stroke-linecap="round"/>` +
      `<path d="M${cx} ${cy + 16} A16 16 0 0 1 ${cx - 16} ${cy}" fill="none" stroke="${C.t}" stroke-width="1.5" stroke-linecap="round"/>` +
      `</g>` +
      `<circle class="breathe" cx="${cx}" cy="${cy}" r="3.5" fill="${C.a}"/>`
    );
  }
  const CYCLONE_CSS = `.spin-slow{transform-origin:468px 156px;animation:spin 10s linear infinite}@keyframes spin{to{transform:rotate(-360deg)}}`;

  function miniHubArt() {
    const cx = 468;
    const cy = 156;
    const r = 16;
    const spokes = [0, 1, 2, 3, 4, 5].map((i) => {
      const ang = (i / 6) * Math.PI * 2;
      return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    });
    return (
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.line}" stroke-dasharray="2 4"/>` +
      `<g class="orbit">${spokes
        .map(
          ([x, y], i) =>
            `<circle class="breathe" style="animation-delay:-${(i * 0.4).toFixed(2)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" fill="${C.bg}" stroke="${C.t}"/>`
        )
        .join("")}</g>` +
      `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${C.a}"/>`
    );
  }
  const HUB_CSS = `.orbit{transform-origin:468px 156px;animation:orbit 28s linear infinite}@keyframes orbit{to{transform:rotate(360deg)}}`;

  // 520x195 2-Column Bento Card Template
  const BW = 520;
  const BH = 195;
  function bentoCard({ uid, kicker, title, body, link, stat, statLabel, statSize = 36, art, css = "", label }) {
    const lines = Array.isArray(body) ? body : [body];
    const content =
      `<text class="mono" x="28" y="34" font-size="11" fill="${C.s}" letter-spacing=".07em">${esc(kicker)}</text>` +
      `<text class="sans" x="492" y="${statSize >= 32 ? 46 : 44}" font-size="${statSize}" font-weight="600" fill="${C.w}" text-anchor="end" letter-spacing="-.03em">${esc(stat)}</text>` +
      `<text class="mono" x="492" y="64" font-size="10" fill="${C.m}" text-anchor="end" letter-spacing=".07em">${esc(statLabel)}</text>` +
      `<text class="sans" x="27" y="74" font-size="22" font-weight="600" fill="${C.w}" letter-spacing="-.02em">${esc(title)}</text>` +
      lines
        .map((l, i) => `<text class="sans" x="28" y="${104 + i * 20}" font-size="14" fill="${C.s}">${esc(l)}</text>`)
        .join("") +
      `<text class="mono" x="28" y="164" font-size="12" fill="${C.t}">${esc(link)}</text>` +
      arrow(28 + link.length * 12 * 0.56 + 6, 163, C.t) +
      art(uid);

    return svgDoc(BW, BH, label, css, surface(BW, BH, [420, 145, 220], uid) + content);
  }

  function button(label) {
    const size = 13;
    const h = 40;
    const w = Math.round(monoW(label, size) + 64);
    const body =
      `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="8" fill="${C.bg}" stroke="${C.edge}"/>` +
      `<circle cx="18" cy="20" r="3" fill="${C.t}"/>` +
      `<text class="mono" x="30" y="24.5" font-size="${size}" fill="${C.w}">${esc(label)}</text>` +
      arrow(w - 22, 23, C.s);
    return svgDoc(w, h, label, "", body);
  }

  function heatmapCard() {
    const c = telemetry.live?.contributions || {
      windowStart: "",
      windowEnd: "",
      timezone: "Asia/Kolkata",
      total: 0,
      activeDays: 0,
      longestStreak: 0,
      currentStreak: 0,
      weeks: [],
    };
    const W = 840;
    const H = 196;
    const uid = "heat";
    const weeks = c.weeks || [];
    const cell = 11;
    const gap = 3.5;
    const step = cell + gap;
    const gridW = Math.max(weeks.length, 1) * step - gap;
    const x0 = Math.round((W - gridW) / 2);
    const y0 = 60;

    let cells = "";
    weeks.forEach((wStr, wi) => {
      for (let di = 0; di < wStr.length; di++) {
        if (wStr[di] === ".") continue;
        const lvl = Number(wStr[di]) || 0;
        const x = (x0 + wi * step).toFixed(1);
        const y = (y0 + di * step).toFixed(1);
        const cls = lvl === 4 ? ` class="breathe" style="animation-delay:${((wi % 6) * 0.35).toFixed(2)}s"` : "";
        cells += `<rect${cls} x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${C.heat[lvl]}"/>`;
      }
    });

    let legend = `<text class="mono" x="${W - 142}" y="176" font-size="10" fill="${C.m}">Less</text>`;
    for (let l = 0; l < 5; l++) {
      legend += `<rect x="${W - 110 + l * 14}" y="167" width="10" height="10" rx="2" fill="${C.heat[l]}"/>`;
    }
    legend += `<text class="mono" x="${W - 36}" y="176" font-size="10" fill="${C.m}" text-anchor="end">More</text>`;

    const fresh = telemetry.live?.freshness?.contributions;
    const syncDate = (fresh?.lastSuccessfulSync || telemetry.live?.syncedAt || telemetry.updatedAt || "").slice(0, 10);
    const staleTag = fresh?.status === "stale-fallback" ? " · STALE" : "";
    const scopeLabel =
      (c.restrictedContributionsCount || 0) > 0
        ? `${c.publicContributionsCount ?? c.total} public + ${c.restrictedContributionsCount} private anonymized`
        : `${c.total} public only`;
    const footerLeft = syncDate
      ? `github.com/${telemetry.username} · ${scopeLabel} · synced ${syncDate}`
      : `github.com/${telemetry.username} · ${scopeLabel}`;

    const windowLabel =
      c.windowStart && c.windowEnd ? `${c.windowStart} .. ${c.windowEnd} · 365D IST${staleTag}` : "LAST 365 DAYS";
    const statsLine = `${c.total} CONTRIBUTIONS · ${c.activeDays} ACTIVE DAYS · ${c.longestStreak}D STREAK`;
    const body =
      surface(W, H, [420, 100, 320], uid) +
      `<text class="mono" x="34" y="38" font-size="11" fill="${C.s}" letter-spacing=".08em">CONTRIBUTION LOG · ${esc(windowLabel)}</text>` +
      `<text class="mono" x="${W - 34}" y="38" font-size="11" fill="${C.w}" text-anchor="end" letter-spacing=".06em">${esc(statsLine)}</text>` +
      cells +
      `<text class="mono" x="34" y="176" font-size="10" fill="${C.m}">${esc(footerLeft)}</text>` +
      legend;

    return svgDoc(
      W,
      H,
      `GitHub contribution heatmap (${windowLabel}): ${c.total} contributions (${scopeLabel}) across ${c.activeDays} active days, ${c.longestStreak}-day longest streak.`,
      "",
      body
    );
  }

  const o = telemetry.live.upstream;
  const m = telemetry.verifiedManual;
  const p = telemetry.projectBenchmarks;

  const files = {
    "banner.svg": banner(),
    "heatmap.svg": heatmapCard(),
    "k2-frs.svg": bentoCard({
      uid: "k2",
      kicker: "COMPUTER VISION · KUCET",
      title: "K² Attendance System",
      body: [
        "YuNet + SFace 128-D classroom sweep proposals.",
        "ECDSA class packs, Clerk auth & AES-256-GCM backups.",
      ],
      link: "K-Squared-Face-Recognition",
      stat: String(p.k2BackendTests.value),
      statLabel: p.k2BackendTests.unit,
      art: () => miniMatrixArt(),
      css: MATRIX_CSS,
      label: `K squared Classroom Attendance System, ${p.k2BackendTests.value} backend tests passing.`,
    }),
    "schemasense.svg": bentoCard({
      uid: "ss",
      kicker: "DATA GOVERNANCE · PYTHON + RUST",
      title: "SchemaSense",
      body: [
        `${p.schemaSenseStates.value}-state LangGraph database governance agent.`,
        "PyO3 Rust/Python AST SQLGuard read-only boundary.",
      ],
      link: "schemasense",
      stat: String(p.schemaSenseStates.value),
      statLabel: p.schemaSenseStates.unit,
      art: (id) => miniTreeArt(id),
      css: TREE_CSS,
      label: `SchemaSense, ${p.schemaSenseStates.value} agent states with Python AST and Rust PyO3 SQLGuard.`,
    }),
    "resq.svg": bentoCard({
      uid: "resq",
      kicker: "PRIVACY-FIRST SAFETY · MOBILE",
      title: "ResQ — Move · Protect · Act",
      body: [
        "Zero-telemetry navigation & solar route context.",
        "On-device AES-256-GCM vault & legal workflows.",
      ],
      link: "Vyshuuu-Women-Safety",
      stat: String(p.resqTests.value),
      statLabel: p.resqTests.unit,
      art: (id) => miniCorridorArt(id),
      css: CORRIDOR_CSS,
      label: `ResQ women's safety platform, ${p.resqTests.value} passing tests, co-authored with Vyshnavi Nagavelli.`,
    }),
    "guardai.svg": bentoCard({
      uid: "ga",
      kicker: "CYBERSECURITY · TELEMETRY",
      title: "GuardAI",
      body: [
        "Real-time URL threat intel & TLS/DNS inspection.",
        "Pinned-IP SSRF defense & 3D WebGL threat globe.",
      ],
      link: "guardai-six.vercel.app",
      stat: String(p.guardaiVitest.value),
      statLabel: p.guardaiVitest.unit,
      art: () => miniRadarArt(),
      css: RADAR_CSS,
      label: `GuardAI cybersecurity platform, ${p.guardaiVitest.value} Vitest tests and 11 Playwright E2E tests.`,
    }),
    "walkscope.svg": bentoCard({
      uid: "ws",
      kicker: "GEOSPATIAL · ZERO TELEMETRY",
      title: "Walkscope",
      body: [
        "Verifiable Route Context Coverage (0 to 100%).",
        "OSM opening hours at ETA & local-first SQLite.",
      ],
      link: "Walkscope",
      stat: String(p.walkscopeTests.value),
      statLabel: p.walkscopeTests.unit,
      art: () => miniWaveArt(),
      css: WAVE_CSS,
      label: `Walkscope pedestrian navigation engine, ${p.walkscopeTests.value} passing tests.`,
    }),
    "cyclonesense.svg": bentoCard({
      uid: "cyc",
      kicker: "EARTH OBSERVATION · PROTOTYPE",
      title: "CycloneSense",
      body: [
        "NetCDF4/HDF5 storm telemetry & Grad-CAM views.",
        "Rust/PyO3 SIMD core (research prototype).",
      ],
      link: "cyclonesense",
      stat: String(p.cyclonesenseTests.value),
      statLabel: p.cyclonesenseTests.unit,
      art: () => miniCycloneArt(),
      css: CYCLONE_CSS,
      label: `CycloneSense research prototype, ${p.cyclonesenseTests.value} backend tests passing.`,
    }),
    "opensource.svg": bentoCard({
      uid: "oss",
      kicker: "UPSTREAM OPEN SOURCE",
      title: "sickn33/agentic-awesome-skills",
      body: [
        `${o.skillsMergedPrs} landed PRs (${o.skillsDirectMergedPrs} direct + ${o.skillsConsolidatedMergedPrs} consolidated).`,
        `${m.skillsMergedCount} original skills + ${m.skillsCorrectionsCount} skill fixes merged.`,
      ],
      link: "sickn33/agentic-awesome-skills",
      stat: String(o.totalMergedUpstreamPrs),
      statLabel: "LANDED PRS",
      art: () => miniHubArt(),
      css: HUB_CSS,
      label: `Open source contributions: ${o.totalMergedUpstreamPrs} landed PRs (${m.skillsMergedCount} skills and ${m.skillsCorrectionsCount} fixes) in agentic-awesome-skills.`,
    }),
    "now.svg": bentoCard({
      uid: "now",
      kicker: "NOW · KUCET & SYSTEMS",
      title: "B.Tech Data Science @ KUCET",
      body: [
        "Building verifiable AI, Rust/PyO3 & edge systems.",
        "Open-source verification & security contributor.",
      ],
      link: "linkedin.com/in/koushik-katkam",
      stat: "KUCET",
      statLabel: "WARANGAL, IN",
      statSize: 30,
      art: () => miniMatrixArt(),
      css: MATRIX_CSS,
      label: "Now: B.Tech Data Science student at KUCET building verifiable AI, Rust PyO3, and edge systems.",
    }),
    "btn-github.svg": button("GitHub"),
    "btn-linkedin.svg": button("LinkedIn"),
    "btn-huggingface.svg": button("HuggingFace"),
    "btn-orcid.svg": button("ORCID"),
    "btn-gdev.svg": button("GoogleDev"),
    "btn-email.svg": button("Email"),
  };

  const MAX_KB = 35;
  for (const [name, out] of Object.entries(files)) {
    const kb = Buffer.byteLength(out, "utf8") / 1024;
    if (kb > MAX_KB) {
      throw new Error(`${themeName}/${name}: ${kb.toFixed(1)} KB exceeds ${MAX_KB} KB`);
    }
    writeFileSync(join(OUT, name), out, "utf8");
  }
  console.log(`Built ${Object.keys(files).length} SVGs for theme: ${themeName}`);
}

for (const [themeName, palette] of Object.entries(THEMES)) {
  buildThemeAssets(themeName, palette);
}
