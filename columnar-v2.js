/* columnar-v2.js — Columnar book: what each store wrote in its columnar book (v0.72.0, 2026-12-21). Read only, masters only.
   Stefan: "a report for the Columnar book amount: per store, with a daily average and a monthly total".
   Data: walk_run.columnar_sales, typed in the morning run (step 6). The morning run is about the day before, so an amount counts for columnar_date;
   without a date, or with the date of the run itself (it was morning), for the day before the run.
   Daily average = month total / days with an amount. A written 0 is an amount; an empty field is not, it shows as a missing day.
   An amount over 3 times the store's middle amount of that month is pointed out (typing error?), never changed and never left out. */
const CB = { rows: null, at: 0, loading: false, err: null, t0: 0, tries: 0, month: null };
const CB_STORES = [["MCC", "My Crepes Cafe"], ["DC", "Dragon Crepe"], ["MCBC", "MyCrepes Beach Club"], ["BK", "Burger Kong"], ["P99", "Pizza 99"]];
const cbHere = () => /^#\/columnar/.test(location.hash || "");
const cbMonth = m => new Date(m + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const cbDay = d => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }).replace("Sept", "Sep");
const cbDays = n => `${n} day${n === 1 ? "" : "s"}`;
async function cbLoad(force) {
  if (typeof sb === "undefined" || !sb.from) return;
  if (CB.loading && Date.now() - CB.t0 < 8000) return;
  if (!force && CB.rows && Date.now() - CB.at < 120e3) return;
  CB.loading = true; CB.t0 = Date.now(); const t0 = CB.t0, all = []; let err = null;
  try {
    for (let i = 0; ; i += 1000) {   /* the server hands out 1,000 rows at a time */
      const r = await sb.from("walk_run").select("store,day,columnar_sales,columnar_date").order("day", { ascending: true }).order("store", { ascending: true }).range(i, i + 999);
      if (r.error) { err = r.error; break; }
      all.push(...(r.data || [])); if ((r.data || []).length < 1000) break;
    }
  } catch (e) { err = e; }
  if (t0 !== CB.t0) return;   /* a newer call took over */
  CB.loading = false;
  if (err) CB.err = err.message || "no answer"; else { CB.err = null; CB.rows = all; CB.at = Date.now(); CB.tries = 0; }
  if (cbHere()) render();
}
function cbNeed() { if ((!CB.rows || Date.now() - CB.at > 120e3) && !CB.loading && CB.tries < 3) { CB.tries++; setTimeout(cbLoad, 0); } }
/* { store: { day: amount or null } }, the first day of the records and the last day a morning run could cover (yesterday) */
function cbBook() {
  const by = {}; let first = null, last = null;
  CB.rows.forEach(r => {
    const d = r.columnar_date && r.columnar_date < r.day ? r.columnar_date : addDays(r.day, -1), v = r.columnar_sales == null ? null : +r.columnar_sales, s = by[r.store] = by[r.store] || {};
    if (v != null || s[d] === undefined) s[d] = v;
    if (!first || d < first) first = d; if (!last || d > last) last = d;
  });
  return { by, first, last };
}
function cbStat(B, code, m) {
  const mEnd = addDays(addDays(m + "-01", 31).slice(0, 7) + "-01", -1), from = m + "-01" > B.first ? m + "-01" : B.first, to = mEnd < B.last ? mEnd : B.last, D = B.by[code] || {}, days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push({ d, v: D[d] == null ? null : D[d] });
  const w = days.filter(x => x.v != null), t = sum(w.map(x => x.v)), a = w.map(x => x.v).sort((x, y) => x - y), n = a.length, mid = n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : 0;
  days.forEach(x => { x.odd = n > 4 && mid > 0 && x.v > mid * 3; });
  return { code, from, to, days, n, total: n ? t : null, avg: n ? t / n : null, mid, odd: days.filter(x => x.odd) };
}
const cbMonths = B => { const L = []; for (let m = B.last.slice(0, 7); m >= B.first.slice(0, 7); m = addDays(m + "-01", -1).slice(0, 7)) L.push(m); return L; };
const cbOddBox = L => L.length ? `<div class="alert warn"><div><b>Please check in the book</b>${L.map(([name, x, mid]) => `<div class="small">${esc(name)}, ${esc(cbDay(x.d))}: ${peso(x.v)}. A usual day is about ${peso(mid)}.</div>`).join("")}<div class="tiny">Still counted in the total and the average.</div></div></div>` : "";
function viewColumnar(code) {
  if (!canOpen("columnar")) return shell("Columnar book", "", `<div class="alert info">For the owners.</div>`, { back: homeHref() });
  cbNeed();
  if (!CB.rows) return shell("Columnar book", "every store", `<section class="card"><div class="mut">${CB.err ? `Could not load the amounts: ${esc(CB.err)}. <a href="#/columnar" onclick="CB.err=null;cbLoad(true);return false">Try again</a>` : "Loading the amounts…"}</div></section>`, { back: homeHref() });
  if (!CB.rows.length) return shell("Columnar book", "every store", `<section class="card"><div class="mut">No morning run yet.</div></section>`, { back: homeHref() });
  const B = cbBook(), ms = cbMonths(B), st = CB_STORES.find(s => s[0] === code);
  if (st) return cbStore(B, ms, st);
  const m = ms.includes(CB.month) ? CB.month : ms[0], L = CB_STORES.map(([c, name]) => ({ name, ...cbStat(B, c, m) })), all = sum(L.map(s => s.total || 0)), open = L[0].days.length;
  const chips = ms.length > 1 ? `<div class="rng" style="margin-bottom:12px">${ms.map(x => `<button class="${x === m ? "on" : ""}" onclick="CB.month='${x}';render()">${esc(cbMonth(x))}</button>`).join("")}</div>` : "";
  const row = (s, tag, at) => `<${tag} class="cbkrow"${at}><span class="cbknm"><b>${esc(s.name)}</b><span class="tiny mut">${s.sub}</span></span><span class="num">${peso(s.avg)}</span><b class="num">${peso(s.total)}</b></${tag}>`;
  return shell("Columnar book", `${esc(cbDay(L[0].from))} to ${esc(cbDay(L[0].to))}`, `${chips}${cbOddBox(L.flatMap(s => s.odd.map(x => [s.name, x, s.mid])))}
    <section class="card"><h2>${esc(cbMonth(m))} <span class="tiny mut">tap a store</span></h2>
      <div class="cbkrow cbkhd tiny mut"><span>Store</span><span>Daily average</span><span>Month total</span></div>
      ${L.map(s => row({ ...s, sub: s.n === open ? cbDays(open) : `${s.n} of ${cbDays(open)}` }, "button", ` onclick="go('#/columnar/${s.code}')"`)).join("")}
      ${row({ name: "All stores", sub: "averages added up", avg: sum(L.map(s => s.avg || 0)), total: all }, "div", "")}</section>
    <div class="tiny mut" style="margin:8px 2px">The amounts typed in the morning run under Columnar book. Daily average: the total divided by the days with an amount. ${B.first > m + "-01" ? `The records start on ${esc(cbDay(B.first))}.` : ""}</div>`, { back: homeHref() });
}
function cbStore(B, ms, [code, name]) {
  const S1 = ms.map(m => ({ m, ...cbStat(B, code, m) })), cur = S1.find(s => s.m === CB.month) || S1[0];
  const table = `<table class="t cbkt"><thead><tr><th>Month</th><th class="n">Days</th><th class="n">Average</th><th class="n">Total</th></tr></thead><tbody>${S1.map(s => `<tr><td>${esc(new Date(s.m + "-01T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" }).replace("Sept", "Sep"))}</td><td class="n num">${s.n}/${s.days.length}</td><td class="n num">${peso(s.avg)}</td><td class="n num"><b>${peso(s.total)}</b></td></tr>`).join("")}</tbody></table>`;
  const chips = ms.length > 1 ? `<div class="rng" style="margin-bottom:8px">${ms.map(x => `<button class="${x === cur.m ? "on" : ""}" onclick="CB.month='${x}';render()">${esc(cbMonth(x))}</button>`).join("")}</div>` : "";
  return shell(esc(name), "columnar book", `
    <section class="card"><h2>By month</h2>${table}</section>
    <section class="card"><h2>Every day</h2>${chips}${cbOddBox(cur.odd.map(x => [name, x, cur.mid]))}${cur.days.slice().reverse().map(x => `<div class="cbkd"><span>${esc(dayName(x.d))}</span>${x.odd ? chip("warn", "check") : ""}${x.v == null ? `<span class="mut">no amount</span>` : `<b class="num">${peso(x.v)}</b>`}</div>`).join("")}</section>`, { back: "#/columnar" });
}
