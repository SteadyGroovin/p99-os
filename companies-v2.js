/* companies-v2.js — Companies: the legal entity behind each place (v0.43.0, 2026-12-02, migration 068).
   Stefan, 2 Dec: Boy John sent "corporation papers … I'm not sure if we have it in the same category"; then "Yes, build it" to one card
   per company with its registrations, officers, shareholders and the GIS / BIR deadlines.
   Overview: what has to be filed and by when, then one card per company (corporations first, then sole proprietors). One company: its
   SEC or DTI and BIR registration, what to watch out for, the filings with the stamped copy as proof, officers, owners, and its papers.
   Data: company, company_owner (capital and shareholders: master and admin only, as rent), company_due. The registration papers stay
   in Papers (paper rows of type dtisec, bir2303, books, govclear at the company's places). Who: as Papers. */

const CMP = { state: "idle", list: [], owners: {}, dues: [], err: "" };
let cmpSheet = null, cmpBusy = false;
const cmpDev = () => typeof sb === "undefined" || (window.OS_LOADED && window.OS_LOADED.dev);
const cmpOK = () => ["master", "admin", "finance", "officer"].includes(window.DB_ROLE) || !window.DB_ROLE;
const cmpOwnOK = () => !window.DB_ROLE || ["master", "admin", "finance"].includes(window.DB_ROLE);

async function cmpLoad(force) {
  if (CMP.state === "loading" || (["ok", "fail"].includes(CMP.state) && !force)) return;
  CMP.state = "loading";
  try {
    let d;
    if (cmpDev()) d = await fetch("dev-companies.json").then(r => r.json());
    else {
      const [a, c] = await Promise.all([sb.from("company").select("*").order("sort"), sb.from("company_due").select("*").order("due")]);
      const bad = [a, c].find(x => x.error); if (bad) throw bad.error;
      const b = cmpOwnOK() ? await sb.from("company_owner").select("*") : { data: [] };
      d = { company: a.data, company_due: c.data, company_owner: b.error ? [] : b.data };
    }
    CMP.list = d.company || []; CMP.dues = d.company_due || []; CMP.owners = {};
    if (cmpOwnOK()) (d.company_owner || []).forEach(o => CMP.owners[o.company] = o);
    CMP.state = "ok";
  } catch (x) { CMP.state = "fail"; CMP.err = x.message || String(x); }
  if (/^#\/(companies|papers)/.test(location.hash)) render();
}

/* ---------- helpers ---------- */
const CMP_PAPER_TYPES = ["dtisec", "bir2303", "books", "govclear"];   /* papers that belong to the company, not the shop */
const cmpDays = d => d ? Math.round((new Date(d + "T00:00:00") - new Date(today() + "T00:00:00")) / 864e5) : null;
const cmpDate = d => d ? new Date(d + "T00:00:00").toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" }) : "";
const cmpKind = c => c.kind === "sole_prop" ? "Sole proprietor" : "Corporation";
const cmpOf = loc => CMP.list.find(c => (c.places || []).includes(loc));
const cmpArr = v => Array.isArray(v) ? v : [];
const cmpTagLoc = c => typeof papTag === "function" ? papTag(c) : `<span class="ptag">${esc(c)}</span>`;
function cmpDueState(x) {   /* done | open | overdue | soon | nodate */
  if (x.done_on) return "done";
  const n = cmpDays(x.due); if (n == null) return "nodate";
  return n < 0 ? "overdue" : n <= 30 ? "soon" : "open";
}
const cmpDueChip = x => { const s = cmpDueState(x), n = cmpDays(x.due);
  return ({ done: chip("ok", "Filed " + cmpDate(x.done_on)), overdue: chip("bad", `${-n} d overdue`), soon: chip("warn", `in ${n} d`), open: `<span class="small">${cmpDate(x.due)}</span>`, nodate: `<span class="cn-silent">date to confirm</span>` })[s]; };
const CMP_RANK = { overdue: 0, soon: 1, open: 2, nodate: 3, done: 4 };
const cmpDueSort = (a, b) => CMP_RANK[cmpDueState(a)] - CMP_RANK[cmpDueState(b)] || String(a.due || "9").localeCompare(String(b.due || "9"));
const CMP_ROLE_ORDER = ["chairman", "president", "treasurer", "corporate secretary", "secretary", "director", "incorporator"];
const cmpRoleRank = r => { const s = String(r || "").toLowerCase(); const i = CMP_ROLE_ORDER.findIndex(x => s.includes(x)); return i < 0 ? 99 : i; };
function cmpPapers(c) {   /* the company's registration papers, from Papers */
  if (typeof PAP === "undefined" || PAP.state !== "ok") return null;
  return PAP.papers.filter(p => (c.places || []).includes(p.location) && CMP_PAPER_TYPES.includes(p.type) && !p.not_needed)
    .sort((a, b) => CMP_PAPER_TYPES.indexOf(a.type) - CMP_PAPER_TYPES.indexOf(b.type));
}
const cmpTile = (lab, val, sub, cls = "") => `<div class="card kt"><div class="lab">${lab}</div><div class="val num ${cls}">${val}</div><div class="trend">${sub}</div></div>`;

/* ---------- the overview ---------- */
function viewCompanies(code) {
  if (!cmpOK()) return shell("Companies", "", `<div class="alert info">For the office and the owners.</div>`, { back: "#/today" });
  cmpLoad(); if (typeof papLoad === "function") papLoad();
  if (CMP.state !== "ok") return shell("Companies", "who runs each place, and what it must file", CMP.state === "fail" ? `<div class="alert bad">Could not load: ${esc(CMP.err)} <button class="btn sm" onclick="cmpLoad(true)">Try again</button></div>` : `<section class="card mut small">Loading…</section>`, { back: "#/papers" });
  if (code) return viewCompany(code);
  const corps = CMP.list.filter(c => c.kind !== "sole_prop"), soles = CMP.list.filter(c => c.kind === "sole_prop");
  const open = CMP.dues.filter(x => !x.done_on).sort(cmpDueSort), over = open.filter(x => cmpDueState(x) === "overdue");
  const next = open.filter(x => ["soon", "open"].includes(cmpDueState(x)))[0];
  const covered = new Set(CMP.list.flatMap(c => c.places || []));
  const places = typeof papLocs === "function" && PAP.state === "ok" ? papLocs() : [];
  const bare = places.filter(l => !covered.has(l.code) && l.kind === "store");
  const name = code => (CMP.list.find(c => c.code === code) || {}).name || code;

  /* v0.43 (preview, 3 Dec): every line names its company (five "Annual income tax return" lines looked the same), the date shows once,
     and what is more than 120 days away folds under "Later" */
  const dueRow = x => { const s = cmpDueState(x), n = cmpDays(x.due);
    const when = s === "overdue" ? chip("bad", `${-n} d overdue`) : s === "soon" ? chip("warn", `in ${n} d`) : s === "nodate" ? `<span class="cn-silent">date to confirm</span>` : `<span class="tiny mut">in ${n > 60 ? Math.round(n / 30.4) + " months" : n + " d"}</span>`;
    return `<tr onclick="go('#/companies/${x.company}')" tabindex="0" onkeydown="if(event.key==='Enter')go('#/companies/${x.company}')">
      <td class="nm" style="white-space:normal">${esc(x.label)}<div class="tiny mut cm-co">${esc(name(x.company))}</div></td>
      <td class="n num">${x.due ? cmpDate(x.due) : "—"}</td><td class="n">${when}</td></tr>`; };
  const nowList = open.filter(x => cmpDueState(x) !== "open" || cmpDays(x.due) <= 120), later = open.filter(x => !nowList.includes(x));
  const dues = open.length ? `<section class="card"><h2>To file</h2><div class="itwrap"><table class="itbl ptbl"><tbody>${nowList.map(dueRow).join("")}</tbody></table></div>
      ${later.length ? `<details class="cm-later"><summary class="small">Later <span class="tiny mut">${later.length}, the next on ${cmpDate(later[0].due)}</span></summary><div class="itwrap"><table class="itbl ptbl"><tbody>${later.map(dueRow).join("")}</tbody></table></div></details>` : ""}
      <div class="tiny mut" style="margin-top:8px">Open a company to mark a filing done and keep the stamped copy.</div></section>` : "";

  const card = c => { const offs = cmpArr(c.officers).slice().sort((a, b) => cmpRoleRank(a.role) - cmpRoleRank(b.role));
    const pres = offs.find(o => /president/i.test(o.role || "")), flags = cmpArr(c.flags).length;
    const cd = CMP.dues.filter(x => x.company === c.code && !x.done_on).sort(cmpDueSort)[0];
    return `<button class="card tap cm-card" onclick="go('#/companies/${c.code}')">
      <div class="cm-top"><b>${esc(c.name)}</b>${flags ? chip("warn", `${flags} to check`) : ""}</div>
      <div class="tiny mut">${esc(cmpKind(c))}${c.reg_no ? ` · ${esc(c.reg_body || "")} ${esc(c.reg_no)}` : ""}${c.tin ? ` · TIN ${esc(c.tin)}` : ""}</div>
      <div class="ptags" style="margin-top:6px">${(c.places || []).map(cmpTagLoc).join("") || `<span class="tiny mut">no place linked</span>`}</div>
      <div class="small" style="margin-top:6px">${c.kind === "sole_prop" ? esc(c.owner_name || "") : pres ? `${esc(pres.name)} <span class="tiny mut">· President</span>` : `<span class="tiny mut">officers not on file</span>`}</div>
      ${cd ? `<div class="tiny" style="margin-top:6px">${esc(cd.label)} · ${cmpDueChip(cd)}</div>` : ""}</button>`; };

  return shell("Companies", "who runs each place, and what it must file", `
    <div class="grid2">${cmpTile("Companies", CMP.list.length, `${corps.length} corporations · ${soles.length} sole proprietors`)}
      ${cmpTile("Overdue", over.length, over.length ? "filings past their date" : "nothing overdue", over.length ? "band-bad" : "")}
      ${cmpTile("Next filing", next ? cmpDate(next.due) : "—", next ? esc(next.label) + " · " + esc(name(next.company)) : "nothing dated")}
      ${cmpTile("Stores without a company", bare.length, bare.length ? bare.map(l => esc(PAP_SHORT[l.code] || l.code)).join(", ") : "every store is covered")}</div>
    ${dues}
    ${corps.length ? `<h2 class="cm-h">Corporations</h2><div class="cm-grid">${corps.map(card).join("")}</div>` : ""}
    ${soles.length ? `<h2 class="cm-h">Sole proprietors</h2><div class="cm-grid">${soles.map(card).join("")}</div>` : ""}
    ${bare.length ? `<section class="card"><div class="small">No company or owner on file yet for ${bare.map(l => cmpTagLoc(l.code)).join(" ")}.</div><div class="tiny mut" style="margin-top:4px">Their DTI or SEC papers have not come in.</div></section>` : ""}`, { back: "#/papers" });
}

/* ---------- one company ---------- */
function viewCompany(code) {
  const c = CMP.list.find(x => x.code === code); if (!c) return shell("Companies", "", `<div class="alert info">No such company.</div>`, { back: "#/companies" });
  const fact = (lab, val) => val ? `<tr><td style="font-weight:500;color:var(--mut);width:34%">${lab}</td><td style="white-space:normal">${val}</td></tr>` : "";
  const facts = `<table class="itbl"><tbody>
    ${fact(c.reg_body === "DTI" ? "DTI business name" : "SEC registration", [esc(c.reg_no || "—"), c.reg_date ? `<span class="tiny mut">${cmpDate(c.reg_date)}</span>` : ""].join(" "))}
    ${fact("Owner", esc(c.owner_name || ""))}${fact("TIN", esc(c.tin || ""))}${fact("BIR", [c.rdo ? "RDO " + esc(c.rdo) : "", c.bir_ocn ? "OCN " + esc(c.bir_ocn) : "", c.bir_reg_date ? cmpDate(c.bir_reg_date) : ""].filter(Boolean).join(" · "))}
    ${fact("Tax types", cmpArr(c.tax_types).map(esc).join(", "))}${fact("Fiscal year ends", esc(c.fiscal_year_end || ""))}${fact("Annual meeting", esc(c.annual_meeting || ""))}
    ${fact("Address", esc(c.address || ""))}${fact("Purpose", esc(c.purpose || ""))}${fact("Places", (c.places || []).map(cmpTagLoc).join(" "))}${fact("Note", esc(c.note || ""))}</tbody></table>`;

  const flags = cmpArr(c.flags);
  const watch = flags.length ? `<section class="card"><h2>Watch out</h2><ul class="cm-flags">${flags.map(f => `<li>${esc(f.text || f)}${f.page ? ` <span class="tiny mut">p. ${esc(String(f.page))}</span>` : ""}</li>`).join("")}</ul></section>` : "";

  const dues = CMP.dues.filter(x => x.company === code).sort(cmpDueSort);
  const dueRows = dues.map(x => `<tr onclick="cmpDue('${x.id}')" tabindex="0" onkeydown="if(event.key==='Enter')cmpDue('${x.id}')">
      <td class="nm" style="white-space:normal">${esc(x.label)}${x.note ? `<div class="sub2" style="white-space:normal;max-width:none">${esc(x.note)}</div>` : ""}</td>
      <td class="n">${cmpDueChip(x)}${x.file_name ? `<div class="tiny mut">stamped copy kept</div>` : ""}</td><td class="n mut" style="width:24px">›</td></tr>`).join("");
  const filings = `<section class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Filings</h2><button class="btn sm" onclick="cmpDue('new')">Add</button></div>
    <div class="itwrap" style="margin-top:8px">${dues.length ? `<table class="itbl"><tbody>${dueRows}</tbody></table>` : `<div class="mut small">Nothing listed yet.</div>`}</div></section>`;

  const offs = cmpArr(c.officers).slice().sort((a, b) => cmpRoleRank(a.role) - cmpRoleRank(b.role));
  const officers = c.kind === "sole_prop" ? "" : `<section class="card"><h2>Directors and officers</h2>${offs.length ? `<div class="itwrap"><table class="itbl"><thead><tr><th>Name</th><th>Role</th><th class="h1">Nationality</th></tr></thead><tbody>
    ${offs.map(o => `<tr><td class="nm">${esc(o.name)}</td><td style="white-space:normal">${esc(o.role || "—")}</td><td class="h1 mut">${esc(o.nationality || "—")}</td></tr>`).join("")}</tbody></table></div>` : `<div class="mut small">Not on file: they come with the GIS.</div>`}</section>`;

  const own = CMP.owners[code];
  const owners = c.kind === "sole_prop" || !cmpOwnOK() ? "" : `<section class="card"><h2>Owners</h2>${own && cmpArr(own.shareholders).length ? `
    <div class="itwrap"><table class="itbl"><thead><tr><th>Shareholder</th><th class="n">Shares</th><th class="n h1">Subscribed</th><th class="n h1">Paid</th><th style="width:34%">Share</th></tr></thead><tbody>
    ${cmpArr(own.shareholders).map(s => `<tr><td class="nm">${esc(s.name)}<div class="sub2">${esc(s.nationality || "")}</div></td><td class="n num">${s.shares != null ? fmt(+s.shares) : "—"}</td>
      <td class="n num h1">${s.subscribed != null ? peso(+s.subscribed) : "—"}</td><td class="n num h1">${s.paid != null ? peso(+s.paid) : "—"}</td>
      <td>${s.pct != null ? `<div class="cm-pct"><i style="width:${Math.min(100, +s.pct)}%"></i></div><span class="tiny num">${(+s.pct).toFixed(+s.pct % 1 ? 1 : 0)}%</span>` : "—"}</td></tr>`).join("")}</tbody></table></div>
    ${own.capital && Object.keys(own.capital).length ? `<div class="tiny mut" style="margin-top:8px">${["authorized", "subscribed", "paid_up"].filter(k => own.capital[k] != null).map(k => `${{ authorized: "Authorized", subscribed: "Subscribed", paid_up: "Paid up" }[k]} ${peso(+own.capital[k])}`).join(" · ")}${own.capital.par != null ? ` · par ${peso(+own.capital.par)} a share` : ""}</div>` : ""}
    ${own.note ? `<div class="tiny mut" style="margin-top:4px">${esc(own.note)}</div>` : ""}` : `<div class="mut small">Not on file.</div>`}</section>`;

  const ps = cmpPapers(c), tName = t => ((typeof PAP !== "undefined" && PAP.types.find(x => x.code === t)) || {}).name || t;
  const papers = `<section class="card"><h2>Registration papers</h2>${ps == null ? `<div class="mut small">Loading…</div>` : ps.length ? `<div class="itwrap"><table class="itbl"><tbody>
    ${ps.map(p => `<tr onclick="${p.file_path ? `papView('${p.id}')` : `go('#/papers/${p.location}')`}"><td class="nm" style="white-space:normal">${esc(tName(p.type))}<div class="sub2" style="white-space:normal;max-width:none">${esc(p.label || "")}</div></td>
      <td>${typeof papChip === "function" ? papChip(papRowState(p)) : ""}</td><td class="n tiny mut">${p.file_path ? "Open ›" : "no file"}</td></tr>`).join("")}</tbody></table></div>` : `<div class="mut small">None in Papers yet.</div>`}
    <div class="tiny mut" style="margin-top:8px">Kept in Papers under ${(c.places || []).map(x => esc(PAP_SHORT[x] || x)).join(", ") || "its place"}: DTI / SEC, BIR 2303, books, government clearances.</div></section>`;

  const pages = cmpArr(c.pages);
  const scan = pages.length ? `<section class="card"><details><summary class="small" style="cursor:pointer"><b>What is in the scans</b> <span class="tiny mut">${pages.length} pages</span></summary>
    <div class="itwrap" style="margin-top:8px"><table class="itbl"><tbody>${pages.map(p => `<tr><td class="n num mut" style="width:48px">${esc(String(p.page || ""))}</td><td style="white-space:normal">${esc(p.what || "")}${p.file ? ` <span class="tiny mut">${esc(p.file)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div></details></section>` : "";

  return shell(esc(c.name), `${esc(cmpKind(c))}${c.reg_no ? " · " + esc(c.reg_body || "") + " " + esc(c.reg_no) : ""}`, `
    <section class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Registration</h2><button class="btn sm" onclick="cmpEdit()">Edit</button></div><div class="itwrap" style="margin-top:8px">${facts}</div></section>
    ${watch}${filings}${officers}${owners}${papers}${scan}
    ${cmpSheetHTML(code)}`, { back: "#/companies" });
}

/* ---------- sheets: the facts, one filing ---------- */
function cmpEdit() { cmpSheet = { kind: "facts" }; render(); }
function cmpDue(id) { cmpSheet = { kind: "due", id }; render(); }
function cmpSheetHTML(code) {
  if (!cmpSheet) return "";
  const c = CMP.list.find(x => x.code === code) || {};
  const close = `<button class="btn ghost" onclick="cmpSheet=null;render()">Close</button>`;
  const inp = (id, lab, val, type = "text") => `<div class="field"><label for="${id}">${lab}</label><input class="in" id="${id}" type="${type}" value="${esc(val == null ? "" : val)}"></div>`;
  let body;
  if (cmpSheet.kind === "facts") {
    body = `<h2>${esc(c.name)}</h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">${inp("cm-reg", c.reg_body === "DTI" ? "DTI number" : "SEC number", c.reg_no)}${inp("cm-regd", "Registered", c.reg_date, "date")}
      ${inp("cm-tin", "TIN", c.tin)}${inp("cm-rdo", "RDO", c.rdo)}${inp("cm-ocn", "BIR OCN", c.bir_ocn)}${inp("cm-bird", "BIR registered", c.bir_reg_date, "date")}
      ${inp("cm-fy", "Fiscal year ends", c.fiscal_year_end)}${inp("cm-am", "Annual meeting", c.annual_meeting)}</div>
      ${inp("cm-tax", "Tax types (comma between)", cmpArr(c.tax_types).join(", "))}${inp("cm-ad", "Address", c.address)}${inp("cm-note", "Note", c.note)}
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" style="flex:1" onclick="cmpSaveFacts('${code}')" ${cmpBusy ? "disabled" : ""}>${cmpBusy ? "Saving…" : "Save"}</button>${close}</div>`;
  } else {
    const x = cmpSheet.id === "new" ? { kind: "other" } : CMP.dues.find(d => d.id === cmpSheet.id) || {};
    body = `<h2>${x.id ? esc(x.label) : "Add a filing"}</h2><div class="tiny mut" style="margin-bottom:10px">${esc(c.name)}</div>
      ${inp("cd-lab", "What", x.label)}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">${inp("cd-due", "Due", x.due, "date")}${inp("cd-done", "Filed on", x.done_on, "date")}</div>
      <div class="field"><label for="cd-file">Stamped copy (photo or PDF)</label>${x.file_name ? `<div class="small" style="margin-bottom:6px"><button class="btn sm" onclick="cmpViewDue('${x.id}')">Open ${esc(x.file_name)}</button></div>` : ""}<input class="in" id="cd-file" type="file" accept="image/*,application/pdf"></div>
      ${inp("cd-note", "Note", x.note)}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn primary" style="flex:1" onclick="cmpSaveDue('${code}','${x.id || ""}')" ${cmpBusy ? "disabled" : ""}>${cmpBusy ? "Saving…" : "Save"}</button>${x.id ? `<button class="btn ghost" onclick="cmpDeleteDue('${x.id}')">Remove</button>` : ""}${close}</div>`;
  }
  return `<div class="sheet-bg" onclick="if(event.target===this){cmpSheet=null;render()}"><div class="sheet" style="max-height:90vh;overflow:auto">${body}</div></div>`;
}
const cmpV = id => { const e = document.getElementById(id); return e ? e.value.trim() : ""; };
async function cmpSaveFacts(code) {
  const rec = { reg_no: cmpV("cm-reg") || null, reg_date: cmpV("cm-regd") || null, tin: cmpV("cm-tin") || null, rdo: cmpV("cm-rdo") || null, bir_ocn: cmpV("cm-ocn") || null,
    bir_reg_date: cmpV("cm-bird") || null, fiscal_year_end: cmpV("cm-fy") || null, annual_meeting: cmpV("cm-am") || null,
    tax_types: cmpV("cm-tax").split(",").map(s => s.trim()).filter(Boolean), address: cmpV("cm-ad") || null, note: cmpV("cm-note") || null,
    updated: new Date().toISOString(), by_email: window.DB_USER || null };
  cmpBusy = true; render();
  const r = cmpDev() ? { data: Object.assign({}, CMP.list.find(x => x.code === code), rec) } : await sb.from("company").update(rec).eq("code", code).select().single();
  cmpBusy = false;
  if (r.error) { toast("Not saved: " + r.error.message); return render(); }
  CMP.list = CMP.list.map(x => x.code === code ? r.data : x); cmpSheet = null; toast("Saved."); render();
}
async function cmpSaveDue(code, id) {
  const el = document.getElementById("cd-file"), file = el && el.files && el.files[0];
  const rec = { company: code, label: cmpV("cd-lab"), due: cmpV("cd-due") || null, done_on: cmpV("cd-done") || null, note: cmpV("cd-note") || null, updated: new Date().toISOString(), by_email: window.DB_USER || null };
  if (!rec.label) return toast("Say what has to be filed.");
  if (!id) rec.kind = "other";
  if (file && file.size > 15e6) return toast("The file is too big (15 MB at most).");
  cmpBusy = true; render();
  if (file) {
    const path = `CO/${code}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    if (!cmpDev()) { const up = await sb.storage.from("papers").upload(path, file, { contentType: file.type || undefined }); if (up.error) { cmpBusy = false; toast("Upload failed: " + up.error.message); return render(); } }
    rec.file_path = path; rec.file_name = file.name;
  }
  const r = cmpDev() ? { data: Object.assign({ id: id || "dev-" + Date.now() }, CMP.dues.find(d => d.id === id) || {}, rec) }
    : id ? await sb.from("company_due").update(rec).eq("id", id).select().single() : await sb.from("company_due").insert(rec).select().single();
  cmpBusy = false;
  if (r.error) { toast("Not saved: " + r.error.message); return render(); }
  CMP.dues = [r.data].concat(CMP.dues.filter(d => d.id !== r.data.id)); cmpSheet = null; toast(file ? "Saved with the file." : "Saved."); render();
}
async function cmpDeleteDue(id) {
  if (!confirm("Remove this filing? A stamped copy stays in storage.")) return;
  if (!cmpDev()) { const r = await sb.from("company_due").delete().eq("id", id); if (r.error) return toast("Not removed: " + r.error.message); }
  CMP.dues = CMP.dues.filter(d => d.id !== id); cmpSheet = null; render();
}
async function cmpViewDue(id) {
  const x = CMP.dues.find(d => d.id === id); if (!x || !x.file_path) return;
  if (cmpDev()) return toast("Files open on the live app only.");
  const w = window.open("", "_blank");
  const r = await sb.storage.from("papers").createSignedUrl(x.file_path, 300);
  if (r.error) { if (w) w.close(); return toast("Could not open: " + r.error.message); }
  if (w) w.location = r.data.signedUrl; else location.href = r.data.signedUrl;
}

/* ---------- in Papers: the company behind a place, and a way in ---------- */
function cmpPlaceFact(loc) {   /* one line for a place's facts table */
  if (!cmpOK()) return ""; cmpLoad();
  if (CMP.state !== "ok") return "";
  const c = cmpOf(loc);
  return `<tr><td style="font-weight:500;color:var(--mut);width:34%">Company</td><td style="white-space:normal">${c ? `<a href="#/companies/${c.code}">${esc(c.name)}</a> <span class="tiny mut">${c.kind === "sole_prop" ? "sole proprietor, " + esc(c.owner_name || "") : esc([c.reg_body, c.reg_no].filter(Boolean).join(" "))}</span>` : `<span class="tiny mut">not on file</span>`}</td></tr>`;
}
function cmpPapersCard() {   /* on the Papers overview */
  if (!cmpOK()) return ""; cmpLoad();
  if (CMP.state !== "ok" || !CMP.list.length) return "";
  const open = CMP.dues.filter(x => !x.done_on), over = open.filter(x => cmpDueState(x) === "overdue").length;
  return `<section class="card tap" onclick="go('#/companies')"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Companies</h2>${over ? chip("bad", `${over} overdue`) : open.length ? chip("warn", `${open.length} to file`) : ""}</div>
    <div class="small" style="margin-top:6px">${CMP.list.map(c => esc(c.name)).join(" · ")}</div>
    <div class="tiny mut" style="margin-top:6px">SEC and DTI registrations, BIR, officers and owners, GIS and other filings ›</div></section>`;
}
