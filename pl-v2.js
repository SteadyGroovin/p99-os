/* pl-v2.js — P&L by month and line, for a store whose monthly books are loaded line by line (v0.44.0, 2026-12-07, migration 070).
   Stefan, 4 Dec: "O KOKO should really already be in the OS with all the details and data we have here. The accounting should be
   all there." 7 Dec: inside the app as its own store, the P&L for his login only, shown as O KOKO with the Valhalla note.
   Data: fin_pl_month (status, the monthly book, the book's own PROFIT cell) and fin_pl_line (label, block, amount, the book cells),
   loaded from the nine monthly books by finance/load_okoko_pl.py. Read: masters only (the database refuses everyone else).
   Overview: tiles, one row per month, the statement with the months across. One month: the statement with % of revenue, what is in
   the book but not part of the month, and the book's own profit as the check. Nothing is typed here; the books stay the source. */

const PL = { state: "idle", store: null, lines: [], months: [], err: "" };
const PL_STORES = { OK: { name: "O KOKO", note: "Traded as Valhalla until 13 Sep 2026." } };
const PL_BLOCKS = [["revenue", "Revenue", "as received"], ["cogs", "Cost of goods", ""], ["staff", "Staff", ""], ["occupancy", "Occupancy and utilities", ""], ["operating", "Operating", ""], ["taxes", "Taxes and permits", ""]];
const PL_EXP = ["cogs", "staff", "occupancy", "operating", "taxes"];
const plDev = () => typeof sb === "undefined" || (window.OS_LOADED && window.OS_LOADED.dev);
const plHas = store => !!PL_STORES[store];

async function plLoad(store, force) {
  if (PL.state === "loading" || (PL.store === store && ["ok", "fail"].includes(PL.state) && !force)) return;
  PL.state = "loading"; PL.store = store;
  try {
    let d;
    if (plDev()) d = await fetch("dev-pl.json").then(r => r.json());
    else {
      const [a, b] = await Promise.all([finPage(() => sb.from("fin_pl_line").select("*").eq("store", store).order("month").order("sort")), sb.from("fin_pl_month").select("*").eq("store", store).order("month")]);
      if (b.error) throw b.error;
      d = { fin_pl_line: a, fin_pl_month: b.data };
    }
    PL.lines = (d.fin_pl_line || []).filter(r => r.store === store).map(r => ({ ...r, amount: +r.amount }));
    PL.months = (d.fin_pl_month || []).filter(r => r.store === store).map(r => ({ ...r, book_profit: r.book_profit == null ? null : +r.book_profit })).sort((x, y) => x.month < y.month ? -1 : 1);
    PL.state = "ok";
  } catch (x) { PL.state = "fail"; PL.err = x.message || String(x); }
  if (/^#\/(pl|finance)/.test(location.hash)) render();
}

/* ---------- figures ---------- */
const plR = v => Math.round(v * 100) / 100;
const plSum = a => plR(a.reduce((s, v) => s + v, 0));
const plP = v => v == null ? "—" : (v < -0.5 ? "−" : "") + peso(Math.abs(v));                                    /* whole pesos */
const plP2 = v => v == null ? "—" : (v < -0.005 ? "−" : "") + "₱" + Math.abs(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });   /* to the centavo */
const plNum = (v, f = plP) => `<span class="nw${v < -0.005 ? " plneg" : ""}">${f(v)}</span>`;
const plShare = (v, base) => base ? (v < 0 ? "−" : "") + Math.abs(v / base * 100).toFixed(1).replace(/\.0$/, "") + "%" : "";
const plMonthShort = m => new Date(m + "-01T00:00:00").toLocaleDateString("en-PH", { month: "short" });
function plCalc(rows) {   /* the rows of one month, or of several months together */
  const blk = b => plSum(rows.filter(r => r.block === b).map(r => r.amount)), one = k => plSum(rows.filter(r => r.line === k).map(r => r.amount));
  const o = { revenue: blk("revenue"), oneoff: blk("oneoff") }; PL_EXP.forEach(b => o[b] = blk(b));
  o.expenses = plSum(PL_EXP.map(b => o[b])); o.gross = plR(o.revenue - o.cogs); o.oper = plR(o.revenue - o.expenses); o.result = plR(o.oper - o.oneoff);
  o.bridge = plR(blk("bridge") - 2 * one("ewb"));   /* the bank's opening deposit was booked as an expense, so it comes off; the other bridge lines come on */
  o.book = plR(o.result + o.bridge);
  return o;
}
const plRows = m => PL.lines.filter(r => r.month === m);
const plDefs = () => { const seen = {}; return PL.lines.filter(r => !seen[r.line] && (seen[r.line] = 1)).sort((a, b) => a.sort - b.sort); };   /* the lines, once, in order */
const plStatus = s => s === "closed" ? chip("", "closed") : /^to /.test(s || "") ? chip("warn", esc(s)) : chip("ok", esc(s || "traded"));
function plCheck() {   /* does each month rebuild the book's own PROFIT cell? */
  const bad = PL.months.filter(x => x.book_profit != null && Math.abs(plCalc(plRows(x.month)).book - x.book_profit) > 0.005).map(x => x.month);
  return { n: PL.months.length, bad };
}

/* ---------- views ---------- */
function viewPL(store, month) {
  store = store || (typeof curStore === "function" ? curStore() : "OK");
  const S0 = PL_STORES[store];
  if (!S0) return shell("P&L", esc(store), `<section class="card small mut">No monthly P&L is loaded for this store.</section>`, { back: "#/today" });
  if (PL.store !== store || PL.state === "idle") plLoad(store);
  if (PL.state !== "ok" || PL.store !== store) return shell("P&L", esc(S0.name), PL.state === "fail" ? `<div class="alert bad">Could not load: ${esc(PL.err)} <button class="btn sm" onclick="plLoad('${store}',true)">Try again</button></div>` : `<section class="card mut small">Loading…</section>`, { back: "#/today" });
  if (!PL.months.length) return shell("P&L", esc(S0.name), `<section class="card small mut">Nothing is loaded yet.</section>`, { back: "#/today" });
  return month && PL.months.some(x => x.month === month) ? plMonthView(store, S0, month) : plOverview(store, S0);
}
const plChips = (store, sel) => `<div class="rng"><button class="${sel ? "" : "on"}" onclick="go('#/pl/${store}')">All</button>${PL.months.map(x => `<button class="${x.month === sel ? "on" : ""}" onclick="go('#/pl/${store}/${x.month}')">${esc(plMonthShort(x.month))}</button>`).join("")}</div>`;
const plTile = (lab, val, sub) => `<section class="card kt"><div class="lab">${lab}</div><div class="val num">${val}</div><div class="trend">${sub}</div></section>`;
const plSpan = () => { const a = PL.months[0].month, z = PL.months[PL.months.length - 1].month; return a === z ? monthName(a) : `${plMonthShort(a)} to ${monthName(z)}`; };
function plFoot() {
  const c = plCheck(), at = PL.months.map(x => x.loaded_at).filter(Boolean).sort().pop();
  return `<div class="tiny mut" style="margin-top:4px">${c.bad.length ? chip("warn", `▲ ${c.bad.length} of ${c.n} months differ from their book`) : chip("ok", `✓ ${c.n} of ${c.n} months equal their book`)} Source: the monthly books, tab MAIN${at ? ", read " + esc(new Date(at).toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" })) : ""}. A change in a book shows here after the next load.</div>`;
}

function plOverview(store, S0) {
  const T = plCalc(PL.lines), per = PL.months.map(x => ({ ...x, c: plCalc(plRows(x.month)) }));
  const max = Math.max(1, ...per.map(x => Math.abs(x.c.result)));
  const tiles = `<div class="grid2">${plTile("Revenue", plP(T.revenue), "as received")}${plTile("Gross profit", plNum(T.gross), `${plShare(T.gross, T.revenue)} of revenue`)}${plTile("Operating result", plNum(T.oper), `${plShare(T.oper, T.revenue)} of revenue`)}${plTile("Result", plNum(T.result), T.oneoff ? `after one-offs ${plP(T.oneoff)}` : "of the months")}</div>`;
  const byMonth = `<section class="card"><h2>By month <span class="tiny mut">each month alone, nothing carried in</span></h2><div class="list">${per.map(x => { const w = Math.round(Math.abs(x.c.result) / max * 50);
    return `<button class="row tap" onclick="go('#/pl/${store}/${x.month}')"><div class="main"><div class="name">${esc(monthName(x.month))} ${plStatus(x.status)}</div><div class="meta">Revenue ${plP(x.c.revenue)}</div>
      <div class="plbar" aria-hidden="true"><i class="${x.c.result < 0 ? "neg" : "pos"}" style="width:${w}%;${x.c.result < 0 ? `right:50%` : `left:50%`}"></i></div></div><div class="num plres">${plNum(x.c.result)}</div><span class="chev">${ic("chevron-right")}</span></button>`; }).join("")}</div></section>`;
  /* the statement, months across */
  const cols = per.length + 2, defs = plDefs(), amt = (m, k) => { const r = PL.lines.find(x => x.month === m && x.line === k); return r ? r.amount : 0; };
  const cell = (v, strong) => `<td class="n num">${Math.abs(v) < 0.005 ? `<span class="mut">·</span>` : strong ? `<b>${plNum(v)}</b>` : plNum(v)}</td>`;
  const tr = (lab, f, cls = "") => `<tr class="${cls}"><td>${lab}</td>${per.map(x => cell(f(x), !!cls)).join("")}${cell(f({ month: null, c: T }), true)}</tr>`;
  const body = [];
  PL_BLOCKS.forEach(([b, name, hint]) => {
    const ls = defs.filter(d => d.block === b && PL.lines.some(r => r.line === d.line && Math.abs(r.amount) > 0.005));
    body.push(`<tr class="fhd"><td colspan="${cols}">${name}${hint ? ` <span class="tiny mut">${hint}</span>` : ""}</td></tr>`);
    ls.forEach(d => body.push(tr(esc(d.label), x => x.month ? amt(x.month, d.line) : plSum(PL.lines.filter(r => r.line === d.line).map(r => r.amount)))));
    body.push(tr(`<b>${b === "revenue" ? "Trading revenue" : "Total " + name.toLowerCase()}</b>`, x => x.c[b], "fsub"));
    if (b === "cogs") body.push(tr("<b>Gross profit</b>", x => x.c.gross, "fsub"));
  });
  body.push(tr("<b>Operating result</b>", x => x.c.oper, "fres"));
  defs.filter(d => d.block === "oneoff" && PL.lines.some(r => r.line === d.line && Math.abs(r.amount) > 0.005)).forEach(d => body.push(tr(esc(d.label), x => x.month ? amt(x.month, d.line) : T.oneoff)));
  body.push(tr("<b>Result of the month</b>", x => x.c.result, "fres"));
  const head = `<tr><th>${esc(String(PL.months[0].month).slice(0, 4))}</th>${per.map(x => `<th class="n"><a href="#/pl/${store}/${x.month}">${esc(plMonthShort(x.month))}</a></th>`).join("")}<th class="n">Total</th></tr>`;
  const stmt = `<section class="card"><h2>Statement <span class="tiny mut">pesos, months across</span></h2><div class="fscroll"><table class="t fpl plwide"><thead>${head}</thead><tbody>${body.join("")}</tbody></table></div></section>`;
  return shell("P&L", `${esc(S0.name)} · ${esc(plSpan())}`, `<div class="plnav">${plChips(store, null)}</div><div class="card fwarnline"><span class="chip fst info"><i aria-hidden="true">≈</i>From the books</span> <span class="small">${esc(S0.note)} Sales are what was received.</span></div>` + tiles + byMonth + stmt + plFoot(), { back: "#/today" });
}

function plMonthView(store, S0, m) {
  const X = PL.months.find(x => x.month === m), rows = plRows(m), C = plCalc(rows), nz = r => Math.abs(r.amount) > 0.005;
  const tiles = `<div class="grid2">${plTile("Revenue", plP(C.revenue), "as received")}${plTile("Gross profit", plNum(C.gross), C.revenue ? `${plShare(C.gross, C.revenue)} of revenue` : "no revenue")}${plTile("Staff", plP(C.staff), C.revenue ? `${plShare(C.staff, C.revenue)} of revenue` : "")}${plTile("Result", plNum(C.result), C.revenue ? `${plShare(C.result, C.revenue)} of revenue` : "")}</div>`;
  const line = (lab, v, cls = "", cells = "", share = true) => `<tr class="${cls}"><td>${lab}${cells ? `<div class="tiny mut">MAIN ${esc(cells)}</div>` : ""}</td><td class="n num">${cls ? `<b>${plNum(v, plP2)}</b>` : plNum(v, plP2)}</td><td class="n mut">${share && C.revenue ? plShare(v, C.revenue) : ""}</td></tr>`;
  const body = [];
  PL_BLOCKS.forEach(([b, name, hint]) => {
    const ls = rows.filter(r => r.block === b && nz(r)).sort((x, y) => x.sort - y.sort);
    body.push(`<tr class="fhd"><td colspan="3">${name}${hint ? ` <span class="tiny mut">${hint}</span>` : ""}</td></tr>`);
    if (!ls.length) body.push(`<tr><td colspan="3" class="mut small">Nothing in the book this month.</td></tr>`);
    ls.forEach(r => body.push(line(esc(r.label), r.amount, "", r.cells)));
    body.push(line(`<b>${b === "revenue" ? "Trading revenue" : "Total " + name.toLowerCase()}</b>`, C[b], "fsub"));
    if (b === "cogs") body.push(line("<b>Gross profit</b>", C.gross, "fsub"));
  });
  body.push(line("<b>Operating result</b>", C.oper, "fres"));
  rows.filter(r => r.block === "oneoff" && nz(r)).forEach(r => body.push(line(esc(r.label), r.amount, "", r.cells)));
  body.push(line("<b>Result of the month</b>", C.result, "fres"));
  const br = rows.filter(r => r.block === "bridge" && nz(r)).sort((x, y) => x.sort - y.sort);
  const ok = X.book_profit != null && Math.abs(C.book - X.book_profit) < 0.005;
  const bridge = `<section class="card"><h2>The book <span class="tiny mut">what the monthly book shows as profit</span></h2><div class="fscroll"><table class="t fpl"><tbody>
    ${line("Result of the month", C.result, "", "", false)}${br.map(r => line(`${esc(r.label)} <span class="tiny mut">in the book, not part of the month</span>`, r.line === "ewb" ? -r.amount : r.amount, "", r.cells, false)).join("")}
    ${line("<b>Profit as the book shows it</b>", C.book, "fres", "", false)}</tbody></table></div>
    <div class="small" style="margin-top:10px">${X.book_profit == null ? `<span class="mut">The book's profit cell was not loaded.</span>` : ok ? `${chip("ok", "✓ equals the book")} <span class="mut">The book's own profit cell reads ${plP2(X.book_profit)}.</span>` : `${chip("warn", "▲ differs from the book")} <span class="mut">The book's own profit cell reads ${plP2(X.book_profit)}.</span>`}</div>
    ${X.book_file ? `<div style="margin-top:10px"><a class="btn" href="https://docs.google.com/spreadsheets/d/${encodeURIComponent(X.book_file)}/edit" target="_blank" rel="noopener">Open the monthly book</a></div>` : ""}</section>`;
  const stmt = `<section class="card"><h2>Statement <span class="tiny mut">${esc(monthName(m))}</span> ${plStatus(X.status)}</h2><div class="fscroll"><table class="t fpl"><thead><tr><th>Line</th><th class="n">${esc(plMonthShort(m))}</th><th class="n">% revenue</th></tr></thead><tbody>${body.join("")}</tbody></table></div></section>`;
  return shell("P&L", `${esc(S0.name)} · ${esc(monthName(m))}`, `<div class="plnav">${plChips(store, m)}</div>` + tiles + stmt + bridge + plFoot(), { back: "#/pl/" + store });
}
