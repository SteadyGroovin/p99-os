/* papers-v2.js — Papers: every place's facts and its permits checklist (v0.23.0, 2026-11-16, migration 036; overview redrawn v0.41.0, 2026-12-02).
   Stefan, 15 Nov: "we want the operating system to … exactly know how much the rent is, the square meters, the address, the renewal date,
   if the fire permit is uploaded … pretty much a checklist." One page per place (the five stores, Head Office, D'Mall Storage).
   Data: location, site_fact (address, m², landlord, lease, renewal), site_rent (rent, deposit; not for the officer, 042), paper_type (the checklist), paper (one row per
   uploaded paper, with issue and expiry date; "many" types hold one row per staff member or extinguisher). Files: bucket 'papers', private.
   Who: owners, the office (admin, finance) and the admin officer. Online only: every save goes straight to the database. */

const PAP = { state: "idle", locs: [], facts: {}, rent: {}, types: [], papers: [], assets: [], err: "" };
let papSheet = null, papBusy = false;
const papDev = () => typeof sb === "undefined" || (window.OS_LOADED && window.OS_LOADED.dev);
const papOK = () => ["master", "admin", "finance", "officer"].includes(window.DB_ROLE) || !window.DB_ROLE;
const papRentOK = () => !window.DB_ROLE || ["master", "admin", "finance"].includes(window.DB_ROLE);   /* v0.23.3 (migration 042, Stefan: rent not for Hannah): rent, deposit and rent notes live in site_rent, which the officer cannot read */
const papRent = loc => PAP.rent[loc] || {};

async function papLoad(force) {
  if (PAP.state === "loading" || (["ok", "fail"].includes(PAP.state) && !force)) return;   /* a failed load waits for "Try again", never loops */
  PAP.state = "loading";
  try {
    if (papDev()) { const d = await fetch("dev-papers.json").then(r => r.json()); Object.assign(PAP, { locs: d.location, types: d.paper_type, papers: d.paper || [] }); PAP.facts = {}; (d.site_fact || []).forEach(f => PAP.facts[f.location] = f); PAP.rent = {}; if (papRentOK()) (d.site_rent || []).forEach(x => PAP.rent[x.location] = x); PAP.assets = d.asset || []; }
    else {
      const [a, b, c, e] = await Promise.all([sb.from("location").select("code,name,kind,active,sort").eq("active", true).order("sort"), sb.from("site_fact").select("*"),
        sb.from("paper_type").select("*").eq("active", true).order("sort"), sb.from("paper").select("*").order("created", { ascending: false })]);
      const bad = [a, b, c, e].find(x => x.error); if (bad) throw bad.error;
      PAP.locs = a.data; PAP.facts = {}; b.data.forEach(f => PAP.facts[f.location] = f); PAP.types = c.data; PAP.papers = e.data;
      PAP.rent = {}; if (papRentOK()) { const rr = await sb.from("site_rent").select("*"); if (!rr.error) rr.data.forEach(x => PAP.rent[x.location] = x); }
      const aa = await sb.from("asset").select("*").order("name"); PAP.assets = aa.error ? [] : aa.data;   /* v0.25 (migration 048) */
    }
    PAP.state = "ok";
  } catch (x) { PAP.state = "fail"; PAP.err = x.message || String(x); }
  if (/^#\/(papers|companies)/.test(location.hash)) render();   /* v0.43: Companies lists the registration papers too */
}

/* ---------- status ---------- */
const PAP_ORDER = ["P99", "MCC", "DC", "STO", "MCBC", "BK", "DH", "OK", "SP"];   /* places in one building sit together (037) */
/* v0.42.1 (Stefan, 2 Dec: "storage belongs to DC, so it has no single row or column"): D'Mall Storage is part of Dragon Crepe in Papers; it stays a stock location everywhere else */
const PAP_PART = { DC: ["STO"] };
const papPartOf = c => Object.keys(PAP_PART).find(k => PAP_PART[k].includes(c));
const papLocs = () => PAP.locs.filter(l => ["store", "office"].includes(l.kind) && !papPartOf(l.code)).sort((a, b) => (PAP_ORDER.indexOf(a.code) + 99) % 99 - (PAP_ORDER.indexOf(b.code) + 99) % 99);
const papLocName = c => ((PAP.locs.find(l => l.code === c) || {}).name) || c;
const papDays = d => d ? Math.round((new Date(d + "T00:00:00") - new Date(today() + "T00:00:00")) / 864e5) : null;
const papDate = d => d ? new Date(d + "T00:00:00").toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" }) : "";
function papRowState(p) {   /* one uploaded paper */
  if (!p.file_path) return "missing";
  const n = papDays(p.expires); if (n == null) return "ok";
  return n < 0 ? "expired" : n <= 30 ? "d30" : n <= 60 ? "d60" : "ok";
}
const PAP_RANK = { expired: 0, missing: 1, d30: 2, d60: 3, ok: 4, skip: 5 };
/* v0.43 (migration 069; Stefan, 3 Dec: "the water test is part of the sanitary permit … the fire extinguishers another part of the fire safety.
   The signage permit, pest control, LPG check, and electrical check are more like internal, good-to-have"): a paper can be part of another
   (paper_type.parent, shown under it) and our own checks (grp 'internal') are shown apart and never count as missing. */
const papReq = t => t.grp !== "internal";
function papTypes() {   /* the checklist in order: each required paper with its parts under it, then the internal checks */
  const by = (a, b) => (a.sort || 0) - (b.sort || 0), out = [];
  const kids = c => PAP.types.filter(t => t.parent === c).sort(by);
  PAP.types.filter(t => papReq(t) && !(t.parent && PAP.types.some(x => x.code === t.parent))).sort(by).forEach(t => { out.push(t); kids(t.code).forEach(k => out.push(k)); });
  PAP.types.filter(t => !papReq(t) && !out.includes(t)).sort(by).forEach(t => out.push(t));
  return out;
}
const papParentName = t => t.parent ? ((PAP.types.find(x => x.code === t.parent) || {}).name || t.parent) : "";
function papState(loc, t) {   /* one line of a place's checklist */
  const rows = PAP.papers.filter(p => p.location === loc && p.type === t.code);
  if (rows.some(p => p.not_needed)) return { s: "skip", rows: [] };
  const live = rows.filter(p => !p.not_needed);
  const kind = (PAP.locs.find(l => l.code === loc) || {}).kind;
  if (!live.length) return { s: t.stores_only && kind !== "store" ? "skip" : "missing", rows: [], auto: t.stores_only && kind !== "store" };
  if (t.many) { const s = live.map(papRowState).sort((a, b) => PAP_RANK[a] - PAP_RANK[b])[0]; return { s, rows: live, next: live.map(p => p.expires).filter(Boolean).sort()[0] }; }
  const cur = live.slice().sort((a, b) => String(b.issued || b.created).localeCompare(String(a.issued || a.created)))[0];
  return { s: papRowState(cur), rows: [cur], next: cur.expires };
}
const papChip = s => ({ expired: chip("bad", "Expired"), missing: chip("bad", "Missing"), d30: chip("warn", "Within 30 days"), d60: chip("warn", "Within 60 days"), ok: chip("ok", "Uploaded"), skip: `<span class="tiny mut">Not needed</span>` })[s];
function papSummary(loc) {
  const out = { missing: 0, soon: 0, expired: 0, total: 0, next: null };
  PAP.types.filter(papReq).forEach(t => { const x = papState(loc, t); if (x.s === "skip") return; out.total++;
    if (x.s === "missing") out.missing++; else if (x.s === "expired") out.expired++; else if (x.s === "d30" || x.s === "d60") out.soon++;
    if (x.next && (!out.next || x.next < out.next)) out.next = x.next; });
  const f = PAP.facts[loc] || {}; [f.lease_end, f.renewal_day].filter(Boolean).forEach(d => { if (!out.next || d < out.next) out.next = d; });
  return out;
}
const papMates = loc => { const b = (PAP.facts[loc] || {}).building; const m = b ? Object.values(PAP.facts).filter(f => f.building === b && f.location !== loc).map(f => papLocName(f.location)) : []; return m.length ? `<div class="tiny mut">with ${m.map(esc).join(", ")} · rent kept apart</div>` : ""; };
const papPeso = v => v == null || v === "" ? "—" : peso(+v);

/* ---------- the overview ----------
   v0.41.0 (2 Dec 2026, Stefan: "a little bit overwhelming … maybe color-code the different branches"): every place has its own colour
   (a dot beside its name everywhere on this page); "Coming up" groups the same paper on the same date into one line (four barangay
   clearances → one) and splits overdue from due soon; a grid shows every paper against every place at a glance; the places table
   shows a bar of how much is on file instead of a red count. Missing is a hollow ring, not red: red is kept for what has expired. */
const PAP_COL = { P99: "#C026D3", MCC: "#8B5CFF", DC: "#2E6BFF", STO: "#94A3B8", MCBC: "#06B6D4", BK: "#B8662E", DH: "#4F46E5", OK: "#6B4226", SP: "#475569" };
const PAP_SHORT = { P99: "P99", MCC: "MCC", DC: "DC", STO: "Storage", MCBC: "MCBC", BK: "BK", DH: "Döner", OK: "O KOKO", SP: "Steampunk" };
const papCol = c => PAP_COL[c] || "var(--n400)";
const papTag = (c, full) => `<button class="ptag" style="--pc:${papCol(c)}" onclick="event.stopPropagation();go('#/papers/${c}')"><i></i>${esc(full ? papLocName(c) : PAP_SHORT[c] || c)}</button>`;
const papAgo = n => n < -60 ? `${Math.round(-n / 30.4)} mo ago` : `${-n} d ago`;
function papCell(loc, t) {   /* one dot of the grid */
  const x = papState(loc, t), opt = !papReq(t) && x.s === "missing";
  const cls = opt ? "opt" : { ok: "ok", d30: "warn", d60: "warn", expired: "bad", missing: "miss", skip: "skip" }[x.s];
  const what = opt ? "not done (internal check)" : { ok: "on file", d30: "expires within 30 days", d60: "expires within 60 days", expired: "expired", missing: "missing", skip: "not needed" }[x.s];
  return `<td class="pm"><button class="pm-c ${cls}" title="${esc(papLocName(loc))} · ${esc(t.name)}: ${what}" aria-label="${esc(papLocName(loc))}, ${esc(t.name)}: ${what}" onclick="papGo('${loc}','${t.code}')"></button></td>`;
}
function papGo(loc, type) { papSheet = { kind: "paper", loc, type, edit: null }; go("#/papers/" + loc); }
function viewPapers(loc) {
  if (!papOK()) return shell("Papers", "", `<div class="alert info">For the office and the owners.</div>`, { back: "#/today" });
  papLoad();
  if (PAP.state !== "ok") return shell("Papers", "permits, lease and rent per place", PAP.state === "fail" ? `<div class="alert bad">Could not load: ${esc(PAP.err)} <button class="btn sm" onclick="papLoad(true)">Try again</button></div>` : `<section class="card mut small">Loading…</section>`);
  if (loc) return viewPaperPlace(loc);
  const locs = papLocs(), sums = locs.map(l => [l, papSummary(l.code), PAP.facts[l.code] || {}]);
  const tot = sums.reduce((a, [, s]) => ({ missing: a.missing + s.missing, soon: a.soon + s.soon, expired: a.expired + s.expired, total: a.total + s.total }), { missing: 0, soon: 0, expired: 0, total: 0 });
  const have = tot.total - tot.missing - tot.expired;
  const rentOK = papRentOK(), rents = locs.filter(l => papRent(l.code).rent_month != null), rentSum = rents.reduce((a, l) => a + +papRent(l.code).rent_month, 0);
  const leases = sums.filter(([, , f]) => f.lease_end && papDays(f.lease_end) <= 90).length;
  const tile = (lab, val, sub, cls = "") => `<div class="card kt"><div class="lab">${lab}</div><div class="val num ${cls}">${val}</div><div class="trend">${sub}</div></div>`;

  /* coming up: one line per paper and date, the places as coloured tags */
  const items = [];
  locs.forEach(l => PAP.types.forEach(t => { const x = papState(l.code, t);
    if (["expired", "d30", "d60"].includes(x.s)) x.rows.filter(p => ["expired", "d30", "d60"].includes(papRowState(p))).forEach(p => items.push({ d: p.expires, name: t.name, label: p.label, loc: l.code })); }));
  locs.forEach(l => { const f = PAP.facts[l.code] || {}; [["Lease ends", f.lease_end], ["Lease renewal", f.renewal_day]].forEach(([lab, d]) => {
    const n = papDays(d); if (!d || n > 90) return;
    if (lab === "Lease ends" && PAP.papers.some(p => p.location === l.code && p.type === "lease" && p.expires === d)) return;   /* the lease paper already says it */
    items.push({ d, name: lab, loc: l.code }); }); });
  PAP.assets.filter(a => a.next_check && a.condition !== "gone" && papDays(a.next_check) <= 60).forEach(a => { if (locs.some(x => x.code === a.location)) items.push({ d: a.next_check, name: a.name + " · " + (a.check_what || "check"), loc: a.location }); });
  const groups = {}; items.forEach(i => { const k = i.name + "|" + i.d; (groups[k] = groups[k] || { d: i.d, name: i.name, labels: [], locs: [] }); groups[k].locs.push(i.loc); if (i.label) groups[k].labels.push(i.label); });
  const G = Object.values(groups).sort((a, b) => a.d.localeCompare(b.d));
  const over = G.filter(g => papDays(g.d) < 0), soon = G.filter(g => papDays(g.d) >= 0);
  const gRow = g => { const n = papDays(g.d), one = g.locs.length === 1;
    return `<tr ${one ? `onclick="go('#/papers/${g.locs[0]}')"` : ""} class="${one ? "" : "nohover"}"><td class="nm" style="white-space:normal">${esc(g.name)}${one && g.labels[0] ? ` <small>${esc(g.labels[0])}</small>` : ""}
      <div class="ptags">${g.locs.map(c => papTag(c, one)).join("")}</div></td><td class="n h1 mut">${papDate(g.d)}</td><td class="n">${n < 0 ? chip("bad", papAgo(n)) : chip("warn", `in ${n} d`)}</td></tr>`; };
  const sub = (lab, n, cls) => `<tr class="psub"><td colspan="3"><span class="psub-l ${cls}">${lab}</span> <span class="tiny mut">${n}</span></td></tr>`;
  const coming = G.length ? `<section class="card"><h2>Coming up</h2><div class="itwrap"><table class="itbl ptbl"><tbody>
      ${over.length ? sub("Overdue", over.length, "bad") + over.map(gRow).join("") : ""}${soon.length ? sub("Next 60 days", soon.length, "warn") + soon.map(gRow).join("") : ""}</tbody></table></div></section>` : "";

  /* the grid: every paper against every place */
  const grid = `<section class="card"><h2>Who has what</h2><div class="itwrap"><table class="pmx"><thead><tr><th></th>${locs.map(l => `<th><button class="pm-h" style="--pc:${papCol(l.code)}" onclick="go('#/papers/${l.code}')" title="${esc(l.name)}"><i></i><span>${esc(PAP_SHORT[l.code] || l.code)}</span></button></th>`).join("")}</tr></thead>
      <tbody>${papTypes().map((t, i, all) => `${!papReq(t) && (i === 0 || papReq(all[i - 1])) ? `<tr class="p-grp"><th colspan="${locs.length + 1}">Internal checks · good to have</th></tr>` : ""}<tr><th scope="row" class="${t.parent ? "p-child" : ""}" title="${t.parent ? "part of " + esc(papParentName(t)) : ""}">${t.parent ? `<span class="p-child-l">↳</span>` : ""}${esc(t.name)}</th>${locs.map(l => papCell(l.code, t)).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="pm-key tiny mut"><span><i class="pm-c ok"></i>on file</span><span><i class="pm-c warn"></i>expires within 60 days</span><span><i class="pm-c bad"></i>expired</span><span><i class="pm-c miss"></i>missing</span><span><i class="pm-c opt"></i>internal check not done</span><span><i class="pm-c skip"></i>not needed</span><span>Tap a dot to open the paper.</span></div></section>`;

  /* places: facts and a bar of what is on file */
  const bar = s => { const ok = s.total - s.missing - s.expired - s.soon, w = v => (100 * v / (s.total || 1)).toFixed(1) + "%";
    return `<div class="pbar" title="${ok + s.soon} of ${s.total} on file"><i class="ok" style="width:${w(ok)}"></i><i class="warn" style="width:${w(s.soon)}"></i><i class="bad" style="width:${w(s.expired)}"></i></div><div class="tiny mut num">${ok + s.soon} of ${s.total}${s.expired ? ` · <span class="pbad">${s.expired} expired</span>` : ""}</div>`; };
  const rows = sums.map(([l, s, f]) => `<tr onclick="go('#/papers/${l.code}')" tabindex="0" onkeydown="if(event.key==='Enter')go('#/papers/${l.code}')">
      <td class="nm"><span class="pname" style="--pc:${papCol(l.code)}"><i></i>${esc(l.name)}</span><div class="sub2" style="white-space:normal;max-width:none">${esc([f.building, (PAP_PART[l.code] || []).map(c => "with " + papLocName(c)).join(", ")].filter(Boolean).join(" · "))}</div></td><td class="h1 mut wrapc">${esc(f.address || "—")}</td>
      ${rentOK ? `<td class="n num">${papPeso(papRent(l.code).rent_month)}</td>` : ""}<td class="n num h1">${f.floor_m2 ? fmt(+f.floor_m2) + " m²" : "—"}</td>
      <td class="pbarc">${bar(s)}</td><td class="n h1">${f.lease_end ? papDate(f.lease_end) : "—"}</td><td class="n mut h7" style="width:24px">›</td></tr>`).join("");
  return shell("Papers", "permits, lease and rent per place", `
    <div class="grid2">${tile("On file", `${have}<span class="kt-of"> / ${tot.total}</span>`, `${tot.missing} still missing`)}
      ${tile("Overdue", over.length, soon.length ? `${soon.length} more due within 60 days` : "nothing due within 60 days", over.length ? "band-bad" : "")}
      ${rentOK ? tile("Rent per month", peso(rentSum), `${rents.length} of ${locs.length} places known`) : tile("Leases", leases, "ending within 90 days")}
      ${tile("Places", locs.length, `${new Set(sums.map(([, , f]) => f.building).filter(Boolean)).size} shared buildings`)}</div>
    ${coming}
    ${typeof cmpPapersCard === "function" ? cmpPapersCard() : ""}
    ${grid}
    <section class="card"><h2>Places</h2><div class="itwrap"><table class="itbl"><thead><tr><th>Place</th><th class="h1">Address</th>${rentOK ? `<th class="n">Rent / month</th>` : ""}<th class="n h1">Area</th><th>Papers on file</th><th class="n h1">Lease ends</th><th class="h7"></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="tiny mut" style="margin-top:8px">Rent from the books where the lease is not in yet. Open a place to upload papers and fill in its facts.</div></section>`);
}

/* ---------- one place ---------- */
function viewPaperPlace(loc) {
  if (papPartOf(loc)) loc = papPartOf(loc);   /* an old link to D'Mall Storage opens Dragon Crepe */
  const l = PAP.locs.find(x => x.code === loc); if (!l) return shell("Papers", "", `<div class="alert info">No such place.</div>`, { back: "#/papers" });
  const f = PAP.facts[loc] || {}, s = papSummary(loc);
  const fact = (lab, val) => `<tr><td style="font-weight:500;color:var(--mut);width:34%">${lab}</td><td style="white-space:normal">${val}</td></tr>`;
  const leaseN = papDays(f.lease_end);
  const facts = `<table class="itbl"><tbody>
    ${fact("Address", esc(f.address || "—"))}${f.building ? fact("Building", esc(f.building) + papMates(loc)) : ""}${PAP_PART[loc] ? fact("Also", PAP_PART[loc].map(papLocName).map(esc).join(", ")) : ""}${fact("Floor area", f.floor_m2 ? fmt(+f.floor_m2) + " m²" : "—")}${fact("Landlord", esc(f.landlord || "—"))}
    ${papRentOK() ? fact("Rent / month", `<b class="num">${papPeso(papRent(loc).rent_month)}</b>${papRent(loc).rent_note ? `<div class="tiny mut" style="white-space:normal">${esc(papRent(loc).rent_note)}</div>` : ""}`) + fact("Deposit", `<span class="num">${papPeso(papRent(loc).deposit)}</span>`) : ""}
    ${fact("Lease", f.lease_start || f.lease_end ? `${papDate(f.lease_start) || "?"} – ${papDate(f.lease_end) || "?"}${leaseN != null && leaseN <= 90 ? " " + (leaseN < 0 ? chip("bad", "ended") : chip("warn", `ends in ${leaseN} d`)) : ""}` : "—")}
    ${fact("Renewal", f.renewal_day ? papDate(f.renewal_day) : "—")}${typeof cmpPlaceFact === "function" ? cmpPlaceFact(loc) : ""}${f.note ? fact("Note", esc(f.note)) : ""}</tbody></table>`;
  const rows = papTypes().map((t, i, all) => { const x = papState(loc, t), opt = !papReq(t) && x.s === "missing";
    const head = !papReq(t) && (i === 0 || papReq(all[i - 1])) ? `<tr class="p-grp"><td colspan="5">Internal checks · good to have, not required by law</td></tr>` : "";
    const det = t.many ? (x.rows.length ? `${x.rows.length} on file` : "") : x.rows[0] ? [x.rows[0].label, x.rows[0].file_name ? "file uploaded" : "no file yet"].filter(Boolean).join(" · ") : "";
    return `${head}<tr onclick="papOpen('${loc}','${t.code}')" tabindex="0" onkeydown="if(event.key==='Enter')papOpen('${loc}','${t.code}')" class="${x.s === "skip" ? "mut" : ""}">
      <td class="nm ${t.parent ? "p-child" : ""}">${t.parent ? `<span class="p-child-l">↳</span>` : ""}${esc(t.name)}<div class="sub2" style="white-space:normal;max-width:none">${esc(det || t.sub || "")}</div></td><td class="h1 mut wrapc">${esc(t.sub || "")}</td>
      <td>${opt ? `<span class="tiny mut">Not done</span>` : papChip(x.s)}</td><td class="n">${x.next ? papDate(x.next) : "—"}</td><td class="n mut" style="width:24px">›</td></tr>`; }).join("");
  return shell(`<span class="pname big" style="--pc:${papCol(loc)}"><i></i>${esc(l.name)}</span>`, `${s.total - s.missing - s.expired} of ${s.total} papers in${s.soon ? ` · ${s.soon} expiring` : ""}`, `
    <section class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Place</h2><button class="btn sm" onclick="papFacts('${loc}')">Edit</button></div><div class="itwrap" style="margin-top:8px">${facts}</div></section>
    <section class="card"><h2>Checklist</h2><div class="itwrap"><table class="itbl"><thead><tr><th>Paper</th><th class="h1">What it is</th><th>Status</th><th class="n">Expires</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></section>
    ${typeof conPlaceCard === "function" ? conPlaceCard(loc) : ""}
    ${papAssetsHTML(loc)}
    ${papSheetHTML()}`, { back: "#/papers" });
}

/* ---------- sheets: place facts, one paper ---------- */
function papFacts(loc) { papSheet = { kind: "facts", loc }; render(); }
function papOpen(loc, type) { papSheet = { kind: "paper", loc, type, edit: null }; render(); }
function papEdit(id) { papSheet.edit = id; render(); }
function papSheetHTML() {
  if (!papSheet) return "";
  const close = `<button class="btn ghost" onclick="papSheet=null;render()">Close</button>`;
  const inp = (id, lab, val, type = "text", extra = "") => `<div class="field"><label for="${id}">${lab}</label><input class="in" id="${id}" type="${type}" value="${esc(val == null ? "" : val)}" ${extra}></div>`;
  let body;
  if (papSheet.kind === "asset") body = papAssetForm(close);
  else if (papSheet.kind === "facts") {
    const f = PAP.facts[papSheet.loc] || {};
    body = `<h2>${esc(papLocName(papSheet.loc))}</h2>
      ${inp("pf-ad", "Address", f.address)}${inp("pf-bld", "Building (places that share one get the same name)", f.building)}<div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">${inp("pf-m2", "Floor area (m²)", f.floor_m2, "text", 'inputmode="decimal"')}${inp("pf-ll", "Landlord", f.landlord)}
      ${papRentOK() ? inp("pf-rent", "Rent per month (₱)", papRent(papSheet.loc).rent_month, "text", 'inputmode="decimal"') + inp("pf-dep", "Deposit (₱)", papRent(papSheet.loc).deposit, "text", 'inputmode="decimal"') : ""}
      ${inp("pf-ls", "Lease start", f.lease_start, "date")}${inp("pf-le", "Lease end", f.lease_end, "date")}${inp("pf-rn", "Renewal date", f.renewal_day, "date")}</div>
      ${papRentOK() ? inp("pf-rnote", "Rent note", papRent(papSheet.loc).rent_note) : ""}${inp("pf-note", "Note", f.note)}
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" style="flex:1" onclick="papSaveFacts()" ${papBusy ? "disabled" : ""}>${papBusy ? "Saving…" : "Save"}</button>${close}</div>`;
  } else {
    const t = PAP.types.find(x => x.code === papSheet.type) || {}, loc = papSheet.loc;
    const rows = PAP.papers.filter(p => p.location === loc && p.type === t.code && !p.not_needed);
    const skip = PAP.papers.find(p => p.location === loc && p.type === t.code && p.not_needed);
    const p = papSheet.edit === "new" ? {} : rows.find(r => r.id === papSheet.edit) || (t.many ? null : rows[0] || {});
    const list = t.many ? `<div class="list" style="margin-bottom:8px">${rows.map(r => `<button class="row tap" onclick="papEdit('${r.id}')"><div class="main"><div class="name">${esc(r.label || "—")}</div><div class="meta">${r.expires ? "expires " + papDate(r.expires) : "no expiry date"}${r.file_name ? " · file" : " · no file"}</div></div>${papChip(papRowState(r))}</button>`).join("") || `<div class="mut small">None yet.</div>`}</div>
      ${!p ? `<button class="btn full" onclick="papEdit('new')">Add ${t.code === "health" ? "a staff member" : "one"}</button>` : ""}` : "";
    const form = p ? `${inp("pp-lab", t.code === "health" ? "Staff member" : t.code === "extinguisher" ? "Unit (where it hangs)" : "Number on the paper", p.label)}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">${inp("pp-iss", "Issued", p.issued, "date")}${inp("pp-exp", "Expires", p.expires, "date")}</div>
      <div class="field"><label for="pp-file">File (photo or PDF)</label>${p.file_name ? `<div class="small" style="margin-bottom:6px"><button class="btn sm" onclick="papView('${p.id}')">Open ${esc(p.file_name)}</button></div>` : ""}<input class="in" id="pp-file" type="file" accept="image/*,application/pdf"></div>
      ${inp("pp-note", "Note", p.note)}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn primary" style="flex:1" onclick="papSavePaper('${p.id || ""}')" ${papBusy ? "disabled" : ""}>${papBusy ? "Saving…" : "Save"}</button>${p.id && t.many ? `<button class="btn ghost" onclick="papDelete('${p.id}')">Remove</button>` : ""}${close}</div>` : `<div style="display:flex;gap:8px;margin-top:12px">${close}</div>`;
    body = `<h2>${esc(t.name)}</h2><div class="tiny mut" style="margin-bottom:10px">${esc(papLocName(loc))} · ${esc(t.sub || "")}</div>
      ${skip ? `<div class="alert info">Marked not needed here. <button class="btn sm" onclick="papSkip(false)">Needed after all</button></div>` : `${list}${form}
      <div style="margin-top:10px"><button class="btn ghost sm" onclick="papSkip(true)">Not needed at this place</button></div>`}`;
  }
  return `<div class="sheet-bg" onclick="if(event.target===this){papSheet=null;render()}"><div class="sheet" style="max-height:90vh;overflow:auto">${body}</div></div>`;
}
const papV = id => { const e = document.getElementById(id); return e ? e.value.trim() : ""; };
const papNum = id => { const v = papV(id).replace(/[₱,\s]/g, ""); return v === "" ? null : +v; };

async function papWrite(table, rec, id) {   /* one row straight to the database (dev page: in memory) */
  if (papDev()) return { data: Object.assign({ id: id || "dev-" + Date.now(), created: new Date().toISOString() }, rec) };
  const q = table === "site_fact" || table === "site_rent" ? sb.from(table).upsert(rec).select().single() : id ? sb.from(table).update(rec).eq("id", id).select().single() : sb.from(table).insert(rec).select().single();
  return await q;
}
async function papSaveFacts() {
  const loc = papSheet.loc, rec = { location: loc, address: papV("pf-ad") || null, building: papV("pf-bld") || null, floor_m2: papNum("pf-m2"), landlord: papV("pf-ll") || null,
    lease_start: papV("pf-ls") || null, lease_end: papV("pf-le") || null, renewal_day: papV("pf-rn") || null, note: papV("pf-note") || null,
    updated: new Date().toISOString(), by_email: window.DB_USER || null };
  const rent = papRentOK() ? { location: loc, rent_month: papNum("pf-rent"), deposit: papNum("pf-dep"), rent_note: papV("pf-rnote") || null, updated: rec.updated, by_email: rec.by_email } : null;
  if ([rec.floor_m2, rent && rent.rent_month, rent && rent.deposit].some(v => v != null && !(v >= 0))) return toast("Numbers only for area, rent and deposit.");
  papBusy = true; render(); const r = await papWrite("site_fact", rec);
  const r2 = rent && !r.error ? await papWrite("site_rent", rent) : null; papBusy = false;
  if (r.error || (r2 && r2.error)) { toast("Not saved: " + (r.error || r2.error).message); return render(); }
  PAP.facts[loc] = r.data; if (r2) PAP.rent[loc] = r2.data; papSheet = null; toast("Saved."); render();
}
async function papSavePaper(id) {
  const { loc, type } = papSheet, el = document.getElementById("pp-file"), file = el && el.files && el.files[0];
  const rec = { location: loc, type, label: papV("pp-lab") || null, issued: papV("pp-iss") || null, expires: papV("pp-exp") || null, note: papV("pp-note") || null, updated: new Date().toISOString(), by_email: window.DB_USER || null };
  if (rec.issued && rec.expires && rec.expires < rec.issued) return toast("The expiry date is before the issue date.");
  if (file && file.size > 15e6) return toast("The file is too big (15 MB at most).");
  papBusy = true; render();
  if (file) {
    const path = `${loc}/${type}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    if (!papDev()) { const up = await sb.storage.from("papers").upload(path, file, { contentType: file.type || undefined }); if (up.error) { papBusy = false; toast("Upload failed: " + up.error.message); return render(); } }
    rec.file_path = path; rec.file_name = file.name;
  }
  const r = await papWrite("paper", rec, id || null); papBusy = false;
  if (r.error) { toast("Not saved: " + r.error.message); return render(); }
  PAP.papers = [r.data].concat(PAP.papers.filter(p => p.id !== r.data.id));
  const t = PAP.types.find(x => x.code === type) || {}; if (t.many) papSheet.edit = null; else papSheet = null;
  toast(file ? "Saved with the file." : "Saved."); render();
}
async function papSkip(on) {
  const { loc, type } = papSheet;
  if (on) { const r = await papWrite("paper", { location: loc, type, not_needed: true, by_email: window.DB_USER || null }); if (r.error) return toast("Not saved: " + r.error.message); PAP.papers.unshift(r.data); }
  else { const ids = PAP.papers.filter(p => p.location === loc && p.type === type && p.not_needed).map(p => p.id);
    if (!papDev()) { const r = await sb.from("paper").delete().in("id", ids); if (r.error) return toast("Not saved: " + r.error.message); }
    PAP.papers = PAP.papers.filter(p => !ids.includes(p.id)); }
  papSheet = null; render();
}
async function papDelete(id) {
  if (!confirm("Remove this entry? The uploaded file stays in storage.")) return;
  if (!papDev()) { const r = await sb.from("paper").delete().eq("id", id); if (r.error) return toast("Not removed: " + r.error.message); }
  PAP.papers = PAP.papers.filter(p => p.id !== id); papSheet.edit = null; render();
}
async function papView(id) {
  const p = PAP.papers.find(x => x.id === id); if (!p || !p.file_path) return;
  if (papDev()) return toast("Files open on the live app only.");
  const w = window.open("", "_blank");   /* open the tab inside the tap, or the phone blocks it */
  const r = await sb.storage.from("papers").createSignedUrl(p.file_path, 300);
  if (r.error) { if (w) w.close(); return toast("Could not open: " + r.error.message); }
  if (w) w.location = r.data.signedUrl; else location.href = r.data.signedUrl;
}

/* ---------- assets (v0.25, migration 048; Stefan, 16 Nov: "They get assets there, like a freezer, a chiller ... an emergency kit") ----------
   One line per freezer, chiller, kit or extinguisher at a place: condition and the next check (service, refill, expiry), which also
   shows under "Coming up". Brooms, mops, sand and cleaning liquids are items ("Tools & equipment"), not assets. */
const PAP_KINDS = ["Freezer", "Chiller", "Fridge", "Oven", "Stove / range", "Fryer", "Coffee machine", "Blender", "Aircon", "Fire extinguisher", "Emergency kit", "First aid kit", "POS / tablet", "CCTV", "Furniture", "Other"];
const PAP_COND = [["good", "Good"], ["needs repair", "Needs repair"], ["broken", "Broken"], ["gone", "Gone (sold, thrown away)"]];
const papCondChip = c => c === "good" ? chip("ok", "good") : c === "needs repair" ? chip("warn", "needs repair") : c === "broken" ? chip("bad", "broken") : chip("", "gone");
const papCheckChip = d => { const n = papDays(d); return d == null ? `<span class="tiny mut">—</span>` : n < 0 ? chip("bad", `${papDate(d)} · overdue`) : n <= 30 ? chip("warn", `${papDate(d)} · ${n} d`) : `<span class="small">${papDate(d)}</span>`; };
function papAssetsHTML(loc) {
  const L = PAP.assets.filter(a => a.location === loc).sort((a, b) => (a.condition === "gone") - (b.condition === "gone") || (a.kind || "").localeCompare(b.kind || "") || a.name.localeCompare(b.name));
  const rows = L.map(a => `<tr onclick="papAsset('${loc}','${a.id}')" tabindex="0" onkeydown="if(event.key==='Enter')papAsset('${loc}','${a.id}')" class="${a.condition === "gone" ? "mut" : ""}"><td class="nm">${esc(a.name)}<div class="sub2" style="white-space:normal;max-width:none">${esc([a.kind, a.brand, a.received_on ? "since " + papDate(a.received_on) : ""].filter(Boolean).join(" · "))}</div></td><td>${papCondChip(a.condition)}</td><td class="n">${papCheckChip(a.next_check)}${a.check_what ? `<div class="tiny mut">${esc(a.check_what)}</div>` : ""}</td><td class="n mut" style="width:24px">›</td></tr>`).join("");
  return `<section class="card"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Assets <span class="tiny mut">${L.filter(a => a.condition !== "gone").length} in use</span></h2><button class="btn sm" onclick="papAsset('${loc}',null)">+ Add asset</button></div>
    ${L.length ? `<div class="itwrap" style="margin-top:8px"><table class="itbl"><thead><tr><th>Asset</th><th>Condition</th><th class="n">Next check</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="mut small" style="margin-top:8px">No assets yet: freezers, chillers, the emergency kit, fire extinguishers.</div>`}
    <div class="tiny mut" style="margin-top:8px">Brooms, mops and cleaning supplies are items (Items → Tools &amp; equipment), so you see when they were last received and how much is used.</div></section>`;
}
function papAsset(loc, id) { papSheet = { kind: "asset", loc, id }; render(); }
function papAssetForm(close) {
  const { loc, id } = papSheet, a = id ? PAP.assets.find(x => x.id === id) || {} : { condition: "good" };
  const inp = (fid, lab, val, type = "text", extra = "") => `<div class="field"><label for="${fid}">${lab}</label><input class="in" id="${fid}" type="${type}" value="${esc(val == null ? "" : val)}" ${extra}></div>`;
  const sel = (fid, lab, list, v, blank) => `<div class="field"><label for="${fid}">${lab}</label><select class="in" id="${fid}">${blank ? `<option value="">${blank}</option>` : ""}${list.map(x => Array.isArray(x) ? `<option value="${x[0]}" ${x[0] === v ? "selected" : ""}>${esc(x[1])}</option>` : `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div>`;
  return `<h2>${id ? "Asset" : "New asset"}</h2><div class="tiny mut" style="margin-bottom:10px">${esc(papLocName(loc))}</div>
    ${inp("as-name", "Name", a.name, "text", 'placeholder="e.g. Chest freezer, kitchen"')}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">${sel("as-kind", "Kind", PAP_KINDS, a.kind, "Pick one")}${sel("as-cond", "Condition", PAP_COND, a.condition)}
    ${inp("as-brand", "Brand / model", a.brand)}${inp("as-serial", "Serial no.", a.serial)}
    ${inp("as-rec", "Received", a.received_on, "date")}${inp("as-cost", "Cost (₱)", a.cost, "text", 'inputmode="decimal"')}
    ${inp("as-next", "Next check", a.next_check, "date")}${inp("as-what", "What check", a.check_what, "text", 'placeholder="service, refill, expiry"')}</div>
    <div class="field"><label for="as-file">Photo</label>${a.photo_name ? `<div class="small" style="margin-bottom:6px"><button class="btn sm" onclick="papAssetPhoto('${a.id}')">Open ${esc(a.photo_name)}</button></div>` : ""}<input class="in" id="as-file" type="file" accept="image/*,application/pdf"></div>
    ${inp("as-note", "Note", a.note)}
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap"><button class="btn primary" style="flex:1" onclick="papSaveAsset()" ${papBusy ? "disabled" : ""}>${papBusy ? "Saving…" : "Save"}</button>${id && role() === "master" ? `<button class="btn ghost danger" onclick="papDeleteAsset('${id}')">Delete</button>` : ""}${close}</div>`;
}
async function papSaveAsset() {
  const { loc, id } = papSheet, el = document.getElementById("as-file"), file = el && el.files && el.files[0];
  const rec = { location: loc, name: papV("as-name"), kind: papV("as-kind") || null, condition: papV("as-cond") || "good", brand: papV("as-brand") || null, serial: papV("as-serial") || null,
    received_on: papV("as-rec") || null, cost: papNum("as-cost"), next_check: papV("as-next") || null, check_what: papV("as-what") || null, note: papV("as-note") || null,
    updated: new Date().toISOString(), by_email: window.DB_USER || null };
  if (rec.name.length < 2) return toast("Name the asset.");
  if (rec.cost != null && !(rec.cost >= 0)) return toast("Cost: numbers only.");
  if (file && file.size > 15e6) return toast("The file is too big (15 MB at most).");
  papBusy = true; render();
  if (file) {
    const path = `${loc}/asset/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`;
    if (!papDev()) { const up = await sb.storage.from("papers").upload(path, file, { contentType: file.type || undefined }); if (up.error) { papBusy = false; toast("Upload failed: " + up.error.message); return render(); } }
    rec.photo_path = path; rec.photo_name = file.name;
  }
  const r = await papWrite("asset", rec, id || null); papBusy = false;
  if (r.error) { toast("Not saved: " + r.error.message); return render(); }
  PAP.assets = [r.data].concat(PAP.assets.filter(a => a.id !== r.data.id)); papSheet = null; toast("Asset saved."); render();
}
async function papDeleteAsset(id) {
  if (!confirm("Delete this asset? To keep its history, set the condition to Gone instead.")) return;
  if (!papDev()) { const r = await sb.from("asset").delete().eq("id", id); if (r.error) return toast("Not deleted: " + r.error.message); }
  PAP.assets = PAP.assets.filter(a => a.id !== id); papSheet = null; toast("Asset deleted."); render();
}
async function papAssetPhoto(id) {
  const a = PAP.assets.find(x => x.id === id); if (!a || !a.photo_path) return;
  if (papDev()) return toast("Files open on the live app only.");
  const w = window.open("", "_blank");
  const r = await sb.storage.from("papers").createSignedUrl(a.photo_path, 300);
  if (r.error) { if (w) w.close(); return toast("Could not open: " + r.error.message); }
  if (w) w.location = r.data.signedUrl; else location.href = r.data.signedUrl;
}
