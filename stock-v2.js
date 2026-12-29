/* stock-v2.js — Stock section v2 (2026-10-28). Replaces the *_v1 views in app.js; the v1 code stays there and the shared helpers
   (stockNow, itemsIn, startDraft, openPad, padKey, padTotal, qtyText, submitCount, rcSave, Store, band) are reused, never redefined.
   Patterns: count by place in shelf order with per-place progress and a kept "skipped" state (Restaurant365 mobile counts, Oracle cycle
   counts); blind count, compare in the review; order-to-par "to be ordered" (xtraCHEF depleting inventory); price alert past a tolerance
   on receiving (MarginEdge); variance per item ranked by size, table behind every chart (Crunchtime / Compeat A-vs-T).
   Data rules: nothing invented. Days of cover only where UTAK sells the item 1:1; the recipe estimate is shown separately and labelled a guess.
   Adds to the data shape only: S.draft.skip = { itemId: true } (kept on the sent count as .skip). */

const SK_PRICE_TOL = 0.02;                 // flag a price change of 2 % or more on receiving
let skFltOpen = false, skBoard = "all", skItemQ = "", skItemPlace = "", skItemSup = "", skItemFlt = "", skItemSort = "cat", skItemSrc = "store", skItemCat = "";
let skCountFlt = "todo", skVarSel = 0, skVarAll = false, skRx = { range: "90", sup: "", kind: "" };

/* ---------- numbers ---------- */
const skSum = a => a.reduce((s, x) => s + x, 0);
const skP = n => n == null || isNaN(n) ? "—" : "₱" + Number(n).toLocaleString("en-PH", { minimumFractionDigits: Number.isInteger(+n) ? 0 : 2, maximumFractionDigits: 2 });   // unit prices keep centavos
function skWeeks(it, n = 8) {                       // units sold per week (UTAK, 1:1 items), oldest first, weeks end on LAST_DAY
  if (!it || !it.pos) return null; const out = [];
  for (let w = n - 1; w >= 0; w--) { let s = 0; for (let i = 0; i < 7; i++) { const d = addDays(LAST_DAY, -(w * 7 + i)); const x = SD[d]; if (x) { const r = x.items.find(y => y[1] === it.pos); if (r) s += r[2]; } } out.push(s); }
  return out;
}
function skPerDay(it) { const w = skWeeks(it, 4); return w ? skSum(w) / 28 : null; }
/* v0.52.2 (Hannah, 14 Dec: "the par level shows the number I entered under Fill up to"): the Stock screens used one level, the old
   "par", and called an item low as soon as it was under it. Minimums has two: "Order below" puts the item on the order list,
   "Fill up to" is the level after the delivery. Stock now says the same: low at "Order below" (the level the order list uses,
   v_reorder.rop: the number set in Minimums, else worked out from the usage); only where there is none, under "Fill up to" as before. */
let skMinOf = null, skMinMap = null;
function skMin(it) {   /* "Order below" in the unit the store counts, or null */
  if (skMinOf !== REORDER) { skMinOf = REORDER; skMinMap = new Map(REORDER.map(r => [r.item, r])); }
  const r = skMinMap.get(it.id); const v = r ? (r.rop != null ? r.rop : r.min != null ? +r.min : null) : null;
  return v == null || it.sizeUnknown ? null : v / (it.per || 1);
}
function skLevel(it) {
  const ex = Store.expected(it.id); const s = stockNow(it); const pd = skPerDay(it); const min = skMin(it);
  const st = s == null ? { k: "none", cls: "", label: "not counted" } : s < 0 ? { k: "neg", cls: "bad", label: "recount" } : s <= 0 ? { k: "out", cls: "bad", label: "out" } : min != null ? (s <= min ? { k: "low", cls: "warn", label: "order now" } : { k: "ok", cls: "ok", label: "ok" }) : it.par && s < it.par ? { k: "low", cls: "warn", label: "below fill up" } : { k: "ok", cls: "ok", label: "ok" };
  return { it, ex, s, min, par: it.par, perDay: pd, cover: pd && s != null && s >= 0 ? s / pd : null, st, seed: !!(ex && ex.base.seed), deducted: !!(ex && (ex.value != null || ex.db)) };
}
function skToPar(L) {
  const it = L.it; if (L.s == null || L.s < 0 || !it.par || L.s >= it.par) return null;   /* below zero is a counting or receiving gap, not an order quantity */ const need = it.par - Math.max(0, L.s);
  if (it.buyQty) { const n = Math.ceil(need / it.buyQty); return { qty: n * it.buyQty, txt: `${n} ${it.buyUnit}${n > 1 ? "s" : ""}` }; }
  const q = Math.ceil(need * 10) / 10; return { qty: q, txt: `${fmt(q)} ${it.unit}` };
}
const skCoverChip = L => L.cover == null ? "" : L.cover < 2 ? chip("bad", `${L.cover.toFixed(1)} d left`) : L.cover < 4 ? chip("warn", `${L.cover.toFixed(1)} d left`) : `<span class="chip">${L.cover >= 30 ? "30+" : L.cover.toFixed(0)} d left</span>`;
const skPlace = id => (PLACES.find(p => p.id === id) || { name: id }).name;
function skLastSent() {
  const loc = S.counts.filter(c => c.submitted).sort((a, b) => a.submitted < b.submitted ? 1 : -1)[0] || null;
  const rows = window.WALK_ROWS || []; if (!rows.length) return loc;
  const wd = rows.reduce((m, r) => r.day > m ? r.day : m, ""); /* Cherry's newest morning count, taken about 10:00 that day */
  if (loc && loc.day >= wd) return loc;
  return { day: wd, submitted: wd + "T10:00", src: "walk", seed: false };
}
function skAge(c) { if (!c) return chip("bad", "never"); const d = ageDays(c.submitted); const t = d === 0 ? "today" : d === 1 ? "1 day ago" : d + " days ago"; return chip(d <= 1 ? "ok" : d <= 7 ? "warn" : "bad", t); }
const skSeed = on => on ? ` <span class="sample" data-tt="Seed count|14 Oct seed, not a real count — replace with the first real closing count">seed</span>` : "";
const skVerify = it => it.verify ? ` <span class="sample" data-tt="Pack size|${esc(it.pack + " " + it.unit + " per " + it.packUnit)} not confirmed by the store yet">verify</span>` : "";

/* level bar: stock against par, par marked; one blue for magnitude, the status is the chip next to it */
function skLvl(L) {
  if (L.s == null || !L.par) return `<span class="lvl none" aria-hidden="true"></span>`;
  const w = Math.max(0, Math.min(1, L.s / (L.par * 2))) * 100;
  return `<span class="lvl" data-tt="${esc(L.it.name)}|${fmt(L.s)} now, fill up to ${fmt(L.par)} ${esc(L.it.unit)}" role="img" aria-label="${fmt(L.s)} now, fill up to ${fmt(L.par)}"><i style="width:${w.toFixed(1)}%"></i><b></b></span>`;
}

const skW = () => (window.innerWidth || 640) < 600 ? 360 : 640;   // viewBox width: on a phone the 12 px labels stay readable
/* ---------- small charts (hover and tap through the global data-tt listener in sales-view.js) ---------- */
function skBarChart(vals, labels, { unit = "", hi = -1, fmtv = v => fmt(v), tips = labels } = {}) {
  const W = skW(), H = W < 500 ? 170 : 190, L = 44, R = 8, T = 12, B = 26, iw = W - L - R, ih = H - T - B; const n = vals.length; if (!n) return "";
  const mx0 = Math.max(...vals, 1); const mag = Math.pow(10, Math.floor(Math.log10(mx0))); const mx = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= mx0 * 1.02) || mx0;
  const bw = iw / n, Y = v => T + ih - ih * v / mx;
  const g = [0, .5, 1].map(f => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(mx * f)}" y2="${Y(mx * f)}"/><text x="${L - 6}" y="${Y(mx * f) + 4}" text-anchor="end">${fmtv(mx * f)}</text>`).join("");
  const bars = vals.map((v, i) => `<rect class="sbar ${i === hi ? "on" : ""}" x="${(L + bw * i + bw * .16).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw * .68).toFixed(1)}" height="${Math.max(0, T + ih - Y(v)).toFixed(1)}" rx="3" data-tt="${esc(tips[i])}|${fmtv(v)} ${esc(unit)}"/>`).join("");
  const xl = labels.map((l, i) => `<text x="${(L + bw * (i + .5)).toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(l)}</text>`).join("");
  return `<svg class="chart trend" viewBox="0 0 ${W} ${H}" width="100%" role="img">${g}${bars}${xl}</svg>`;
}
function skLineChart(pts, unit) {   // pts [{x: day, y, sup}]
  if (pts.length < 2) return "";
  const W = skW(), H = W < 500 ? 160 : 170, L = 56, R = 14, T = 14, B = 26, iw = W - L - R, ih = H - T - B; const ys = pts.map(p => p.y);
  const mn = Math.min(...ys) * .96, mx = Math.max(...ys) * 1.04; const X = i => L + iw * i / (pts.length - 1), Y = v => T + ih * (1 - (v - mn) / ((mx - mn) || 1));
  const g = [0, .5, 1].map(f => { const v = mn + (mx - mn) * f; return `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${skP(v)}</text>`; }).join("");
  const d = pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(p.y).toFixed(1)}`).join("");
  const dots = pts.map((p, i) => `<circle class="xd" style="display:block" cx="${X(i).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="5" data-tt="${esc(dayName(p.x))}|${skP(p.y)} per ${esc(unit)} · ${esc(p.sup || "")}"/>`).join("");
  return `<svg class="chart trend" viewBox="0 0 ${W} ${H}" width="100%" role="img"><path class="line" d="${d}"/>${g}${dots}<text x="${X(0)}" y="${H - 7}" text-anchor="start">${esc(dayName(pts[0].x))}</text><text x="${X(pts.length - 1)}" y="${H - 7}" text-anchor="end">${esc(dayName(pts[pts.length - 1].x))}</text></svg>`;
}
const skTable = (head, rows, open) => `<details class="tbl" ${open ? "open" : ""}><summary>Show as table</summary><table class="t"><thead><tr>${head.map((h, i) => `<th class="${i ? "n" : ""}">${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? "n num" : ""}">${c}</td>`).join("")}</tr>`).join("")}</tbody></table></details>`;

/* v0.19.6: the store is the one new records go to (nav-v2.js), no longer fixed to Pizza 99 */
const skStore = () => typeof curStore === "function" ? curStore() : "P99";
const skStoreName = () => { const c = skStore(); const n = typeof locName === "function" ? locName(c) : c; return n && n !== c ? n : c === "P99" ? "Pizza 99" : c; };
/* ₱ per count unit: the last receipt line with a price, else the newest price-history row (₱ per gram / ml / piece × what one count unit holds) */
function skBasePrice(it) { const ps = (typeof PRICES !== "undefined" ? PRICES : []).filter(p => p.item === it.id && p.p != null); if (!ps.length) return null; return +ps.reduce((a, b) => (a.day >= b.day ? a : b)).p; }
function skPrice(it) { const lp = Store.lastPrice(it.id); if (lp) return lp.price; const b = skBasePrice(it); return b != null && it.per ? b * it.per : null; }

/* ---------- database catalogue (read only) ---------- */
const SKDB = { state: "idle", items: [], places: {}, sups: {}, recipes: [], lines: [], flat: null };
async function skLoadDB() {
  if (typeof sb === "undefined" || SKDB.state !== "idle") return; SKDB.state = "loading";
  try {
    const [a, b, c, d, e] = await Promise.all([sb.from("item").select("*").eq("store", skStore()).order("shelf_sort"), sb.from("place").select("*").eq("store", skStore()), sb.from("supplier").select("id,name"), sb.from("recipe").select("*").eq("store", skStore()), sb.from("recipe_line").select("*")]);
    if (a.error || !a.data) throw a.error || new Error("no rows");
    SKDB.items = a.data.filter(x => x.active !== false); (b.data || []).forEach(p => SKDB.places[p.id] = p); (c.data || []).forEach(s => SKDB.sups[s.id] = s.name);
    SKDB.recipes = (d && d.data) || []; SKDB.lines = (e && e.data) || []; SKDB.state = "ok";
  } catch (err) { SKDB.state = "fail"; }
  if (/^#\/(items|item\/|stock)/.test(location.hash)) render();
}
const skDbItem = id => SKDB.items.find(x => x.code === id) || null;
function skFlat() {   // every recipe flattened to items (base units per portion): slice = whole ÷ portion_div, combo parts expanded
  if (SKDB.flat) return SKDB.flat; const byId = {}, lines = {}; SKDB.recipes.forEach(r => byId[r.id] = r); SKDB.lines.forEach(l => (lines[l.recipe_id] = lines[l.recipe_id] || []).push(l));
  const flat = (rid, depth) => { const out = {}; const r = byId[rid]; if (!r || depth > 4) return out; const add = (k, v) => out[k] = (out[k] || 0) + v;
    (lines[rid] || []).forEach(l => { if (l.item_id) add(l.item_id, +l.qty || 0); else if (l.part_recipe_id) { const s = flat(l.part_recipe_id, depth + 1); for (const k in s) add(k, s[k] * (+l.qty || 1)); } });
    if (r.portion_of && +r.portion_div > 0) { const s = flat(r.portion_of, depth + 1); for (const k in s) add(k, s[k] / r.portion_div); } return out; };
  SKDB.flat = {}; SKDB.recipes.filter(r => r.active !== false).forEach(r => SKDB.flat[r.pos_category + "|" + r.pos_item] = { r, use: flat(r.id, 0) }); return SKDB.flat;
}
function skRecipeInfo(it) {   // which menu items use this item, and what the sales × recipes would take per day (estimate)
  const db = skDbItem(it.id); if (SKDB.state !== "ok" || !db) return null; const F = skFlat();
  const feeds = Object.values(F).filter(f => f.use[db.id]).map(f => ({ cat: f.r.pos_category, item: f.r.pos_item, kind: f.r.kind, qty: f.use[db.id], confirmed: f.r.confirmed }));
  let tot = 0; for (let i = 0; i < 28; i++) { const x = SD[addDays(LAST_DAY, -i)]; if (!x) continue; x.items.forEach(([cat, item, q]) => { const f = F[cat + "|" + item]; if (f && f.use[db.id]) tot += f.use[db.id] * q; }); }
  const conv = db.pack_qty && db.pack_unit === it.unit ? +db.pack_qty : (db.base_unit === it.unit ? 1 : null);
  return { db, feeds, perDayBase: tot / 28, perDay: conv ? tot / 28 / conv : null, conv };
}

/* ---------- STOCK home: levels board ---------- */
function viewStock() {
  const Ls = ITEMS.map(skLevel); const counted = Ls.filter(L => L.s != null); const below = counted.filter(L => ["low", "out", "neg"].includes(L.st.k)); const negs = counted.filter(L => L.st.k === "neg");
  const last = skLastSent(); const wkFrom = addDays(today(), -6); const recWk = S.receipts.filter(r => r.day >= wkFrom); const lastRec = S.receipts.slice().sort((a, b) => a.day < b.day ? 1 : -1)[0];
  const lv = S.counts.filter(c => c.var).sort((a, b) => a.submitted < b.submitted ? 1 : -1)[0]; const vb = lv ? Object.values(lv.var).map(v => band(v.counted, v.expected).cls) : [];
  const dn = ckProg();
  const wkRec = []; for (let w = 7; w >= 0; w--) { const a = addDays(today(), -(w * 7 + 6)), b = addDays(today(), -w * 7); wkRec.push(S.receipts.filter(r => r.day >= a && r.day <= b).length); }

  const trWait = typeof trAwaitingMe === "function" ? trAwaitingMe() : [];
  const actions = `<div class="skact one">
    <button class="btn primary" onclick="go('#/count')">${ic("grid-01", "sm")}${dn.n ? `Continue count · ${dn.n}/${dn.tot}` : "Count"}</button>
    ${["lead", "master"].includes(role()) ? `<button class="btn ${REORDER.some(r => r.order_now) ? "primary" : ""}" onclick="go('#/order')">${ic("list", "sm")}Order today${REORDER.filter(r => r.order_now).length ? ` <span class="bdg" style="position:static;margin-left:6px">${REORDER.filter(r => r.order_now).length}</span>` : ""}</button>` : ""}
    <button class="btn" onclick="go('#/receive')">${ic("package", "sm")}Receive</button>
    ${["lead", "master", "officer"].includes(role()) && szMissing() > 0 ? `<button class="btn" onclick="go('#/sizes')">${ic("grid-01", "sm")}Pack sizes <span class="bdg" style="position:static;margin-left:6px">${szMissing()}</span></button>` : ""}
    <button class="btn" onclick="go('#/transfers')">${ic("package", "sm")}Pull-outs${trWait.length ? ` <span class="bdg" style="position:static;margin-left:6px">${trWait.length}</span>` : ""}</button>${typeof recOK === "function" && recOK() ? `<button class="btn" onclick="go('#/records')">${ic("list", "sm")}Records</button>` : ""}</div>`
    + (trWait.length ? `<div class="alert warn" style="margin-top:8px">⇄ ${trWait.length} pull-out${trWait.length > 1 ? "s" : ""} waiting for your confirmation — <a href="#/transfers">open</a></div>` : "");
  const tiles = `<div class="grid2 g1">
    ${tile("To order", `${below.length}<span class="small mut"> / ${counted.length}</span>`, below.length ? (negs.length ? chip("bad", `${negs.length} to check`) : below.some(L => L.st.k === "out") ? chip("bad", `${below.filter(L => L.st.k === "out").length} out`) : chip("warn", "reorder")) + ` <span class="mut">of counted</span>` : counted.length ? chip("ok", "nothing to order") : `<span class="mut">nothing counted yet</span>`, "")}
    ${tile("Last count", last ? esc(dayName(last.day)) : "—", `${skAge(last)}${last && last.seed ? skSeed(true) : ""}${last && last.src === "walk" ? ' <span class="chip info">Cherry\'s morning count</span>' : ""}`, "")}
    ${tile("Deliveries, 7 days", recWk.length, recWk.length ? `${skSum(recWk.map(r => r.lines.length))} lines` : `<span class="mut">last ${lastRec ? esc(dayName(lastRec.day)) : "never"}</span>`, spark(wkRec))}
    ${tile("Last variance", lv ? `${vb.filter(c => c === "ok").length}<span class="small mut"> / ${vb.length} ok</span>` : "—", lv ? (vb.some(c => c === "bad") ? chip("bad", vb.filter(c => c === "bad").length + " off") : vb.some(c => c === "warn") ? chip("warn", vb.filter(c => c === "warn").length + " a little off") : chip("ok", "on target")) : `<span class="mut">no count sent from the app</span>`, "")}
  </div>`;

  const rank = L => L.st.k === "neg" ? -2 : L.st.k === "out" ? -1 : L.cover != null && L.cover < 4 ? L.cover / 4 : 1 + L.s / (L.par || 1);   // out, then under 4 days, then lowest vs par
  const soonAll = counted.filter(L => L.st.k !== "ok" || (L.cover != null && L.cover < 4)).sort((a, b) => rank(a) - rank(b)); const soon = soonAll.slice(0, 15);
  /* v0.19.3: the Levels board listed every item a second time; Items is the one list now. Stock keeps what needs a decision: one line per item to reorder. */
  const soonHTML = soon.length ? `<div class="itwrap flat"><table class="itbl"><thead><tr><th>Item</th><th class="h1 h6">Category</th><th class="h1">Supplier</th><th class="n">Stock</th><th class="h2 lv"></th><th class="n h2">Fill up to</th><th class="n">Days left</th><th class="n">Order</th><th class="st">Status</th></tr></thead><tbody>${soon.map(L => { const tp = skToPar(L); const it = L.it;
      return `<tr onclick="go('#/item/${it.id}')"><td class="nm"><a href="#/item/${it.id}" onclick="event.stopPropagation()">${esc(it.name)}</a>${skSeed(L.seed)}<div class="sub2">${skSupLink(it.supplier) || "no supplier"}</div></td><td class="h1 h6 mut">${esc(skGrp(it))}</td><td class="h1 mut">${skSupLink(it.supplier) || "—"}</td><td class="n num sk-${L.st.k}"><b>${fmt(L.s)}</b> <small>${esc(it.unit)}</small></td><td class="h2 lv">${skLvl(L)}</td><td class="n h2 num">${L.par ? fmt(L.par) : "—"}</td><td class="n num">${L.cover == null ? "—" : L.cover >= 30 ? "30+" : L.cover.toFixed(1)}</td><td class="n num">${tp ? `<b>${esc(tp.txt)}</b>` : L.st.k === "neg" ? `<span class="mut">count first</span>` : "—"}</td><td class="st">${chip(L.st.cls, L.st.label)}</td></tr>`; }).join("")}</tbody></table></div>${negs.length ? `<div class="alert bad" style="margin-top:8px">▲ ${negs.map(L => esc(L.it.name)).join(", ")}: the app works out less than zero in stock. More was sold than the last count plus the deliveries recorded since, so a delivery is missing in Receive or the last count was too low. Count ${negs.length === 1 ? "it" : "them"} again before ordering.</div>` : ""}${soonAll.length > soon.length ? `<button class="btn ghost full sm" onclick="skItemFlt='low';skItemSort='stock';skItemDir=1;go('#/items')">All ${soonAll.length} to reorder ›</button>` : ""}`
    : `<div class="mut small">${counted.length ? "No counted item is at its order level, and each has more than four days of sales in stock." : "Nothing counted yet — the first closing count fills this list."}</div>`;
  const notC = Ls.length - counted.length;
  const notCnote = notC ? `<div class="alert warn">○ ${notC} of ${Ls.length} items never counted (Order soon cannot see them). <a href="javascript:void(0)" onclick="skItemFlt='none';go('#/items')">Show them ›</a></div>` : "";
  const links = `<div class="skact lite">${[[`All items · ${ITEMS.length}`, "skItemFlt='';go('#/items')"], notC ? [`Not counted · ${notC}`, "skItemFlt='none';go('#/items')"] : null, ["All stores", "go('#/stock-all')"], ["Take from storage", "trStart('receive','STO',myLoc() === 'HO' ? 'P99' : myLoc())"], ["Variance", "go('#/variance')"], ["Yield", "go('#/yield')"], [`Deliveries log · ${S.receipts.length}`, "go('#/receipts')"]].filter(Boolean).map(([n, h]) => `<button class="btn" onclick="${h}">${n} ›</button>`).join("")}</div>`;
  const how = `<div class="tiny mut">Stock now = last count + received since − sold since (UTAK, only items sold 1:1 such as drinks; food items show the last count until recipes are weighed). Days left = stock ÷ average sold per day over the last 4 weeks to ${esc(dayName(LAST_DAY))}. <b>seed</b> = the 14 Oct placeholder count, not real.</div>`;
  return shell("Stock", `${esc(skStoreName())} · sales to ${dayName(LAST_DAY)}`, actions + tiles + notCnote + `<section class="card" id="sklv"><h2>Order soon <span class="tiny mut">${soonAll.length} to reorder · fewest days left first</span></h2>${soonHTML}</section>` + skExpiringHTML() + links + how);
}

/* ---------- COUNT ---------- */
function skPlaceProg(pl) { const its = itemsIn(pl.id); const d = S.draft; const sk = (d && d.skip) || {}; const c = its.filter(i => d && d.lines[i.id] != null).length; const s = its.filter(i => d && d.lines[i.id] == null && sk[i.id]).length; return { its, c, s, left: its.length - c - s, pct: its.length ? (c + s) / its.length * 100 : 0 }; }
function skSkip(id) { const d = S.draft; d.skip = d.skip || {}; if (d.skip[id]) delete d.skip[id]; else { d.skip[id] = true; delete d.lines[id]; delete d.text[id]; } save(); }
function skVarRows(lines, getExp) {   // [{id, it, counted, expected, b, price, imp}]
  return Object.keys(lines).map(id => { const it = Store.item(id); if (!it) return null; const e = getExp(id); const b = band(lines[id], e); const price = skPrice(it);
    return { id, it, counted: lines[id], expected: e, b, price, imp: b.v != null && price != null ? b.v * price : null }; }).filter(Boolean);
}
const SK_ORDER = { bad: 0, warn: 1, ok: 2, "": 3 };
function skDiverge(rows) {   // ranked variance bars: short to the left, over to the right; length = % off expected
  const R = rows.filter(r => r.b.v != null).sort((a, b) => SK_ORDER[a.b.cls] - SK_ORDER[b.b.cls] || Math.abs(b.b.pct) - Math.abs(a.b.pct)); if (!R.length) return "";
  const mx = Math.max(.05, ...R.map(r => Math.min(1, Math.abs(r.b.pct))));
  return `<div class="dv">${R.map(r => { const w = Math.min(1, Math.abs(r.b.pct)) / mx * 50; const neg = r.b.v < 0;
    return `<div class="dvr" data-tt="${esc(r.it.name)}|counted ${fmt(r.counted)} · expected ${fmt(r.expected)} ${esc(r.it.unit)} · ${r.b.v > 0 ? "+" : ""}${fmt(r.b.v)} (${Math.round(r.b.pct * 100)}%)${r.imp != null ? " · " + (r.imp < 0 ? "−" : "+") + peso(Math.abs(r.imp)) : ""}"><span class="nm">${esc(r.it.name)}</span><span class="tr"><i class="${neg ? "neg" : "pos"}" style="${neg ? "right:50%" : "left:50%"};width:${w.toFixed(1)}%"></i><b></b></span><span class="vl num">${r.b.v > 0 ? "+" : r.b.v < 0 ? "−" : ""}${fmt(Math.abs(r.b.v))}<small>${r.imp != null ? (r.imp < 0 ? "−" : "+") + peso(Math.abs(r.imp)) : esc(r.it.unit)}</small></span><span class="st">${chip(r.b.cls, r.b.cls === "ok" ? "ok" : r.b.cls === "warn" ? "check" : "recount")}</span></div>`; }).join("")}</div>
    <div class="legend"><span>◀ short</span><span>over ▶</span><span class="mut">bar = % off expected · chip = band</span></div>${rows.length > R.length ? `<div class="tiny mut" style="margin-top:6px">${rows.length - R.length} counted item${rows.length - R.length > 1 ? "s have" : " has"} no expected figure yet (not sold 1:1 on UTAK) — see the table.</div>` : ""}`;
}
/* v0.76.0: grams or kilos? asked on the review page, one box per item, before the count can be sent */
const ckSmall = () => { const d = S.draft; return d ? ITEMS.filter(i => smallQty(i.unit, d.lines[i.id]) && (d.smallOk || {})[i.id] !== d.lines[i.id]) : []; };
function ckSmallSet(id, yes) { const d = S.draft, it = Store.item(id); if (!d || !it || d.lines[id] == null) return;
  if (yes) { const q = smallBig(d.lines[id]); d.lines[id] = q; d.text[id] = `${fmt(q)} ${it.unit}`; (d.raw = d.raw || {})[id] = { loose: String(q) }; } (d.smallOk = d.smallOk || {})[id] = d.lines[id]; save(); render(); }
function viewCountSummary() {
  const d = S.draft; if (!d) return viewCount(); const sk = d.skip || {};
  const rows = skVarRows(d.lines, id => { const ex = Store.expected(id); return ex ? ex.value : null; });
  const bad = rows.filter(r => r.b.cls === "bad"), warn = rows.filter(r => r.b.cls === "warn"), ok = rows.filter(r => r.b.cls === "ok"), nob = rows.filter(r => !r.b.cls);
  const scoped = ITEMS.filter(i => ckHas(i.id)); const skipped = scoped.filter(i => d.lines[i.id] == null && sk[i.id]); const missing = scoped.filter(i => d.lines[i.id] == null && !sk[i.id]);
  const imp = rows.filter(r => r.imp != null); const impTot = skSum(imp.map(r => r.imp));
  const val = skSum(rows.filter(r => r.price != null).map(r => r.counted * r.price));
  const tiles = `<div class="grid2">${tile("Counted", rows.length, `of ${scoped.length} on the list`, "")}${tile("On target", ok.length, ok.length ? chip("ok", "within band") : "", "")}${tile("To check", bad.length + warn.length, bad.length ? chip("bad", bad.length + " recount") : warn.length ? chip("warn", warn.length + " a little off") : `<span class="mut">none</span>`, "")}${tile("₱ impact", imp.length ? (impTot < 0 ? "−" : "") + peso(Math.abs(impTot)) : "—", imp.length ? `${imp.length} items with a price · stock value ${peso(val)}` : `<span class="mut">no delivery prices yet</span>`, "")}</div>`;
  const tbl = rows.slice().sort((a, b) => SK_ORDER[a.b.cls] - SK_ORDER[b.b.cls]).map(r => `<tr><td><b>${esc(r.it.name)}</b><div class="tiny mut">${esc(d.text[r.id] || "")}</div></td><td class="n num">${fmt(r.counted)}</td><td class="n num mut">${r.expected != null ? fmt(r.expected) : "—"}</td><td class="n">${r.b.cls ? chip(r.b.cls, r.b.label) : `<span class="chip">no base</span>`}</td></tr>`).join("");
  const small = ckSmall();
  return shell("Review the count", `${rows.length} items · sales to ${dayName(Store.salesThrough())}`, `
    ${small.map(i => smallBox(i.unit, d.lines[i.id], `ckSmallSet('${esc(i.id)}',true)`, `ckSmallSet('${esc(i.id)}',false)`, `ckRecount('${esc(i.id)}')`, i.name)).join("")}
    ${bad.length ? `<div class="alert bad">▲ ${bad.length} item${bad.length > 1 ? "s" : ""} far from expected — recount them or say why in the note.</div>` : warn.length ? `<div class="alert warn">▲ ${warn.length} item${warn.length > 1 ? "s" : ""} a little off — say why in the note if you know.</div>` : rows.length && !nob.length ? `<div class="alert ok">✓ Counted items match what was expected.</div>` : ""}
    ${missing.length ? `<div class="alert warn">○ ${missing.length} item${missing.length > 1 ? "s" : ""} ${d.kind === "spot" ? "you chose" : "on the list"} not counted yet.</div>` : ""}
    ${d.kind === "spot" ? `<div class="tiny mut">Daily count: only these items are sent. Every other item stays as it is.</div>` : ""}
    ${tiles}
    ${rows.some(r => r.b.v != null) ? `<section class="card"><h2>Counted vs expected <span class="tiny mut">biggest gaps first</span></h2>${skDiverge(rows)}</section>` : ""}
    <section class="card"><h2>All counted items</h2><div class="tscroll"><table class="t"><thead><tr><th>Item</th><th class="n">Counted</th><th class="n">Expected</th><th class="n">Variance</th></tr></thead><tbody>${tbl}</tbody></table></div></section>
    ${bad.length || warn.length ? `<section class="card"><h3>Recount</h3><div class="chips">${bad.concat(warn).map(r => `<button class="chip ${r.b.cls}" onclick="ckRecount('${esc(r.id)}')"><i class="dot"></i>${esc(r.it.name)}</button>`).join("")}</div></section>` : ""}
    ${missing.length ? `<section class="card"><h3>Not counted (${missing.length})</h3><div class="chips">${missing.map(i => `<button class="chip" onclick="ckRecount('${esc(i.id)}')">${esc(i.name)}</button>`).join("")}</div></section>` : ""}
    ${skipped.length ? `<section class="card"><h3>Skipped (${skipped.length})</h3><div class="small mut">${skipped.map(i => esc(i.name)).join(" · ")} — sent as not counted.</div></section>` : ""}
    <div class="field"><label>Note</label><textarea class="in" id="cnote" oninput="S.draft.note=this.value" placeholder="e.g. 2 Coke Zero given to guests">${esc(d.note || "")}</textarea></div>
    <div class="bottom-act"><button class="btn primary full" ${rows.length && !small.length ? "" : "disabled"} onclick="submitCount()">Send the count</button></div>
    ${small.length ? `<div class="tiny mut" style="text-align:center">First answer the ${small.length === 1 ? "yellow box" : small.length + " yellow boxes"} at the top.</div>` : ""}
    <div class="tiny mut">Expected = last count + received − sold (UTAK, items sold 1:1). Green within 1 unit or 2 %, amber within 2 units or 3 %, red beyond.</div>`, { back: "#/count" });
}

/* ---------- RECEIVE ---------- */
function skPriceFlag(id, price, base) {
  if (price == null) return ""; const hist = Store.prices(id); const lp = base || hist[hist.length - 1]; if (!lp) return `<span class="tiny mut">first price</span>`;
  const p = (price - lp.price) / lp.price; const tt = `Price per ${Store.item(id).unit}|` + hist.slice(-4).map(h => `${dayName(h.day)} ${skP(h.price)}`).join(" · ") + ` → now ${skP(price)}`;
  if (Math.abs(p) < SK_PRICE_TOL) return `<span class="pf flat" data-tt="${esc(tt)}"><i>▬</i>same as ${esc(dayName(lp.day))}</span>`;
  return `<span class="pf ${p > 0 ? "up" : "down"} ${Math.abs(p) >= .1 ? "big" : ""}" data-tt="${esc(tt)}"><i>${p > 0 ? "▲" : "▼"}</i>${Math.round(Math.abs(p) * 100)}% vs ${esc(dayName(lp.day))} (${skP(lp.price)})</span>`;
}
/* v0.31 (2026-11-26) Receive copies the invoice line as printed: invoice qty × inside each, and the line amount.
   The app works out the units and the price per unit, so the crew never divides (Stefan: they must stay inside the app).
   "Inside each" is typed per delivery from the invoice ("CASE X 12") and never stored on the item: a supplier can change its box.
   Then the crew counts what came and ticks it; the lines are checked against the total on the receipt (with or without 12 % VAT). */
function skLastInside(id, sup) {   /* last delivery of this item from this supplier: the ×N in its text */
  const rs = (S.receipts || []).filter(r => r.supplier === sup && (r.lines || []).some(l => l.item === id)).sort((a, b) => a.day < b.day ? 1 : -1);
  for (const r of rs) { const l = r.lines.find(x => x.item === id); const m = /×\s*([\d.]+)/.exec((l && l.text) || ""); if (m) return +m[1]; } return null; }
/* v0.32: a line can come in one of the item's other pack sizes (l.pk = its place in it.packs). The fields stay in that pack;
   qty and price are kept in the item's count unit, like every other line (6 jars of 900 g = 1.8 pail). */
function skPk(l) { const a = padAlt(Store.item(l.item)); return l.pk != null && a[l.pk] ? a[l.pk] : null; }
function skF(l) { const p = skPk(l); return p ? p.per / Store.item(l.item).per : 1; }                       /* one of that pack, in count units */
function skU(l) { const it = Store.item(l.item), p = skPk(l); return p ? altLabel(it, p) : it.unit; }
function skQ(n, l) { return Math.round(n * skF(l) * 1e4) / 1e4; }                                           /* packs on the line → count units */
function skInvP(l) { const o = parseFloat(l.outer), e = parseFloat(l.inside); return o > 0 && e > 0 ? Math.round(o * e * 1000) / 1000 : null; }   /* invoice qty in the line's own pack */
function skInv(l) { const n = skInvP(l); return n == null ? null : skQ(n, l); }
function skAmt(l) { return l.amt === "" || l.amt == null || isNaN(parseFloat(l.amt)) ? null : parseFloat(l.amt); }
function skRcCalc(l) {   /* fields → qty (what came, count units), price (per count unit as billed), text (kept on the receipt line) */
  const it = Store.item(l.item), inv = skInv(l), amt = skAmt(l);
  if (!l.gotEdited) l.qty = inv; l.price = amt != null && inv ? amt / inv : null;
  l.text = inv ? `${fmt(parseFloat(l.outer))} × ${fmt(parseFloat(l.inside))} ${skU(l)} on invoice${l.qty != null && l.qty !== inv ? ` · came ${fmt(Math.round(l.qty / skF(l) * 1000) / 1000)}` : ""}` : ""; }
function skRcSet(i, k, v) { const l = rc.lines[i]; if (!l) return; l[k] = v; if (k === "inside") l.insideAuto = false; if (k === "got") { const g = parseFloat(v); l.gotEdited = v !== "" && !isNaN(g); l.qty = l.gotEdited ? skQ(g, l) : skInv(l); l.counted = l.gotEdited || l.counted; } if (k === "pk") { l.gotEdited = false; l.got = ""; } if (k === "outer" || k === "inside" || k === "pk") l.counted = false; skRcCalc(l); render(); }
/* v0.76.0: grams or kilos? the invoice quantity or what came is under 30 g / ml and nobody has answered yet */
function skSmall(l) { const it = Store.item(l.item); if (!it || l.pk != null || rc.kind === "pullout") return null; const inv = skInv(l);
  const q = smallQty(it.unit, inv) ? inv : smallQty(it.unit, l.qty) ? l.qty : null; return q != null && l.smallOk !== q ? q : null; }
function skSmallYes(i) { const l = rc.lines[i], it = Store.item(l.item), o = parseFloat(l.outer), e = parseFloat(l.inside);
  if (smallQty(it.unit, skInv(l))) { if (e !== 1 && e < SMALL_MAX) l.inside = String(smallBig(e)); else l.outer = String(smallBig(o)); skRcCalc(l); }
  if (smallQty(it.unit, l.qty)) { l.qty = smallBig(l.qty); l.gotEdited = true; skRcCalc(l); } render(); }
function skRcLine(id, extra) { const ins = rc.supplier ? skLastInside(id, rc.supplier) : null;
  return Object.assign({ item: id, outer: "", inside: ins != null ? String(ins) : "", insideAuto: ins != null, amt: "", qty: null, price: null, text: "", counted: false, gotEdited: false }, extra || {}); }
function skRcPad(id) { if (!id || !Store.item(id)) return; if (rc.lines.some(l => l.item === id)) { toast("Already on the list."); return; } rc.lines.push(skRcLine(id)); render(); }
function skRcCheck(lines, total) {   /* the line amounts against the total on the receipt: same, or same plus 12 % VAT */
  const priced = lines.filter(l => skAmt(l) != null); if (!lines.length || priced.length < lines.length || isNaN(total)) return null;
  const sum = Math.round(skSum(priced.map(skAmt)) * 100) / 100, vat = Math.round(sum * 12) / 100;
  if (Math.abs(sum - total) <= 0.05) return { ok: true, txt: `Lines ${skP(sum)} = total on the receipt ✓` };
  if (Math.abs(sum + vat - total) <= 0.5) return { ok: true, txt: `Lines ${skP(sum)} + 12% VAT ${skP(vat)} = ${skP(total)} ✓` };
  return { ok: false, txt: `Lines add up to ${skP(sum)} (${skP(sum + vat)} with 12% VAT), but the total is ${skP(total)}. Check each line amount and the total.` }; }
/* ---------- v0.33 (2026-11-26) read the invoice from the photo ----------
   Stefan: "I would like that they just photograph the invoice, and the things are auto-filled."
   The edge function invoice-read looks at the photo and the store's item list and answers with the same fields the crew types:
   invoice qty, inside each, line amount, the pack it came in, plus supplier, total and invoice number. Nothing is saved by the read:
   the lines land in the form, marked "from the photo", and the crew still checks each one and ticks Counted.
   Switched on per database: os_setting invoice_read = true (set once the API key is stored). Off: the screen is as before. */
const skReaderOn = () => typeof sb !== "undefined" && typeof OS_SETTINGS !== "undefined" && !!OS_SETTINGS && OS_SETTINGS.invoice_read === true;
async function skReadInvoice() {
  if (!rc || !rc.photo || !skReaderOn() || (rc.read && rc.read.busy)) return render();
  const body = { store: skStore(), supplier: rc.supplier || null }; const local = PHOTO_BIG[rc.photo] || S.photos[rc.photo];
  if (local && String(local).startsWith("data:")) body.image = local;
  else { const path = typeof Sync !== "undefined" && Sync.photos ? Sync.photos[rc.photo] : null; if (!path) { toast("That photo is not on this device."); return; } body.photo_path = path; }
  const mine = rc; rc.read = { busy: true }; render();
  let data = null, error = null; try { ({ data, error } = await sb.functions.invoke("invoice-read", { body })); } catch (e) { error = e; }
  if (error && !data && error.context && typeof error.context.json === "function") { try { data = await error.context.json(); } catch (e) { /* no readable answer */ } }   /* a refusal (not switched on, not signed in) carries its reason in the body */
  if (rc !== mine) return;   /* the form was closed or saved meanwhile */
  if (error || !data || !data.ok) rc.read = { failed: (data && data.error) || "The reader is not reachable right now. Type the lines by hand." };
  else skApplyReading(data);
  render();
}
function skApplyReading(d) {
  const out = { n: 0, unsure: 0, skipped: [], problem: d.problem || null, readable: d.readable !== false, supplierPrinted: null };
  if (!out.readable) { rc.read = out; return; }
  (d.lines || []).forEach(x => { const it = x.item ? Store.item(x.item) : null; if (!it) { out.skipped.push(x); return; }
    const pk = x.pack != null && padAlt(it)[x.pack] ? x.pack : null; if (rc.lines.some(l => l.item === it.id && (l.pk == null ? null : l.pk) === pk)) return;   /* already on the list */
    if (x.invoice_qty != null && x.inside_each != null && x.inside_each < 1) { x.invoice_qty = Math.round(x.invoice_qty * x.inside_each * 1000) / 1000; x.inside_each = 1; }   /* "800 × 0.001" (grams on a kg item) reads as 0.8 × 1 */
    const l = skRcLine(it.id, { outer: x.invoice_qty != null ? String(x.invoice_qty) : "", inside: x.inside_each != null ? String(x.inside_each) : "", insideAuto: false, amt: x.amount != null ? String(x.amount) : "", pk,
      fromPhoto: true, unsure: !x.sure, photoNote: x.note || null, printed: x.printed || "" });
    skRcCalc(l); rc.lines.push(l); out.n++; if (!x.sure) out.unsure++; });
  if (!rc.supplier && d.supplier && SUPPLIERS.includes(d.supplier)) { rc.supplier = d.supplier; rc.pay_mode = skDefaultPay(d.supplier, rc.kind) || rc.pay_mode; }
  if (!rc.supplier) out.supplierPrinted = d.supplier_printed || null;
  if ((rc.total === "" || rc.total == null) && d.total != null) { rc.total = String(d.total); out.total = rc.total; }      /* remembered so the form can say "from the photo" until the crew changes it */
  if (!rc.invoice && d.invoice_no) { rc.invoice = String(d.invoice_no); out.invoice = rc.invoice; }
  if (skDesk() && !rc.edit && d.day && d.day <= today()) rc.day = d.day;   /* the office may date a receipt; a store receives today */
  rc.read = out;
}
function skReadCard() {
  if (!rc || !rc.photo || !skReaderOn() || rc.kind === "pullout") return ""; const r = rc.read;
  if (!r) return `<div class="rread"><button class="btn" onclick="skReadInvoice()">${ic("camera-01")} Read the invoice from the photo</button><div class="tiny mut">Fills the lines, the total and the invoice number. You check them.</div></div>`;
  if (r.busy) return `<div class="alert info rread">Reading the invoice… about half a minute. You can pick the supplier meanwhile.</div>`;
  const again = `<button class="chip" onclick="rc.read=null;skReadInvoice()">Read again</button>`;
  if (r.failed) return `<div class="alert warn rread">${esc(r.failed)} ${again}</div>`;
  if (!r.readable) return `<div class="alert warn rread">The photo could not be read as an invoice${r.problem ? ": " + esc(r.problem) : "."} Take a sharper photo, or type the lines. ${again}</div>`;
  const q = x => `${x.invoice_qty != null ? fmt(x.invoice_qty) : "?"}${x.inside_each != null && x.inside_each !== 1 ? " × " + fmt(x.inside_each) : ""}`;
  return `<div class="alert ${r.n && !r.unsure && !r.skipped.length ? "ok" : "info"} rread"><b>${r.n ? `${r.n} line${r.n === 1 ? "" : "s"} filled from the photo.` : "No line could be matched to an item."}</b> ${r.n ? (rc.edit ? "Check each one against the photo, then save." : "Check each one against the paper, then count and tick.") : ""}
    ${r.unsure ? `<div class="band-warn tiny" style="margin-top:4px">${r.unsure} line${r.unsure === 1 ? " is" : "s are"} marked "not sure". Look at ${r.unsure === 1 ? "it" : "them"} first.</div>` : ""}
    ${r.supplierPrinted ? `<div class="tiny" style="margin-top:4px">Supplier on the paper: <b>${esc(r.supplierPrinted)}</b>. Pick it in the list.</div>` : ""}
    ${r.problem ? `<div class="tiny" style="margin-top:4px">${esc(r.problem)}</div>` : ""}
    ${r.skipped.length ? `<div class="tiny" style="margin-top:6px"><b>On the paper, but not on the item list</b> (add with "Any item"):${r.skipped.map(x => `<div>· ${esc(x.printed || "?")} · ${q(x)}${x.amount != null ? " · " + skP(x.amount) : ""}</div>`).join("")}</div>` : ""}</div>`;
}

/* v0.12 money side of a delivery: paid now (expense, from which fund) or bill (supplier on terms → 1–15 / 16–end run) */
function skDefaultPay(sup, kind) { if (kind === "purchase") return "paid_now"; const i = SUPPLIER_INFO[sup]; return i && i.pay_mode === "terms" ? "bill" : i && i.pay_mode === "paid_now" ? "paid_now" : null; }
/* v0.62.0 (Stefan, 16 Dec: nine Burger Kong deliveries of "paid now" suppliers were saved as bills): a supplier set to "paid now" asks before Bill is taken */
const skCashSup = () => { const i = SUPPLIER_INFO[rc.supplier]; return rc.kind === "delivery" && !!i && i.pay_mode === "paid_now"; };
function skPickBill() { if (skCashSup() && rc.bill_sure !== rc.supplier) { rc.bill_ask = true; render(); return; } rc.pay_mode = "bill"; render(); }
function skBillAnswer(paid) { rc.bill_ask = false; if (paid) { rc.pay_mode = "paid_now"; rc.bill_sure = null; } else { rc.bill_sure = rc.supplier; rc.pay_mode = "bill"; } render(); }
function skBillAsk() {
  if (!skCashSup()) return "";
  if (rc.bill_ask) return `<div class="alert warn" style="margin-top:8px"><b>${esc(rc.supplier)} is normally paid in cash.</b> Was this delivery paid already?
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn primary sm" onclick="skBillAnswer(true)">Yes, it was paid</button><button class="btn sm" onclick="skBillAnswer(false)">No, not paid yet: bill</button></div></div>`;
  if (rc.pay_mode === "bill") return `<div class="tiny mut" style="margin-top:4px">${esc(rc.supplier)} is normally paid in cash. <a href="#" onclick="skBillAnswer(true);return false">It was paid: change to Paid now</a></div>`;
  return "";
}
function skPickSupplier(s) { rc.supplier = s; rc.pay_mode = skDefaultPay(s, rc.kind) || rc.pay_mode; rc.po = null; render(); }
function skOrdToCount(it, qty, unit) {   /* an order line (buy units) → the count units the pad and the stock use */
  if (unit == null || unit === it.unit) return qty; if (unit === it.buyUnit && it.buyQty) return qty * it.buyQty;
  const b = (it.buys || []).find(x => x.unit === unit && x.qty); if (b && it.per) return qty * b.qty / it.per; return null; }   /* unknown size: the crew counts what came */
function skRcFix(i) { const l = rc.lines[i]; openPad(l.item, "receive", (qty, text) => { if (!qty) return; l.qty = qty; l.text = (l.text || "").split(" · ")[0] + " · came " + text; }); }
function skOpenOrders(sup) { return (S.orders || []).filter(o => o.supplier === sup && (o.status === "approved" || o.status === "requested")); }
function skLoadOrder(id) { const o = (S.orders || []).find(x => x.id === id); if (!o) return; rc.po = id;
  o.lines.forEach(l => { const it = Store.item(l.item); if (!it || rc.lines.some(x => x.item === l.item)) return; const q = skOrdToCount(it, l.qty, l.unit); const single = l.unit == null || l.unit === it.unit;
    const x = skRcLine(l.item, { outer: String(l.qty), _ordered: q }); if (single) { x.inside = "1"; x.insideAuto = false; } skRcCalc(x); rc.lines.push(x); });   /* v0.31: the order fills the invoice qty; "inside each" comes from the last delivery and is checked against the invoice */
  render(); }
function skShort() { if (!rc.po) return []; const o = (S.orders || []).find(x => x.id === rc.po); if (!o) return [];
  return o.lines.map(l => { const it = Store.item(l.item); if (!it) return null; const want = skOrdToCount(it, l.qty, l.unit); if (want == null) return null; const got = rc.lines.filter(x => x.item === l.item).reduce((a, x) => a + x.qty, 0); return got < want ? { it, want, got } : null; }).filter(Boolean); }
/* v0.71.0 (migration 099; Stefan, 20 Dec: "Add the same warning to Receive"): is a delivery of the same store, supplier, day and amount already in,
   from the store or from the office? Asked once supplier and total are there, and again at Save. The phone's own records are looked at too, so it
   also works offline for what this phone knows. A check that fails or takes over 4 seconds never stops a save. Editing is not asked. */
const rcSameKey = () => JSON.stringify([skStore(), rc.kind, rc.supplier, rc.day || today(), parseFloat(rc.total), (rc.invoice || "").trim()]);
const rcSameId = s => s.key + s.list.map(r => r.ref).join();
const rcSameOpen = () => !!rc && !rc.edit && !!rc.same && rc.same.key === rcSameKey() && rc.same.list.length > 0 && rc.sameOk !== rcSameId(rc.same);
const rcSameNum = t => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
async function rcSameCheck(again) {
  const mine = rc; if (!rc || rc.edit || rc.kind === "pullout" || !rc.supplier || !(parseFloat(rc.total) > 0)) return;
  const key = rcSameKey(); if (!again && (rc.sameAsked === key)) return; rc.sameAsked = key;
  const day = rc.day || today(), total = Math.round(parseFloat(rc.total) * 100) / 100, inv = rcSameNum(rc.invoice);
  const list = (S.receipts || []).filter(r => r.kind !== "pullout" && r.day === day && String(r.supplier || "").toLowerCase() === rc.supplier.toLowerCase() && Math.abs((+r.total || 0) - total) < 0.005 && !(inv && rcSameNum(r.invoice) && rcSameNum(r.invoice) !== inv))
    .map(r => ({ ref: r.id, total: +r.total, invoice: r.invoice, pay_mode: r.pay_mode, by: r.by, at: null, what: (r.lines || []).map(l => (Store.item(l.item) || {}).name).filter(Boolean).join(", ") || r.description || "photo only", items: (r.lines || []).length > 0 }));
  if (typeof sb !== "undefined" && sb.rpc && !(window.OS_LOADED && window.OS_LOADED.dev)) { try {
    const r = await Promise.race([sb.rpc("os_same_entry", { p_store: skStore(), p_supplier: rc.supplier, p_day: day, p_amounts: [total], p_invoice: (rc.invoice || "").trim() || null, p_texts: null, p_client: "receive" }), new Promise(ok => setTimeout(() => ok({ error: "slow" }), 4000))]);
    if (!r.error) (r.data || []).forEach(x => { const i = list.findIndex(l => l.ref === x.ref); if (i >= 0) list[i] = x; else list.push(x); }); } catch (e) { } }
  if (rc !== mine || rcSameKey() !== key) return;
  const none = !list.some(r => r.items); list.forEach(r => { r.needItems = none; }); rc.same = { key, list }; if (list.length && /^#\/receive/.test(location.hash)) render(); }
function rcSameBox() {
  if (!rcSameOpen()) return ""; const L = rc.same.list;
  return `<div class="alert warn" id="rcsame"><b>Already entered?</b> ${esc(skStoreName())} has ${L.length === 1 ? "an entry" : L.length + " entries"} with the same supplier, day and amount:
    ${sameEntryRows(L)}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm primary" onclick="rcSameYes()">Same one: do not save</button><button class="btn sm" onclick="rc.sameOk=rcSameId(rc.same);render()">No, another one</button></div></div>`; }
function rcSameYes() { rc = null; toast("Not saved. The entry that is already in stays."); go("#/stock"); }
async function rcSaveAsk() {
  const mine = rc; if (!rc || rc.asking) return; if (rc.edit) return rcSave();
  rc.asking = true; render(); await rcSameCheck(true); if (rc !== mine) return; rc.asking = false;
  if (rcSameOpen()) { render(); const b = document.getElementById("rcsame"); if (b) b.scrollIntoView({ block: "center" }); return; }
  rcSave(); }
function viewReceive() {
  ylLoad(); if (typeof stdLoad === "function") stdLoad();   /* v0.51: daily deliveries (standing-v2.js) */
  if (!rc) rc = { kind: "delivery", supplier: "", lines: [], photo: null, amount: "", total: "", invoice: "", pay_mode: null, pay_source: "store_fund", po: null, location: role() === "walk" && !financeLogin() ? "STO" : skStore(), day: today(), edit: null };
  const desk = skDesk();   /* v0.29: the office (owners, Cherry, Chris, Hannah) can date a receipt and adds the items to photo-only deliveries */
  if (rc.kind === "pullout") return skPullout();   /* v0.13.1: a pull-out is a transfer (both sides record it, transfer-v2.js); Receive shows what waits and opens the form only on a tap */
  const srcs = SUPPLIERS;
  const locRow = role() === "walk" && !financeLogin() ? `<div class="alert info">Delivered to <b>D'Mall Storage</b>. The store records its pull-out under Stock in / out; the office confirms the release.</div>`
    : `<section class="card"><div class="field"><label>Delivered to</label><div class="chips">${[[skStore(), skStoreName()]].concat(skStore() === "STO" ? [] : [["STO", "D'Mall Storage"]]).concat(skStore() === "P99" ? [["DC", "Dragon Crepe (keeps P99 meat)"]] : []).map(([c, l]) => `<button class="chip ${rc.location === c ? "info" : ""}" onclick="rc.location='${c}';render()">${esc(l)}</button>`).join("")}</div>${rc.location !== skStore() ? `<div class="tiny mut" style="margin-top:6px">Goods held at ${esc(locName(rc.location))} for ${esc(skStoreName())}; they reach the store's stock through a transfer.</div>` : ""}</div></section>`;
  const recent = [...new Set(S.receipts.filter(r => r.kind === rc.kind).sort((a, b) => a.day < b.day ? 1 : -1).map(r => r.supplier))].filter(s => srcs.includes(s)).slice(0, 6);
  const freq = {}; S.receipts.filter(r => r.supplier === rc.supplier).forEach(r => r.lines.forEach(l => freq[l.item] = (freq[l.item] || 0) + 1));
  const usual = Object.keys(freq).sort((a, b) => freq[b] - freq[a]).filter(id => Store.item(id) && !rc.lines.some(l => l.item === id)).slice(0, 8);
  const itemOpts = ITEMS.filter(i => i.cat !== "prep (made here)" && (!rc.supplier || !i.supplier || i.supplier === rc.supplier || rc.kind !== "delivery")).map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join("");
  const lines = rc.lines.map((l, i) => { const it = Store.item(l.item); const lp = Store.lastPrice(l.item); const amt = skAmt(l); const alts = padAlt(it), pk = skPk(l), f = skF(l);
    const inv = skInvP(l), u = esc(pk ? pk.unit : it.unit), uL = esc(skU(l)), got = l.qty != null ? Math.round(l.qty / f * 1000) / 1000 : null;   /* v0.32: inv, got and the labels are in the pack the line came in */
    const base = inv && it.per && it.per !== 1 ? ` <span class="mut">(${fmt(skInv(l) * it.per)} ${esc(it.base)})</span>` : "";
    const yl = rc.kind !== "pullout" && it.yld && l.qty > 0 ? ` · <span class="band-ok">usable ${ylPct(it.yld)} = ${fmt(Math.round(l.qty * it.yld * 1000) / 1000)} ${esc(it.unit)} into stock</span>` : "";   /* v0.45 */
    const pkRow = alts.length && rc.kind !== "pullout" ? `<div class="rpk"><span class="tiny mut">Came as</span><div class="chips"><button class="chip ${pk ? "" : "info"}" onclick="skRcSet(${i},'pk',null)">${esc(`${it.unit} ${fmt(it.per)} ${it.base}`)}</button>${alts.map((a, j) => `<button class="chip ${l.pk === j ? "info" : ""}" onclick="skRcSet(${i},'pk',${j})">${esc(altLabel(it, a))}</button>`).join("")}</div></div>` : "";
    const countRow = inv ? `<div class="rcount ${l.counted ? "ok" : ""}"><label class="rtick"><input type="checkbox" ${l.counted ? "checked" : ""} onchange="rc.lines[${i}].counted=this.checked;render()"> <span>Counted</span></label>
        <label class="rpin"><span>came</span><input class="in num" inputmode="decimal" aria-label="${u}s that came" value="${got != null ? got : ""}" onchange="skRcSet(${i},'got',this.value)"><span class="tiny mut">${u}</span></label>
        ${got != null && got < inv ? `<span class="band-warn tiny">${fmt(Math.round((inv - got) * 1000) / 1000)} ${u} short of the invoice</span>` : got > inv ? `<span class="band-warn tiny">${fmt(Math.round((got - inv) * 1000) / 1000)} ${u} more than the invoice</span>` : `<span class="tiny mut">count the ${u}s, then tick</span>`}</div>` : "";
    const ph = l.fromPhoto && !l.counted ? "auto" : "";   /* v0.33: filled from the photo and not counted yet */
    return `<div class="rline"><div class="main"><div class="name">${esc(it.name)}</div><div class="meta">${inv ? `= <b class="ink2">${fmt(inv)} ${uL}</b>${base}${l.price != null ? ` · ${skP(l.price * f)} per ${u}` : ""}${yl}` : `Copy the line from the invoice`}</div>
        ${l.fromPhoto ? `<div class="tiny ${l.unsure ? "band-warn" : "mut"}">From the photo${l.printed ? `: ${esc(l.printed)}` : ""}${l.unsure ? ` · not sure${l.photoNote ? ": " + esc(l.photoNote) : ""}` : ""}</div>` : ""}</div>
      <button class="btn ghost danger rx" onclick="rc.lines.splice(${i},1);render()" aria-label="Remove ${esc(it.name)}">${ic("x-close")}</button>
      ${pkRow}
      ${rc.kind !== "pullout" ? `<div class="rinv"><label class="rpin ${ph}"><span>Invoice qty</span><input class="in num" inputmode="decimal" aria-label="Quantity on the invoice for ${esc(it.name)}" placeholder="e.g. 2" value="${esc(l.outer)}" onchange="skRcSet(${i},'outer',this.value)"></label>
        <span class="rx2">×</span><label class="rpin ${l.insideAuto || ph ? "auto" : ""}"><span>inside each</span><input class="in num" inputmode="decimal" aria-label="${u}s inside each on the invoice" placeholder="1" value="${esc(l.inside)}" onchange="skRcSet(${i},'inside',this.value)"><span class="tiny mut">${u}</span></label>
        <div class="tiny mut rhint">${l.insideAuto ? `×${esc(l.inside)} from the last delivery: check the invoice` : `Invoice says CASE X 12 → type 12 · single ${u}s → 1`}</div>
        <label class="rpin ${ph}"><span>Line amount ₱</span><input class="in num ramt" inputmode="decimal" aria-label="Amount column for ${esc(it.name)}" placeholder="${lp && inv ? fmt(Math.round(lp.price * skInv(l) * 100) / 100) : "amount"}" value="${esc(l.amt)}" onchange="skRcSet(${i},'amt',this.value)"></label>
        <div class="pflag">${l.price != null ? skPriceFlag(l.item, l.price) : lp ? `<span class="tiny mut">last ${skP(lp.price * f)} per ${u} on ${esc(dayName(lp.day))}</span>` : `<span class="tiny mut">no earlier price</span>`}</div></div>` : ""}
      ${skSmall(l) != null ? `<div style="grid-column:1/-1">${smallBox(it.unit, skSmall(l), `skSmallYes(${i})`, `rc.lines[${i}].smallOk=skSmall(rc.lines[${i}]);render()`)}</div>` : ""}
      ${rc.kind !== "pullout" && !rc.edit ? countRow : ""}
      ${it.sizeUnknown ? `<div class="tiny" style="grid-column:1/-1;margin-top:6px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="${l.size > 0 || l.noSize ? "band-ok" : "band-warn"}">One ${esc(it.unit)} holds</span><input class="in num" inputmode="decimal" style="width:96px" aria-label="Size of one ${esc(it.unit)} in ${esc(it.base)}" placeholder="size" value="${l.size > 0 ? l.size : ""}" onchange="rc.lines[${i}].size=this.value===''?null:parseFloat(this.value);rc.lines[${i}].noSize=false;render()"><span>${esc(it.base)}</span><label style="display:flex;gap:4px;align-items:center"><input type="checkbox" ${l.noSize ? "checked" : ""} onchange="rc.lines[${i}].noSize=this.checked;render()"> not printed</label></div>` : ""}
      ${it.expiry && rc.kind !== "pullout" ? `<div class="tiny" style="grid-column:1/-1;margin-top:6px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="${l.exp ? "band-ok" : "mut"}">Expires</span><input class="in" type="date" style="width:170px" aria-label="Expiry date of ${esc(it.name)}" value="${esc(l.exp || "")}" onchange="rc.lines[${i}].exp=this.value||null;render()"><span class="mut">from the label (optional)</span></div>` : ""}
</div>`; }).join("");
  const priced = rc.lines.filter(l => l.price != null); const tot = skSum(priced.map(l => skAmt(l) != null ? skAmt(l) : l.price * l.qty)); const flags = priced.filter(l => { const lp = Store.lastPrice(l.item); return lp && Math.abs((l.price - lp.price) / lp.price) >= SK_PRICE_TOL; });
  const short = skShort(); const totOk = rc.total !== "" && !isNaN(parseFloat(rc.total)) && parseFloat(rc.total) >= 0; rcSameCheck();
  const need = []; if (!rc.supplier) need.push(rc.kind === "pullout" ? "where from" : "supplier"); if (!rc.lines.length && (rc.kind !== "delivery" || !rc.photo || rc.edit)) need.push(rc.kind === "delivery" ? "at least one item, or the photo" : "at least one item"); if (rc.lines.some(l => !(skInv(l) > 0) && !(l.qty > 0))) need.push("invoice qty × inside each on every line"); else if (rc.lines.some(l => !(l.qty > 0))) need.push("what came on every line");
  if (rc.lines.some(l => skSmall(l) != null)) need.push("grams or kilos (answer the yellow box)");
  if (!rc.edit && rc.lines.some(l => skInv(l) > 0 && !l.counted)) need.push("count every line and tick Counted");
  if (rc.lines.some(l => { const it = Store.item(l.item); return it && it.sizeUnknown && !(l.size > 0) && !l.noSize; })) need.push("the size from the label (or tick not printed)");
  if (!totOk) need.push("total ₱"); if (!rc.pay_mode) need.push("paid now or bill"); if (rc.kind !== "pullout" && !rc.photo) need.push("photo");
  const steps = [[!!rc.supplier, rc.kind === "pullout" ? "From" : "Supplier"], [rc.lines.length > 0, "Items"], [totOk && !!rc.pay_mode, "Money"], [rc.kind === "pullout" || !!rc.photo, "Photo"]];
  const todo = desk && !rc.edit ? skToItemise() : [];
  const queue = todo.length ? `<section class="card"><h2>Add the items <span class="tiny mut">${todo.length} saved with only a photo</span></h2><div class="list">${todo.slice(0, 12).map(r => `<button class="row tap" onclick="skRcEdit('${r.id}')"><div class="main"><div class="name">${esc(r.supplier || "—")} · ${esc(dayName(r.day))}</div><div class="meta">${r.total != null ? peso(r.total) + " · " : ""}${r.pay_mode === "bill" ? "bill" : "paid now"}${r.invoice ? " · " + esc(r.invoice) : ""}</div></div>${r.photo ? thumb(r.photo) : ""}<span class="chip warn"><i class="dot"></i>items</span></button>`).join("")}</div></section>` : "";
  return shell(rc.edit ? rc.back ? "Edit delivery" : "Add the items" : "Receive", rc.edit ? `${esc(rc.supplier || "")} · ${esc(dayName(rc.day))}` : dayLong(today()), `${queue}
    ${rc.edit && rc.photo ? `<div>${thumb(rc.photo, "big")}</div><div class="tiny mut">${skReaderOn() ? "Let the app read the photo, or type what it shows" : "Type what the photo shows"}, then save. The total and payment stay as the store entered them; correct them if the paper says otherwise.</div>${skReadCard()}` : ""}
    <ol class="rsteps">${steps.map(([ok, l], i) => `<li class="${ok ? "ok" : ""}"><span>${ok ? "✓" : i + 1}</span><em class="rl">${l}</em></li>`).join("")}</ol>
    ${rc.edit ? "" : `<div class="seg">${RECEIPT_KINDS.map(([k, l]) => `<button class="btn ${rc.kind === k ? "on" : ""}" onclick="${k === "pullout" ? "rc.kind='pullout';render()" : `rc.kind='${k}';rc.supplier='';rc.po=null;rc.pay_mode=${k === "purchase" ? "'paid_now'" : "null"};render()`}">${esc(l.split(" (")[0])}</button>`).join("")}</div>
    <div class="tiny mut">Not for stock (uniform, repair, decoration)? Use <a href="#/purchases">Purchases</a>.</div>`}
    ${skReaderOn() && !rc.edit ? `<section class="card"><h2>Start with the photo <span class="tiny mut">the app fills in the lines</span></h2>
      <div>${photoPick(rc.kind === "purchase" ? "Photo of the receipt" : "Photo of the invoice", "rc.photo=id;rc.read=null;skReadInvoice()", rc.photo)}${thumb(rc.photo, "big")}</div>${skReadCard()}</section>` : ""}
    ${locRow}
    <section class="card"><div class="field"><label>${rc.kind === "pullout" ? "From" : "Supplier / store"}</label><select class="in" onchange="skPickSupplier(this.value)"><option value="">— choose —</option>${srcs.map(s => `<option ${rc.supplier === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></div>
      ${recent.length ? `<div class="chips" style="margin-top:8px">${recent.map(s => `<button class="chip ${rc.supplier === s ? "info" : ""}" onclick="skPickSupplier(${esc(JSON.stringify(s))})">${esc(s)}</button>`).join("")}</div>` : ""}
      ${typeof supNewForm === "function" && ["master", "admin", "lead", "walk"].includes(role()) ? (supNew ? supNewForm(true) : `<button class="chip" style="margin-top:8px" onclick="supNew={};render()">+ New supplier</button>`) : ""}
      ${rc.supplier && skOpenOrders(rc.supplier).length ? `<div class="alert info" style="margin-top:10px">Ordered from ${esc(rc.supplier)}: ${skOpenOrders(rc.supplier).map(o => `<button class="chip ${rc.po === o.id ? "info" : ""}" onclick="skLoadOrder('${o.id}')">${rc.po === o.id ? "✓ " : ""}order of ${esc(dayName(o.day))} · ${o.lines.length} item${o.lines.length === 1 ? "" : "s"}${o.status === "requested" ? " · not approved yet" : ""}</button>`).join(" ")}<div class="tiny mut" style="margin-top:4px">Tap to fill in what was ordered, then correct what really came.</div></div>` : ""}${typeof stdReceiveHTML === "function" ? stdReceiveHTML() : ""}</section>
    <section class="card"><h2>Items <span class="tiny mut">${rc.lines.length} line${rc.lines.length === 1 ? "" : "s"}${priced.length ? ` · ${peso(tot)}` : ""}</span></h2>
      ${usual.length ? `<div class="tiny mut" style="margin-bottom:6px">Usually from ${esc(rc.supplier)} — tap to add</div><div class="chips">${usual.map(id => `<button class="chip" onclick="skRcPad('${id}')">+ ${esc(Store.item(id).name)}</button>`).join("")}</div>` : ""}
      <div class="field" style="margin-top:10px"><label>Any item</label><div style="display:flex;gap:8px"><select class="in" id="rcitem">${itemOpts}</select><button class="btn primary" onclick="skRcPad(document.getElementById('rcitem').value)">Qty</button></div></div>
      ${lines ? `<div class="list" style="margin-top:10px">${lines}</div>` : `<div class="mut small" style="margin-top:8px">No lines yet.${rc.kind === "delivery" && !rc.edit ? " In a hurry? Save with the photo, the total and paid now or bill: the office adds the items from the photo." : ""}</div>`}
      ${flags.length ? `<div class="alert warn" style="margin-top:10px">▲ ${flags.length} price${flags.length > 1 ? "s" : ""} changed by ${Math.round(SK_PRICE_TOL * 100)} % or more since the last delivery — check the invoice.</div>` : ""}</section>
    ${short.length ? `<div class="alert warn">Short against the order: ${short.map(x => `${esc(x.it.name)} ${fmt(x.got)} of ${fmt(x.want)} ${esc(x.it.unit)}`).join(" · ")}. Save anyway if that is what came; the rest stays open.</div>` : ""}
    <section class="card"><h2>Money</h2>
      ${desk ? `<div class="field"><label>Day on the receipt</label><input class="in" type="date" max="${today()}" value="${esc(rc.day || today())}" onchange="rc.day=this.value||today();render()"></div>` : ""}
      <div class="field"><label>Total on the receipt (₱, required)</label><input class="in num" inputmode="decimal" value="${esc(rc.total)}" placeholder="${priced.length ? fmt(Math.round(tot * 100) / 100) : "e.g. 1250"}" oninput="rc.total=this.value" onchange="render()"><div class="tiny mut" style="margin-top:4px">The grand total at the bottom of the invoice (Total amount due).</div>${rc.read && rc.read.total != null && rc.read.total === String(rc.total) ? `<div class="tiny band-warn" style="margin-top:2px">From the photo. Check it against the paper.</div>` : ""}</div>
      ${(() => { const c = totOk ? skRcCheck(rc.lines, parseFloat(rc.total)) : null; return c ? `<div class="alert ${c.ok ? "ok" : "warn"}">${esc(c.txt)}</div>` : ""; })()}
      <div class="field"><label>Invoice / SI / DR number</label><input class="in" value="${esc(rc.invoice)}" placeholder="if the paper has one" oninput="rc.invoice=this.value" onchange="render()">${rc.read && rc.read.invoice != null && rc.read.invoice === rc.invoice ? `<div class="tiny band-warn" style="margin-top:2px">From the photo. Check it against the paper.</div>` : ""}</div>
      <div class="field"><label>Payment (required)</label><div class="seg"><button class="btn ${rc.pay_mode === "paid_now" ? "on" : ""}" onclick="rc.pay_mode='paid_now';render()">Paid now</button><button class="btn ${rc.pay_mode === "bill" ? "on" : ""}" ${rc.kind === "purchase" ? "disabled" : ""} onclick="skPickBill()">Bill (pay later)</button></div>${skBillAsk()}
        ${rc.pay_mode === "paid_now" ? `<div class="chips" style="margin-top:8px">${PAY_SOURCES.map(([k, l]) => `<button class="chip ${rc.pay_source === k ? "info" : ""}" onclick="rc.pay_source='${k}';render()">${l}</button>`).join("")}</div><div class="tiny mut" style="margin-top:4px">Who paid. It becomes an expense of that fund.</div>`
          : rc.pay_mode === "bill" ? `<div class="tiny mut" style="margin-top:4px">Goes into the ${esc(skRunLabel(today()))} run of ${esc(rc.supplier || "the supplier")}. Keep the paper with today's unpaid receipts.</div>` : ""}</div></section>
    ${rc.kind !== "pullout" && !(skReaderOn() && !rc.edit) ? `<div>${photoPick(rc.kind === "purchase" ? "Photo of the receipt (required)" : "Photo of the invoice or goods (required)", "rc.photo=id;render()", rc.photo)}${thumb(rc.photo, "big")}</div>` : ""}
    ${rcSameBox()}
    <div class="bottom-act"><button class="btn primary full" ${need.length || rc.asking || rcSameOpen() ? "disabled" : ""} onclick="rcSaveAsk()">${rc.asking ? "Checking…" : rc.lines.length ? `Save · ${rc.lines.length} line${rc.lines.length === 1 ? "" : "s"}` : rc.kind === "delivery" && rc.photo ? "Save · photo only" : "Save · 0 lines"}${totOk ? " · " + peso(parseFloat(rc.total)) : ""}</button></div>
    ${need.length ? `<div class="tiny mut" style="text-align:center">Needed: ${need.join(", ")}.</div>` : ""}${padHTML()}`, { back: rc.edit ? rc.back || "#/receive" : role() === "crew" ? "#/today" : "#/stock" });
}
/* v0.29 quick receipt: deliveries saved with only a photo wait here until the office types the items */
function skDesk() { return role() === "master" || (typeof officeLogin === "function" && officeLogin()) || (typeof officerLogin === "function" && officerLogin()); }
function skToItemise() { return (S.receipts || []).filter(r => r.kind === "delivery" && !(r.lines || []).length).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0); }
function skRcEdit(id) { const r = (S.receipts || []).find(x => x.id === id); if (!r) return;
  rc = { edit: id, kind: r.kind, supplier: r.supplier || "", lines: (r.lines || []).map(l0 => { const l = ylUndo(l0); const m = /^([\d.]+) × ([\d.]+) /.exec(l.text || "");   /* v0.31: lines saved before have only qty and price */
      const it = Store.item(l.item), alts = padAlt(it), pk = m ? alts.findIndex(a => (l.text || "").indexOf(` ${altLabel(it, a)} on invoice`) > 0) : -1, f = pk >= 0 ? alts[pk].per / it.per : 1;   /* v0.32: the pack the line came in is read back from its text */
      const inv = m ? Math.round(m[1] * m[2] * f * 1e4) / 1e4 : l.qty;
      return Object.assign({ outer: m ? m[1] : String(l.qty), inside: m ? m[2] : "1", insideAuto: false, pk: pk >= 0 ? pk : null, amt: l.price != null && l.qty ? String(Math.round(l.price * inv * 100) / 100) : "", counted: true, gotEdited: !!m && inv !== l.qty }, l); }), photo: r.photo || null, amount: "", total: r.total != null ? String(r.total) : r.amount != null ? String(r.amount) : "", invoice: r.invoice || "", pay_mode: r.pay_mode || (r.amount != null ? "paid_now" : null), pay_source: r.pay_source || "store_fund", po: r.po || null, location: r.location || skStore(), day: r.day };
  go("#/receive"); render(); }

function skPullout() {   /* v0.13.1: stock from the storage room or another store, without leaving Receive */
  const here = typeof myLoc === "function" ? myLoc() : "P99";
  const waiting = (typeof trAwaitingMe === "function" ? trAwaitingMe() : []).filter(t => t.to === here);
  const seg = `<div class="seg">${RECEIPT_KINDS.map(([k, l]) => `<button class="btn ${rc.kind === k ? "on" : ""}" onclick="${k === "pullout" ? "rc.kind='pullout';render()" : `rc.kind='${k}';rc.supplier='';rc.po=null;rc.pay_mode=${k === "purchase" ? "'paid_now'" : "null"};render()`}">${esc(l.split(" (")[0])}</button>`).join("")}</div>`;
  const rows = waiting.map(t => `<button class="row tap" onclick="go('#/transfer/${t.id}')"><div class="main"><div class="name">From ${esc(locName(t.from))} · ${esc(dayName(t.day))}</div><div class="meta">${t.lines.map(l => `${fmt(l.released)} ${esc((Store.item(l.item) || {}).unit || "")} ${esc((Store.item(l.item) || { name: l.item }).name)}`).join(" · ")}</div></div><span class="chip warn"><i class="dot"></i>confirm</span></button>`).join("");
  return shell("Receive", dayLong(today()), `${seg}
    <div class="alert info">A pull-out is stock you take from the storage room or from another store. From another store, that store confirms it too.</div>
    <section class="card"><h2>Waiting for you to confirm <span class="tiny mut">${waiting.length}</span></h2>${rows ? `<div class="list">${rows}</div>` : `<div class="mut small">Nothing was released to ${esc(locName(here))} yet. If the stock is already here, record the pull-out below.</div>`}</section>
    <button class="btn primary full" onclick="trStart('receive','STO','${here === "STO" ? "" : here}')">Record a pull-out</button>
    <div class="tiny mut" style="text-align:center">All pull-outs: Stock → Pull-outs</div>`, { back: role() === "crew" ? "#/today" : "#/stock" });
}
function skRunLabel(d) { const day = +String(d).slice(8, 10), m = new Date(d + "T00:00:00").toLocaleString("en-PH", { month: "short" }); return day <= 15 ? `1–15 ${m}` : `16–end ${m}`; }

/* ---------- RECEIPTS (deliveries log) ---------- */
function viewReceipts() {
  const from = skRx.range === "all" ? "0000" : addDays(today(), -(+skRx.range - 1));
  const rs = S.receipts.filter(r => r.kind !== "other" && r.day >= from && (!skRx.sup || r.supplier === skRx.sup) && (!skRx.kind || r.kind === skRx.kind)).sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : 0);
  const lineVal = l => l.price != null ? l.price * l.qty : null; const rVal = r => { const v = r.lines.map(lineVal).filter(x => x != null); return r.amount != null ? r.amount : v.length ? skSum(v) : null; };
  const nL = skSum(rs.map(r => r.lines.length)), nP = skSum(rs.map(r => r.lines.filter(l => l.price != null).length)); const val = skSum(rs.map(rVal).filter(x => x != null));
  const bySup = {}; rs.forEach(r => { const o = bySup[r.supplier] = bySup[r.supplier] || { n: 0, lines: 0, val: 0 }; o.n++; o.lines += r.lines.length; o.val += rVal(r) || 0; }); const sups = Object.entries(bySup).sort((a, b) => b[1].n - a[1].n); const mx = sups.length ? sups[0][1].n : 1;
  const tiles = `<div class="grid2">${tile("Receipts", rs.length, rs.length ? `${nL} lines` : `<span class="mut">none in this range</span>`, "")}${tile("Suppliers", sups.length, sups[0] ? `most: ${esc(sups[0][0])}` : "", "")}${tile("Value", nP ? peso(val) : "—", nP ? `${nP} of ${nL} lines priced` : `<span class="mut">no prices — the chat carried none</span>`, "")}${tile("With photo", rs.filter(r => r.photo).length, `of ${rs.length}`, "")}</div>`;
  const chart = sups.length ? `<section class="card"><h2>By supplier <span class="tiny mut">receipts in range</span></h2><div class="hb items">${sups.slice(0, 8).map(([s, o]) => `<button class="hbr hbtn" data-tt="${esc(s)}|${o.n} receipts · ${o.lines} lines${o.val ? " · " + peso(o.val) : ""}" onclick="skRx.sup=${esc(JSON.stringify(skRx.sup === s ? "" : s))};render()"><span class="nm">${esc(s)}</span><span class="tr"><i style="width:${(100 * o.n / mx).toFixed(1)}%"></i></span><span class="vl num">${o.n}<small>${o.lines} lines</small></span></button>`).join("")}</div>${skTable(["Supplier", "Receipts", "Lines", "Value"], sups.map(([s, o]) => [esc(s), o.n, o.lines, o.val ? peso(o.val) : "—"]))}</section>` : "";
  /* v0.19.4: one line per receipt; the items of a receipt wrap inside their cell */
  const list = rs.length ? `<div class="itwrap"><table class="itbl"><thead><tr><th>Day</th><th>Supplier</th><th class="h1">Items</th><th class="n h1">Lines</th><th class="h1">By</th><th class="h2">Photo</th><th class="n">Value</th></tr></thead><tbody>${rs.map(r => { const k = RECEIPT_KINDS.find(x => x[0] === r.kind); const v = rVal(r); const who = Store.person(r.by);
      const its = r.lines.map(l => { const it = Store.item(l.item); return `<a class="sl" href="#/item/${l.item}">${esc(it ? it.name : l.item)}</a> ${fmt(l.qty)} ${esc(it ? it.unit : "")}`; }).join(" · ");
      return `<tr style="cursor:default"><td class="mut">${esc(dayName(r.day))}</td><td class="nm">${skSupLink(r.supplier) || "—"}${r.kind !== "delivery" ? `<span class="tag">${esc(k ? k[1].split(" (")[0] : r.kind)}</span>` : ""}<div class="sub2 wrap">${its}</div></td><td class="h1 wrapc">${its}</td><td class="n h1 num">${r.lines.length}</td><td class="h1 mut">${who ? esc(who.short) : "—"}</td><td class="h2">${r.photo ? thumb(r.photo) + (fromGallery(r.photo) ? `<div class="tiny mut">gallery</div>` : "") : `<span class="mut">—</span>`}</td><td class="n num">${v != null ? peso(v) : "—"}</td></tr>`; }).join("")}</tbody></table></div>` : "";
  const supOpts = [...new Set(S.receipts.map(r => r.supplier))].sort();
  return shell("Deliveries log", typeof Sync !== "undefined" && Sync.on && !(window.OS_LOADED && window.OS_LOADED.dev) ? "every receipt typed in the app, at the store or at the storage room" : "crew chat 18 Aug–9 Sep, then this app", `
    <div class="rng">${[["7", "7 days"], ["30", "30 days"], ["90", "90 days"], ["all", "All"]].map(([k, l]) => `<button class="${skRx.range === k ? "on" : ""}" onclick="skRx.range='${k}';render()">${l}</button>`).join("")}</div>
    <div class="txctl"><select class="in" onchange="skRx.sup=this.value;render()"><option value="">All suppliers</option>${supOpts.map(s => `<option ${skRx.sup === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select><select class="in" onchange="skRx.kind=this.value;render()"><option value="">All kinds</option>${RECEIPT_KINDS.map(([k, l]) => `<option value="${k}" ${skRx.kind === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
    ${tiles}${chart}
    ${list || `<section class="card"><div class="mut small">No receipts in this range.${skRx.range !== "all" ? ` <a href="javascript:void(0)" onclick="skRx.range='all';render()">Show all ›</a>` : ""}</div></section>`}
    <button class="btn primary full" onclick="go('#/receive')">${ic("package", "sm")}Receive a delivery</button>`, { back: "#/stock" });
}

/* ---------- ITEMS ---------- */
/* v0.19.2 (Stefan, 2026-11-13: "more data, overall more compact … something around 500-600 items"): one dense table, one line per item,
   every column sortable from its header, filters in one toolbar row. Phone keeps Item · Stock · Days left · Status, the rest folds into a second line. */
/* Categories (Stefan, 2026-11-13: "close to the categories Mike has in his accounting sheets, but better"): the group is the purchase
   category of the accounting book, so stock and purchases add up under the same headings; the chef sheet's finer category is the sub-category. */
const SK_BOOK = [["Beverages & Liquor", ["drink"]], ["Purified Water", ["water", "purified water"]], ["Vegetables & Fruit", ["vegetable & fruit"]], ["Chilled", ["cheese", "meat & fish", "dairy & eggs", "ice cream"]], ["Dry Food", ["dry & baking", "canned & jar", "sauce & oil"]],
  ["Consumables", ["packaging"]], ["Cleaning Supplies", ["cleaning"]], ["Tools & Equipment", ["tools & equipment"]], ["Gas", ["gas"]], ["Made here", ["prep (made here)"]]];
const skGrpIx = it => { const i = SK_BOOK.findIndex(g => g[1].includes(it.cat || "")); return i < 0 ? SK_BOOK.length : i; };
const skGrp = it => (SK_BOOK[skGrpIx(it)] || ["Other"])[0];
const skSub = it => it.cat ? it.cat[0].toUpperCase() + it.cat.slice(1) : "—";
const skCatKey = it => { const g = skGrpIx(it); const j = g < SK_BOOK.length ? SK_BOOK[g][1].indexOf(it.cat) : 0; return g * 100 + j; };
const skSupLink = n => !n ? "" : typeof SUPPLIER_INFO !== "undefined" && SUPPLIER_INFO[n] && canOpen("suppliers") ? `<a class="sl" href="#/supplier/${encodeURIComponent(n)}" onclick="event.stopPropagation()">${esc(n)}</a>` : esc(n);
let skItemDir = 1;
function skItemSortBy(k) { if (skItemSort === k) skItemDir = -skItemDir; else { skItemSort = k; skItemDir = 1; } render(); }
function viewItems() {
  skLoadDB(); const q = skItemQ.toLowerCase().trim();
  const srcSel = `<select class="in" onchange="skItemSrc=this.value;render()" aria-label="List" ${typeof sb === "undefined" ? "disabled" : ""}><option value="store" ${skItemSrc === "store" ? "selected" : ""}>Stock list (${ITEMS.length})</option><option value="db" ${skItemSrc === "db" ? "selected" : ""}>Chef sheet${SKDB.state === "ok" ? ` (${SKDB.items.length})` : ""}</option></select>`;
  const search = `<input class="in" type="search" id="skq" placeholder="Search items or suppliers" value="${esc(skItemQ)}" oninput="skItemQ=this.value;clearTimeout(window._skT);window._skT=setTimeout(()=>{render();const i=document.getElementById('skq');if(i){i.focus();i.setSelectionRange(999,999)}},220)">`;   /* waits for a pause in typing: redrawing 600 rows per keystroke is slow */
  if (skItemSrc === "db") return shell("Items", "ingredients list from the chef sheet (read only)", `<div class="ittool">${search}${srcSel}</div>` + skDbList(q), { back: "#/stock" });
  let Ls = ITEMS.map(L0 => { const L = skLevel(L0); const lc = Store.lastCount(L0.id); L.price = skPrice(L0); L.lcDay = lc ? lc.day : null; L.val = L.price != null && L.s != null ? Math.max(0, L.s) * L.price : null; L.neg = L.s != null && L.s < 0; return L; })
    .filter(L => (!q || (L.it.name + " " + (L.it.supplier || "")).toLowerCase().includes(q)) && (!skItemPlace || L.it.place === skItemPlace) && (!skItemCat || skGrp(L.it) === skItemCat) && (!skItemSup || L.it.supplier === skItemSup)
    && (skItemFlt === "" ? true : skItemFlt === "low" ? ["low", "out", "neg"].includes(L.st.k) : skItemFlt === "none" ? L.st.k === "none" : skItemFlt === "nightly" ? L.it.nightly : skItemFlt === "verify" ? L.it.verify : true));
  const pIx = id => PLACES.findIndex(p => p.id === id); const nl = (v, big) => v == null ? big : v;   // empty values sort last both ways
  const key = { cat: L => skCatKey(L.it), place: L => pIx(L.it.place), name: L => L.it.name.toLowerCase(), sup: L => (L.it.supplier || "~").toLowerCase(), par: L => nl(L.par, 1e12), stock: L => L.s == null ? 1e12 : L.par ? L.s / L.par : 1e6 + L.s,
    use: L => nl(L.perDay, -1), cover: L => nl(L.cover, 1e12), price: L => nl(L.price, -1), val: L => nl(L.val, -1), counted: L => L.lcDay || "0000" }[skItemSort] || (L => skCatKey(L.it));
  const desc = ["use", "price", "val", "counted"].includes(skItemSort) ? -1 : 1;   // bigger / newer first on the first click
  Ls = Ls.slice().sort((a, b) => { const x = key(a), y = key(b); const c = x < y ? -1 : x > y ? 1 : 0; return c * skItemDir * desc || skCatKey(a.it) - skCatKey(b.it) || a.it.name.localeCompare(b.it.name); });
  const sups = [...new Set(ITEMS.map(i => i.supplier).filter(Boolean))].sort();
  const flts = [["", "All statuses"], ["low", "Below par"], ["none", "Not counted"], ["nightly", "Short list"], ["verify", "Pack to verify"]];
  /* v0.27.1 (Stefan, 16 Nov: Items "takes too much space away at the top … the filters"): one line on top (search · Filters · + New);
     the five filters fold away behind Filters on phone and iPad, and sit in that one line on a laptop */
  const nOn = [skItemCat, skItemPlace, skItemSup, skItemFlt].filter(Boolean).length + (skItemSrc !== "store" ? 1 : 0);
  const canNew = typeof itEditOK === "function" && itEditOK();
  const tool = `<div class="itbar"><div class="ittop">${search}<button class="btn sm itfbtn ${skFltOpen || nOn ? "on" : ""}" onclick="skFltOpen=!skFltOpen;render()" aria-expanded="${skFltOpen}">Filters${nOn ? ` · ${nOn}` : ""}</button>${canNew ? `<button class="btn sm" onclick="itOpen(null)">+ New</button>` : ""}</div><div class="ittool itflt${skFltOpen ? " open" : ""}">
    <select class="in" onchange="skItemCat=this.value;render()" aria-label="Category"><option value="">All categories</option>${SK_BOOK.map(g => g[0]).concat("Other").filter(g => ITEMS.some(i => skGrp(i) === g)).map(g => `<option ${skItemCat === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select>
    <select class="in" onchange="skItemPlace=this.value;render()" aria-label="Place"><option value="">All places</option>${PLACES.map(p => `<option value="${p.id}" ${skItemPlace === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
    <select class="in" onchange="skItemSup=this.value;render()" aria-label="Supplier"><option value="">All suppliers</option>${sups.map(s => `<option ${skItemSup === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>
    <select class="in" onchange="skItemFlt=this.value;render()" aria-label="Status">${flts.map(([k, l]) => `<option value="${k}" ${skItemFlt === k ? "selected" : ""}>${l}${k ? ` (${ITEMS.map(skLevel).filter(L => k === "low" ? ["low", "out", "neg"].includes(L.st.k) : k === "none" ? L.st.k === "none" : k === "nightly" ? L.it.nightly : L.it.verify).length})` : ""}</option>`).join("")}</select>${srcSel}</div></div>`;
  const cols = [["name", "Item", ""], ["cat", "Category", "h1 h5"], ["place", "Place", "h3"], ["sup", "Supplier", "h1"], ["pack", "Pack", "h4 ns"], ["par", "Fill up to", "n h2"], ["stock", "Stock", "n"], ["lvl", "", "h2 ns lv"], ["use", "Used/day", "n h2"], ["cover", "Days left", "n"], ["price", "Last price", "n h1"], ["val", "Value", "n h1"], ["counted", "Counted", "n h1 h5"], ["st", "Status", "st"]];
  const head = `<tr>${cols.map(([k, l, c]) => c.includes("ns") || k === "st" ? `<th class="${c}">${l}</th>` : `<th class="${c}"><button onclick="skItemSortBy('${k}')" class="${skItemSort === k ? "on" : ""}">${l}${skItemSort === k ? (skItemDir * desc > 0 ? " ▲" : " ▼") : ""}</button></th>`).join("")}</tr>`;
  const skVerifyRows = ITEMS.filter(i => i.verify).length * 2 < ITEMS.length;   /* a tag on (nearly) every row says nothing: then it moves to the footer and the status filter */
  const cnt = d => { if (!d) return "—"; const a = ageDays(d); return a <= 0 ? "today" : a === 1 ? "1 d ago" : a + " d ago"; };
  const stTxt = L => L.s == null ? `<span class="mut">no count</span>` : L.st.k !== "ok" ? chip(L.st.cls, L.st.label) : L.cover != null && L.cover < 4 ? chip(L.cover < 2 ? "bad" : "warn", "low cover") : chip("ok", "ok");
  const row = L => { const it = L.it; return `<tr onclick="go('#/item/${it.id}')" tabindex="0" onkeydown="if(event.key==='Enter')go('#/item/${it.id}')">
    <td class="nm"><a href="#/item/${it.id}" onclick="event.stopPropagation()">${esc(it.name)}</a>${skSeed(L.seed)}${skVerifyRows ? skVerify(it) : ""}${it.nightly ? `<span class="tag" data-tt="Short list|counted every night">N</span>` : ""}<div class="sub2">${skSupLink(it.supplier) || "no supplier"}${L.par ? " · par " + fmt(L.par) : ""}${L.price != null ? " · " + skP(L.price) : ""}</div></td>
    <td class="h1 h5 mut">${esc(skSub(it))}</td><td class="h3 mut">${esc(skPlace(it.place))}</td><td class="h1 mut">${skSupLink(it.supplier) || "—"}</td><td class="h4 mut">${it.pack ? `${fmt(it.pack)} ${esc(it.unit)}/${esc(it.packUnit)}` : esc(it.unit) + (padAlt(it).length ? ` +${padAlt(it).length}` : "")}</td>
    <td class="n h2 num">${L.par ? fmt(L.par) : "—"}</td><td class="n num sk-${L.st.k}"><b>${L.s != null ? fmt(L.s) : "—"}</b> <small>${esc(it.unit)}</small></td><td class="h2 lv">${skLvl(L)}</td>
    <td class="n h2 num">${L.perDay != null ? fmt(Math.round(L.perDay * 10) / 10) : "—"}</td><td class="n num">${L.cover == null ? "—" : L.cover >= 30 ? "30+" : L.cover.toFixed(1)}</td>
    <td class="n h1 num">${L.price != null ? skP(L.price) : "—"}</td><td class="n h1 num">${L.val != null ? peso(L.val) : "—"}</td><td class="n h1 h5 mut">${cnt(L.lcDay)}</td><td class="st">${stTxt(L)}</td></tr>`; };
  const gOf = skItemSort === "cat" ? L => skGrp(L.it) : skItemSort === "place" ? L => skPlace(L.it.place) : null;   // group rows follow the sort: book category (default) or shelf place
  const gVal = g => { const v = Ls.filter(L => gOf(L) === g && L.val != null); return v.length ? " · " + peso(skSum(v.map(L => L.val))) : ""; };
  const body = gOf ? [...new Set(Ls.map(gOf))].map(g => { const r = Ls.filter(L => gOf(L) === g); return `<tr class="gh"><td colspan="${cols.length}">${esc(g)} <span>· ${r.length}${gVal(g)}</span></td></tr>${r.map(row).join("")}`; }).join("") : Ls.map(row).join("");
  const vals = Ls.filter(L => L.val != null); const low = Ls.filter(L => ["low", "out", "neg"].includes(L.st.k)).length; const unv = Ls.filter(L => L.it.verify).length;
  const foot = `<div class="itfoot tiny mut">${Ls.length} of ${ITEMS.length} items · ${low} to order · stock value ${peso(skSum(vals.map(L => L.val)))} (${vals.length} with a price)${unv && !skVerifyRows ? ` · ${unv} pack size${unv === 1 ? "" : "s"} not confirmed by the store yet (filter "Pack to verify")` : ""} · Used/day = UTAK, last 4 weeks, items sold 1:1 · tap a column to sort</div>`;
  return shell("Items", `${Ls.length} of ${ITEMS.length} items`, (canNew && typeof itSheetHTML === "function" ? itSheetHTML() : "") + tool + (Ls.length ? `<div class="itwrap"><table class="itbl wide"><thead>${head}</thead><tbody>${body}</tbody></table></div>` + foot : `<div class="card mut small">No item matches.</div>`), { back: "#/stock" });
}
function skDbList(q) {
  if (SKDB.state === "loading" || SKDB.state === "idle") return `<div class="card mut small">Loading the ingredients list…</div>`;
  if (SKDB.state === "fail" || !SKDB.items.length) return `<div class="card mut small">The ingredients list could not be read from the database. The stock list above still works.</div>`;
  const its = SKDB.items.filter(x => !q || (x.name + " " + (x.code || "") + " " + (SKDB.sups[x.supplier_id] || "")).toLowerCase().includes(q));
  const places = Object.values(SKDB.places).sort((a, b) => (a.sort || 0) - (b.sort || 0)); const conf = SKDB.items.filter(x => x.confirmed).length;
  const parTxt = x => x.par == null ? "—" : x.pack_qty && +x.pack_qty > 1 ? `${fmt(x.par / x.pack_qty)} ${esc(x.pack_unit || "")}` : `${fmt(x.par)} ${esc(x.pack_unit || x.base_unit)}`;
  const packTxt = x => [x.pack_unit ? `${esc(x.pack_unit)}${x.pack_qty ? " = " + fmt(x.pack_qty) + " " + esc(x.base_unit) : ""}` : esc(x.base_unit), x.case_unit ? `${esc(x.case_unit)}${x.case_qty ? " of " + fmt(x.case_qty) : ""}` : ""].filter(Boolean).join(" · ");
  const catOf = x => ({ cat: String(x.category || "").toLowerCase() });
  const rows = its.slice().sort((a, b) => skCatKey(catOf(a)) - skCatKey(catOf(b)) || a.name.localeCompare(b.name));
  const row = x => { const local = Store.item(x.code); const sup = SKDB.sups[x.supplier_id]; const pl = SKDB.places[x.place_id];
    return `<tr ${local ? `onclick="go('#/item/${local.id}')"` : `style="cursor:default"`}><td class="nm">${esc(x.name)}${x.count_nightly ? `<span class="tag" data-tt="Short list|counted every night">N</span>` : ""}<div class="sub2">${packTxt(x)}${sup ? " · " + esc(sup) : ""}</div></td><td class="h1 mut">${esc(x.category || "—")}</td><td class="h3 mut">${esc(pl ? pl.name : "—")}</td><td class="h1 mut">${skSupLink(sup) || "—"}</td><td class="h1 mut">${packTxt(x)}</td><td class="n num">${parTxt(x)}</td><td class="h2 h5 mut">${esc(x.pos_item || "—")}</td><td class="n h1 num">${x.ref_price != null ? peso(x.ref_price) : "—"}</td><td class="st">${x.confirmed ? chip("ok", "confirmed") : chip("warn", "to check")}</td></tr>`; };
  const gs = [...new Set(rows.map(x => skGrp(catOf(x))))];
  return `<div class="tiny mut">${conf} of ${SKDB.items.length} rows confirmed by the store · prices filled: ${SKDB.items.filter(x => x.ref_price != null).length}</div>
    <div class="itwrap"><table class="itbl wide"><thead><tr><th>Item</th><th class="h1">Category</th><th class="h3">Place</th><th class="h1">Supplier</th><th class="h1">Pack</th><th class="n">Fill up to</th><th class="h2 h5">Till name</th><th class="n h1">Ref. price</th><th class="st">Status</th></tr></thead><tbody>${gs.map(g => { const r = rows.filter(x => skGrp(catOf(x)) === g); return `<tr class="gh"><td colspan="9">${esc(g)} <span>· ${r.length}</span></td></tr>${r.map(row).join("")}`; }).join("")}</tbody></table></div>`;
}

/* ---------- ITEM card ---------- */
/* v0.19.9 — product facts and price per liter / kilo (migration 029: brand, net content per unit, container) */
function skPerLK(it) {   /* latest price per base unit -> per L or kg; null when the size is unknown */
  if (typeof supPrices !== "function") return null; const ps = supPrices(it.id); const l = ps[ps.length - 1]; if (!l) return null;
  if (it.base === "g" || it.base === "ml") return { v: l.p * 1000, u: it.base === "g" ? "kg" : "L", day: l.day, sup: l.sup };
  if ((it.netUnit === "g" || it.netUnit === "ml") && it.net > 0) return { v: l.p / it.net * 1000, u: it.netUnit === "g" ? "kg" : "L", day: l.day, sup: l.sup };
  return null;
}
function skProductCard(it) {
  if (!it.brand && !it.net && !it.container) return "";
  const size = it.net ? `${fmt(it.net >= 1000 && it.netUnit ? it.net / 1000 : it.net)} ${esc(it.net >= 1000 ? (it.netUnit === "g" ? "kg" : "L") : (it.netUnit || ""))} per ${esc(it.unit)}` : `<span class="mut">not known</span>`;
  const pk = typeof supMoney === "function" && supMoney() ? skPerLK(it) : null;
  return `<section class="card"><h2>Product ${it.specOk ? chip("ok", "size checked") : chip("warn", "check the label")}</h2><table class="t"><tbody>
    ${it.brand ? `<tr><td>Brand</td><td class="n">${esc(it.brand)}</td></tr>` : ""}
    <tr><td>Size</td><td class="n">${size}</td></tr>
    ${it.container ? `<tr><td>Container</td><td class="n">${esc(it.container)}</td></tr>` : ""}
    ${pk ? `<tr><td>Price per ${esc(pk.u)}</td><td class="n num"><b>${skP(pk.v)}</b> <span class="tiny mut">${esc(dayName(pk.day))}${pk.sup ? " · " + esc(pk.sup) : ""}</span></td></tr>` : ""}
    ${it.specNote ? `<tr><td>Note</td><td class="n">${esc(it.specNote)}</td></tr>` : ""}</tbody></table></section>`;
}
function viewItem(id) {
  const it = Store.item(id); if (!it) return viewItems(); skLoadDB(); const L = skLevel(it); const ex = L.ex; const prices = Store.prices(id); const lp = prices[prices.length - 1], pp = prices[prices.length - 2];
  const weeks = skWeeks(it, 8); const RI = skRecipeInfo(it);
  const recs = S.receipts.filter(r => r.lines.some(l => l.item === id)).sort((a, b) => a.day < b.day ? 1 : -1);
  const counts = S.counts.filter(c => c.submitted && c.lines[id] != null).sort((a, b) => a.submitted < b.submitted ? 1 : -1);
  const tiles = `<div class="grid2">
    ${tile("Stock now", L.s != null ? `${fmt(L.s)} <span class="small mut">${esc(it.unit)}</span>` : "—", L.s == null ? `<span class="mut">never counted</span>` : `${chip(L.st.cls, L.st.label)}${skSeed(L.seed)}`, "")}
    ${tile("Fill up to", `${it.par ? fmt(it.par) : "—"} <span class="small mut">${esc(it.unit)}</span>`, (() => { const tp = ["low", "out"].includes(L.st.k) ? skToPar(L) : null; return `${L.min != null ? `Order below ${fmt(Math.round(L.min * 10) / 10)}` : `<span class="mut">no order level set</span>`}${tp ? ` · order ${esc(tp.txt)}` : ""}`; })(), "")}
    ${tile("Days left", L.cover != null ? L.cover.toFixed(1) : RI && RI.perDay && L.s != null ? `≈${(Math.max(0, L.s) / RI.perDay).toFixed(1)} <span class="sample">guess</span>` : "—", L.perDay ? `${fmt(Math.round(L.perDay * 10) / 10)} ${esc(it.unit)}/day sold · 4 weeks` : it.pos ? `<span class="mut">no sales in 4 weeks</span>` : RI && RI.perDay ? `<span class="mut">recipe guess ${fmt(Math.round(RI.perDay * 100) / 100)} ${esc(it.unit)}/day</span>` : `<span class="mut">needs weighed recipes</span>`, weeks ? spark(weeks) : "")}
    ${tile("Last price", lp ? skP(lp.price) : "—", lp ? `per ${esc(it.unit)} · ${esc(dayName(lp.day))}${pp ? " " + skPriceFlag(id, lp.price, pp) : ""}`  : `<span class="mut">no delivery with a price yet</span>`, "")}
  </div>`;
  const math = ex && ex.value == null && ex.db ? `<section class="card"><h2>How stock now is worked out</h2><table class="t"><tbody>
    <tr><td>Last count · ${esc(dayName(ex.base.day))}${ex.base.seed ? " " + skSeed(true) : ""}</td><td class="n num">${fmt(ex.base.qty)}</td></tr>
    <tr><td>+ deliveries and pull-outs in, − pull-outs out, − recipe use, prep and waste</td><td class="n num">${fmt(L.s - ex.base.qty)}</td></tr>
    <tr><td><b>= stock now</b></td><td class="n num"><b>${fmt(L.s)} ${esc(it.unit)}</b></td></tr></tbody></table>
    <div class="tiny mut" style="margin-top:6px">Not sold 1:1 on UTAK. This figure comes from the database: what came in and went out since the count, and what the recipes used for the till's sales. Recipe use is an estimate until the next count.</div></section>`
  : ex ? `<section class="card"><h2>How stock now is worked out</h2><table class="t"><tbody>
    <tr><td>Last count · ${esc(dayName(ex.base.day))}${ex.base.seed ? " " + skSeed(true) : ""}</td><td class="n num">${fmt(ex.base.qty)}</td></tr>
    <tr><td>+ received since (deliveries and pull-outs)</td><td class="n num">${fmt(ex.received)}</td></tr>
    <tr><td>− sold since (UTAK to ${esc(dayName(LAST_DAY))})</td><td class="n num">${ex.sold == null ? `<span class="mut">not deducted</span>` : fmt(ex.sold)}</td></tr>
    <tr><td><b>= ${ex.value != null ? "expected now" : "stock shown"}</b></td><td class="n num"><b>${fmt(L.s)} ${esc(it.unit)}</b></td></tr></tbody></table>
    ${ex.value == null ? `<div class="tiny mut" style="margin-top:6px">Not sold 1:1 on UTAK, so sales are not deducted yet; received since the count (${fmt(ex.received)}) is not added either until recipes exist.</div>` : ""}</section>` : "";
  const wl = weeks ? weeks.map((v, i) => i === weeks.length - 1 ? "now" : `−${weeks.length - 1 - i}w`) : [];
  const wlabel = i => `Week to ${dayName(addDays(LAST_DAY, -7 * (weeks.length - 1 - i)))}`;
  const usage = weeks ? `<section class="card"><h2>Sold per week <span class="tiny mut">UTAK “${esc(it.pos)}”, 8 weeks to ${esc(dayName(LAST_DAY))}</span></h2>${skBarChart(weeks, wl, { unit: it.unit, hi: weeks.length - 1, tips: weeks.map((_, i) => wlabel(i)) })}${skTable(["Week", "Sold"], weeks.map((v, i) => [esc(wlabel(i)), fmt(v) + " " + esc(it.unit)]).reverse())}</section>` : "";
  const price = `<section class="card"><h2>Price per ${esc(it.unit)}</h2>${prices.length >= 2 ? skLineChart(prices.map(p => ({ x: p.day, y: p.price, sup: p.supplier })), it.unit) + skTable(["Day", "Price", "Supplier"], prices.slice().reverse().map(p => [esc(dayName(p.day)), skP(p.price), esc(p.supplier)])) : `<div class="mut small">${prices.length ? `One price so far: ${skP(prices[0].price)} on ${esc(dayName(prices[0].day))}.` : "No delivery with a price yet. Type the price on the invoice when you receive; the history and change alerts start from there."}</div>`}</section>`;
  let recipe = "";
  if (RI && RI.feeds.length) { const F = RI.feeds.sort((a, b) => b.qty - a.qty); const bu = RI.db.base_unit;
    recipe = `<section class="card"><h2>Goes into <span class="tiny mut">${F.length} menu items · from the chef sheet</span></h2>${F.some(f => !f.confirmed) ? `<div class="alert warn">Recipes not weighed yet — quantities are the template's guesses.</div>` : ""}
      <div class="hb items">${F.slice(0, 12).map(f => `<div class="hbr" data-tt="${esc(f.cat)} · ${esc(f.item)}|${fmt(Math.round(f.qty * 10) / 10)} ${esc(bu)} per portion${f.confirmed ? "" : " (guess)"}"><span class="nm">${esc(f.item)}<small>${esc(f.cat)}</small></span><span class="tr"><i style="width:${(100 * f.qty / F[0].qty).toFixed(1)}%"></i></span><span class="vl num">${fmt(Math.round(f.qty * 10) / 10)}<small>${esc(bu)}</small></span></div>`).join("")}</div>
      ${RI.perDayBase ? `<div class="small" style="margin-top:10px">UTAK sales × these recipes ≈ <b>${fmt(Math.round(RI.perDayBase))} ${esc(bu)}/day</b>${RI.perDay ? ` (${fmt(Math.round(RI.perDay * 100) / 100)} ${esc(it.unit)})` : ""} over the last 4 weeks. <span class="sample">estimate</span></div>` : ""}
      ${skTable(["Menu item", "Per portion"], F.map(f => [esc(f.cat + " · " + f.item), fmt(Math.round(f.qty * 10) / 10) + " " + esc(bu)]))}</section>`; }
  else if (!it.pos && typeof sb !== "undefined" && SKDB.state === "loading") recipe = `<section class="card mut small">Reading recipes…</section>`;
  const ch = counts.map(c => { const v = c.var && c.var[id]; const b = v ? band(v.counted, v.expected) : null; return `<tr><td>${esc(dayName(c.day))}<div class="tiny mut">${esc(c.kind === "spot" ? "daily" : c.kind || "")}${c.seed ? " · seed" : ""}${Store.person(c.by) ? " · " + esc(Store.person(c.by).short) : ""}</div></td><td class="n num">${fmt(c.lines[id])}</td><td class="n num mut">${v && v.expected != null ? fmt(v.expected) : "—"}</td><td class="n">${b && b.cls ? chip(b.cls, b.label) : `<span class="mut tiny">—</span>`}</td></tr>`; }).join("");
  const countsHTML = `<section class="card"><h2>Count history</h2>${counts.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Day</th><th class="n">Counted</th><th class="n">Expected</th><th class="n">Variance</th></tr></thead><tbody>${ch}</tbody></table></div>` : `<div class="mut small">Nothing counted yet.</div>`}</section>`;
  const recHTML = `<section class="card"><h2>Deliveries <span class="tiny mut">${recs.length}</span></h2>${recs.length ? `<div class="list">${recs.slice(0, 10).map(r => { const l = r.lines.find(x => x.item === id); return `<div class="row"><div class="main"><div class="name">${fmt(l.qty)} ${esc(it.unit)}${l.text ? ` <span class="small mut">${esc(l.text)}</span>` : ""}</div><div class="meta">${esc(dayName(r.day))} · ${esc(r.supplier)}${Store.person(r.by) ? " · " + esc(Store.person(r.by).short) : ""}</div></div><div class="right"><div class="v num">${l.price != null ? skP(l.price) : ""}</div></div>${thumb(r.photo)}</div>`; }).join("")}</div>${recs.length > 10 ? `<a href="#/receipts" class="small">All in the deliveries log ›</a>` : ""}` : `<div class="mut small">None recorded.</div>`}</section>`;
  const db = RI ? RI.db : skDbItem(id);
  const settings = `<section class="card"><h2>Settings</h2><table class="t"><tbody>
    <tr><td>Place</td><td class="n">${esc(skPlace(it.place))}</td></tr><tr><td>Supplier</td><td class="n">${esc(it.supplier || "—")}</td></tr>
    <tr><td>Counted as</td><td class="n">${it.pack ? `${esc(it.packUnit)} of ${it.pack} ${esc(it.unit)}${it.verify ? " " + chip("warn", "verify") : ""}` : esc(it.unit) + (it.per > 1 && it.base ? ` of ${fmt(it.per)} ${esc(it.base)}` : "")}</td></tr>
    ${padAlt(it).length ? `<tr><td>Also comes as</td><td class="n">${padAlt(it).map(a => esc(altLabel(it, a))).join(" · ")}</td></tr>` : ""}
    <tr><td>Nightly short list</td><td class="n">${it.nightly ? "yes" : "no"}</td></tr><tr><td>Sold as-is on UTAK</td><td class="n">${it.pos ? esc(it.pos) : "via recipes"}</td></tr>
    ${db ? `<tr><td>Chef sheet</td><td class="n">${db.confirmed ? chip("ok", "confirmed") : `<span class="sample">to check</span>`} · ${esc(db.base_unit)}${db.pack_unit ? " · " + esc(db.pack_unit) + (db.pack_qty ? " = " + fmt(db.pack_qty) + " " + esc(db.base_unit) : "") : ""}</td></tr>` : ""}</tbody></table></section>`;
  return shell(it.name, `${esc(skPlace(it.place))}${it.supplier ? " · " + esc(it.supplier) : ""}`, `${typeof itEditBtn === "function" ? itEditBtn(it) : ""}${tiles}${typeof grpWhereCard === "function" ? grpWhereCard(id) : ""}<div class="skact"><button class="btn" onclick="ckCountOne('${id}')">${ic("grid-01", "sm")}Count it</button><button class="btn" onclick="rc=rc||{kind:'delivery',supplier:${esc(JSON.stringify(it.supplier || ""))},lines:[],photo:null,amount:''};go('#/receive');setTimeout(()=>skRcPad('${id}'),0)">${ic("package", "sm")}Receive it</button></div>${math}${usage}${typeof skPriceUnitSection === "function" && typeof supMoney === "function" && supMoney() ? skPriceUnitSection(it) : price}${skProductCard(it)}${skInflowHTML(it)}${recipe}${countsHTML}${recHTML}${settings}`, { back: "#/items" });
}

/* ---------- VARIANCE ---------- */
function viewVariance() {
  const cs = S.counts.filter(c => c.var).sort((a, b) => a.submitted < b.submitted ? 1 : -1);
  if (!cs.length) return shell("Variance", "counted vs expected", `<section class="card"><h2>Nothing counted yet</h2><div class="mut small">No count has been sent from this app. The first count shows here against the seed count of 14 Oct, with the real UTAK sales in between.</div><button class="btn primary full" style="margin-top:12px" onclick="go('#/count')">Start a count</button></section>${skVarHow()}`, { back: "#/stock" });
  if (skVarSel >= cs.length) skVarSel = 0; const c = cs[skVarSel]; const rows = skVarRows(c.lines, id => c.var[id] ? c.var[id].expected : null);
  const n = k => rows.filter(r => r.b.cls === k).length; const imp = rows.filter(r => r.imp != null); const impTot = skSum(imp.map(r => r.imp));
  const pick = cs.length > 1 ? `<div class="rng">${cs.slice(0, 8).map((x, i) => { const bad = Object.values(x.var).filter(v => band(v.counted, v.expected).cls === "bad").length; return `<button class="${i === skVarSel ? "on" : ""}" onclick="skVarSel=${i};render()">${esc(dayName(x.day))}${bad ? ` · ${bad}▲` : ""}</button>`; }).join("")}</div>` : "";
  const tiles = `<div class="grid2">${tile("On target", `${n("ok")}<span class="small mut"> / ${rows.length}</span>`, n("ok") === rows.length ? chip("ok", "all within band") : "", "")}${tile("A little off", n("warn"), n("warn") ? chip("warn", "check") : `<span class="mut">none</span>`, "")}${tile("Far off", n("bad"), n("bad") ? chip("bad", "recount / explain") : `<span class="mut">none</span>`, "")}${tile("₱ impact", imp.length ? (impTot < 0 ? "−" : "+") + peso(Math.abs(impTot)) : "—", imp.length ? `${imp.length} of ${rows.length} items priced` : `<span class="mut">needs delivery prices</span>`, "")}</div>`;
  const off = rows.filter(r => r.b.cls === "bad" || r.b.cls === "warn"); const shown = skVarAll || !off.length ? rows : off;   /* v0.19.4: with hundreds of items, only what is outside the band shows first */
  const more = off.length && off.length < rows.length ? `<button class="btn ghost full sm" onclick="skVarAll=!skVarAll;render()">${skVarAll ? `Only the ${off.length} outside the band` : `Show all ${rows.length} counted items`}</button>` : "";
  const sorted = shown.slice().sort((a, b) => SK_ORDER[a.b.cls] - SK_ORDER[b.b.cls] || Math.abs(b.imp || 0) - Math.abs(a.imp || 0) || Math.abs(b.b.pct || 0) - Math.abs(a.b.pct || 0));
  const tbl = `<div class="tscroll"><table class="t"><thead><tr><th>Item</th><th class="n">Counted</th><th class="n">Expected</th><th class="n">±</th><th class="n">₱</th><th class="n">Band</th></tr></thead><tbody>${sorted.map(r => `<tr class="tap" onclick="go('#/item/${r.id}')"><td><b>${esc(r.it.name)}</b><div class="tiny mut">${esc((c.text && c.text[r.id]) || r.it.unit)}</div></td><td class="n num">${fmt(r.counted)}</td><td class="n num mut">${r.expected != null ? fmt(r.expected) : "—"}</td><td class="n num">${r.b.v != null ? (r.b.v > 0 ? "+" : "") + fmt(r.b.v) : "—"}</td><td class="n num">${r.imp != null ? (r.imp < 0 ? "−" : "+") + peso(Math.abs(r.imp)) : "—"}</td><td class="n">${r.b.cls ? chip(r.b.cls, r.b.cls === "ok" ? "ok" : r.b.cls === "warn" ? "check" : "recount") : `<span class="chip">no base</span>`}</td></tr>`).join("")}</tbody></table></div>`;
  const sk = c.skip ? Object.keys(c.skip).filter(id => Store.item(id)) : [];
  return shell("Variance", `${dayName(c.day)} · ${timeOf(c.submitted)}${Store.person(c.by) ? " by " + esc(Store.person(c.by).short) : ""}`, `${pick}${tiles}
    ${rows.some(r => r.b.v != null) ? `<section class="card"><h2>Counted vs expected <span class="tiny mut">${shown.length < rows.length ? `${shown.length} outside the band of ${rows.length} counted` : "far off first"}</span></h2>${skDiverge(shown)}${more}<details class="tbl"><summary>Show as table</summary>${tbl}</details></section>` : `<section class="card"><h2>Counted</h2>${tbl}${more}</section>`}
    ${c.note ? `<section class="card"><h3>Note</h3><div class="small">${esc(c.note)}</div></section>` : ""}
    ${sk.length ? `<section class="card"><h3>Skipped (${sk.length})</h3><div class="small mut">${sk.map(id => esc(Store.item(id).name)).join(" · ")}</div></section>` : ""}
    ${skVarHow()}`, { back: "#/stock" });
}
const skVarHow = () => `<section class="card"><h2>How expected is worked out</h2><ul class="ins">
  <li><span>1</span><div>Start from the <b>last count</b> of the item (the 14 Oct seed count until a real one is sent).</div></li>
  <li><span>2</span><div><b>Add</b> everything received since: deliveries, cash buys and pull-outs typed in Receive.</div></li>
  <li><span>3</span><div><b>Take off</b> what UTAK sold since — today only items sold 1:1 (drinks, water). Food comes in once the recipes are weighed.</div></li>
  <li><span>●</span><div><b>Bands:</b> ${chip("ok", "ok")} within 1 unit or 2 % · ${chip("warn", "check")} within 2 units or 3 % · ${chip("bad", "recount")} beyond. ₱ uses the last delivery price per unit, where one exists.</div></li></ul></section>`;

/* a tooltip must not hang on after the page moves under it */
window.addEventListener("scroll", () => { if (typeof hideTip === "function") hideTip(); }, { passive: true });
window.addEventListener("hashchange", () => { if (typeof hideTip === "function") hideTip(); });

/* v0.24 (Stefan, 16 Nov: "add the expiry date ... so we know how old the items are"; migration 047): deliveries carry an expiry date
   for items with "Track expiry". os_expiring: the newest deliveries fill the expected stock first, so the oldest batch still on the
   shelf is the one listed. An estimate, not a batch-by-batch record. */
function skExpiringHTML() {
  const L = (typeof EXPIRING !== "undefined" ? EXPIRING : []).filter(e => Store.item(e.item));
  if (!L.length) return "";
  const band = d => d < 0 ? chip("bad", "expired") : d <= 7 ? chip("bad", d + " d") : d <= 14 ? chip("warn", d + " d") : chip("", d + " d");
  const left = e => e.count != null && e.countUnit ? `${fmt(e.count)} ${esc(e.countUnit)}` : `${fmt(e.left)} ${esc(e.unit)}`;
  return `<section class="card"><h2>Expiring soon <span class="tiny mut">next 30 days · oldest delivery still on the shelf</span></h2><div class="itwrap flat"><table class="itbl"><thead><tr><th>Item</th><th class="h1">Delivered</th><th class="n">About left</th><th class="n">Expires</th></tr></thead><tbody>${L.map(e => `<tr onclick="go('#/item/${encodeURIComponent(e.item)}')"><td class="nm">${esc(e.name)}</td><td class="h1 mut">${esc(dayName(e.delivered))}</td><td class="n num">${left(e)}</td><td class="n">${esc(dayName(e.exp))} ${band(e.days)}</td></tr>`).join("")}</tbody></table></div><div class="itfoot tiny mut">Use these first. "About left" assumes the newest deliveries are still on the shelf and the older ones were used.</div></section>`;
}

/* v0.25 (Stefan, 16 Nov: "we want to see when the last time was they received a broom ... how many liters they're consuming"):
   what reached this place — deliveries plus transfers in — the last one and the average per month over 90 days. For brooms, mops,
   sand and cleaning liquids this is the consumption, with no nightly count needed. */
function skInflow(it) {
  const st = typeof curStore === "function" ? curStore() : "P99", since = addDays(today(), -90), ev = [];
  (S.receipts || []).forEach(r => { if (r.kind === "other" || (r.location && r.location !== st)) return; r.lines.forEach(l => { if (l.item === it.id && l.qty > 0) ev.push({ day: r.day, qty: +l.qty, how: r.supplier || "delivery" }); }); });
  (S.transfers || []).forEach(t => { if (t.to !== st || !t.received_at) return; t.lines.forEach(l => { if (l.item === it.id && l.received > 0) ev.push({ day: t.day, qty: +l.received, how: "from " + (typeof locName === "function" ? locName(t.from) : t.from) }); }); });
  ev.sort((a, b) => a.day < b.day ? 1 : -1);
  const win = ev.filter(e => e.day >= since), first = win.length ? win[win.length - 1].day : null;
  const days = first ? Math.max(30, Math.round((new Date(today() + "T00:00:00") - new Date(first + "T00:00:00")) / 864e5)) : null;
  const tot = win.reduce((a, e) => a + e.qty, 0);
  return { last: ev[0] || null, n: win.length, perMonth: days ? tot / days * 30 : null };
}
function skInflowHTML(it) {
  const x = skInflow(it), isTool = (it.cat || "") === "tools & equipment";
  if (!x.last && !isTool) return "";
  const base = q => it.per && it.unit !== it.base ? ` <span class="tiny mut">(${fmt(Math.round(q * it.per * 10) / 10)} ${esc(it.base)})</span>` : "";
  const big = q => { if (!(it.per && it.unit !== it.base)) return ""; const b = q * it.per; return b >= 1000 && ["g", "ml"].includes(it.base) ? ` <span class="tiny mut">≈ ${fmt(Math.round(b / 100) / 10)} ${it.base === "g" ? "kg" : "L"}</span>` : base(q); };
  return `<section class="card"><h2>Received here <span class="tiny mut">deliveries and transfers in · 90 days</span></h2><div class="grid2">
    ${tile("Last received", x.last ? esc(dayName(x.last.day)) : "—", x.last ? `${fmt(x.last.qty)} ${esc(it.unit)} · ${esc(x.last.how)}` : `<span class="mut">nothing recorded yet</span>`, "")}
    ${tile("Per month", x.perMonth != null ? `${fmt(Math.round(x.perMonth * 10) / 10)} <span class="small mut">${esc(it.unit)}</span>` : "—", x.perMonth != null ? `${x.n} time${x.n === 1 ? "" : "s"} in 90 days${big(x.perMonth)}` : `<span class="mut">needs a delivery first</span>`, "")}</div>
    ${isTool ? `<div class="tiny mut" style="margin-top:6px">Not counted every night: what was received is what was used. Record each new broom, mop or refill under Receive or as a pull-out.</div>` : ""}</section>`;
}

/* ---------- YIELD (v0.45, 2026-12-09, migration 071) ----------
   The crew does not stock mango as whole fruit: 10 kg comes in, about 5 kg of flesh goes into the chiller, and the recipes weigh flesh.
   The app booked the 10 kg and each sale took flesh grams off it, so expected stock ran far above the shelf and counts showed red.
   Stefan in the store meeting (9 Dec): weigh it a few times and work out the yield. item.yield_pct = the usable share (average of the last
   three weighings of that item code in any store). With a yield: Receive books the usable part (and the price per usable kg), Count takes
   the usable weight plus any whole fruit not peeled yet (whole × yield). Without one nothing changes. */
const YL = { state: "idle", items: [] };
function ylLoad(force) {
  if (YL.state === "ok" && YL.store !== skStore()) force = true;   /* the office switched store */
  if (YL.state === "loading") return; if (YL.state === "ok" && !force) { ylApply(); return; }   /* a store switch reloads ITEMS: put the yields back on */
  if (typeof sb === "undefined") { YL.state = "ok"; return; }
  YL.state = "loading"; YL.store = skStore();
  sb.rpc("os_yields", { p_store: YL.store }).then(({ data, error }) => {
    if (error || !data) { YL.state = "fail"; YL.err = error ? error.message : "no answer"; }
    else { YL.items = data.items || []; YL.state = "ok"; ylApply(); }
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (!typing && /^#\/(count|receive|yield)/.test(location.hash)) render();
  });
}
function ylApply() { const m = {}; YL.items.forEach(x => { if (x.yield != null) m[x.code] = +x.yield; }); ITEMS.forEach(i => { if (m[i.id] > 0 && m[i.id] <= 1) i.yld = m[i.id]; else delete i.yld; }); }
const ylOf = id => { const it = Store.item(id); return it && it.yld > 0 && it.yld < 1 ? it.yld : null; };
const ylPct = y => Math.round(y * 100) + " %";
/* Receive: the line as the crew checked it (whole fruit, invoice qty) → the line the stock gets (usable part, price per usable unit) */
function ylRcLine(l, kind) {
  const out = { item: l.item, qty: l.qty, text: l.text, price: l.price, size: l.size > 0 ? l.size : null, exp: l.exp || null };
  const y = kind === "pullout" ? null : ylOf(l.item); if (!y || !(l.qty > 0)) return out;
  const it = Store.item(l.item); out.qty = Math.round(l.qty * y * 1e4) / 1e4; if (l.price != null) out.price = l.price / y;
  out.text = `${l.text ? l.text + " · " : ""}${fmt(l.qty)} ${it.unit} whole, usable ${ylPct(y)} = ${fmt(out.qty)} ${it.unit}`; return out; }

/* v0.48: a saved line of a fruit with a yield holds the usable part; opening it again goes back to the whole weight, or saving would take the yield off twice */
function ylUndo(l) { const m = /(?:^| · )([\d.,]+) \S+ whole, usable \d+ % = /.exec(l.text || ""); const whole = m ? parseFloat(m[1].replace(/,/g, "")) : 0; if (!(whole > 0) || !(l.qty > 0)) return l;
  return Object.assign({}, l, { qty: whole, price: l.price != null ? l.price * l.qty / whole : l.price, text: l.text.slice(0, m.index) || null }); }
/* v0.48: bananas are peeled one by one when needed, so nobody can weigh "the usable part"; the peels go in their own bin and can be weighed. Usable = whole − waste. */
const ylByWaste = () => YL.mode ? YL.mode === "waste" : /banana/i.test(((YL.items.find(x => x.code === YL.pick) || {}).name) || "");
const ylNum = id => parseFloat(String(($(id) || {}).value || "").replace(/,/g, "."));
/* v0.49 (Hannah, 13 Dec): 4 of 6 weighings were typed in kilos on a screen that asked for grams. The crew chooses kg or g (kept on the tablet);
   the app saves grams. No rounding: v0.48 rounded "whole − peels" to one decimal, which in kilos turned 0.53 kg of banana into 0.5 (migration 076). */
const ylUnit = () => { try { return localStorage.getItem("rocketos_yl_unit") === "g" ? "g" : "kg"; } catch (e) { return "kg"; } };
const ylG = v => ylUnit() === "kg" ? v * 1000 : v;
function ylSetUnit(u) { const w = $("#ylw").value, s2 = $("#ylu").value, n = $("#yln").value; try { localStorage.setItem("rocketos_yl_unit", u); } catch (e) { } render(); $("#ylw").value = w; $("#ylu").value = s2; $("#yln").value = n; ylLive(); }
function ylPick(code) { YL.pick = code; YL.mode = null; render(); }
function ylMode(m) { const w = $("#ylw").value, n = $("#yln").value; YL.mode = m; render(); $("#ylw").value = w; $("#yln").value = n; ylLive(); }
function ylSave() {
  const code = $("#ylit").value, wRaw = ylG(ylNum("#ylw")), sRaw = ylG(ylNum("#ylu")), whole = Math.round(wRaw), second = Math.round(sRaw), waste = ylByWaste(), usable = waste ? whole - second : second; let note = $("#yln").value.trim();
  if (!code) return toast("Pick the item."); if (!(wRaw > 0) || !(sRaw > 0)) return toast("Type both weights."); if (wRaw < 50) return toast(ylUnit() === "g" ? "Under 50 g: did you mean kilos? Tap kg." : "Weigh at least a few pieces (50 g or more)."); if (waste && !(usable > 0)) return toast("The peels cannot weigh as much as the whole fruit."); if (waste) note = `peels ${fmt(second)} g${note ? " · " + note : ""}`; if (usable > whole) return toast("The usable part cannot weigh more than the whole.");
  YL.busy = true; render();
  sb.rpc("os_yield_save", { p: { store: skStore(), code, whole, usable, note } }).then(({ data, error }) => { YL.busy = false;
    if (error) { toast(error.message); render(); return; }
    YL.pick = code; toast(`Saved: ${ylPct(usable / whole)} · yield now ${ylPct(data.yield)} (${data.tests} weighing${data.tests > 1 ? "s" : ""})`); ylLoad(true); render(); }); }
function ylLive() { const w = ylG(ylNum("#ylw")), s = ylG(ylNum("#ylu")), bw = ylByWaste(), u = bw && w > 0 && s > 0 ? w - s : s; const el = $("#ylpct"); if (!el) return;
  if (bw && w > 0 && s >= w) { el.innerHTML = `<span class="band-bad">the peels weigh as much as the whole fruit</span>`; return; }
  el.innerHTML = w > 0 && u > 0 ? (u > w ? `<span class="band-bad">usable is more than the whole</span>` : `<b class="num">${ylPct(u / w)}</b> usable · ${ylUnit() === "kg" ? fmt(Math.round(w - u) / 1000) + " kg" : fmt(Math.round(w - u)) + " g"} waste`) : `<span class="mut">type both weights</span>`; }
function viewYield() {
  ylLoad(); const canSave = role() === "master" || role() === "officer" || role() === "lead";
  const its = YL.items.slice().sort((a, b) => (a.yield == null) - (b.yield == null) || a.name.localeCompare(b.name));
  const open = YL.pick; const done = its.filter(x => x.yield != null).length;
  const opts = its.map(x => `<option value="${esc(x.code)}" ${x.code === open ? "selected" : ""}>${esc(x.name)}${x.yield != null ? " · " + ylPct(x.yield) : ""}</option>`).join("");
  const bw = ylByWaste();
  const form = canSave ? `<section class="card ylf"><h2>Weigh one</h2>
    <div class="field"><label>Item</label><select class="in" id="ylit" onchange="ylPick(this.value)"><option value="">— choose —</option>${opts}</select></div>
    <div class="field"><label>What can you weigh?</label><div class="seg"><button class="btn ${bw ? "" : "on"}" onclick="ylMode('use')">The part we use</button><button class="btn ${bw ? "on" : ""}" onclick="ylMode('waste')">The peels and trimmings</button></div></div>
    <div class="field"><label>The scale shows</label><div class="seg">${["kg", "g"].map(u => `<button class="btn ${ylUnit() === u ? "on" : ""}" onclick="ylSetUnit('${u}')">${u === "kg" ? "Kilos (kg)" : "Grams (g)"}</button>`).join("")}</div></div>
    <div class="ylw"><div class="field"><label>1. Whole, as it came (${ylUnit()})</label><input class="in num" id="ylw" inputmode="decimal" placeholder="${ylUnit() === "kg" ? "e.g. 0.63" : "e.g. 630"}" oninput="ylLive()"></div>
    <div class="field"><label>${bw ? `2. Only the peels and trimmings (${ylUnit()})` : `2. Usable, ready for the food (${ylUnit()})`}</label><input class="in num" id="ylu" inputmode="decimal" placeholder="${bw ? (ylUnit() === "kg" ? "e.g. 0.1" : "e.g. 100") : (ylUnit() === "kg" ? "e.g. 0.53" : "e.g. 530")}" oninput="ylLive()"></div></div>
    <div class="small" id="ylpct"><span class="mut">type both weights</span></div>
    <div class="field"><label>Note</label><input class="in" id="yln" placeholder="${bw ? "e.g. lakatan, ripe" : "e.g. ripe Carabao mango, peeled and seeded"}"></div>
    <button class="btn primary full" ${YL.busy ? "disabled" : ""} onclick="ylSave()">${YL.busy ? "Saving…" : "Save the weighing"}</button></section>` : "";
  const rows = its.map(x => { const t = x.tests || [];
    return `<details class="card ylrow" ${x.code === open ? "open" : ""}><summary><div class="main"><div class="name">${esc(x.name)}</div><div class="meta">${t.length ? `${t.length} weighing${t.length > 1 ? "s" : ""} · last ${esc(dayName(String(t[0].at).slice(0, 10)))}${t.length < 3 ? ` · <span class="band-warn">weigh ${3 - t.length} more time${3 - t.length > 1 ? "s" : ""}</span>` : String(t[0].at).slice(0, 10) <= addDays(today(), -30) ? ` · <span class="band-warn">weigh again this month</span>` : ""}` : "not weighed yet"}</div></div>${x.yield != null ? `<b class="num ylv">${ylPct(x.yield)}</b>` : `<span class="chip">no yield</span>`}</summary>
      ${t.length ? `<table class="t"><thead><tr><th>Day</th><th class="n">Whole g</th><th class="n">Usable g</th><th class="n">Yield</th></tr></thead><tbody>${t.map(w => `<tr><td>${esc(dayName(String(w.at).slice(0, 10)))}<div class="tiny mut">${esc(w.store || "")}${w.note ? " · " + esc(w.note) : ""}</div></td><td class="n num">${fmt(+w.whole)}</td><td class="n num">${fmt(+w.usable)}</td><td class="n num">${ylPct(w.usable / w.whole)}</td></tr>`).join("")}</tbody></table><div class="tiny mut">The yield is the average of the last three weighings in any store.</div>` : `<div class="small mut">Weigh it once whole and once ready for the food.</div>`}</details>`; }).join("");
  const how = `<section class="card"><h2>How to weigh</h2>
    <div class="small">You do not need the whole delivery. A few pieces are enough, for example 5 bananas, 3 onions or 1 pineapple.</div>
    ${bw ? `<ol class="ylhow"><li>Before you prepare them, weigh these few pieces whole. Write it in 1.</li><li>Prepare them as usual, one by one or when an order comes. Put only their peels and trimmings in an empty container.</li><li>When these pieces are used, weigh only the peels and trimmings (take off the weight of the container). Write it in 2.</li></ol>` : `<ol class="ylhow"><li>Weigh a few pieces as they came, with skin and seeds. Write it in 1.</li><li>Prepare them the way the kitchen does: peel, seed, trim. Weigh only what goes into the food. Write it in 2.</li></ol>`}
    <div class="small"><b>How often:</b> three times on different days at the start. The app uses the average of the last three. After that, once a month, or sooner when the supplier, the variety or the ripeness changes.</div>
    <div class="tiny mut" style="margin-top:6px">With a yield, Receive puts the usable part into stock (10 kg mango at 50 % = 5 kg) and its true price per kg. Count asks for the usable weight, plus whole fruit that is not peeled yet.</div></section>`;
  const body = YL.state === "loading" || YL.state === "idle" ? `<div class="card mut small">Loading…</div>` : YL.state === "fail" ? `<div class="alert bad">Could not load the yields: ${esc(YL.err || "")}</div>` : form + `<h2 class="sec">${done} of ${its.length} weighed</h2>` + rows + how;
  return shell("Yield", `${esc(skStoreName())} · fruit and veg: usable part of what we buy`, body, { back: "#/stock" });
}

/* ---------- COUNT SHEET (v0.45, 2026-12-09) ----------
   Hannah in the store meeting: the keypad item by item is slow ("every item is one … click inside … go back again"), so she asked for
   paper forms first and the app after. Stefan: no double entry (twice the time, and a second chance to copy a number wrong); the app
   must work like the paper. The sheet: every place on one page in shelf order, the number box on the row, Next / Enter jumps to the next
   box, "+" adds (6+4+2 when the same item stands in three spots), "whole" for fruit with a yield.
   v0.47 (Hannah, 10 Dec): Count opens the sheet at once; the short list, the sheet / keypad switch and the keypad count are gone. Two counts stay:
   Everything (Monday), and the daily count, where the crew chooses the items. Only chosen items are on the sheet and only they are sent;
   the rest keeps its last count (Store.lastCount looks per item). The choice is kept on the tablet per store, so tomorrow starts with the same list.
   Monday opens on Everything, every other day on the daily count. */
const ckIsPlace = id => PLACES.some(p => p.id === id);
const ckPlaceOf = it => ckIsPlace(it.place) ? it.place : "";
const ckPlaces = () => PLACES.concat(ITEMS.some(i => !ckIsPlace(i.place)) ? [{ id: "", name: "No place yet" }] : []);   /* items without a place were on no count sheet at all */
function ckHas(id, d = S.draft) { return !d || d.kind !== "spot" || !!(d.pick && d.pick[id]) || d.lines[id] != null; }
function ckProg() {   /* the running count of this store, for the buttons and tiles elsewhere */
  const st = curStore(), d = S.draft && (!S.draft.store || S.draft.store === st) ? S.draft : (S.drafts || {})[st]; if (!d) return { n: 0, tot: 0 };
  const its = ITEMS.filter(i => ckHas(i.id, d)); return { n: its.filter(i => d.lines[i.id] != null).length, tot: its.length }; }
function ckTile() { const p = ckProg(); return p.n ? [`${p.n}/${p.tot}`, "in progress, continue"] : wd(today()) === 1 ? [`${ITEMS.length}`, "everything, Monday count"] : ["Daily", "choose the items"]; }
const ckKey1 = () => "rocketos_daily_" + curStore();
function ckRemembered() { let ids = null; try { ids = JSON.parse(localStorage.getItem(ckKey1()) || "null"); } catch (e) { }
  const out = {}; (Array.isArray(ids) ? ids : ITEMS.filter(i => i.nightly).map(i => i.id)).forEach(id => { if (Store.item(id)) out[id] = true; }); return out; }
function ckSetKind(k) { startDraft(); const d = S.draft; if (d.kind === k) return; d.kind = k; if (k === "spot") { if (!d.pick) d.pick = ckRemembered(); } else d.choosing = false; save(); window.scrollTo(0, 0); render(); }
const ckSeg = () => `<div class="seg">${[["spot", "Daily count"], ["full", "Everything (Monday)"]].map(([k, l]) => `<button class="btn ${(S.draft.kind === "spot") === (k === "spot") ? "on" : ""}" onclick="ckSetKind('${k}')">${l}</button>`).join("")}</div>`;
const ckBack = () => canManage() ? "#/stock" : "#/today";
function viewCount() { startDraft(); const d = S.draft; if (d.kind === "spot" && (d.choosing || !ITEMS.some(i => ckHas(i.id)))) { d.choosing = true; return viewCountPick(); } return viewCountSheet(null); }
/* the daily count: choose the items */
let ckQ = "";
function ckNPick() { return ITEMS.filter(i => ckHas(i.id)).length; }
function ckPickSet(id, on) { const d = S.draft; d.pick = d.pick || {}; if (on) d.pick[id] = true; else { delete d.pick[id]; delete d.lines[id]; delete d.text[id]; if (d.raw) delete d.raw[id]; if (d.skip) delete d.skip[id]; } }
function ckPickTap(el) { const id = el.dataset.id; if (!el.checked && S.draft.lines[id] != null && !confirm(`${Store.item(id).name}: ${fmt(S.draft.lines[id])} is already counted. Take it off the list?`)) { el.checked = true; return; } ckPickSet(id, el.checked); save(); ckPickPaint(); }
function ckPickAll(pl, on) { const its = ITEMS.filter(i => pl == null || ckPlaceOf(i) === pl); if (!on && its.some(i => S.draft.lines[i.id] != null) && !confirm("Some of these are already counted. Take them off the list?")) return; its.forEach(i => ckPickSet(i.id, on)); save(); render(); }
function ckPickPaint() { const n = ckNPick(); const b = document.querySelector(".ckgo"); if (b) { b.disabled = !n; b.textContent = n ? `Count ${n} item${n === 1 ? "" : "s"}` : "Choose at least one item"; }
  document.querySelectorAll(".ckhead[data-pl]").forEach(h => { const its = ITEMS.filter(i => ckPlaceOf(i) === h.dataset.pl); const m = its.filter(i => ckHas(i.id)).length; const c = h.querySelector(".ckn"); if (c) c.textContent = `${m} of ${its.length}`; const t = h.querySelector(".ckall"); if (t) { t.textContent = m === its.length ? "None" : "All"; t.dataset.on = m === its.length ? "" : "1"; } }); }
function ckPickFind(q) { ckQ = q; const s = q.trim().toLowerCase(); document.querySelectorAll(".ckpl").forEach(sec => { let any = false; sec.querySelectorAll(".ckpick").forEach(r => { const hit = !s || r.dataset.n.includes(s); r.hidden = !hit; if (hit) any = true; }); sec.hidden = !any; }); }
function ckPickDone() { const d = S.draft; d.choosing = false; try { localStorage.setItem(ckKey1(), JSON.stringify(ITEMS.filter(i => ckHas(i.id)).map(i => i.id))); } catch (e) { } ckQ = ""; save(); window.scrollTo(0, 0); go("#/count"); }
function viewCountPick() {
  const n = ckNPick(); const pls = ckPlaces().map(p => ({ p, its: ITEMS.filter(i => ckPlaceOf(i) === p.id) })).filter(x => x.its.length);
  if (ckQ) setTimeout(() => ckPickFind(ckQ), 0);
  return shell("Choose items", `Daily count · ${dayLong(today())}`, `${ckSeg()}
    <div class="tiny mut">Tick what you count today. Only these are sent; every other item stays as it is. The tablet remembers the list.</div>
    <div class="cksearch"><input class="in" type="search" placeholder="Find an item" value="${esc(ckQ)}" oninput="ckPickFind(this.value)" aria-label="Find an item"><button class="btn" onclick="ckPickAll(null,false)">Clear all</button></div>
    ${pls.map(({ p, its }) => { const m = its.filter(i => ckHas(i.id)).length; return `<div class="ckpl"><h2 class="ckhead" data-pl="${esc(p.id)}"><span>${esc(p.name)} <span class="ckn num small mut">${m} of ${its.length}</span></span><button class="btn sm ckall" data-on="${m === its.length ? "" : "1"}" onclick="ckPickAll(this.closest('.ckhead').dataset.pl,!!this.dataset.on)">${m === its.length ? "None" : "All"}</button></h2>
      <div class="list">${its.map(i => `<label class="ckpick" data-n="${esc(i.name.toLowerCase())}"><input type="checkbox" data-id="${esc(i.id)}" ${ckHas(i.id) ? "checked" : ""} onchange="ckPickTap(this)"><span>${esc(i.name)}</span></label>`).join("")}</div></div>`; }).join("")}
    <div class="bottom-act"><button class="btn primary full ckgo" ${n ? "" : "disabled"} onclick="ckPickDone()">${n ? `Count ${n} item${n === 1 ? "" : "s"}` : "Choose at least one item"}</button></div>`, { back: ckBack() });
}
function ckCountOne(id) { startDraft(); const d = S.draft; if (d.kind === "spot") { (d.pick = d.pick || {})[id] = true; d.choosing = false; } save(); ckRecount(id); }
function ckSum(s) { s = String(s == null ? "" : s).replace(/,/g, ".").replace(/\s/g, ""); if (!s) return null; const ps = s.split("+").filter(x => x !== ""); if (!ps.length) return null;
  let t = 0; for (const p of ps) { if (!/^\d*\.?\d*$/.test(p) || p === ".") return NaN; t += parseFloat(p); } return Math.round(t * 1e4) / 1e4; }
function ckFields(it) {   /* [{k, lab, f}] f = count units in one of what is typed */
  const F = []; if (it.pack) F.push({ k: "packs", lab: `${it.packUnit} ×${it.pack}`, f: it.pack }, { k: "loose", lab: `loose ${it.unit}`, f: 1 });
  else F.push({ k: "loose", lab: it.yld ? `${it.unit} usable` : it.unit, f: 1 });
  padAlt(it).forEach((a, i) => F.push({ k: "a" + i, lab: altLabel(it, a), f: a.per / it.per }));
  if (it.yld) F.push({ k: "whole", lab: `${it.unit} whole`, f: it.yld });
  return F; }
function ckCalc(it, raw) {   /* → {total, text, bad} from what is typed in the row */
  let tot = 0, any = false, bad = false; const parts = [];
  ckFields(it).forEach(fd => { const v = raw && raw[fd.k]; const n = ckSum(v); if (n == null) return; if (isNaN(n)) { bad = true; return; } any = true; tot += n * fd.f;
    const ex = String(v).replace(/\s/g, "").split("+").filter(x => x !== ""); parts.push(`${ex.length > 1 ? ex.join(" + ") + " = " : ""}${fmt(n)} ${fd.lab}${fd.k === "whole" ? ` (×${ylPct(it.yld)})` : ""}`); });
  return { total: any ? Math.round(tot * 1e4) / 1e4 : null, text: parts.join(" · "), bad }; }
function ckIn(el) {
  const d = S.draft; d.raw = d.raw || {}; const id = el.dataset.id, k = el.dataset.k; const it = Store.item(id); if (!it) return;
  el.value = el.value.replace(/[^0-9.,+]/g, ""); const r = d.raw[id] = Object.assign({}, d.raw[id], { [k]: el.value }); if (!el.value) delete r[k]; if (!Object.keys(r).length) delete d.raw[id];
  const c = ckCalc(it, d.raw[id]);
  if (c.total != null && !c.bad) { d.lines[id] = c.total; d.text[id] = c.text; if (d.skip) delete d.skip[id]; } else { delete d.lines[id]; delete d.text[id]; }
  save(); ckPaint(id); }
function ckPaint(id) {   /* update the row and the progress without redrawing the page (the keyboard stays up) */
  const it = Store.item(id), row = document.querySelector(`.ckrow[data-id="${CSS.escape(id)}"]`); if (!it || !row) return;
  const c = ckCalc(it, (S.draft.raw || {})[id]); const tEl = row.querySelector(".cktot");
  row.classList.toggle("done", S.draft.lines[id] != null); row.classList.toggle("bad", c.bad);
  if (tEl) tEl.innerHTML = c.bad ? `<span class="band-bad">numbers and + only</span>` : c.total != null && (c.text.includes("=") || ckFields(it).length > 1) ? `= <b class="num">${fmt(c.total)}</b> ${esc(it.unit)}${it.per && it.per !== 1 ? ` · ${fmt(Math.round(c.total * it.per))} ${esc(it.base)}` : ""}` : "";
  const pl = ckPlaceOf(it), pr = skPlaceProg({ id: pl }), h = document.querySelector(`.ckhead[data-pl="${CSS.escape(pl)}"] .ckn`); if (h) h.textContent = `${pr.c + pr.s}/${pr.its.length}`;
  const all = ckPlaces().filter(p => itemsIn(p.id).length).map(p => skPlaceProg(p)); const n = skSum(all.map(x => x.c)), tot = skSum(all.map(x => x.its.length)), s = skSum(all.map(x => x.s));
  const b = document.querySelector(".ckbar i"); if (b) b.style.width = (tot ? (n + s) / tot * 100 : 0) + "%"; const bn = document.querySelector(".ckcount"); if (bn) bn.textContent = `${n} counted · ${tot - n - s} left`;
  const send = document.querySelector(".cksend"); if (send) { send.disabled = !n; send.textContent = `Review and send · ${n}`; } }
let ckFoc = null;
function ckKey(e, el) { if (e.key !== "Enter") return; e.preventDefault(); const all = [...document.querySelectorAll("input.ckin")]; const nx = all[all.indexOf(el) + 1]; if (nx) { nx.focus(); nx.scrollIntoView({ block: "center", behavior: "smooth" }); } else el.blur(); }
function ckPlus(id) { const row = document.querySelector(`.ckrow[data-id="${CSS.escape(id)}"]`); if (!row) return; let el = ckFoc && row.contains(ckFoc) ? ckFoc : row.querySelector("input.ckin");
  if (el.value && !/\+$/.test(el.value)) el.value += "+"; el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (x) { } }
function ckSkip(id) { skSkip(id); const d = S.draft; if (d.raw) delete d.raw[id]; const row = document.querySelector(`.ckrow[data-id="${CSS.escape(id)}"]`);
  if (row) { row.classList.toggle("skipped", !!(d.skip && d.skip[id])); row.querySelectorAll("input.ckin").forEach(x => { x.value = ""; x.disabled = !!(d.skip && d.skip[id]); }); const b = row.querySelector(".ckskip"); if (b) b.textContent = d.skip && d.skip[id] ? "skipped ↺" : "skip"; } ckPaint(id); }
function viewCountSheet(placeId) {
  startDraft(); ylLoad(); const d = S.draft; d.raw = d.raw || {}; const sk = d.skip || {}; const daily = d.kind === "spot";
  if (daily && !ITEMS.some(i => ckHas(i.id))) return viewCount();   /* nothing chosen yet */
  const pls = ckPlaces().filter(p => itemsIn(p.id).length); const P = pls.map(p => ({ p, ...skPlaceProg(p) }));
  const tot = skSum(P.map(x => x.its.length)), c = skSum(P.map(x => x.c)), s = skSum(P.map(x => x.s));
  const row = it => { const raw = d.raw[it.id] || {}; const q = d.lines[it.id]; const skipped = q == null && sk[it.id]; const F = ckFields(it);
    if (q != null && !Object.keys(raw).length) raw.loose = String(q);   /* counted with the keypad: the total shows in the count-unit box */
    const lc = Store.lastCount(it.id);
    return `<div class="ckrow ${q != null ? "done" : ""} ${skipped ? "skipped" : ""}" data-id="${esc(it.id)}"><div class="ckname"><div class="name">${esc(it.name)}${skVerify(it)}</div>
      <div class="meta">${lc ? `last ${esc(dayName(lc.day).replace(/^\w+, /, ""))}` : "first count"}${it.yld ? ` · usable ${ylPct(it.yld)}` : ""} · <button class="ckskip" onclick="ckSkip('${esc(it.id)}')">${skipped ? "skipped ↺" : "skip"}</button></div></div>
      <div class="ckf">${F.map(fd => `<label class="ckbox"><input class="in num ckin" inputmode="decimal" enterkeyhint="next" autocomplete="off" data-id="${esc(it.id)}" data-k="${fd.k}" value="${esc(raw[fd.k] || "")}" placeholder="–" ${skipped ? "disabled" : ""} oninput="ckIn(this)" onkeydown="ckKey(event,this)" onfocus="ckFoc=this" aria-label="${esc(it.name)}: ${esc(fd.lab)}"><span>${esc(fd.lab)}</span></label>`).join("")}
      <button class="btn ckplus" onmousedown="event.preventDefault()" onclick="ckPlus('${esc(it.id)}')" aria-label="Add another spot of ${esc(it.name)}">+</button></div>
      <div class="cktot tiny"></div></div>`; };
  const jump = `<div class="ckjump">${P.map(x => `<button class="chip ${x.left === 0 ? "ok" : ""}" onclick="document.querySelector('.ckhead[data-pl=&quot;${esc(x.p.id)}&quot;]').scrollIntoView({behavior:'smooth'})">${esc(x.p.name)}</button>`).join("")}</div>`;
  const body = P.map((x, i) => `<h2 class="ckhead" data-pl="${esc(x.p.id)}"><span><span class="mut">${i + 1}.</span> ${esc(x.p.name)}</span><span class="ckn num small mut">${x.c + x.s}/${x.its.length}</span></h2><div class="list">${x.its.map(row).join("")}</div>`).join("");
  if (placeId) setTimeout(() => { const h = document.querySelector(`.ckhead[data-pl="${CSS.escape(placeId)}"]`); if (h) h.scrollIntoView(); }, 0);
  setTimeout(() => Object.keys(d.raw).forEach(ckPaint), 0);
  return shell(daily ? "Daily count" : "Full count", `${dayLong(today())} · ${tot} item${tot === 1 ? "" : "s"}`, `${ckSeg()}
    ${d.bday && d.bday !== today() && c ? `<div class="alert warn">This count was started on ${esc(dayName(d.bday))}. Send it, or discard it at the bottom and start new.</div>` : ""}
    ${daily ? `<div class="ckday"><span class="small">Only these ${tot} are sent. Every other item stays as it is.</span><button class="btn sm" onclick="S.draft.choosing=true;save();window.scrollTo(0,0);go('#/count')">Choose items</button></div>` : ""}
    <div class="cksticky"><div class="ckbar bar"><i style="width:${tot ? (c + s) / tot * 100 : 0}%"></i></div><div class="small mut ckcount">${c} counted · ${tot - c - s} left</div>${jump}</div>
    <div class="tiny mut">Walk the places in this order and type what you see. Same item in two spots: type 6, tap +, type 4. Empty box = not counted. Saved on this tablet as you type; send at the end.</div>
    ${body}
    <div class="bottom-act"><button class="btn primary full cksend" ${c ? "" : "disabled"} onclick="go('#/count/summary')">Review and send · ${c}</button></div>
    <button class="btn ghost full danger" data-hold="Hold the button to discard the count" onclick="if(sure('Throw away this count?')){S.draft=null;save();go('#/count')}">Hold to discard the count</button>`, { back: ckBack() });
}
function ckRecount(id) { const it = Store.item(id), pl = it ? ckPlaceOf(it) : ""; go('#/count' + (pl ? '/' + encodeURIComponent(pl) : "")); setTimeout(() => {
  const el = document.querySelector(`input.ckin[data-id="${CSS.escape(id)}"]`); if (el) { el.scrollIntoView({ block: "center" }); el.focus(); el.select(); } }, 30); }
