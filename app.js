/* Pizza 99 OS — UI v0.2 (2026-10-17). Plain JS, hash routes, no build step. Icons: Untitled UI sprite in icons.js (ic()). */
const S = Store.load();
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad2 = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/* The working day runs from 09:00 to 04:00 the next morning (UTAK cutoff 04:00): today() is the BUSINESS day, so a closing done at 00:40 still belongs to the day that opened at 09:00. nowISO() is the real clock. */
const today = () => ymd(new Date(Date.now() - 4 * 3600e3));
const nowISO = () => { const d = new Date(); return `${ymd(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
const wd = s => new Date(s + "T00:00:00").getDay();
const dayName = d => new Date(d + "T00:00:00").toLocaleDateString("en-PH", { weekday: "short", day: "numeric", month: "short" });
const dayLong = d => new Date(d + "T00:00:00").toLocaleDateString("en-PH", { weekday: "long", day: "numeric", month: "long" });
const timeOf = iso => iso ? iso.slice(11, 16) : "";
const ageDays = iso => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000));
const go = h => { if (location.hash === h) { toggleNav(false); if (typeof render === "function") render(); } else location.hash = h; };   /* same hash fires no hashchange, so draw it here */
const save = () => Store.save();
let toastT = null;
function toast(msg) { let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 2400); }
function applyTheme() { document.documentElement.setAttribute("data-theme", S.theme || "light"); }
const me = () => Store.person(S.me);
/* ROLES_ON = false (Stefan, 2026-10-17 via the plugin message): the app runs as a one-person show — whoever is signed in sees and encodes everything.
   The name is kept only for "who did it". Flip to true to restore crew / lead / walk / office views. */
const ROLES_ON = false;
const role = () => { const r = window.DB_ROLE ? window.DB_ROLE : (!me() ? "crew" : ROLES_ON ? me().role : "master"); return r === "admin" || r === "finance" ? "walk" : r; }; /* signed in: the role comes from the database. admin (Chris) gets the office screens of walk; the to-do board shows her every venue (migration 019) */
const isOffice = () => ["walk", "admin", "master"].includes(role());
const canManage = () => role() !== "crew";

/* ---------- photos: the device camera, downscaled, kept on this device until the database exists ---------- */
const PHOTO_BIG = {};   /* v0.33: a sharper copy of the last capture (v0.74.1: one, not three), in memory only, for the invoice reader. The kept photo stays 900 px to spare the phone's storage */
function takePhoto(cb, gallery) {   /* v0.47: the camera opens everywhere again (Hannah, 10 Dec). gallery=true is the second button on Receive (photoPick); its photo id starts with "phg-", so the office sees which ones came from the gallery */
  /* v0.74.1 (Hannah, 26 Dec: gallery upload fails at MCC, the app crashes on the DC phone): the field is part of the page, a photo that cannot be opened says so, and the big picture is opened once, not twice */
  document.querySelectorAll("input.phinp").forEach(x => x.remove());
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.className = "phinp"; inp.style.display = "none"; if (!gallery) inp.setAttribute("capture", "environment");
  inp.onchange = () => { const f = inp.files && inp.files[0]; inp.remove(); if (!f) return; const url = URL.createObjectURL(f), img = new Image();
    const no = () => { URL.revokeObjectURL(url); img.onload = img.onerror = null; img.src = ""; photoNo(f, gallery); };
    const shrink = (src, w, h, max, q) => { const s = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext("2d").drawImage(src, 0, 0, c.width, c.height); const d = c.toDataURL("image/jpeg", q); if (d.length < 200) throw new Error("empty picture"); return [c, d]; };
    img.onerror = no;
    img.onload = () => { let small, id;
      try { const [c, d] = shrink(img, img.naturalWidth, img.naturalHeight, 2000, 0.82); small = shrink(c, c.width, c.height, 900, 0.72); id = (gallery ? "phg-" : "ph-") + Date.now(); PHOTO_BIG[id] = d; Object.keys(PHOTO_BIG).slice(0, -1).forEach(k => delete PHOTO_BIG[k]); c.width = small[0].width = 0; } catch (e) { return no(); }
      S.photos[id] = small[1]; URL.revokeObjectURL(url); img.onload = img.onerror = null; img.src = ""; save(); cb(id); };
    img.src = url; };
  document.body.appendChild(inp); inp.click();
}
function photoNo(f, gallery) {
  const heic = /hei[cf]/i.test((f.type || "") + " " + (f.name || ""));
  document.querySelectorAll(".sheet-bg.phno").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "sheet-bg phno"; d.onclick = e => { if (e.target === d || e.target.closest("button")) d.remove(); };
  d.innerHTML = `<div class="card" role="alertdialog" aria-label="Photo not added" style="max-width:340px;margin:auto"><b>This photo was not added.</b><div class="small" style="margin:8px 0 14px">${heic ? "The phone saved it in a format the app cannot open (HEIC)." : "The app could not open this photo."} ${gallery ? "Open the photo on your phone, take a screenshot of it, and choose the screenshot." : "Please take the photo again."}</div><button class="btn primary" style="width:100%">OK</button></div>`;
  document.body.appendChild(d); d.querySelector("button").focus();
}
const thumb = (id, cls = "") => id && S.photos[id] ? `<img class="thumb ${cls}" src="${S.photos[id]}" alt="photo" onclick="event.stopPropagation();openPhoto('${id}')">` : "";
function openPhoto(id) { const d = document.createElement("div"); d.className = "sheet-bg"; d.onclick = () => d.remove(); d.innerHTML = `<img src="${S.photos[id]}" style="max-width:96vw;max-height:90vh;border-radius:12px;margin:auto">`; document.body.appendChild(d); }
const photoBtn = (label, onId, has) => `<button class="photo ${has ? "has" : ""}" onclick="takePhoto(id=>{${onId}})">${ic("camera-01")} ${has ? "Retake" : label}</button>`;
/* v0.47.1 (Hannah, 10 Dec): Receive has the camera and the gallery side by side, one tap each. In v0.47.0 the gallery was a plain text button behind a second tap and she did not find it. */
const fromGallery = p => /(^|\/)phg-/.test(p || "");
const photoPick = (label, onId, has) => `<div class="field"><label>${label}</label><div class="phpick">${photoBtn("Take a photo", onId, has && !fromGallery(has) ? has : "")}<button class="photo ${fromGallery(has) ? "has" : ""}" onclick="takePhoto(id=>{${onId}},true)">${ic("image-01")} From gallery</button></div><div class="tiny mut">${fromGallery(has) ? "This photo is from the gallery." : "Gallery: only when the person in charge is not at the store yet."}</div></div>`;

/* ---------- roles & tabs ---------- */
const ICON = { home: "home-02", check: "clipboard-check", grid: "grid-01", box: "package", alert: "alert-triangle", cash: "bank-note-01", dots: "dots-horizontal", list: "list", finance: "wallet-02", sun: "sun", coins: "coins-01" };
const TABS = {
  crew: [["today", "Today", "home", "#/today"], ["clean", "Clean", "check", "#/clean"], ["count", "Count", "grid", "#/count"], ["receive", "Receive", "box", "#/receive"], ["report", "Report", "alert", "#/report"]],
  lead: [["today", "Today", "home", "#/today"], ["stock", "Stock", "grid", "#/stock"], ["clean", "Clean", "check", "#/clean"], ["more", "More", "dots", "#/more"]],
  walk: [["walk", "Walk", "check", "#/walk"], ["tasks", "Tasks", "list", "#/tasks"], ["report", "Report", "alert", "#/report"], ["more", "More", "dots", "#/more"]], /* Cherry: the morning run, her tasks, problems; no sales, stock levels or finance */
  office: [["today", "Today", "home", "#/today"], ["sales", "Sales", "cash", "#/sales"], ["stock", "Stock", "grid", "#/stock"], ["clean", "Clean", "check", "#/clean"], ["more", "More", "dots", "#/more"]],
};
const tabsFor = () => TABS[role() === "crew" ? "crew" : role() === "lead" ? "lead" : role() === "walk" ? "walk" : "office"];
/* The sidebar (tablet and laptop width) has room for every section; the phone bottom bar keeps five. Order = the day of the store, and the order of the walkthrough deck (Stefan, 2026-11-03). */
const SIDEBAR = [["today", "Today", "home", "#/today"], ["walk", "Morning run", "sun", "#/walk"], ["sales", "Sales", "cash", "#/sales"], ["stock", "Stock", "grid", "#/stock"], ["clean", "Clean", "check", "#/clean"], ["report", "Report", "alert", "#/report"], ["tasks", "Tasks", "list", "#/tasks"], ["finance", "Finance", "finance", "#/finance"], ["more", "More", "dots", "#/more"]];
const sidebarFor = () => role() === "master" ? SIDEBAR : role() === "admin" ? SIDEBAR.filter(t => t[0] !== "finance") : tabsFor();   /* walk, lead and crew keep their short bars */
function tabOf(route, ids = tabsFor().map(t => t[0])) { const seg = route.split("/")[1] || "today";
  const map = { count: "stock", item: "stock", items: "stock", receive: "stock", receipts: "stock", variance: "stock", minimums: "stock", overview: "finance", pl: "finance", transfers: "stock", transfer: "stock", order: "stock", daily: "stock", approve: "more", bills: "finance", money: "finance", sizes: "stock", suppliers: "more", supplier: "more", stores: "more", task: "tasks", tasks: "more", cash: "more", walk: "more", report: "more", tickets: "more" };
  if (seg === "finance") return role() === "master" ? "finance" : "more";
  if (seg === "tickets" && ids.includes("report")) return "report";
  if (ids.includes(seg)) return seg; const m = map[seg]; if (m && ids.includes(m)) return m; return "more"; }

/* ---------- shell ---------- */
function shell(title, sub, body, { back } = {}) {   /* v0.17: Home + three pinned modules + More (nav-v2.js) */
  const p = me(); const seg = (location.hash.slice(1) || "/today").split("/")[1] || "today";
  const menuPage = (location.hash.slice(2) || "today").split("/").filter(Boolean).length <= 1 && typeof MODULES !== "undefined" && MODULES.some(x => x[0] === seg && x[4] !== "Settings");   /* v0.29: a menu page needs no back arrow where the menu is on screen (styles.css hides .menuback from 1100 px) */
  const two = ["today", "item", "supplier"].includes(seg) ? " two" : "";   /* v0.26.0: detail pages in two columns on a wide screen (styles.css, layout block) */
  return `
  <div class="navscrim" onclick="toggleNav(false)"></div>
  <nav class="sidebar"><div class="brand"><img class="rb-line rb-light" src="brand/rb-lockup-line-light.svg" alt="Rocket Boracay"><img class="rb-line rb-dark" src="brand/rb-lockup-line-dark.svg" alt="Rocket Boracay"></div>${sidebarHTML(seg)}</nav>
  <div class="page">
    <header class="top"><button class="navbtn" onclick="toggleNav()" aria-label="Menu"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>${back ? `<button class="back${menuPage ? " menuback" : ""}" onclick="go('${back}')" aria-label="Back">${ic("chevron-left")}</button>` : ""}
      <div class="ttl"><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ""}</div>
      ${typeof ui2 === "function" && ui2() ? newBtnHTML() : ""}${storeChip()}<button class="me" onclick="go('#/settings')" aria-label="Settings"><span class="av">${p ? esc(p.short[0]) : "?"}</span></button>
    </header>
    <main class="wrap${two}">${body}</main>
  </div>
  <nav class="tabbar">${tabbarHTML(seg)}</nav>${storeSheetHTML()}${typeof newMenuHTML === "function" ? newMenuHTML() : ""}`;
}
const card = (inner, onclick, cls = "") => `<section class="card ${onclick ? "tap" : ""} ${cls}" ${onclick ? `onclick="${onclick}"` : ""}>${inner}</section>`;
const kpi = (lab, val, trend, cls = "") => `<div class="kpi"><div class="lab">${lab}</div><div class="val num ${cls}">${val}</div>${trend ? `<div class="trend">${trend}</div>` : ""}</div>`;
const ring = (p, ok) => `<div class="ring ${ok ? "ok" : ""}" style="--p:${Math.round(p)}"><b>${Math.round(p)}%</b></div>`;
const chip = (cls, text) => `<span class="chip ${cls}"><i class="dot"></i>${text}</span>`;

/* ---------- WHO ---------- */
let pinBuf = "", pinWho = null;
function viewWho() {
  const names = PEOPLE.filter(p => p.id !== "store").map(p => `<button class="btn ${pinWho === p.id ? "primary" : ""}" onclick="S.me='${p.id}';save();go('#/today')">${esc(p.short)}<span class="tiny" style="margin-left:6px;opacity:.7">${esc(p.position)}</span></button>`).join("");
  const pad = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map(k => k === "" ? "<span></span>" : `<button class="btn" onclick="pinKey('${k}')">${k}</button>`).join("");
  return `<div class="who"><div class="box">
    <div style="text-align:center"><img class="rb-logo rb-light" src="brand/rb-lockup-stacked-light.svg" alt="Rocket Boracay"><img class="rb-logo rb-dark" src="brand/rb-lockup-stacked-dark.svg" alt="Rocket Boracay"><div class="mut small" style="margin-top:8px">Optional: pick your name so entries say who did them</div></div>
    <div class="names">${names}</div>
  </div></div>`;
}
function pinKey(k) { if (k === "⌫") pinBuf = pinBuf.slice(0, -1); else if (pinBuf.length < 4) pinBuf += k; if (pinBuf.length === 4) { S.me = pinWho; save(); pinBuf = ""; go(role() === "walk" ? "#/walk" : "#/today"); } render(); }

/* ---------- sales helpers (real UTAK history) ---------- */
const SD = SALES_HISTORY.days; const SDAYS = Object.keys(SD).sort(); let LAST_DAY = SDAYS[SDAYS.length - 1];
const dayTotal = d => SD[d] ? SD[d].total : null;
function cmpWeek(d) { const p = addDays(d, -7); return SD[p] ? { prev: SD[p].total, pct: SD[d] && SD[p].total ? (SD[d].total - SD[p].total) / SD[p].total : null } : null; }
const pctTxt = p => p == null ? "" : `${p >= 0 ? "▲" : "▼"} ${Math.round(Math.abs(p) * 100)}% vs last ${new Date().toLocaleDateString("en-PH", { weekday: "short" })}`;
function svgBars(vals, labels, { w = 560, h = 150, hi = -1, fmtv = v => fmt(Math.round(v)) } = {}) {
  const max = Math.max(...vals, 1); const pad = { l: 40, r: 6, t: 14, b: 22 }; const bw = (w - pad.l - pad.r) / vals.length;
  const bars = vals.map((v, i) => { const bh = (h - pad.t - pad.b) * v / max; return `<rect class="vb ${i === hi ? "hi" : ""}" x="${pad.l + i * bw + 2}" y="${h - pad.b - bh}" width="${Math.max(2, bw - 4)}" height="${bh}" rx="3"><title>${labels[i]}: ${fmtv(v)}</title></rect>`; }).join("");
  const step = labels.length > 12 ? Math.ceil(labels.length / 8) : 1;
  const lab = labels.map((l, i) => i % step === 0 ? `<text x="${pad.l + i * bw + bw / 2}" y="${h - 6}" text-anchor="middle">${l}</text>` : "").join("");
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%" role="img">${[0, .5, 1].map(f => `<line class="grid" x1="${pad.l}" x2="${w - pad.r}" y1="${h - pad.b - (h - pad.t - pad.b) * f}" y2="${h - pad.b - (h - pad.t - pad.b) * f}"/><text x="${pad.l - 6}" y="${h - pad.b - (h - pad.t - pad.b) * f + 4}" text-anchor="end">${fmtv(max * f)}</text>`).join("")}${bars}${lab}</svg>`;
}
/* viewSales lives in sales-view.js (v2) */

/* ---------- TODAY ---------- */
function runFor(cl, day = today()) { const k = cl.id + ":" + day; return S.runs[k] || (S.runs[k] = { done: {} }); }
function taskTitle(cl, t) { return t.rota != null ? ROTA[wd(today())][t.rota] : t.t; }
function clProgress(cl) { const r = runFor(cl); const d = cl.tasks.filter(t => r.done[t.id]).length; return { done: d, total: cl.tasks.length, pct: cl.tasks.length ? d / cl.tasks.length * 100 : 0 }; }
function viewToday_v1() {
  const p = me(); const d = today(); const yd = addDays(d, -1); const y = SD[yd]; const cy = cmpWeek(yd);
  const nightly = ITEMS.filter(i => i.nightly); const openT = S.tickets.filter(t => t.status !== "done"); const high = openT.filter(t => t.priority === "high").length;
  const dueTasks = S.tasks.filter(t => t.status !== "done"); const recToday = S.receipts.filter(r => r.day === d); const draft = S.draft; const counted = draft ? Object.keys(draft.lines).length : 0;
  const hour = new Date().getHours(); const dueNow = (hour >= 4 && hour < 15) ? CHECKLISTS[0] : CHECKLISTS[1];
  const cls = CHECKLISTS.map(cl => { const pr = clProgress(cl); return `<button class="row tap" onclick="go('#/clean/${cl.id}')">${ring(pr.pct, pr.pct >= 100)}<div class="main"><div class="name">${cl.name}${cl === dueNow && pr.pct < 100 ? ` ${chip("info", "now")}` : ""}</div><div class="meta">${cl.from}–${cl.to} · ${pr.done} of ${pr.total} · ${esc(ROTA[wd(d)][cl.id === "open" ? 0 : 1])}</div></div><span class="chev">${ic("chevron-right")}</span></button>`; }).join("");
  const salesCard = card(kpi(`Yesterday, ${dayName(yd)}`, y ? peso(y.total) : "<span class='mut small'>not synced</span>", y ? `${y.tickets} tickets · ${cy && cy.pct != null ? pctTxt(cy.pct) : ""}` : `latest in the feed: ${dayName(LAST_DAY)}`, y && cy && cy.pct != null ? (cy.pct >= 0 ? "band-ok" : "band-bad") : ""), canManage() ? `salesDay='${y ? yd : LAST_DAY}';salesView='day';go('#/sales')` : null);
  const grid = role() === "crew" ? `<div class="grid2">${card(kpi("Count tonight", counted ? `${counted} / ${nightly.length}` : nightly.length, counted ? "in progress — continue" : "short list at closing"), "go('#/count')")}${card(kpi("Tickets open", openT.length, high ? chip("bad", high + " high") : "none urgent", high ? "band-bad" : ""), "go('#/report')")}</div>`
    : `<div class="grid2">${salesCard}${card(kpi("Count", counted ? `${counted} / ${nightly.length}` : (Store.lastCount("coke-zero") ? "last " + dayName(Store.lastCount("coke-zero").day) : "none"), counted ? "in progress" : "short list nightly"), "go('#/count')")}${card(kpi("Tickets open", openT.length, high ? chip("bad", high + " high") : "none urgent", high ? "band-bad" : ""), "go('#/report')")}${card(kpi("To-dos open", dueTasks.length, `${dueTasks.filter(t => t.status === "blocked").length} blocked · ${dueTasks.filter(t => t.due && t.due < d).length} overdue`), "go('#/tasks')")}</div>`;
  return shell(isOffice() ? "Pizza 99 — today" : `Hi ${esc(p.short)}`, dayLong(d), `${grid}
    <section class="card"><h2>Checklists</h2><div class="list">${cls}</div></section>
    <section class="card"><h2>Deliveries today</h2>${recToday.length ? `<div class="list">${recToday.map(r => `<div class="row"><div class="main"><div class="name">${esc(r.supplier)}</div><div class="meta">${r.lines.map(l => `${esc(Store.item(l.item).name)} × ${fmt(l.qty)}`).join(" · ")}</div></div>${thumb(r.photo)}</div>`).join("")}</div>` : `<div class="mut small">None yet. <a href="#/receive">Receive a delivery ›</a></div>`}</section>`);
}

/* ---------- COUNT ---------- */
let countScope = "all";   /* v0.47: only the v1 screens below still read this; the count list is ckHas() in stock-v2.js */
function itemsIn(placeId) { return ITEMS.filter(i => ckPlaceOf(i) === placeId && ckHas(i.id)); }
/* v0.47: one draft per store (it used to follow you into the next store, where the database then refused the count); an empty draft from another day is dropped.
   kind: "spot" = the daily count of chosen items, "full" = everything (Monday). Both kinds already exist in stock_count. */
function startDraft() {
  const st = curStore(); let d = S.draft;
  if (d && !d.store) { d.store = st; if (d.kind === "closing") d.kind = "full"; }   /* a count begun on the old version: show everything, hide nothing typed */
  if (d && d.store !== st) { (S.drafts = S.drafts || {})[d.store] = d; d = S.draft = null; }
  if (!d && S.drafts && S.drafts[st]) { d = S.draft = S.drafts[st]; delete S.drafts[st]; }
  if (d && !Object.keys(d.lines).length && d.bday !== today()) d = S.draft = null;
  if (!d) { S.draft = { kind: wd(today()) === 1 ? "full" : "spot", store: st, bday: today(), started: nowISO(), by: S.me, lines: {}, text: {} }; if (S.draft.kind === "spot") S.draft.pick = ckRemembered(); save(); }
}
function viewCount_v1() {
  startDraft(); const draft = S.draft; const scoped = ITEMS.filter(i => countScope === "all" || i.nightly); const done = scoped.filter(i => draft.lines[i.id] != null).length;
  const rows = PLACES.map(pl => { const its = itemsIn(pl.id); if (!its.length) return ""; const c = its.filter(i => draft.lines[i.id] != null).length; const pct = c / its.length * 100; return `<button class="row tap" onclick="go('#/count/${pl.id}')">${ring(pct, pct >= 100)}<div class="main"><div class="name">${pl.name}</div><div class="meta">${c} of ${its.length} counted</div></div><span class="chev">${ic("chevron-right")}</span></button>`; }).join("");
  return shell("Count", `${dayName(today())} · started ${timeOf(draft.started)} by ${esc(Store.person(draft.by).short)}`, `
    <div class="seg"><button class="btn ${countScope === "nightly" ? "on" : ""}" onclick="countScope='nightly';render()">Short list (nightly)</button><button class="btn ${countScope === "all" ? "on" : ""}" onclick="countScope='all';render()">Everything (Sunday)</button></div>
    <div class="list">${rows}</div>
    <div class="bottom-act"><button class="btn primary full" ${done ? "" : "disabled"} onclick="go('#/count/summary')">Review and send · ${done} of ${scoped.length}</button></div>
    <button class="btn ghost full danger" data-hold="Hold the button to discard the count" onclick="if(sure('Throw away this count?')){S.draft=null;save();render()}">Hold to discard the count</button>`, { back: canManage() ? "#/stock" : "#/today" });
}
function qtyText(it, packs, loose) { const parts = []; if (packs) parts.push(`${fmt(packs)} ${it.packUnit}`); if (loose || !packs) parts.push(`${fmt(loose || 0)} ${it.unit}`); return parts.join(" + "); }
function viewCountPlace_v1(placeId) {
  startDraft(); const pl = PLACES.find(p => p.id === placeId); if (!pl) return viewCount(); const its = itemsIn(placeId); const draft = S.draft;
  const withItems = PLACES.filter(p => itemsIn(p.id).length); const nextPl = withItems[withItems.findIndex(p => p.id === placeId) + 1];
  const rows = its.map(it => { const q = draft.lines[it.id]; const ex = Store.expected(it.id);
    const hint = ex ? `last ${fmt(ex.base.qty)} ${it.unit} (${dayName(ex.base.day)})${ex.value != null ? ` · expected ${fmt(ex.value)}` : ""}${ex.base.seed ? " · seed" : ""}` : "no count yet";
    return `<button class="row tap ${q != null ? "done" : ""}" onclick="openPad('${it.id}')"><div class="main"><div class="name">${esc(it.name)}</div><div class="meta">${hint}</div></div><div class="right">${q != null ? `<div class="v num">${fmt(q)}</div><div class="l">${esc(draft.text[it.id] || it.unit)}</div>` : `<div class="l">${it.pack ? it.packUnit + "s + " + it.unit : it.unit}</div>`}</div></button>`; }).join("");
  const c = its.filter(i => draft.lines[i.id] != null).length;
  return shell(pl.name, `${c} of ${its.length} counted · shelf order`, `<div class="bar ${c >= its.length ? "ok" : ""}"><i style="width:${its.length ? c / its.length * 100 : 0}%"></i></div><div class="list">${rows}</div>
    <div class="bottom-act">${nextPl ? `<button class="btn primary full" onclick="go('#/count/${nextPl.id}')">Next: ${nextPl.name} ›</button>` : `<button class="btn primary full" onclick="go('#/count/summary')">Review and send ›</button>`}</div>${padHTML()}`, { back: "#/count" });
}
let pad = null;
/* v0.76.0 (29 Dec): kilos typed into a gram field. Gouda 0.504 kg went in as 0.504 g on 7 deliveries in December, and many counts did the same.
   Under 30 g or ml the app asks once what was meant; "as typed" stays possible. Used by the pad (pull-outs), the count review, Receive, the Expenses form and Records. */
const SMALL_MAX = 30;
const smallQty = (unit, qty) => /^(g|ml)$/i.test(unit || "") && qty > 0 && qty < SMALL_MAX;
const smallBig = qty => Math.round(qty * 1e6) / 1e3;
const smallN = n => Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 });
function smallBox(unit, qty, yes, no, again, name) { const u = esc(unit), kg = /^g$/i.test(unit) ? "kg" : "liters";
  return `<div class="alert warn smallq" role="alertdialog" aria-label="Check the amount" style="margin-top:10px"><b>${name ? esc(name) + ": " : ""}${smallN(qty)} ${u} is very little.</b> Did you mean ${smallN(qty)} ${kg}? That is ${smallN(smallBig(qty))} ${u}.
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm primary" onclick="${yes}">Yes, ${smallN(smallBig(qty))} ${u}</button><button class="btn sm" onclick="${no}">No, ${smallN(qty)} ${u} is right</button>${again ? `<button class="btn sm" onclick="${again}">Type again</button>` : ""}</div></div>`; }
function padSmall(yes) { if (!pad) return; if (yes) pad.loose = String(smallBig(parseFloat(pad.loose))); pad.sure = true; pad.ask = false; padEnter(); }
function padAgain() { pad.ask = false; pad.loose = ""; pad.field = "loose"; render(); }
/* v0.32 (2026-11-26): one item, several pack sizes. Nutella comes as a 3 kg pail and, when the supplier has none, as 900 g and 680 g jars
   that go into the same recipes (Hannah). it.packs = [{unit, per}] are the other sealed packs of the same item (per = base units in one).
   The pad takes them next to the main count unit and saves the sum in the main unit (2 jars of 900 g = 0.6 pail),
   so stock, recipes and prices stay on one item and the database needs no new arithmetic. */
function padAlt(it) { return it && !it.pack && it.per > 0 && Array.isArray(it.packs) ? it.packs : []; }
function altLabel(it, p) { return `${p.unit} ${fmt(p.per)} ${it.base}`; }
function padTabs(it) { const alts = padAlt(it); if (!alts.length) return "";
  const b = (f, lab) => `<button class="btn ${pad.field === f ? "on" : ""}" onclick="pad.field='${f}';render()"><span>${esc(lab)}</span> <b class="num">${pad[f] || "0"}</b></button>`;
  return `<div class="units alt">${b("loose", `${it.unit} ${fmt(it.per)} ${it.base}`)}${alts.map((a, i) => b("a" + i, altLabel(it, a))).join("")}</div>`; }
function padUnit(it) { const m = /^a(\d+)$/.exec(pad.field); return m ? altLabel(it, padAlt(it)[+m[1]]) : pad.field === "packs" ? it.packUnit : it.unit; }
function padText() { const it = Store.item(pad.itemId); const p = parseFloat(pad.packs) || 0, l = parseFloat(pad.loose) || 0;
  const alts = padAlt(it).map((a, i) => [parseFloat(pad["a" + i]) || 0, a]).filter(x => x[0]); if (!alts.length) return qtyText(it, p, l);
  return (l ? [`${fmt(l)} ${it.unit}`] : []).concat(alts.map(([n, a]) => `${fmt(n)} ${altLabel(it, a)}`)).join(" + "); }
function openPad(itemId, mode = "count", onDone) { const it = Store.item(itemId); pad = { itemId, mode, onDone, field: it.pack ? "packs" : "loose", packs: "", loose: "" }; padAlt(it).forEach((a, i) => { pad["a" + i] = ""; }); render(); }
function padKey(k) { if (!pad) return; pad.ask = pad.sure = false; const f = pad.field; if (k === "⌫") pad[f] = pad[f].slice(0, -1); else if (k === ".") { if (!pad[f].includes(".")) pad[f] = (pad[f] || "0") + "."; } else if (pad[f].length < 6) pad[f] = (pad[f] === "0" ? "" : pad[f]) + k; render(); }
function padTotal() { const it = Store.item(pad.itemId); const p = parseFloat(pad.packs) || 0, l = parseFloat(pad.loose) || 0; const main = it.pack ? p * it.pack + l : l;
  const alt = padAlt(it).reduce((s, a, i) => s + (parseFloat(pad["a" + i]) || 0) * a.per / it.per, 0); return alt ? Math.round((main + alt) * 1e4) / 1e4 : main; }
function padEnter() {
  const it = Store.item(pad.itemId); const total = padTotal(); const txt = padText();
  if (!pad.sure && smallQty(it.unit, total) && total === parseFloat(pad.loose)) { pad.ask = true; render(); return; }
  if (pad.mode === "receive") { const cb = pad.onDone; pad = null; cb(total, txt); render(); return; }
  S.draft.lines[it.id] = total; S.draft.text[it.id] = txt; save();
  const its = itemsIn(it.place); const i = its.findIndex(x => x.id === it.id); const next = its.slice(i + 1).find(x => S.draft.lines[x.id] == null) || its.find(x => S.draft.lines[x.id] == null);
  if (next) openPad(next.id); else { pad = null; render(); }
}
function padHTML() {
  if (!pad) return ""; const it = Store.item(pad.itemId); const ex = pad.mode === "count" ? Store.expected(it.id) : null; const total = padTotal();
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map(k => `<button class="${k === "." || k === "⌫" ? "fn" : ""}" onclick="padKey('${k}')">${k}</button>`).join("");
  return `<div class="sheet-bg" onclick="if(event.target===this){pad=null;render()}"><div class="sheet" role="dialog">
    <div class="head"><div><div class="nm">${esc(it.name)}</div><div class="tiny mut">${ex ? `last ${fmt(ex.base.qty)} ${it.unit}${ex.value != null ? ` · expected ${fmt(ex.value)}` : ""}` : (pad.mode === "receive" ? "how much arrived" : "first count")}</div></div><button class="btn ghost" onclick="pad=null;render()">${ic("x-close")}</button></div>
    ${it.pack ? `<div class="units"><button class="btn ${pad.field === "packs" ? "on" : ""}" onclick="pad.field='packs';render()">${esc(it.packUnit)}s <span class="tiny">×${it.pack}${it.verify ? " ?" : ""}</span></button><button class="btn ${pad.field === "loose" ? "on" : ""}" onclick="pad.field='loose';render()">loose ${esc(it.unit)}</button></div>` : padTabs(it)}
    <div class="disp"><div><span class="big num">${pad[pad.field] || "0"}</span> <span class="unit">${esc(padUnit(it))}</span></div><div class="eq num">${it.pack || padAlt(it).length ? `= ${fmt(total)} ${esc(it.unit)}${padAlt(it).length ? ` · ${fmt(Math.round(total * it.per))} ${esc(it.base)}` : ""}` : ""}</div></div>
    ${pad.ask ? smallBox(it.unit, total, "padSmall(true)", "padSmall(false)", "padAgain()") + "</div></div>" : `<div class="pad">${keys}</div>
    <button class="btn primary full" style="margin-top:10px" onclick="padEnter()">${pad.mode === "receive" ? "Add" : "Save and next"}</button></div></div>`}`;
}
function viewCountSummary_v1() {
  const draft = S.draft; if (!draft) return viewCount(); const ids = Object.keys(draft.lines);
  const cls = id => { const ex = Store.expected(id); return band(draft.lines[id], ex ? ex.value : null).cls; };
  const bad = ids.filter(id => cls(id) === "bad").length, warn = ids.filter(id => cls(id) === "warn").length;
  const rows = ids.map(id => { const it = Store.item(id); const ex = Store.expected(id); const b = band(draft.lines[id], ex ? ex.value : null);
    return `<tr><td><b>${esc(it.name)}</b><div class="tiny mut">${esc(draft.text[id] || "")}</div></td><td class="n num">${fmt(draft.lines[id])}</td><td class="n num mut">${ex && ex.value != null ? fmt(ex.value) : "—"}</td><td class="n">${b.cls ? chip(b.cls, b.label) : `<span class="chip">no base</span>`}</td></tr>`; }).join("");
  const missing = ITEMS.filter(i => (countScope === "all" || i.nightly) && draft.lines[i.id] == null);
  return shell("Review the count", `${ids.length} items · sales to ${dayName(Store.salesThrough())}`, `
    ${bad ? `<div class="alert bad">${bad} item${bad > 1 ? "s" : ""} far from expected — recount or explain in the note.</div>` : warn ? `<div class="alert warn">${warn} item${warn > 1 ? "s" : ""} a little off — say why in the note if you know.</div>` : `<div class="alert ok">Counted items match what was expected.</div>`}
    <section class="card"><table class="t"><thead><tr><th>Item</th><th class="n">Counted</th><th class="n">Expected</th><th class="n">Variance</th></tr></thead><tbody>${rows}</tbody></table></section>
    ${missing.length ? `<section class="card"><h3>Not counted (${missing.length})</h3><div class="small mut">${missing.map(i => esc(i.name)).join(" · ")}</div></section>` : ""}
    <div class="field"><label>Note</label><textarea class="in" id="cnote" placeholder="e.g. 2 Coke Zero given to guests">${esc(draft.note || "")}</textarea></div>
    <div class="bottom-act"><button class="btn primary full" onclick="submitCount()">Send the count</button></div>`, { back: "#/count" });
}
function submitCount() { const d = S.draft; Object.keys(d.lines).forEach(id => { if (!Store.item(id) || !ckHas(id)) delete d.lines[id]; });   /* an item that left the list would make the database refuse the whole count */
  d.note = $("#cnote").value; d.id = "c-" + Date.now(); d.day = today(); d.submitted = nowISO(); d.var = {}; Object.keys(d.lines).forEach(id => { const ex = Store.expected(id); d.var[id] = { expected: ex ? ex.value : null, counted: d.lines[id] }; }); S.counts.push(d); S.draft = null; save(); toast("Count sent."); go(canManage() ? "#/variance" : "#/today"); }

/* ---------- STOCK hub ---------- */
function stockNow(it) { const ex = Store.expected(it.id); if (!ex) return null; return ex.value != null ? ex.value : ex.db ? ex.db.value : ex.base.qty; }   /* v0.49: database figure for items not sold 1:1 */
function viewStock_v1() {
  const below = ITEMS.filter(i => { const v = stockNow(i); return v != null && i.par && v < i.par; });
  const row = (name, meta, href, extra = "") => `<button class="row tap" onclick="go('${href}')"><div class="main"><div class="name">${name}</div><div class="meta">${meta}</div></div>${extra}<span class="chev">${ic("chevron-right")}</span></button>`;
  return shell("Stock", "Pizza 99", `<div class="list">${row("Count", S.draft ? "a count is in progress" : "short list nightly, everything on Sunday", "#/count")}${row("Receive", "delivery, cash purchase or pull-out", "#/receive")}${row("Items", `${ITEMS.length} items · ${below.length} below par`, "#/items", below.length ? chip("warn", below.length) : "")}${row("Variance", "last count vs expected", "#/variance")}${row("Deliveries log", `${S.receipts.length} receipts since ${dayName(S.receipts[0].day)}`, "#/receipts")}</div>`);
}
function viewReceipts_v1() {
  const rs = S.receipts.slice().sort((a, b) => a.day < b.day ? 1 : -1);
  return shell("Deliveries log", "as posted by the crew (chat, 18 Aug–9 Sep) and in this app", `<div class="list">${rs.map(r => `<div class="row"><div class="main"><div class="name">${esc(r.supplier)} ${chip("", RECEIPT_KINDS.find(k => k[0] === r.kind)[1])}</div><div class="meta">${dayName(r.day)} · ${esc(Store.person(r.by) ? Store.person(r.by).short : "")} · ${r.lines.map(l => `${esc(Store.item(l.item).name)} ${fmt(l.qty)} ${esc(Store.item(l.item).unit)}${l.text ? " (" + esc(l.text) + ")" : ""}`).join(" · ")}</div></div>${thumb(r.photo)}</div>`).join("")}</div>`, { back: "#/stock" });
}

/* ---------- RECEIVE ---------- */
let rc = null;
function viewReceive_v1() {
  if (!rc) rc = { kind: "delivery", supplier: "", lines: [], photo: null, amount: "" };
  const lines = rc.lines.map((l, i) => { const it = Store.item(l.item); const lp = Store.lastPrice(l.item); const d = lp && l.price ? (l.price - lp.price) / lp.price : null;
    return `<div class="row"><div class="main"><div class="name">${esc(it.name)}</div><div class="meta">${esc(l.text)}${l.price ? ` · ${peso(l.price)} per ${it.unit}` : ""}${d != null && Math.abs(d) >= 0.005 ? ` · <span class="${d > 0 ? "band-bad" : "band-ok"}">${d > 0 ? "▲" : "▼"} ${Math.round(Math.abs(d) * 100)}% vs ${dayName(lp.day)}</span>` : ""}</div></div><button class="btn ghost danger" onclick="rc.lines.splice(${i},1);render()">${ic("x-close")}</button></div>`; }).join("");
  const itemOpts = ITEMS.filter(i => !rc.supplier || !i.supplier || i.supplier === rc.supplier || rc.kind !== "delivery").map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join("");
  const srcOpts = (rc.kind === "pullout" ? ["Office", "MCC", "Dragon store", "MCBC", "Burger Kong"] : SUPPLIERS).map(s => `<option ${rc.supplier === s ? "selected" : ""}>${esc(s)}</option>`).join("");
  const ok = rc.lines.length && rc.supplier && (rc.kind === "pullout" || rc.photo);
  return shell("Receive", dayName(today()), `
    <div class="seg">${RECEIPT_KINDS.map(([k, l]) => `<button class="btn ${rc.kind === k ? "on" : ""}" onclick="rc.kind='${k}';rc.supplier='';render()">${l}</button>`).join("")}</div>
    <div class="field"><label>${rc.kind === "pullout" ? "From" : "Supplier / store"}</label><select class="in" onchange="rc.supplier=this.value;render()"><option value="">— choose —</option>${srcOpts}</select></div>
    <div class="field"><label>Add an item</label><div style="display:flex;gap:8px"><select class="in" id="rcitem">${itemOpts}</select><button class="btn primary" onclick="rcAdd()">Qty</button></div></div>
    ${lines ? `<div class="list">${lines}</div>` : `<div class="mut small">No lines yet.</div>`}
    ${rc.kind === "purchase" ? `<div class="field"><label>Amount paid (₱)</label><input class="in num" inputmode="decimal" value="${esc(rc.amount)}" oninput="rc.amount=this.value"></div>` : ""}
    ${rc.kind !== "pullout" ? `<div>${photoBtn(rc.kind === "purchase" ? "Photo of the receipt (required)" : "Photo of the invoice or goods (required)", "rc.photo=id;render()", rc.photo, true)}${thumb(rc.photo, "big")}</div>` : ""}
    <div class="bottom-act"><button class="btn primary full" ${ok ? "" : "disabled"} onclick="rcSave()">Save · ${rc.lines.length} line${rc.lines.length === 1 ? "" : "s"}</button></div>${padHTML()}`, { back: role() === "crew" ? "#/today" : "#/stock" });
}
function rcAdd() { const id = $("#rcitem").value; openPad(id, "receive", (qty, text) => { if (!qty) return; let price = null; if (rc.kind !== "pullout") { const p = prompt("Price per " + Store.item(id).unit + " (₱) — leave empty if not on the invoice", Store.lastPrice(id) ? Store.lastPrice(id).price : ""); price = p ? parseFloat(p) : null; } rc.lines.push({ item: id, qty, text, price }); }); }
function rcSave() { const total = rc.total !== "" && rc.total != null ? parseFloat(rc.total) : null;   /* v0.12: total, paid now / bill and the order it fills */
  const here = typeof skStore === "function" ? skStore() : "P99", loc = rc.location && rc.location !== here ? rc.location : null, day = rc.day || today();   /* v0.29: the store's own code means "here"; the office may date a receipt */
  if (rc.edit) { const r = S.receipts.find(x => x.id === rc.edit);   /* v0.29: the office adds the items to a photo-only delivery (same id, the server replaces the lines) */
    if (r) Object.assign(r, { day, supplier: rc.supplier, total, amount: rc.pay_mode === "paid_now" ? total : null, pay_mode: rc.pay_mode || null, pay_source: rc.pay_mode === "paid_now" ? rc.pay_source || "store_fund" : null, invoice: (rc.invoice || "").trim() || null, location: loc, synced: false,
      lines: rc.lines.map(l => ylRcLine(l, rc.kind)) });
    const back = rc.back || "#/receive"; rc = null; save(); toast(r ? (back === "#/records" ? "Delivery corrected." : "Items added.") : "That receipt is gone — reload."); go(back); return; }
  const dupOf = typeof rcDupOf === "function" ? rcDupOf(rc.supplier, rc.invoice, null) : null;   /* v0.46: one invoice is entered once (the database refuses it too) */
  if (dupOf) return toast(`Invoice ${(rc.invoice || "").trim()} from ${rc.supplier} is already in (${dupOf}). Not saved twice.`);
  const photoOnly = !rc.lines.length;
  S.receipts.push({ id: "r-" + Date.now(), day, kind: rc.kind, supplier: rc.supplier, by: S.me, photo: rc.photo, amount: rc.pay_mode === "paid_now" ? total : null, total, pay_mode: rc.pay_mode || null, pay_source: rc.pay_mode === "paid_now" ? rc.pay_source || "store_fund" : null, invoice: (rc.invoice || "").trim() || null, po: rc.po || null,
    location: loc, synced: false, lines: rc.lines.map(l => ylRcLine(l, rc.kind)) });   /* v0.29: the expiry typed at Receive was dropped here since v0.24 */
  rc.lines.forEach(l => { const it = Store.item(l.item); if (it && it.sizeUnknown && l.size > 0) { it.per = l.size; it.sizeUnknown = false; } });   /* v0.13 */
  if (rc.po) { const o = (S.orders || []).find(x => x.id === rc.po); if (o) o.status = "received"; }
  const toHO = role() === "walk" && (!financeLogin() || rc.location === "STO");   /* v0.18: Finance receives anywhere; storage-room deliveries go on to the transfers (v0.40: Head Office moved into D'Mall Storage, migration 065) */
  rc = null; save(); toast(photoOnly ? "Saved — the office adds the items." : toHO ? "Saved at the storage room." : "Saved — stock updated."); go(role() === "crew" ? "#/today" : toHO ? "#/transfers" : "#/stock"); }

/* ---------- ITEMS ---------- */
let itemQ = "";
function viewItems_v1() {
  const q = itemQ.toLowerCase();
  const groups = PLACES.map(pl => { const its = ITEMS.filter(i => i.place === pl.id && (!q || i.name.toLowerCase().includes(q))); if (!its.length) return ""; return `<section class="card"><h3>${pl.name}</h3><div class="list">${its.map(it => { const s = stockNow(it); const low = s != null && it.par && s < it.par; return `<button class="row tap" onclick="go('#/item/${it.id}')"><div class="main"><div class="name">${esc(it.name)}</div><div class="meta">${it.supplier ? esc(it.supplier) + " · " : ""}par ${fmt(it.par)} ${it.unit}${it.nightly ? " · nightly" : ""}</div></div><div class="right">${s != null ? `<div class="v num ${low ? "band-warn" : ""}">${fmt(s)}</div><div class="l">${it.unit}</div>` : `<div class="l">no count</div>`}</div></button>`; }).join("")}</div></section>`; }).join("");
  return shell("Items", `${ITEMS.length} items`, `<input class="in" placeholder="Search" value="${esc(itemQ)}" oninput="itemQ=this.value;render();const i=document.querySelector('main input');i.focus();i.setSelectionRange(99,99)">${groups}`, { back: "#/stock" });
}
function svgLine(pts, w = 560, h = 150) {
  if (pts.length < 2) return `<div class="mut small">Needs two deliveries with a price.</div>`;
  const ys = pts.map(p => p.y); const min = Math.min(...ys) * 0.97, max = Math.max(...ys) * 1.03; const pad = { l: 44, r: 12, t: 12, b: 24 };
  const X = i => pad.l + i * (w - pad.l - pad.r) / (pts.length - 1), Y = v => pad.t + (h - pad.t - pad.b) * (1 - (v - min) / (max - min || 1));
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" width="100%">${[0, .5, 1].map(f => { const v = min + (max - min) * f; return `<line class="grid" x1="${pad.l}" x2="${w - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${fmt(Math.round(v))}</text>`; }).join("")}<path class="ln" d="${pts.map((p, i) => `${i ? "L" : "M"}${X(i)},${Y(p.y)}`).join(" ")}"/>${pts.map((p, i) => `<circle class="pt" cx="${X(i)}" cy="${Y(p.y)}" r="4"><title>${p.x}: ${peso(p.y)}</title></circle>`).join("")}${pts.map((p, i) => (i === 0 || i === pts.length - 1) ? `<text x="${X(i)}" y="${h - 6}" text-anchor="middle">${p.x.slice(5)}</text>` : "").join("")}</svg>`;
}
function viewItem_v1(id) {
  const it = Store.item(id); if (!it) return viewItems(); const s = stockNow(it); const ex = Store.expected(id); const prices = Store.prices(id); const use = Store.usageWeeks(id);
  const perDay = use ? use.slice(-4).reduce((a, b) => a + b, 0) / 28 : null; const cover = perDay && s != null ? s / perDay : null;
  const recs = S.receipts.filter(r => r.lines.some(l => l.item === id)).sort((a, b) => a.day < b.day ? 1 : -1).slice(0, 8); const low = s != null && it.par && s < it.par;
  return shell(it.name, `${PLACES.find(p => p.id === it.place).name}${it.supplier ? " · " + esc(it.supplier) : ""}`, `
    <div class="grid2">
      ${card(kpi("Stock now", s != null ? `${fmt(s)} <span class="small mut">${it.unit}</span>` : "—", ex ? (ex.value != null ? `count ${fmt(ex.base.qty)} + in ${fmt(ex.received)} − sold ${fmt(ex.sold)}${ex.base.seed ? " · seed count" : ""}` : ex.db ? `count ${dayName(ex.base.day)} + deliveries and pull-outs − recipe use and waste` : `last count ${dayName(ex.base.day)}${ex.base.seed ? " (seed)" : ""}`) : "never counted", low ? "band-warn" : ""))}
      ${card(kpi("Fill up to", fmt(it.par), low ? chip("warn", "below fill up") : "ok"))}
      ${card(kpi("Days of cover", cover != null ? cover.toFixed(1) : "—", perDay ? `${perDay.toFixed(1)} ${it.unit}/day sold (UTAK, 4 weeks)` : it.pos ? "no sales yet" : "needs recipes"))}
      ${card(kpi("Last price", prices.length ? peso(prices[prices.length - 1].price) : "—", prices.length ? `per ${it.unit} · ${dayName(prices[prices.length - 1].day)}` : "no delivery with a price yet"))}
    </div>
    ${use ? `<section class="card"><h2>Sold per week <span class="tiny mut">UTAK, 8 weeks to ${dayName(LAST_DAY)}</span></h2>${svgBars(use, use.map((v, i) => i === use.length - 1 ? "this" : "−" + (use.length - 1 - i)), { hi: use.length - 1 })}</section>` : ""}
    <section class="card"><h2>Price per ${esc(it.unit)}</h2>${svgLine(prices.map(p => ({ x: p.day, y: p.price })))}</section>
    <section class="card"><h2>Deliveries</h2>${recs.length ? `<div class="list">${recs.map(r => { const l = r.lines.find(x => x.item === id); return `<div class="row"><div class="main"><div class="name">${fmt(l.qty)} ${esc(it.unit)}${l.text ? ` <span class="small mut">${esc(l.text)}</span>` : ""}</div><div class="meta">${dayName(r.day)} · ${esc(r.supplier)} · ${esc(Store.person(r.by) ? Store.person(r.by).short : "")}</div></div><div class="right"><div class="v num">${l.price ? peso(l.price) : ""}</div></div></div>`; }).join("")}</div>` : `<div class="mut small">None recorded.</div>`}</section>
    <section class="card"><h2>Settings</h2><table class="t"><tr><td>Counted as</td><td class="n">${it.pack ? `${it.packUnit} of ${it.pack} ${it.unit} ${it.verify ? chip("warn", "verify") : ""}` : it.unit}</td></tr><tr><td>Nightly short list</td><td class="n">${it.nightly ? "yes" : "no"}</td></tr><tr><td>Sold as-is on the POS</td><td class="n">${it.pos ? esc(it.pos) : "via recipes (not yet)"}</td></tr></table></section>`, { back: "#/items" });
}
function viewVariance_v1() {
  const cs = S.counts.filter(c => c.var).sort((a, b) => a.submitted < b.submitted ? 1 : -1); const c = cs[0];
  if (!c) return shell("Variance", "", `<div class="card mut">No count sent from this app yet. The first closing count shows here against the seed count of 14 Oct, with the real UTAK sales in between.</div>`, { back: "#/stock" });
  const order = { bad: 0, warn: 1, ok: 2, "": 3 };
  const rows = Object.entries(c.var).map(([id, v]) => { const b = band(v.counted, v.expected); return [b, `<tr><td><b>${esc(Store.item(id).name)}</b></td><td class="n num">${fmt(v.counted)}</td><td class="n num mut">${v.expected != null ? fmt(v.expected) : "—"}</td><td class="n">${b.cls ? chip(b.cls, b.label) : `<span class="chip">no base</span>`}</td></tr>`]; }).sort((a, b) => order[a[0].cls] - order[b[0].cls]);
  return shell("Variance", `${dayName(c.day)} · ${timeOf(c.submitted)} by ${esc(Store.person(c.by).short)}`, `<section class="card"><table class="t"><thead><tr><th>Item</th><th class="n">Counted</th><th class="n">Expected</th><th class="n">Variance</th></tr></thead><tbody>${rows.map(r => r[1]).join("")}</tbody></table>${c.note ? `<div class="small mut" style="margin-top:8px">Note: ${esc(c.note)}</div>` : ""}</section><div class="tiny mut">Expected = last count + received − sold (UTAK, 1:1 items only until recipes exist). Green within 1 or 2 %, amber within 2 or 3 %, red beyond.</div>`, { back: "#/stock" });
}

/* ---------- CLEAN ---------- */
function viewClean_v1() {
  const d = today(); const rows = CHECKLISTS.map(cl => { const pr = clProgress(cl); return `<button class="row tap" onclick="go('#/clean/${cl.id}')">${ring(pr.pct, pr.pct >= 100)}<div class="main"><div class="name">${cl.name}</div><div class="meta">${cl.from}–${cl.to} · ${pr.done} of ${pr.total} · ${esc(ROTA[wd(d)][cl.id === "open" ? 0 : 1])}</div></div><span class="chev">${ic("chevron-right")}</span></button>`; }).join("");
  const rota = [1, 2, 3, 4, 5, 6, 0].map(k => `<tr class="${k === wd(d) ? "hi" : ""}"><td>${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][k]}</td><td>${esc(ROTA[k][0])}</td><td>${esc(ROTA[k][1])}</td></tr>`).join("");
  return shell("Clean", dayLong(d), `<div class="list">${rows}</div><section class="card"><h2>Weekly rota <span class="tiny mut">from the crew's own reports, Aug–Sep</span></h2><table class="t"><thead><tr><th>Day</th><th>Morning shift</th><th>Closing shift</th></tr></thead><tbody>${rota}</tbody></table></section>`);
}
function viewChecklist_v1(id) {
  const cl = CHECKLISTS.find(c => c.id === id); if (!cl) return viewClean(); const r = runFor(cl); const pr = clProgress(cl);
  const rows = cl.tasks.map(t => { const d = r.done[t.id]; const title = taskTitle(cl, t); const vals = t.values || [];
    const valueInputs = vals.map((v, i) => `<input class="in num" style="flex:1;min-width:90px" inputmode="decimal" placeholder="${esc(v)}" id="v-${t.id}-${i}" value="${d && d.values ? d.values[i] : ""}">`).join("");
    const photos = t.photo === "before/after" ? `<div class="pair">${photoBtn("Before", `setPhoto('${cl.id}','${t.id}','before',id)`, r.ph && r.ph[t.id + ":before"])}${thumb(r.ph && r.ph[t.id + ":before"])}${photoBtn("After", `setPhoto('${cl.id}','${t.id}','after',id)`, r.ph && r.ph[t.id + ":after"])}${thumb(r.ph && r.ph[t.id + ":after"])}</div>` : t.photo ? `<div class="pair">${photoBtn("Photo", `setPhoto('${cl.id}','${t.id}','photo',id)`, r.ph && r.ph[t.id + ":photo"])}${thumb(r.ph && r.ph[t.id + ":photo"])}</div>` : "";
    const canDone = (!t.photo || (t.photo === "before/after" ? (r.ph && r.ph[t.id + ":before"] && r.ph[t.id + ":after"]) : (r.ph && r.ph[t.id + ":photo"])));
    return `<div class="task ${d ? "done" : ""}"><div class="main"><div class="name">${esc(title)}</div><div class="meta">${d ? `✓ ${esc(Store.person(d.by).short)} · ${timeOf(d.at)}${d.values ? " · " + d.values.map((v, i) => `${vals[i].split(" ")[0]} ${v}`).join(", ") : ""}` : (t.photo === "before/after" ? "before and after photo" : t.photo ? "photo required" : t.link ? `<a href="${t.link}">open ›</a>` : "")}</div>
      ${!d ? `<div class="pair">${valueInputs}</div>${photos}` : ""}</div>
      ${d ? `<button class="btn ghost" onclick="delete runFor(CHECKLISTS.find(c=>c.id==='${cl.id}')).done['${t.id}'];save();render()">Undo</button>` : `<button class="btn primary" ${canDone ? "" : "disabled"} onclick="tick('${cl.id}','${t.id}')">${ic("check")}</button>`}</div>`; }).join("");
  return shell(cl.name, `${cl.from}–${cl.to} · ${pr.done} of ${pr.total}`, `<div class="bar ${pr.pct >= 100 ? "ok" : ""}"><i style="width:${pr.pct}%"></i></div><div class="list">${rows}</div>${pr.pct >= 100 ? `<div class="alert ok">All done.</div>` : ""}`, { back: "#/clean" });
}
function setPhoto(clId, tId, which, phId) { const r = runFor(CHECKLISTS.find(c => c.id === clId)); r.ph = r.ph || {}; r.ph[tId + ":" + which] = phId; save(); render(); }
function tick(clId, tId) { const cl = CHECKLISTS.find(c => c.id === clId); const t = cl.tasks.find(x => x.id === tId); const r = runFor(cl);
  let values = null; if (t.values) { values = t.values.map((v, i) => $("#v-" + tId + "-" + i).value.trim()); if (values.some(v => v === "")) { toast("Type the number first."); return; } }
  r.done[tId] = { by: S.me, at: nowISO(), values }; 
  if (t.countItem && values) { startDraft(); S.draft.lines[t.countItem] = parseFloat(values[0]); S.draft.text[t.countItem] = values[0] + " pc"; }
  save(); render(); }

/* ---------- REPORT (tickets) ---------- */
let nt = null;
function viewReport_v1() {
  const order = { high: 0, medium: 1, low: 2 }; const open = S.tickets.filter(t => t.status !== "done").sort((a, b) => order[a.priority] - order[b.priority]); const done = S.tickets.filter(t => t.status === "done");
  const row = t => `<button class="row tap" onclick="go('#/report/${t.id}')">${thumb(t.photo)}<div class="main"><div class="name">${esc(t.title)}</div><div class="meta">${chip(t.priority === "high" ? "bad" : t.priority === "medium" ? "warn" : "", t.priority)} ${t.status.replace("_", " ")}${t.scheduled ? " · " + dayName(t.scheduled) : ""} · ${ageDays(t.created)} d · ${esc(Store.person(t.by) ? Store.person(t.by).short : "")}</div></div><span class="chev">${ic("chevron-right")}</span></button>`;
  return shell("Report a problem", `${open.length} open`, `<button class="btn primary full" onclick="nt={priority:'',title:'',note:'',photo:null};go('#/report/new')">New ticket</button>${open.length ? `<div class="list">${open.map(row).join("")}</div>` : `<div class="mut small">Nothing open. Broken, leaking, not working: take a photo and send it here, it goes to maintenance.</div>`}${done.length ? `<h3 style="margin-top:8px">Done</h3><div class="list">${done.map(row).join("")}</div>` : ""}`);
}
function viewNewTicket_v1() {
  if (!nt) nt = { priority: "", title: "", note: "", photo: null };
  return shell("New ticket", "photo, what, how urgent", `
    <div>${photoBtn("Take a photo (required)", "nt.photo=id;render()", nt.photo)}${thumb(nt.photo, "big")}</div>
    <div class="field"><label>What is wrong</label><input class="in" value="${esc(nt.title)}" oninput="nt.title=this.value" placeholder="e.g. Chiller door does not close"></div>
    <div class="field"><label>How urgent</label><div class="seg">${["low", "medium", "high"].map(p => `<button class="btn ${nt.priority === p ? "on " + p : ""}" onclick="nt.priority='${p}';render()">${p}</button>`).join("")}</div></div>
    <div class="field"><label>Details</label><textarea class="in" oninput="nt.note=this.value">${esc(nt.note)}</textarea></div>
    <div class="bottom-act"><button class="btn primary full" ${nt.photo && nt.title.trim() && nt.priority ? "" : "disabled"} onclick="S.tickets.unshift({id:'t-'+Date.now(),title:nt.title.trim(),note:nt.note,priority:nt.priority,status:'open',by:S.me,created:nowISO(),photo:nt.photo});nt=null;save();toast('Ticket sent.');go('#/report')">Send ticket</button></div>`, { back: "#/report" });
}
function viewTicket_v1(id) {
  const t = S.tickets.find(x => x.id === id); if (!t) return viewReport(); window._set = (f, v) => { t[f] = v; if (f === "status" && v === "done") t.closed = nowISO(); save(); render(); };
  return shell(t.title, `${t.priority} · ${t.status.replace("_", " ")} · ${dayName(t.created.slice(0, 10))} · ${esc(Store.person(t.by) ? Store.person(t.by).short : "")}`, `${thumb(t.photo, "big")}${t.note ? `<section class="card">${esc(t.note)}</section>` : ""}
    ${canManage() ? `<section class="card"><h3>Status</h3><div class="seg">${["open", "scheduled", "in_progress", "done"].map(s => `<button class="btn ${t.status === s ? "on" : ""}" onclick="_set('status','${s}')">${s.replace("_", " ")}</button>`).join("")}</div>${t.status === "scheduled" ? `<div class="field" style="margin-top:10px"><label>Scheduled day</label><input class="in" type="date" value="${t.scheduled || ""}" onchange="_set('scheduled',this.value)"></div>` : ""}</section>` : `<div class="mut small">Maintenance updates the status; you see it change here.</div>`}`, { back: "#/report" });
}

/* ---------- TASKS: tasks-v2.js (the company-wide board, v0.10.0) ---------- */

/* ---------- denomination keypad (cash + walk) ---------- */
let cpad = null; let cpadTarget = null;
function openCashPad(target, d) { cpadTarget = target; cpad = { d, v: String(target.d[d] || "") }; render(); }
function cpadKey(k) { if (k === "⌫") cpad.v = cpad.v.slice(0, -1); else if (cpad.v.length < 4) cpad.v = (cpad.v === "0" ? "" : cpad.v) + k; render(); }
function cpadEnter() { cpadTarget.d[cpad.d] = parseInt(cpad.v || "0", 10); const i = DENOMS.indexOf(cpad.d); cpad = i < DENOMS.length - 1 ? { d: DENOMS[i + 1], v: String(cpadTarget.d[DENOMS[i + 1]] || "") } : null; render(); }
function cashPadHTML() { if (!cpad) return ""; const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map(k => k ? `<button class="${k === "⌫" ? "fn" : ""}" onclick="cpadKey('${k}')">${k}</button>` : "<span></span>").join("");
  return `<div class="sheet-bg" onclick="if(event.target===this){cpad=null;render()}"><div class="sheet"><div class="head"><div class="nm">₱${fmt(cpad.d)}</div><button class="btn ghost" onclick="cpad=null;render()">${ic("x-close")}</button></div><div class="disp"><div><span class="big num">${cpad.v || "0"}</span> <span class="unit">pieces</span></div><div class="eq num">= ${peso(cpad.d * (parseInt(cpad.v || "0", 10)))}</div></div><div class="pad">${keys}</div><button class="btn primary full" style="margin-top:10px" onclick="cpadEnter()">Save and next</button></div></div>`; }
const denomRows = (target, fn) => DENOMS.map(d => `<button class="row tap" onclick="${fn}(${d})"><div class="main"><div class="name">₱${fmt(d)}</div></div><div class="right"><div class="v num">${target.d[d] || 0}</div><div class="l">${peso(d * (target.d[d] || 0))}</div></div></button>`).join("");
const sumDenoms = t => DENOMS.reduce((s, d) => s + d * (t.d[d] || 0), 0);

/* ---------- CASH (closing) ---------- */
let cash = null;
function viewCash_v1() {
  if (!cash) cash = { d: {}, fund: FUND, gcash: "", ref: "", photo: null, reason: "" };
  const total = sumDenoms(cash); const sales = total - cash.fund; const pos = SD[today()] ? SD[today()].pay.cash || 0 : null; const varc = pos != null ? sales - pos : null; const short = total > 0 && varc != null && varc < -5;
  window.openCashPad1 = d => openCashPad(cash, d);
  return shell("Cash — closing", dayName(today()), `
    <div class="grid2">
      ${card(kpi("Counted", total ? peso(total) : "—", `fund ${peso(cash.fund)} stays`))}
      ${card(kpi("Cash sales", total ? peso(sales) : "—", pos != null ? `POS cash ${peso(pos)}` : "POS not synced for today yet"))}
      ${card(kpi("Difference", total && varc != null ? (varc > 0 ? "+" : "") + peso(varc) : "—", !total ? "count the drawer first" : varc == null ? "needs the POS figure" : varc === 0 ? "exact" : varc < 0 ? "short" : "over", !total || varc == null ? "" : varc === 0 ? "band-ok" : varc < 0 ? "band-bad" : "band-warn"))}
      ${card(kpi("GCash remitted", cash.gcash ? peso(cash.gcash) : "—", cash.ref ? "ref " + esc(cash.ref) : "amount, reference, screenshot"))}
    </div>
    <section class="card"><h3>Pieces per note</h3><div class="list">${denomRows(cash, "openCashPad1")}</div></section>
    <section class="card"><div class="pair"><div class="field"><label>GCash remitted (₱)</label><input class="in num" inputmode="decimal" value="${esc(cash.gcash)}" oninput="cash.gcash=this.value"></div><div class="field"><label>Reference no.</label><input class="in" value="${esc(cash.ref)}" oninput="cash.ref=this.value"></div></div><div style="margin-top:8px">${photoBtn("Screenshot of the remittance", "cash.photo=id;render()", cash.photo)}${thumb(cash.photo)}</div></section>
    ${short ? `<div class="field"><label class="band-bad">Short by ${peso(-varc)} — reason required</label><textarea class="in" oninput="cash.reason=this.value">${esc(cash.reason)}</textarea></div>` : ""}
    <div class="bottom-act"><button class="btn primary full" ${total && (!short || cash.reason.trim()) ? "" : "disabled"} onclick="S.cash.push({day:today(),kind:'closing',d:cash.d,total:${total},fund:cash.fund,pos:${pos},gcash:cash.gcash,ref:cash.ref,photo:cash.photo,variance:${varc},reason:cash.reason,by:S.me,at:nowISO()});cash=null;save();toast('Cash count sent.');go('#/today')">Send the cash count</button></div>${cashPadHTML()}`, { back: canManage() ? "#/more" : "#/today" });
}

/* ---------- WALK (Cherry's morning run, as in Rocket OS v1: Store Cash Fund sheet + hygienics) ---------- */
let walk = null;
function viewWalk_v1() {
  const d = today(); const done = S.walks.find(w => w.day === d);
  const others = ["MCC", "Dragoncrepe", "MCBC", "Burger Kong"].map(n => `<div class="row" style="opacity:.55"><div class="main"><div class="name">${n}</div><div class="meta">still in the old Store walk app</div></div></div>`).join("");
  return shell("Store walk", dayLong(d), `<div class="list"><button class="row tap" onclick="walk=null;go('#/walk/p99')"><div class="main"><div class="name">Pizza 99</div><div class="meta">${done ? `done ${timeOf(done.at)} · fund ${peso(done.fund)} · sales ${peso(done.sales)}${done.hyg ? " · hygienics " + done.hyg.total + "/45 " + done.hyg.band : ""}` : "not yet"}</div></div>${done ? chip("ok", "done") : chip("", "not yet")}<span class="chev">${ic("chevron-right")}</span></button>${others}</div>
    ${S.walks.length ? `<section class="card"><h3>Earlier runs</h3><table class="t"><thead><tr><th>Day</th><th class="n">Drawer</th><th class="n">Sales</th><th class="n">Hygienics</th></tr></thead><tbody>${S.walks.slice().reverse().map(w => `<tr><td>${dayName(w.day)}</td><td class="n num">${peso(w.total)}</td><td class="n num">${peso(w.sales)}</td><td class="n">${w.hyg ? `${w.hyg.total}/45 ${chip(w.hyg.cls, w.hyg.band)}` : "—"}</td></tr>`).join("")}</tbody></table></section>` : ""}`);
}
function viewWalkForm_v1() {
  if (!walk) { const prev = S.walks.find(w => w.day === today()); walk = prev ? JSON.parse(JSON.stringify(prev)) : { d: {}, fund: FUND, endorsed: "", received: S.me, qc: {}, booklet: "", first5: "", first5At: "", columnar: "", columnarDate: "", scores: [], photo: null, note: "" }; }
  const total = sumDenoms(walk); const sales = total - walk.fund; const low = total < walk.fund;
  window.openCashPad2 = d => openCashPad(walk, d);
  const people = cur => `<option value="">— choose —</option>` + PEOPLE.map(p => `<option value="${p.id}" ${cur === p.id ? "selected" : ""}>${esc(p.short)}</option>`).join("");
  const qcItems = ITEMS.filter(i => i.cat === "drink" && i.pack); const qcRows = qcItems.map(it => { const q = walk.qc[it.id] || {}; return `<div class="row"><div class="main"><div class="name">${esc(it.name)}</div></div><div class="pair" style="width:220px"><input class="in num" inputmode="numeric" placeholder="${esc(it.packUnit)}s" value="${q.p || ""}" oninput="walk.qc['${it.id}']=Object.assign(walk.qc['${it.id}']||{},{p:this.value})"><input class="in num" inputmode="numeric" placeholder="loose" value="${q.l || ""}" oninput="walk.qc['${it.id}']=Object.assign(walk.qc['${it.id}']||{},{l:this.value})"></div></div>`; }).join("");
  const scoresTotal = walk.scores.filter(s => s).reduce((a, b) => a + b, 0); const scored = walk.scores.filter(s => s).length; const hb = scored === 9 ? hygBand(scoresTotal) : null;
  const hyg = HYG_AREAS.map((a, i) => `<div class="task"><div class="main"><div class="name">${i + 1}. ${a}</div><div class="meta">${HYG_GUIDE[i].join(" · ")}</div><div class="seg" style="margin-top:6px">${[1, 2, 3, 4, 5].map(s => `<button class="btn score ${walk.scores[i] === s ? "on" : ""}" onclick="walk.scores[${i}]=${s};render()">${s}</button>`).join("")}</div></div></div>`).join("");
  return shell("Pizza 99 — morning run", `${dayName(today())} · ${timeOf(nowISO())}`, `
    <section class="card"><h2>Cash count <span class="tiny mut">all the money in the drawer</span></h2><div class="grid2">${kpi("Drawer total", peso(total), "")}${kpi("Sales", total ? peso(sales) : "—", low && total ? `<span class="band-bad">short — drawer below the fund</span>` : `fund ${peso(walk.fund)} stays`, low && total ? "band-bad" : "")}</div><div class="list" style="margin-top:10px">${denomRows(walk, "openCashPad2")}</div>
      <div class="pair" style="margin-top:10px"><div class="field"><label>Cash fund kept (₱)</label><input class="in num" inputmode="numeric" value="${walk.fund}" oninput="walk.fund=parseFloat(this.value)||0"></div><div class="field"><label>Endorsed by</label><select class="in" onchange="walk.endorsed=this.value">${people(walk.endorsed)}</select></div><div class="field"><label>Received by</label><select class="in" onchange="walk.received=this.value">${people(walk.received)}</select></div></div></section>
    <section class="card"><h2>Quick counts <span class="tiny mut">leave empty what you did not count</span></h2><div class="list">${qcRows}</div></section>
    <section class="card"><h2>BIR and columnar book</h2><div class="pair"><div class="field"><label>OR booklet no.</label><input class="in" value="${esc(walk.booklet)}" oninput="walk.booklet=this.value"></div><div class="field"><label>First 5 invoices</label><select class="in" onchange="walk.first5=this.value"><option value="">— choose —</option>${FIRST5.map(o => `<option ${walk.first5 === o ? "selected" : ""}>${o}</option>`).join("")}</select></div><div class="field"><label>Checked at</label><input class="in" type="time" value="${walk.first5At}" onchange="walk.first5At=this.value"></div></div>
      <div class="pair" style="margin-top:8px"><div class="field"><label>Columnar sales (₱)</label><input class="in num" inputmode="decimal" value="${esc(walk.columnar)}" oninput="walk.columnar=this.value"></div><div class="field"><label>Columnar book date</label><input class="in" type="date" value="${walk.columnarDate}" onchange="walk.columnarDate=this.value"></div></div></section>
    <section class="card"><h2>Hygienics <span class="tiny mut">score each area 1–5</span></h2>${hb ? `<div class="alert ${hb[1] || "ok"}">${scoresTotal}/45 — ${hb[0]}${hb[2] ? " · " + hb[2] : ""}</div>` : `<div class="tiny mut">${scored} of 9 scored</div>`}<div class="list">${hyg}</div></section>
    <section class="card">${photoBtn("Photo of the drawer or the slip", "walk.photo=id;render()", walk.photo)}${thumb(walk.photo)}<div class="field" style="margin-top:8px"><label>Note</label><textarea class="in" oninput="walk.note=this.value">${esc(walk.note)}</textarea></div></section>
    <div class="bottom-act"><button class="btn primary full" ${total && walk.endorsed && walk.received && walk.first5 ? "" : "disabled"} onclick="walkSubmit()">Send the morning run</button></div>
    ${!(total && walk.endorsed && walk.received && walk.first5) ? `<div class="tiny mut" style="text-align:center">Needed: drawer count, endorsed by, received by, first 5 invoices.</div>` : ""}${cashPadHTML()}`, { back: "#/walk" });
}
function walkSubmit() { const total = sumDenoms(walk); const scored = walk.scores.filter(s => s).length; const tot = walk.scores.filter(s => s).reduce((a, b) => a + b, 0); const hb = scored === 9 ? hygBand(tot) : null;
  const rec = Object.assign({}, walk, { day: today(), at: nowISO(), by: S.me, total, sales: total - walk.fund, hyg: hb ? { total: tot, band: hb[0], cls: hb[1], consequence: hb[2], scores: walk.scores } : null });
  const i = S.walks.findIndex(w => w.day === rec.day); if (i >= 0) S.walks[i] = rec; else S.walks.push(rec);
  // quick counts land in the count log as a morning spot check
  const lines = {}, text = {}; Object.entries(walk.qc).forEach(([id, q]) => { const it = Store.item(id); const p = parseFloat(q.p) || 0, l = parseFloat(q.l) || 0; if (p || l) { lines[id] = p * (it.pack || 0) + l; text[id] = qtyText(it, p, l); } });
  if (Object.keys(lines).length) S.counts.push({ id: "m-" + Date.now(), day: today(), kind: "morning", by: S.me, submitted: nowISO(), lines, text });
  walk = null; save(); toast("Morning run sent."); go("#/walk"); }

/* ---------- MORE ---------- */
function viewMore_v1() {
  const p = me(); const links = [];
  if (role() === "lead") links.push(["Tickets", "#/report"], ["Tasks", "#/tasks"], ["Variance", "#/variance"]);
  if (isOffice()) links.push(["Store walk (morning run)", "#/walk"], ["Tasks (to-do list)", "#/tasks"], ["Tickets", "#/report"], ["Variance", "#/variance"], ["Receive", "#/receive"]);
  return shell("More", `${esc(p.name)} · ${esc(p.position)}`, `<div class="list">${links.map(([l, h]) => `<button class="row tap" onclick="go('${h}')"><div class="main"><div class="name">${l}</div></div><span class="chev">${ic("chevron-right")}</span></button>`).join("")}
    <button class="row tap" onclick="S.theme=S.theme==='dark'?'light':'dark';save();applyTheme();render()"><div class="main"><div class="name">Theme: ${S.theme === "dark" ? "dark" : "light"}</div></div></button>
    <button class="row tap" onclick="signOut()"><div class="main"><div class="name">Sign out</div><div class="meta">signed in as ${esc(window.DB_USER || "")}</div></div></button>
    <button class="row tap" onclick="go('#/who')"><div class="main"><div class="name">Put a name on my entries</div><div class="meta">optional — ${esc(me().name)} now</div></div></button>
    <button class="row tap" onclick="if(confirm('Reset everything typed on this device?')){Store.reset();location.hash='#/who';location.reload()}"><div class="main"><div class="name band-bad">Reset this device</div><div class="meta">prototype: counts, photos and tickets live only on this device until the database exists</div></div></button>
  </div><div class="tiny mut">Sales from the database (UTAK history to ${dayName(LAST_DAY)}) · counts, receipts, tickets and photos still live on this device only. One-person mode: every name sees everything; roles come later.</div>`);
}

/* ---------- router ---------- */
/* v0.52.1: where each page was left, and which field is in use, so a redraw does not throw the person out (used in render) */
const NAV = { stack: [], pos: {}, tap: null, mh: 0 };
const navSig = el => el.id ? "#" + el.id : [el.tagName, el.type || "", el.dataset.id || "", el.dataset.k || "", el.dataset.i || "", el.getAttribute("aria-label") || "", el.getAttribute("placeholder") || "", el.name || ""].join("|");
function navKey(el) { const sig = navSig(el); if (el.id) return sig; const all = [...document.querySelectorAll("#app input, #app select, #app textarea")].filter(x => navSig(x) === sig); return sig + "@" + all.indexOf(el); }
function navFind(k) { if (k[0] === "#") { const e = document.getElementById(k.slice(1)); return e && $("#app").contains(e) ? e : null; } const at = k.lastIndexOf("@"), sig = k.slice(0, at), n = +k.slice(at + 1); return [...document.querySelectorAll("#app input, #app select, #app textarea")].filter(x => navSig(x) === sig)[n] || null; }
/* boxes that scroll on their own (the Items and Recipes tables, an open sheet, a wide table): remember where each one stands */
const navBoxKey = el => el.tagName + "." + (typeof el.className === "string" ? el.className : "");
function navSnap() { const all = [...document.querySelectorAll("#app *")]; const seen = {}; const out = []; all.forEach(el => { const k = navBoxKey(el); const n = seen[k] = (seen[k] || 0) + 1; if (el.scrollTop || el.scrollLeft) out.push({ k, n, t: el.scrollTop, l: el.scrollLeft, sh: el.scrollHeight }); }); return out; }
function navPut(snap) { if (!snap || !snap.length) return; const seen = {}; const want = {}; snap.forEach(x => want[x.k + "@" + x.n] = x); document.querySelectorAll("#app *").forEach(el => { const k = navBoxKey(el); const n = seen[k] = (seen[k] || 0) + 1; const w = want[k + "@" + n]; if (w) { if (w.t && Math.abs(el.scrollHeight - w.sh) <= 0.2 * w.sh) el.scrollTop = w.t; if (w.l) el.scrollLeft = w.l; } }); }   /* a list that was searched or filtered (its length changed) starts at its top */
document.addEventListener("pointerdown", e => { const t = e.target && e.target.closest ? e.target.closest("#app input, #app select, #app textarea") : null; NAV.tap = t && !/^(checkbox|radio|file|button|submit)$/.test(t.type || "") ? { k: navKey(t), el: t, at: Date.now() } : null; }, true);
function render() {
  applyTheme();
  const h = (location.hash || "#/today").slice(1); const seg = h.split("/").filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });   /* v0.19.8: the browser writes a space as %20, so "#/count/Drinks chiller" never found its place and Count stayed on the overview (Stefan, 2026-11-14) */
  const qs = new URLSearchParams(location.search); if (qs.get("who") && !S.me) { const p = PEOPLE.find(x => x.id === qs.get("who") || x.role === qs.get("who")); if (p) { S.me = p.id; save(); } }
  let html;
  { /* route guard (v0.16): canOpen() in nav-v2.js mirrors the database rules (the database refuses the data anyway) */
    const r = role(), s0 = seg[0] || "";
    if (!canOpen(s0)) { location.hash = r === "walk" ? "#/walk" : "#/today"; return; }
  }
  if (/^#\/tasks?(\/|$)/.test(location.hash) && typeof viewTasks !== "function") { $("#app").innerHTML = `<div class="wrap"><section class="card"><b>A new version is ready.</b><div class="small mut" style="margin:6px 0 12px">Part of the old version is still in this phone's cache.</div><button class="btn primary full" onclick="location.reload()">Reload</button></section></div>`; return; }
  /* signed in: the app is that person (v0.11.6, Stefan: "she should be named Cherry in the app"); entries carry their name.
     Without a login (dev page) the app still opens as the store, a name optional under More (2026-10-18). */
  if (window.DB_ME && Store.person(window.DB_ME)) { if (S.me !== window.DB_ME) { S.me = window.DB_ME; save(); } }
  else if (!S.me) { S.me = "store"; save(); }
  if (seg[0] === "who") html = viewWho();
  else switch (seg[0]) {
    case "sales": html = viewSales(); break;
    case "count": html = seg[1] === "summary" ? viewCountSummary() : seg[1] === "sheet" ? viewCountSheet(null) : seg[1] ? viewCountSheet(seg[1]) : viewCount(); break;   /* v0.45: the count sheet (Hannah, 9 Dec) */
    case "batches": html = viewBatches(); break;   /* v0.73 (migration 101): kitchen batches (prep-v2.js) */
    case "yield": html = viewYield(); break;   /* v0.45 (migration 071): fruit and veg yield */
    case "stock": html = viewStock(); break;
    case "buy": html = viewBuy(); break;   /* v0.49: the purchaser's home, every store (buy-v2.js) */
    case "daily": html = viewDaily(); break;   /* v0.51 (migration 078): daily deliveries without an order (standing-v2.js) */
    case "stock-all": html = viewStockAll(); break;   /* v0.20.0: every store per item code (group-v2.js) */
    case "receipts": html = viewReceipts(); break;
    case "receive": html = viewReceive(); break;
    case "items": html = viewItems(); break;
    case "item": html = viewItem(seg[1]); break;
    case "variance": html = viewVariance(); break;
    case "clean": html = seg[1] ? viewChecklist(seg[1]) : viewClean(); break;
    case "report": html = seg[1] === "new" ? viewNewTicket() : seg[1] ? viewTicket(seg[1]) : viewReport(); break;
    case "tasks": html = viewTasks(); break;
    case "task": html = viewTask(seg[1]); break;
    case "cash": html = viewCash(); break;
    case "walk": html = seg[1] ? viewWalkForm() : viewWalk(); break;
    case "transfers": html = viewTransfers(); break;
    case "d": html = viewDeliveryLink(seg[1], seg[2]); break;   /* v0.52 (migration 079): "Open in app ›" on a ⚠️ delivery post in Slack */
    case "records": html = viewRecords(seg[1], seg[2]); break;   /* v0.48 (migration 073): the Admin officer and the owners correct or delete the stores' entries */
    case "order": html = viewOrder(); break;                 /* v0.12: order today (lead), approval and bills (office) */
    case "approve": html = viewApprove(); break;
    case "bills": html = viewBills(); break;
    case "payables": html = viewPayables(); break;          /* v0.46: the 1–15 / 16–end / month payables run (fund-v2.js) */
    case "fund": html = viewFund(); break;                  /* v0.46: office cash, every pot (fund-v2.js, migration 072) */
    case "spend": html = viewSpend(); break;                /* v0.46: the office's quick expense */
    case "minimums": html = viewMinimums(); break;
    case "overview": html = viewOverview(); break;            /* v0.37 (migration 062): the owners' page */            /* v0.36 (migration 061) */
    case "columnar": html = viewColumnar(seg[1]); break;     /* v0.72: columnar book amounts per store, masters */
    case "hygiene": html = viewHygiene(seg[1]); break;      /* v0.68 (migration 098): hygiene of every store, owners */
    case "sizes": html = viewSizes(); break;               /* v0.13: pack sizes written down by the team */
    case "money": html = viewMoney(); break;              /* v0.15: money moves */
    case "suppliers": html = viewSuppliers(); break;       /* v0.14: suppliers, stores, prices */
    case "supplier": html = viewSupplier(seg[1]); break;
    case "stores": html = viewStores(); break;
    case "transfer": html = seg[1] === "new" ? viewTransferNew() : viewTransfer(seg[1]); break;
    case "finance": html = !seg[1] && typeof plHas === "function" && plHas(curStore()) ? viewPL(curStore()) : viewFinance(seg[1], seg[2]); break;   /* v0.44: a store whose books are loaded by month and line (O KOKO) opens that P&L (pl-v2.js) */
    case "pl": html = viewPL(seg[1], seg[2]); break;         /* v0.44: P&L by month and line (pl-v2.js, migration 070) */
    case "more": html = viewMore(); break;
    case "modules": html = viewModules(); break;            /* v0.17: More = every module in groups, Customize the bar */
    case "settings": html = viewSettings(); break;          /* v0.16: Settings behind the name badge */
    case "users": html = viewUsers(); break;
    case "logins": html = viewLogins(); break;
    case "rules": html = viewRules(); break;
    case "purchases": html = viewPurchases(); break;        /* v0.16: things bought that are not stock */
    case "accounts": html = viewAccounts(); break;          /* v0.16: chart of accounts */
    case "books": html = viewBooks(); break;                /* v0.16: opening balances, month close */
    case "recipes": html = viewRecipes(); break;            /* v0.16: recipe editor */
    case "recipe": html = viewRecipe(seg[1]); break;
    case "password": html = viewPassword(); break;
    case "papers": html = viewPapers(seg[1]); break;
    case "contracts": html = viewContracts(seg[1]); break;   /* v0.42: every lease clause by clause (contracts-v2.js, migration 067) */
    case "companies": html = viewCompanies(seg[1]); break;   /* v0.43: the company behind each place, its filings, officers and owners (companies-v2.js, migration 068) */
    case "questions": html = viewQuestions(); break;   /* v0.28: open questions answered in the app (questions-v2.js, migration 052) */      /* v0.23: permits, lease and rent per place (papers-v2.js) */
    default: html = role() === "walk" ? viewWalk() : viewToday();
  }
  if ((seg[0] || "today") === "today" && typeof homeStripHTML === "function" && role() !== "officer") html = html.replace(/<main class="wrap( two)?">/, m => m + homeStripHTML());   /* v0.26.0: the main tag may carry "two" */   /* v0.17: Home = quick actions + what needs attention, then the day */
  /* v0.52.1 (Hannah, 13 Dec: "every time I click on an item or try to type something, the system takes me back to the top"): a redraw keeps the place and the field, and going back to a list opens it where it was left */
  const appEl = $("#app"), samePage = render._h === location.hash, y0 = window.scrollY, ae = document.activeElement, boxes = navSnap();
  let foc = null; if (samePage && ae && appEl.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { foc = { k: navKey(ae) }; try { foc.a = ae.selectionStart; foc.b = ae.selectionEnd; } catch (e) { } }
  const sbTop = ($(".sidebar") || {}).scrollTop || 0;   /* v0.26.1 (Stefan, 16 Nov: "not really able to open all categories"): every redraw rebuilt the menu at the top, so a background reload threw the iPad drawer back up mid-scroll; keep its place */
  $("#app").innerHTML = html;
  if (typeof slimInfo === "function") slimInfo();
  const sbNew = $(".sidebar"); if (sbNew && sbTop) sbNew.scrollTop = sbTop;
  if (!samePage) {   /* a new page opens at the top; the page we came from (Back) opens where it was left */
    const hNow = location.hash || "#/today", st = NAV.stack; if (render._h != null) NAV.pos[render._h || "#/today"] = { y: y0, boxes };
    let back = false; if (st.length > 1 && st[st.length - 2] === hNow) { st.pop(); back = true; } else if (st[st.length - 1] !== hNow) { st.push(hNow); if (st.length > 40) st.shift(); }
    render._h = location.hash; const was = back ? NAV.pos[hNow] : null; window.scrollTo(0, was ? was.y : 0); if (was) navPut(was.boxes);
  } else {
    navPut(boxes);
    if (window.scrollY < y0) { appEl.style.minHeight = (y0 + window.innerHeight) + "px"; window.scrollTo(0, y0); clearTimeout(NAV.mh); NAV.mh = setTimeout(() => { appEl.style.minHeight = ""; }, 400); }   /* the new page is shorter for a moment (photos still loading): hold the place */
    const put = (w, sel) => { const cur = document.activeElement; if (cur && cur !== document.body && appEl.contains(cur)) return; const el = navFind(w.k); if (!el || el.disabled) return; el.focus({ preventScroll: true }); try { if (sel && w.a != null) el.setSelectionRange(w.a, w.b); else if (!sel && el.value) el.setSelectionRange(el.value.length, el.value.length); } catch (e) { } };
    const tap = NAV.tap && Date.now() - NAV.tap.at < 700 && !NAV.tap.el.isConnected ? NAV.tap : null;   /* the field that was just tapped was redrawn under the finger */
    if (tap) { NAV.tap = null; setTimeout(() => put(tap, false), 0); } else if (foc) put(foc, true);
  }
  if (pad || cpad) { const s = $(".sheet"); if (s) s.scrollIntoView({ block: "end" }); }
}
window.addEventListener("hashchange", render);
/* v0.26.0: on an iPad (700-1099 px) the menu is a drawer behind the button at the top left; a tap on a menu row navigates and closes it */
function toggleNav(on) { document.body.classList.toggle("navopen", on === undefined ? !document.body.classList.contains("navopen") : on); }
window.addEventListener("hashchange", () => toggleNav(false));
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
render();
if (typeof Sync !== "undefined" && Sync.hookPhoto) Sync.hookPhoto();
