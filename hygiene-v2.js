/* hygiene-v2.js — Hygiene: every store on one page (v0.68.0, 2026-12-20, migration 098).
   Mike asked for the hygiene scores on his phone. Data: os_hygiene() = the last 16 weeks of the morning round's hygiene check
   (9 areas, 1 to 5, total 45), for the owners only, read only, no names of who scored.
   Weeks are blocks of 7 days that end on the last scored day, so a Monday never shows a "week" of one day.
   "Problems noted" reads the notes: a note line counts once per day for every problem it names (HS_WORDS). */
const HS = { data: null, at: 0, loading: false, err: null, t0: 0, tries: 0 };
const HS_WORDS = [["Ceiling fans", /ceiling|\bfans?\b/i], ["Chairs", /\bchairs?\b/i], ["Tables", /\btables?\b/i], ["Mouse or rat", /\bmouse\b|\bmice\b|\brats?\b/i], ["Cockroaches", /roach/i], ["Mosquitoes", /mosquito/i],
  ["Leaks", /\bleak/i], ["Bad smell", /smell|odou?r|stink/i], ["Not organized", /organi[sz]|arranged/i], ["Shelves", /shel(f|ves)/i], ["Toilet", /toilet|\bcr\b/i]];
const hsF = v => (v + 1e-6).toFixed(1), hsAvg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const hsDay = d => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }).replace("Sept", "Sep");
const hsHere = () => /^#\/(hygiene|overview)/.test(location.hash || "") || (role() === "owner" && !location.hash);
async function hsLoad(force) {
  if (typeof sb === "undefined" || !sb.rpc) return;
  if (HS.loading && Date.now() - HS.t0 < 8000) return;
  if (!force && HS.data && Date.now() - HS.at < 120e3) return;
  HS.loading = true; HS.t0 = Date.now(); const t0 = HS.t0; let r;
  try { r = await sb.rpc("os_hygiene"); } catch (e) { r = { error: e }; }
  if (t0 !== HS.t0) return;   /* a newer call took over */
  HS.loading = false;
  if (r.error || !r.data || !Array.isArray(r.data.rows)) HS.err = (r.error && r.error.message) || "no answer"; else { HS.err = null; HS.data = r.data; HS.at = Date.now(); HS.tries = 0; }
  if (hsHere()) render();
}
function hsNeed() {   /* as on the Overview: a call sent before sign-in settled can get lost, so ask again while there is nothing to show */
  if (!HS.data || Date.now() - HS.at > 120e3) { if (!HS.err || HS.data) setTimeout(() => hsLoad(), 0); }
  if (!HS.data && HS.tries < 8) { HS.tries++; setTimeout(() => { if (!HS.data && hsHere()) hsLoad(true); }, 3000); }
}
function hsStores() {
  const by = {}, R = HS.data.rows; if (!R.length) return [];
  const end = R.reduce((m, r) => r.day > m ? r.day : m, "");
  R.forEach(r => { if (!Array.isArray(r.scores) || r.scores.length !== 9) return; const sc = r.scores.map(Number); (by[r.store] = by[r.store] || { code: r.store, name: r.name, rows: [] }).rows.push({ day: r.day, sc, total: r.total != null ? +r.total : sum(sc), note: r.note }); });
  return Object.values(by).map(s => {
    const span = (from, to) => s.rows.filter(r => r.day > addDays(end, -from) && r.day <= addDays(end, -to));
    s.end = end; s.weeks = Array.from({ length: 12 }, (_, i) => hsAvg(span((12 - i) * 7, (11 - i) * 7).map(r => r.total)));
    s.now = s.weeks[11]; const b4 = hsAvg(span(35, 7).map(r => r.total)); s.diff = s.now != null && b4 != null ? s.now - b4 : null;
    s.r28 = span(28, 0); s.good28 = s.r28.filter(r => r.total >= 32).length;
    s.areas = HYG_AREAS.map((n, i) => ({ n, v: hsAvg(s.r28.map(r => r.sc[i])) }));
    const P = {};
    span(84, 0).forEach(r => String(r.note || "").split(/\n+/).forEach(line => HS_WORDS.forEach(([n, re]) => { if (!re.test(line)) return; const p = P[n] = P[n] || { n, days: new Set(), first: r.day }; p.days.add(r.day); p.last = r.day; p.text = line.trim(); })));
    s.probs = Object.values(P).map(p => ({ ...p, k: p.days.size, open: p.last > addDays(end, -14) })).sort((a, b) => b.open - a.open || b.k - a.k);
    s.main = s.probs.find(p => p.open); s.last = s.rows[s.rows.length - 1];
    return s;
  }).sort((a, b) => (a.now == null ? 99 : a.now) - (b.now == null ? 99 : b.now));
}
const hsDiff = v => v == null ? "" : `${hsF(Math.abs(v)) === "0.0" ? "" : v > 0 ? "+" : "−"}${hsF(Math.abs(v))}`;
function hsLine(s, big) {
  const W = big ? 330 : 74, H = big ? 136 : 36, l = big ? 24 : 4, r = big ? 8 : 6, t = big ? 10 : 7, b = big ? 24 : 7, real = s.weeks.filter(v => v != null); if (!real.length) return "<span></span>";
  const lo = Math.min(big ? 22 : 24, ...real.map(v => v - 1)), hi = Math.max(38, ...real.map(v => v + 1)), X = i => l + (W - l - r) * i / 11, Y = v => t + (H - t - b) * (hi - v) / (hi - lo);
  let d = "", pen = false; s.weeks.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; pen = true; });
  const li = s.weeks.reduce((m, v, i) => v != null ? i : m, 0);
  const ax = big ? [32, 23].filter(v => v >= lo).map(v => `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="0" y="${Y(v) + 4}">${v}</text>`).join("") + `<text x="${W - r}" y="${Y(32) - 6}" text-anchor="end">good from 32</text><text x="${l}" y="${H - 4}">${hsDay(addDays(s.end, -83))}</text><text x="${W - r}" y="${H - 4}" text-anchor="end">${hsDay(s.end)}</text>` : "";
  const hit = big ? s.weeks.map((v, i) => v == null ? "" : `<rect x="${(X(i) - 13).toFixed(1)}" y="0" width="26" height="${H - b}" fill="transparent" data-tt="${esc(hsDay(addDays(s.end, -(11 - i) * 7 - 6)))} to ${esc(hsDay(addDays(s.end, -(11 - i) * 7)))}|${hsF(v)} of 45 on average"/>`).join("") : "";
  return `<svg class="hsln" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(s.name)}, 12 weeks, from ${hsF(real[0])} to ${hsF(real[real.length - 1])} of 45">${ax}<path d="${d}"/><circle cx="${X(li).toFixed(1)}" cy="${Y(s.weeks[li]).toFixed(1)}" r="4"/>${hit}</svg>`;
}
const hsRows = L => L.map(s => `<button class="hsrow" onclick="go('#/hygiene/${esc(s.code)}')"><span class="hsnm"><b>${esc(s.name)}</b><span class="tiny mut">${s.main ? `${esc(s.main.n)} · noted ${s.main.k}×` : "no problem noted in 14 days"}</span></span>${hsLine(s)}<span class="hsv"><b class="num">${s.now == null ? "—" : hsF(s.now)}</b><span class="tiny mut num">${hsDiff(s.diff)}</span></span></button>`).join("");
const hsNoteLine = `Average of the last 7 days, out of 45. Good from 32, excellent from 41. Small number: change against the 4 weeks before.`;
function hsCard() {   /* the card on the Overview; says nothing when the scores cannot be read */
  hsNeed(); if (!HS.data) return HS.err ? "" : `<section class="card"><h2>Hygiene</h2><div class="mut small">Loading the scores…</div></section>`;
  const L = hsStores(); if (!L.length) return "";
  return `<section class="card"><h2>Hygiene <span class="tiny mut">lowest first · tap a store</span></h2>${hsRows(L)}<div class="tiny mut" style="margin-top:8px">${hsNoteLine}</div></section>`;
}
function viewHygiene(code) {
  if (!canOpen("hygiene")) return shell("Hygiene", "", `<div class="alert info">For the owners.</div>`, { back: homeHref() });
  hsNeed();
  if (!HS.data) return shell("Hygiene", "every store", `<section class="card"><div class="mut">${HS.err ? `Could not load the scores: ${esc(HS.err)}. <a href="#/hygiene" onclick="HS.err=null;hsLoad(true);return false">Try again</a>` : "Loading the scores…"}</div></section>`, { back: homeHref() });
  const L = hsStores(); if (!L.length) return shell("Hygiene", "every store", `<section class="card"><div class="mut">No scores in the last 16 weeks.</div></section>`, { back: homeHref() });
  const s = code && L.find(x => x.code === code);
  if (!s) return shell("Hygiene", `every store · to ${esc(hsDay(L[0].end))}`, `<section class="card"><h2>Stores <span class="tiny mut">lowest first · tap a store</span></h2>${hsRows(L)}</section><div class="tiny mut" style="margin:8px 2px">${hsNoteLine} The line: 12 weeks. The small text: the problem noted most often that was still noted in the last 14 days.</div>`, { back: homeHref() });
  const b = s.now == null ? null : hygBand(s.now), lo = Math.min(...s.areas.map(a => a.v == null ? 9 : a.v));
  const probs = s.probs.length ? s.probs.map(p => `<div class="hsp"><div class="hsph"><b>${esc(p.n)}</b>${chip(p.open ? "bad" : "", `${p.k}×`)}</div><div class="small">“${esc(p.text)}”</div><div class="tiny mut">${p.k > 1 ? `first ${esc(hsDay(p.first))} · last ${esc(hsDay(p.last))}` : esc(hsDay(p.last))}${p.open ? "" : " · not noted in the last 14 days"}</div></div>`).join("") : `<div class="mut small">No problem written down in 12 weeks.</div>`;
  const areas = `<div class="hb">${s.areas.filter(a => a.v != null).sort((x, y) => x.v - y.v).map(a => `<div class="hbr c2area ${a.v === lo ? "best" : ""}"><span class="nm">${esc(a.n)}</span><span class="tr"><i style="width:${(a.v / 5 * 100).toFixed(0)}%"></i></span><span class="vl num">${hsF(a.v)}</span></div>`).join("")}</div>`;
  const days = s.rows.slice(-28).reverse();
  return shell(esc(s.name), `last check ${esc(hsDay(s.last.day))}: ${s.last.total}`, `
    <section class="card"><div class="hstop"><div><span class="big num">${s.now == null ? "—" : hsF(s.now)}</span> <span class="mut small">/ 45 · 7 days</span></div>${b ? chip(b[1], b[0]) : ""}</div>${hsLine(s, true)}
      <div class="small mut" style="margin-top:8px">${s.good28} of ${s.r28.length} checks in the last 4 weeks were good (32 or more).${s.r28.length < 28 ? ` ${28 - s.r28.length} morning${s.r28.length === 27 ? "" : "s"} without a score.` : ""}</div></section>
    <section class="card"><h2>Problems noted <span class="tiny mut">last 12 weeks</span></h2>${probs}</section>
    <section class="card"><h2>The nine areas <span class="tiny mut">last 4 weeks, of 5 · lowest first</span></h2>${areas}</section>
    <section class="card"><details class="tbl"><summary>Every check, last ${days.length}</summary>${days.map(r => `<div class="hsp"><div class="hsph"><span class="small">${esc(dayName(r.day))}</span><b class="num">${r.total}</b></div>${r.note ? `<div class="tiny mut">${esc(r.note).replace(/\n+/g, "<br>")}</div>` : ""}</div>`).join("")}</details></section>`, { back: "#/hygiene" });
}
