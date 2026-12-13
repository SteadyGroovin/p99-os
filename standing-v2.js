/* standing-v2.js — daily deliveries that come without an order. v0.51, 2026-12-13, migration 078.
   Why: ice (Frost 'N Cone), mango (Gemsweet) and Burger Kong's black buns (The Lemon Cafe) come every day without an order (Hannah's answer
   on Questions card standing-daily). The app saw them as deliveries without an order, a missed one was not seen, and Order / Buy listed
   them as "order now" every day. Stefan, 13 Dec: "Yes, build it".
   What it does:
     #/daily       today per store: came ✓, photo only, not in yet; the lines themselves (amount, days, pause, stop).
                   The admin officer and the owners change them; a store lead sees the own store and tells Hannah.
     Receive       a chip "Daily delivery" for the supplier fills the lines, like an open order (stdReceiveHTML, called in stock-v2.js).
     Order / Buy   an item with a daily delivery is not "order now"; it shows under "Comes every day" with "running low" when the counts say so.
   Data: os_standing(p_day) (lines + what came that day; RLS decides), os_standing_save(p). No order is created each day. */
const STD = { state: "", day: null, at: 0, lines: [], err: null, add: null, items: {}, busy: false };
const STD_DAYS = [[1, "Mo"], [2, "Tu"], [3, "We"], [4, "Th"], [5, "Fr"], [6, "Sa"], [7, "Su"]];
const stdLive = () => typeof sb !== "undefined" && !(window.OS_LOADED && window.OS_LOADED.dev);   /* the dev page has no item table: the add form uses ITEMS there */
const stdCanEdit = () => ["master", "officer"].includes(role());
const stdStoreName = c => typeof buyName === "function" ? buyName(c) : c;
const stdN = v => fmt(Math.round(+v * 100) / 100);

async function stdLoad(force) {
  if (STD.state === "loading" || typeof sb === "undefined" || !sb.rpc) return;
  if (!force && STD.state === "ok" && STD.day === today() && Date.now() - STD.at < 5 * 60e3) return;
  STD.state = "loading";
  const r = await sb.rpc("os_standing", { p_day: today() });
  if (r.error || !r.data) { STD.state = "err"; STD.err = r.error ? r.error.message : "no answer"; }
  else { STD.lines = (r.data.lines || []).map(l => Object.assign(l, { qty: +l.qty, came: l.came == null ? null : +l.came })); STD.day = r.data.day || today(); STD.state = "ok"; STD.err = null; STD.at = Date.now(); }
  const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if (!typing && /^#\/(daily|order|buy|receive)?$/.test(location.hash || "") ) render();
}
/* an active daily line for this store and item (paused counts: it comes again soon, so it is still not "order now") */
function stdHas(store, code) { return STD.lines.find(l => l.store === store && l.code === code && l.active); }
const stdDue = store => STD.lines.filter(l => l.due && (!store || l.store === store));

function stdState(l) {
  if (!l.active) return { cls: "", t: "stopped" };
  if (!l.due) return l.paused_until && l.paused_until >= STD.day ? { cls: "", t: `paused to ${dayName(l.paused_until)}` } : { cls: "", t: "no delivery today" };
  if (l.came != null) return l.came >= l.qty * 0.95 ? { cls: "ok", t: `came ${stdN(l.came)} ${l.unit}` } : { cls: "warn", t: `came ${stdN(l.came)} of ${stdN(l.qty)} ${l.unit}` };
  if (l.photo_only) return { cls: "info", t: "came: photo only, items not typed" };
  return { cls: new Date().getHours() >= 14 ? "bad" : "", t: "not in yet" };
}
const stdDaysText = d => !d || d.length === 7 ? "every day" : d.length === 6 ? "not " + STD_DAYS.find(x => !d.includes(x[0]))[1] : d.map(x => STD_DAYS.find(y => y[0] === x)[1]).join(" ");

async function stdSave(p, msg) {
  if (STD.busy) return; STD.busy = true;
  const r = await sb.rpc("os_standing_save", { p });
  STD.busy = false;
  if (r.error) { toast("Not saved: " + r.error.message); return false; }
  toast(msg || "Saved."); await stdLoad(true); render(); return true;
}
function stdQty(id, step) { const l = STD.lines.find(x => x.id === id); if (!l) return; const q = Math.round((l.qty + step) * 100) / 100; if (q <= 0) return toast("Stop the delivery instead."); stdSave({ id, qty: q }, `${l.name}: ${stdN(q)} ${l.unit} a day.`); }
function stdType(id) { const l = STD.lines.find(x => x.id === id); if (!l) return; const v = prompt(`${l.name} at ${stdStoreName(l.store)}: ${l.unit} every day`, stdN(l.qty)); if (v == null) return; const q = parseFloat(String(v).replace(",", ".")); if (!(q > 0)) return toast("Write a number above 0."); stdSave({ id, qty: q }, `${l.name}: ${stdN(q)} ${l.unit} a day.`); }
function stdDay(id, d) { const l = STD.lines.find(x => x.id === id); if (!l) return; const days = l.days.includes(d) ? l.days.filter(x => x !== d) : l.days.concat(d).sort(); if (!days.length) return toast("Keep at least one day, or stop the delivery."); stdSave({ id, days }, `${l.name}: ${stdDaysText(days)}.`); }
function stdPause(id, day) { const l = STD.lines.find(x => x.id === id); if (!l) return; stdSave({ id, paused_until: day || "" }, day ? `${l.name}: no delivery up to ${dayName(day)}.` : `${l.name}: comes again.`); }
function stdActive(id, on) { const l = STD.lines.find(x => x.id === id); if (!l) return; if (!on && !confirm(`Stop the daily ${l.name} for ${stdStoreName(l.store)}?`)) return; stdSave({ id, active: on }, on ? `${l.name} comes every day again.` : `${l.name} stopped.`); }
function stdTell(id) {   /* a store lead asks Hannah to change a line (same way as Order → Tell Hannah) */
  const l = STD.lines.find(x => x.id === id); if (!l) return; const why = prompt(`What should change for ${l.name}? (Hannah gets it as a task)`, ""); if (!why) return;
  const at = nowISO(), me = typeof tkMe === "function" ? tkMe() : S.me; S.tasks = S.tasks || [];
  S.tasks.unshift({ id: "k-" + Date.now(), title: `${l.store}: change the daily ${l.name}`, detail: `Now ${stdN(l.qty)} ${l.unit}, ${stdDaysText(l.days)}, from ${l.supplier || "?"}.\n${why}`, owner: typeof odHannah === "function" ? odHannah() : "hannah", due: today(), status: "open",
    store: l.store, area: "Inventory", sort: 0, source: (typeof fname === "function" && fname(me)) || "Daily deliveries", created: at, log: [{ at, by: me, ev: "created" }] });
  save(); toast("Hannah has it in her tasks."); render();
}

/* ---------- add a line (officer, owners) ---------- */
async function stdAddStore(store) {
  STD.add = { store, code: "", qty: "", unit: "" }; render();
  if (STD.items[store]) return;
  if (stdLive()) { const r = await sb.from("item").select("code,name,base_unit,pack_unit,case_unit,supplier_id,category").eq("store", store).eq("active", true).order("name").limit(1000);
    STD.items[store] = (r.data || []).filter(i => !/made here/i.test(i.category || "")); }
  else STD.items[store] = ITEMS.filter(i => i.cat !== "prep (made here)").map(i => ({ code: i.id, name: i.name, base_unit: i.base || i.unit, pack_unit: i.packUnit || i.unit, case_unit: null }));
  render();
}
function stdUnits(it) { if (!it) return []; const u = [it.pack_unit, it.case_unit, it.base_unit]; if (it.base_unit === "g") u.push("kg"); if (it.base_unit === "ml") u.push("L"); return [...new Set(u.filter(Boolean))]; }
function stdAddSet(k, v) { STD.add[k] = v; if (k === "code") { const it = (STD.items[STD.add.store] || []).find(i => i.code === v); STD.add.unit = stdUnits(it)[0] || ""; } render(); }
async function stdAddSave() {
  const a = STD.add; const q = parseFloat(String(a.qty).replace(",", "."));
  if (!a.code) return toast("Pick the item."); if (!(q > 0)) return toast("Write the amount that comes every day.");
  if (await stdSave({ store: a.store, code: a.code, qty: q, unit: a.unit }, "Daily delivery added.")) { STD.add = null; render(); }
}
function stdAddHTML() {
  const a = STD.add, stores = ["MCC", "DC", "MCBC", "BK", "P99", "STO"];
  if (!a) return `<div class="chips" style="margin-top:8px">${stores.map(s => `<button class="chip" onclick="stdAddStore('${s}')">+ ${esc(stdStoreName(s))}</button>`).join("")}</div>`;
  const its = STD.items[a.store]; const it = (its || []).find(i => i.code === a.code);
  return `<section class="card"><h2>New daily delivery · ${esc(stdStoreName(a.store))}</h2>
    ${!its ? `<div class="mut small">Loading the items…</div>` : `<div class="field"><label>Item</label><select class="in" onchange="stdAddSet('code',this.value)"><option value="">— choose —</option>${its.map(i => `<option value="${esc(i.code)}" ${a.code === i.code ? "selected" : ""}>${esc(i.name)}</option>`).join("")}</select></div>
    <div class="field"><label>Every day</label><div style="display:flex;gap:8px"><input class="in num" inputmode="decimal" style="flex:1" value="${esc(a.qty)}" oninput="STD.add.qty=this.value" placeholder="amount">
      <select class="in" style="flex:1" onchange="STD.add.unit=this.value">${stdUnits(it).map(u => `<option ${a.unit === u ? "selected" : ""}>${esc(u)}</option>`).join("")}</select></div></div>
    <div class="tiny mut">The supplier is the item's supplier. Days, pause and stop are on the line after saving.</div>
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary" style="flex:1" onclick="stdAddSave()">Save</button><button class="btn ghost" onclick="STD.add=null;render()">Cancel</button></div>`}</section>`;
}

/* ---------- the screen ---------- */
function stdLineHTML(l) {
  const s = stdState(l), ed = stdCanEdit();
  const paused = l.paused_until && l.paused_until >= STD.day;
  const amt = ed ? `<button class="btn ghost sm" onclick="stdQty('${l.id}',-1)" aria-label="less">−</button><button class="num" style="min-width:2.4em;background:none;border:0;font:inherit;font-weight:700;font-size:1.1em" onclick="stdType('${l.id}')" title="Type the amount">${stdN(l.qty)}</button><button class="btn ghost sm" onclick="stdQty('${l.id}',1)" aria-label="more">+</button>`
    : `<b class="num" style="font-size:1.1em">${stdN(l.qty)}</b>`;
  return `<div class="row" style="display:block"><div class="name">${esc(l.name)} <span class="tiny mut">· ${esc(l.supplier || "no supplier")}</span></div>
    <div class="meta" style="margin-top:2px">${chip(s.cls, esc(s.t))}${l.by ? ` <span class="tiny mut">· set by ${esc(String(l.by).split("@")[0])}</span>` : ""}</div>
    <div style="display:flex;align-items:center;gap:6px;margin-top:6px">${amt}<span>${esc(l.unit)}</span><span class="mut small">· ${esc(stdDaysText(l.days))}</span></div>
    ${ed ? `<div style="display:flex;gap:4px;margin-top:6px">${STD_DAYS.map(([d, t]) => `<button class="chip ${l.days.includes(d) ? "info" : ""}" style="flex:1;justify-content:center;padding-left:0;padding-right:0;min-width:0" onclick="stdDay('${l.id}',${d})" aria-label="${l.days.includes(d) ? "comes" : "does not come"} on ${t}">${t}</button>`).join("")}</div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap">${paused ? `<button class="chip" onclick="stdPause('${l.id}','')">Resume now</button>` : `<label class="tiny mut" style="display:flex;align-items:center;gap:6px">Pause until <input type="date" class="in" style="width:auto;padding:4px 6px" min="${today()}" onchange="stdPause('${l.id}',this.value)"></label>`}
        ${l.active ? `<button class="chip" onclick="stdActive('${l.id}',false)">Stop</button>` : `<button class="chip info" onclick="stdActive('${l.id}',true)">Start again</button>`}</div>`
      : `<div style="margin-top:6px"><button class="chip" onclick="stdTell('${l.id}')">Tell Hannah to change it</button></div>`}</div>`;
}
function viewDaily() {
  stdLoad();
  const title = "Daily deliveries", sub = dayLong(today());
  if (STD.state === "err") return shell(title, sub, `<div class="alert bad">Could not load the daily deliveries: ${esc(STD.err)}. <button class="btn sm" onclick="stdLoad(true)">Try again</button></div>`, { back: "#/stock" });
  if (STD.state !== "ok") return shell(title, sub, `<section class="card"><div class="mut small">Loading…</div></section>`, { back: "#/stock" });
  const stores = [...new Set(STD.lines.map(l => l.store))];
  const due = stdDue(), missing = due.filter(l => l.came == null && !l.photo_only);
  const head = `<div class="alert info">These come every day without an order. Receive them as usual: pick the supplier and tap <b>Daily delivery</b>. ${stdCanEdit() ? "Change the amount when the counts say so." : "Hannah changes the amounts."}</div>
    ${due.length ? `<div class="chips" style="margin:8px 0">${chip(missing.length ? "warn" : "ok", `${due.length - missing.length} of ${due.length} in today`)}<button class="chip" onclick="stdLoad(true)">Refresh</button></div>` : ""}`;
  const cards = stores.map(s => `<section class="card"><h2>${esc(stdStoreName(s))}</h2><div class="list">${STD.lines.filter(l => l.store === s).map(stdLineHTML).join("")}</div></section>`).join("");
  return shell(title, sub, head + (cards || `<section class="card"><div class="mut">No daily deliveries set yet.</div></section>`) + (stdCanEdit() ? `<section class="card"><h2>Add a daily delivery</h2>${stdAddHTML()}</section>` : ""), { back: "#/stock" });
}

/* ---------- hooks used by other screens ---------- */
/* Order (one store): the daily items with their state; "running low" when the reorder rule says order now */
function stdOrderHTML(store) {
  const ls = STD.lines.filter(l => l.store === store && l.active); if (!ls.length) return "";
  return `<section class="card"><h2>Comes every day <span class="tiny mut">no order needed</span></h2><div class="list">${ls.map(l => { const s = stdState(l); const rr = (typeof REORDER !== "undefined" ? REORDER : []).find(r => r.item === l.code);
    return `<div class="row"><div class="main"><div class="name">${esc(l.name)}</div><div class="meta">${stdN(l.qty)} ${esc(l.unit)} ${esc(stdDaysText(l.days))} from ${esc(l.supplier || "?")} · ${chip(s.cls, esc(s.t))}${rr && rr.order_now ? ` · <span class="band-warn">running low: raise the daily amount</span>` : ""}</div></div></div>`; }).join("")}</div>
    <div style="margin-top:8px"><button class="chip" onclick="go('#/daily')">Daily deliveries</button></div></section>`;
}
/* Buy (every store): today's daily deliveries in one line, the missing ones listed */
function stdBuyHTML() {
  const due = stdDue(); if (!due.length) return "";
  const miss = due.filter(l => l.came == null), late = new Date().getHours() >= 14;
  const low = typeof BUY !== "undefined" ? BUY.rows.filter(r => r.order_now && stdHas(r.store, r.code)) : [];
  return `<section class="card tap" onclick="go('#/daily')"><h2>Daily deliveries <span class="tiny mut">${due.length - miss.length} of ${due.length} in today</span></h2>
    ${miss.length ? `<div class="small">${miss.map(l => `<div>${typeof buyDot === "function" ? buyDot(l.store) : esc(l.store)} ${esc(l.name)} · ${l.photo_only ? `<span class="mut">photo only, items not typed</span>` : `<span class="${late ? "band-bad" : "mut"}">not in yet</span>`}</div>`).join("")}</div>` : `<div class="mut small">Everything due today came in.</div>`}
    ${low.length ? `<div class="small" style="margin-top:6px"><span class="band-warn">Running low:</span> ${low.map(r => `${esc(r.name)} (${esc(typeof buyShort === "function" ? buyShort(r.store) : r.store)})`).join(", ")}. Raise the daily amount.</div>` : ""}</section>`;
}
/* Receive: the supplier's daily lines for the place it is delivered to, today */
function stdReceiveHTML() {
  if (!rc || rc.kind !== "delivery" || !rc.supplier) return "";
  const st = rc.location || skStore();
  const ls = STD.lines.filter(l => l.store === st && l.supplier === rc.supplier && l.due && Store.item(l.code));   /* only what is due today: a paused line or a day off is not offered */
  if (!ls.length) return "";
  const on = ls.every(l => rc.lines.some(x => x.item === l.code));
  return `<div class="alert info" style="margin-top:10px">Comes every day from ${esc(rc.supplier)}: <button class="chip ${on ? "info" : ""}" onclick="stdFill()">${on ? "✓ " : ""}Daily delivery · ${ls.map(l => `${stdN(l.qty)} ${esc(l.unit)} ${esc(l.name)}`).join(" · ")}</button><div class="tiny mut" style="margin-top:4px">Tap to fill in the daily amount, then correct what really came.</div></div>`;
}
function stdFill() {
  const st = rc.location || skStore();
  STD.lines.filter(l => l.store === st && l.supplier === rc.supplier && l.due).forEach(l => {
    const it = Store.item(l.code); if (!it || rc.lines.some(x => x.item === l.code)) return;
    const q = skOrdToCount(it, l.qty, l.unit), single = l.unit === it.unit;
    const x = skRcLine(l.code, { outer: String(l.qty), _ordered: q }); if (single) { x.inside = "1"; x.insideAuto = false; } skRcCalc(x); rc.lines.push(x);
  });
  render();
}
