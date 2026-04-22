/**
 * ATS CV Template with Smart Vertical Balancer (multi-page aware).
 *
 * Smart Layout runs inside the HTML as an inline script. No external API,
 * no network — pure DOM measurement. Executes under Puppeteer's "load" wait
 * so values are committed before PDF rasterisation.
 *
 * High-level algorithm:
 *   1. Start from a `comfortable` preset.
 *   2. Measure content height against A4 usable height (page minus vertical
 *      page margins).
 *   3. Pick a layout mode based on the fill ratio:
 *        ratio ≤ 0.85             → FILL      — expand spacing to fill page 1
 *        0.85 < ratio ≤ 1.00      → STABLE    — leave comfortable values
 *        1.00 < ratio ≤ 1.18      → COMPRESS  — try to squeeze into 1 page
 *        1.18 < ratio ≤ 2.00      → MULTIPAGE — 2 pages, dense rhythm
 *        ratio > 2.00             → DENSE-MAX — 3+ pages, tightest rhythm
 *   4. In MULTIPAGE, detect a weakly-filled last page (< 40%) and try a
 *      looser preset — if it still stays at 2 pages, we distribute whitespace
 *      more evenly. Otherwise we commit the denser preset.
 *   5. Commit the chosen preset as CSS custom properties so break-inside /
 *      break-after CSS rules pick the paginator's break points naturally.
 *
 * Key insight: we do NOT move DOM content between pages. Instead we (a) pick
 * a density preset that determines TOTAL height, and (b) rely on CSS
 * break-* rules to keep entries atomic, keep headings with their content, and
 * avoid orphan/widow lines. The combination of "correct total height + correct
 * break rules" is what makes multi-page CVs look intentional.
 */

import type {
  ParsedCV, CVDoc, CVSection, AwardItem, VolunteerItem,
  PublicationItem, ProjectItem, CertificationItem,
  DesignSettings, TemplateId,
} from "@/types"

// ─── Design → CSS override ───────────────────────────────────────────────────
// Minimal, additive. Appended to the main <style> so user choices win without
// rewriting the base template. Adding new templates = swap this function or
// branch on templateId. Content HTML is 100% template-agnostic.
function designOverrides(design?: DesignSettings, templateId?: TemplateId): string {
  if (!design) return ""
  const fontMap: Record<string, string> = {
    inter:         `"Inter", "Segoe UI", Arial, sans-serif`,
    "source-sans": `"Source Sans 3", "Source Sans Pro", Arial, sans-serif`,
    georgia:       `Georgia, "Times New Roman", serif`,
    times:         `"Times New Roman", Times, serif`,
  }
  const spacingMap: Record<string, { section: string; block: string; line: string }> = {
    compact:      { section: "2px", block: "3px", line: "1.22" },
    comfortable:  { section: "4px", block: "6px", line: "1.30" },
    spacious:     { section: "7px", block: "9px", line: "1.42" },
  }
  const headerAlignMap: Record<string, string> = {
    centered: "center", left: "left", "two-column": "left",
  }
  const dividerMap: Record<string, string> = {
    line: "0.75pt solid #333",
    dot:  "1pt dotted #666",
    none: "none",
  }
  const font    = fontMap[design.font]        ?? fontMap.inter
  const s       = spacingMap[design.spacing]  ?? spacingMap.comfortable
  const header  = headerAlignMap[design.headerStyle] ?? "center"
  const divider = dividerMap[design.dividerStyle]    ?? dividerMap.line
  const accent  = design.accentColor && /^#[0-9a-f]{3,8}$/i.test(design.accentColor)
    ? design.accentColor : null

  return `
  :root {
    --section-gap: ${s.section};
    --block-gap:   ${s.block};
    --line-height: ${s.line};
  }
  body { font-family: ${font}; }
  .cv-name, .cv-contact { text-align: ${header}; }
  .divider { border-top: ${divider}; }
  ${accent ? `h2 { color: ${accent}; } .divider { border-top-color: ${accent}; }` : ""}
  /* templateId reserved: ${templateId ?? "ats-classic"} */
  `
}

function esc(str: string | null | undefined): string {
  if (!str) return ""
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function linkedinHref(url: string): string {
  const s = url.trim()
  return /^https?:\/\//i.test(s) ? s : `https://${s}`
}

// ─── Skill grouping (ATS-friendly, plain text) ────────────────────────────────
// Rules-based router. Each skill routed into first matching group.
// "Tools" is the catch-all bucket. Empty groups are omitted.
const SKILL_GROUPS: Array<{ label: string; match: RegExp }> = [
  { label: "Backend",         match: /\b(node|express|nest|fastapi|django|flask|spring|rails|laravel|go\b|rust|java\b|python|php|ruby|\.net|c#|graphql|rest|api)\b/i },
  { label: "Frontend",        match: /\b(react|next|vue|svelte|angular|tailwind|css|html|javascript|typescript|redux|zustand|sass|scss)\b/i },
  // Oracle is ambiguous — often refers to Oracle ERP/Fusion/EBS, not the database.
  // Only classify as Databases when it's clearly the DB product ("Oracle DB/Database").
  { label: "Databases",       match: /\b(postgres|postgresql|mysql|mongo|mongodb|redis|dynamodb|elasticsearch|cassandra|sqlite|sql\b|nosql|mariadb|oracle\s+(?:db|database|11g|12c|19c|21c))\b/i },
  { label: "Cloud & DevOps",  match: /\b(aws|gcp|azure|lambda|ec2|s3|rds|cloudfront|docker|kubernetes|k8s|terraform|ansible|jenkins|ci\/cd|github actions|gitlab ci|helm|argocd|pulumi)\b/i },
  { label: "Architecture",    match: /\b(microservices|event-driven|system design|distributed|scalability|high availability|architecture|ddd|cqrs|event sourcing)\b/i },
  { label: "Data",            match: /\b(kafka|spark|airflow|snowflake|bigquery|dbt|etl|hadoop|kinesis|rabbitmq|pub\/?sub)\b/i },
  { label: "Mobile",          match: /\b(react native|flutter|swift|kotlin|ios|android|expo)\b/i },
  { label: "Testing",         match: /\b(jest|cypress|playwright|pytest|junit|tdd|bdd|mocha|vitest)\b/i },
]

function groupSkills(skills: string[]): Array<{ label: string; items: string[] }> {
  const seen = new Set<string>()
  const buckets: Record<string, string[]> = {}
  const order: string[] = []
  const toolsKey = "Tools"

  for (const raw of skills) {
    const s = raw.trim()
    if (!s) continue
    const key = s.toLowerCase()
    if (seen.has(key)) continue // dedupe
    seen.add(key)

    const group = SKILL_GROUPS.find((g) => g.match.test(s))?.label ?? toolsKey
    if (!(group in buckets)) {
      buckets[group] = []
      order.push(group)
    }
    buckets[group].push(s)
  }

  // Preserve declared group order (from SKILL_GROUPS), then Tools last.
  const declaredOrder = SKILL_GROUPS.map((g) => g.label)
  const sorted = [
    ...declaredOrder.filter((l) => l in buckets),
    ...(toolsKey in buckets ? [toolsKey] : []),
  ]
  return sorted.map((label) => ({ label, items: buckets[label] }))
}

function section(title: string, content: string, compact = false): string {
  // `compact` marks short atomic sections (summary, languages, interests, short
  // certifications) so the paginator treats the whole section as unbreakable.
  // Large sections (experience, education, skills with many groups) must stay
  // breakable between their internal .block / .skills-block children, so we
  // only apply break-inside:avoid at the section level when safe.
  const cls = compact ? "section keep-together" : "section"
  return `
<div class="${cls}">
  <hr class="divider"/>
  <h2>${title}</h2>
  ${content}
</div>`
}

// ─── Smart Layout Script (runs synchronously in browser, sets CSS vars) ───────
const SMART_LAYOUT_SCRIPT = `
<script>
(function smartLayout() {
  // ── Geometry ─────────────────────────────────────────────────────────────
  // A4 at 96 DPI: 297mm × 96/25.4 = 1122.52 CSS px.
  // Vertical page margins match @page rule (10mm top + 12mm bottom = 22mm).
  var MM        = 96 / 25.4;
  var PAGE_H    = 297 * MM;              // 1122.52
  var MARGIN_V  = (10 + 12) * MM;        //   83.15
  var USABLE_H  = PAGE_H - MARGIN_V;     // 1039.37  — per-page content area

  // ── Density presets ──────────────────────────────────────────────────────
  // Each preset is a coherent rhythm (section/block/h2/ul/line-height/li/
  // summary line-height/bullet line-height). Picking a preset is cheaper
  // and more predictable than tuning each knob independently, because the
  // ratios between knobs stay musical.
  var PRESETS = {
    airy:        { section: 14,  block: 11,  h2: 8,  ul: 5,  lh: 1.42, li: 3,   sLh: 1.50, bLh: 1.55 },
    loose:       { section: 9,   block: 8,   h2: 6,  ul: 3,  lh: 1.36, li: 2.5, sLh: 1.48, bLh: 1.50 },
    comfortable: { section: 6,   block: 7,   h2: 5,  ul: 2,  lh: 1.32, li: 2,   sLh: 1.45, bLh: 1.45 },
    tight:       { section: 4,   block: 5,   h2: 4,  ul: 2,  lh: 1.28, li: 1.5, sLh: 1.40, bLh: 1.40 },
    dense:       { section: 3,   block: 4,   h2: 3,  ul: 1.5,lh: 1.24, li: 1,   sLh: 1.36, bLh: 1.36 },
    ultra:       { section: 2,   block: 3,   h2: 3,  ul: 1,  lh: 1.20, li: 1,   sLh: 1.32, bLh: 1.32 },
  };

  // ── Helpers ──────────────────────────────────────────────────────────────
  function apply(p) {
    var r = document.documentElement;
    r.style.setProperty('--section-gap',  p.section.toFixed(2) + 'px');
    r.style.setProperty('--block-gap',    p.block.toFixed(2)   + 'px');
    r.style.setProperty('--h2-margin',    p.h2.toFixed(2)      + 'px');
    r.style.setProperty('--ul-gap',       p.ul.toFixed(2)      + 'px');
    r.style.setProperty('--line-height',  p.lh.toFixed(4));
    r.style.setProperty('--li-margin',    p.li.toFixed(2)      + 'px');
    r.style.setProperty('--summary-lh',   p.sLh.toFixed(4));
    r.style.setProperty('--bullet-lh',    p.bLh.toFixed(4));
  }

  function measure() {
    // Screen preview shows body padding; print mode removes it. Strip
    // padding from the measurement so Smart Layout gives the same answer
    // in both contexts and matches the Puppeteer/PDF page geometry.
    var s    = window.getComputedStyle(document.body);
    var padT = parseFloat(s.paddingTop)    || 0;
    var padB = parseFloat(s.paddingBottom) || 0;
    return document.body.scrollHeight - padT - padB;
  }

  function pageStats(h) {
    var pages = Math.max(1, Math.ceil(h / USABLE_H));
    // Fill of the last page (0–1). pages=1 → equal to overall ratio.
    var lastFill = (h - (pages - 1) * USABLE_H) / USABLE_H;
    return { pages: pages, lastFill: lastFill, ratio: h / USABLE_H };
  }

  // ── Fill-mode slack distribution ─────────────────────────────────────────
  // For under-filled single pages, interpolate between the chosen base
  // preset and the "airy" preset based on how much slack exists. Ensures
  // very short CVs don't feel awkwardly top-heavy.
  function expandTo(targetH, basePreset) {
    var airy = PRESETS.airy;
    // Binary search for interpolation t in [0, 1].
    var lo = 0, hi = 1, best = basePreset;
    for (var i = 0; i < 8; i++) {
      var t = (lo + hi) / 2;
      var p = mix(basePreset, airy, t);
      apply(p);
      var h = measure();
      if (h < targetH) { best = p; lo = t; } else { hi = t; }
      if (Math.abs(h - targetH) < 6) break;
    }
    return best;
  }

  function mix(a, b, t) {
    return {
      section: a.section + (b.section - a.section) * t,
      block:   a.block   + (b.block   - a.block)   * t,
      h2:      a.h2      + (b.h2      - a.h2)      * t,
      ul:      a.ul      + (b.ul      - a.ul)      * t,
      lh:      a.lh      + (b.lh      - a.lh)      * t,
      li:      a.li      + (b.li      - a.li)      * t,
      sLh:     a.sLh     + (b.sLh     - a.sLh)     * t,
      bLh:     a.bLh     + (b.bLh     - a.bLh)     * t,
    };
  }

  // ── Step 1: commit the comfortable preset to get a real measurement ──────
  var chosen = PRESETS.comfortable;
  apply(chosen);
  var contentH = measure();
  var st       = pageStats(contentH);
  var mode     = 'stable';

  // ── Step 2: pick mode based on fill ratio ────────────────────────────────
  if (st.ratio <= 0.85) {
    // Under-filled single page — fill downward to ~92% of usable height
    // using a blend toward the airy preset. Target isn't 100% because a
    // dash of breathing room at the bottom looks intentional; a fully
    // packed page looks wrong for a short CV.
    mode   = 'fill';
    chosen = expandTo(USABLE_H * 0.92, PRESETS.comfortable);
  }
  else if (st.ratio <= 1.0) {
    // Single page already well-filled — leave it alone.
    mode   = 'stable';
    chosen = PRESETS.comfortable;
    apply(chosen);
  }
  else if (st.ratio <= 1.18) {
    // Barely overflows a single page — compress in steps, stop as soon as
    // it fits. Prefers the loosest preset that still fits so the result
    // doesn't look cramped.
    mode = 'compress';
    var ladder = [PRESETS.tight, PRESETS.dense, PRESETS.ultra];
    var fit    = false;
    for (var i = 0; i < ladder.length; i++) {
      apply(ladder[i]);
      if (measure() <= USABLE_H) {
        chosen = ladder[i];
        fit    = true;
        break;
      }
    }
    if (!fit) {
      // Couldn't squeeze — accept 2 pages with the denser preset applied
      // (ultra), then fall through to balancing logic below.
      mode     = 'multipage';
      chosen   = PRESETS.dense;
      apply(chosen);
      contentH = measure();
      st       = pageStats(contentH);
    }
  }
  else if (st.ratio <= 2.0) {
    // Two-page CV. Try to fit in 1 page with ultra, otherwise pick the
    // densest preset that still shows 2 pages — this avoids wasted space
    // on the last page by making the content itself more compact.
    mode = 'multipage';
    apply(PRESETS.ultra);
    if (measure() <= USABLE_H) {
      // Surprisingly fit — take the win.
      chosen = PRESETS.ultra;
      mode   = 'compress';
    } else {
      chosen = PRESETS.dense;
      apply(chosen);
      contentH = measure();
      st       = pageStats(contentH);
    }
  }
  else {
    // 3+ pages — use the tightest professional rhythm. Don't compress
    // beyond ultra; readability matters more than saving one line.
    mode   = 'multipage';
    chosen = PRESETS.ultra;
    apply(chosen);
    contentH = measure();
    st       = pageStats(contentH);
  }

  // ── Step 3: multi-page last-page balance ─────────────────────────────────
  // If the last page is weakly filled (< 40%), try a slightly looser preset:
  //   - If it still keeps the same page count but fills the last page more,
  //     adopt it (whitespace distributed more evenly).
  //   - If it spills to an extra page, revert.
  if (mode === 'multipage' && st.pages >= 2 && st.lastFill < 0.4) {
    var order = [PRESETS.tight, PRESETS.comfortable, PRESETS.loose];
    for (var j = 0; j < order.length; j++) {
      apply(order[j]);
      var h2  = measure();
      var st2 = pageStats(h2);
      if (st2.pages === st.pages && st2.lastFill > st.lastFill && st2.lastFill <= 1.0) {
        chosen   = order[j];
        contentH = h2;
        st       = st2;
      } else if (st2.pages > st.pages) {
        // gone too far — stop escalating
        break;
      }
    }
    apply(chosen);
  }

  // Final measurement for debug overlay
  contentH = measure();
  st       = pageStats(contentH);

  // ── Debug overlay (only shown when ?debug=1 or window.__CV_DEBUG__) ──────
  if (window.__CV_DEBUG__) {
    var modeColor = {
      fill: '#0cf', stable: '#8f8', compress: '#f80', multipage: '#f44'
    }[mode] || '#ccc';
    var el = document.createElement('div');
    el.style.cssText = [
      'position:fixed;top:6px;right:6px',
      'background:rgba(0,0,0,0.88)',
      'color:#eee;font:10px/1.7 monospace',
      'padding:8px 12px;border-radius:5px',
      'z-index:9999;pointer-events:none',
      'border:1px solid #444',
    ].join(';');
    el.innerHTML = [
      '<b style="color:' + modeColor + '">MODE: ' + mode.toUpperCase() + '</b>',
      '─────────────────────────',
      'Usable H    : ' + USABLE_H.toFixed(0) + ' px',
      'Content H   : ' + contentH.toFixed(0) + ' px',
      'Fill ratio  : ' + (st.ratio * 100).toFixed(1) + '%',
      'Pages       : ' + st.pages,
      'Last page   : ' + (st.lastFill * 100).toFixed(1) + '% filled',
      '─────────────────────────',
      'section-gap : ' + chosen.section.toFixed(2) + ' px',
      'block-gap   : ' + chosen.block.toFixed(2)   + ' px',
      'h2-margin   : ' + chosen.h2.toFixed(2)      + ' px',
      'ul-gap      : ' + chosen.ul.toFixed(2)      + ' px',
      'line-height : ' + chosen.lh.toFixed(4),
      'li-margin   : ' + chosen.li.toFixed(2)      + ' px',
      'bullet-lh   : ' + chosen.bLh.toFixed(4),
    ].join('<br>');
    document.body.appendChild(el);
  }
})();
</script>`

// ─── Per-section renderers (used by sections-aware path) ──────────────────────
// The PDF respects the order/visibility of sections[] when present.

function renderSummary(s: CVSection): string {
  if (!s.content?.trim()) return ""
  // Summary is one paragraph — always safe to keep on a single page.
  return section(s.title, `<p class="summary">${esc(s.content)}</p>`, true)
}

function renderExperience(s: CVSection, items?: ParsedCV["experience"]): string {
  const list = (items ?? (s.items as ParsedCV["experience"] ?? [])).filter((e) => e.title || e.company)
  if (!list.length) return ""
  const body = list.map((exp) => {
    const start = exp.startDate?.trim() ?? ""
    const end = exp.isCurrent ? "Present" : (exp.endDate?.trim() ?? "")
    const dateStr = [start, end].filter(Boolean).join(" \u2013 ")
    return `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(exp.title)}</span>
        <span class="entry-date">${esc(dateStr)}</span>
      </div>
      ${exp.company ? `<div class="entry-sub">${esc(exp.company)}${exp.location ? ` \u2013 ${esc(exp.location)}` : ""}</div>` : ""}
      ${exp.bullets.filter(Boolean).length > 0
        ? `<ul>${exp.bullets.filter(Boolean).map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
        : ""}
    </div>`
  }).join("\n")
  return section(s.title, body)
}

function renderEducation(s: CVSection, items?: ParsedCV["education"]): string {
  const list = (items ?? (s.items as ParsedCV["education"] ?? [])).filter((e) => e.degree || e.institution)
  if (!list.length) return ""
  const body = list.map((edu) => {
    const start = edu.startDate?.trim() ?? ""
    const end = edu.endDate?.trim() ?? ""
    const dateStr = [start, end].filter(Boolean).join(" \u2013 ")
    return `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(edu.degree)}${edu.field ? ` \u2013 ${esc(edu.field)}` : ""}</span>
        <span class="entry-date">${esc(dateStr)}</span>
      </div>
      <div class="entry-sub">${esc(edu.institution)}${edu.location ? ` \u2013 ${esc(edu.location)}` : ""}</div>
      ${edu.gpa ? `<div class="entry-detail">GPA: ${esc(edu.gpa)}</div>` : ""}
    </div>`
  }).join("\n")
  return section(s.title, body)
}

function renderSkills(s: CVSection, fallback: { tech: string[]; soft: string[] }): string {
  const payload = (s as unknown as { payload?: { tech: string[]; soft: string[] } }).payload
  const tech = payload?.tech ?? fallback.tech
  const soft = payload?.soft ?? fallback.soft
  const techGroups = groupSkills((tech ?? []).filter(Boolean))
  const techBlock = techGroups.length
    ? `<div class="skills-block"><p class="skills-heading">Technical Skills</p>${techGroups.map((g) =>
        g.label === "Tools"
          ? `<ul class="skills-list">${g.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
          : `<div class="skills-group"><p class="skills-row"><strong>${esc(g.label)}</strong></p><ul class="skills-list">${g.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`
      ).join("")}</div>` : ""
  const softBlock = (soft ?? []).filter(Boolean).length
    ? `<div class="skills-block"><p class="skills-heading">Soft Skills</p><ul class="skills-list">${soft.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""
  const content = [techBlock, softBlock].filter(Boolean).join("\n")
  return content ? section(s.title, content) : ""
}

function renderProjects(s: CVSection): string {
  const list = (s.items ?? []) as ProjectItem[]
  const active = list.filter((p) => p.name)
  if (!active.length) return ""
  const body = active.map((p) => {
    const dateStr = [p.startDate, p.endDate].filter(Boolean).join(" \u2013 ")
    return `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(p.name)}${p.role ? ` \u2013 ${esc(p.role)}` : ""}</span>
        <span class="entry-date">${esc(dateStr)}</span>
      </div>
      ${p.url ? `<div class="entry-sub"><a href="${esc(p.url)}">${esc(p.url)}</a></div>` : ""}
      ${p.description ? `<div class="entry-detail">${esc(p.description)}</div>` : ""}
      ${p.bullets?.filter(Boolean).length
        ? `<ul>${p.bullets.filter(Boolean).map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
    </div>`
  }).join("\n")
  return section(s.title, body)
}

function renderCertifications(s: CVSection, fallback: string[]): string {
  const list = (s.items as CertificationItem[] | undefined)
  const lines = list && list.length
    ? list.filter((c) => c.name).map((c) => c.issuer ? `${c.name} – ${c.issuer}` : c.name)
    : fallback
  if (!lines.length) return ""
  // Short cert lists (≤6) are atomic. Longer lists may need to break naturally.
  const compact = lines.length <= 6
  return section(s.title, `<ul>${lines.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`, compact)
}

function renderLanguages(s: CVSection, fallback: ParsedCV["languages"]): string {
  const list = (s.items as ParsedCV["languages"] | undefined) ?? fallback
  const active = list.filter((l) => l.name?.trim())
  if (!active.length) return ""
  // Languages are always a short inline list — keep as atomic unit.
  return section(s.title,
    `<p>${active.map((l) => `${esc(l.name)} \u2013 ${esc(l.level)}`).join("&nbsp;&nbsp;&nbsp;&nbsp;")}</p>`,
    true)
}

function renderAwards(s: CVSection): string {
  const list = ((s.items ?? []) as AwardItem[]).filter((a) => a.title)
  if (!list.length) return ""
  const body = list.map((a) => `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(a.title)}</span>
        <span class="entry-date">${esc(a.date ?? "")}</span>
      </div>
      ${a.issuer ? `<div class="entry-sub">${esc(a.issuer)}</div>` : ""}
      ${a.description ? `<div class="entry-detail">${esc(a.description)}</div>` : ""}
    </div>`).join("\n")
  return section(s.title, body)
}

function renderVolunteer(s: CVSection): string {
  const list = ((s.items ?? []) as VolunteerItem[]).filter((v) => v.role || v.organization)
  if (!list.length) return ""
  const body = list.map((v) => {
    const dateStr = [v.startDate, v.endDate].filter(Boolean).join(" \u2013 ")
    return `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(v.role)}</span>
        <span class="entry-date">${esc(dateStr)}</span>
      </div>
      ${v.organization ? `<div class="entry-sub">${esc(v.organization)}</div>` : ""}
      ${v.bullets?.filter(Boolean).length
        ? `<ul>${v.bullets.filter(Boolean).map((b) => `<li>${esc(b)}</li>`).join("")}</ul>` : ""}
    </div>`
  }).join("\n")
  return section(s.title, body)
}

function renderPublications(s: CVSection): string {
  const list = ((s.items ?? []) as PublicationItem[]).filter((p) => p.title)
  if (!list.length) return ""
  const body = list.map((p) => `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(p.title)}</span>
        <span class="entry-date">${esc(p.date ?? "")}</span>
      </div>
      ${p.publisher ? `<div class="entry-sub">${esc(p.publisher)}</div>` : ""}
      ${p.url ? `<div class="entry-detail"><a href="${esc(p.url)}">${esc(p.url)}</a></div>` : ""}
    </div>`).join("\n")
  return section(s.title, body)
}

function renderInterests(s: CVSection): string {
  if (!s.content?.trim()) return ""
  // Single paragraph — atomic.
  return section(s.title, `<p>${esc(s.content)}</p>`, true)
}

function renderCustom(s: CVSection): string {
  // Custom = either text content or a bullet list (items as string[])
  if (s.content?.trim()) return section(s.title, `<p>${esc(s.content)}</p>`, true)
  const list = (s.items ?? []) as string[]
  const items = list.filter(Boolean)
  if (!items.length) return ""
  const compact = items.length <= 5
  return section(s.title, `<ul>${items.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`, compact)
}

function renderSection(s: CVSection, fallback: ParsedCV): string {
  switch (s.type) {
    case "summary":        return renderSummary(s)
    case "experience":     return renderExperience(s, fallback.experience)
    case "education":      return renderEducation(s, fallback.education)
    case "skills":         return renderSkills(s, { tech: fallback.skills, soft: fallback.softSkills ?? [] })
    case "projects":       return renderProjects(s)
    case "certifications": return renderCertifications(s, fallback.certifications)
    case "languages":      return renderLanguages(s, fallback.languages)
    case "awards":         return renderAwards(s)
    case "volunteer":      return renderVolunteer(s)
    case "publications":   return renderPublications(s)
    case "interests":      return renderInterests(s)
    case "custom":         return renderCustom(s)
  }
}

export function buildATSHtml(
  cv: ParsedCV,
  options?: { debug?: boolean; design?: DesignSettings; templateId?: TemplateId }
): string {
  const name = (cv.name || "").toUpperCase()
  const doc = cv as CVDoc
  const hasSections = Array.isArray(doc.sections) && doc.sections.length > 0

  // ── Contact line ──────────────────────────────────────────────────────────
  const contactParts: string[] = []
  if (cv.location) contactParts.push(esc(cv.location))
  if (cv.phone)    contactParts.push(esc(cv.phone))
  if (cv.email)    contactParts.push(`<a href="mailto:${esc(cv.email)}">${esc(cv.email)}</a>`)
  if (cv.linkedin) {
    // Clean hyperlink: anchor text is literal "LinkedIn", href is the real URL.
    contactParts.push(
      `<a href="${esc(linkedinHref(cv.linkedin))}">LinkedIn</a>`
    )
  }

  // ── Skills (grouped, ATS-friendly plain text) ─────────────────────────────
  const techSkills  = cv.skills.filter(Boolean)
  const softSkills  = (cv.softSkills ?? []).filter(Boolean)
  const techGroups  = groupSkills(techSkills)

  const technicalBlock = techGroups.length > 0
    ? `<div class="skills-block">
         <p class="skills-heading">Technical Skills</p>
         ${techGroups.map((g) =>
           g.label === "Tools"
             ? `<ul class="skills-list">${g.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
             : `<div class="skills-group"><p class="skills-row"><strong>${esc(g.label)}</strong></p><ul class="skills-list">${g.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`
         ).join("\n")}
       </div>`
    : ""

  const softBlock = softSkills.length > 0
    ? `<div class="skills-block">
         <p class="skills-heading">Soft Skills</p>
         <ul class="skills-list">${softSkills.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
       </div>`
    : ""

  const skillsContent = [technicalBlock, softBlock].filter(Boolean).join("\n")

  // ── Work Experience ───────────────────────────────────────────────────────
  const expContent = cv.experience.map((exp) => {
    const start   = exp.startDate?.trim() ?? ""
    const end     = exp.isCurrent ? "Present" : (exp.endDate?.trim() ?? "")
    const dateStr = [start, end].filter(Boolean).join(" \u2013 ")
    return `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(exp.title)}</span>
        <span class="entry-date">${esc(dateStr)}</span>
      </div>
      ${exp.company ? `<div class="entry-sub">${esc(exp.company)}${exp.location ? ` \u2013 ${esc(exp.location)}` : ""}</div>` : ""}
      ${exp.bullets.filter(Boolean).length > 0
        ? `<ul>${exp.bullets.filter(Boolean).map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
        : ""}
    </div>`
  }).join("\n")

  // ── Education ─────────────────────────────────────────────────────────────
  const eduContent = cv.education.map((edu) => {
    const start   = edu.startDate?.trim() ?? ""
    const end     = edu.endDate?.trim()   ?? ""
    const dateStr = [start, end].filter(Boolean).join(" \u2013 ")
    return `
    <div class="block">
      <div class="row">
        <span class="entry-title">${esc(edu.degree)}${edu.field ? ` \u2013 ${esc(edu.field)}` : ""}</span>
        <span class="entry-date">${esc(dateStr)}</span>
      </div>
      <div class="entry-sub">${esc(edu.institution)}${edu.location ? ` \u2013 ${esc(edu.location)}` : ""}</div>
      ${edu.gpa ? `<div class="entry-detail">GPA: ${esc(edu.gpa)}</div>` : ""}
    </div>`
  }).join("\n")

  // ── Courses / Certifications ──────────────────────────────────────────────
  const certsContent = cv.certifications.filter(Boolean).length > 0
    ? `<ul>${cv.certifications.filter(Boolean).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`
    : ""

  // ── Languages ─────────────────────────────────────────────────────────────
  const activeLangs  = cv.languages.filter((l) => l.name?.trim())
  const langsContent = activeLangs.length > 0
    ? `<p>${activeLangs.map((l) => `${esc(l.name)} \u2013 ${esc(l.level)}`).join("&nbsp;&nbsp;&nbsp;&nbsp;")}</p>`
    : ""

  const debugInit = options?.debug
    ? `<script>window.__CV_DEBUG__ = true;<\/script>`
    : ""

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>${esc(cv.name)}</title>
<style>
  /* ── CSS custom properties with base defaults ── */
  :root {
    --section-gap:  4px;
    --block-gap:    6px;
    --h2-margin:    4px;
    --ul-gap:       2px;
    --line-height:  1.30;
    --li-margin:    2px;
    --summary-lh:   1.45;
    --bullet-lh:    1.45;
  }

  * { margin: 0; padding: 0; box-sizing: border-box; }

  body {
    font-family: "Times New Roman", Times, serif;
    font-size: 10pt;
    line-height: var(--line-height);
    color: #000;
    background: #fff;
    padding: 10mm 18mm 12mm 18mm;
    max-width: 210mm;
    margin: 0 auto;
    /* Prevent dangling single-line orphans/widows at page boundaries */
    orphans: 3;
    widows: 3;
  }

  /* ── Print / PDF mode: page margins handled by @page, body padding off ── */
  @media print {
    body {
      padding: 0;
      max-width: none;
      margin: 0;
    }
  }

  /* ── Name — dominant, centered ── */
  .cv-name {
    font-size: 22pt;
    font-weight: bold;
    text-align: center;
    text-transform: uppercase;
    letter-spacing: 1.2px;
    margin-bottom: 5px;
    line-height: 1.15;
  }

  /* ── Contact line — lighter, smaller ── */
  .cv-contact {
    font-size: 9pt;
    text-align: center;
    margin-bottom: 6px;
    color: #333;
    line-height: 1.4;
  }
  .cv-contact a { color: #333; text-decoration: none; }
  .cv-contact a:hover { text-decoration: underline; }

  /* ── Section wrapper — uses CSS var for spacing ── */
  .section { margin-bottom: var(--section-gap); }

  /* A short section (summary, languages, interests, short cert list) marked
     "keep-together" must not be split across pages. Large sections like
     Experience intentionally DO NOT get this rule — they're allowed to break
     between their child .block elements so no single block is fractured. */
  .section.keep-together {
    break-inside: avoid-page;
    page-break-inside: avoid;
  }

  /* ── Divider line ── */
  .divider {
    border: none;
    border-top: 0.75pt solid #333;
    margin: 0;
  }

  /* ── Section heading — bigger, clearer separation ── */
  h2 {
    font-size: 11pt;
    font-weight: bold;
    text-transform: uppercase;
    letter-spacing: 1px;
    margin: calc(var(--h2-margin) + 3px) 0 calc(var(--h2-margin) + 1px) 0;
    /* Heading must never appear alone at the bottom of a page */
    break-after: avoid-page;
    page-break-after: avoid;
    break-inside: avoid-page;
    page-break-inside: avoid;
  }

  /* Divider that sits directly above a heading should stay with the heading */
  .divider {
    break-after: avoid-page;
    page-break-after: avoid;
  }

  /* ── Summary ── */
  p.summary {
    font-size: 10pt;
    line-height: var(--summary-lh);
    text-align: justify;
  }

  /* ── Entry blocks ── */
  .block {
    margin-bottom: calc(var(--block-gap) + 2px);
    /* A single experience/education entry should never be split across pages */
    break-inside: avoid-page;
    page-break-inside: avoid;
  }
  .block:last-child { margin-bottom: 0; }

  .row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }

  .entry-title {
    font-weight: bold;
    font-size: 10.5pt;
  }

  .entry-date {
    font-size: 9pt;
    color: #555;
    font-style: italic;
    white-space: nowrap;
    padding-left: 10px;
    flex-shrink: 0;
  }

  .entry-sub {
    font-size: 10pt;
    font-weight: 500;
    margin: 1px 0 2px;
    color: #222;
  }
  .entry-detail { font-size: 9.5pt; margin-top: 1px; color: #333; }

  /* ── Bullets — generous line-height for readability ── */
  ul {
    margin: var(--ul-gap) 0 0 18px;
    padding: 0;
  }
  li {
    font-size: 10pt;
    line-height: var(--bullet-lh);
    margin-bottom: var(--li-margin);
    padding-left: 2px;
  }

  /* ── Paragraphs (skills / languages) ── */
  p              { font-size: 10pt; margin-bottom: 2px; line-height: var(--bullet-lh); }
  p:last-child   { margin-bottom: 0; }
  strong         { font-weight: bold; }

  /* ── Skills block — grouped rows, plain text ── */
  .skills-block {
    margin-bottom: 4px;
    /* A single skills group (e.g. "Backend: Node, Django, …") is a visual
       unit — don't split its heading from its row across pages. */
    break-inside: avoid-page;
    page-break-inside: avoid;
  }
  .skills-block:last-child {
    margin-bottom: 0;
  }
  .skills-heading {
    font-weight: bold;
    font-size: 10pt;
    margin-bottom: 2px;
  }
  .skills-row {
    font-size: 10pt;
    line-height: 1.5;
    margin-bottom: 1px;
    padding-left: 2px;
  }
  .skills-row strong {
    font-weight: bold;
  }
  .skills-group {
    margin-bottom: 4px;
  }
  .skills-group:last-child {
    margin-bottom: 0;
  }
  .skills-list {
    list-style: disc;
    padding-inline-start: 18px;
    margin: 2px 0 0 0;
    font-size: 10pt;
    line-height: 1.45;
  }
  .skills-list li {
    margin-bottom: 1px;
  }

  /* Every PDF page uses these margins (not just the first one).
     Puppeteer's page.pdf() margins are synced to match in the export route. */
  @page { size: A4; margin: 10mm 18mm 12mm 18mm; }

  /* ── Design overrides (presentation layer) ── */
  ${designOverrides(options?.design, options?.templateId)}
</style>
</head>
<body>

${debugInit}

<div class="cv-name">${esc(name)}</div>

${contactParts.length > 0
  ? `<div class="cv-contact">${contactParts.join(" &nbsp;|&nbsp; ")}</div>`
  : ""}

${hasSections
  // ── Sections-aware path: respect editor order + visibility ─────────────
  ? doc.sections!
      .filter((s) => s.visible)
      .sort((a, b) => a.order - b.order)
      .map((s) => renderSection(s, cv))
      .filter(Boolean)
      .join("\n")
  // ── Legacy fixed-order path (untouched for old CVs) ────────────────────
  : [
      cv.summary       ? section("Professional Summary",                 `<p class="summary">${esc(cv.summary)}</p>`, true) : "",
      cv.education.length   ? section("Education",                       eduContent)   : "",
      cv.experience.length  ? section("Work Experience",                 expContent)   : "",
      certsContent          ? section("Courses &amp; Professional Development", certsContent, cv.certifications.filter(Boolean).length <= 6) : "",
      skillsContent         ? section("Skills",                          skillsContent) : "",
      langsContent          ? section("Languages",                       langsContent, true) : "",
    ].filter(Boolean).join("\n")}

<hr class="divider"/>

${SMART_LAYOUT_SCRIPT}
</body>
</html>`
}

/** Sanitize a string for use as a filename */
export function toFilename(name: string, role?: string): string {
  const clean = (s: string) =>
    s.trim()
     .replace(/[\u0600-\u06FF]+/g, "")
     .replace(/[^a-zA-Z0-9\s]/g, "")
     .trim()
     .replace(/\s+/g, "_")
     .slice(0, 30)

  const namePart = clean(name) || "CV"
  const rolePart = role ? clean(role) : ""
  return rolePart ? `${namePart}_CV_${rolePart}.pdf` : `${namePart}_CV.pdf`
}
