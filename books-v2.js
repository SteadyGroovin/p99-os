/* books-v2.js — v0.16 (2026-11-08): our own Zoho Books pieces (migration 024).
   Other purchases: what a branch buys that is not stock (staff uniform, a Christmas tree, a repair part): what, where, category, total, who paid, photo.
   Chart of accounts: the expense categories of the accounting book; the office adds and switches off.
   Opening balances & month close: what each fund held on a day; a closed month refuses new or changed money records (the database enforces it).
   Recipes: what each pizza, slice and batch uses, in grams / ml / pieces; the lead types Erica's answers straight in. */
let ACCOUNTS = [], OPENINGS = [], CLOSED = [], RECIPES = [];
function booksRefresh(L) { if (!L) return; ACCOUNTS = L.accounts || ACCOUNTS; OPENINGS = L.openings || OPENINGS; CLOSED = L.closed || CLOSED; RECIPES = L.recipes || RECIPES; if (typeof MEMBERS !== "undefined" && L.members) MEMBERS = L.members; }
booksRefresh(window.OS_LOADED);
const acName = code => { const a = ACCOUNTS.find(x => x.code === code); return a ? (a.no ? a.no + " · " : "") + a.name : code || "—"; };
const isClosed = day => !!day && CLOSED.includes(String(day).slice(0, 7));

/* ---------- Other purchases ---------- */
let pu = null, puOpen = false;   /* v0.57.0: the list comes first; the form opens from "+ Purchase" */
function puStart() { pu = { day: today(), supplier: "", description: "", account: "", total: "", pay_mode: "paid_now", pay_source: "store_fund", photo: null }; }
function viewPurchases() {
  if (!pu) puStart();
  const list = MONEY.filter(m => m.kind === "other").concat((S.receipts || []).filter(r => r.kind === "other" && r.synced === false && !MONEY.some(m => m.id === r.id))
    .map(r => ({ id: r.id, day: r.day, supplier: r.supplier, total: r.total, mode: r.pay_mode, source: r.pay_source, account: r.account, lines: r.description, pending: true })))
    .sort((a, b) => a.day < b.day ? 1 : -1);
  const src = Object.fromEntries(PAY_SOURCES);
  const acOpts = acOptions(curStore(), pu.account);   /* v0.61.0: this store's own accounts when it has a chart */
  const need = []; if (!pu.description.trim()) need.push("what was bought"); if (!(+pu.total > 0)) need.push("the total"); if (!pu.account) need.push("a category"); if (!pu.photo) need.push("a photo of the receipt");
  if (pu.pay_mode === "bill" && !SUPPLIERS.includes(pu.supplier)) need.push("a known supplier for a bill");
  if (isClosed(pu.day)) need.push("a day in an open month");
  return shell("Purchases", "not stock: uniforms, decor, repairs", `
    ${puOpen ? "" : `<div class="fbar"><span class="mut small">${list.length} recorded</span><span class="grow"></span><button class="btn primary" onclick="puOpen=true;render();window.scrollTo(0,0)">+ Purchase</button></div>`}
    <section class="card" ${puOpen ? "" : 'style="display:none"'}><h2 style="display:flex;justify-content:space-between;align-items:center">Record a purchase <button class="btn" style="min-height:32px;padding:0 10px;font-size:13px" onclick="puOpen=false;render()">Close</button></h2>
      <div class="field"><label>What was bought</label><input class="in" placeholder="e.g. 6 staff shirts, Christmas tree" value="${esc(pu.description)}" oninput="pu.description=this.value"></div>
      <div class="field"><label>Where (shop or supplier)</label><input class="in" list="pu-sups" placeholder="e.g. Gaisano, Lazada" value="${esc(pu.supplier)}" oninput="pu.supplier=this.value"><datalist id="pu-sups">${SUPPLIERS.map(s => `<option value="${esc(s)}">`).join("")}</datalist></div>
      <div class="field"><label>Category</label><select class="in" onchange="pu.account=this.value;render()">${acOpts}</select></div>
      <div class="field"><label>Total ₱</label><input class="in num" inputmode="decimal" placeholder="0" value="${esc(String(pu.total))}" onchange="pu.total=this.value===''?'':parseFloat(this.value);render()"></div>
      <div class="field"><label>Day</label><input class="in" type="date" max="${today()}" value="${esc(pu.day)}" onchange="pu.day=this.value;render()"></div>
      <div class="field"><label>Paid</label><div class="chips">${[["paid_now", "Paid now"], ["bill", "Bill (pay later)"]].map(([k, l]) => `<button class="chip ${pu.pay_mode === k ? "info" : ""}" onclick="pu.pay_mode='${k}';render()">${l}</button>`).join("")}</div></div>
      ${pu.pay_mode === "paid_now" ? `<div class="field"><label>Who paid</label><div class="chips">${PAY_SOURCES.map(([k, l]) => `<button class="chip ${pu.pay_source === k ? "info" : ""}" onclick="pu.pay_source='${k}';render()">${esc(l)}</button>`).join("")}</div></div>` : ""}
      <div class="field">${photoBtn("Photo of the receipt", "pu.photo=id;render()", pu.photo)} ${thumb(pu.photo)}</div>
      <button class="btn primary full" ${need.length ? "disabled" : ""} onclick="puSave()">Save purchase${+pu.total > 0 ? " · " + peso(+pu.total) : ""}</button>
      ${need.length ? `<div class="tiny mut" style="margin-top:6px">Still needed: ${need.join(", ")}.</div>` : ""}</section>
    <section class="card"><h2>Recorded <span class="tiny mut">${list.length}</span></h2>${list.length ? `<div class="itwrap flat"><table class="itbl"><thead><tr><th>Day</th><th>What</th><th class="h1">Where</th><th class="h1">Category</th><th class="h1">Paid</th><th class="n">Total</th></tr></thead><tbody>${list.slice(0, 200).map(m => `<tr style="cursor:default"><td class="mut">${esc(dayName(m.day))}</td><td class="nm wrapc">${esc(m.lines || "—")}${m.pending ? `<span class="tag" style="color:var(--warn)">not saved yet</span>` : ""}<div class="sub2 wrap">${esc(m.supplier || "—")} · ${esc(acName(m.account))} · ${m.mode === "bill" ? "bill" : esc(src[m.source] || m.source || "")}</div></td><td class="h1 mut">${esc(m.supplier || "—")}</td><td class="h1 mut">${esc(acName(m.account))}</td><td class="h1 mut">${m.mode === "bill" ? "bill" : esc(src[m.source] || m.source || "")}</td><td class="n num"><b>${peso(+m.total)}</b></td></tr>`).join("")}</tbody></table></div>${list.length > 200 ? `<div class="tiny mut">Showing the newest 200 of ${list.length}.</div>` : ""}` : `<div class="mut small">Nothing yet.</div>`}</section>`, { back: "#/money" });
}
function puSave() {
  const r = { id: "rc-" + Date.now(), day: pu.day, kind: "other", supplier: pu.supplier.trim() || null, description: pu.description.trim(), account: pu.account, total: +pu.total,
    pay_mode: pu.pay_mode, pay_source: pu.pay_mode === "paid_now" ? pu.pay_source : null, photo: pu.photo, by: S.me, lines: [], synced: false };
  S.receipts.unshift(r); MONEY.unshift({ id: r.id, kind: "other", day: r.day, supplier: r.supplier, total: r.total, mode: r.pay_mode, source: r.pay_source, account: r.account, lines: r.description });
  puStart(); puOpen = false; save(); toast("Purchase saved."); render();
}

/* ---------- Chart of accounts ----------
   v0.61.0 (2026-12-16, migration 086; Stefan: "depending on which business she is choosing, they have their own account codes and their own
   chart of accounts ... one by one per business ... build it like Zoho Books"). An account can belong to one store (a.store) and then carries a
   number, the Zoho Books account type, the old categories it replaces (a.was) and the stock item categories that land in it (a.cats).
   A store with its own chart offers only that chart; every other store keeps the shared list until its chart is done. Pizza 99 is the first. */
const acHasChart = store => !!store && ACCOUNTS.some(a => a.store === store);
const acFor = store => acHasChart(store) ? ACCOUNTS.filter(a => a.store === store) : ACCOUNTS.filter(a => !a.store);
const acPick = (store, keep) => acFor(store).filter(a => (a.active !== false && a.pick !== false) || a.code === keep);
const acLabel = a => (a.no ? a.no + " · " : "") + a.name;
const acQuick = (store, old) => acPick(store).find(a => a.code === old) || acPick(store).find(a => (a.was || []).includes(old));   /* a quick chip keeps working on a new chart */
const acMove = (store, code) => { if (!code) return ""; const L = acFor(store); if (L.some(a => a.code === code)) return code; const m = L.find(a => (a.was || []).includes(code) && a.active !== false && a.pick !== false); if (m) return m.code;
  const src = ACCOUNTS.find(a => a.code === code) || {}, ok = a => a.active !== false && a.pick !== false;
  const same = src.store ? L.find(a => a.store && a.no === src.no && a.name === src.name && ok(a)) : null; if (same) return same.code;   /* v0.63.0: from one store's chart to another's: the same account there … */
  const via = (src.was || []).map(w => L.find(a => (a.was || []).includes(w) && ok(a) && a.no !== "9990")).find(Boolean); if (via) return via.code;          /* … or the one that replaces the same old category */
  const back = (src.was || []).find(w => L.some(a => a.code === w)); return back || ""; };
function acOptions(store, cur) {
  const L = acPick(store, cur), groups = [...new Set(L.map(a => a.grp))];
  const other = cur && !L.some(a => a.code === cur) ? `<option value="${esc(cur)}" selected>${esc(acName(cur))} (old list)</option>` : "";
  return `<option value="">— choose —</option>${other}` + groups.map(g => `<optgroup label="${esc(g)}">${L.filter(a => a.grp === g).map(a => `<option value="${esc(a.code)}" ${cur === a.code ? "selected" : ""}>${esc(acLabel(a))}</option>`).join("")}</optgroup>`).join("");
}
const AC_TYPES = ["Cost of Goods Sold", "Expense", "Other Expense", "Other Current Asset", "Fixed Asset", "Other Current Liability", "Equity", "Income", "Other Income"];
const AC_STORE_NAMES = { MCC: "My Crepes Cafe", DC: "Dragon Crepe", MCBC: "Beach Club", BK: "Burger Kong", P99: "Pizza 99", STO: "Storage", HO: "Office", DH: "Doner House", OK: "O KOKO", SP: "Steampunk" };
const AC = { tab: null, month: null, tot: {}, loading: {}, open: null, ent: {}, entLoading: {}, hadForm: false };   /* v0.64.0: open = the account whose entries are shown */
let acNew = null;
const acDev = () => typeof sb === "undefined" || !sb.rpc || (window.OS_LOADED && window.OS_LOADED.dev);
if (acDev() && !ACCOUNTS.length) fetch("dev-accounts.json").then(r => r.json()).then(j => { ACCOUNTS = j.accounts || []; if (typeof render === "function") render(); }).catch(() => { });
async function acTotals(store, month) {
  const k = store + "|" + month; if (acDev() || AC.tot[k] || AC.loading[k]) return;
  AC.loading[k] = true;
  try { const r = await sb.rpc("os_chart_totals", { p_store: store, p_month: month }); AC.tot[k] = r.error ? { _err: r.error.message || String(r.error) } : (r.data || {}); } catch (x) { AC.tot[k] = { _err: x.message || String(x) }; }
  AC.loading[k] = false; if ((location.hash || "").startsWith("#/accounts")) render();
}
/* v0.64.0: the entries behind one account's amount (Stefan, 17 Dec: "Nothing happens if I click on 'to sort'"). */
async function acEntries(store, month, code) {
  const k = store + "|" + month + "|" + code; if (AC.ent[k] || AC.entLoading[k]) return;
  AC.entLoading[k] = true; let out;
  if (acDev()) {   /* the test page: the sample expenses of the fund log (the ones its edit form can open), placed by the same rule */
    if (typeof fdLoad === "function" && typeof FD !== "undefined" && !FD.data) { try { await fdLoad(); } catch (x) { } }
    const L = acFor(store), sortA = L.find(a => a.no === "9990"), home = c => ((L.find(a => a.code === c) || L.find(a => (a.was || []).includes(c)) || sortA || {}).code);
    out = ((typeof FD !== "undefined" && FD.data && FD.data.rows) || []).filter(r => r.kind === "spent" && r.ref && r.store === store && String(r.day).slice(0, 7) === month && home(r.account) === code)
      .map(r => ({ ref: r.ref, day: r.day, mode: "paid_now", kind: "other", amt: -r.amount, total: -r.amount, n: 0, supplier: r.supplier || null, invoice: r.invoice || null, what: r.item || "", pot: r.party || null, paid_on: null, old: r.account || null })).sort((x, y) => x.day < y.day ? 1 : -1);
  } else { try { const r = await sb.rpc("os_chart_entries", { p_store: store, p_month: month, p_code: code }); out = r.error ? { _err: r.error.message || String(r.error) } : (r.data || []); } catch (x) { out = { _err: x.message || String(x) }; } }
  AC.entLoading[k] = false; AC.ent[k] = out; if ((location.hash || "").startsWith("#/accounts")) render();
}
function acOpen(code) { AC.open = AC.open === code ? null : code; render(); }
function acEntryTap(ref, mode, sup) {
  if (mode === "bill") { if (typeof BP !== "undefined") { BP.sup = sup || BP.sup; BP.store = AC.tab; } return go("#/bills"); }
  if (typeof exOpen === "function") exOpen(ref);
}
function acEntryRows(st, a) {
  const E = AC.ent[st + "|" + AC.month + "|" + a.code], pn = k => typeof fdPotName === "function" ? fdPotName(k) : (k || "");
  const box = h => `<tr class="acent"><td colspan="4">${h}</td></tr>`;
  if (!E) return box(`<div class="mut small">Loading…</div>`);
  if (E._err) return box(`<div class="alert warn">Not loaded: ${esc(E._err)}</div>`);
  if (!E.length) return box(`<div class="mut small">No entry in this account in ${esc(typeof monthName === "function" ? monthName(AC.month) : AC.month)}.</div>`);
  return box(`<div class="aclist">${E.map(r => `<button class="acrow" onclick="acEntryTap('${esc(r.ref)}','${esc(r.mode)}',${esc(JSON.stringify(r.supplier || ""))})">
      <span class="acday mut">${esc(dayName(String(r.day).slice(0, 10)))}</span>
      <span class="acwhat"><b>${esc(r.supplier || (+r.n ? "Delivery" : "Expense"))}</b>${r.invoice ? ` <span class="mut">no. ${esc(r.invoice)}</span>` : ""}<span class="tiny mut acw2">${esc(r.what || "")}</span>
        <span class="tiny mut">${r.mode === "bill" ? (r.paid_on ? "bill, paid" : "bill, open") : "paid" + (r.pot ? " · " + esc(pn(r.pot)) : "")}${+r.n && +r.amt !== +r.total ? " · " + peso(+r.amt) + " of " + peso(+r.total) : ""}</span></span>
      <span class="acamt"><b>${peso(+r.amt || 0)}</b></span></button>`).join("")}</div>
    <div class="tiny mut" style="margin-top:6px">${a.no === "9990" ? "Tap an entry and pick its account. " : "Tap an entry to correct it. "}A bill opens under Bills.${E.some(r => +r.n) ? " A delivery lands here by the category of its stock items." : ""}</div>`);
}
function viewAccounts() {
  const charts = [...new Set(ACCOUNTS.filter(a => a.store).map(a => a.store))];
  if (AC.tab === null && charts.length) AC.tab = charts.includes(curStore()) ? curStore() : charts[0];
  if (!AC.month) AC.month = today().slice(0, 7);
  const st = AC.tab || "", L = acFor(st), groups = [...new Set(L.map(a => a.grp))];
  const tabs = charts.length ? `<div class="fbar"><div class="ftabs">${charts.map(c => `<button class="${st === c ? "on" : ""}" onclick="AC.tab='${esc(c)}';acNew=null;render()">${esc(AC_STORE_NAMES[c] || c)}</button>`).join("")}<button class="${st === "" ? "on" : ""}" onclick="AC.tab='';acNew=null;render()">Other stores</button></div>
      ${st ? `<span class="grow"></span><input class="in" type="month" aria-label="Month" style="width:auto;min-height:36px" max="${today().slice(0, 7)}" value="${esc(AC.month)}" onchange="if(this.value){AC.month=this.value;render()}">` : ""}</div>` : "";
  let body;
  if (typeof EX !== "undefined" && EX.form) AC.hadForm = true; else if (AC.hadForm) { AC.hadForm = false; AC.tot = {}; AC.ent = {}; }   /* an expense was edited from here: read the amounts again */
  if (st) {
    acTotals(st, AC.month);
    if (AC.open && L.some(a => a.code === AC.open)) acEntries(st, AC.month, AC.open);
    const T = AC.tot[st + "|" + AC.month], money = a => !T || T._err ? "" : T[a.code] ? peso(+T[a.code].total) : "";
    const can = a => acDev() || !!(T && !T._err && T[a.code]);   /* an account with an amount opens its entries */
    const sum = T && !T._err ? Object.values(T).reduce((x, v) => x + +v.total, 0) : 0, sortA = L.find(a => a.no === "9990"), ts = T && !T._err && sortA && T[sortA.code];
    const mName = typeof monthName === "function" ? monthName(AC.month) : AC.month;
    body = `<div class="alert info">The accounts of ${esc(AC_STORE_NAMES[st] || st)}. An expense for this store offers only these. A delivery needs no choice: each stock item lands in its account by its category.</div>
      ${acDev() ? `<div class="tiny mut" style="margin:0 0 10px">The test page has no database, so it shows no booked amounts.</div>` : T && T._err ? `<div class="alert warn">Amounts not loaded: ${esc(T._err)}</div>` : !T ? `<div class="tiny mut" style="margin:0 0 10px">Loading ${esc(mName)}…</div>`
        : `<div class="tiny mut" style="margin:0 0 10px">Booked in ${esc(mName)}: <b>${peso(sum)}</b>${ts ? ` · <b>${peso(+ts.total)}</b> in ${ts.n} entr${ts.n === 1 ? "y" : "ies"} still to sort` : ""}. Bills and paid expenses, by the day on the receipt. Tap an amount to see its entries.</div>`}
      ${groups.map(g => `<section class="card"><h2>${esc(g)}</h2><div class="itwrap flat"><table class="itbl actbl"><tbody>${L.filter(a => a.grp === g).map(a => `<tr class="${can(a) ? "actap" : ""} ${AC.open === a.code ? "on" : ""}" ${can(a) ? `onclick="acOpen('${esc(a.code)}')" title="Show the entries"` : 'style="cursor:default"'}><td class="num mut acno">${esc(a.no || "")}</td>
        <td class="nm wrapc">${esc(a.name)}<div class="sub2 wrap">${esc(a.type || "")}${(a.cats || []).length ? " · stock items: " + esc(a.cats.join(", ")) : ""}${(a.was || []).length ? " · was: " + esc(a.was.map(acName).join(", ")) : ""}${a.pick === false ? " · not in the expense form" : ""}</div></td>
        <td class="n num">${money(a)}</td><td class="n"><button class="chip ${a.active !== false ? "ok" : ""}" onclick="event.stopPropagation();acToggle('${esc(a.code)}')">${a.active !== false ? "in use" : "off"}</button></td></tr>${AC.open === a.code ? acEntryRows(st, a) : ""}`).join("")}</tbody></table></div></section>`).join("")}`;
  } else body = `<div class="alert info">${charts.length ? "The shared list for every store that has no own accounts yet." : "The categories of Mike's accounting book. Every purchase and expense gets one."} Switch off what you don't use; add what is missing.</div>
    ${groups.map(g => `<section class="card"><h2>${esc(g)}</h2><div class="list">${L.filter(a => a.grp === g).map(a => `<div class="row"><div class="main"><div class="name">${esc(a.name)}${a.sheet === false ? " " + chip("info", "added here") : ""}</div></div><button class="chip ${a.active !== false ? "ok" : ""}" onclick="acToggle('${esc(a.code)}')">${a.active !== false ? "in use" : "off"}</button></div>`).join("")}</div></section>`).join("")}`;
  const grpList = st ? groups : ["Cost of goods", "Supplies", "Operating", "Staff", "Tax", "Other"];
  return shell("Accounts", st ? "chart of accounts · " + esc(AC_STORE_NAMES[st] || st) : "expense categories", `${tabs}${body}
    <section class="card">${acNew ? `<h2>New ${st ? "account" : "category"}</h2>
      ${st ? `<div class="field"><label>Number</label><input class="in num" inputmode="numeric" maxlength="4" value="${esc(acNew.no)}" oninput="acNew.no=this.value" placeholder="e.g. 6250"></div>` : ""}
      <div class="field"><label>Name</label><input class="in" value="${esc(acNew.name)}" oninput="acNew.name=this.value" placeholder="e.g. Uniforms"></div>
      <div class="field"><label>Group</label><div class="chips">${grpList.map(g => `<button class="chip ${acNew.grp === g ? "info" : ""}" onclick="acNew.grp='${esc(g)}';render()">${esc(g)}</button>`).join("")}</div></div>
      ${st ? `<div class="field"><label>Type (as in Zoho Books)</label><select class="in" onchange="acNew.type=this.value">${AC_TYPES.map(t => `<option ${acNew.type === t ? "selected" : ""}>${t}</option>`).join("")}</select></div>` : ""}
      <div style="display:flex;gap:8px"><button class="btn primary" style="flex:1" onclick="acSave()">Add ${st ? "account" : "category"}</button><button class="btn ghost" onclick="acNew=null;render()">Cancel</button></div>`
      : `<button class="btn full" onclick="acNew={name:'',no:'',grp:'Operating',type:'Expense'};render()">+ New ${st ? "account" : "category"}</button>`}</section>${typeof exSheet === "function" ? exSheet() : ""}`, { back: "#/money" });
}
function acToggle(code) { const a = ACCOUNTS.find(x => x.code === code); if (!a) return; a.active = a.active === false; supQueue("account", { code: a.code, name: a.name, grp: a.grp, active: a.active }); render(); }
function acSave() {
  const st = AC.tab || "", n = (acNew.name || "").trim(), no = (acNew.no || "").trim(); if (n.length < 2) return toast("Type a name.");
  if (acFor(st).some(a => a.name.toLowerCase() === n.toLowerCase())) return toast(n + " already exists.");
  if (st && !/^\d{4}$/.test(no)) return toast("Type a 4-digit number.");
  if (st && acFor(st).some(a => a.no === no)) return toast("Number " + no + " is taken.");
  const code = st ? st.toLowerCase() + "-" + no : n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (ACCOUNTS.some(a => a.code === code)) return toast(n + " already exists.");
  const acc = { code, name: n, grp: acNew.grp, active: true, sheet: false }; if (st) Object.assign(acc, { store: st, no, type: acNew.type, was: [], cats: [], pick: true });
  ACCOUNTS.push(acc);
  supQueue("account", st ? { code, name: n, grp: acNew.grp, active: true, store: st, no, type: acNew.type } : { code, name: n, grp: acNew.grp, active: true }); acNew = null; toast(st ? "Account added." : "Category added."); render();
}

/* ---------- Opening balances & month close ---------- */
let bkOpen = {};
function viewBooks() {
  const m = role() === "master", bal = typeof mvBalances === "function" ? mvBalances() : [];
  const months = [0, 1, 2, 3].map(i => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return ymd(d).slice(0, 7); });
  const op = Object.fromEntries(OPENINGS.map(o => [o.party, o]));
  return shell("Month close", "opening balances, closed months", `
    <section class="card"><h2>Opening balances</h2><div class="tiny mut" style="margin-bottom:8px">What each fund or person held on a day. From that day the app adds what came in and takes off what went out. For a person, money the company owed them is a minus.</div>
      <div class="list">${PAY_SOURCES.map(([k, l]) => { const o = op[k], b = bal.find(x => x.party === k); const e = bkOpen[k];
        return `<div class="row"><div class="main"><div class="name">${esc(l)}: ${o ? peso(+o.amount) + " on " + esc(dayName(o.as_of)) : `<span class="mut">not set</span>`}</div><div class="meta">now ${b ? peso(Math.round(b.net)) : "—"}</div>
          ${e ? `<div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap"><input class="in num" style="width:120px" inputmode="decimal" placeholder="₱" value="${esc(String(e.amount))}" oninput="bkOpen['${k}'].amount=this.value"><input class="in" type="date" style="width:auto" max="${today()}" value="${esc(e.as_of)}" onchange="bkOpen['${k}'].as_of=this.value"><button class="btn primary sm" onclick="bkSave('${k}')">Save</button><button class="btn ghost sm" onclick="delete bkOpen['${k}'];render()">Cancel</button></div>` : ""}</div>
          ${m && !e ? `<button class="btn small" onclick="bkOpen['${k}']={amount:${o ? +o.amount : "''"},as_of:'${o ? o.as_of : today().slice(0, 8) + "01"}'};render()">${o ? "Change" : "Set"}</button>` : ""}</div>`; }).join("")}</div>
      ${m ? "" : `<div class="tiny mut" style="margin-top:6px">Only an owner sets opening balances.</div>`}</section>
    <section class="card"><h2>Month close</h2><div class="tiny mut" style="margin-bottom:8px">A closed month takes no new or changed deliveries, purchases, money moves or cash counts. An owner can reopen it.</div>
      <div class="list">${months.map(mo => { const c = CLOSED.includes(mo); return `<div class="row"><div class="main"><div class="name">${esc(new Date(mo + "-01T00:00").toLocaleDateString("en-PH", { month: "long", year: "numeric" }))}</div><div class="meta">${c ? "closed" : "open"}</div></div>
        ${m ? `<button class="btn small ${c ? "" : "primary"}" onclick="bkClose('${mo}',${c})">${c ? "Reopen" : "Close"}</button>` : chip(c ? "ok" : "", c ? "closed" : "open")}</div>`; }).join("")}</div></section>`, { back: "#/money" });
}
function bkSave(k) {
  const e = bkOpen[k]; const a = parseFloat(e.amount); if (isNaN(a)) return toast("Type the amount (minus if the company owed it).");
  if (!e.as_of) return toast("Pick the day.");
  supQueue("opening", { party: k, amount: a, as_of: e.as_of });
  const o = OPENINGS.find(x => x.party === k); if (o) Object.assign(o, { amount: a, as_of: e.as_of }); else OPENINGS.push({ party: k, amount: a, as_of: e.as_of });
  delete bkOpen[k]; toast("Opening balance saved. Balances update after the next sync."); render();
}
function bkClose(mo, reopen) {
  if (!confirm(reopen ? `Reopen ${mo}? Records dated in it can be changed again.` : `Close ${mo}? Nothing dated in it can be added or changed until it is reopened.`)) return;
  supQueue("close_month", { month: mo + "-01", reopen: !!reopen });
  CLOSED = reopen ? CLOSED.filter(x => x !== mo) : CLOSED.concat(mo); toast(reopen ? "Month reopened." : "Month closed."); render();
}

/* ---------- Recipes ---------- */
let rcQ = "", rcEdit = null;
const rcItem = code => (typeof Store !== "undefined" && Store.item(code)) || ITEMS.find(i => i.id === code) || null;
function rcFlag(r) { if (!r.lines.length) return chip("bad", "no ingredients"); if (!r.confirmed) return chip("warn", "not confirmed"); return chip("ok", "confirmed"); }
/* v0.19.3 (Stefan: same compact table as Items): one line per recipe, sortable, grouped by till category */
let rcSort = "cat", rcDir = 1, rcFlt = "", rcKind = "";
function rcSortBy(k) { if (rcSort === k) rcDir = -rcDir; else { rcSort = k; rcDir = 1; } render(); }
function rcCost(r) {   /* ₱ per whole item from the last delivery prices; null when a line has no price or no pack size yet */
  if (!r.lines.length || r.portion_of) return null; let t = 0;
  for (const l of r.lines) { if (l.part) return null; const it = rcItem(l.item); if (!it) return null; const b = typeof skBasePrice === "function" ? skBasePrice(it) : null; const lp = b == null && typeof Store !== "undefined" ? Store.lastPrice(it.id) : null;
    if (b != null) t += (+l.qty || 0) * b; else if (lp && it.per) t += (+l.qty || 0) / it.per * lp.price; else return null; }
  return t;
}
function viewRecipes() {
  const q = rcQ.trim().toLowerCase(); const stOf = r => !r.lines.length && !r.portion_of ? 0 : !r.confirmed ? 1 : 2;
  let list = RECIPES.map(r => ({ r, n: r.lines.length, st: stOf(r), cost: rcCost(r) })).filter(x => (!q || (x.r.pos + " " + x.r.cat).toLowerCase().includes(q)) && (rcFlt === "" || x.st === +rcFlt) && (!rcKind || x.r.kind === rcKind));
  const key = { cat: x => (x.r.cat || "").toLowerCase(), name: x => x.r.pos.toLowerCase(), kind: x => x.r.kind || "", n: x => x.n, cost: x => x.cost == null ? -1 : x.cost, st: x => x.st }[rcSort];
  const desc = ["n", "cost"].includes(rcSort) ? -1 : 1;
  list = list.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * rcDir * desc || a.r.pos.localeCompare(b.r.pos); });
  const empty = RECIPES.filter(r => stOf(r) === 0).length, open = RECIPES.filter(r => stOf(r) === 1).length; const kinds = [...new Set(RECIPES.map(r => r.kind).filter(Boolean))].sort();
  const cols = [["name", "Recipe", ""], ["cat", "Category", "h1"], ["kind", "Kind", "h1"], ["n", "Ingredients", "n"], ["cost", "Cost", "n h1"], ["st", "Status", "st"]];
  const head = `<tr>${cols.map(([k, l, c]) => `<th class="${c}"><button onclick="rcSortBy('${k}')" class="${rcSort === k ? "on" : ""}">${l}${rcSort === k ? (rcDir * (["n", "cost"].includes(k) ? -1 : 1) > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}</tr>`;
  const row = ({ r, n, cost }) => { const of = r.portion_of ? (RECIPES.find(x => x.id === r.portion_of) || {}).pos || "another recipe" : null;
    return `<tr onclick="rcEdit=null;go('#/recipe/${r.id}')" tabindex="0" onkeydown="if(event.key==='Enter'){rcEdit=null;go('#/recipe/${r.id}')}"><td class="nm">${esc(r.pos)}<div class="sub2">${esc(r.cat)}${r.kind !== "menu" ? " · " + esc(r.kind) : ""}</div></td><td class="h1 mut">${esc(r.cat)}</td><td class="h1 mut">${esc(r.kind || "")}</td><td class="n num">${of ? `<span class="mut">portion of ${esc(of)}</span>` : n}</td><td class="n h1 num">${cost != null ? skP(Math.round(cost * 100) / 100) : "—"}</td><td class="st">${r.portion_of && !r.lines.length ? chip("", "portion") : rcFlag(r)}</td></tr>`; };
  const body = rcSort === "cat" ? [...new Set(list.map(x => x.r.cat))].map(c => { const rs = list.filter(x => x.r.cat === c); return `<tr class="gh"><td colspan="${cols.length}">${esc(c)} <span>· ${rs.length}</span></td></tr>${rs.map(row).join("")}`; }).join("") : list.map(row).join("");
  return shell("Recipes", `${list.length} of ${RECIPES.length} recipes · ${empty} without ingredients · ${open} not confirmed`, `
    <div class="ittool rc"><input class="in" type="search" id="rcq" placeholder="Search a pizza, drink or batch" value="${esc(rcQ)}" oninput="rcQ=this.value;clearTimeout(window._rcT);window._rcT=setTimeout(()=>{render();const i=document.getElementById('rcq');if(i){i.focus();i.setSelectionRange(99,99)}},250)">
      <select class="in" onchange="rcKind=this.value;render()" aria-label="Kind"><option value="">All kinds</option>${kinds.map(k => `<option ${rcKind === k ? "selected" : ""}>${esc(k)}</option>`).join("")}</select>
      <select class="in" onchange="rcFlt=this.value;render()" aria-label="Status">${[["", "All statuses"], ["0", `No ingredients (${empty})`], ["1", `Not confirmed (${open})`], ["2", "Confirmed"]].map(([k, l]) => `<option value="${k}" ${rcFlt === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      <button class="btn primary sm" onclick="rcEdit={id:null,pos:'',cat:'Pizza',rkind:'menu',lines:[],notes:'',confirmed:false};go('#/recipe/new')">+ New recipe</button></div>
    ${list.length ? `<div class="itwrap"><table class="itbl"><thead>${head}</thead><tbody>${body}</tbody></table></div><div class="itfoot tiny mut">Cost = ingredients at the last delivery price, per whole item; "—" where a price or pack size is still missing · tap a column to sort</div>` : `<section class="card"><div class="mut">No recipe found.</div></section>`}`, { back: "#/items" });
}
function viewRecipe(id) {
  const r = RECIPES.find(x => x.id === id);
  if (!rcEdit || rcEdit.id !== (r ? r.id : null)) rcEdit = r ? { id: r.id, pos: r.pos, cat: r.cat, rkind: r.kind, lines: r.lines.filter(l => !l.part).map(l => ({ item: l.item, qty: +l.qty, note: l.note || "" })), parts: r.lines.filter(l => l.part), notes: r.notes || "", confirmed: !!r.confirmed, portion_of: r.portion_of, div: r.div } : (rcEdit || { id: null, pos: "", cat: "Pizza", rkind: "menu", lines: [], notes: "", confirmed: false });
  const e = rcEdit;
  const lines = e.lines.map((l, i) => { const it = rcItem(l.item); return `<div class="rline"><div class="main"><div class="name">${esc(it ? it.name : l.item)}</div></div>
      <input class="in num" id="rcqty-${i}" style="width:86px" inputmode="decimal" value="${l.qty || ""}" onchange="rcEdit.lines[${i}].qty=parseFloat(this.value)||0;render()" aria-label="Amount"><span class="tiny mut" style="width:28px">${esc(it ? (it.base || it.unit) : "")}</span>
      <button class="btn ghost danger rx" onclick="rcEdit.lines.splice(${i},1);render()" aria-label="Remove">${ic("x-close")}</button></div>`; }).join("");
  const parts = (e.parts || []).map(l => { const pr = RECIPES.find(x => x.id === l.part); return `<div class="row"><div class="main"><div class="name">uses batch: ${esc(pr ? pr.pos : "a batch")}</div><div class="meta">${fmt(+l.qty)}</div></div></div>`; }).join("");
  return shell(e.id ? esc(e.pos) : "New recipe", e.id ? esc(e.cat) : "", `${typeof itSheetHTML === "function" ? itSheetHTML() : ""}
    ${e.portion_of ? `<div class="alert info">This is a portion (1/${fmt(+e.div || 1)}) of ${esc((RECIPES.find(x => x.id === e.portion_of) || {}).pos || "another recipe")}; its ingredients come from there.</div>` : ""}
    ${e.id ? "" : `<section class="card"><div class="field"><label>Name as on the till (UTAK)</label><input class="in" value="${esc(e.pos)}" oninput="rcEdit.pos=this.value"></div>
      <div class="field"><label>Category</label><input class="in" value="${esc(e.cat)}" oninput="rcEdit.cat=this.value"></div>
      <div class="field"><label>Kind</label><div class="chips">${[["menu", "Menu item"], ["prep", "Batch (dough, sauce)"], ["combo", "Combo"], ["promo", "Promo"], ["addon", "Add-on"]].map(([k, l]) => `<button class="chip ${e.rkind === k ? "info" : ""}" onclick="rcEdit.rkind='${k}';render()">${l}</button>`).join("")}</div></div></section>`}
    <section class="card"><h2>Ingredients <span class="tiny mut">per one ${e.rkind === "prep" ? "batch" : "whole item"}, in grams / ml / pieces</span></h2>
      ${lines || `<div class="mut small">No ingredients yet.</div>`}${parts}
      <div class="field rcadd" style="margin-top:10px"><label for="rcAddQ">Add an ingredient</label><input class="in" type="search" id="rcAddQ" autocomplete="off" placeholder="Type to search, e.g. mozza, flour, box" oninput="rcAddFind(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();const b=document.querySelector('#rcAddRes button');if(b)b.click()}">
        <div id="rcAddRes" class="list" style="margin-top:6px"></div></div></section>
    <section class="card"><div class="field"><label>Notes</label><textarea class="in" oninput="rcEdit.notes=this.value" placeholder="e.g. weighed by Erica on 10 Nov">${esc(e.notes)}</textarea></div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" ${e.confirmed ? "checked" : ""} onchange="rcEdit.confirmed=this.checked" style="width:22px;height:22px"> Confirmed by the store (weighed or checked)</label></section>
    <div class="bottom-act"><button class="btn primary full" onclick="rcpSave()">Save recipe</button></div>`, { back: "#/recipes" });
}
/* v0.27.2 (Stefan, 17 Nov: "she should also be able to search for something, not only use a drop-down list"):
   type part of a name or code, every word must match; tap or Enter adds it and jumps to its amount */
function rcAddFind(q) {
  const box = document.getElementById("rcAddRes"); if (!box) return;
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) { box.innerHTML = ""; return; }
  const have = new Set((rcEdit && rcEdit.lines || []).map(l => l.item));
  const hits = ITEMS.filter(i => { const t = (i.name + " " + i.id).toLowerCase(); return words.every(w => t.includes(w)); })
    .sort((a, b) => (a.name.toLowerCase().startsWith(words[0]) ? 0 : 1) - (b.name.toLowerCase().startsWith(words[0]) ? 0 : 1) || a.name.localeCompare(b.name)).slice(0, 12);
  const canNew = typeof itEditOK === "function" && itEditOK();
  const add = canNew ? `<button type="button" class="btn sm" style="margin-top:6px" onclick="rcNewItem()">+ New item "${esc(String(q).trim())}"</button><div class="tiny mut" style="margin-top:4px">Not in the list? Add it to the items here; it goes straight into this recipe.</div>`
    : `<div class="tiny mut" style="margin-top:4px">Not in the list? The office or the Admin officer adds new items.</div>`;
  box.innerHTML = (hits.length ? hits.map(i => `<button type="button" class="row tap" style="width:100%;text-align:left" onclick="rcAddPick('${esc(i.id).replace(/'/g, "\\'")}')"><div class="main"><div class="name">${esc(i.name)}</div><div class="meta">${esc(i.base || i.unit)}${i.cat ? " · " + esc(i.cat) : ""}${have.has(i.id) ? " · already in this recipe" : ""}</div></div></button>`).join("")
    : `<div class="small mut">No item matches "${esc(q)}". Check the spelling.</div>`) + add;
}
function rcNewItem() {   /* v0.27.3 (Stefan, 17 Nov: "add an ingredient/item from the recipes section. If it's not yet in the data bank"): the Items form, name filled in */
  const q = (document.getElementById("rcAddQ") || {}).value || ""; const name = q.trim().replace(/^./, c => c.toUpperCase());
  itOpen(null, name); itAfterSave = code => rcAddPick(code);
}
function rcAddPick(id) {
  rcEdit.lines.push({ item: id, qty: 0 }); const n = rcEdit.lines.length - 1; render();
  setTimeout(() => { const el = document.getElementById("rcqty-" + n); if (el) { el.focus(); el.select(); } }, 30);
}
function rcpSave() {
  const e = rcEdit; if (!e.id && (e.pos || "").trim().length < 2) return toast("Type the name as on the till.");
  const bad = e.lines.find(l => !(l.qty > 0)); if (bad) { const it = rcItem(bad.item); return toast("Type the amount for " + (it ? it.name : bad.item) + "."); }
  const rec = { rid: e.id, lines: e.lines.map(l => ({ item: l.item, qty: l.qty, note: l.note || null })), notes: e.notes || null, confirmed: !!e.confirmed };
  if (!e.id) Object.assign(rec, { pos: e.pos.trim(), cat: (e.cat || "Other").trim(), rkind: e.rkind });
  supQueue("recipe", rec);
  const r = RECIPES.find(x => x.id === e.id);
  if (r) Object.assign(r, { lines: rec.lines.map(l => ({ item: l.item, qty: l.qty, note: l.note })).concat(e.parts || []), notes: rec.notes, confirmed: rec.confirmed });
  else RECIPES.push({ id: "new-" + Date.now(), pos: rec.pos, cat: rec.cat, kind: rec.rkind, lines: rec.lines, confirmed: rec.confirmed, notes: rec.notes });
  rcEdit = null; toast("Recipe saved."); go("#/recipes");
}
