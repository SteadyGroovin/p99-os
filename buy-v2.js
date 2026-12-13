/* buy-v2.js — v0.49 (Stefan, 13 Dec 2026: "her home is more like a dashboard where she sees what's running low, what needs to be ordered";
   version 2 "Order list" picked, "a little bit more colorful / color coded").
   The purchaser's home: every store in one list. Four buckets, each item in exactly one:
     storage  the store is out or low and D'Mall Storage has it         → pull it out, do not buy   (mint)
     count    due, but the last count of that item is older than 10 days → count first (same rule as odStale and the alerts)   (amber)
     order    due on a count we trust                                    → buy, grouped by supplier  (orange)
     nosup    due and no supplier on the item                            → set the supplier          (blue; overlaps the three above)
   Things the kitchen makes itself (supplier "Made here") are not bought and stay off this page. Storage is a place, not a buyer: it shows in the store strip only.
   Data: v_reorder for every store (the same view os_load reads per store) and the last full count per store. Read only; nothing is saved here.
   Store colours are the ones Papers uses (papCol), so a store has one colour across the app. */
const BUY = { state: "", rows: [], full: {}, err: null, tab: "order", open: {} };
const BUY_COLS = "store,code,name,supplier,base_unit,buy_unit,buy_qty,count_day,status,expected,usage_per_day,days_of_cover,order_now,suggest_buy,spare,count_age,min_set";
const BUY_TABS = [["order", "Order now", "items to buy"], ["count", "Count first", "old count"], ["storage", "From storage", "pull out, no buying"], ["nosup", "No supplier", "set one"]];
const buyCol = c => typeof papCol === "function" ? papCol(c) : "#94A3B8";
const buyShort = c => typeof tkShort === "function" ? tkShort(c) : c;
const buyName = c => ((S.stores || []).find(s => s.code === c) || (S.locations || []).find(l => l.code === c) || {}).name || c;
const buyDot = c => `<span class="bydot" style="--c:${esc(buyCol(c))}" title="${esc(buyName(c))}"><i></i>${esc(buyShort(c))}</span>`;

async function buyLoad(force) {
  if (BUY.state === "loading" || (BUY.state === "ok" && !force)) return;
  BUY.state = "loading";
  try {
    const [a, b] = await Promise.all([sb.from("v_reorder").select(BUY_COLS).limit(3000), sb.from("stock_count").select("store,day,kind").eq("kind", "full").order("day", { ascending: false }).limit(200)]);
    if (a.error) throw a.error;
    BUY.rows = (a.data || []).map(r => Object.assign({}, r, { expected: r.expected == null ? null : +r.expected, buy_qty: r.buy_qty == null ? 1 : +r.buy_qty, suggest_buy: r.suggest_buy == null ? null : +r.suggest_buy, count_age: r.count_age == null ? null : +r.count_age, days_of_cover: r.days_of_cover == null ? null : +r.days_of_cover }));
    BUY.full = {}; ((b && b.data) || []).forEach(c => { if (!BUY.full[c.store] || c.day > BUY.full[c.store]) BUY.full[c.store] = c.day; });
    BUY.err = null; BUY.state = "ok";
  } catch (e) { BUY.err = (e && e.message) || String(e); BUY.state = "err"; }
  if (typeof render === "function") render();
}
const buyMade = r => /^made here$/i.test(r.supplier || "");
const buyStale = r => r.count_age == null || r.count_age > 10;
function buyBucket(r) { return r.spare ? "storage" : buyStale(r) ? "count" : "order"; }
function buyDue() { return BUY.rows.filter(r => r.order_now && !buyMade(r) && r.store !== "STO" && !(typeof stdHas === "function" && stdHas(r.store, r.code))); }   /* v0.51: daily deliveries are not ordered (standing-v2.js) */
function buyIn(tab) { const d = buyDue(); return tab === "nosup" ? d.filter(r => !r.supplier) : d.filter(r => buyBucket(r) === tab); }
const buyStores = () => { const o = ["P99", "BK", "MCC", "DC", "MCBC", "STO"]; return [...new Set(BUY.rows.map(r => r.store))].sort((a, b) => (o.indexOf(a) + 1 || 99) - (o.indexOf(b) + 1 || 99)); };

/* quantities without the store's item list: the row carries its own units */
function buyNum(n) { return Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10); }
function buyLeft(r) {
  if (r.expected == null) return "not counted yet";
  if (r.expected < 0) return "below zero";
  if (r.expected === 0) return "none left";
  const u = r.base_unit, q = r.buy_qty || 1;
  if (q > 1 && r.buy_unit && r.buy_unit !== u) return `${buyNum(r.expected / q)} ${r.buy_unit} left`;
  if ((u === "g" || u === "ml") && r.expected >= 1000) return `${buyNum(r.expected / 1000)} ${u === "g" ? "kg" : "L"} left`;
  return `${buyNum(r.expected)} ${u} left`;
}
function buySuggest(r) {
  if (!r.suggest_buy || r.suggest_buy <= 0) return "";
  const u = r.buy_unit || r.base_unit;
  if ((u === "g" || u === "ml") && r.suggest_buy >= 1000) return `${buyNum(r.suggest_buy / 1000)} ${u === "g" ? "kg" : "L"}`;
  return `${buyNum(r.suggest_buy)} ${u}`;
}
function buyAge(day) { if (!day) return null; return Math.round((new Date(today() + "T00:00:00") - new Date(day + "T00:00:00")) / 864e5); }

/* open a screen of another store: the app loads one store at a time, so this switches the store first */
function buyGo(store, hash) {
  if (typeof curStore === "function" && curStore() === store) return go(hash);
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ on: [store], rec: store })); } catch (e) { }
  toast("Opening " + buyName(store) + "…"); location.hash = hash; setTimeout(() => location.reload(), 250);
}
function buyTab(t) { BUY.tab = t; BUY.open = {}; render(); }
function buyToggle(k) { BUY.open[k] = !BUY.open[k]; render(); }

function buyItemRow(r, withStore) {
  const sg = buySuggest(r), left = buyLeft(r), bad = r.expected != null && r.expected <= 0;
  return `<div class="byitem">${withStore ? buyDot(r.store) : ""}<div class="main"><div class="name">${esc(r.name)}</div>
    <div class="meta"><span class="${bad ? "band-bad" : "band-warn"}">${esc(left)}</span>${r.days_of_cover != null && r.days_of_cover > 0 ? ` · ${buyNum(r.days_of_cover)} d left` : ""}${r.spare ? ` · <span class="byspare">${esc(r.spare)}</span>` : ""}${r.count_day ? ` · counted ${esc(dayName(r.count_day))}` : ""}</div></div>
    ${sg && BUY.tab === "order" ? `<div class="bysg"><span class="tiny mut">buy</span><b>${esc(sg)}</b></div>` : ""}</div>`;
}
function buyGroups(rows, key) { const g = {}; rows.forEach(r => { const k = key(r); (g[k] = g[k] || []).push(r); }); return Object.entries(g).sort((a, b) => (a[0] === "No supplier set") - (b[0] === "No supplier set") || b[1].length - a[1].length || a[0].localeCompare(b[0])); }   /* the group without a supplier goes last */
function buyStoreMix(rs) { const n = {}; rs.forEach(r => n[r.store] = (n[r.store] || 0) + 1); return buyStores().filter(s => n[s]).map(s => `<span class="bymix" style="--c:${esc(buyCol(s))}"><i></i>${esc(buyShort(s))} ${n[s]}</span>`).join(""); }

function buyListHTML() {
  const rows = buyIn(BUY.tab);
  if (!rows.length) return `<section class="card"><div class="mut small">${BUY.tab === "order" ? "Nothing to order right now." : BUY.tab === "count" ? "Every due item has a fresh count." : BUY.tab === "storage" ? "Nothing to pull from storage." : "Every due item has a supplier."}</div></section>`;
  if (BUY.tab === "order") {   /* by supplier: one call covers every store */
    return buyGroups(rows, r => r.supplier || "No supplier set").map(([sup, rs]) => { const k = "s:" + sup, on = !!BUY.open[k];
      const by = buyStores().filter(s => rs.some(r => r.store === s));
      return `<section class="card bysup${on ? " on" : ""}"><button class="byhead" onclick="buyToggle(${esc(JSON.stringify(k))})"><div class="main"><div class="name">${esc(sup)}</div><div class="bymixes">${buyStoreMix(rs)}</div></div><span class="byn">${rs.length}</span><span class="chev">${ic("chevron-right")}</span></button>
        ${on ? by.map(s => `<div class="bystore" style="--c:${esc(buyCol(s))}"><div class="bystorehead"><b>${esc(buyName(s))}</b><button class="btn sm" onclick="buyGo('${esc(s)}','#/order')">Order for ${esc(buyShort(s))}</button></div>${rs.filter(r => r.store === s).map(r => buyItemRow(r, false)).join("")}</div>`).join("") : ""}</section>`; }).join("");
  }
  /* count, storage, no supplier: jobs done per store */
  const act = { count: ["Count at", "#/count"], storage: ["Pull-out for", "#/transfers"], nosup: ["Items at", "#/minimums"] }[BUY.tab];
  return buyStores().filter(s => rows.some(r => r.store === s)).map(s => { const rs = rows.filter(r => r.store === s), k = "t:" + s, on = BUY.open[k] !== false && (BUY.open[k] || rs.length <= 6);
    return `<section class="card bysup on"><div class="bystore" style="--c:${esc(buyCol(s))}"><div class="bystorehead"><button class="bytoggle" onclick="BUY.open[${esc(JSON.stringify(k))}]=${!on};render()"><b>${esc(buyName(s))}</b> <span class="byn">${rs.length}</span></button><button class="btn sm" onclick="buyGo('${esc(s)}','${act[1]}')">${act[0]} ${esc(buyShort(s))}</button></div>
      ${on ? rs.map(r => buyItemRow(r, false)).join("") : `<button class="bymore" onclick="BUY.open[${esc(JSON.stringify(k))}]=true;render()">Show ${rs.length} items</button>`}</div></section>`; }).join("");
}

function buySetupHTML() {   /* shown while the basics are missing; each line goes away when it is done */
  const all = BUY.rows.filter(r => !buyMade(r)), set = all.filter(r => r.min_set != null).length, lines = [];
  if (all.length && set < all.length) { const pct = Math.round(set / all.length * 100);
    lines.push(`<div class="bysetrow"><div class="main"><div class="name">Minimums set: ${set} of ${all.length} items</div><div class="meta">Without a minimum the app only sees an item when it is already at zero.</div><div class="bybar"><i style="width:${pct}%"></i></div>
      <div class="bychips">${buyStores().map(s => { const a = all.filter(r => r.store === s), n = a.filter(r => r.min_set != null).length; return `<button class="bymix tap" style="--c:${esc(buyCol(s))}" onclick="buyGo('${esc(s)}','#/minimums')"><i></i>${esc(buyShort(s))} ${n}/${a.length}</button>`; }).join("")}</div></div></div>`); }
  const ns = buyIn("nosup").length; if (ns) lines.push(`<button class="bysetrow tap" onclick="buyTab('nosup')"><div class="main"><div class="name">${ns} due item${ns === 1 ? "" : "s"} without a supplier</div><div class="meta">They cannot go on a supplier's list.</div></div><span class="chev">${ic("chevron-right")}</span></button>`);
  if (typeof canOpen === "function" && canOpen("questions") && typeof QQ !== "undefined" && QQ.state === "ok" && qOpenN()) lines.push(`<button class="bysetrow tap" onclick="go('#/questions')"><div class="main"><div class="name">${qOpenN()} question${qOpenN() === 1 ? "" : "s"} to answer</div></div><span class="chev">${ic("chevron-right")}</span></button>`);
  /* the old home cards the officer still needs; these two are for the store she is working in */
  const st = typeof curStore === "function" ? curStore() : "", link = (n, txt, h) => lines.push(`<button class="bysetrow tap" onclick="go('${h}')"><div class="main"><div class="name">${n} ${txt}</div><div class="meta">${esc(buyName(st))}</div></div><span class="chev">${ic("chevron-right")}</span></button>`);
  if (typeof skToItemise === "function" && typeof skDesk === "function" && skDesk() && skToItemise().length) link(skToItemise().length, "deliveries without items", "#/receive");
  if (typeof szMissing === "function" && szMissing()) link(szMissing(), "items without a pack size", "#/sizes");
  if (typeof RECIPES !== "undefined" && RECIPES.filter(r => !r.confirmed).length) link(RECIPES.filter(r => !r.confirmed).length, "recipes not confirmed", "#/recipes");
  return lines.length ? `<section class="card byset"><h2>Set up</h2>${lines.join("")}</section>` : "";
}
function buyStripHTML() {
  const due = buyDue();
  return `<section class="card"><h2>Stores</h2><div class="bystrip">${buyStores().map(s => { const age = buyAge(BUY.full[s]), n = s === "STO" ? BUY.rows.filter(r => r.store === s && r.expected != null && r.expected <= 0).length : due.filter(r => r.store === s).length;
    const cls = age == null ? "bad" : age <= 3 ? "ok" : age <= 7 ? "warn" : "bad";
    return `<button class="bycard" style="--c:${esc(buyCol(s))}" onclick="buyGo('${esc(s)}','#/stock')"><div class="byc-name">${esc(buyName(s))}</div><div class="byc-n num">${n}</div><div class="tiny mut">${s === "STO" ? "empty" : "due"} · full count</div>
      ${chip(cls, age == null ? "never" : age === 0 ? "today" : `${age} d ago`)}</button>`; }).join("")}</div></section>`;
}
function buyTasksHTML() {
  const p = me(), d = today(), mine = (S.tasks || []).filter(t => t.status !== "done" && p && t.owner === p.id), over = mine.filter(t => t.due && t.due < d);
  return `<button class="card tap byrow" onclick="go('#/tasks')"><div class="main"><div class="name">My tasks</div><div class="meta">${mine.length} open${over.length ? ` · <span class="band-bad">${over.length} overdue</span>` : ""}</div></div><span class="chev">${ic("chevron-right")}</span></button>`;
}

function viewBuy() {
  const d = today(), p = me();
  if (typeof sb === "undefined") return shell("Buy", "", `<div class="alert info">Sign in to see the order list.</div>`);
  if (BUY.state === "") setTimeout(() => buyLoad(), 0);
  if (typeof stdLoad === "function") stdLoad();
  if (typeof qLoad === "function" && typeof canOpen === "function" && canOpen("questions")) qLoad();
  const title = `${greet()}${p && p.short ? ", " + esc(p.short) : ""}`, sub = `All stores · ${dayLong(d)}`;
  if (BUY.state === "err") return shell(title, sub, `<div class="alert bad">Could not load the order list: ${esc(BUY.err)}. <button class="btn sm" onclick="buyLoad(true)">Try again</button></div>${buyTasksHTML()}`);
  if (BUY.state !== "ok") return shell(title, sub, `<section class="card"><div class="mut small">Loading every store…</div></section>`);
  const tiles = `<div class="bytiles">${BUY_TABS.map(([k, l, s]) => `<button class="bytile ${k}${BUY.tab === k ? " on" : ""}" onclick="buyTab('${k}')"><span class="lab">${l}</span><span class="val num">${buyIn(k).length}</span><span class="tiny">${s}</span></button>`).join("")}</div>`;
  const head = { order: "To order, by supplier", count: "Count these first", storage: "Take from storage", nosup: "No supplier yet" }[BUY.tab];
  return shell(title, sub, `${typeof pushNudge === "function" ? pushNudge() : ""}${tiles}${typeof stdBuyHTML === "function" ? stdBuyHTML() : ""}${buySetupHTML()}
    <div class="byh"><h2>${head}</h2><button class="btn ghost sm" onclick="buyLoad(true)">Refresh</button></div>${buyListHTML()}${buyStripHTML()}${buyTasksHTML()}`);
}
