/* contracts-v2.js — Contracts: every lease read clause by clause (v0.42.0, 2026-12-02, migration 067).
   Stefan, 2 Dec: "really dive into the contracts … the ifs and whens … for example in O KOKO if we can smoke … the most important
   information on a quick look, and all the other information from a checklist."
   Every contract is read against one fixed checklist (contract_key: 55 questions in six groups), so the stores compare side by side.
   Overview: quick answers (smoking, alcohol, music, signage, gas, sublease, renovation) per place, a timeline of when each lease runs out,
   and the list. One contract: the headline tiles, what to watch out for, then the full checklist with the contract's own words and the page.
   Data: contract, contract_term, contract_key. Scans: bucket 'papers'. Who: owners and the office (master, admin), as for rent (042). */

const CON = { state: "idle", keys: [], list: [], terms: {}, locs: [], err: "" };
let conSheet = null, conBusy = false;
const conDev = () => typeof sb === "undefined" || (window.OS_LOADED && window.OS_LOADED.dev);
const conOK = () => !window.DB_ROLE || ["master", "admin"].includes(window.DB_ROLE);

async function conLoad(force) {
  if (CON.state === "loading" || (["ok", "fail"].includes(CON.state) && !force)) return;
  CON.state = "loading";
  try {
    let d;
    if (conDev()) d = await fetch("dev-contracts.json").then(r => r.json());
    else {
      const [a, b, c, l] = await Promise.all([sb.from("contract_key").select("*").order("sort"), sb.from("contract").select("*").order("sort"),
        sb.from("contract_term").select("*"), sb.from("location").select("code,name,kind,sort").eq("active", true).order("sort")]);
      const bad = [a, b, c, l].find(x => x.error); if (bad) throw bad.error;
      d = { contract_key: a.data, contract: b.data, contract_term: c.data, location: l.data };
    }
    CON.keys = d.contract_key; CON.list = d.contract; CON.locs = d.location || []; CON.terms = {};
    (d.contract_term || []).forEach(t => (CON.terms[t.contract_id] = CON.terms[t.contract_id] || {})[t.key] = t);
    CON.state = "ok";
  } catch (x) { CON.state = "fail"; CON.err = x.message || String(x); }
  if (/^#\/contracts/.test(location.hash) || (/^#\/papers\/./.test(location.hash))) render();
}

/* ---------- helpers ---------- */
const CON_SECTIONS = [["term", "Term"], ["money", "Money"], ["use", "Using the place"], ["care", "Looking after it"], ["exit", "Ending the lease"], ["legal", "Legal"]];
const CON_QUICK = ["term_end", "rent", "deposit", "escalation", "renewal", "pre_termination_lessee"];
const CON_PERMS = ["smoking", "alcohol", "music_noise", "signage", "cooking_gas", "sublease_assign", "alterations", "pets"];
const conCol = c => (typeof papCol === "function" ? papCol(c) : "var(--n400)");
const conShort = c => (typeof PAP_SHORT !== "undefined" && PAP_SHORT[c]) || c;
const conLocName = c => ((CON.locs.find(l => l.code === c) || {}).name) || c;
const conDays = d => d ? Math.round((new Date(d + "T00:00:00") - new Date(today() + "T00:00:00")) / 864e5) : null;
const conDate = d => d ? new Date(d + "T00:00:00").toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" }) : "";
const conKey = k => CON.keys.find(x => x.key === k) || { key: k, label: k, kind: "value" };
const conTerm = (c, k) => (CON.terms[c.id] || {})[k] || {};
const conBlank = v => !v || v === "not_stated";
const CON_PERM = {
  allowed: { cls: "ok", word: "Allowed", sym: "✓" },
  not_allowed: { cls: "bad", word: "Not allowed", sym: "✕" },
  with_consent: { cls: "warn", word: "Ask the landlord first", sym: "!" },
  not_stated: { cls: "mut", word: "Contract is silent", sym: "–" },
};
const conPerm = a => CON_PERM[a] || CON_PERM.not_stated;
const conPermChip = a => { const p = conPerm(a); return p.cls === "mut" ? `<span class="cn-silent">${p.word}</span>` : chip(p.cls, p.word); };
function conStatus(c) {   /* active | soon | ended | mtm | unknown, from the dates first, the reader's hint second */
  if (c.status === "month_to_month") return "mtm";
  if (c.status === "ended") return "ended";
  const n = conDays(c.end_on); if (n == null) return c.status === "expired" ? "ended" : c.status === "active" ? "active" : "unknown";
  return n < 0 ? (c.status === "active" ? "mtm" : "ended") : n <= 183 ? "soon" : "active";
}
const CON_KIND = { lease: "Lease", sublease: "Sublease", renewal: "Renewal", addendum: "Side agreement", moa: "Agreement", other: "Other paper" };
const conSide = c => ["addendum", "moa", "other"].includes(c.kind) && !c.end_on;   /* receipts, settlements, a water contract: no term of their own */
const conStatusChip = c => { if (conSide(c)) return `<span class="cn-silent">${CON_KIND[c.kind] || "Paper"}</span>`; const s = conStatus(c), n = conDays(c.end_on);
  return ({ active: chip("ok", "Running"), soon: chip("warn", `Ends in ${n} d`), ended: chip("bad", "Ended"), mtm: chip("warn", "Month to month"), unknown: `<span class="cn-silent">No end date</span>` })[s]; };
const conRank = c => ({ active: 0, soon: 0, mtm: 1, unknown: 2, ended: 3 })[conStatus(c)];
/* the one contract that speaks for a place: a lease over an addendum, a running one over an ended one, the newest first */
function conMain(loc) {
  return CON.list.filter(c => c.location === loc || (c.shares || []).includes(loc))
    .sort((a, b) => conRank(a) - conRank(b) || (["addendum", "other"].includes(a.kind) - ["addendum", "other"].includes(b.kind)) || String(b.start_on || "").localeCompare(String(a.start_on || "")))[0];
}
const conForLoc = loc => CON.list.filter(c => c.location === loc || (c.shares || []).includes(loc));
const conPlaces = () => {
  const order = typeof PAP_ORDER !== "undefined" ? PAP_ORDER : [];
  return [...new Set(CON.list.map(c => c.location))].sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
};
const conTag = c => `<span class="pname" style="--pc:${conCol(c)}"><i></i>${esc(conShort(c))}</span>`;
const conFlags = c => Array.isArray(c.flags) ? c.flags : [];

/* ---------- the overview ---------- */
function viewContracts(id) {
  if (!conOK()) return shell("Contracts", "", `<div class="alert info">For the owners and the office.</div>`, { back: "#/today" });
  conLoad();
  if (CON.state !== "ok") return shell("Contracts", "every lease, clause by clause", CON.state === "fail" ? `<div class="alert bad">Could not load: ${esc(CON.err)} <button class="btn sm" onclick="conLoad(true)">Try again</button></div>` : `<section class="card mut small">Loading…</section>`);
  if (id) return viewContract(id);
  if (!CON.list.length) return shell("Contracts", "every lease, clause by clause", `<section class="card mut">No contracts yet.</section>`);
  const places = conPlaces(), mains = places.map(conMain).filter(Boolean);
  const running = mains.filter(c => ["active", "soon"].includes(conStatus(c)));
  const soon = mains.filter(c => ["soon", "ended", "mtm"].includes(conStatus(c)));
  const rent = mains.filter(c => c.rent_month != null && conStatus(c) !== "ended").reduce((a, c) => a + +c.rent_month, 0);
  const flagN = CON.list.reduce((a, c) => a + conFlags(c).length, 0);
  const tile = (lab, val, sub, cls = "") => `<div class="card kt"><div class="lab">${lab}</div><div class="val num ${cls}">${val}</div><div class="trend">${sub}</div></div>`;

  /* quick answers: the permission questions against every place */
  const head = mains.map(c => `<th><button class="pm-h" style="--pc:${conCol(c.location)}" onclick="go('#/contracts/${c.id}')" title="${esc(c.title)}"><i></i><span>${esc(conShort(c.location))}</span></button></th>`).join("");
  const cell = (c, k) => { const t = conTerm(c, k), p = conPerm(t.answer);
    return `<td class="pm"><button class="cn-c ${p.cls}" title="${esc(conLocName(c.location))} · ${esc(conKey(k).label)}: ${p.word}${t.detail ? " — " + esc(t.detail) : ""}" aria-label="${esc(conLocName(c.location))}, ${esc(conKey(k).label)}: ${p.word}" onclick="conGoTerm('${c.id}','${k}')">${p.sym}</button></td>`; };
  const quick = `<section class="card"><h2>Quick answers</h2><div class="tiny mut" style="margin:-4px 0 8px">What each lease says. Tap an answer to read the clause.</div>
    <div class="itwrap"><table class="pmx cn-mx"><thead><tr><th></th>${head}</tr></thead><tbody>
    ${CON_PERMS.map(k => `<tr><th scope="row">${esc(conKey(k).label)}<div class="tiny mut cn-q">${esc(conKey(k).question || "")}</div></th>${mains.map(c => cell(c, k)).join("")}</tr>`).join("")}</tbody></table></div>
    <div class="pm-key tiny mut"><span><i class="cn-c ok">✓</i>allowed</span><span><i class="cn-c warn">!</i>only with the landlord's written OK</span><span><i class="cn-c bad">✕</i>not allowed</span><span><i class="cn-c mut">–</i>the contract is silent</span></div></section>`;

  /* timeline: when each lease runs out */
  const dated = mains.filter(c => c.start_on || c.end_on);
  const t0 = new Date(Math.min(...dated.map(c => +new Date((c.start_on || c.end_on) + "T00:00:00")), +new Date(today() + "T00:00:00") - 365 * 864e5));
  const t1 = new Date(Math.max(...dated.map(c => +new Date((c.end_on || today()) + "T00:00:00")), +new Date(today() + "T00:00:00") + 365 * 864e5));
  const pos = d => (100 * (new Date(d + "T00:00:00") - t0) / (t1 - t0)).toFixed(2) + "%";
  const years = []; for (let y = t0.getFullYear() + 1; y <= t1.getFullYear(); y++) years.push(y);
  const tRow = c => { const s = conStatus(c), a = c.start_on || c.end_on, b = c.end_on || today();
    const w = ((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / (t1 - t0) * 100).toFixed(2) + "%";
    const n = conDays(c.end_on), say = s === "mtm" ? "month to month" : s === "ended" ? "ended " + conDate(c.end_on) : c.end_on ? (n > 730 ? `${Math.round(n / 365)} yrs left` : n > 60 ? `${Math.round(n / 30.4)} months left` : `${n} days left`) : "no end date";
    return `<button class="cn-tl" onclick="go('#/contracts/${c.id}')"><span class="cn-tl-l">${conTag(c.location)}</span>
      <span class="cn-tl-t"><i class="cn-bar ${s}" style="left:${pos(a)};width:${w};--pc:${conCol(c.location)}"></i>${s === "mtm" ? `<i class="cn-bar over" style="left:${pos(b)};width:calc(${pos(today())} - ${pos(b)})"></i>` : ""}</span>
      <span class="cn-tl-r tiny ${s === "active" ? "mut" : s === "soon" || s === "mtm" ? "cn-warn" : "pbad"}">${say}</span></button>`; };
  const timeline = dated.length ? `<section class="card"><h2>How long each lease runs</h2><div class="cn-tlw">
      <div class="cn-tl cn-axis"><span class="cn-tl-l"></span><span class="cn-tl-t">${years.map(y => `<b style="left:${pos(y + "-01-01")}">${y}</b>`).join("")}<em style="left:${pos(today())}">today</em></span><span class="cn-tl-r"></span></div>
      ${dated.sort((a, b) => String(a.end_on || "9").localeCompare(String(b.end_on || "9"))).map(tRow).join("")}</div></section>` : "";

  /* every contract */
  const rows = places.map(p => conForLoc(p).filter(c => c.location === p).sort((a, b) => conRank(a) - conRank(b) || String(b.start_on || "").localeCompare(String(a.start_on || "")))).flat()
    .map(c => `<tr onclick="go('#/contracts/${c.id}')" tabindex="0" onkeydown="if(event.key==='Enter')go('#/contracts/${c.id}')">
      <td class="nm" style="white-space:normal">${conTag(c.location)}${(c.shares || []).length ? `<span class="tiny mut"> + ${c.shares.map(conShort).map(esc).join(", ")}</span>` : ""}<div class="sub2" style="white-space:normal;max-width:none">${esc(c.title)}</div></td>
      <td class="h1 mut wrapc">${esc(c.lessor || "—")}</td><td class="n num">${c.rent_month != null ? peso(+c.rent_month) : `<span class="tiny mut">${conBlank(c.rent_text) || conSide(c) ? "—" : esc(c.rent_text)}</span>`}</td>
      <td class="n h1">${c.end_on ? conDate(c.end_on) : "—"}</td><td>${conStatusChip(c)}</td><td class="n">${conFlags(c).length ? `<span class="cn-fl">${conFlags(c).length}</span>` : ""}</td><td class="n mut h7" style="width:24px">›</td></tr>`).join("");
  return shell("Contracts", "every lease, clause by clause", `
    <div class="grid2">${tile("Leases running", running.length, `${mains.length} places with a contract`)}
      ${tile("Need attention", soon.length, soon.length ? "ended, month to month or ending within 6 months" : "nothing ends within 6 months", soon.length ? "band-bad" : "")}
      ${tile("Rent per month", peso(rent), "as the contracts say")}${tile("Watch-outs", flagN, "points to check, across all contracts")}</div>
    ${quick}${timeline}
    <section class="card"><h2>All contracts</h2><div class="itwrap"><table class="itbl"><thead><tr><th>Place</th><th class="h1">Landlord</th><th class="n">Rent / month</th><th class="n h1">Ends</th><th>Status</th><th class="n" title="watch-outs">!</th><th class="h7"></th></tr></thead><tbody>${rows}</tbody></table></div></section>`);
}
function conGoTerm(id, k) { conSheet = { kind: "term", id, key: k }; go("#/contracts/" + id); }

/* ---------- one contract ---------- */
function viewContract(id) {
  const c = CON.list.find(x => x.id === id); if (!c) return shell("Contracts", "", `<div class="alert info">No such contract.</div>`, { back: "#/contracts" });
  const T = k => conTerm(c, k);
  const val = t => conBlank(t.answer) ? `<span class="cn-silent">Not in the contract</span>` : esc(t.answer);
  const qtile = k => { const t = T(k), kk = conKey(k);
    let v = val(t);
    if (k === "term_end" && c.end_on) { const n = conDays(c.end_on); v = `${conDate(c.end_on)}<div class="cn-tsub">${conStatusChip(c)}</div>`; if (n == null) v = val(t); }
    return `<button class="card kt cn-qt" onclick="conOpenTerm('${c.id}','${k}')"><div class="lab">${esc(kk.label)}</div><div class="cn-qv">${v}</div>${t.detail && k !== "term_end" ? `<div class="cn-qd">${esc(t.detail)}</div>` : ""}</button>`; };
  const ptile = k => { const t = T(k), p = conPerm(t.answer);
    return `<button class="cn-pt ${p.cls}" onclick="conOpenTerm('${c.id}','${k}')"><span class="cn-c ${p.cls}">${p.sym}</span><span><b>${esc(conKey(k).label)}</b><span class="tiny">${p.word}</span></span></button>`; };
  const flags = conFlags(c);
  const watch = flags.length ? `<section class="card cn-watch"><h2>Watch out</h2><ul>${flags.map(f => `<li>${esc(f)}</li>`).join("")}</ul></section>` : "";
  const docs = Array.isArray(c.documents) && c.documents.length ? `<section class="card"><h2>What is in the scan</h2><div class="itwrap"><table class="itbl"><tbody>
      ${c.documents.map(d => `<tr ${c.file_path ? `onclick="conScan('${c.id}',${parseInt(d.pages) || 1})"` : ""}><td class="n mut num" style="width:64px">p. ${esc(d.pages)}</td><td class="nm" style="white-space:normal">${esc(d.what)}${d.notes ? `<div class="sub2" style="white-space:normal;max-width:none">${esc(d.notes)}</div>` : ""}</td><td class="n h1 mut">${d.date ? conDate(d.date) : ""}</td></tr>`).join("")}</tbody></table></div></section>` : "";
  const secs = CON_SECTIONS.map(([s, name]) => { const keys = CON.keys.filter(k => k.section === s);
    return `<section class="card cn-sec"><h2>${name}</h2><div class="itwrap"><table class="itbl cn-tbl"><tbody>${keys.map(k => { const t = T(k.key);
      const ans = k.kind === "perm" ? conPermChip(t.answer) : k.kind === "date" && !conBlank(t.answer) && /^\d{4}-\d\d-\d\d$/.test(t.answer) ? conDate(t.answer) : val(t);
      const hay = [k.label, k.question, t.answer, t.detail, t.quote].filter(Boolean).join(" ").toLowerCase();
      return `<tr data-s="${esc(hay)}" onclick="conOpenTerm('${c.id}','${k.key}')" tabindex="0" onkeydown="if(event.key==='Enter')conOpenTerm('${c.id}','${k.key}')" class="${conBlank(t.answer) ? "cn-empty" : ""}">
        <td class="cn-lab">${esc(k.label)}<div class="tiny mut">${esc(k.question || "")}</div></td>
        <td class="cn-ans">${k.kind === "perm" ? ans : `<b>${ans}</b>`}${t.detail ? `<div class="cn-det">${esc(t.detail)}</div>` : ""}${t.quote ? `<div class="cn-quo">“${esc(t.quote)}”</div>` : ""}</td>
        <td class="n">${t.page ? `<button class="cn-pg" onclick="event.stopPropagation();conScan('${c.id}',${+t.page})" ${c.file_path ? "" : "disabled"}>p. ${t.page}</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div></section>`; }).join("");
  const sub = [c.lessor, CON_KIND[c.kind] || c.kind].filter(Boolean).map(esc).join(" · ");
  const others = conForLoc(c.location).filter(x => x.id !== c.id);
  return shell(`<span class="pname big" style="--pc:${conCol(c.location)}"><i></i>${esc(conLocName(c.location))}</span>`, sub, `
    <section class="card"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap">
      <div style="min-width:0;flex:1"><h2 style="margin:0 0 4px">${esc(c.title)}</h2><div class="tiny mut">${[c.start_on && c.end_on ? `${conDate(c.start_on)} – ${conDate(c.end_on)}` : "", c.lessee ? "tenant: " + esc(c.lessee) : "", (c.shares || []).length ? "also covers " + c.shares.map(conLocName).map(esc).join(", ") : ""].filter(Boolean).join(" · ")}</div></div>
      <div style="display:flex;gap:8px;align-items:center">${conStatusChip(c)}${c.file_path ? `<button class="btn sm" onclick="conScan('${c.id}',1)">Open the scan</button>` : ""}<button class="btn sm ghost" onclick="conOpenHead('${c.id}')">Edit</button></div></div>
      ${c.summary ? `<p class="cn-sum">${esc(c.summary)}</p>` : ""}
      ${others.length ? `<div class="ptags">${others.map(o => `<button class="ptag" style="--pc:${conCol(o.location)}" onclick="go('#/contracts/${o.id}')"><i></i>${esc(o.title)}</button>`).join("")}</div>` : ""}</section>
    <div class="cn-quick">${CON_QUICK.map(qtile).join("")}</div>
    <section class="card"><h2>Can we…?</h2><div class="cn-perms">${CON_PERMS.map(ptile).join("")}</div></section>
    ${watch}
    <section class="card cn-find"><input class="in" id="cn-q" type="search" placeholder="Find in this contract: smoke, deposit, notice, typhoon…" oninput="conFind(this.value)" autocomplete="off"></section>
    ${secs}${docs}
    ${conSheetHTML()}`, { back: "#/contracts" });
}
function conFind(q) {
  q = q.trim().toLowerCase();
  document.querySelectorAll(".cn-tbl tr").forEach(tr => tr.style.display = !q || tr.dataset.s.includes(q) ? "" : "none");
  document.querySelectorAll(".cn-sec").forEach(s => s.style.display = !q || [...s.querySelectorAll("tr")].some(tr => tr.style.display !== "none") ? "" : "none");
}

/* ---------- sheets: one answer, the headline facts ---------- */
function conOpenTerm(id, k) { conSheet = { kind: "term", id, key: k }; render(); }
function conOpenHead(id) { conSheet = { kind: "head", id }; render(); }
function conSheetHTML() {
  if (!conSheet) return "";
  const c = CON.list.find(x => x.id === conSheet.id); if (!c) return "";
  const close = `<button class="btn ghost" onclick="conSheet=null;render()">Close</button>`;
  const inp = (id, lab, v, type = "text", extra = "") => `<div class="field"><label for="${id}">${lab}</label><input class="in" id="${id}" type="${type}" value="${esc(v == null ? "" : v)}" ${extra}></div>`;
  const area = (id, lab, v) => `<div class="field"><label for="${id}">${lab}</label><textarea class="in" id="${id}" rows="3">${esc(v || "")}</textarea></div>`;
  const save = fn => `<div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" style="flex:1" onclick="${fn}" ${conBusy ? "disabled" : ""}>${conBusy ? "Saving…" : "Save"}</button>${close}</div>`;
  let body;
  if (conSheet.kind === "head") {
    body = `<h2>${esc(c.title)}</h2>${inp("ch-title", "Title", c.title)}
      <div class="field"><label for="ch-st">Status</label><select class="in" id="ch-st">${[["active", "Running"], ["month_to_month", "Month to month"], ["expired", "Ended"], ["unknown", "Not sure"]].map(([v, l]) => `<option value="${v}" ${(c.status || "unknown") === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:0 10px">${inp("ch-s", "Starts", c.start_on, "date")}${inp("ch-e", "Ends", c.end_on, "date")}${inp("ch-r", "Rent per month (₱)", c.rent_month, "text", 'inputmode="decimal"')}${inp("ch-d", "Deposit (₱)", c.deposit, "text", 'inputmode="decimal"')}</div>
      ${inp("ch-l", "Landlord", c.lessor)}${inp("ch-t", "Tenant (whose name)", c.lessee)}${area("ch-sum", "Summary", c.summary)}${area("ch-fl", "Watch out (one per line)", conFlags(c).join("\n"))}${save("conSaveHead()")}`;
  } else {
    const k = conKey(conSheet.key), t = conTerm(c, k.key);
    const ansIn = k.kind === "perm" ? `<div class="field"><label>Answer</label><div class="cn-pick">${Object.entries(CON_PERM).map(([v, p]) => `<label class="cn-pk ${p.cls}"><input type="radio" name="ct-a" value="${v}" ${(t.answer || "not_stated") === v ? "checked" : ""}><span class="cn-c ${p.cls}">${p.sym}</span>${p.word}</label>`).join("")}</div></div>`
      : inp("ct-a", "Answer", conBlank(t.answer) ? "" : t.answer, k.kind === "date" ? "date" : "text");
    body = `<h2>${esc(k.label)}</h2><div class="tiny mut" style="margin-bottom:10px">${esc(conLocName(c.location))} · ${esc(k.question || "")}</div>
      ${ansIn}${area("ct-d", "In plain words", t.detail)}${area("ct-q", "The contract's own words", t.quote)}
      <div style="display:flex;gap:10px;align-items:flex-end">${inp("ct-p", "Page in the scan", t.page, "text", 'inputmode="numeric" style="max-width:110px"')}${t.page && c.file_path ? `<button class="btn sm" style="margin-bottom:12px" onclick="conScan('${c.id}',${+t.page})">Open page ${t.page}</button>` : ""}</div>
      ${save("conSaveTerm()")}`;
  }
  return `<div class="sheet-bg" onclick="if(event.target===this){conSheet=null;render()}"><div class="sheet" style="max-height:90vh;overflow:auto">${body}</div></div>`;
}
const conV = id => { const e = document.getElementById(id); return e ? e.value.trim() : ""; };
async function conSaveTerm() {
  const c = CON.list.find(x => x.id === conSheet.id), k = conKey(conSheet.key);
  const a = k.kind === "perm" ? ((document.querySelector('input[name="ct-a"]:checked') || {}).value || "not_stated") : conV("ct-a") || "not_stated";
  const pg = conV("ct-p"); if (pg && !/^\d+$/.test(pg)) return toast("The page is a number.");
  const rec = { contract_id: c.id, key: k.key, answer: a, detail: conV("ct-d") || null, quote: conV("ct-q") || null, page: pg ? +pg : null, updated: new Date().toISOString(), by_email: window.DB_USER || null };
  conBusy = true; render();
  const r = conDev() ? { data: rec } : await sb.from("contract_term").upsert(rec).select().single(); conBusy = false;
  if (r.error) { toast("Not saved: " + r.error.message); return render(); }
  (CON.terms[c.id] = CON.terms[c.id] || {})[k.key] = r.data; conSheet = null; toast("Saved."); render();
}
async function conSaveHead() {
  const c = CON.list.find(x => x.id === conSheet.id), num = id => { const v = conV(id).replace(/[₱,\s]/g, ""); return v === "" ? null : +v; };
  const rec = { title: conV("ch-title") || c.title, status: conV("ch-st") || null, start_on: conV("ch-s") || null, end_on: conV("ch-e") || null, rent_month: num("ch-r"), deposit: num("ch-d"),
    lessor: conV("ch-l") || null, lessee: conV("ch-t") || null, summary: conV("ch-sum") || null, flags: conV("ch-fl").split("\n").map(s => s.trim()).filter(Boolean), updated: new Date().toISOString(), by_email: window.DB_USER || null };
  if ([rec.rent_month, rec.deposit].some(v => v != null && !(v >= 0))) return toast("Numbers only for rent and deposit.");
  if (rec.start_on && rec.end_on && rec.end_on < rec.start_on) return toast("The end is before the start.");
  conBusy = true; render();
  const r = conDev() ? { data: Object.assign({}, c, rec) } : await sb.from("contract").update(rec).eq("id", c.id).select().single(); conBusy = false;
  if (r.error) { toast("Not saved: " + r.error.message); return render(); }
  CON.list = CON.list.map(x => x.id === c.id ? r.data : x); conSheet = null; toast("Saved."); render();
}
async function conScan(id, page) {
  const c = CON.list.find(x => x.id === id); if (!c || !c.file_path) return toast("No scan uploaded yet.");
  if (conDev()) return toast("Scans open on the live app only.");
  const w = window.open("", "_blank");   /* open the tab inside the tap, or the phone blocks it */
  const r = await sb.storage.from("papers").createSignedUrl(c.file_path, 600);
  if (r.error) { if (w) w.close(); return toast("Could not open: " + r.error.message); }
  const u = r.data.signedUrl + (page > 1 ? "#page=" + page : "");
  if (w) w.location = u; else location.href = u;
}

/* on a place's Papers page: one line to its contract */
function conPlaceCard(loc) {
  if (!conOK()) return "";
  conLoad();
  const cs = CON.state === "ok" ? conForLoc(loc) : []; if (!cs.length) return "";
  const m = conMain(loc), T = k => conPerm(conTerm(m, k).answer);
  return `<section class="card tap" onclick="go('#/contracts/${m.id}')"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Contract</h2>${conStatusChip(m)}</div>
    <div class="small" style="margin-top:6px">${esc(m.title)}${cs.length > 1 ? ` <span class="tiny mut">+ ${cs.length - 1} more</span>` : ""}</div>
    <div class="cn-mini">${CON_PERMS.slice(0, 7).map(k => `<span class="cn-c ${T(k).cls}" title="${esc(conKey(k).label)}: ${T(k).word}">${T(k).sym}</span><span class="tiny">${esc(conKey(k).label)}</span>`).join("")}</div>
    <div class="tiny mut" style="margin-top:6px">Read every clause ›</div></section>`;
}
