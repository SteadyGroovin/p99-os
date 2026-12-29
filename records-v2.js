/* records-v2.js — Records (v0.48, 2026-12-11, migration 073). Asked for by the Admin officer, 11 Dec: edit and delete the stores' entries so the stock stays right.
   The owners and the Admin officer: deliveries, counts and pull-outs of the chosen store, last 60 days. A delivery opens in Receive to be corrected,
   a count is corrected line by line, a pull-out is deleted and recorded again. Deleting asks why; the database keeps a full copy (record_log).
   A bill the office has checked, released or paid stays closed (the database refuses it too). */
const recOK = () => role() === "master" || (typeof officerLogin === "function" && officerLogin());
const RECS = { tab: "receipt", sure: null, busy: false };
const REC_TABS = [["receipt", "Deliveries"], ["count", "Counts"], ["transfer", "Pull-outs"]];
const recWho = r => { const p = Store.person(r.by || r.received_by || r.released_by); const e = r.by_email || r.received_by_email || r.released_by_email; return p ? p.short : e ? e.split("@")[0] : ""; };
function recRows(kind) {
  const from = addDays(today(), -59);
  const all = kind === "receipt" ? S.receipts.filter(r => r.kind !== "other") : kind === "count" ? S.counts.filter(c => c.submitted && !c.seed) : (S.transfers || []);
  return all.filter(r => r.day >= from).slice().sort((a, b) => a.day === b.day ? String(a.submitted || a.id) < String(b.submitted || b.id) ? 1 : -1 : a.day < b.day ? 1 : -1);
}
function viewRecords(kind, id) {
  if (!recOK()) return shell("Records", "", `<div class="alert info">For the Admin officer and the owners.</div>`, { back: "#/stock" });
  if (kind === "receipt" && id) return recReceipt(id);
  if (kind === "count" && id) return recCount(id);
  const rows = recRows(RECS.tab);
  const line = r => {
    const name = RECS.tab === "receipt" ? esc(r.supplier || "—") : RECS.tab === "count" ? ({ full: "Full count", morning: "Morning count", spot: "Daily count" }[r.kind] || "Count") : `${esc(locName(r.from))} → ${esc(locName(r.to))}`;
    const n = RECS.tab === "count" ? Object.keys(r.lines).length : r.lines.length;
    const meta = [dayName(r.day), RECS.tab === "count" && r.submitted ? timeOf(r.submitted) : "", recWho(r), n ? `${n} item${n === 1 ? "" : "s"}` : "photo only", RECS.tab === "receipt" && r.total != null ? peso(r.total) : ""].filter(Boolean);
    const tag = RECS.tab === "receipt" && r.locked ? `<span class="chip">checked</span>` : RECS.tab === "transfer" ? trStatusChip(r) : "";
    return `<button class="row tap" onclick="go('#/${RECS.tab === "transfer" ? "transfer" : "records/" + RECS.tab}/${encodeURIComponent(r.id)}')"><div class="main"><div class="name">${name} ${tag}</div><div class="meta">${esc(meta.join(" · "))}</div></div><span class="chev">${ic("chevron-right")}</span></button>`; };
  return shell("Records", `${esc(skStoreName())} · last 60 days`, `
    <div class="seg">${REC_TABS.map(([k, l]) => `<button class="btn ${RECS.tab === k ? "on" : ""}" onclick="RECS.tab='${k}';render()">${l}</button>`).join("")}</div>
    <section class="card">${rows.length ? `<div class="list">${rows.map(line).join("")}</div>` : `<div class="mut small">Nothing in the last 60 days.</div>`}</section>
    <div class="tiny mut" style="text-align:center">Tap a record to correct or delete it. Items: Stock → Items → Edit item.</div>`, { back: "#/stock" });
}
/* ---------- one delivery ---------- */
function recReceipt(id) {
  const r = S.receipts.find(x => x.id === id); if (!r) return recGone();
  const rows = r.lines.map(l => { const it = Store.item(l.item); return `<tr><td>${esc(it ? it.name : l.item)}${l.text ? `<div class="tiny mut">${esc(l.text)}</div>` : ""}</td><td class="n num">${fmt(l.qty)} ${esc(it ? it.unit : "")}</td></tr>`; }).join("");
  const money = [["Total", r.total != null ? peso(r.total) : "—"], ["Payment", r.pay_mode === "bill" ? "Bill" : r.pay_mode ? "Paid now" : "—"], ["Invoice", esc(r.invoice || "—")], ["By", esc(recWho(r) || "—")]];
  const gone = r.lines.filter(l => !Store.item(l.item)).length;
  return shell(r.supplier || "Delivery", esc(dayLong(r.day)), `
    <section class="card"><table class="t"><tbody>${money.map(([a, b]) => `<tr><td>${a}</td><td class="n">${b}</td></tr>`).join("")}</tbody></table></section>
    <section class="card"><h2>Items <span class="tiny mut">${r.lines.length}</span></h2>${rows ? `<table class="t"><tbody>${rows}</tbody></table>` : `<div class="mut small">No items yet, only the photo.</div>`}${r.photo ? thumb(r.photo, "big") : ""}</section>
    ${r.locked ? `<div class="alert warn">The office has already checked or paid this bill, so it cannot be changed here. Please ask Stefan.</div>`
      : `${gone ? `<div class="alert info">${gone} item${gone > 1 ? "s" : ""} of this delivery ${gone > 1 ? "are" : "is"} no longer in use, so it can only be deleted.</div>` : `<button class="btn primary full" onclick="recEdit('${esc(r.id)}')">Edit this delivery</button>`}${recDelCard("receipt", r.id)}`}`, { back: "#/records" });
}
function recEdit(id) { skRcEdit(id); if (rc && rc.edit === id) { rc.back = "#/records"; render(); } }
/* ---------- one count: correct a number, or empty it to take the item out of this count ---------- */
function recCount(id) {
  const c = S.counts.find(x => x.id === id); if (!c) return recGone();
  const ids = Object.keys(c.lines).sort((a, b) => { const x = Store.item(a), y = Store.item(b); return (x ? x.name : a).localeCompare(y ? y.name : b); });
  const rows = ids.map(k => { const it = Store.item(k); return `<tr><td>${esc(it ? it.name : k)}${c.text && c.text[k] ? `<div class="tiny mut">${esc(c.text[k])}</div>` : ""}</td><td class="n" style="white-space:nowrap">${it ? `<input class="in num recq" style="width:96px;display:inline-block" inputmode="decimal" data-id="${esc(k)}" value="${esc(String(c.lines[k]))}" aria-label="Counted ${esc(it.name)}"> ${esc(it.unit)}` : `${fmt(c.lines[k])} <span class="tiny mut">not in use</span>`}</td></tr>`; }).join("");
  return shell("Count", `${esc(dayLong(c.day))}${recWho(c) ? " · " + esc(recWho(c)) : ""}`, `
    <section class="card"><h2>Items <span class="tiny mut">${ids.length}</span></h2><div class="tiny mut" style="margin-bottom:8px">Change a number, then save. Empty box = this item was not counted.</div><table class="t"><tbody>${rows}</tbody></table>
      ${c.note ? `<div class="small" style="margin-top:8px">Note: ${esc(c.note)}</div>` : ""}</section>
    <button class="btn primary full" onclick="recCountSave('${esc(c.id)}')">Save the changes</button>${recDelCard("count", c.id)}`, { back: "#/records" });
}
function recSmall(id, yes) {   /* v0.76.0: the numbers just corrected are still under 30 g / ml */
  if (yes) document.querySelectorAll(".recq[data-small]").forEach(e => { const it = Store.item(e.dataset.id), q = Number(e.value.replace(/,/g, "")); if (it && smallQty(it.unit, q)) e.value = String(smallBig(q)); });   /* corrected by hand meanwhile: leave it */
  recCountSave(id, true); }
function recCountSave(id, sure) {
  const c = S.counts.find(x => x.id === id); if (!c) return;
  const ch = []; let bad = null;
  document.querySelectorAll(".recq").forEach(e => { const t = e.value.replace(/,/g, "").trim(), k = e.dataset.id; if (t === "") return ch.push([k, null]); const q = Number(t); if (!(q >= 0)) { bad = bad || e; return; } if (q !== c.lines[k]) ch.push([k, q]); });
  if (bad) { bad.focus(); return toast("Numbers only, 0 or more."); }
  if (!ch.length) return toast("Nothing changed.");
  const old = document.getElementById("recsmall"); if (old) old.remove();
  const sm = sure ? [] : ch.filter(([k, q]) => { const it = Store.item(k); return it && smallQty(it.unit, q); });
  if (sm.length) { document.querySelectorAll(".recq").forEach(e => { if (sm.some(x => x[0] === e.dataset.id)) e.dataset.small = "1"; else delete e.dataset.small; });
    const b = document.createElement("div"); b.id = "recsmall"; b.className = "alert warn"; b.style.margin = "10px 0";
    b.innerHTML = `<b>Grams or kilos?</b> Very little: ${sm.map(([k, q]) => `${esc(Store.item(k).name)} ${smallN(q)} ${esc(Store.item(k).unit)}`).join(", ")}.
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm primary" onclick="recSmall('${esc(id)}',true)">Change to ${sm.map(([k, q]) => `${smallN(smallBig(q))} ${esc(Store.item(k).unit)}`).join(", ")}</button><button class="btn sm" onclick="recSmall('${esc(id)}',false)">No, right as typed</button></div>`;
    const btn = document.querySelector('[onclick^="recCountSave"]'); btn.parentNode.insertBefore(b, btn); b.scrollIntoView({ block: "center" }); return; }
  if (ch.filter(x => x[1] == null).length === Object.keys(c.lines).length) return toast("All boxes are empty. Delete the count instead.");
  ch.forEach(([k, q]) => { if (q == null) { delete c.lines[k]; if (c.text) delete c.text[k]; if (c.var) delete c.var[k]; } else { c.lines[k] = q; if (c.text) delete c.text[k]; if (c.var && c.var[k]) c.var[k].counted = q; } });
  c.synced = false; save(); toast(`${ch.length} item${ch.length > 1 ? "s" : ""} corrected.`); go("#/records");
}
/* ---------- delete, with a reason, two taps ---------- */
function recDelCard(kind, id) {
  const sure = RECS.sure === kind + ":" + id, what = { receipt: "delivery", count: "count", transfer: "pull-out" }[kind];
  return `<section class="card"><h2>Delete this ${what}</h2><div class="field"><label for="recwhy">Why?</label><input class="in" id="recwhy" maxlength="200" placeholder="e.g. entered twice" value="${esc(sure ? RECS.why || "" : "")}"></div>
    <button class="btn ${sure ? "primary" : "ghost"} danger full" style="margin-top:8px" ${RECS.busy ? "disabled" : ""} onclick="recDelete('${kind}','${esc(id)}')">${RECS.busy ? "Deleting…" : sure ? "Yes, delete it" : "Delete"}</button>
    <div class="tiny mut" style="margin-top:6px">The stock is worked out again without it. A copy stays in the log.</div></section>`;
}
async function recDelete(kind, id) {
  const why = (document.getElementById("recwhy") || {}).value || ""; if (why.trim().length < 3) return toast("Write why.");
  const key = kind + ":" + id; if (RECS.sure !== key) { RECS.sure = key; RECS.why = why; render(); return; }
  const col = { receipt: "receipts", count: "counts", transfer: "transfers" }[kind];
  RECS.busy = true; RECS.why = why; render();
  if (!(window.OS_LOADED && window.OS_LOADED.dev) && typeof sb !== "undefined") { let r; try { r = await sb.rpc("os_delete_record", { p_kind: kind, p_id: id, p_why: why.trim() }); } catch (e) { r = { error: e }; } if (r.error) { RECS.busy = false; RECS.sure = null; render(); return toast("Not deleted: " + r.error.message); } }
  if (typeof Sync !== "undefined" && Sync.outbox) { Sync.outbox = Sync.outbox.filter(x => !(x.kind === kind && x.rec && x.rec.id === id)); if (Sync.snap) delete Sync.snap[key]; try { Sync.put(Sync.K.outbox, Sync.outbox); Sync.put(Sync.K.snap, Sync.snap); } catch (e) { } }
  S[col] = S[col].filter(x => x.id !== id); RECS.busy = false; RECS.sure = null; tr = null; save(); toast("Deleted."); RECS.tab = kind; go("#/records");
}
const recGone = () => shell("Records", "", `<div class="alert info">This record is gone.</div>`, { back: "#/records" });

/* ---------- v0.52 (2026-12-13, migration 079): "Open in app ›" on a ⚠️ delivery post in Slack: #/d/<delivery id>/<store> ----------
   Stefan, 13 Dec: one tap from Slack to the fix. The owners and the Admin officer land on the delivery in Records (switching store
   first if needed); a store login lands on the delivery in Receive, to add the items or correct it. The address is replaced, not
   added, so Back does not bounce into the link again. */
function viewDeliveryLink(id, store) {
  id = decodeURIComponent(id || ""); store = String(store || "").toUpperCase();
  const r = (S.receipts || []).find(x => x.id === id);
  const canSwitch = !["lead", "crew"].includes(role()) && typeof curStore === "function";
  if (!r && store && canSwitch && curStore() !== store && (S.locations || []).some(l => l.code === store)) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ on: [store], rec: store })); } catch (e) { }
    setTimeout(() => location.reload(), 60);
    return shell("Delivery", "", `<div class="mut small">Switching to ${esc(store)}…</div>`);
  }
  if (!r) return shell("Delivery", "", `<div class="alert info">This delivery is not in ${esc(skStoreName())}'s list. It may have been deleted, or it is older than the app keeps here.</div>`, { back: "#/today" });
  if (recOK()) { setTimeout(() => location.replace("#/records/receipt/" + encodeURIComponent(id)), 0); return shell("Delivery", "", `<div class="mut small">Opening…</div>`); }
  if (r.locked) return shell(r.supplier || "Delivery", esc(dayLong(r.day)), `<div class="alert warn">The office has already checked or paid this bill, so it cannot be changed here. Please ask Hannah.</div>`, { back: "#/today" });
  setTimeout(() => { history.replaceState(null, "", "#/receive"); skRcEdit(id); if ((r.lines || []).length && rc && rc.edit === id) { rc.back = "#/today"; render(); } }, 0);   /* items already in: "Edit delivery"; none: "Add the items" */
  return shell("Delivery", "", `<div class="mut small">Opening…</div>`);
}
