/* v0.50.0 (2026-12-13, migration 077; Stefan: Cherry has an expense box, a reserve the team calls "the vault" and a supplier fund; "we really have history,
   which is transparent enough ... we don't really have logs right now"): six pots, the time and the photo on every movement, counts in the history,
   and a "Changes" list per pot from money_log (every edit, delete and start, with who, when, before and after). History reaches back to the start.
   fund-v2.js — v0.46.0 (2026-12-09, migration 072): Cherry's money screens for the Sunday 13 Dec launch.
   Review: reports/2026-12-09-cherry-money-launch-review.md. Stefan, 9 Dec: "Yes, build them". Goal: more information, far less work.
   Payables (#/payables): the 1–15, 16–end or whole-month payables run of every store in one table, laid out like her PAYABLES
     summary sheet (supplier × store, paid, open, pay date). Print and CSV. Data: os_bills_office (order-v2.js bpLoad).
   Office cash (#/fund): the office pots across all stores (office fund = Cherry's box, vault, bank, GCash). Each has a start
     (party_opening, store HO, an owner sets it after a count), every peso in with where it came from, every peso out, a running
     balance, and counts against the expected balance. Data: os_fund_ledger. Money in = a money move saved under store HO.
   Expense (#/spend): the day's list, the printed report and the stores' own entries. Recording is the one form in oneform-v2.js
     (v0.55.0; before that a single card here saved one receipt of kind 'other' without item lines). */

const FD = { state: "idle", data: null, err: "", at: 0, pot: "office_fund", range: "run", form: null, sp: null, last: null, claim: null, undo: null };
const FD_POTS = [["office_fund", "Expense box", "daily buying"], ["reserve", "Reserve", "the vault: change and emergency cash"], ["supplier_fund", "Supplier fund", "money for supplier bills"],
  ["vault", "Main vault", "store cash from the morning run"], ["bank", "Bank", ""], ["gcash", "GCash", ""]];
const FD_FROM = [["stefan", "Stefan"], ["mike", "Mike"], ["office_fund", "Expense box"], ["reserve", "Reserve"], ["supplier_fund", "Supplier fund"], ["vault", "Main vault"], ["bank", "Bank"], ["gcash", "GCash"], ["store_fund", "Store cash"]];
const FD_STORES = [["MCC", "My Crepes Cafe"], ["DC", "Dragon Crepe"], ["MCBC", "Beach Club"], ["BK", "Burger Kong"], ["P99", "Pizza 99"], ["STO", "Storage"], ["HO", "Office"], ["DH", "Doner House"], ["OK", "O KOKO"], ["SP", "Steampunk"]];   /* v0.52.3: Storage for stock shared by several stores, e.g. dome lids (Stefan, 14 Dec) */
const fdPotName = k => (FD_POTS.find(p => p[0] === k) || FD_FROM.find(p => p[0] === k) || [k, k])[1];
const fdStoreName = k => (FD_STORES.find(s => s[0] === k) || [k, k])[1];
const fdDev = () => typeof sb === "undefined" || !sb.rpc || (window.OS_LOADED && window.OS_LOADED.dev);
const fdR = v => Math.round(v * 100) / 100;
const fdP = v => v == null ? "—" : (v < -0.005 ? "−" : "") + "₱" + Math.abs(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdCsv = (name, rows) => {
  const q = v => { const t = v == null ? "" : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const blob = new Blob(["﻿" + rows.map(r => r.map(q).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  toast(`${rows.length - 1} line${rows.length === 2 ? "" : "s"} downloaded.`);
};
const FD_PRINT = `<style>@media print{.sidebar,.tabbar,header.top,.navscrim,.no-print,.bottom-act,.toast{display:none!important}.page{margin:0!important;padding:0!important}main.wrap{max-width:none!important;padding:0!important}
  body{background:#fff!important;color:#000!important}.card{box-shadow:none!important;border:1px solid #ccc!important;break-inside:avoid}.fd-print-head{display:block!important}.itwrap{overflow:visible!important}table{font-size:11px}}
  .fd-print-head{display:none}.fd-tbl{width:100%;border-collapse:collapse;font-size:13px}.fd-tbl th,.fd-tbl td{padding:6px 8px;border-bottom:1px solid var(--line,#e5e5e5);text-align:left;vertical-align:top}
  .fd-tbl th{font-weight:600;white-space:nowrap}.fd-tbl td.n,.fd-tbl th.n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.fd-tbl tr.tot td{font-weight:700;border-top:2px solid currentColor}
  .fd-scroll{overflow-x:auto}.fd-in{color:var(--ok,#0a7d3b)}.fd-out{color:var(--bad,#b42318)}.fd-big{font-size:28px;font-weight:700;font-variant-numeric:tabular-nums}.fd-pots{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
  .fd-pot{border:1px solid var(--line,#e5e5e5);border-radius:12px;padding:12px;cursor:pointer}.fd-pot.on{outline:2px solid var(--accent,#f60)}</style>`;

async function fdLoad(force) {
  if (FD.state === "loading" || (!force && FD.state === "ok" && Date.now() - FD.at < 60e3)) return;
  FD.state = "loading";
  try {
    if (fdDev()) { if (!FD.data) FD.data = await fetch("dev-fund.json").then(r => r.json()); }
    else { const r = await sb.rpc(spOff() ? "os_spend_entries" : "os_fund_ledger", { p_days: 400 }); if (r.error) throw r.error; FD.data = r.data; }   /* v0.65.0: the Admin officer gets the entries only */
    FD.state = "ok"; FD.err = ""; FD.at = Date.now();
  } catch (x) { FD.state = "fail"; FD.err = x.message || String(x); }
  if (/^#\/(fund|spend)/.test(location.hash)) render();
}
const fdPot = k => ((FD.data && FD.data.pots) || []).find(p => p.party === k) || { party: k };
const fdRows = k => ((FD.data && FD.data.rows) || []).filter(r => !k || r.party === k);
const fdTime = at => { if (!at) return ""; const d = new Date(at); return isNaN(d) ? "" : d.toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }); };
async function fdPhoto(path) {
  if (!path || fdDev()) return toast("No photo on the test page.");
  if (/^https?:/.test(path)) return window.open(path, "_blank");
  const r = await sb.storage.from("photos").createSignedUrl(path, 600);
  if (r.error || !r.data) return toast("Could not open the photo.");
  window.open(r.data.signedUrl, "_blank");
}

/* the photo goes to the bucket first; the record carries its path */
async function fdPhotoPath(id) {
  if (!id || fdDev() || typeof Sync === "undefined") return null;
  if (!Sync.photos[id]) await Sync.upload(id);
  return Sync.photos[id] || null;
}
async function fdSubmit(kind, store, rec) {
  if (fdDev()) return { ok: true };
  const r = await sb.rpc("os_submit", { p: { kind, store, rec } });
  if (r.error) return { error: r.error.message || String(r.error) };
  return { ok: true };
}

/* ============ Office cash ============ */
function fdRange(rows) {
  const t = today(), d = +t.slice(8, 10), m = t.slice(0, 7);
  const from = { today: t, week: addDays(t, -6), run: d <= 15 ? m + "-01" : m + "-16", d30: addDays(t, -29), all: "0000" }[FD.range] || "0000";
  return rows.filter(r => r.day >= from);
}
function viewFund() {
  if (!moneyOK()) return shell("Office cash", "", `<div class="alert info">For the office and the owners only.</div>`, { back: "#/today" });
  fdLoad(); exLoad();
  if (!FD.data) return shell("Office cash", "every pot, where the money came from", FD.state === "fail" ? `<div class="alert bad">Could not load: ${esc(FD.err)}</div><button class="btn" onclick="fdLoad(true)">Try again</button>` : `<div class="mut small">Loading…</div>`, { back: "#/today" });
  const m = role() === "master";
  /* v0.58.0 (Stefan, 16 Dec: the top of the pages takes too much room): the boxes are one slim row that swipes on a phone (name, balance, a dot when the last count differs);
     the start and the last count of the chosen box moved into its card below. Before: six tall cards and five big buttons, 883 px on a phone. */
  const tiles = FD_POTS.map(([k, l]) => { const p = fdPot(k), c = p.count; const started = p.as_of != null;
    const diff = c && c.expected != null ? fdR(+c.counted - +c.expected) : null;
    return `<button class="fd-pot2 ${FD.pot === k ? "on" : ""}" onclick="FD.pot='${k}';render()"><span class="l">${esc(l)}</span><span class="v ${started ? "" : "no"}">${started ? fdP(+p.balance) : "not started"}</span>${diff ? `<i class="${Math.abs(diff) < 50 ? "" : "bad"}" title="the last count differs"></i>` : ""}</button>`; }).join("");
  const p = fdPot(FD.pot), all = fdRows(FD.pot), rows = fdRange(all);
  const inn = rows.filter(r => +r.amount > 0), out = rows.filter(r => +r.amount < 0);
  const sumIn = fdR(inn.reduce((a, r) => a + +r.amount, 0)), sumOut = fdR(-out.reduce((a, r) => a + +r.amount, 0));
  const src = {}; inn.forEach(r => { const k = r.kind === "run" ? "Morning run · " + fdStoreName(r.store) : fdPotName(r.other || ""); src[k] = (src[k] || 0) + +r.amount; });
  const where = {}; out.forEach(r => { const k = r.kind === "out" ? "To " + fdPotName(r.other || "") : r.kind === "bill" ? "Supplier bills" : "Purchases · " + fdStoreName(r.store); where[k] = (where[k] || 0) - +r.amount; });
  const first = rows[rows.length - 1], startBal = p.as_of != null && first && first.bal != null ? fdR(+first.bal - +first.amount) : null;
  const kindL = { in: "In", out: "Out", spent: "Bought", bill: "Bill paid", run: "Morning run" };
  const counts = fdRange(((FD.data && FD.data.counts) || []).filter(c => c.party === FD.pot)).map(c => ({ ...c, kind: "count" }));
  const hist = rows.concat(counts).sort((a, b) => (b.day + (b.at || "")).localeCompare(a.day + (a.at || "")));
  const list = hist.slice(0, 500).map(r => r.kind === "count"
    ? `<tr style="background:var(--tint,#f3f6fa)"><td class="mut">${esc(dayName(r.day))}<div class="tiny">${fdTime(r.at)}</div></td><td>Counted ${fdP(+r.counted)}${r.expected != null ? (fdR(+r.counted - +r.expected) === 0 ? " " + chip("ok", "matches") : " " + chip("bad", (+r.counted > +r.expected ? "over " : "short ") + fdP(Math.abs(fdR(+r.counted - +r.expected))))) : ""}<div class="tiny mut">${esc(r.note || "")}${r.by ? (r.note ? " · " : "") + esc(r.by) : ""}</div></td><td></td><td></td><td></td><td class="n mut">${r.expected != null ? "app " + fdP(+r.expected) : ""}</td></tr>`
    : `<tr${r.kind === "spent" && r.ref ? ` class="extap" onclick="exOpen('${esc(r.ref)}')" title="Edit this expense"` : ""}><td class="mut">${esc(dayName(r.day))}<div class="tiny">${fdTime(r.at)}</div></td><td>${esc(kindL[r.kind] || r.kind)}${r.kind === "spent" && r.ref && exOpenFor(r.ref) ? " " + chip("warn", "waiting for Stefan") : ""}${r.kind === "in" ? " from " + esc(fdPotName(r.other)) : r.kind === "out" ? " to " + esc(fdPotName(r.other)) : ""}${r.method && r.kind !== "run" ? ` <span class="tiny mut">${esc(r.method)}</span>` : ""}<div class="tiny mut">${esc(r.what || "")}${r.by ? " · " + esc(r.by) : ""}${r.photo ? ` · <a href="#" onclick="fdPhoto('${esc(r.photo)}');return false">photo</a>` : ""}</div></td>
    <td class="mut">${esc(r.store || "")}</td><td class="n fd-in">${+r.amount > 0 ? fdP(+r.amount) : ""}</td><td class="n fd-out">${+r.amount < 0 ? fdP(-r.amount) : ""}</td><td class="n">${p.as_of != null && r.bal != null ? fdP(+r.bal) : ""}</td></tr>`).join("");
  const actL = { edit: "Changed", delete: "Deleted", start: "Start set" }, kndL = { receipt: "purchase or bill", money_move: "money move", opening: "start", count: "count" };
  const logs = fdRange(((FD.data && FD.data.log) || []).filter(l => (l.pots || []).includes(FD.pot)).map(l => ({ ...l, day: String(l.at).slice(0, 10) })));
  const logHtml = logs.map(l => `<tr><td class="mut">${esc(dayName(l.day))}<div class="tiny">${fdTime(l.at)}</div></td><td>${esc(actL[l.action] || l.action)} · ${esc(kndL[l.kind] || l.kind)}${l.store ? " · " + esc(fdStoreName(l.store)) : ""}<div class="tiny mut">${esc(l.what || "")}</div></td>
    <td class="n">${l.before != null ? fdP(+l.before) : "—"} → ${l.after != null ? fdP(+l.after) : l.action === "delete" ? "deleted" : "—"}</td><td>${esc(l.by || "")}</td></tr>`).join("");
  const rngs = [["today", "Today"], ["week", "7 days"], ["run", "This half-month"], ["d30", "30 days"], ["all", "Since start"]];
  const pc = p.count, pdiff = pc && pc.expected != null ? fdR(+pc.counted - +pc.expected) : null, potSub = (FD_POTS.find(x => x[0] === FD.pot) || [])[2];
  const potLine = `<div class="tiny mut" style="margin:0 0 8px">${potSub ? esc(potSub) + " · " : ""}${p.as_of != null ? `start ${fdP(+p.opening)} on ${esc(dayName(p.as_of))}` : "not started: count it, then an owner sets the start"}${pc ? ` · counted ${fdP(+pc.counted)} on ${esc(dayName(pc.day))}${pdiff == null ? "" : pdiff === 0 ? " " + chip("ok", "matches") : " " + chip(Math.abs(pdiff) < 50 ? "warn" : "bad", (pdiff > 0 ? "+" : "−") + fdP(Math.abs(pdiff)))}` : ""}</div>`;
  const f = FD.form;
  return shell("Office cash", "every pot, where the money came from", FD_PRINT + `
    <div class="fd-print-head"><h2>${esc(fdPotName(FD.pot))} · ${esc((rngs.find(x => x[0] === FD.range) || [])[1] || "")} · printed ${esc(dayName(today()))}</h2></div>
    <div class="fd-pots2 no-print">${tiles}</div>
    <div class="fbar swipe no-print"><button class="btn primary" onclick="fdStart('in')">+ Money in</button><button class="btn" onclick="fdStart('count')">Count</button><button class="btn" onclick="fdStart('out')">Move out</button>${m ? `<button class="btn" onclick="fdStart('start')">Set start</button>` : ""}<button class="btn" onclick="go('#/spend')">Expense</button></div>
    ${f ? fdFormHtml() : ""}${exCard()}${p.as_of != null && +p.balance < 0 ? fdShortHint(FD.pot, -p.balance, "", true) : ""}
    <section class="card"><h2>${esc(fdPotName(FD.pot))}</h2>${potLine}
      <div class="fbar no-print"><div class="ftabs">${rngs.map(([k, l]) => `<button class="${FD.range === k ? "on" : ""}" onclick="FD.range='${k}';render()">${l}</button>`).join("")}</div></div>
      <div class="fd-scroll"><table class="fd-tbl"><tbody>
        ${startBal != null ? `<tr><td>At the start</td><td class="n">${fdP(startBal)}</td></tr>` : ""}
        <tr><td>Money in</td><td class="n fd-in">${fdP(sumIn)}</td></tr>${Object.entries(src).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td class="tiny mut" style="padding-left:20px">from ${esc(k)}</td><td class="n tiny mut">${fdP(v)}</td></tr>`).join("")}
        <tr><td>Money out</td><td class="n fd-out">${fdP(sumOut)}</td></tr>${Object.entries(where).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td class="tiny mut" style="padding-left:20px">${esc(k)}</td><td class="n tiny mut">${fdP(v)}</td></tr>`).join("")}
        ${p.as_of != null ? `<tr class="tot"><td>Should be in it now</td><td class="n">${fdP(+p.balance)}</td></tr>` : `<tr><td colspan="2" class="tiny mut">No start yet, so no balance. Count the pot; Stefan sets the start from the count.</td></tr>`}
      </tbody></table></div></section>
    <section class="card"><h2>Every peso <span class="tiny mut">${rows.length}${counts.length ? " · " + counts.length + " count" + (counts.length === 1 ? "" : "s") : ""}</span></h2>
      ${hist.length ? `<div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>Day</th><th>What</th><th>Store</th><th class="n">In</th><th class="n">Out</th><th class="n">Balance</th></tr></thead><tbody>${list}</tbody></table></div>` : `<div class="mut small">Nothing in this period.</div>`}
      <div class="no-print" style="display:flex;gap:8px;margin-top:10px"><button class="btn" onclick="window.print()">Print</button><button class="btn" onclick="fdExport()">CSV</button><button class="btn ghost" onclick="fdLoad(true)">Refresh</button></div></section>
    <section class="card"><h2>Changes <span class="tiny mut">${logs.length}</span></h2>
      <div class="tiny mut" style="margin-bottom:8px">Tap an expense in the list above to correct it. Every edit or delete of a record in this pot, and every start set, with who and when. Nobody can change this list.</div>
      ${logs.length ? `<div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>When</th><th>What</th><th class="n">Amount</th><th>By</th></tr></thead><tbody>${logHtml}</tbody></table></div>` : `<div class="mut small">No changes in this period.</div>`}</section>${exHistory()}${exSheet()}`, { back: "#/today" });
}
function fdStart(kind) {
  const p = fdPot(FD.pot);
  FD.form = { kind, pot: FD.pot, from: kind === "in" ? "stefan" : FD.pot, to: kind === "out" ? "vault" : FD.pot, amount: "", method: "cash", day: today(), note: "",
    expected: p.as_of != null ? fdR(+p.balance) : null, photo: null, busy: false };
  if (kind === "out") FD.form.to = FD.pot === "vault" ? "office_fund" : "vault";
  render(); setTimeout(() => { const e = document.getElementById("fdform"); if (e) e.scrollIntoView({ behavior: "smooth" }); }, 50);
}
function fdFormHtml() {
  const f = FD.form, pick = (field, list, cur) => `<div class="chips">${list.map(([k, l]) => `<button class="chip ${cur === k ? "info" : ""}" onclick="FD.form.${field}='${k}';render()">${esc(l)}</button>`).join("")}</div>`;
  const amt = (label) => `<div class="field"><label>${label}</label><input class="in num" inputmode="decimal" placeholder="0.00" value="${f.amount === "" ? "" : esc(String(f.amount))}" onchange="FD.form.amount=this.value===''?'':parseFloat(this.value);render()"></div>`;
  const day = `<div class="field"><label>Day</label><input class="in" type="date" max="${today()}" value="${esc(f.day)}" onchange="FD.form.day=this.value"></div>`;
  const note = (ph) => `<div class="field"><label>Note</label><input class="in" placeholder="${ph}" value="${esc(f.note)}" oninput="FD.form.note=this.value"></div>`;
  const btns = (label) => `<div style="display:flex;gap:8px"><button class="btn primary" style="flex:1" ${f.busy ? "disabled" : ""} onclick="fdSave()">${f.busy ? "Saving…" : label}</button><button class="btn ghost" onclick="FD.form=null;render()">Cancel</button></div>`;
  if (f.kind === "count") {
    const diff = f.amount !== "" && f.expected != null ? fdR(+f.amount - f.expected) : null;
    return `<section class="card" id="fdform"><h2>Count ${esc(fdPotName(f.pot).toLowerCase())}</h2>
      <div class="tiny mut" style="margin-bottom:8px">Count every bill and coin in the box. Type what is really there.</div>
      ${amt("Counted ₱")}${f.expected != null ? `<div class="small">The app expects ${fdP(f.expected)}.${diff == null ? "" : diff === 0 ? " " + chip("ok", "matches") : ` ${chip("bad", (diff > 0 ? "over " : "short ") + fdP(Math.abs(diff)))}`}</div>` : `<div class="tiny mut">No start yet: this count is what Stefan sets as the start.</div>`}
      ${diff ? note("why it differs") : ""}${btns("Save count")}</section>`;
  }
  if (f.kind === "start") return `<section class="card" id="fdform"><h2>Start of ${esc(fdPotName(f.pot).toLowerCase())}</h2>
    <div class="tiny mut" style="margin-bottom:8px">What was counted in it on the day the app takes over. From that day every peso in and out is added.</div>${amt("Amount ₱")}${day}${btns("Save start")}</section>`;
  const isIn = f.kind === "in";
  return `<section class="card" id="fdform"><h2>${isIn ? "Money into " + esc(fdPotName(f.pot).toLowerCase()) : "Money out of " + esc(fdPotName(f.pot).toLowerCase())}</h2>
    <div class="field"><label>${isIn ? "From (who gave it)" : "To"}</label>${pick(isIn ? "from" : "to", FD_FROM.filter(x => x[0] !== f.pot), isIn ? f.from : f.to)}</div>
    ${amt("Amount ₱")}<div class="field"><label>How</label>${pick("method", MOVE_METHODS, f.method)}</div>${day}${note(isIn ? "e.g. top-up for the 15th payables" : "e.g. leftover endorsed to Sir Mike")}
    <div class="field">${photoBtn("Photo of the slip (optional)", "FD.form.photo=id;render()", f.photo)} ${thumb(f.photo)}</div>${btns(isIn ? "Save money in" : "Save money out")}</section>`;
}
async function fdSave() {
  const f = FD.form; if (!f || f.busy) return;
  const amount = f.amount === "" ? NaN : +f.amount;
  if (!(amount >= 0) || (f.kind !== "count" && f.kind !== "start" && !(amount > 0))) return toast("Type the amount.");
  if (!f.day || f.day > today()) return toast("Pick the day.");
  f.busy = true; render();
  let res;
  if (f.kind === "count") res = await fdSubmit("fund_count", "HO", { id: "fc-" + Date.now(), party: f.pot, day: today(), counted: amount, expected: f.expected, note: f.note.trim() || null });
  else if (f.kind === "start") res = await fdSubmit("opening", "HO", { party: f.pot, amount, as_of: f.day });
  else res = await fdSubmit("money_move", "HO", { id: "mm-" + Date.now(), day: f.day, from: f.kind === "in" ? f.from : f.pot, to: f.kind === "in" ? f.pot : f.to, amount, method: f.method, reason: f.note.trim() || null, receipts: [], photo_path: await fdPhotoPath(f.photo) });
  f.busy = false;
  if (res.error) { toast("Not saved: " + res.error); render(); return; }
  if (fdDev()) fdDevAdd(f, amount);
  FD.form = null; toast("Saved."); await fdLoad(true); render();
}
function fdDevAdd(f, amount) {   /* the dev page has no database: keep the record in the sample data */
  const d = FD.data, p = d.pots.find(x => x.party === f.pot);
  if (f.kind === "count") { p.count = { day: today(), counted: amount, expected: f.expected, note: f.note }; return; }
  if (f.kind === "start") { p.opening = amount; p.as_of = f.day; p.balance = amount; return; }
  const sign = f.kind === "in" ? 1 : -1; if (p.as_of != null) p.balance = fdR(+p.balance + sign * amount);
  d.rows.unshift({ party: f.pot, day: f.day, kind: f.kind, amount: sign * amount, other: f.kind === "in" ? f.from : f.to, store: "HO", what: f.note, by: "dev", bal: p.balance });
}
function fdExport() {
  const rows = [["Date", "Time", "Pot", "What", "From / to", "Store", "In", "Out", "Balance", "By"]];
  fdRange(fdRows(FD.pot)).slice().reverse().forEach(r => rows.push([r.day, fdTime(r.at), fdPotName(r.party), r.what || r.kind, r.other ? fdPotName(r.other) : "", r.store || "",
    +r.amount > 0 ? fdR(+r.amount) : "", +r.amount < 0 ? fdR(-r.amount) : "", r.bal == null ? "" : fdR(+r.bal), r.by || ""]));
  fdCsv(`office-cash-${FD.pot}-${today()}.csv`, rows);
}

/* ============ Expense: the office's own buying, one short form ============ */
const SP_QUICK = [["Transport", "transport"], ["Market", "vegetables"], ["Groceries", "dry-food"], ["Drinking water", "purified-water"], ["LPG", "gas"],
  ["Cleaning", "cleaning-supplies"], ["Electric bill", "electricity"], ["Water bill", "water"], ["Repair", "construction-improvements"], ["Office", "ofex"]];
const SP_KEY = "rocketos_spend";
function spStart() {
  let keep = {}; try { keep = JSON.parse(localStorage.getItem(SP_KEY) || "{}"); } catch (e) { }
  FD.sp = { amount: "", store: keep.store || "MCC", quick: "", what: "", shop: "", invoice: "", account: "", from: keep.from || "office_fund", day: today(), photo: null, busy: false };
}
/* v0.54.0: the end-of-day report follows the Finance officer's old sheet (Stefan, 15 Dec): one block per store in this order,
   then beginning cash, expenses per store, remaining cash. Printed only; the screen keeps the short list. */
const SP_ORDER = [["HO", "Head Office"], ["MCC", "My Crepes Cafe"], ["DC", "Dragon Crepe"], ["MCBC", "MyCrepes Beach Club"], ["P99", "Pizza 99"], ["BK", "Burger Kong"], ["STO", "D'Mall Storage"], ["DH", "Doner House"], ["OK", "O KOKO"], ["SP", "Steampunk"]];
const SP_SHEET_CSS = `<style>.sp-sheet{display:none}
  @media print{@page{size:A4;margin:12mm}.sp-sheet{display:block;color:#121318;font-size:11px;line-height:1.35}.sp-sheet *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .sp-sh-head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #121318;padding-bottom:6px;margin-bottom:12px;position:relative}
  .sp-sh-head:after{content:"";position:absolute;left:0;bottom:-2px;width:40mm;height:2px;background:#FF4A1C}.sp-sh-head img{width:52mm;display:block}
  .sp-sh-head div{text-align:right;font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:#5B5F69}.sp-sh-head b{display:block;font-size:13px;letter-spacing:0;text-transform:none;color:#121318}
  .sp-sh-store{break-inside:avoid}.sp-sheet tr.sp-sh-bar td{background:#121318;color:#fff;font-weight:700;border-bottom:none;padding:4px 8px}.sp-sheet tr.sp-sh-bar td:first-child{border-left:5px solid #FF4A1C}
  .sp-sheet table{width:100%;border-collapse:collapse;font-size:11px}.sp-sheet th{font-size:8.5px;letter-spacing:.12em;text-transform:uppercase;color:#5B5F69;text-align:left;padding:4px 8px;border-bottom:1px solid #121318}
  .sp-sheet thead{display:table-header-group}.sp-sheet td{padding:3px 8px;border-bottom:1px solid #D5D7DC;vertical-align:top}.sp-sheet .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .sp-sheet tr.t td{font-weight:700;border-bottom:none;border-top:1px solid #121318;background:#F4F3EF}.sp-sh-sum{break-inside:avoid;width:92mm;margin-top:10px}
  .sp-sh-sum h3{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:#5B5F69;margin:0 0 4px}.sp-sh-sum td.i{padding-left:20px}.sp-sh-sum tr.rem td{font-weight:700;font-size:13px;border-top:2px solid #121318;border-bottom:none}
  .sp-sh-note{font-size:9px;color:#5B5F69;margin-top:4px}.sp-sh-sign{display:flex;gap:16mm;margin-top:18mm;break-inside:avoid}.sp-sh-sign div{flex:1;border-top:1px solid #121318;padding-top:4px;font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#5B5F69}
  .sp-sh-sign b{display:block;font-size:11px;letter-spacing:0;text-transform:none;color:#121318}}</style>`;
function spSheet(day, mine) {
  const num = v => v == null ? "—" : fdR(+v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const part = r => { if (r.item != null || r.supplier != null) return [r.supplier || "", r.item || ""]; const w = r.what || "", i = w.indexOf(": "); return i > 0 ? [w.slice(0, i), w.slice(i + 2)] : ["", w]; };
  const known = SP_ORDER.map(x => x[0]), order = SP_ORDER.concat([...new Set(mine.map(r => r.store))].filter(k => !known.includes(k)).map(k => [k, fdStoreName(k)]));
  const of = k => mine.filter(r => r.store === k).sort((a, b) => String(a.at || "").localeCompare(String(b.at || ""))), sum = rs => fdR(-rs.reduce((a, r) => a + +r.amount, 0)) + 0;   /* + 0: never "-0.00" */
  /* one table: the column heads once (repeated on a new page), each store a dark row with its total on the right (Stefan, 15 Dec: save lines, the date is in the head) */
  const blocks = order.filter(([k]) => of(k).length).map(([k, l]) => `<tbody class="sp-sh-store"><tr class="sp-sh-bar"><td colspan="4">${esc(l)}</td><td class="n">₱${num(sum(of(k)))}</td></tr>
    ${of(k).map(r => { const [su, it] = part(r); return `<tr><td style="white-space:nowrap">${esc(fdTime(r.at))}</td><td>${esc(r.invoice ? String(r.invoice).replace(/^0+(?=\d)/, "") : "")}</td><td>${esc(su)}</td><td>${esc(it)}${r.party !== "office_fund" ? ` <i>(from ${esc(fdPotName(r.party))})</i>` : ""}</td><td class="n">₱${num(-r.amount)}</td></tr>`; }).join("")}</tbody>`).join("");
  const box = fdPot("office_fund"), rs = fdRows("office_fund").filter(r => r.day === day), has = box.as_of != null && rs.length && rs[0].bal != null;
  const inn = fdR(rs.filter(r => +r.amount > 0).reduce((a, r) => a + +r.amount, 0)), outOther = fdR(-rs.filter(r => +r.amount < 0 && r.kind !== "spent").reduce((a, r) => a + +r.amount, 0));
  const fromBox = sum(mine.filter(r => r.party === "office_fund")), other = fdR(sum(mine) - fromBox), end = has ? fdR(+rs[0].bal) : null, start = has ? fdR(end - inn + fromBox + outOther) : null;
  const cnt = ((FD.data && FD.data.counts) || []).find(c => c.party === "office_fund" && c.day === day), diff = cnt && end != null ? fdR(+cnt.counted - end) : null;
  const line = (l, v, cls) => `<tr${cls ? ` class="${cls}"` : ""}><td${cls === "i" ? ' class="i"' : ""}>${l}</td><td class="n">${v}</td></tr>`;
  return `<div class="sp-sheet"><div class="sp-sh-head"><img src="brand/rb-lockup-line-light.svg" alt="Rocket Boracay"><div>Daily expense report<b>${esc(new Date(day + "T00:00:00").toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</b></div></div>
    ${blocks ? `<table><thead><tr><th style="width:19mm">Time</th><th style="width:20mm">SI #</th><th style="width:44mm">Supplier</th><th>Item</th><th class="n" style="width:26mm">Amount</th></tr></thead>${blocks}</table>` : `<div>No expenses recorded for this day.</div>`}
    <div class="sp-sh-sum"><h3>Expense box</h3><table><tbody>
      ${line("Beginning cash", num(start))}${fdSources(rs).map(([k, v]) => line("Money in · from " + esc(k), num(v))).join("")}
      <tr><td colspan="2" style="border-bottom:none;padding-top:8px"><b>Expenses</b></td></tr>
      ${SP_ORDER.map(([k, l]) => line(esc(l), num(sum(of(k))), "i")).join("")}${order.slice(SP_ORDER.length).map(([k, l]) => line(esc(l), num(sum(of(k))), "i")).join("")}
      ${line("<b>Total expenses</b>", `<b>${num(sum(mine))}</b>`)}${FD_POTS.filter(([k]) => k !== "office_fund" && mine.some(r => r.party === k)).map(([k, l]) => line("Paid from " + esc(l) + ", not from the Expense box", "− " + num(sum(mine.filter(r => r.party === k))))).join("")}${outOther ? line("Other money out of the box", num(outOther)) : ""}
      ${line("Remaining cash", num(end), "rem")}${cnt ? line("Counted", num(+cnt.counted)) + line("Difference", diff == null ? "—" : diff === 0 ? "0.00" : (diff > 0 ? "+ " : "− ") + num(Math.abs(diff))) : ""}</tbody></table>
      ${has ? "" : `<div class="sp-sh-note">No start is set for the Expense box yet, so beginning and remaining cash are empty.</div>`}${cnt ? "" : `<div class="sp-sh-note">No count saved for this day.</div>`}</div>
    <div class="sp-sh-sign"><div><b>${esc(((typeof Store !== "undefined" && Store.person("cherry")) || {}).name || "Cherry")}</b>Prepared by · Finance Officer</div><div><b>&nbsp;</b>Received by</div></div></div>`;
}
/* v0.65.0 (migration 093; Stefan, 17 Dec: "Hannah needs right now access and the rights to be able to encode expense entries"): the Admin officer
   enters and corrects expenses and bills like Finance. She sees the form and the entries; what a box holds, the counts and Office cash stay with the office. */
const spOff = () => typeof officerLogin === "function" && officerLogin() && !moneyOK();
const spOK = () => moneyOK() || spOff();
/* entered without the paper during the catch-up (receipt_nopaper): the office and the officer see what still needs its receipt */
const NR = { list: null, at: 0, loading: false };
async function nrLoad(force) {
  if (!spOK() || NR.loading || (!force && NR.list && Date.now() - NR.at < 60e3)) return;
  if (fdDev()) { NR.list = NR.list || []; NR.at = Date.now(); return; }
  NR.loading = true; const r = await sb.rpc("os_no_receipt_list"); NR.loading = false; NR.at = Date.now();
  const had = JSON.stringify(NR.list); NR.list = r.error ? (NR.list || []) : (r.data || []);
  if (JSON.stringify(NR.list) !== had && /^#\/spend/.test(location.hash || "") && !FD.one && !EX.form) render();
}
function nrCard() {
  const L = NR.list || []; if (!L.length) return "";
  const tot = fdR(L.reduce((a, r) => a + (+r.total || 0), 0));
  return `<section class="card no-print"><h2>No receipt yet <span class="tiny mut">${L.length} · ${fdP(tot)}</span></h2>
    <div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>Store</th><th>What</th><th>Day</th><th class="n">Amount</th></tr></thead><tbody>${L.map(r => `<tr><td>${esc(r.store)}</td><td>${esc(r.supplier || "")}${r.invoice ? ` <span class="mut">no. ${esc(r.invoice)}</span>` : ""}<div class="tiny mut">${r.mode === "bill" ? "bill" : "paid"}${r.what ? " · " + esc(r.what) : ""}${r.by ? " · " + esc(r.by) : ""}</div></td><td class="mut" style="white-space:nowrap">${esc(dayName(String(r.day).slice(0, 10)))}</td><td class="n">${fdP(+r.total)}</td></tr>`).join("")}</tbody></table></div>
    <div class="tiny mut" style="margin-top:6px">Entered without the paper during the catch-up. Keep the receipt when it turns up.</div></section>`;
}
function viewSpend() {
  if (!spOK()) return shell("Expense", "", `<div class="alert info">For the office and the owners only.</div>`, { back: "#/today" });
  const off = spOff();
  if (!FD.sp) spStart(); fdLoad(); exLoad(); nrLoad();
  if (FD.one && FD.data) return viewOneForm();   /* v0.55.0: the one form for an expense or a bill (oneform-v2.js) */
  const s = FD.sp;
  const day = s.day, mine = fdRows(null).filter(r => r.kind === "spent" && r.day === day);
  const tot = fdR(-mine.reduce((a, r) => a + +r.amount, 0));
  /* v0.53.0: the day sheet for the owner. Per store, then each office box on that day: start, in, out, end, count. */
  const byStore = FD_STORES.map(([k, l]) => [l, fdR(-mine.filter(r => r.store === k).reduce((a, r) => a + +r.amount, 0)), mine.filter(r => r.store === k).length]).filter(x => x[2]);
  const boxes = ["office_fund", "reserve", "supplier_fund"].map(k => { const p = fdPot(k), rs = fdRows(k).filter(r => r.day === day);
    const cnt = ((FD.data && FD.data.counts) || []).find(c => c.party === k && c.day === day);
    if (!rs.length && !cnt) return null;
    const inn = fdR(rs.filter(r => +r.amount > 0).reduce((a, r) => a + +r.amount, 0)), out = fdR(-rs.filter(r => +r.amount < 0).reduce((a, r) => a + +r.amount, 0));
    const end = p.as_of != null && rs.length && rs[0].bal != null ? fdR(+rs[0].bal) : null, start = end == null ? null : fdR(end - inn + out);
    return { k, src: fdSources(rs), to: rs.filter(r => r.kind === "out").map(r => fdPotName(r.other || "")), started: p.as_of != null, name: fdPotName(k), start, inn, out, end, counted: cnt ? +cnt.counted : null, diff: cnt && end != null ? fdR(+cnt.counted - end) : null }; }).filter(Boolean);
  const sp = (FD.data && FD.data.store_paid) || [], c = FD.claim;
  const spList = sp.map(r => `<div class="sp-row"><div class="sp-main"><div class="tiny mut">${esc(fdStoreName(r.store))} · delivered ${esc(dayName(r.day))}</div>${esc(r.supplier || "")}${r.invoice ? ` <span class="mut">no. ${esc(String(r.invoice).replace(/^0+(?=\d)/, ""))}</span>` : ""}<div class="tiny mut">${esc(r.what || "")}${r.by ? " · " + esc(r.by) : ""}${r.photo ? ` · <a href="#" onclick="fdPhoto('${esc(r.photo)}');return false">photo</a>` : ""}</div>
      ${c && c.id === r.id ? `<div class="sp-claim"><div class="tiny mut">Paid from</div><div class="chips">${FD_POTS.map(([k, l]) => `<button class="chip ${c.pot === k ? "info" : ""}" onclick="FD.claim.pot='${k}';render()">${esc(l)}</button>`).join("")}</div>
        <div class="tiny mut" style="margin-top:6px">Day you paid</div><input class="in" type="date" max="${today()}" value="${esc(c.day)}" onchange="FD.claim.day=this.value">
        <div style="display:flex;gap:8px;margin-top:8px"><button class="btn primary sm" ${c.busy ? "disabled" : ""} onclick="spClaimSave()">${c.busy ? "Saving…" : "Save · " + fdP(+r.total)}</button><button class="btn ghost sm" onclick="FD.claim=null;render()">Cancel</button></div></div>` : `<button class="btn sm sp-mine" onclick="spClaim('${esc(r.id)}')">I paid this</button>`}</div>
      <div class="sp-amt">${fdP(+r.total)}</div></div>`).join("");
  return shell("Expense", off ? "expenses and bills for every store" : "what the office pays in cash", FD_PRINT + `<style>.sp-row{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line,#e5e5e5)}.sp-main{flex:1;min-width:0}.sp-amt{flex:none;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
      .sp-claim{margin-top:8px;padding:10px;border:1px solid var(--line,#e5e5e5);border-radius:10px;max-width:420px;box-sizing:border-box}.sp-claim .in{width:100%;box-sizing:border-box}.sp-mine{margin-top:6px;white-space:nowrap}</style>
    ${off ? "" : SP_SHEET_CSS + spSheet(day, mine)}${exCard()}${off ? "" : (() => { const b = boxes.find(x => x.k === "office_fund"); return b ? fdShortHint("office_fund", b.started ? (b.end != null && b.end < 0 ? -b.end : 0) : b.out - b.inn, day, b.started) : ""; })()}
    <section class="card no-print"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn primary" onclick="ofStart('paid_now')">+ Expense</button><button class="btn" onclick="ofStart('bill')">+ Bill</button>
        <label class="tiny mut" style="margin-left:auto">Day <input class="in" type="date" style="width:auto;display:inline-block" max="${today()}" value="${esc(s.day)}" onchange="FD.sp.day=this.value||today();render()"></label></div>
      <div class="tiny mut" style="margin-top:6px">One form for both: store, lines with quantity, payment, photo.</div></section>
    <section class="card no-print"><h2>${esc(dayName(day))} <span class="tiny mut">${mine.length} · ${fdP(tot)}</span></h2>
      ${mine.length ? `<div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>Store</th><th>What</th><th>From</th><th class="n">Amount</th></tr></thead><tbody>${mine.map(r => `<tr${r.ref ? ` class="extap" onclick="exOpen('${esc(r.ref)}')" title="Edit this expense"` : ""}><td>${esc(r.store)}</td><td>${esc(r.what || "")}${r.ref && exOpenFor(r.ref) ? " " + chip("warn", "waiting for Stefan") : ""}<div class="tiny mut">${esc(r.by || "")}</div></td><td class="mut">${esc(fdPotName(r.party))}</td><td class="n">${fdP(-r.amount)}</td></tr>`).join("")}
        <tr class="tot"><td colspan="3">Total</td><td class="n">${fdP(tot)}</td></tr></tbody></table></div>` : `<div class="mut small">Nothing recorded for this day yet.</div>`}
      <div class="tiny mut no-print" style="margin-top:6px">Every store's purchases paid from the office pots on this day, including those the stores enter. Tap a line to correct it.</div>
      ${mine.length ? `<div class="no-print" style="display:flex;gap:8px;margin-top:10px">${off ? "" : `<button class="btn primary" onclick="window.print()">Print the report</button>`}<button class="btn ghost" onclick="fdLoad(true)">Refresh</button></div>` : ""}</section>
    ${byStore.length ? `<section class="card no-print"><h2>By store</h2><div class="fd-scroll"><table class="fd-tbl"><tbody>${byStore.map(([l, v, n]) => `<tr><td>${esc(l)} <span class="tiny mut">${n}</span></td><td class="n">${fdP(v)}</td></tr>`).join("")}
        <tr class="tot"><td>Total</td><td class="n">${fdP(tot)}</td></tr></tbody></table></div></section>` : ""}
    ${nrCard()}${boxes.length && !off ? `<section class="card no-print"><h2>The boxes on this day</h2><div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>Box</th><th class="n">Start of day</th><th class="n">In</th><th class="n">Out</th><th class="n">Should hold</th><th class="n">Counted</th><th class="n">Difference</th></tr></thead><tbody>
        ${boxes.map(b => `<tr><td>${esc(b.name)}</td><td class="n">${fdP(b.start)}</td><td class="n">${b.inn ? fdP(b.inn) + `<div class="tiny mut">from ${esc(b.src.map(x => x[0]).join(", "))}</div>` : ""}</td><td class="n">${b.out ? fdP(b.out) + (b.to.length ? `<div class="tiny mut">to ${esc([...new Set(b.to)].join(", "))}</div>` : "") : ""}</td><td class="n">${fdP(b.end)}</td><td class="n">${fdP(b.counted)}</td><td class="n">${b.diff == null ? "—" : b.diff === 0 ? "0.00" : (b.diff > 0 ? "+" : "−") + fdP(Math.abs(b.diff))}</td></tr>`).join("")}</tbody></table></div>
        ${boxes.some(b => b.end == null) ? `<div class="tiny mut" style="margin-top:6px">A box with no start shows no balance yet.</div>` : ""}</section>` : ""}
    ${off ? "" : `<section class="card no-print"><h2>Entered by the stores <span class="tiny mut">${sp.length} · paid from store cash · last 3 weeks</span></h2>
      <div class="tiny mut" style="margin-bottom:8px">Did you pay one of these from your box? Tap <b>I paid this</b>. Do not enter it again.</div>
      ${FD.undo ? `<div class="alert info" style="margin-bottom:8px">Moved to ${esc(fdPotName(FD.undo.pot))}: ${esc(FD.undo.label)}. <a href="#" onclick="spClaimUndo();return false">Undo</a></div>` : ""}
      ${sp.length ? `<div>${spList}</div>` : `<div class="mut small">Nothing: no store entry is marked as paid from store cash.</div>`}</section>`}${exSheet()}`, { back: off ? "#/today" : "#/fund" });
}
/* v0.53.0 (migration 080): the office takes over a store's paid-now entry: which box paid, and on which day. The delivery day stays. */
function spClaim(id) { FD.claim = { id, pot: (FD.sp && FD.sp.from !== "store_fund" && FD_POTS.some(p => p[0] === FD.sp.from) ? FD.sp.from : "office_fund"), day: today(), busy: false }; FD.undo = null; render(); }
async function spClaimCall(id, pot, day) {
  if (fdDev()) { const d = FD.data, i = (d.store_paid || []).findIndex(r => r.id === id);
    if (pot === "store_fund") { const j = d.rows.findIndex(r => r.ref === id); if (j >= 0) { const r = d.rows.splice(j, 1)[0]; d.store_paid.unshift(r._was); } }
    else if (i >= 0) { const r = d.store_paid.splice(i, 1)[0]; d.rows.unshift({ party: pot, day, kind: "spent", amount: -r.total, store: r.store, what: `${r.supplier}${day !== r.day ? " (delivered " + dayName(r.day) + ")" : ""}: ${r.what || ""}`, by: r.by, bal: null, ref: id, at: new Date().toISOString(), _was: r }); }
    return { ok: true }; }
  const r = await sb.rpc("os_receipt_claim", { p_receipt: id, p_pot: pot, p_day: day }); return r.error ? { error: r.error.message || String(r.error) } : { ok: true };
}
async function spClaimSave() {
  const c = FD.claim; if (!c || c.busy) return; if (!c.day || c.day > today()) return toast("Pick the day you paid.");
  const row = ((FD.data && FD.data.store_paid) || []).find(r => r.id === c.id); if (!row) return;
  c.busy = true; render();
  const res = await spClaimCall(c.id, c.pot, c.day);
  if (res.error) { c.busy = false; toast("Not saved: " + res.error); render(); return; }
  FD.undo = { id: c.id, pot: c.pot, label: `${row.supplier || ""} ${fdP(+row.total)}` }; FD.claim = null; if (FD.sp) FD.sp.day = c.day;
  toast(`Moved to ${fdPotName(c.pot)}.`); await fdLoad(true); render();
}
async function spClaimUndo() {
  const u = FD.undo; if (!u) return; FD.undo = null;
  const res = await spClaimCall(u.id, "store_fund", null);
  toast(res.error ? "Not undone: " + res.error : "Back to store cash."); await fdLoad(true); render();
}
/* ============ Payables run report ============ */
const PY = { month: null, part: "1-15", store: "all", busy: false };
function pyRunOf(b) { const d = +String(b.day).slice(8, 10); return String(b.day).slice(0, 7) + (d <= 15 ? " 1-15" : " 16-end"); }
function pyMonths() { const out = []; const d = new Date(today() + "T00:00:00"); d.setDate(1); for (let i = 0; i < 4; i++) { out.push(ymd(d).slice(0, 7)); d.setMonth(d.getMonth() - 1); } return out; }
const pyMonthName = m => new Date(m + "-01T00:00:00").toLocaleDateString("en-PH", { month: "long", year: "numeric" });
function pyStatus(b) { return b.paid_on ? "paid" : b.released_on ? "to pay" : b.checked_on ? "to release" : "to check"; }
function viewPayables() {
  if (!moneyOK()) return shell("Payables", "", `<div class="alert info">For the office and the owners only.</div>`, { back: "#/today" });
  if (typeof bpLoad === "function") bpLoad();
  if (bpLive() && !BP.all) return shell("Payables", "1–15, 16–end, whole month", BP.err ? `<div class="alert bad">Could not load the bills: ${esc(BP.err)}</div><button class="btn" onclick="bpLoad(true)">Try again</button>` : `<div class="mut small">Loading every store's bills…</div>`, { back: "#/bills" });   /* v0.46.1: never one store's figures as the total */
  if (!PY.month) { const d = +today().slice(8, 10); PY.month = today().slice(0, 7); PY.part = d <= 15 ? "1-15" : "16-end"; }
  const runs = PY.part === "month" ? [PY.month + " 1-15", PY.month + " 16-end"] : [PY.month + " " + PY.part];
  const allRun = bpRows().filter(b => runs.includes(pyRunOf(b)));
  const stores = [...new Set(allRun.map(b => b.store))].sort();
  const L = allRun.filter(b => PY.store === "all" || b.store === PY.store);
  const cols = PY.store === "all" ? stores : [PY.store];
  const sups = {}; L.forEach(b => { const s = sups[b.supplier] = sups[b.supplier] || { name: b.supplier, by: {}, total: 0, paid: 0, open: 0, days: new Set(), n: 0 };
    s.by[b.store] = (s.by[b.store] || 0) + b.total; s.total += b.total; s.n++; if (b.paid_on) { s.paid += b.total; s.days.add(b.paid_on); } else s.open += b.total; });
  const list = Object.values(sups).sort((a, b) => a.name.localeCompare(b.name));
  const tot = { total: 0, paid: 0, open: 0, by: {} }; list.forEach(s => { tot.total += s.total; tot.paid += s.paid; tot.open += s.open; cols.forEach(c => tot.by[c] = (tot.by[c] || 0) + (s.by[c] || 0)); });
  const st = k => L.filter(b => pyStatus(b) === k), stSum = k => fdR(st(k).reduce((a, b) => a + b.total, 0));
  const due = PY.part === "1-15" ? PY.month + "-15" : PY.part === "16-end" ? ymd(new Date(+PY.month.slice(0, 4), +PY.month.slice(5, 7), 0)) : null;
  const partL = { "1-15": "1–15", "16-end": "16–end", month: "Whole month" }[PY.part];
  const title = `Payables ${partL === "Whole month" ? "" : partL + " "}${pyMonthName(PY.month)}${PY.store === "all" ? "" : " · " + (BP_STORE[PY.store] || PY.store)}`;
  const table = list.length ? `<div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>Supplier</th>${cols.map(c => `<th class="n">${esc(c)}</th>`).join("")}<th class="n">Total</th><th class="n">Paid</th><th class="n">Open</th><th>Paid on</th></tr></thead><tbody>
    ${list.map(s => `<tr><td>${esc(s.name)}<div class="tiny mut">${s.n} invoice${s.n === 1 ? "" : "s"}</div></td>${cols.map(c => `<td class="n">${s.by[c] ? fdP(s.by[c]) : ""}</td>`).join("")}<td class="n"><b>${fdP(s.total)}</b></td><td class="n fd-in">${s.paid ? fdP(s.paid) : ""}</td><td class="n fd-out">${s.open ? fdP(s.open) : ""}</td><td class="tiny">${[...s.days].sort().map(d => esc(dayName(d))).join(", ")}</td></tr>`).join("")}
    <tr class="tot"><td>Total</td>${cols.map(c => `<td class="n">${fdP(tot.by[c] || 0)}</td>`).join("")}<td class="n">${fdP(tot.total)}</td><td class="n">${fdP(tot.paid)}</td><td class="n">${fdP(tot.open)}</td><td></td></tr></tbody></table></div>` : `<div class="mut small">No bills in this run${BP.all || !bpLive() ? "" : " (loading…)"}.</div>`;
  const openL = L.filter(b => !b.paid_on).sort((a, b) => a.supplier.localeCompare(b.supplier) || (a.day < b.day ? -1 : 1));
  const paidL = L.filter(b => b.paid_on).sort((a, b) => a.paid_on < b.paid_on ? -1 : a.paid_on > b.paid_on ? 1 : a.supplier.localeCompare(b.supplier));
  const detail = (arr, paid) => `<div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>Supplier</th><th>Store</th><th>Invoice</th><th>Delivered</th><th>${paid ? "Paid on" : "Status"}</th><th class="n">Amount</th></tr></thead><tbody>
    ${arr.map(b => `<tr><td>${esc(b.supplier)}</td><td>${esc(b.store)}</td><td>${esc(b.invoice || "—")}</td><td class="mut">${esc(dayName(b.day))}</td><td>${paid ? esc(dayName(b.paid_on)) + (b.paid_from ? ` <span class="tiny mut">${esc(fdPotName(b.paid_from))}</span>` : "") : chip(pyStatus(b) === "to pay" ? "ok" : "warn", pyStatus(b))}</td><td class="n">${fdP(b.total)}</td></tr>`).join("")}
    <tr class="tot"><td colspan="5">Total</td><td class="n">${fdP(arr.reduce((a, b) => a + b.total, 0))}</td></tr></tbody></table></div>`;
  return shell("Payables", "1–15, 16–end, whole month", FD_PRINT + `
    <div class="fd-print-head"><h2>${esc(title)}</h2><div>Printed ${esc(dayName(today()))}${due ? " · due " + esc(dayName(due)) : ""}</div></div>
    <div class="fbar no-print"><select class="in" aria-label="Month" onchange="PY.month=this.value;render()">${pyMonths().map(m => `<option value="${m}" ${PY.month === m ? "selected" : ""}>${esc(pyMonthName(m))}</option>`).join("")}</select>
      <select class="in" aria-label="Store" onchange="PY.store=this.value;render()"><option value="all">All stores</option>${stores.map(st => `<option value="${st}" ${PY.store === st ? "selected" : ""}>${esc(BP_STORE[st] || st)}</option>`).join("")}</select>
      <div class="ftabs">${[["1-15", "1–15"], ["16-end", "16–end"], ["month", "Whole month"]].map(([k, l]) => `<button class="${PY.part === k ? "on" : ""}" onclick="PY.part='${k}';render()">${l}</button>`).join("")}</div></div>
    <section class="card"><h2>${esc(title)}</h2>${due ? `<div class="tiny mut" style="margin-bottom:8px">Due ${esc(dayName(due))}</div>` : ""}
      <div class="fd-scroll"><table class="fd-tbl" style="max-width:520px"><tbody>
        <tr><td>Billed</td><td class="n">${L.length} bills</td><td class="n"><b>${fdP(tot.total)}</b></td></tr>
        <tr><td>Paid</td><td class="n">${st("paid").length}</td><td class="n fd-in">${fdP(stSum("paid"))}</td></tr>
        <tr><td>Released, to pay</td><td class="n">${st("to pay").length}</td><td class="n">${fdP(stSum("to pay"))}</td></tr>
        <tr><td>Checked, waiting for Stefan</td><td class="n">${st("to release").length}</td><td class="n">${fdP(stSum("to release"))}</td></tr>
        <tr><td>Not checked yet</td><td class="n">${st("to check").length}</td><td class="n">${fdP(stSum("to check"))}</td></tr>
        <tr class="tot"><td>Still open</td><td class="n">${openL.length}</td><td class="n fd-out">${fdP(tot.open)}</td></tr></tbody></table></div></section>
    <section class="card"><h2>By supplier</h2>${table}</section>
    ${openL.length ? `<section class="card"><h2>Open bills <span class="tiny mut">${openL.length}</span></h2>${detail(openL, false)}</section>` : ""}
    ${paidL.length ? `<section class="card"><h2>Paid <span class="tiny mut">${paidL.length}</span></h2>${detail(paidL, true)}</section>` : ""}
    <section class="card no-print"><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" onclick="window.print()">Print</button><button class="btn" onclick="pyExport()">CSV</button><button class="btn" onclick="go('#/bills')">Bills</button><button class="btn ghost" onclick="bpLoad(true)">Refresh</button></div>
      <div class="tiny mut" style="margin-top:6px">A bill belongs to the run of its delivery day: 1–15 is paid by the 15th, 16–end by the last day of the month. Whole month = the month-end report.</div></section>`, { back: "#/bills" });
}
function pyExport() {
  const runs = PY.part === "month" ? [PY.month + " 1-15", PY.month + " 16-end"] : [PY.month + " " + PY.part];
  const rows = [["Run", "Store", "Supplier", "Invoice", "Delivered", "Amount", "Status", "Paid on", "Paid from", "Checked by", "Released by"]];
  bpRows().filter(b => runs.includes(pyRunOf(b)) && (PY.store === "all" || b.store === PY.store)).sort((a, b) => a.supplier.localeCompare(b.supplier) || a.store.localeCompare(b.store) || (a.day < b.day ? -1 : 1))
    .forEach(b => rows.push([pyRunOf(b), b.store, b.supplier, b.invoice || "", b.day, fdR(b.total), pyStatus(b), b.paid_on || "", b.paid_from ? fdPotName(b.paid_from) : "", b.checked_by || "", b.released_by || ""]));
  fdCsv(`payables-${PY.month}-${PY.part}${PY.store === "all" ? "" : "-" + PY.store}.csv`, rows);
}

/* ============ Mark paid: which pot paid, which day ============ */
function bpPaySheet(ids) {
  const L = ids.map(k => bpRows().find(b => b.id === k)).filter(Boolean), sum = fdR(L.reduce((a, b) => a + (+b.total || 0), 0));
  const d = document.createElement("div"); d.className = "sheet-bg"; d.id = "bp-pay";
  d.innerHTML = `<div class="card" style="max-width:440px;margin:auto;margin-top:12vh" onclick="event.stopPropagation()"><h2>Mark ${L.length} paid · ${fdP(sum)}</h2>
    <div class="field"><label>Paid from</label><div class="chips" id="bp-pay-from">${[["supplier_fund", "Supplier fund"], ["bank", "Bank"], ["office_fund", "Expense box"], ["reserve", "Reserve"], ["vault", "Main vault"], ["gcash", "GCash"], ["stefan", "Stefan"], ["mike", "Mike"]].map(([k, l], i) => `<button class="chip ${i === 0 ? "info" : ""}" data-k="${k}" onclick="document.querySelectorAll('#bp-pay-from .chip').forEach(c=>c.classList.remove('info'));this.classList.add('info')">${l}</button>`).join("")}</div></div>
    <div class="field"><label>Paid on</label><input class="in" type="date" id="bp-pay-day" max="${today()}" value="${today()}"></div>
    <div class="field"><label>Note</label><input class="in" id="bp-pay-note" placeholder="e.g. BDO transfer ref, check no."></div>
    <div style="display:flex;gap:8px"><button class="btn primary" style="flex:1" onclick="bpPayDo()">Mark paid</button><button class="btn ghost" onclick="document.getElementById('bp-pay').remove()">Cancel</button></div></div>`;
  d.onclick = () => d.remove(); d.dataset.ids = JSON.stringify(ids); document.body.appendChild(d);
}
function bpPayDo() {
  const d = document.getElementById("bp-pay"); if (!d) return; const ids = JSON.parse(d.dataset.ids || "[]");
  const from = (document.querySelector("#bp-pay-from .chip.info") || {}).dataset ? document.querySelector("#bp-pay-from .chip.info").dataset.k : "supplier_fund";
  const on = document.getElementById("bp-pay-day").value || today(), note = document.getElementById("bp-pay-note").value.trim();
  if (on > today()) return toast("Pick a day up to today.");
  S.billPaid = S.billPaid || []; S.billPaid.push({ id: "pay-" + Date.now(), receipts: ids, paid_on: on, note: note || null, from, synced: false });
  bpRows().concat(MONEY).forEach(m => { if (ids.includes(m.id)) { m.paid_on = on; m.paid_from = from; } }); bpSel = {};
  d.remove(); save(); toast(`${ids.length} marked paid from ${fdPotName(from)}.`); render();
}

/* ============ One invoice once (Receive). The database refuses it too (os_submit, migration 072) ============ */
const rcInvKey = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^0+/, "");
function rcDupOf(supplier, invoice, id) {
  const k = rcInvKey(invoice); if (k.length < 2 || !supplier) return null; const s = String(supplier).toLowerCase();
  const hit = (S.receipts || []).find(r => r.id !== id && r.supplier && r.supplier.toLowerCase() === s && rcInvKey(r.invoice) === k)
    || ((typeof BP !== "undefined" && BP.all) || []).find(b => b.id !== id && b.supplier && b.supplier.toLowerCase() === s && rcInvKey(b.invoice) === k);
  return hit ? `${hit.store || curStore()}, ${dayName(hit.day)}` : null;
}

/* ============ v0.60.0 (2026-12-16, migration 085; Stefan: "we should be able to edit expenses, probably with an approval process" → "Yes, build it") ============
   The office (owners, Chris, Cherry) opens an expense from Office cash or from the Expense day list.
   Supplier, store, category, invoice no. and note are saved at once. Amount, day, box and delete move cash: for the office they become a request
   an owner approves or refuses; an owner's own change is applied at once. Every change is a row in expense_change; money_log keeps logging the receipt.
   Bills are not edited here (check, release, pay). A closed month stays closed. An expense with item lines keeps its amount (the lines are corrected under Records). */
const EX = { list: null, at: 0, loading: false, form: null, dev: [], seq: 0 };
const EX_KEYS = { supplier: "Supplier", store: "Store", account: "Category", invoice: "Invoice no.", note: "What", total: "Amount", day: "Day", pot: "Paid from", mode: "Payment" };   /* mode: a bill turned into a paid expense, or back (v0.62.0, migration 088) */
const exOpenList = () => (EX.list || []).filter(c => c.status === "open");
const exOpenFor = ref => exOpenList().find(c => c.ref === ref);
const exWho = k => typeof bpWho === "function" ? bpWho(k) : (k || "");
const exAcct = c => { const a = (typeof ACCOUNTS !== "undefined" ? ACCOUNTS : []).find(x => x.code === c); return a ? a.name : (c || "—"); };
const exVal = (k, v) => v == null || v === "" ? "—" : k === "mode" ? (v === "bill" ? "Bill" : "Paid in cash") : k === "total" ? fdP(+v) : k === "pot" ? fdPotName(v) : k === "store" ? fdStoreName(v) : k === "account" ? exAcct(v) : k === "day" ? dayName(String(v).slice(0, 10)) : String(v);
const exDesc = c => c.action === "delete" ? `Delete ${fdP(+((c.was || {}).total || 0))}` : Object.keys(c.patch || {}).map(k => `${EX_KEYS[k] || k}: ${exVal(k, (c.was || {})[k])} → ${exVal(k, c.patch[k])}`).join(" · ");
async function exCall(fn, args) {
  if (fdDev()) return exDev(fn, args);
  try { const r = await sb.rpc(fn, args); return r.error ? { error: r.error.message || String(r.error) } : { data: r.data }; } catch (x) { return { error: x.message || String(x) }; }
}
async function exLoad(force) {
  if (!(moneyOK() || (typeof spOff === "function" && spOff())) || EX.loading || (!force && EX.list && Date.now() - EX.at < 60e3)) return;
  EX.loading = true; const r = await exCall("os_expense_changes", { p_days: 30 }); EX.loading = false; EX.at = Date.now();
  const had = JSON.stringify(EX.list); EX.list = r.error ? (EX.list || []) : (r.data || []);
  if (JSON.stringify(EX.list) !== had && /^(#\/(fund|spend|today)?)?$/.test(location.hash || "") && !EX.form) render();
}
async function exOpen(ref) {
  EX.form = { ref, state: "loading" }; render();
  const r = await exCall("os_expense_get", { p_ref: ref });
  if (!EX.form || EX.form.ref !== ref) return;
  if (r.error) { EX.form = null; toast("Could not open: " + r.error); render(); return; }
  const c = r.data;
  EX.form = { ref, state: "ok", cur: c, why: "", del: false, busy: false,
    v: { supplier: c.supplier || "", store: c.store, account: c.account || "", invoice: c.invoice || "", note: c.note || "", total: c.total == null ? "" : String(+c.total), day: String(c.day).slice(0, 10), pot: c.pot } };
  render();
}
function exClose() { EX.form = null; render(); }
function exStore(k) { const v = EX.form.v; v.store = k; v.account = acMove(k, v.account); render(); }   /* another store, another chart: the category follows when it has a match there */
function exSheet() {
  const f = EX.form; if (!f) return "";
  const wrap = body => `<div class="sheet-bg exbg" onclick="if(event.target===this)exClose()"><div class="sheet exsheet" role="dialog" aria-label="Edit the expense">${body}</div></div>`;
  const head = sub => `<div class="exhead"><div><b>Edit expense</b>${sub ? ` <span class="mut">· ${sub}</span>` : ""}</div><button class="btn ghost sm" aria-label="Close" onclick="exClose()">${ic("x-close", "sm")}</button></div>`;
  if (f.state === "loading") return wrap(head("") + `<div class="mut small">Loading…</div>`);
  const c = f.cur, v = f.v, m = role() === "master", o = c.open, hasLines = +c.lines > 0;
  const inp = (k, label, attrs = "") => `<div class="field"><label>${label}</label><input class="in" ${attrs} value="${esc(v[k])}" oninput="EX.form.v.${k}=this.value"></div>`;
  const sel = (k, label, opts, dis) => `<div class="field"><label>${label}</label><select class="in" ${dis ? "disabled" : ""} onchange="EX.form.v.${k}=this.value">${opts.map(([val, l]) => `<option value="${esc(val)}" ${v[k] === val ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`;
  const acctSel = `<div class="field"><label>Category${acHasChart(v.store) ? ` <span class="tiny mut">· ${esc(fdStoreName(v.store))}</span>` : ""}</label><select class="in" onchange="EX.form.v.account=this.value">${acOptions(v.store, v.account).replace("— choose —", "— none —")}</select></div>`;   /* v0.61.0: the store's own accounts */
  const stores = FD_STORES.some(s => s[0] === v.store) ? FD_STORES : FD_STORES.concat([[v.store, v.store]]);
  const pots = FD_POTS.some(p => p[0] === v.pot) ? FD_POTS.map(p => [p[0], p[1]]) : FD_POTS.map(p => [p[0], p[1]]).concat([[v.pot, fdPotName(v.pot)]]);
  const openBox = o ? `<div class="alert warn exwait"><div><b>Waiting for Stefan</b> · ${esc(exDesc({ action: o.action, patch: o.patch, was: Object.assign({ total: c.total }, c) }))}<div class="tiny">${esc(exWho(o.by))}: ${esc(o.why || "")}</div></div>
      <div class="bpbtns">${m ? `<button class="btn primary sm" onclick="exDecide(${o.id},true)">Approve</button><button class="btn sm" onclick="exDecide(${o.id},false)">Refuse</button>` : o.mine ? `<button class="btn sm" onclick="exDecide(${o.id},false)">Take back</button>` : ""}</div></div>` : "";
  if (c.closed) return wrap(head(esc(fdStoreName(c.store))) + `<div class="alert info">This month is closed for ${esc(fdStoreName(c.store))}, so this expense cannot be changed.</div>`);
  const del = f.del ? `<div class="exdel"><div class="field"><label>Why is it deleted</label><input class="in" id="exWhy" placeholder="e.g. entered twice" value="${esc(f.why)}" oninput="EX.form.why=this.value"></div>
      <div class="bpbtns"><button class="btn primary" ${f.busy ? "disabled" : ""} onclick="exSave(true)">${f.busy ? "Saving…" : m ? "Delete now · " + fdP(+c.total) : "Ask Stefan to delete · " + fdP(+c.total)}</button><button class="btn ghost" onclick="EX.form.del=false;render()">Back</button></div></div>`
    : `<div class="field"><label>Why ${m ? "(for a change of amount, day or box)" : "(needed for amount, day or box)"}</label><input class="in" id="exWhy" placeholder="e.g. the receipt says 1,250" value="${esc(f.why)}" oninput="EX.form.why=this.value"></div>
      <div class="bpbtns"><button class="btn primary" style="flex:1" ${f.busy ? "disabled" : ""} onclick="exSave(false)">${f.busy ? "Saving…" : "Save"}</button><button class="btn ghost" onclick="exClose()">Cancel</button></div>
      <div style="margin-top:10px"><a href="#" class="tiny" onclick="EX.form.del=true;EX.form.why='';render();return false">${m ? "Delete this expense" : "Ask to delete this expense"}</a></div>`;
  return wrap(head(`${esc(fdStoreName(c.store))} · ${esc(dayName(String(c.day).slice(0, 10)))} · ${fdP(+c.total)}`) + openBox + (f.del ? `<div class="small" style="margin:8px 0"><b>${esc(c.supplier || "—")}</b> · ${esc(c.note || c.items || "")}</div>` + del : `
    <div class="exlab">Saved at once</div>
    <div class="exgrid">${`<div class="field"><label>Supplier</label><input class="in" list="exSups" value="${esc(v.supplier)}" oninput="EX.form.v.supplier=this.value"><datalist id="exSups">${(typeof SUPPLIERS !== "undefined" ? SUPPLIERS : []).map(n => `<option value="${esc(n)}">`).join("")}</datalist></div>`}
      <div class="field"><label>Store</label><select class="in" ${hasLines ? "disabled" : ""} onchange="exStore(this.value)">${stores.map(([val, l]) => `<option value="${esc(val)}" ${v.store === val ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>${acctSel}${inp("invoice", "Invoice no.")}</div>
    ${hasLines ? `<div class="tiny mut" style="margin:-2px 0 8px">Items: ${esc(c.items || "")}. The store and the amount follow the item lines; Hannah corrects those under Stock → Records.</div>` : inp("note", "What")}
    <div class="exlab">${m ? "Amount, day and box" : "Needs Stefan's OK"}</div>
    <div class="exgrid"><div class="field"><label>Amount ₱</label><input class="in num" inputmode="decimal" ${hasLines ? "disabled" : ""} value="${esc(v.total)}" oninput="EX.form.v.total=this.value"></div>
      <div class="field"><label>Day paid</label><input class="in" type="date" max="${today()}" value="${esc(v.day)}" onchange="EX.form.v.day=this.value"></div>${sel("pot", "Paid from", pots)}</div>
    ${del}`));
}
async function exSave(del) {
  const f = EX.form; if (!f || f.busy || f.state !== "ok") return; const c = f.cur, v = f.v, why = (f.why || "").trim();
  let patch;
  if (del) { if (why.length < 3) return toast("Write why it is deleted."); patch = { delete: true }; }
  else {
    const tot = parseFloat(String(v.total).replace(/,/g, ""));
    if (!(+c.lines > 0) && !(tot > 0)) return toast("Type the amount.");
    if (!v.day || v.day > today()) return toast("Pick the day.");
    patch = { supplier: v.supplier.trim(), store: v.store, account: v.account || "", invoice: v.invoice.trim(), day: v.day, pot: v.pot };
    if (!(+c.lines > 0)) { patch.note = v.note.trim(); patch.total = Math.round(tot * 100) / 100; }
    const hard = (patch.total != null && patch.total !== +c.total) || v.day !== String(c.day).slice(0, 10) || v.pot !== c.pot;
    if (hard && why.length < 3) { const e = document.getElementById("exWhy"); if (e) e.focus(); return toast("Write why: the amount, the day or the box changes."); }
  }
  f.busy = true; render();
  const r = await exCall("os_expense_save", { p_ref: f.ref, p_patch: patch, p_why: why || null });
  if (r.error) { f.busy = false; toast("Not saved: " + r.error); render(); return; }
  const d = r.data || {}, asked = d.asked || [], saved = d.saved || [];
  EX.form = null;
  toast(d.deleted ? "Deleted." : d.nothing ? "Nothing changed." : asked.includes("delete") ? "Stefan was asked to delete it." : asked.length ? `${saved.length ? "Saved. " : ""}${asked.map(k => EX_KEYS[k] || k).join(", ")}: waiting for Stefan's OK.` : "Saved.");
  if (typeof SL !== "undefined") SL.data = {};   /* the supplier page reads it again */
  await Promise.all([fdLoad(true), exLoad(true)]); render();
}
async function exDecide(id, ok) {
  if (EX.deciding) return; EX.deciding = true;
  const r = await exCall("os_expense_decide", { p_id: id, p_ok: ok, p_note: null }); EX.deciding = false;
  if (r.error) { toast("Not done: " + r.error); return; }
  const s = (r.data || {}).status; EX.form = null;
  toast(s === "approved" ? "Approved and applied." : s === "withdrawn" ? "Taken back." : (r.data || {}).gone ? "The expense is no longer there." : "Refused.");
  if (typeof SL !== "undefined") SL.data = {};   /* the supplier page reads it again */
  await Promise.all([fdLoad(true), exLoad(true)]); render();
}
/* the open requests: an owner approves here; the office sees what waits */
function exCard() {
  const L = exOpenList(); if (!L.length) return "";
  const m = role() === "master";
  return `<section class="card no-print exreq"><h2>${m ? "To approve" : "Waiting for Stefan"} <span class="tiny mut">${L.length} expense change${L.length === 1 ? "" : "s"}</span></h2>
    ${L.map(c => `<div class="exrow"><div class="exmain"><div class="tiny mut">${esc(fdStoreName(c.store))} · ${esc(exWho(c.by))} · ${esc(dayName(String(c.at).slice(0, 10)))} ${fdTime(c.at)}</div>
        <a href="#" onclick="exOpen('${esc(c.ref)}');return false">${esc((c.was || {}).label || "expense")}</a> <span class="mut">${fdP(+((c.was || {}).total || 0))}</span>
        <div><b>${esc(exDesc(c))}</b></div><div class="tiny mut">Why: ${esc(c.why || "")}</div></div>
      <div class="exact">${m ? `<button class="btn primary sm" onclick="exDecide(${c.id},true)">Approve</button><button class="btn sm" onclick="exDecide(${c.id},false)">Refuse</button>` : c.mine ? `<button class="btn sm" onclick="exDecide(${c.id},false)">Take back</button>` : ""}</div></div>`).join("")}</section>`;
}
function exHistory() {
  const L = (EX.list || []).filter(c => c.status !== "open").slice(0, 30); if (!L.length) return "";
  const st = { approved: ["ok", "approved"], applied: ["", "saved"], refused: ["bad", "refused"], withdrawn: ["", "taken back"] };
  return `<section class="card no-print"><h2>Expense changes <span class="tiny mut">${L.length} · last 30 days · every box</span></h2>
    <div class="fd-scroll"><table class="fd-tbl"><thead><tr><th>When</th><th>Expense</th><th>Change</th><th>By</th><th>Status</th></tr></thead><tbody>${L.map(c => `<tr><td class="mut">${esc(dayName(String(c.at).slice(0, 10)))}<div class="tiny">${fdTime(c.at)}</div></td>
      <td>${esc((c.was || {}).label || "")}<div class="tiny mut">${esc(fdStoreName(c.store))}</div></td><td>${esc(exDesc(c))}${c.why ? `<div class="tiny mut">${esc(c.why)}</div>` : ""}</td><td>${esc(exWho(c.by))}</td>
      <td>${chip((st[c.status] || ["", c.status])[0], (st[c.status] || ["", c.status])[1])}${c.status !== "applied" && c.decided_by ? `<div class="tiny mut">${esc(exWho(c.decided_by))}</div>` : ""}${role() === "master" && c.status === "applied" && (c.patch || {}).mode === "paid_now" && !(EX.list || []).some(x => x.ref === c.ref && x.id > c.id && (x.patch || {}).mode) ? `<div style="margin-top:4px"><button class="btn ghost sm" onclick="exBackToBill('${esc(c.ref)}')">Back to bill</button></div>` : ""}</td></tr>`).join("")}</tbody></table></div></section>`;
}
/* v0.62.0 (migration 088): an owner puts a bill that was turned into a paid expense back among the bills, as it was */
async function exBackToBill(ref) {
  if (EX.deciding) return; EX.deciding = true;
  const r = await exCall("os_paid_back_to_bill", { p_receipt: ref, p_why: "put back as a bill" }); EX.deciding = false;
  if (r.error) { toast("Not done: " + r.error); return; }
  toast("It is a bill again, as it was.");
  if (typeof SL !== "undefined") SL.data = {}; if (typeof BP !== "undefined") { BP.at = 0; if (typeof bpLoad === "function") bpLoad(true); }
  await Promise.all([fdLoad(true), exLoad(true)]); render();
}
/* the dev page has no database: the same rules on the sample rows */
function exDev(fn, a) {
  const rows = (FD.data && FD.data.rows) || [], row = ref => rows.find(r => r.ref === ref && r.kind === "spent"), me = window.DB_ME || (role() === "master" ? "stefan" : "cherry"), m = role() === "master";
  const cur = r => ({ ref: r.ref, store: r.store, kind: "other", day: r.day, delivered: r.day, total: -r.amount, pot: r.party, supplier: r.supplier || "", invoice: r.invoice || "", account: r.account || "", note: r.item || "", lines: 0, items: null, by: r.by, closed: false });
  const apply = (r, p) => { if ("supplier" in p) r.supplier = p.supplier; if ("store" in p) r.store = p.store; if ("account" in p) r.account = p.account; if ("invoice" in p) r.invoice = p.invoice; if ("note" in p) r.item = p.note;
    if ("total" in p) r.amount = -p.total; if ("day" in p) r.day = p.day; if ("pot" in p) r.party = p.pot; r.what = `${r.supplier || ""}: ${r.item || ""}`; r.bal = null; };
  const add = (r, action, patch, was, why, status) => { const c = { id: ++EX.seq, ref: r.ref, store: r.store, action, patch, was: Object.assign({ label: `${r.supplier || ""} · ${r.item || ""}`, total: -r.amount }, was), why, at: new Date().toISOString(), status, mine: true, by: me, decided_by: status === "open" ? null : me, decided_at: null, note: null }; EX.dev.unshift(c); return c; };
  if (fn === "os_paid_back_to_bill") { if (!m) return { error: "only an owner turns an expense back into a bill" };
    const c = EX.dev.find(x => x.ref === a.p_receipt && x.status === "applied" && (x.patch || {}).mode === "paid_now"), mr = MONEY.find(x => x.id === a.p_receipt);
    if (!c || !mr || mr.mode !== "paid_now") return { error: "this expense was never a bill" };
    Object.assign(mr, { mode: "bill", source: null }, c.was.bill || {});
    EX.dev.unshift({ id: ++EX.seq, ref: c.ref, store: c.store, action: "edit", patch: { mode: "bill" }, was: { mode: "paid_now", pot: c.patch.pot, day: c.patch.day, label: c.was.label, total: c.was.total }, why: a.p_why, at: new Date().toISOString(), status: "applied", mine: true, by: me, decided_by: null, decided_at: null, note: null });
    return { data: { ok: true } }; }
  if (fn === "os_expense_changes") return { data: EX.dev.slice().sort((x, y) => (y.status === "open") - (x.status === "open")) };
  if (fn === "os_expense_get") { const r = row(a.p_ref); if (!r) return { error: "expense not found" }; const o = EX.dev.find(c => c.ref === r.ref && c.status === "open"); return { data: Object.assign(cur(r), { open: o ? { id: o.id, action: o.action, patch: o.patch, why: o.why, at: o.at, mine: o.by === me, by: o.by } : null }) }; }
  if (fn === "os_expense_save") { const r = row(a.p_ref); if (!r) return { error: "expense not found" }; const c = cur(r), p = a.p_patch, free = {}, hard = {};
    if (p.delete) { if (m) { add(r, "delete", {}, {}, a.p_why, "applied"); rows.splice(rows.indexOf(r), 1); return { data: { ok: true, deleted: true } }; }
      EX.dev.filter(x => x.ref === r.ref && x.status === "open").forEach(x => x.status = "withdrawn"); return { data: { ok: true, asked: ["delete"], request: add(r, "delete", {}, {}, a.p_why, "open").id } }; }
    ["supplier", "store", "account", "invoice", "note"].forEach(k => { if (k in p && (p[k] || "") !== (c[k] || "")) free[k] = p[k]; });
    if ("total" in p && +p.total !== +c.total) hard.total = +p.total; if ("day" in p && p.day !== c.day) hard.day = p.day; if ("pot" in p && p.pot !== c.pot) hard.pot = p.pot;
    if (!Object.keys(free).length && !Object.keys(hard).length) return { data: { ok: true, nothing: true } };
    if (m) { Object.assign(free, hard); Object.keys(hard).forEach(k => delete hard[k]); }
    const was = o => Object.fromEntries(Object.keys(o).map(k => [k, c[k]])); let req = null;
    if (Object.keys(free).length) { add(r, "edit", free, was(free), a.p_why, "applied"); apply(r, free); }
    if (Object.keys(hard).length) { EX.dev.filter(x => x.ref === r.ref && x.status === "open").forEach(x => x.status = "withdrawn"); req = add(r, "edit", hard, was(hard), a.p_why, "open").id; }
    return { data: { ok: true, saved: Object.keys(free), asked: Object.keys(hard), request: req } }; }
  if (fn === "os_expense_decide") { const c = EX.dev.find(x => x.id === a.p_id); if (!c || c.status !== "open") return { error: "this request is already decided" };
    if (!m) { if (a.p_ok) return { error: "only an owner approves or refuses a change" }; c.status = "withdrawn"; return { data: { ok: true, status: "withdrawn" } }; }
    c.decided_by = me; if (!a.p_ok) { c.status = "refused"; return { data: { ok: true, status: "refused" } }; }
    const r = row(c.ref); if (!r) { c.status = "refused"; return { data: { ok: true, status: "refused", gone: true } }; }
    if (c.action === "delete") rows.splice(rows.indexOf(r), 1); else apply(r, c.patch); c.status = "approved"; return { data: { ok: true, status: "approved" } }; }
  return { error: "unknown " + fn };
}

/* ---- v0.60.0 (Stefan, 16 Dec: the Expense box paid ₱4,704 more than came in on 15 Dec; the rest came from the Supplier fund): where the money in came from, and a way to record a top-up from another box ---- */
const fdSources = rs => { const o = {}; rs.filter(r => +r.amount > 0).forEach(r => { const k = r.kind === "run" ? "Morning run" : fdPotName(r.other || ""); o[k] = fdR((o[k] || 0) + +r.amount); }); return Object.entries(o); };
function fdTopUp(pot, amount, day) {
  FD.pot = pot; location.hash = "#/fund";
  setTimeout(() => { fdStart("in"); Object.assign(FD.form, { from: pot === "supplier_fund" ? "stefan" : "supplier_fund", amount: fdR(amount), day: day || today() }); render(); }, 120);
}
function fdShortHint(pot, short, day, started) {
  if (!(short > 0.005)) return "";
  return `<div class="alert warn no-print fdshort"><span>The <b>${esc(fdPotName(pot))}</b> paid <b>${fdP(short)}</b> more than ${started ? "it held" : "came in"}${day ? " on " + esc(dayName(day)) : ""}.${started ? "" : " No start is set for this box, so the app does not know what was in it before."} If the money came from another box, record it, so both boxes are right.</span>
    <button class="btn primary sm" onclick="fdTopUp('${pot}',${fdR(short)},'${day || ""}')">Money in from another box</button></div>`;
}
