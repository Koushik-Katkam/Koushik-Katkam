// Generates deterministic dual-theme SVGs (assets/obsidian/*.svg + assets/paper/*.svg)
// driven by data/telemetry.json. Zero external dependencies.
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
      ["fossasia", 1, 862, 272],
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
      `<text class="mono" x="48" y="96" font-size="12" fill="${C.t}" letter-spacing=".05em">koushik-katkam.github.io</text>` +
      `<text class="sans" x="46" y="152" font-size="48" font-weight="600" fill="${C.w}" letter-spacing="-.03em">Koushik Katkam</text>` +
      `<text class="sans" x="48" y="188" font-size="17" fill="${C.subText}">Applied AI, Systems &amp; Full-Stack Engineering</text>` +
      `<text class="mono" x="48" y="218" font-size="12" fill="${C.s}">Python · Rust · TypeScript · Flutter · Kotlin · Go</text>` +
      `<rect x="48.5" y="242.5" width="356" height="28" rx="14" fill="${C.surf}" stroke="${C.line}"/>` +
      `<circle class="ring" cx="65" cy="256.5" r="3.5" fill="none" stroke="${C.t}"/>` +
      `<circle cx="65" cy="256.5" r="3" fill="${C.t}"/>` +
      `<text class="mono" x="78" y="260.5" font-size="11" fill="${C.s}">B.Tech Data Science @ KUCET · <tspan fill="${C.w}">FOSSASIA</tspan> Member</text>` +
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

  function matrixArt(cols, rows, x0, y0, gap) {
    const n = cols * rows;
    const step = 3.6 / n;
    let out = "";
    for (let i = 0; i < n; i++) {
      const cx = x0 + (i % cols) * gap;
      const cy = y0 + Math.floor(i / cols) * gap;
      out += `<circle cx="${cx}" cy="${cy}" r="2.4" style="animation-delay:${(i * step).toFixed(2)}s"/>`;
    }
    return `<g class="mx" fill="${C.edge}">${out}</g>`;
  }
  const MATRIX_CSS = `.mx circle{animation:lit 3.6s linear infinite}@keyframes lit{0%{fill:${C.t}}14%,100%{fill:${C.edge}}}`;

  function treeArt(uid) {
    const gid = `${themeName}-${uid}`;
    const root = [556, 90];
    const mids = [
      [618, 48],
      [618, 76],
      [618, 104],
      [618, 132],
    ];
    let edges = "";
    let leaves = "";
    mids.forEach(([mx, my]) => {
      edges += `<path d="${curve(root[0], root[1], mx, my)}"/>`;
      for (let j = 0; j < 4; j++) {
        const ly = my - 9 + j * 6;
        edges += `<path d="${curve(mx, my, 684, ly)}"/>`;
        leaves += `<circle cx="684" cy="${ly}" r="1.6"/>`;
      }
    });
    const route = [curve(root[0], root[1], 618, 76), curve(618, 76, 684, 73)];
    return (
      `<g fill="none" stroke="${C.edge}">${edges}</g>` +
      `<g fill="${C.m}">${leaves}</g>` +
      mids.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="${C.bg}" stroke="${C.s}"/>`).join("") +
      `<circle cx="${root[0]}" cy="${root[1]}" r="5" fill="${C.t}"/>` +
      `<g filter="url(#blur-${gid})"><path class="p t0" pathLength="100" d="${route[0]}"/><path class="p t1" pathLength="100" d="${route[1]}"/></g>`
    );
  }
  const TREE_CSS = `.t0,.t1{animation:3.2s linear infinite}.t0{animation-name:t0}.t1{animation-name:t1}
@keyframes t0{0%{stroke-dashoffset:8}35%,100%{stroke-dashoffset:-102}}
@keyframes t1{0%,35%{stroke-dashoffset:8}70%,100%{stroke-dashoffset:-102}}`;

  function corridorArt(uid) {
    const gid = `${themeName}-${uid}`;
    const path1 = "M544 126 C575 62, 622 128, 676 58";
    const pts = [
      [544, 126],
      [594, 88],
      [640, 92],
      [676, 58],
    ];
    return (
      `<path d="${path1}" fill="none" stroke="${C.edge}" stroke-width="1.5" stroke-dasharray="3 3"/>` +
      `<g filter="url(#blur-${gid})"><path class="p cr" pathLength="100" d="${path1}"/></g>` +
      pts
        .map(
          ([x, y], i) =>
            `<circle class="breathe" style="animation-delay:${(i * 0.45).toFixed(2)}s" cx="${x}" cy="${y}" r="${i === 0 || i === 3 ? 4.5 : 3}" fill="${C.bg}" stroke="${i === 3 ? C.a : C.t}" stroke-width="1.5"/>`
        )
        .join("")
    );
  }
  const CORRIDOR_CSS = `.cr{animation:cr 3.4s linear infinite}@keyframes cr{0%{stroke-dashoffset:8}75%,100%{stroke-dashoffset:-102}}`;

  function radarArt() {
    const cx = 616;
    const cy = 90;
    return (
      `<circle cx="${cx}" cy="${cy}" r="50" fill="none" stroke="${C.line}"/>` +
      `<circle cx="${cx}" cy="${cy}" r="34" fill="none" stroke="${C.edge}" stroke-dasharray="3 4"/>` +
      `<circle cx="${cx}" cy="${cy}" r="18" fill="none" stroke="${C.edge}"/>` +
      `<line x1="${cx - 54}" y1="${cy}" x2="${cx + 54}" y2="${cy}" stroke="${C.line}"/>` +
      `<line x1="${cx}" y1="${cy - 54}" x2="${cx}" y2="${cy + 54}" stroke="${C.line}"/>` +
      `<g class="sweep"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - 50}" stroke="${C.t}" stroke-width="1.8"/></g>` +
      `<circle class="breathe" cx="${cx + 24}" cy="${cy - 18}" r="3" fill="${C.a}"/>` +
      `<circle cx="${cx}" cy="${cy}" r="4" fill="${C.t}"/>`
    );
  }
  const RADAR_CSS = `.sweep{transform-origin:616px 90px;animation:sweep 6s linear infinite}@keyframes sweep{to{transform:rotate(360deg)}}`;

  function waveArt(n, x0, cy, color) {
    const hs = [0.38, 0.62, 0.92, 0.56, 1, 0.72, 0.42, 0.84, 0.5, 0.95, 0.68, 0.34, 0.78, 0.54, 0.86];
    let out = "";
    for (let i = 0; i < n; i++) {
      const h = Math.round(hs[i % hs.length] * 56);
      out += `<rect x="${x0 + i * 9}" y="${cy - h / 2}" width="4" height="${h}" rx="2" style="animation-delay:-${((i * 0.35) % 1.6).toFixed(2)}s"/>`;
    }
    return `<g class="wv" fill="${color}">${out}</g>`;
  }
  const WAVE_CSS = `.wv rect{transform-box:fill-box;transform-origin:center;animation:wv 1.6s ease-in-out infinite}@keyframes wv{50%{transform:scaleY(.45)}}`;

  function cycloneArt() {
    const cx = 616;
    const cy = 90;
    return (
      `<g class="spin-slow">` +
      `<path d="M${cx} ${cy - 44} A44 44 0 0 1 ${cx + 44} ${cy}" fill="none" stroke="${C.t}" stroke-width="1.8" stroke-linecap="round"/>` +
      `<path d="M${cx} ${cy + 44} A44 44 0 0 1 ${cx - 44} ${cy}" fill="none" stroke="${C.t}" stroke-width="1.8" stroke-linecap="round"/>` +
      `<path d="M${cx - 28} ${cy - 10} A29 29 0 0 1 ${cx + 10} ${cy - 28}" fill="none" stroke="${C.s}" stroke-width="1.4" stroke-linecap="round"/>` +
      `<path d="M${cx + 28} ${cy + 10} A29 29 0 0 1 ${cx - 10} ${cy + 28}" fill="none" stroke="${C.s}" stroke-width="1.4" stroke-linecap="round"/>` +
      `</g>` +
      `<circle cx="${cx}" cy="${cy}" r="11" fill="${C.bg}" stroke="${C.a}" stroke-width="1.5"/>` +
      `<circle class="breathe" cx="${cx}" cy="${cy}" r="4" fill="${C.a}"/>`
    );
  }
  const CYCLONE_CSS = `.spin-slow{transform-origin:616px 90px;animation:spin 14s linear infinite}@keyframes spin{to{transform:rotate(-360deg)}}`;

  function hubArt() {
    const cx = 616;
    const cy = 90;
    const r = 48;
    const spokes = [0, 1, 2, 3, 4, 5].map((i) => {
      const ang = (i / 6) * Math.PI * 2 - Math.PI / 2;
      return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r];
    });
    return (
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.line}" stroke-dasharray="2 5"/>` +
      `<g stroke="${C.edge}">${spokes.map(([x, y]) => `<path d="M${cx} ${cy}L${x.toFixed(1)} ${y.toFixed(1)}"/>`).join("")}</g>` +
      `<g class="orbit">${spokes
        .map(
          ([x, y], i) =>
            `<circle class="breathe" style="animation-delay:-${(i * 0.45).toFixed(2)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${C.bg}" stroke="${C.t}"/>`
        )
        .join("")}</g>` +
      `<circle cx="${cx}" cy="${cy}" r="9" fill="${C.a}"/>`
    );
  }
  const HUB_CSS = `.orbit{transform-origin:616px 90px;animation:orbit 36s linear infinite}@keyframes orbit{to{transform:rotate(360deg)}}`;

  const CW = 840;
  const CH = 180;
  function card({ uid, kicker, title, body, link, stat, statLabel, statSize = 56, art, css = "", label }) {
    const lines = Array.isArray(body) ? body : [body];
    const content =
      `<text class="mono" x="36" y="42" font-size="11" fill="${C.s}" letter-spacing=".08em">${esc(kicker)}</text>` +
      `<text class="sans" x="35" y="78" font-size="26" font-weight="600" fill="${C.w}" letter-spacing="-.02em">${esc(title)}</text>` +
      lines
        .map((l, i) => `<text class="sans" x="36" y="${108 + i * 20}" font-size="15" fill="${C.s}">${esc(l)}</text>`)
        .join("") +
      `<text class="mono" x="36" y="150" font-size="12" fill="${C.t}">${esc(link)}</text>` +
      arrow(36 + link.length * 12 * 0.56 + 6, 149, C.t) +
      art(uid) +
      `<text class="sans" x="804" y="${statSize >= 48 ? 102 : 95}" font-size="${statSize}" font-weight="600" fill="${C.w}" text-anchor="end" letter-spacing="-.04em">${esc(stat)}</text>` +
      `<text class="mono" x="804" y="128" font-size="11" fill="${C.s}" text-anchor="end" letter-spacing=".08em">${esc(statLabel)}</text>`;

    return svgDoc(CW, CH, label, css, surface(CW, CH, [640, 90, 220], uid) + content);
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

  const o = telemetry.opensource;
  const p = telemetry.projects;

  const files = {
    "banner.svg": banner(),
    "opensource.svg": card({
      uid: "oss",
      kicker: "OPEN SOURCE · UPSTREAM CONTRIBUTIONS",
      title: "Agentic Awesome Skills & FOSSASIA",
      body: [
        `${o.skillsMergedCount} merged skills + ${o.skillsCorrectionsCount} fixes in agentic-awesome-skills.`,
        `Active PRs in fossasia/voxbento & badgemagic-go (${o.totalOpenUpstreamPrs} open).`,
      ],
      link: "github.com/sickn33/agentic-awesome-skills",
      stat: String(o.totalMergedUpstreamPrs),
      statLabel: "MERGED PRS",
      art: () => hubArt(),
      css: HUB_CSS,
      label: `Open source contributions: ${o.totalMergedUpstreamPrs} merged PRs and ${o.totalOpenUpstreamPrs} open PRs across Agentic Awesome Skills and FOSSASIA.`,
    }),
    "now.svg": card({
      uid: "now",
      kicker: "NOW · KUCET & FOSSASIA",
      title: "B.Tech Data Science @ KUCET",
      body: [
        "FOSSASIA Organization Member & CodeHeat Team.",
        "Engineering verifiable AI, Rust/PyO3 & edge systems.",
      ],
      link: "koushik-katkam.github.io",
      stat: "KUCET",
      statLabel: "FOSSASIA MEMBER",
      statSize: 42,
      art: () => matrixArt(8, 4, 560, 66, 13),
      css: MATRIX_CSS,
      label: "Now: B.Tech Data Science student at KUCET and FOSSASIA organization member on the CodeHeat team.",
    }),
    "k2-frs.svg": card({
      uid: "k2",
      kicker: "COMPUTER VISION · KUCET",
      title: "K² Attendance System",
      body: [
        "YuNet + SFace 128-D classroom sweep proposals.",
        "ECDSA class packs & AES-256-GCM backups.",
      ],
      link: "github.com/Koushik-Katkam/K-Squared-...",
      stat: String(p.k2BackendTests),
      statLabel: "BACKEND TESTS",
      art: () => matrixArt(10, 4, 554, 66, 13),
      css: MATRIX_CSS,
      label: `K squared Classroom Attendance System, ${p.k2BackendTests} backend tests passing.`,
    }),
    "schemasense.svg": card({
      uid: "ss",
      kicker: "DATA GOVERNANCE · PYTHON + RUST",
      title: "SchemaSense",
      body: [
        `${p.schemaSenseStates}-state LangGraph database governance agent.`,
        "PyO3 Rust/Python AST SQLGuard read-only boundary.",
      ],
      link: "github.com/Koushik-Katkam/schemasense",
      stat: String(p.schemaSenseStates),
      statLabel: "AGENT STATES",
      art: (id) => treeArt(id),
      css: TREE_CSS,
      label: `SchemaSense, ${p.schemaSenseStates} agent states with Python AST and Rust PyO3 SQLGuard.`,
    }),
    "resq.svg": card({
      uid: "resq",
      kicker: "PRIVACY-FIRST SAFETY · MOBILE",
      title: "ResQ — Move · Protect · Act",
      body: [
        "Zero-telemetry navigation & solar route context.",
        "On-device AES-256-GCM vault & legal workflows.",
      ],
      link: "github.com/Koushik-Katkam/Vyshuuu-...",
      stat: String(p.resqTests),
      statLabel: "PASSING TESTS",
      art: (id) => corridorArt(id),
      css: CORRIDOR_CSS,
      label: `ResQ women's safety platform, ${p.resqTests} passing tests, co-authored with Vyshnavi Nagavelli.`,
    }),
    "guardai.svg": card({
      uid: "ga",
      kicker: "CYBERSECURITY · TELEMETRY",
      title: "GuardAI",
      body: [
        "Real-time URL threat intel & TLS/DNS inspection.",
        "Pinned-IP SSRF defense & 3D WebGL globe.",
      ],
      link: "guardai-six.vercel.app",
      stat: String(p.guardaiVitest),
      statLabel: "VITEST TESTS",
      art: () => radarArt(),
      css: RADAR_CSS,
      label: `GuardAI cybersecurity platform, ${p.guardaiVitest} Vitest tests and 11 Playwright E2E tests.`,
    }),
    "walkscope.svg": card({
      uid: "ws",
      kicker: "GEOSPATIAL · ZERO TELEMETRY",
      title: "Walkscope",
      body: [
        "Verifiable Route Context Coverage (0 to 100%).",
        "OSM opening hours at ETA & local-first SQLite.",
      ],
      link: "github.com/Koushik-Katkam/Walkscope",
      stat: String(p.walkscopeTests),
      statLabel: "PASSING TESTS",
      art: () => waveArt(15, 550, 90, C.t),
      css: WAVE_CSS,
      label: `Walkscope pedestrian navigation engine, ${p.walkscopeTests} passing tests.`,
    }),
    "cyclonesense.svg": card({
      uid: "cyc",
      kicker: "EARTH OBSERVATION · PROTOTYPE",
      title: "CycloneSense",
      body: [
        "NetCDF4/HDF5 storm telemetry & Grad-CAM views.",
        "Rust/PyO3 SIMD core (research prototype).",
      ],
      link: "github.com/Koushik-Katkam/cyclonesense",
      stat: String(p.cyclonesenseTests),
      statLabel: "BACKEND TESTS",
      art: () => cycloneArt(),
      css: CYCLONE_CSS,
      label: `CycloneSense research prototype, ${p.cyclonesenseTests} backend tests passing.`,
    }),
    "btn-portfolio.svg": button("Portfolio"),
    "btn-github.svg": button("GitHub"),
    "btn-linkedin.svg": button("LinkedIn"),
    "btn-huggingface.svg": button("HuggingFace"),
    "btn-orcid.svg": button("ORCID"),
    "btn-gdev.svg": button("GoogleDev"),
    "btn-email.svg": button("Email"),
  };

  const MAX_KB = 25;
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
