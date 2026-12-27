/* suppliers-v2.js — suppliers, stores and prices per kg / L (v0.14, 2026-11-08, migration 022).
   Stefan: "encode a new supplier or new store … a data bank of the suppliers … per-kilogram price, per-liter price, and how it changed".
   Who: the office and the owners add and edit suppliers and stores; the store and the morning run may add a new supplier from Receive
   (name, phone), which stays "to complete" until the office fills in terms and delivery days. Prices and money are for the office and owners. */

const supMoney = () => moneyOK();
const supOffice = () => moneyOK() || (typeof officerLogin === "function" && officerLogin());   /* v0.23.2: the Admin officer edits suppliers too (migration 041) */
const supEnc = s => encodeURIComponent(s);
let supNew = null, supEdit = null, locNew = null;

/* ---------- one-shot edits, sent through the outbox (sync.js: collection "edits") ---------- */
function supQueue(kind, rec) { S.edits = S.edits || []; S.edits.push({ id: kind + "-" + Date.now(), kind, rec, store: curStore(), synced: false }); save(); }
function supAddLocal(name, phone, offers) {
  if (!SUPPLIERS.includes(name)) SUPPLIERS.push(name);
  SUPPLIER_INFO[name] = Object.assign({ name, confirmed: false }, SUPPLIER_INFO[name] || {}, phone ? { phone } : {}, offers ? { offers } : {});
}
function supSaveNew(fromReceive) {
  const n = (supNew && supNew.name || "").trim(); if (n.length < 2) return toast("Type the supplier's name.");
  const ex = SUPPLIERS.find(s => s.toLowerCase() === n.toLowerCase());
  if (ex) { supNew = null; if (fromReceive) skPickSupplier(ex); else go("#/supplier/" + supEnc(ex)); return toast(`${ex} is already in the list.`); }
  supQueue("supplier", { name: n, phone: (supNew.phone || "").trim() || null, offers: (supNew.offers || "").trim() || null });
  supAddLocal(n, supNew.phone, supNew.offers); supNew = null;
  toast(supOffice() ? "Supplier added." : "Supplier added. The office completes the details.");
  if (fromReceive) skPickSupplier(n); else go("#/supplier/" + supEnc(n));
}
function supNewForm(fromReceive) {
  const f = supNew || {};
  return `<div class="card" style="display:grid;gap:8px;margin-top:8px;background:var(--surf2)"><b>New supplier</b>
    <input class="in" id="supn-name" placeholder="Name, as on the receipt" value="${esc(f.name || "")}" oninput="supNew.name=this.value">
    <input class="in" id="supn-phone" inputmode="tel" placeholder="Phone (optional)" value="${esc(f.phone || "")}" oninput="supNew.phone=this.value">
    <input class="in" id="supn-offers" placeholder="What they sell (optional)" value="${esc(f.offers || "")}" oninput="supNew.offers=this.value">
    <div style="display:flex;gap:8px"><button class="btn primary" style="flex:1" onclick="supSaveNew(${fromReceive ? "true" : "false"})">Save supplier</button><button class="btn ghost" onclick="supNew=null;render()">Cancel</button></div></div>`;
}

/* ---------- facts per supplier, from what the app already holds ---------- */
function supStats(name) {
  const lc = name.toLowerCase(), since = d => addDays(today(), -d);
  const recs = (S.receipts || []).filter(r => (r.supplier || "").toLowerCase() === lc).sort((a, b) => a.day < b.day ? 1 : -1);
  const money = (MONEY || []).filter(m => (m.supplier || "").toLowerCase() === lc);
  const orders = (S.orders || []).filter(o => (o.supplier || "").toLowerCase() === lc);
  const received = orders.filter(o => o.status === "received");
  const short = received.filter(o => { const r = recs.find(x => x.po === o.id); if (!r) return false;
    return o.lines.some(l => { const it = Store.item(l.item); if (!it) return false; const want = typeof skOrdToCount === "function" ? skOrdToCount(it, l.qty, l.unit) : l.qty; const got = r.lines.filter(x => x.item === l.item).reduce((a, x) => a + x.qty, 0); return want != null && got < want; }); });
  const items = {}; recs.forEach(r => r.lines.forEach(l => { const k = l.item; items[k] = items[k] || { n: 0, last: null, qty: 0 }; items[k].n++; items[k].qty += l.qty; if (!items[k].last || r.day > items[k].last) items[k].last = r.day; }));
  ITEMS.filter(i => (i.supplier || "").toLowerCase() === lc).forEach(i => { items[i.id] = items[i.id] || { n: 0, last: null, qty: 0 }; });
  const byMonth = {}; money.forEach(m => { const k = String(m.day).slice(0, 7); byMonth[k] = (byMonth[k] || 0) + (+m.total || 0); });
  return { recs, last: recs[0] ? recs[0].day : null, n90: recs.filter(r => r.day >= since(90)).length, orders, received, short,
    spend30: money.filter(m => m.day >= since(30)).reduce((a, m) => a + (+m.total || 0), 0),
    open: money.filter(m => m.mode === "bill" && !m.paid_on), items, byMonth };
}
const supPay = i => i && i.pay_mode === "terms" ? chip("info", "terms · bill") : i && i.pay_mode === "paid_now" ? chip("", "paid now") : chip("warn", "terms not set");

/* ---------- SUPPLIERS ---------- */
let supSort = "last", supDir = 1;   /* v0.19.4: one line per supplier, every column sorts */
function supSortBy(k) { if (supSort === k) supDir = -supDir; else { supSort = k; supDir = 1; } render(); }
function supKind(k) { return { market: "market", in_house: "made here", office: "office stock", logistics: "transport only", online: "online shop" }[k] || k; }   /* v0.19.9 (migration 029) */
function viewSuppliers() {
  if (!canOpen("suppliers")) return shell("Suppliers", "", `<div class="alert info">For the store lead, the office and the owners.</div>`, { back: "#/more" });
  const names = Object.keys(SUPPLIER_INFO).filter(n => n !== "Made here");
  const rows = names.map(n => ({ n, i: SUPPLIER_INFO[n], st: supStats(n) }));
  const todo = rows.filter(r => r.i && r.i.confirmed === false && supOffice());
  const key = { name: r => r.n.toLowerCase(), terms: r => (r.i && r.i.pay_mode) || "~", lead: r => r.i && r.i.lead != null ? +r.i.lead : 1e9, items: r => -Object.keys(r.st.items).length, last: r => r.st.last ? -Date.parse(r.st.last) : 1e15, n90: r => -r.st.n90, spend: r => -r.st.spend30, open: r => -r.st.open.reduce((a, m) => a + (+m.total || 0), 0) }[supSort] || (r => r.n.toLowerCase());
  rows.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * supDir || a.n.localeCompare(b.n); });
  const cols = [["name", "Supplier", ""], ["terms", "Terms", "h1"], ["lead", "Days to arrive", "n h2"], ["items", "Items", "n h1"], ["last", "Last delivery", "n"], ["n90", "In 90 days", "n h1"]].concat(supMoney() ? [["spend", "Spend 30 d", "n h1"], ["open", "Open bills", "n"]] : []);
  const head = `<tr>${cols.map(([k, l, c]) => `<th class="${c}"><button class="${supSort === k ? "on" : ""}" onclick="supSortBy('${k}')">${l}${supSort === k ? ((["name", "terms", "lead"].includes(k) ? supDir : -supDir) > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}</tr>`;
  const list = rows.map(({ n, i, st }) => { const op = st.open.reduce((a, m) => a + (+m.total || 0), 0);
    return `<tr onclick="go('#/supplier/${supEnc(n)}')" tabindex="0" onkeydown="if(event.key==='Enter')go('#/supplier/${supEnc(n)}')"><td class="nm">${esc(n)}${i && i.kind && i.kind !== "supplier" ? `<span class="tag">${esc(supKind(i.kind))}</span>` : ""}${i && i.confirmed === false ? `<span class="tag" style="color:var(--warn)">to complete</span>` : ""}<div class="sub2">${i && ["in_house", "office", "logistics"].includes(i.kind) ? "not a supplier of goods" : i && i.pay_mode === "terms" ? "terms · bill" : i && i.pay_mode === "paid_now" ? "paid now" : "terms not set"}${st.n90 ? ` · ${st.n90} in 90 days` : ""}</div></td><td class="h1 st">${supPay(i)}</td><td class="n h2 num">${i && i.lead != null ? fmt(i.lead) : "—"}</td><td class="n h1 num">${Object.keys(st.items).length || "—"}</td><td class="n mut">${st.last ? esc(dayName(st.last)) : "—"}</td><td class="n h1 num">${st.n90 || "—"}</td>${supMoney() ? `<td class="n h1 num">${st.spend30 ? peso(st.spend30) : "—"}</td><td class="n num">${st.open.length ? `<b>${peso(op)}</b> <small>${st.open.length}</small>` : "—"}</td>` : ""}</tr>`; }).join("");
  return shell("Suppliers", `${names.length} suppliers`, `
    ${todo.length ? `<div class="alert warn">${todo.length} supplier${todo.length === 1 ? " was" : "s were"} added at Receive and need${todo.length === 1 ? "s" : ""} terms and delivery days: ${todo.map(r => esc(r.n)).join(", ")}.</div>` : ""}
    ${supNew ? supNewForm(false) : `<button class="btn" onclick="supNew={};render()">+ New supplier</button>`}
    <div class="itwrap"><table class="itbl"><thead>${head}</thead><tbody>${list}</tbody></table></div>`, { back: "#/order" });
}

function viewSupplier(enc) {
  const name = decodeURIComponent(enc || ""); const i = SUPPLIER_INFO[name]; if (!i) return viewSuppliers();
  const st = supStats(name);
  const edit = supEdit && supEdit.old_name === name;
  const facts = `<section class="card"><h2>Details ${i.confirmed === false ? `<span class="chip warn"><i class="dot"></i>to complete</span>` : ""}</h2><table class="t"><tbody>
    <tr><td>Pay</td><td class="n">${supPay(i)}</td></tr>
    <tr><td>Days from order to delivery</td><td class="n">${i.lead != null ? fmt(i.lead) : "—"}</td></tr>
    <tr><td>Order days</td><td class="n">${esc(i.order_days || "—")}</td></tr>
    <tr><td>Owner approves every order</td><td class="n">${i.needs_approval ? "yes" : "no"}</td></tr>
    ${i.legal_name ? `<tr><td>Legal name</td><td class="n">${esc(i.legal_name)}</td></tr>` : ""}
    ${i.kind && i.kind !== "supplier" ? `<tr><td>Type</td><td class="n">${esc(supKind(i.kind))}</td></tr>` : ""}
    ${i.terms ? `<tr><td>Terms</td><td class="n">${esc(i.terms)}</td></tr>` : ""}
    <tr><td>Phone</td><td class="n">${i.phone ? `<span class="num">${esc(i.phone)}</span>` : "—"}</td></tr>
    ${i.email ? `<tr><td>Email</td><td class="n">${esc(i.email)}</td></tr>` : ""}
    ${i.website ? `<tr><td>Website</td><td class="n">${esc(i.website)}</td></tr>` : ""}
    <tr><td>Address</td><td class="n">${esc(i.address || "—")}</td></tr>
    <tr><td>What we buy</td><td class="n">${esc(i.offers || "—")}</td></tr>
    ${i.notes ? `<tr><td>Notes</td><td class="n">${esc(i.notes)}</td></tr>` : ""}
    ${i.added_by ? `<tr><td>Added by</td><td class="n">${esc(i.added_by)}</td></tr>` : ""}
    ${i.sources ? `<tr><td>Sources</td><td class="n tiny mut">${esc(i.sources)}</td></tr>` : ""}</tbody></table>
    ${supOffice() && !edit ? `<button class="btn" style="margin-top:10px" onclick="supEdit=Object.assign({old_name:${esc(JSON.stringify(name))}},{name:${esc(JSON.stringify(name))},phone:${esc(JSON.stringify(i.phone || ""))},offers:${esc(JSON.stringify(i.offers || ""))},notes:${esc(JSON.stringify(i.notes || ""))},pay_mode:${esc(JSON.stringify(i.pay_mode || ""))},lead:${i.lead == null ? "''" : +i.lead},order_days:${esc(JSON.stringify(i.order_days || ""))},needs_approval:${!!i.needs_approval},confirmed:true});render()">Edit details</button>` : ""}</section>`;
  const form = edit ? `<section class="card" style="display:grid;gap:8px"><h2>Edit ${esc(name)}</h2>
    <label class="field"><span>Name</span><input class="in" id="supe-name" value="${esc(supEdit.name)}" oninput="supEdit.name=this.value"></label>
    <label class="field"><span>Phone</span><input class="in" id="supe-phone" inputmode="tel" value="${esc(supEdit.phone)}" oninput="supEdit.phone=this.value"></label>
    <label class="field"><span>What they sell</span><input class="in" id="supe-offers" value="${esc(supEdit.offers)}" oninput="supEdit.offers=this.value"></label>
    <div class="field"><span>Pay</span><div class="seg"><button class="btn ${supEdit.pay_mode === "terms" ? "on" : ""}" onclick="supEdit.pay_mode='terms';render()">Terms (bill)</button><button class="btn ${supEdit.pay_mode === "paid_now" ? "on" : ""}" onclick="supEdit.pay_mode='paid_now';render()">Paid now</button></div></div>
    <label class="field"><span>Days from order to delivery</span><input class="in num" id="supe-lead" inputmode="decimal" value="${esc(supEdit.lead)}" oninput="supEdit.lead=this.value"></label>
    <label class="field"><span>Order days (e.g. daily, or Mon and Thu)</span><input class="in" id="supe-days" value="${esc(supEdit.order_days)}" oninput="supEdit.order_days=this.value"></label>
    ${role() === "master" ? `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="supe-appr" ${supEdit.needs_approval ? "checked" : ""} onchange="supEdit.needs_approval=this.checked"> Owner approves every order</label>` : ""}
    <label class="field"><span>Notes</span><input class="in" id="supe-notes" value="${esc(supEdit.notes)}" oninput="supEdit.notes=this.value"></label>
    <div style="display:flex;gap:8px"><button class="btn primary" style="flex:1" onclick="supSaveEdit()">Save</button><button class="btn ghost" onclick="supEdit=null;render()">Cancel</button></div></section>` : "";
  const itemRows = Object.keys(st.items).map(id => { const it = Store.item(id); if (!it) return ""; const x = st.items[id]; const pl = supMoney() ? supLatestPrice(id, name) : null;
    return `<button class="row tap" onclick="go('#/item/${id}')"><div class="main"><div class="name">${esc(it.name)}</div><div class="meta">${x.n ? `${x.n} deliver${x.n === 1 ? "y" : "ies"} · last ${esc(dayName(x.last))}` : "no delivery in the app yet"}${pl ? ` · ${esc(pl.txt)}` : ""}</div></div><span class="chev">${ic("chevron-right")}</span></button>`; }).join("");
  const months = Object.keys(st.byMonth).sort().reverse();
  const money = supMoney() ? `<section class="card"><h2>Money</h2><div class="grid2">${tile("Spent, 30 days", peso(st.spend30), "", "")}${tile("Open bills", st.open.length ? peso(st.open.reduce((a, m) => a + (+m.total || 0), 0)) : "none", st.open.length ? `${st.open.length} waiting for their run` : "", "")}</div>
    ${months.length ? skTable(["Month", "Spent"], months.map(m => [esc(m), peso(st.byMonth[m])]), true) : `<div class="mut small" style="margin-top:6px">Nothing recorded in the app yet.</div>`}</section>` : "";
  const deliveries = `<section class="card"><h2>Deliveries <span class="tiny mut">${st.recs.length} in the app</span></h2>
    <div class="small">${st.received.length} order${st.received.length === 1 ? "" : "s"} received${st.received.length ? `, ${st.short.length} came short` : ""}.</div>
    ${st.recs.length ? `<div class="list" style="margin-top:8px">${st.recs.slice(0, 8).map(r => `<div class="row"><div class="main"><div class="name">${esc(dayName(r.day))}${r.invoice ? ` · ${esc(r.invoice)}` : ""}</div><div class="meta">${r.lines.map(l => `${fmt(l.qty)} ${esc((Store.item(l.item) || {}).unit || "")} ${esc((Store.item(l.item) || { name: l.item }).name)}`).join(" · ")}</div></div></div>`).join("")}</div>` : ""}</section>`;
  /* v0.59.0: from the supplier straight to its bills that still wait for the check */
  const tc = typeof billsOK === "function" && billsOK() && typeof bpToCheck === "function" ? bpToCheck().filter(b => (b.supplier || "") === name) : [];
  if (typeof billsOK === "function" && billsOK() && typeof bpLoad === "function" && !BP.all) setTimeout(() => bpLoad(), 0);
  const toCheckCard = tc.length ? `<div class="alert warn" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><span><b>${tc.length} bill${tc.length === 1 ? "" : "s"} to check</b> · ${peso(tc.reduce((a, b) => a + (+b.total || 0), 0))}</span><button class="btn primary sm" onclick="BP.sup=${esc(JSON.stringify(name))};BP.store='all';bpRange='check';go('#/bills')">Check them</button></div>` : "";
  const office = typeof billsOK === "function" && billsOK();   /* v0.61.0: the office sees every store's transactions with this supplier; a store login keeps its own deliveries */
  return shell(name, i.offers || "supplier", `${toCheckCard}${office ? slCard(name) : ""}${facts}${form}${salCard(name)}${typeof grpDeliversCard === "function" ? grpDeliversCard(name) : ""}${office ? "" : money}<section class="card"><h2>What we buy <span class="tiny mut">${Object.keys(st.items).length}</span></h2>${itemRows ? `<div class="list">${itemRows}</div>` : `<div class="mut small">No items linked yet.</div>`}</section>${office ? "" : deliveries}${office && typeof exSheet === "function" ? exSheet() : ""}`, { back: "#/suppliers" });
}
function supSaveEdit() {
  const e = supEdit; if (!e || (e.name || "").trim().length < 2) return toast("Name required.");
  const lead = e.lead === "" || e.lead == null ? null : parseFloat(e.lead);
  supQueue("supplier", { old_name: e.old_name, name: e.name.trim(), phone: e.phone || null, offers: e.offers || null, notes: e.notes || null, pay_mode: e.pay_mode || null, lead, order_days: e.order_days || null, needs_approval: !!e.needs_approval, confirmed: true });
  const info = Object.assign({}, SUPPLIER_INFO[e.old_name], { name: e.name.trim(), phone: e.phone, offers: e.offers, notes: e.notes, pay_mode: e.pay_mode || null, lead, order_days: e.order_days, needs_approval: !!e.needs_approval, confirmed: true });
  if (e.name.trim() !== e.old_name) { delete SUPPLIER_INFO[e.old_name]; const k = SUPPLIERS.indexOf(e.old_name); if (k >= 0) SUPPLIERS[k] = e.name.trim(); }
  SUPPLIER_INFO[e.name.trim()] = info; supEdit = null; toast("Saved."); go("#/supplier/" + supEnc(e.name.trim()));
}

/* ---------- STORES & PLACES ---------- */
function viewStores() {
  if (!supOffice()) return shell("Stores", "", `<div class="alert info">For the office and the owners.</div>`, { back: "#/more" });
  const locs = S.locations || [];
  const f = locNew || {};
  const form = locNew ? `<section class="card" style="display:grid;gap:8px"><h2>New store or place</h2>
    <label class="field"><span>Short code (2 to 8 letters, e.g. SP)</span><input class="in" id="loc-code" value="${esc(f.code || "")}" oninput="locNew.code=this.value.toUpperCase()"></label>
    <label class="field"><span>Name</span><input class="in" id="loc-name" value="${esc(f.name || "")}" oninput="locNew.name=this.value"></label>
    <div class="seg">${[["store", "Store"], ["office", "Office"], ["other", "Other place"]].map(([k, l]) => `<button class="btn ${(f.kind || "store") === k ? "on" : ""}" onclick="locNew.kind='${k}';render()">${l}</button>`).join("")}</div>
    <div style="display:flex;gap:8px"><button class="btn primary" style="flex:1" onclick="locSave()">Save</button><button class="btn ghost" onclick="locNew=null;render()">Cancel</button></div></section>` : `<button class="btn" onclick="locNew={kind:'store'};render()">+ New store or place</button>`;
  return shell("Stores & places", `${locs.length} places`, `<div class="alert info">Places that send or receive stock: stores, the office, a freezer kept somewhere else.</div>${form}
    <section class="card"><div class="list">${locs.map(l => `<div class="row"><div class="main"><div class="name">${esc(l.name)}</div><div class="meta">${esc(l.code)} · ${esc(l.kind)}</div></div></div>`).join("")}</div></section>`, { back: "#/settings" });
}
function locSave() {
  const c = (locNew.code || "").trim().toUpperCase(), n = (locNew.name || "").trim();
  if (!/^[A-Z0-9]{2,8}$/.test(c)) return toast("Code: 2 to 8 letters or digits.");
  if (n.length < 2) return toast("Name required.");
  supQueue("location", { code: c, name: n, kind: locNew.kind || "store" });
  S.locations = (S.locations || []).filter(l => l.code !== c).concat([{ code: c, name: n, kind: locNew.kind || "store" }]); locNew = null; save(); toast("Saved."); render();
}

/* ---------- PRICES PER KG / L (item card, office and owners) ---------- */
function supUnit(it) { const b = it && it.base; return b === "g" ? { f: 1000, u: "kg" } : b === "ml" ? { f: 1000, u: "L" } : { f: 1, u: b || "pc" }; }
function supPrices(id) { return (PRICES || []).filter(p => p.item === id).map(p => ({ day: p.day, sup: p.supplier, p: +p.p, q: p.q == null ? null : +p.q, src: p.src })).sort((a, b) => a.day < b.day ? -1 : 1); }
function supLatestPrice(id, supplier) {
  const it = Store.item(id); const U = supUnit(it); const ps = supPrices(id).filter(p => !supplier || (p.sup || "").toLowerCase().startsWith(supplier.toLowerCase().split(" ")[0]));
  const l = ps[ps.length - 1]; return l ? { v: l.p * U.f, txt: `${skP(l.p * U.f)} per ${U.u} on ${dayName(l.day)}` } : null;
}
function skPriceUnitSection(it) {
  if (!supMoney()) return "";
  const U = supUnit(it); const ps = supPrices(it.id); if (!ps.length) return `<section class="card"><h2>Price per ${esc(U.u)}</h2><div class="mut small">No price with a weight or volume yet. It fills in as deliveries are received with a price.</div></section>`;
  const avg = d => { const s = ps.filter(p => p.day >= addDays(today(), -d)); if (!s.length) return null; const w = s.reduce((a, p) => a + (p.q || 1), 0); return s.reduce((a, p) => a + p.p * (p.q || 1), 0) / w * U.f; };
  const last = ps[ps.length - 1], first = ps[0]; const ch = first.p ? (last.p - first.p) / first.p : 0;
  const a30 = avg(30), a90 = avg(90);
  const bySup = {}; ps.forEach(p => { (bySup[p.sup || "—"] = bySup[p.sup || "—"] || []).push(p.p * U.f); });
  return `<section class="card"><h2>Price per ${esc(U.u)} <span class="tiny mut">${ps.length} price${ps.length === 1 ? "" : "s"} since ${esc(dayName(first.day))}</span></h2>
    <div class="grid2">${tile("Latest", skP(last.p * U.f), `${esc(dayName(last.day))} · ${esc(last.sup || "")}`, "")}${tile("Since the first price", `${ch >= 0 ? "+" : "−"}${Math.round(Math.abs(ch) * 100)}%`, `${skP(first.p * U.f)} → ${skP(last.p * U.f)}`, "")}
      ${tile("Average, 30 days", a30 != null ? skP(a30) : "—", "weighted by quantity", "")}${tile("Average, 90 days", a90 != null ? skP(a90) : "—", "weighted by quantity", "")}</div>
    ${ps.length >= 2 ? skLineChart(ps.map(p => ({ x: p.day, y: p.p * U.f, sup: p.sup })), U.u) : ""}
    ${Object.keys(bySup).length > 1 ? `<div class="small" style="margin-top:6px">By supplier: ${Object.keys(bySup).map(s => `${esc(s)} ${skP(bySup[s].reduce((a, v) => a + v, 0) / bySup[s].length)}`).join(" · ")}</div>` : ""}
    ${skTable(["Day", `Price per ${U.u}`, "Supplier", "From"], ps.slice().reverse().map(p => [esc(dayName(p.day)), skP(p.p * U.f), esc(p.sup || ""), p.src === "app" ? "app" : "September books"]))}</section>`;
}

/* ---------- v0.23.2 (migration 041, Stefan 16 Nov: "Hannah needs to be able to edit items/suppliers"): add and edit items, other names of a supplier ----------
   Owners and the Admin officer. Items save through os_save_item (one store: the one recorded into); the catalogue reloads after each save.
   Other names (supplier_alias) are the long names on the expense sheets and invoices that mean this supplier. Online only. */
const itEditOK = () => role() === "master" || (typeof officerLogin === "function" && officerLogin());
const IT_CATS = ["Vegetable & fruit", "Meat & fish", "Cheese", "Dairy & eggs", "Ice cream", "Dry & baking", "Canned & jar", "Sauce & oil", "Drink", "Packaging", "Cleaning", "Tools & equipment", "Gas", "Prep (made here)"];
/* v0.24 (Stefan, 16 Nov: "We need to be able to measure everything"; migration 047): three plain questions.
   Measured in (g, ml, pc — what recipes and usage use) · Counted as (the container on the shelf) and what one holds · Bought as and how many. */
const IT_MEASURE = [["g", "grams (g)"], ["ml", "millilitres (ml)"], ["pc", "pieces (pc) — also slices"]];
const IT_COUNT = ["pack", "carton", "btl", "can", "jar", "pail", "bag", "tub", "gal", "sack", "tank", "roll", "pad", "block", "tray", "jug", "container"];   /* v0.31: no "box": count the sealed pack inside it, a supplier can change what a box holds (Stefan, 2026-11-26) */
const IT_BUY = ["case", "box", "bundle", "sack", "pack", "tray", "carton"];
const IT_EXP_CATS = ["Drink", "Canned & jar", "Sauce & oil", "Dry & baking", "Dairy & eggs", "Cheese", "Ice cream"];
let itSheet = null, itBusy = false, itAfterSave = null;   /* v0.27.3: the recipe editor opens this sheet and takes the new item back */
function itNewBtn() { return itEditOK() ? `<div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="btn sm" onclick="itOpen(null)">+ New item</button></div>${itSheetHTML()}` : ""; }
function itEditBtn(it) { return itEditOK() ? `<div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="btn sm" onclick="itOpen('${esc(it.id)}')">Edit item</button></div>${itSheetHTML()}` : ""; }
function itOpen(id, preName) {
  itAfterSave = null; const it = id ? Store.item(id) : null;
  const packed = it && it.unit && it.base && it.unit !== it.base;
  itSheet = it ? { code: it.id, name: it.name, category: IT_CATS.find(c => c.toLowerCase() === it.cat) || it.cat, place: it.place || "", unit: ["g", "ml", "pc"].includes(it.base) ? it.base : "pc",
      pack_unit: packed ? it.unit : "", pack_qty: packed && it.per ? it.per : "", case_unit: it.buyUnit || it.packUnit || "", case_qty: it.buyQty || it.pack || "",   /* v0.32: the buy unit lives in buyUnit/buyQty since v0.31; reading only packUnit dropped it on every edit */
      packs: (it.packs || []).map(a => ({ unit: a.unit, qty: a.per })),
      par: it.par == null ? "" : it.par, supplier: it.supplier || "", brand: it.brand || "", nightly: !!it.nightly, active: true, expiry: !!it.expiry }
    : { code: null, name: preName || "", category: "", place: "", unit: "g", pack_unit: "", pack_qty: "", case_unit: "", case_qty: "", packs: [], par: "", supplier: "", brand: "", nightly: false, active: true, expiry: null };
  render();
}
function itRead() {   /* keep what was typed when the sheet redraws */
  const v = id => { const e = document.getElementById(id); return e ? (e.type === "checkbox" ? e.checked : e.value) : undefined; };
  const map = { "it-name": "name", "it-cat": "category", "it-place": "place", "it-unit": "unit", "it-sup": "supplier", "it-pu": "pack_unit", "it-pq": "pack_qty", "it-cu": "case_unit", "it-cq": "case_qty", "it-par": "par", "it-brand": "brand", "it-night": "nightly" };
  Object.keys(map).forEach(k => { const x = v(k); if (x !== undefined) itSheet[map[k]] = x; });
  (itSheet.packs || []).forEach((a, i) => { const u = v("it-apu-" + i), q = v("it-apq-" + i); if (u !== undefined) a.unit = u; if (q !== undefined) a.qty = q; });
}
function itPackAdd() { itRead(); itSheet.packs = (itSheet.packs || []).concat({ unit: "", qty: "" }); render(); }
function itPackDel(i) { itRead(); itSheet.packs.splice(i, 1); render(); }
function itSheetHTML() {
  if (!itSheet) return "";
  const s = itSheet, opt = (list, v) => list.map(x => Array.isArray(x) ? `<option value="${x[0]}" ${x[0] === v ? "selected" : ""}>${esc(x[1])}</option>` : `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("");
  const sel = (id, lab, list, v, blank, re) => `<div class="field"><label for="${id}">${lab}</label><select class="in" id="${id}" ${re ? 'onchange="itRead();render()"' : ""}>${blank ? `<option value="">${blank}</option>` : ""}${opt(list, v)}</select></div>`;
  const inp = (id, lab, v, extra = "") => `<div class="field"><label for="${id}">${lab}</label><input class="in" id="${id}" value="${esc(v == null ? "" : v)}" ${extra}></div>`;
  const cnt = s.pack_unit || s.unit, exp = s.expiry == null ? IT_EXP_CATS.includes(s.category) : !!s.expiry;
  const step = (n, t, sub) => `<div style="grid-column:1/-1;margin:10px 0 2px"><b>${n}. ${t}</b>${sub ? ` <span class="tiny mut">${sub}</span>` : ""}</div>`;
  return `<div class="sheet-bg" onclick="if(event.target===this){itSheet=null;render()}"><div class="sheet" style="max-height:90vh;overflow:auto">
    <h2>${s.code ? "Edit item" : "New item"}</h2><div class="tiny mut" style="margin-bottom:10px">${esc(typeof skStoreName === "function" ? skStoreName() : curStore())}${s.code ? ` · code ${esc(s.code)}` : " · the code is made from the name"}</div>
    ${inp("it-name", "Name", s.name)}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">${sel("it-cat", "Category", IT_CATS, s.category, "Pick one", true)}<div class="field"><label for="it-place">Place</label><select class="in" id="it-place"><option value="">No place yet</option>${PLACES.map(p => `<option value="${esc(p.id)}" ${p.id === s.place || p.name === s.place ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
    ${step(1, "Measured in", "what recipes and usage count")}${sel("it-unit", "Unit", IT_MEASURE, s.unit, "", true)}<div></div>
    ${step(2, "Counted as", "what sits on the shelf")}${sel("it-pu", "Container", IT_COUNT, s.pack_unit, "No container: count " + (s.unit === "pc" ? "pieces" : s.unit), true)}${s.pack_unit ? inp("it-pq", `One ${esc(s.pack_unit)} holds (${esc(s.unit)})`, s.pack_qty, 'inputmode="decimal" placeholder="from the label"') : "<div></div>"}
    ${s.pack_unit ? `<div style="grid-column:1/-1;margin:2px 0 6px"><div class="tiny mut" style="margin-bottom:6px">The same item in another pack size? It is counted and received on this one item. Example: Nutella, 3 kg pail and 900 g jar.</div>
      ${(s.packs || []).map((a, i) => `<div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end;margin-bottom:6px"><div class="field" style="margin:0"><label for="it-apu-${i}">Other pack</label><select class="in" id="it-apu-${i}" onchange="itRead();render()"><option value="">Pick one</option>${opt(IT_COUNT, a.unit)}</select></div>
        <div class="field" style="margin:0"><label for="it-apq-${i}">One holds (${esc(s.unit)})</label><input class="in" id="it-apq-${i}" inputmode="decimal" placeholder="from the label" value="${esc(a.qty == null ? "" : a.qty)}"></div>
        <button class="btn ghost danger" onclick="itPackDel(${i})" aria-label="Remove this pack size">${ic("x-close")}</button></div>`).join("")}
      <button class="chip" onclick="itPackAdd()">+ Another pack size</button></div>` : ""}
    ${step(3, "Bought as", "optional")}${sel("it-cu", "Buy unit", IT_BUY, s.case_unit, "Same as counted", true)}${s.case_unit ? inp("it-cq", `One ${esc(s.case_unit)} holds (${esc(cnt)})`, s.case_qty, 'inputmode="decimal"') : "<div></div>"}
    ${step(4, "Stock rules", "")}${inp("it-par", `Fill up to (${esc(cnt)})`, s.par, 'inputmode="decimal"')}${sel("it-sup", "Main supplier", SUPPLIERS.slice().sort(), s.supplier, "None")}${inp("it-brand", "Brand", s.brand)}<div></div></div>
    <label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" id="it-exp" ${exp ? "checked" : ""} onchange="itSheet.expiry=this.checked" style="width:20px;height:20px"> Track expiry dates <span class="tiny mut">(asked when a delivery is received)</span></label>
    <label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" id="it-night" ${s.nightly ? "checked" : ""} style="width:20px;height:20px"> Counted every night</label>
    ${s.code ? `<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" id="it-active" checked style="width:20px;height:20px"> Still in use</label>
      <button class="btn ghost danger full" onclick="itRemove()">${s.sure ? "Yes, remove it from this store" : "Remove this item"}</button><div class="tiny mut" style="margin-top:4px">It leaves the stock list, the count and the order list of this store. Old counts and deliveries stay.</div>` : ""}
    <div class="tiny mut" style="margin-top:6px">Example: olives — measured in g, counted as can, one can holds 3,000 g, bought as case of 6.</div>
    <div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" style="flex:1" onclick="itSave()" ${itBusy ? "disabled" : ""}>${itBusy ? "Saving…" : "Save"}</button><button class="btn ghost" onclick="itSheet=null;render()">Close</button></div></div></div>`;
}
function itRemove() { if (!itSheet.sure) { itRead(); itSheet.sure = true; return render(); } const e = document.getElementById("it-active"); if (e) e.checked = false; itSave(); }   /* v0.48: the same as unticking "Still in use", as a button */
async function itSave() {
  itRead();
  const v = id => { const e = document.getElementById(id); return e ? (e.type === "checkbox" ? e.checked : e.value.trim()) : ""; };
  const num = x => { const t = String(x == null ? "" : x).replace(/,/g, "").trim(); return t === "" ? null : +t; };
  const s = itSheet, pu = s.pack_unit || "", pq = num(s.pack_qty), cu = s.case_unit || "", cq = num(s.case_qty), par = num(s.par), placeId = s.place;
  if (String(s.name || "").trim().length < 2) return toast("Name required.");
  if (!s.category) return toast("Pick a category.");
  if (pq != null && !(pq > 0)) return toast("What one " + pu + " holds: a number above 0.");
  if (cu && !(cq > 0)) return toast("How many " + (pu || s.unit) + " are in one " + cu + "?");
  if (par != null && !(par >= 0)) return toast("Fill up to: a number.");
  const packs = pu ? (s.packs || []).map(a => ({ unit: String(a.unit || "").trim(), qty: num(a.qty) })).filter(a => a.unit || a.qty != null) : [];   /* v0.32: other pack sizes of the same item */
  if (packs.length && !(pq > 0)) return toast("First write what one " + pu + " holds.");
  if (packs.some(a => !a.unit || !(a.qty > 0))) return toast("Other pack size: pick the pack and write what one holds.");
  if (packs.some((a, i) => (a.unit === pu && a.qty === pq) || packs.findIndex(b => b.unit === a.unit && b.qty === a.qty) !== i)) return toast("That pack size is on the item twice.");
  const exp = document.getElementById("it-exp") ? document.getElementById("it-exp").checked : !!s.expiry;
  const p = { store: curStore(), code: s.code, name: String(s.name).trim(), category: s.category, place: ((PLACES.find(x => x.id === placeId) || {}).name) || placeId, unit: s.unit, pack_unit: pu || null, pack_qty: pu ? pq : null,
    case_unit: cu || null, case_qty: cu ? cq : null, packs, par: par == null ? null : pu && pq ? par * pq : par, supplier: s.supplier || null, brand: String(s.brand || "").trim() || null, nightly: !!s.nightly,
    track_expiry: exp, active: s.code ? v("it-active") : true };
  itBusy = true; render();
  let code = p.code;
  if (window.OS_LOADED && window.OS_LOADED.dev || typeof sb === "undefined") {   /* dev page: in memory only */
    code = code || p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const it = Store.item(code) || (ITEMS.push({ id: code }), ITEMS[ITEMS.length - 1]);
    Object.assign(it, { name: p.name, cat: p.category.toLowerCase(), place: placeId, base: p.unit, unit: pu || p.unit, per: pu ? pq : 1, sizeUnknown: !!pu && pq == null, packUnit: undefined, pack: undefined, buyUnit: cu || undefined, buyQty: cu ? cq : undefined, packs: packs.map(a => ({ unit: a.unit, per: a.qty })), par: par, supplier: p.supplier || undefined, brand: p.brand, nightly: p.nightly, expiry: exp });
  } else {
    const r = await sb.rpc("os_save_item", { p }); if (r.error) { itBusy = false; toast("Not saved: " + r.error.message); return render(); }
    code = r.data.code;
    const L = await loadRecords(); if (!L.error) { window.OS_LOADED = L.data; dbCatalogue(L.data); }
  }
  if (itAfterSave) { const f = itAfterSave; itAfterSave = null; itBusy = false; itSheet = null; toast("Item saved and added."); return f(code); }
  itBusy = false; itSheet = null; toast("Item saved."); go(p.active === false ? "#/items" : "#/item/" + encodeURIComponent(code));
}

/* other names of a supplier (supplier_alias) */
const SAL = { name: null, rows: null, busy: false };
async function salLoad(name) {
  if (SAL.name === name && SAL.rows) return; SAL.name = name; SAL.rows = null;
  if (typeof sb === "undefined" || (window.OS_LOADED && window.OS_LOADED.dev)) { SAL.rows = []; return render(); }
  const s = await sb.from("supplier").select("id").eq("name", name).maybeSingle(); if (s.error || !s.data) { SAL.rows = []; return render(); }
  SAL.id = s.data.id; const a = await sb.from("supplier_alias").select("alias").eq("supplier_id", SAL.id).order("alias"); SAL.rows = (a.data || []).map(x => x.alias); render();
}
function salCard(name) {
  if (!itEditOK()) return ""; salLoad(name);
  const rows = SAL.name === name && SAL.rows;
  return `<section class="card"><h2>Other names <span class="tiny mut">how this supplier is written on sheets and invoices</span></h2>
    ${!rows ? `<div class="mut small">Loading…</div>` : rows.length ? `<div class="list">${rows.map(a => `<div class="row"><div class="main"><div class="name" style="font-weight:500">${esc(a)}</div></div><button class="btn ghost sm" onclick="salDel(${esc(JSON.stringify(a))})">Remove</button></div>`).join("")}</div>` : `<div class="mut small">None yet.</div>`}
    <div style="display:flex;gap:8px;margin-top:8px"><input class="in" id="sal-new" placeholder="e.g. the name on their receipt"><button class="btn" onclick="salAdd()">Add</button></div></section>`;
}
async function salAdd() {
  const t = (document.getElementById("sal-new").value || "").trim(); if (t.length < 2) return toast("Type the other name.");
  if (typeof sb !== "undefined" && SAL.id) { const r = await sb.from("supplier_alias").insert({ alias: t, supplier_id: SAL.id }); if (r.error) return toast("Not saved: " + r.error.message); }
  SAL.rows = (SAL.rows || []).concat(t).sort(); toast("Added."); render();
}
async function salDel(a) {
  if (typeof sb !== "undefined" && SAL.id) { const r = await sb.from("supplier_alias").delete().eq("alias", a).eq("supplier_id", SAL.id); if (r.error) return toast("Not removed: " + r.error.message); }
  SAL.rows = (SAL.rows || []).filter(x => x !== a); render();
}


/* ============ v0.61.0 (2026-12-16, migration 087; Stefan: "if you click on the supplier ... you should see the last delivery they did,
   the last bill they produce, or expenses", as in Zoho Books) ============
   Transactions on the supplier page: every delivery, bill and paid expense of this supplier in every store, last 12 months, newest first.
   A paid expense opens its edit sheet (office); a bill goes to Bills for this supplier. A store login does not get this (own store only). */
const SL = { data: {}, loading: {}, tab: "all", store: "all", show: 30, name: null };
const slDev = () => typeof sb === "undefined" || !sb.rpc || (window.OS_LOADED && window.OS_LOADED.dev);
async function slLoad(name, force) {
  const d = SL.data[name]; if (SL.loading[name] || (!force && d && Date.now() - d.at < 120e3)) return;
  SL.loading[name] = true; let out;
  if (slDev()) {   /* the test page: the sample receipts of the store it shows */
    const lc = name.toLowerCase(), rows = (MONEY || []).filter(m => (m.supplier || "").toLowerCase() === lc).map(m => ({ ref: m.id, store: curStore(), day: m.day, kind: m.kind, mode: m.mode === "bill" ? "bill" : "paid_now",
      total: +m.total || 0, invoice: m.invoice || null, what: m.lines || "", n: m.kind === "other" ? 0 : 1, pot: m.source || null, account: m.account || null, checked_on: m.checked_on || null, check_note: m.check_note || null, released_on: m.released_on || null, paid_on: m.paid_on || null }))
      .sort((x, y) => x.day < y.day ? 1 : -1);
    const open = rows.filter(r => r.mode === "bill" && !r.paid_on), mx = L => L.length ? L.map(r => r.day).sort().pop() : null;
    out = { rows, count: rows.length, last_delivery: mx(rows.filter(r => r.n > 0)), last_bill: mx(rows.filter(r => r.mode === "bill")), open_n: open.length, open_total: open.reduce((a, r) => a + r.total, 0), total: rows.reduce((a, r) => a + r.total, 0) };
  } else { try { const r = await sb.rpc("os_supplier_ledger", { p_supplier: name, p_days: 365 }); out = r.error ? { err: r.error.message || String(r.error) } : r.data; } catch (x) { out = { err: x.message || String(x) }; } }
  SL.loading[name] = false; SL.data[name] = Object.assign({ at: Date.now() }, out);
  if (decodeURIComponent((location.hash || "").replace(/^#\/supplier\//, "")) === name) render();
}
function slCard(name) {
  if (SL.name !== name) { SL.name = name; SL.tab = "all"; SL.store = "all"; SL.show = 30; }
  slLoad(name); const D = SL.data[name];
  if (!D) return `<section class="card"><h2>Transactions</h2><div class="mut small">Loading…</div></section>`;
  if (D.err) return `<section class="card"><h2>Transactions</h2><div class="alert warn">Not loaded: ${esc(D.err)}</div></section>`;
  const rows = D.rows || [], money = typeof moneyOK === "function" && moneyOK(), sn = k => typeof fdStoreName === "function" ? fdStoreName(k) : k, pn = k => typeof fdPotName === "function" ? fdPotName(k) : (k || "");
  const stores = [...new Set(rows.map(r => r.store))].sort();
  const is = { all: () => true, delivery: r => +r.n > 0, bill: r => r.mode === "bill", expense: r => r.mode !== "bill" };
  const inStore = rows.filter(r => SL.store === "all" || r.store === SL.store), list = inStore.filter(is[SL.tab]);
  const status = r => r.mode !== "bill" ? `<span class="tiny mut">paid${r.pot ? " · " + esc(pn(r.pot)) : ""}</span>`
    : r.paid_on ? chip("ok", "paid " + dayName(String(r.paid_on).slice(0, 10))) : r.released_on ? chip("info", "released") : r.checked_on ? chip("info", "checked") : r.check_note ? chip("bad", "does not match") : chip("warn", "to check");
  const type = r => r.mode === "bill" ? "Bill" : +r.n > 0 ? "Delivery, paid" : "Expense";
  const tap = r => r.mode === "bill" ? `onclick="BP.sup=${esc(JSON.stringify(name))};BP.store='${esc(r.store)}';go('#/bills')" title="Open in Bills"` : money && r.ref && typeof exOpen === "function" ? `onclick="exOpen('${esc(r.ref)}')" title="Edit this expense"` : "";
  const d = x => x ? esc(dayName(String(x).slice(0, 10))) : "—";
  return `<section class="card"><h2>Transactions <span class="tiny mut">${D.count} · last 12 months · every store</span></h2>
    <div class="grid2">${tile("Last delivery", d(D.last_delivery), "", "")}${tile("Last bill", d(D.last_bill), "", "")}${tile("Open bills", +D.open_n ? peso(+D.open_total) : "none", +D.open_n ? D.open_n + " not paid yet" : "", "")}${tile("Bought, 12 months", peso(+D.total), "", "")}</div>
    <div class="fbar" style="margin-top:10px"><div class="ftabs">${[["all", "All"], ["delivery", "Deliveries"], ["bill", "Bills"], ["expense", "Expenses"]].map(([k, l]) => `<button class="${SL.tab === k ? "on" : ""}" onclick="SL.tab='${k}';SL.show=30;render()">${l} <span class="tiny mut">${inStore.filter(is[k]).length}</span></button>`).join("")}</div>
      ${stores.length > 1 ? `<select class="in" aria-label="Store" style="width:auto;min-height:36px" onchange="SL.store=this.value;SL.show=30;render()"><option value="all">All stores</option>${stores.map(k => `<option value="${esc(k)}" ${SL.store === k ? "selected" : ""}>${esc(sn(k))}</option>`).join("")}</select>` : ""}</div>
    ${list.length ? `<div class="fd-scroll"><table class="fd-tbl sltbl"><thead><tr><th>Day</th><th>What</th><th class="n">Amount</th></tr></thead><tbody>${list.slice(0, SL.show).map(r => `<tr ${tap(r) ? 'class="extap" ' + tap(r) : ""}><td class="mut">${d(r.day)}</td>
      <td><b>${type(r)}</b>${r.invoice ? ` <span class="mut">no. ${esc(r.invoice)}</span>` : ""} <span class="tiny mut">· ${esc(sn(r.store))}</span><div class="tiny mut slwhat">${esc(r.what || "")}</div></td>
      <td class="n"><b>${peso(+r.total || 0)}</b><div>${status(r)}</div></td></tr>`).join("")}</tbody></table></div>
      ${list.length > SL.show ? `<button class="btn full" style="margin-top:8px" onclick="SL.show+=50;render()">Show more (${list.length - SL.show} left)</button>` : ""}
      <div class="tiny mut" style="margin-top:6px">Total shown: ${peso(list.reduce((a, r) => a + (+r.total || 0), 0))}. Tap a bill to open it in Bills${money ? "; tap a paid line to correct it" : ""}.</div>`
      : `<div class="mut small">Nothing here${rows.length ? " for this choice" : " in the last 12 months"}.</div>`}</section>`;
}
