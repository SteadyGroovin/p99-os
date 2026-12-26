/* prep-v2.js — Batches: what the kitchen made from a batch recipe (v0.73.0, 2026-12-26, migration 101).
   Sales take dough, batter and sauces off the stock; a batch puts them on and takes its ingredients off. Until now nothing could be entered.
   Some recipes are written for several mixes at once (crepe batter: "makes 3 batches", 8.1 kg), so the word "batch" alone would book three times too much:
   the buttons and the result always show the weight or the pieces made. Direct save, no outbox: without internet it says "not saved" and keeps the form. */
const BT = { store: null, state: "idle", data: null, err: null, pick: null, n: "", cid: null, busy: false };
const btQty = (q, u) => { q = +q || 0; const big = (u === "g" || u === "ml") && q >= 1000; return `${fmt(big ? q / 1000 : q >= 100 ? Math.round(q) : q)} ${big ? (u === "g" ? "kg" : "L") : u || ""}`.trim(); };
const btRec = id => ((BT.data && BT.data.recipes) || []).find(r => r.id === id);
const btPieces = r => +r.yield === 1;   /* one recipe = one piece (beef patty): ask for pieces */
const btN = () => { const v = parseFloat(String(BT.n).replace(/,/g, ".")); return v > 0 ? v : null; };
const btTime = iso => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const btHere = () => /^#\/batches/.test(location.hash || "");
function btLoad(force) {
  const st = skStore(); if (BT.store !== st) { Object.assign(BT, { store: st, state: "idle", data: null, pick: null, n: "", cid: null }); }
  if (BT.state === "loading" || (!force && BT.state !== "idle") || typeof sb === "undefined") return;
  BT.state = "loading";
  sb.rpc("os_prep", { p_store: st }).then(({ data, error }) => ({ data, error }), e => ({ error: e })).then(({ data, error }) => {
    if (BT.store !== st) return;
    if (error || !data) { BT.state = "fail"; BT.err = (error && error.message) || "no answer"; } else { BT.state = "ok"; BT.err = null; BT.data = data; }
    const a = document.activeElement; if (btHere() && !(a && a.id === "btn-n")) render(); });
}
function btPick(id) { BT.pick = id; BT.n = ""; BT.cid = null; render(); window.scrollTo(0, 0); }
function btSet(n) { BT.n = String(n); render(); }
/* 1/3 steps for a recipe written as "makes 3 batches", else halves */
function btSteps(r) { const m = /makes (\d) batches/i.exec(r.notes || ""), k = m && +m[1] > 1 ? +m[1] : 2, L = []; for (let i = 1; i < k; i++) L.push([Math.round(i / k * 1e4) / 1e4, k === 2 ? "½" : k === 3 ? ["⅓", "⅔"][i - 1] : `${i}/${k}`]); return L.concat([[1, "1"], [2, "2"]]); }
function btResult(r) {
  const n = btN(); if (!n) return `<div class="small mut">${btPieces(r) ? "Type how many pieces you made." : "Tap or type how much you made."}</div>`;
  return `${r.yield ? `<div class="btmade"><span class="small mut">You made</span><b class="num">${esc(btQty(n * r.yield, r.unit))}</b></div>` : ""}
    <div class="small mut">Goes off the stock:</div><table class="t"><tbody>${r.lines.map(l => `<tr><td>${esc(l.name)}</td><td class="n num">${esc(btQty(n * l.qty, l.unit))}</td></tr>`).join("")}</tbody></table>`;
}
function btLive(v) { BT.n = v; const r = btRec(BT.pick), el = $("#btres"); if (r && el) el.innerHTML = btResult(r); document.querySelectorAll(".btstep").forEach(b => b.classList.toggle("on", +b.dataset.n === btN())); const s = $("#btsave"); if (s) s.disabled = !btN() || BT.busy; }
function btSave() {
  const r = btRec(BT.pick), n = btN(); if (!r || !n || BT.busy) return;
  const made = r.yield ? btQty(n * r.yield, r.unit) : `${fmt(n)} × the recipe`;
  if (n > (btPieces(r) ? 1000 : 20)) return toast("Too much for one entry. Check the number.");
  const last = (BT.data.runs || []).find(x => x.recipe === r.id && Date.now() - new Date(x.at) < 30 * 60e3);
  if (!BT.cid && last && !confirm(`${r.name} was already entered at ${btTime(last.at)}. Is this another one?`)) return;
  if (!BT.cid && !btPieces(r) && n > 4 && !confirm(`${made} of ${r.name}. Is that right?`)) return;
  BT.cid = BT.cid || mrUUID(); BT.busy = true; render();
  sb.rpc("os_prep_save", { p: { store: BT.store, recipe: r.id, batches: n, client_id: BT.cid } }).then(({ error }) => ({ error }), e => ({ error: e })).then(({ error }) => {
    BT.busy = false;
    if (error) { BT.saveErr = /fetch|network|load failed/i.test(error.message || "") ? "No internet. Not saved yet: tap Save again." : error.message || "Not saved. Tap Save again."; render(); return; }
    BT.saveErr = null; BT.pick = null; BT.n = ""; BT.cid = null; toast(`Saved: ${made} ${r.name}`); btLoad(true); render(); });
}
function btDel(id) {
  const x = (BT.data.runs || []).find(y => y.id === id); if (!x || BT.busy || !sure(`Delete ${x.name}, ${btTime(x.at)}? The stock goes back to before.`)) return;
  BT.busy = true; sb.rpc("os_prep_delete", { p_id: id }).then(({ error }) => ({ error }), e => ({ error: e })).then(({ error }) => { BT.busy = false; toast(error ? "Not deleted: " + (error.message || "no internet") : "Deleted"); btLoad(true); render(); });
}
function viewBatches() {
  if (!canOpen("batches")) return shell("Batches", "", `<div class="alert info">For the store leads and the office.</div>`, { back: homeHref() });
  btLoad(); const sub = typeof skStoreName === "function" ? skStoreName() : BT.store;
  if (!BT.data) return shell("Batches", esc(sub), `<section class="card"><div class="mut">${BT.state === "fail" ? `Could not load: ${esc(BT.err)}. <button class="btn sm" onclick="btLoad(true);render()">Try again</button>` : "Loading…"}</div></section>`, { back: "#/stock" });
  const D = BT.data, r = btRec(BT.pick);
  if (r) return shell(esc(r.name), "new batch", `<section class="card btf">
      ${r.yield && !btPieces(r) ? `<div class="small">1 full recipe makes <b>${esc(btQty(r.yield, r.unit))}</b>.</div>` : ""}
      ${btPieces(r) ? "" : `<div class="field"><label>How many full recipes?</label><div class="btsteps">${btSteps(r).map(([n, l]) => `<button class="btn btstep ${btN() === n ? "on" : ""}" data-n="${n}" onclick="btSet(${n})"><b>${l}</b>${r.yield ? `<span class="tiny">${esc(btQty(n * r.yield, r.unit))}</span>` : ""}</button>`).join("")}</div></div>`}
      <div class="field"><label for="btn-n">${btPieces(r) ? "How many pieces?" : "Or type the number"}</label><input class="in num" id="btn-n" inputmode="decimal" value="${esc(BT.n)}" placeholder="${btPieces(r) ? "e.g. 40" : "e.g. 1.5"}" oninput="btLive(this.value)"></div>
      <div id="btres">${btResult(r)}</div>
      ${BT.saveErr ? `<div class="alert warn">${esc(BT.saveErr)}</div>` : ""}
      <button class="btn primary full" id="btsave" ${btN() && !BT.busy ? "" : "disabled"} onclick="btSave()">${BT.busy ? "Saving…" : "Save"}</button>
      <button class="btn ghost full" onclick="btPick(null)">Back</button></section>`, { back: "#/batches" });
  if (!D.recipes.length) return shell("Batches", esc(sub), `<section class="card"><div class="mut">No batch recipes for this store.</div></section>`, { back: "#/stock" });
  const all = role() === "master" || role() === "officer", days = [...new Set(D.runs.map(x => x.day))];
  return shell("Batches", esc(sub), `<div class="alert info">Enter a batch right after you make it, and before you count.</div>
    <section class="card"><h2>What did you make?</h2><div class="list">${D.recipes.map(x => `<button class="row tap" onclick="btPick('${x.id}')"><div class="main"><div class="name">${esc(x.name)}</div><div class="meta">${btPieces(x) ? "by the piece" : x.yield ? `1 full recipe = ${esc(btQty(x.yield, x.unit))}` : esc(x.lines.map(l => l.name).slice(0, 2).join(", "))}</div></div><span class="chev">${ic("chevron-right")}</span></button>`).join("")}</div></section>
    <section class="card"><h2>Made <span class="tiny mut">last 14 days</span></h2>${D.runs.length ? days.map(d => `<div class="txday">${esc(dayName(d))}</div><div class="list">${D.runs.filter(x => x.day === d).map(x => `<div class="row"><div class="main"><div class="name">${esc(x.name)}</div><div class="meta">${btTime(x.at)}${x.by ? " · " + esc(x.by) : ""}</div></div><b class="num">${x.made ? esc(btQty(x.made, x.unit)) : fmt(+x.batches) + " ×"}</b>${all || d === D.day ? `<button class="btn sm" data-hold="Hold the button to delete" aria-label="Delete ${esc(x.name)}" onclick="btDel('${x.id}')">Delete</button>` : ""}</div>`).join("")}</div>`).join("") : `<div class="mut small">Nothing entered yet.</div>`}</section>`, { back: "#/stock" });
}
