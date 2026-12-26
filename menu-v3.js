/* menu-v3.js — the 24-entry menu (2026-12-20; Stefan: "look at the whole structure critically", then "Yup" to build it on the test page).
   v0.69.0: live; db.js loads it last, after app.js (dev.html too).
   It replaces functions of nav-v2.js and app.js and changes no route: every old address opens the same page as before, so links in Slack and saved pins keep working.
   A merged page = several old pages under one menu entry, with a tab row on top. Who may open what stays with canOpen(): a tab a login may not open is not drawn. */
const MENU3 = [   /* entry id, label, group, pages (route, tab label) */
  ["sales", "Sales", "Sales", [["sales"]]], ["walk", "Morning run", "Sales", [["walk"]]], ["columnar", "Columnar book", "Sales", [["columnar"]]],
  ["stock", "Stock", "Inventory", [["stock"]]], ["count", "Count", "Inventory", [["count"]]], ["receive", "Receive", "Inventory", [["receive"]]], ["batches", "Batches", "Inventory", [["batches"]]], ["transfers", "Pull-outs", "Inventory", [["transfers"]]], ["variance", "Variance", "Inventory", [["variance"]]], ["records", "History", "Inventory", [["records"]]],
  ["order", "Order", "Buying", [["buy", "All stores"], ["order", "This store"], ["daily", "Daily"], ["approve", "Approve"]]], ["suppliers", "Suppliers", "Buying", [["suppliers"]]],
  ["overview", "Overview", "Money", [["overview"]]], ["spend", "Expenses", "Money", [["spend", "All"], ["purchases", "This store"]]], ["bills", "Bills", "Money", [["bills", "Bills"], ["payables", "Payables"]]], ["fund", "Cash", "Money", [["fund", "Office cash"], ["money", "Who is owed"]]], ["finance", "P&L", "Money", [["finance"]]], ["books", "Month close", "Money", [["books"]]],
  ["tasks", "Tasks", "Team", [["tasks", "Tasks"], ["questions", "Questions"], ["report", "Tickets"]]], ["hygiene", "Hygiene", "Team", [["hygiene"]]],
  ["papers", "Papers", "Office", [["papers"]]], ["contracts", "Contracts", "Office", [["contracts"]]], ["companies", "Companies", "Office", [["companies"]]],
  ["items", "Items", "Setup", [["items", "Items"], ["sizes", "Pack sizes"], ["minimums", "Minimums"]]], ["recipes", "Recipes", "Setup", [["recipes", "Recipes"], ["yield", "Yield"]]], ["accounts", "Accounts", "Setup", [["accounts"]]],
];   /* not in the menu: Cash count (+ New), Clean (Home), Logins (Settings) */
const GROUP3_ICON = { Sales: "bar-chart-01", Inventory: "package", Buying: "shopping-cart-01", Money: "wallet-02", Team: "users-01", Office: "building-02", Setup: "settings-01" };
const ENTRY3_ICON = { sales: "bar-chart-01", walk: "sun", stock: "package", count: "grid-01", receive: "package", transfers: "package", order: "shopping-cart-01", suppliers: "shopping-cart-01", overview: "wallet-02", spend: "coins-01", bills: "bank-note-01", fund: "wallet-02", tasks: "clipboard-check", hygiene: "clipboard-check" };
const entry3Of = seg => MENU3.find(e => e[3].some(p => p[0] === moduleOf(seg)));
const pages3 = e => e[3].filter(p => canOpen(p[0]));
const label3 = e => { const ps = pages3(e); return e[3].length > 1 && ps.length === 1 && ps[0][0] !== e[0] ? modLabel(ps[0][0]) : e[1]; };   /* a login that may open only Yield sees "Yield", not "Recipes" */
const menu3 = () => MENU3.filter(e => pages3(e).length).map(e => ({ id: e[0], label: label3(e), group: e[2], href: "#/" + pages3(e)[0][0], icon: ENTRY3_ICON[e[0]] || GROUP3_ICON[e[2]] }));
const groups3 = () => [...new Set(MENU3.map(e => e[2]))];
if (!SETUP.some(s => s[0] === "Logins")) SETUP.push(["Logins", "#/logins", "store logins: create, reset"]);

/* ---------- left menu: one group open at a time ---------- */
let open3 = null;   /* { at: the page it was tapped on, g: group or "" } — another page opens its own group again */
function grp3(g, open) { open3 = { at: location.hash, g: open ? "" : g }; render(); }
sidebarHTML = function (seg) {
  const cur = entry3Of(seg), ms = menu3(), og = open3 && open3.at === location.hash ? open3.g : cur ? cur[2] : "";
  return `<button class="${seg === "today" || !seg ? "on" : ""}" onclick="go('${homeHref()}')">${ic(ICON.home, "sm")}<span class="sl">Home</span></button>` + groups3().map(g => {
    const es = ms.filter(x => x.group === g); if (!es.length) return "";
    const open = g === og, here = cur && cur[2] === g;
    return `<button class="sg3${here && !open ? " here" : ""}" aria-expanded="${open}" onclick="grp3('${g}',${open})">${ic(GROUP3_ICON[g], "sm")}<span class="sl">${esc(g)}</span><span class="chev3">${ic("chevron-right")}</span></button>` +
      (open ? es.map(x => `<button class="sub3 ${cur && cur[0] === x.id ? "on" : ""}" onclick="go('${x.href}')"><span class="sl">${esc(x.label)}</span></button>`).join("") : ""); }).join("");
};

/* ---------- phone: bottom bar and More ---------- */
pins = function () {
  let p = null; try { p = JSON.parse(localStorage.getItem(PIN_KEY) || "null"); } catch (e) { }
  const r = financeLogin() ? "finance" : officeLogin() ? "admin" : officerLogin() ? "officer" : role(), ok = menu3().map(m => m.id);
  const list = [...new Set((Array.isArray(p) && p.length ? p : PIN_DEFAULT[r] || PIN_DEFAULT.crew).map(id => (entry3Of(id) || [])[0]))].filter(id => ok.includes(id));   /* a pin saved before ("money", "report") lands on its new entry */
  for (const id of ok) { if (list.length >= 3) break; if (!list.includes(id)) list.push(id); }
  return list.slice(0, 3);
};
tabbarHTML = function (seg) {
  const ps = pins(), ms = menu3(), e = entry3Of(seg), isHome = homeHref() === "#/" + seg || seg === "today" || !seg;
  const cur = isHome ? "home" : e && ps.includes(e[0]) ? e[0] : "more";
  const btn = (id, label, icon, href) => `<button class="${cur === id ? "on" : ""}" onclick="go('${href}')" aria-label="${esc(label)}">${ic(icon)}${esc(label)}</button>`;
  return btn("home", "Home", ICON.home, homeHref()) + ps.map(id => { const m = ms.find(x => x.id === id); return btn(id, m.label, m.icon, m.href); }).join("") + btn("more", "More", ICON.dots, "#/modules");
};
viewModules = function () {
  const ps = pins(), ms = menu3();
  const groups = groups3().map(g => { const es = ms.filter(x => x.group === g); if (!es.length) return "";
    return `<section class="card mg"><h3 class="mg3">${ic(GROUP3_ICON[g], "sm")}${esc(g)}</h3><div class="list">${es.map(x => modCustom
      ? `<button class="row tap" onclick="pinToggle('${x.id}')"><div class="main"><div class="name">${esc(x.label)}</div></div>${ps.includes(x.id) ? chip("info", "on the bar") : `<span class="tiny mut">add</span>`}</button>`
      : `<button class="row tap" onclick="go('${x.href}')"><div class="main"><div class="name">${esc(x.label)}</div></div><span class="chev">${ic("chevron-right")}</span></button>`).join("")}</div></section>`; }).join("");
  return shell("More", modCustom ? "tap three pages for the bottom bar" : "", `
    <div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="btn ${modCustom ? "primary" : ""} sm" onclick="modCustom=!modCustom;render()">${modCustom ? "Done" : "Customize"}</button></div>
    ${modCustom ? `<div class="alert info">On the bar now: ${ps.map(id => esc((ms.find(x => x.id === id) || {}).label || id)).join(", ")}. Tap a page to put it on the bar; the oldest one makes room.</div>` : ""}
    ${groups}`);
};

/* ---------- the tab row of a merged page, and one name per page ---------- */
const BASE3 = ["Buy", "Order", "Daily deliveries", "Approve", "Expense", "Purchases", "Bills", "Payables", "Office cash", "Funds", "Tasks", "Questions", "Tickets", "Report a problem", "Items", "Pack sizes", "Minimums", "Recipes", "Yield", "Records"];   /* the titles of the pages themselves; an open form ("New bill") keeps its own title and no tabs */
const tabN3 = id => id === "approve" ? (S.orders || []).filter(o => o.status === "requested" && o.approval_needed).length : 0;
function tabs3HTML(e, seg) {
  const ps = pages3(e); if (ps.length < 2) return "";
  return `<nav class="tabs3" aria-label="${esc(e[1])}">${ps.map(p => `<button class="${p[0] === seg ? "on" : ""}"${p[0] === seg ? ' aria-current="page"' : ""} onclick="go('#/${p[0]}')">${esc(p[1])}${tabN3(p[0]) ? `<span class="n">${tabN3(p[0])}</span>` : ""}</button>`).join("")}</nav>`;
}
const shellOld3 = shell;
shell = function (title, sub, body, opt) {
  const parts = location.hash.slice(1).split("/").filter(Boolean), seg = parts[0] || "", e = parts.length === 1 && (BASE3.includes(title) || seg === "buy") ? entry3Of(seg) : null;
  const multi = e && e[3].length > 1;
  return CSS3 + shellOld3(e ? esc(label3(e)) : title, sub, (multi ? tabs3HTML(e, seg) : "") + body, opt);
};
/* P&L: its tabs read the accounting sheets; say so, and no second "Overview" */
const finNavOld3 = finNav;
finNav = cur => finNavOld3(cur).replace(">Overview<", ">Summary<").replace(">Expenses<", ">Sheet expenses<").replace(">Payables<", ">Sheet payables<");

const CSS3 = `<style>
  .sidebar button.sg3{color:var(--ink); font-weight:700} .sidebar button.sg3 .sl{flex:1} .sidebar button.sg3.here{color:var(--p99-deep)} :root[data-theme="dark"] .sidebar button.sg3.here{color:var(--brand300)}
  .sidebar .chev3{display:flex; flex:none; color:var(--ink2); transition:transform .15s ease} .sidebar .chev3 .ic{width:16px; height:16px} .sidebar button[aria-expanded="true"] .chev3{transform:rotate(90deg)}
  .sidebar button.sub3{padding-left:40px; font-weight:500; font-size:15px} .sidebar button.sub3.on{font-weight:700}
  @media (min-width:1100px){ .sidebar button.sub3{font-size:13px; min-height:34px; padding-left:36px} }
  .tabs3{display:flex; gap:4px; overflow-x:auto; scrollbar-width:none; border-bottom:1px solid var(--line); margin:0 0 12px; min-width:0; max-width:100%; grid-column:1/-1} .tabs3::-webkit-scrollbar{display:none}
  .tabs3 button{flex:none; border:0; background:transparent; color:var(--ink2); font:inherit; font-size:15px; font-weight:600; min-height:44px; padding:0 12px; border-bottom:3px solid transparent; white-space:nowrap; cursor:pointer}
  .tabs3 button.on{color:var(--ink); border-bottom-color:var(--p99)} .tabs3 .n{margin-left:6px; font-size:11px; font-weight:700; padding:2px 6px; border-radius:9px; background:var(--p99); color:var(--n900)}
  .mg3{display:flex; align-items:center; gap:8px} @media print{ .tabs3{display:none} }
</style>`;
render();
