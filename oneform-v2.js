/* oneform-v2.js — the one form for an expense or a bill (2026-12-15; Stefan after recording an expense: "why is it so different than
   recording a bill? Quantities are also very important, it's the same thing ... It's very overwhelming"; after the test on the dev page: "Yes, feels right").
   Finding: the old Expense form had no item lines (45 expenses since 13 Dec, 26 of them goods, none with a quantity the app can use).
   QuickBooks and Zoho Books use one record for a purchase: who and where, lines, paid now or later. Four short steps:
     1 Where   store, supplier, day, SI number
     2 Lines   an item of that store (quantity, unit, amount) or a cost without an item (transport, a utility bill)
     3 Payment paid now (which box) or bill (pay later)
     4 Photo   and a summary, then Save
   Saving uses what the database already has (os_submit, no migration):
     item lines  -> one receipt, kind 'purchase' (paid now) or 'delivery' (bill), with lines: stock moves like a store's Receive
     a cost line -> one receipt each, kind 'other' with its category, like the old Expense form
   A receipt with goods and a cost is therefore kept as two records with the same supplier, day, payment and photo; the SI number
   sits on the goods. Each record has a fixed id, so saving again after an error never doubles it.
   The item list is the chosen store's (table item, readable by every member). Head Office, Doner House, O KOKO and Steampunk
   have no item list: there every line is a cost with its details. On the dev page the sample items stand in and nothing is saved. */
const OF_ITEMS = {};   /* store -> { state: 'loading' | 'ok' | 'fail', list, err } */
const OF_STEPS = ["Where", "Lines", "Payment", "Photo"];
const OF_CSS = `<style>.of-steps{display:flex;gap:6px;margin-bottom:12px}.of-steps button{flex:1;min-width:0;border:1px solid var(--line,#333);background:transparent;color:inherit;border-radius:10px;padding:7px 4px;font:inherit;font-size:12px;font-weight:600;opacity:.6}
  .of-steps button.on{opacity:1;border-color:var(--acc,#FF4A1C)}.of-steps button.ok{opacity:1}.of-steps b{display:block;font-size:11px;opacity:.7}
  .of-steps.slim{gap:4px;margin-bottom:10px}.of-steps.slim button{padding:5px 2px;border-radius:8px;display:flex;gap:4px;justify-content:center;align-items:baseline;white-space:nowrap}.of-steps.slim b{display:inline}
  .of-line{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line,#333)}.of-line .m{flex:1;min-width:0}.of-line .a{flex:none;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
  .of-res{display:flex;flex-direction:column;gap:6px;margin-top:8px}.of-res button{text-align:left}.of-row{display:flex;gap:8px}.of-row>*{flex:1;min-width:0}
  .of-nav{display:flex;gap:8px;margin-top:14px}.of-nav .btn{flex:1}.of-sum td{padding:5px 0;vertical-align:top}.of-sum td:first-child{opacity:.65;padding-right:12px;white-space:nowrap}.of-tot{display:flex;justify-content:space-between;font-weight:700;padding-top:10px}</style>`;
const ofStoreName = k => (SP_ORDER.find(x => x[0] === k) || [k, fdStoreName(k)])[1];
const ofKnownSup = n => SUPPLIERS.some(s => s.toLowerCase() === String(n || "").trim().toLowerCase());
function ofStart(mode) {
  let keep = {}; try { keep = JSON.parse(localStorage.getItem(SP_KEY) || "{}"); } catch (e) { }
  FD.one = { id: "rc-" + Date.now(), step: 0, store: keep.store || "MCC", day: (FD.sp && FD.sp.day) || today(), supplier: "", invoice: "", lines: [], add: null, n: 0,
    pay_mode: mode || "paid_now", pay_source: FD_POTS.some(p => p[0] === keep.from) ? keep.from : "office_fund", photo: null, busy: false, err: "" };
  ofLoadItems(FD.one.store); render(); window.scrollTo(0, 0);
}
/* the chosen store's items. A unit is [name, how many count units it holds]; the database turns it into stock the same way (os_item_base) */
async function ofLoadItems(store) {
  const c = OF_ITEMS[store]; if (c && (c.state === "ok" || c.state === "loading")) return;
  if (fdDev()) { OF_ITEMS[store] = { state: "ok", list: ITEMS.filter(i => !/^prep/.test(i.cat)).map(i => ({ code: i.id, name: i.name, unit: i.unit, units: [[i.unit, 1]].concat(i.buyUnit && i.buyQty && i.buyUnit !== i.unit ? [[i.buyUnit, i.buyQty]] : []) })) }; return; }
  OF_ITEMS[store] = { state: "loading", list: [] };
  const r = await sb.from("item").select("code,name,category,base_unit,pack_unit,pack_qty,case_unit,case_qty").eq("store", store).neq("active", false).order("name");
  if (r.error) OF_ITEMS[store] = { state: "fail", list: [], err: r.error.message || String(r.error) };
  else OF_ITEMS[store] = { state: "ok", list: (r.data || []).filter(d => d.code && !/^prep/i.test(d.category || "")).map(d => {
    const unit = d.pack_unit || d.base_unit, units = [[unit, 1]];
    if (d.pack_unit && +d.pack_qty > 0 && d.base_unit && d.base_unit !== d.pack_unit) units.push([d.base_unit, 1 / +d.pack_qty]);
    if (d.case_unit && +d.case_qty > 0 && d.case_unit !== unit) units.push([d.case_unit, +d.case_qty]);
    return { code: d.code, name: d.name, unit, units }; }) };
  if (FD.one && FD.one.store === store && /^#\/spend/.test(location.hash)) { render(); if (FD.one.add && FD.one.add.type === "pick") ofFilter(""); }
}
const ofList = () => (OF_ITEMS[FD.one.store] || { list: [] }).list;
const ofItem = code => ofList().find(i => i.code === code) || { code, name: code, unit: "", units: [["", 1]] };
function ofStore(k) {
  const o = FD.one; if (o.store === k) return;
  if (o.lines.some(l => l.type === "item") && !confirm("The item lines belong to " + ofStoreName(o.store) + ". Change the store and remove them?")) return;
  o.lines = o.lines.filter(l => l.type !== "item");
  const lost = o.lines.filter(l => l.type === "cost" && !acMove(k, l.account)).length;   /* v0.61.0: a cost line follows to the new store's accounts, or is dropped when it has no match there */
  o.lines = o.lines.filter(l => l.type !== "cost" || acMove(k, l.account)); o.lines.forEach(l => { if (l.type === "cost") l.account = acMove(k, l.account); });
  if (lost) toast(lost + " cost line" + (lost === 1 ? "" : "s") + " removed: pick the kind of cost again for this store.");
  o.store = k; o.add = null; ofLoadItems(k); render();
}
/* v0.67.0 (Hannah, 18 Dec: "some receipts include additional VAT ... the total does not match the receipt"): a tick adds 12 % on top of the lines,
   as Receive already accepts it. The line prices stay as printed; the total of each saved part carries its share of the VAT. */
const ofNet = () => fdR(FD.one.lines.reduce((a, l) => a + (+l.amt || 0), 0));
const ofVat = () => FD.one.vat ? fdR(ofNet() * 0.12) : 0;
const ofTotal = () => fdR(ofNet() + ofVat());
const ofCostText = l => `${l.label}${l.what ? " - " + l.what : ""}`;
const ofLineText = l => l.type === "item" ? `${fmt(+l.qty)} ${l.unit} ${l.name}` : ofCostText(l);
/* v0.65.0 (migration 093; Stefan, 17 Dec): the catch-up from November. Up to the clean cut an entry may be saved without the paper;
   it carries a "no receipt" mark (Expense page, "No receipt yet"). From the day after the cut the photo rule is back; the database refuses the mark too. */
const OF_CUT = "2026-12-20";
const ofNoPaper = () => !!FD.one.nopaper && !FD.one.photo && FD.one.day <= OF_CUT;
const ofNeedPhoto = () => !ofNoPaper() && (FD.one.pay_mode === "bill" || ofTotal() >= 500);
function ofStepOk(i) {
  const o = FD.one;
  if (i === 0) return !!o.store && !!o.day && o.day <= today();
  if (i === 1) return o.lines.length > 0;
  if (i === 2) return o.pay_mode === "bill" ? ofKnownSup(o.supplier) : !!o.pay_source;
  return !ofNeedPhoto() || !!o.photo;
}
function ofNeed() {
  const o = FD.one, n = [];
  if (!o.lines.length) n.push("at least one line");
  if (o.pay_mode === "bill" && !ofKnownSup(o.supplier)) n.push("a supplier from the list (step 1)");
  else if (!o.supplier.trim() && o.lines.some(l => l.type === "item")) n.push("the supplier or shop (step 1)");
  if (ofNeedPhoto() && !o.photo) n.push(o.pay_mode === "bill" ? "a photo of the invoice" : "a photo of the receipt (₱500 and up)");
  return n;
}
function ofGo(i) { const o = FD.one; o.step = Math.max(0, Math.min(3, i)); o.add = null; o.err = ""; render(); window.scrollTo(0, 0); if (o.step === 3) ofSameCheck(); }
/* v0.70.0 (migration 098_same_entry; Stefan, 20 Dec, after two double entries: "Build the warning"): before saving, the form asks whether the same store,
   supplier, day and amount is already in, and shows that entry. "No, another one" lets it through; a check that fails never stops a save. */
const ofSameKey = () => { const o = FD.one; return JSON.stringify([o.store, o.supplier.trim().toLowerCase(), o.day, o.invoice.trim(), !!o.vat, o.lines.map(l => [l.amt, l.type === "cost" ? ofCostText(l) : ""])]); };
const ofSameOpen = () => { const o = FD.one, s = o.same; return !!s && s.key === ofSameKey() && s.list.length > 0 && o.sameOk !== ofSameId(s); };
const ofSameId = s => s.key + s.list.map(r => r.ref).join();   /* "another one" counts for the entries that were shown, not for one that comes in later */
async function ofSameCheck(again) {
  const o = FD.one; if (!o || !o.lines.length) return; const key = ofSameKey(); if (!again && o.same && o.same.key === key) return;
  const recs = ofRecords(null), args = { p_store: o.store, p_supplier: o.supplier.trim() || null, p_day: o.day, p_amounts: [...new Set([ofTotal(), ...recs.map(r => r.total)])], p_invoice: o.invoice.trim() || null,
    p_texts: recs.filter(r => r.kind === "other").map(r => r.description), p_client: o.id };
  let list = null;
  if (fdDev()) list = ofSameDev(args); else { try { const r = await sb.rpc("os_same_entry", args); if (!r.error) list = r.data || []; } catch (e) { } }
  if (FD.one !== o || !list || ofSameKey() !== key) return;
  o.same = { key, list }; if (list.length && o.step === 3) render();
}
const ofSameDev = a => ((FD.data && FD.data.rows) || []).filter(r => r.kind === "spent" && r.store === a.p_store && r.day === a.p_day && a.p_amounts.includes(fdR(-r.amount)) && String(r.supplier || "").toLowerCase() === (a.p_supplier || "").toLowerCase()
  && (a.p_supplier || a.p_texts.includes(r.item)) && !(a.p_invoice && r.invoice && a.p_invoice !== r.invoice)).map(r => ({ ref: r.ref, total: -r.amount, invoice: r.invoice, pay_mode: "paid_now", at: r.at, by: r.by, what: r.item || r.what }));   /* the test page looks in its sample list */
const sameEntryRows = L => L.map(r => `<div style="margin-top:6px;overflow-wrap:anywhere"><b>${fdP(+r.total)}</b> · ${esc(r.what || "no text")}<div class="tiny">${r.by ? "entered by " + esc(r.by) : "entered"}${r.at ? " · " + esc(new Date(r.at).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })) : ""} · ${r.pay_mode === "bill" ? "bill" : "paid now"} · ${r.invoice ? "no. " + esc(r.invoice) : "no number"}${r.items === false && r.needItems ? ` · <b>no items: the stock did not go up. Tell the office.</b>` : ""}</div></div>`).join("");   /* also used by Receive (stock-v2.js) */
function ofSameBox() {
  const o = FD.one; if (!ofSameOpen()) return ""; const L = o.same.list;
  return `<div class="alert warn" style="margin-top:12px"><b>Already entered?</b> ${esc(ofStoreName(o.store))} has ${L.length === 1 ? "an entry" : L.length + " entries"} with the same ${o.supplier.trim() ? "supplier, " : ""}day and amount:
    ${sameEntryRows(L)}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm primary" onclick="ofSameYes()">Same one: do not save</button><button class="btn sm" onclick="FD.one.sameOk=ofSameId(FD.one.same);render()">No, another one</button></div></div>`;
}
function ofSameYes() { FD.one = null; toast("Not saved. The entry that is already in stays."); render(); window.scrollTo(0, 0); }
function ofFilter(q) {   /* the result list is redrawn alone, so the search box keeps the cursor */
  const el = document.getElementById("ofres"); if (!el) return; q = (q || "").trim().toLowerCase();
  const c = OF_ITEMS[FD.one.store] || {};
  if (c.state === "loading") { el.innerHTML = `<div class="mut small">Loading the items of ${esc(ofStoreName(FD.one.store))}…</div>`; return; }
  const list = ofList().filter(i => !q || i.name.toLowerCase().includes(q)).slice(0, q ? 8 : 6);
  el.innerHTML = list.length ? list.map(i => `<button class="btn" onclick="ofPick('${esc(i.code)}')">${esc(i.name)} <span class="tiny mut">${esc(i.unit)}</span></button>`).join("")
    : `<div class="mut small">No item with that name in ${esc(ofStoreName(FD.one.store))}. Use "Cost without item" and write what it is.</div>`;
}
function ofPick(code) { const it = ofItem(code); FD.one.add = { type: "item", item: code, qty: "", unit: it.unit, amt: "" }; render(); setTimeout(() => { const e = document.getElementById("ofqty"); if (e) e.focus(); }, 50); }
/* v0.66.0 (Stefan, 17 Dec, after the look at December: 59 of 67 office entries were goods typed as a cost, so no quantity and no stock):
   an account for food, drinks or packaging (50xx of a store with an item list) asks for the item. "Not in the item list" lets the line through. */
const ofGoods = code => /^(bk|mcc|dc|mcbc|p99)-50[0-6]\d$/.test(code || "");
const ofSteer = a => !!a && a.type === "cost" && ofGoods(a.account) && ofList().length > 0;
function ofAddLine() {
  const o = FD.one, a = o.add; if (!a) return;
  if (a.type === "item") { if (!(+a.qty > 0)) return toast("Type the quantity."); if (!(+a.amt > 0)) return toast("Type the amount of this line.");
    if (smallQty(a.unit, +a.qty) && a.smallOk !== +a.qty) { a.ask = true; return render(); }   /* v0.76.0: grams or kilos? */
    const it = ofItem(a.item), f = (it.units.find(u => u[0] === a.unit) || [0, 1])[1];
    o.lines.push({ uid: ++o.n, type: "item", item: a.item, name: it.name, qty: +a.qty, unit: a.unit, count: fdR(+a.qty * f), countUnit: it.unit, amt: fdR(+a.amt) }); }
  else { if (!a.account) return toast("Pick what kind of cost it is."); if (ofSteer(a) && !a.noitem) return toast("Goods go in as an item. Tap Pick the item, or tick Not in the item list."); if (!(+a.amt > 0)) return toast("Type the amount.");
    if (!(a.what || "").trim() && a.other) return toast("Write what it was.");
    o.lines.push({ uid: ++o.n, type: "cost", label: a.label, account: a.account, what: (a.what || "").trim(), amt: fdR(+a.amt) }); }
  o.add = null; render();
}
function ofSmall(yes) { const a = FD.one.add; if (yes && smallQty(a.unit, +a.qty)) a.qty = String(smallBig(+a.qty)); /* corrected by hand meanwhile: leave it */ a.smallOk = +a.qty; a.ask = false; ofAddLine(); }
function ofLinesStep() {
  const o = FD.one, a = o.add, c = OF_ITEMS[o.store] || { state: "loading", list: [] }, has = c.list.length > 0;
  const lines = o.lines.map((l, i) => `<div class="of-line"><div class="m"><div>${esc(ofLineText(l))}</div><div class="tiny mut">${l.type === "item" ? `${fdP(l.amt / l.qty)} per ${esc(l.unit)}${l.unit !== l.countUnit ? ` · ${fmt(l.count)} ${esc(l.countUnit)} into stock` : " · into stock"}` : "cost, not stock"}</div></div>
      <div class="a">${fdP(l.amt)}</div><button class="btn ghost sm" aria-label="Remove line" onclick="FD.one.lines.splice(${i},1);render()">${ic("x-close")}</button></div>`).join("");
  let form = "";
  if (a && a.type === "pick") form = `<div class="field" style="margin-top:12px"><label>Which item of ${esc(ofStoreName(o.store))}</label><input class="in" id="ofq" placeholder="type a name, e.g. egg" oninput="ofFilter(this.value)"><div class="of-res" id="ofres"></div></div>
      <button class="btn ghost sm" onclick="FD.one.add=null;render()">Cancel</button>`;
  else if (a && a.type === "item") { const it = ofItem(a.item), us = it.units;
    const lp = (fdDev() || (typeof OS_STORE !== "undefined" && OS_STORE === o.store)) && Store.item(a.item) ? Store.lastPrice(a.item) : null;
    form = `<div style="margin-top:12px"><b>${esc(it.name)}</b>${lp ? ` <span class="tiny mut">last ${fdP(lp.price)} per ${esc(it.unit)}</span>` : ""}</div>
      <div class="of-row" style="margin-top:8px"><div class="field"><label>Quantity</label><input class="in num" id="ofqty" inputmode="decimal" placeholder="0" value="${esc(String(a.qty))}" oninput="FD.one.add.qty=this.value"></div>
        <div class="field"><label>Unit</label>${us.length > 1 ? `<select class="in" onchange="FD.one.add.unit=this.value">${us.map(([u, f]) => `<option value="${esc(u)}" ${a.unit === u ? "selected" : ""}>${esc(u)}${f > 1 ? ` (${fmt(f)} ${esc(it.unit)})` : ""}</option>`).join("")}</select>` : `<input class="in" value="${esc(it.unit)}" disabled>`}</div>
        <div class="field"><label>Amount ₱</label><input class="in num" inputmode="decimal" placeholder="0.00" value="${esc(String(a.amt))}" oninput="FD.one.add.amt=this.value" onkeydown="if(event.key==='Enter')ofAddLine()"></div></div>
      ${a.ask && smallQty(a.unit, +a.qty) ? smallBox(a.unit, +a.qty, "ofSmall(true)", "ofSmall(false)", "FD.one.add.ask=false;FD.one.add.qty='';render();setTimeout(()=>{const e=document.getElementById('ofqty');if(e)e.focus()},50)") : `<div class="of-nav"><button class="btn primary" onclick="ofAddLine()">Add line</button><button class="btn ghost" onclick="FD.one.add=null;render()">Cancel</button></div>`}`; }
  else if (a && a.type === "cost") { const quick = SP_QUICK.map(([l, c2]) => [l, acQuick(o.store, c2)]).filter(q => q[1]);   /* v0.61.0: the chosen store's own accounts */
    form = `<div class="field" style="margin-top:12px"><label>What kind of cost${acHasChart(o.store) ? ` <span class="tiny mut">· accounts of ${esc(ofStoreName(o.store))}</span>` : ""}</label><div class="chips">${quick.map(([l, q]) => `<button class="chip ${a.label === l && !a.other ? "info" : ""}" onclick="Object.assign(FD.one.add,{label:'${l}',account:'${esc(q.code)}',other:false});render()">${esc(l)}</button>`).join("")}<button class="chip ${a.other ? "info" : ""}" onclick="Object.assign(FD.one.add,{label:'',account:'',other:true});render()">Other</button></div>
        ${a.other ? `<select class="in" style="margin-top:8px" onchange="FD.one.add.account=this.value;FD.one.add.label=this.value?this.selectedOptions[0].text.replace(/^\\d{4} · /,''):'';render()">${acOptions(o.store, a.account)}</select>` : ""}
        ${ofSteer(a) ? `<div class="alert warn" style="margin-top:8px"><div><b>Goods go in as an item.</b> Then the quantity is kept and the stock of ${esc(ofStoreName(o.store))} goes up.</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:8px"><button class="btn sm primary" onclick="FD.one.add={type:'pick'};render();setTimeout(()=>{ofFilter('');const e=document.getElementById('ofq');if(e)e.focus()},50)">Pick the item</button>
            <label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" ${a.noitem ? "checked" : ""} onchange="FD.one.add.noitem=this.checked"> Not in the item list</label></div></div>` : ""}</div>
      <div class="of-row"><div class="field" style="flex:2"><label>Details</label><input class="in" placeholder="${a.label === "Transport" ? "who and why" : "e.g. 5 kg banana"}" value="${esc(a.what || "")}" oninput="FD.one.add.what=this.value"></div>
        <div class="field"><label>Amount ₱</label><input class="in num" inputmode="decimal" placeholder="0.00" value="${esc(String(a.amt))}" oninput="FD.one.add.amt=this.value" onkeydown="if(event.key==='Enter')ofAddLine()"></div></div>
      <div class="of-nav"><button class="btn primary" onclick="ofAddLine()">Add line</button><button class="btn ghost" onclick="FD.one.add=null;render()">Cancel</button></div>`; }
  else form = `<div class="of-nav"><button class="btn" ${has ? "" : "disabled"} onclick="FD.one.add={type:'pick'};render();setTimeout(()=>{ofFilter('');const e=document.getElementById('ofq');if(e)e.focus()},50)">+ Item</button>
      <button class="btn" onclick="FD.one.add={type:'cost',label:'',account:'',what:'',amt:''};render()">+ Cost without item</button></div>
      <div class="tiny mut" style="margin-top:6px">${c.state === "loading" ? `Loading the items of ${esc(ofStoreName(o.store))}…` : c.state === "fail" ? `The item list did not load (${esc(c.err || "")}). <a href="#" onclick="delete OF_ITEMS['${o.store}'];ofLoadItems('${o.store}');render();return false">Try again</a>`
        : has ? "Item: goods with a quantity (eggs, beef, cups). Cost without item: transport, a utility bill, a repair." : `${esc(ofStoreName(o.store))} has no item list in the app. Use "Cost without item" and write what it is, with the quantity.`}</div>`;
  return `<section class="card"><h2>What is on the receipt <span class="tiny mut">${o.lines.length} line${o.lines.length === 1 ? "" : "s"}</span></h2>
    ${lines || `<div class="mut small">No lines yet.</div>`}${o.lines.length ? `${o.vat ? `<div class="of-tot" style="font-weight:400"><span>Lines</span><span>${fdP(ofNet())}</span></div><div class="of-tot" style="font-weight:400;border:0;margin-top:0;padding-top:0"><span>12% VAT on top</span><span>${fdP(ofVat())}</span></div>` : ""}<div class="of-tot"><span>Total</span><span>${fdP(ofTotal())}</span></div>
      <label class="small" style="display:flex;gap:8px;align-items:flex-start;margin-top:8px"><input type="checkbox" ${o.vat ? "checked" : ""} onchange="FD.one.vat=this.checked;render()"><span>The receipt adds 12% VAT on top <span class="tiny mut">· tick only when the total on the paper is higher than the lines.</span></span></label>` : ""}${form}</section>`;
}
function viewOneForm() {
  const o = FD.one, st = o.step, dev = fdDev();
  const slim = typeof ui2 === "function" && ui2();   /* UI cleanup test (nav-v2.js): one slim step line, the store as a drop-down */
  const strip = `<div class="of-steps${slim ? " slim" : ""}">${OF_STEPS.map((l, i) => `<button class="${st === i ? "on" : ""} ${i < st && ofStepOk(i) ? "ok" : ""}" onclick="ofGo(${i})"><b>${i < st && ofStepOk(i) ? "✓" : i + 1}</b>${l}</button>`).join("")}</div>`;
  let body = "";
  if (st === 0) { const theirs = ((FD.data && FD.data.store_paid) || []).filter(r => r.store === o.store).length;
    body = `<section class="card"><h2>Where and from whom</h2>
      <div class="field"><label>For which store</label>${slim ? `<select class="in" onchange="ofStore(this.value);render()">${SP_ORDER.map(([k, l]) => `<option value="${k}" ${o.store === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`
        : `<div class="chips">${SP_ORDER.map(([k, l]) => `<button class="chip ${o.store === k ? "info" : ""}" onclick="ofStore('${k}')">${esc(l)}</button>`).join("")}</div>`}
        ${theirs ? `<div class="tiny mut" style="margin-top:6px">${esc(ofStoreName(o.store))} already entered ${theirs} purchase${theirs === 1 ? "" : "s"} paid from store cash. If this is one of them, do not enter it again: go back and tap <b>I paid this</b>.</div>` : ""}</div>
      <div class="field"><label>Supplier or shop</label><input class="in" list="ofsup" placeholder="type to search, or write the name" value="${esc(o.supplier)}" oninput="FD.one.supplier=this.value"><datalist id="ofsup">${SUPPLIERS.map(s => `<option value="${esc(s)}">`).join("")}</datalist>
        <div class="tiny mut" style="margin-top:4px">Leave empty for transport and other costs without a receipt.</div></div>
      <div class="of-row"><div class="field"><label>Day on the receipt</label><input class="in" type="date" max="${today()}" value="${esc(o.day)}" onchange="FD.one.day=this.value||today()"></div>
        <div class="field"><label>SI / OR number</label><input class="in" placeholder="if any" value="${esc(o.invoice)}" oninput="FD.one.invoice=this.value"></div></div></section>`; }
  else if (st === 1) body = ofLinesStep();
  else if (st === 2) { const pot = fdPot(o.pay_source);
    body = `<section class="card"><h2>Payment</h2>
      <div class="seg"><button class="btn ${o.pay_mode === "paid_now" ? "on" : ""}" onclick="FD.one.pay_mode='paid_now';render()">Paid now</button><button class="btn ${o.pay_mode === "bill" ? "on" : ""}" onclick="FD.one.pay_mode='bill';render()">Bill (pay later)</button></div>${o.pay_mode === "bill" && SUPPLIER_INFO[o.supplier] && SUPPLIER_INFO[o.supplier].pay_mode === "paid_now" ? `<div class="alert warn" style="margin-top:8px">${esc(o.supplier)} is normally paid in cash. Pick Bill only if nobody has paid it yet.</div>` : ""}
      ${o.pay_mode === "paid_now" ? `<div class="field" style="margin-top:12px"><label>Paid from</label><div class="chips">${FD_POTS.map(([k, l]) => `<button class="chip ${o.pay_source === k ? "info" : ""}" onclick="FD.one.pay_source='${k}';render()">${esc(l)}</button>`).join("")}</div>
          ${pot.as_of != null && !(typeof spOff === "function" && spOff()) ? `<div class="tiny mut" style="margin-top:4px">${esc(fdPotName(o.pay_source))} should hold ${fdP(+pot.balance)}, after this ${fdP(fdR(+pot.balance - ofTotal()))}.</div>` : ""}</div>`
        : `<div class="tiny mut" style="margin-top:10px">A bill is not paid yet. It goes to Bills: check it, the COO releases it, then mark it paid.${ofKnownSup(o.supplier) ? "" : ` <b>A bill needs a supplier from the list.</b> ${o.supplier.trim() ? `"${esc(o.supplier.trim())}" is not on it: pick one in step 1.` : "Pick one in step 1."}`}</div>`}
      <div class="of-tot"><span>Total</span><span>${fdP(ofTotal())}</span></div></section>`; }
  else { const need = ofNeed(), mixed = o.lines.some(l => l.type === "item") && o.lines.some(l => l.type === "cost");
    body = `<section class="card"><h2>Photo and save</h2>
      <div class="field">${photoBtn(ofNeedPhoto() ? "Photo of the receipt (required)" : "Photo of the receipt", "FD.one.photo=id;render()", o.photo)} ${thumb(o.photo)}</div>
      ${o.day <= OF_CUT && !o.photo ? `<label class="small" style="display:flex;gap:8px;align-items:flex-start;margin:-2px 0 10px"><input type="checkbox" ${o.nopaper ? "checked" : ""} onchange="FD.one.nopaper=this.checked;render()"><span>No receipt <span class="tiny mut">· for entries up to Sun, Dec 20. It is listed under "No receipt yet".</span></span></label>` : ""}
      <table class="of-sum"><tbody><tr><td>Store</td><td>${esc(ofStoreName(o.store))}</td></tr><tr><td>Supplier</td><td>${esc(o.supplier.trim() || "—")}${o.invoice.trim() ? ` · no. ${esc(o.invoice.trim())}` : ""}</td></tr>
        <tr><td>Day</td><td>${esc(dayName(o.day))}</td></tr><tr><td>Lines</td><td>${o.lines.map(l => `${esc(ofLineText(l))} · ${fdP(l.amt)}`).join("<br>") || "—"}</td></tr>
        ${o.vat ? `<tr><td>VAT</td><td>12% on top · ${fdP(ofVat())}</td></tr>` : ""}<tr><td>Payment</td><td>${o.pay_mode === "bill" ? "Bill (pay later)" : "Paid now from " + esc(fdPotName(o.pay_source))}</td></tr></tbody></table>
      ${mixed ? `<div class="tiny mut" style="margin-top:6px">The goods and each cost are kept as their own line in the lists, with the same supplier and photo.</div>` : ""}
      ${o.err ? `<div class="alert bad" style="margin-top:10px">${esc(o.err)}</div>` : ""}
      ${ofSameBox()}
      <button class="btn primary full" style="margin-top:12px" ${need.length || o.busy || ofSameOpen() ? "disabled" : ""} onclick="ofSave()">${o.busy ? "Saving…" : "Save · " + fdP(ofTotal())}</button>
      ${need.length ? `<div class="tiny mut" style="margin-top:6px">Still needed: ${need.join(", ")}.</div>` : ""}</section>`; }
  const nav = `<div class="of-nav">${st > 0 ? `<button class="btn ghost" onclick="ofGo(${st - 1})">Back</button>` : `<button class="btn ghost" onclick="FD.one=null;render()">Cancel</button>`}${st < 3 ? `<button class="btn primary" ${ofStepOk(st) ? "" : "disabled"} onclick="ofGo(${st + 1})">Next: ${OF_STEPS[st + 1]}</button>` : ""}</div>`;
  return shell(o.pay_mode === "bill" ? "New bill" : "New expense", ofStoreName(o.store), OF_CSS + (dev ? `<div class="alert info">Test page: sample items, nothing is saved to the real app.</div>` : "") + strip + body + nav, { back: typeof spOff === "function" && spOff() ? "#/spend" : "#/fund" });
}
/* the records this form becomes (see the head of this file) */
function ofRecords(photo) {
  const o = FD.one, sup = o.supplier.trim() || null, inv = o.invoice.trim() || null, bill = o.pay_mode === "bill";
  const items = o.lines.filter(l => l.type === "item"), costs = o.lines.filter(l => l.type === "cost");
  const base = { day: o.day, supplier: sup, pay_mode: o.pay_mode, pay_source: bill ? null : o.pay_source, by: (typeof S !== "undefined" && S.me) || null, photo_path: photo };
  if (ofNoPaper() && !photo) base.no_receipt = true;
  const recs = [];
  if (items.length) recs.push({ ...base, id: o.id, kind: bill ? "delivery" : "purchase", invoice: inv, total: fdR(items.reduce((a, l) => a + l.amt, 0)),
    lines: items.map(l => ({ item: l.item, qty: l.qty, unit: l.unit, price: l.amt / l.qty, text: `${fmt(l.qty)} ${l.unit}` })) });
  costs.forEach((l, i) => { const own = !items.length && i === 0;   /* one SI number is entered once (os_submit refuses a second) */
    recs.push({ ...base, id: `${o.id}-c${l.uid}`, kind: "other", invoice: own ? inv : null, description: ofCostText(l) + (inv && !own ? ` (receipt no. ${inv})` : ""), account: l.account, total: l.amt, lines: [] }); });
  if (o.vat && recs.length) { let left = ofTotal();   /* each part carries its share; the last one takes the rounding, so the parts add up to the total on the paper */
    recs.forEach((r, i) => { r.total = i === recs.length - 1 ? fdR(left) : fdR(r.total * 1.12); left -= r.total; if (r.kind === "other") r.description += " (with 12% VAT)"; }); }
  return recs;
}
async function ofSave() {
  const o = FD.one; if (ofNeed().length || o.busy) return;
  if (!o.day || o.day > today()) return toast("Pick the day.");
  o.busy = true; o.err = ""; render();
  await ofSameCheck(true); if (FD.one !== o) return;   /* asked again at Save: somebody may have entered it meanwhile */
  if (ofSameOpen()) { o.busy = false; render(); return; }
  const total = ofTotal(), text = o.lines.map(ofLineText).join(", "), sup = o.supplier.trim(), dev = fdDev();
  const photo = await fdPhotoPath(o.photo);
  if (!dev && ofNeedPhoto() && !photo) { o.busy = false; o.err = "The photo did not upload. Check the connection and tap Save again."; render(); return; }
  const recs = ofRecords(photo);
  for (let i = 0; i < recs.length; i++) {
    const res = await fdSubmit("receipt", o.store, recs[i]);
    if (res.error) { o.busy = false; o.err = `Not saved: ${res.error}.${i ? ` ${i} of ${recs.length} parts are saved. Fix this and tap Save again: nothing is entered twice.` : ""}`; render(); return; }
  }
  try { localStorage.setItem(SP_KEY, JSON.stringify({ store: o.store, from: o.pay_mode === "bill" ? ((FD.sp && FD.sp.from) || "office_fund") : o.pay_source })); } catch (e) { }
  if (dev && FD.data && o.pay_mode === "paid_now") {   /* dev page: into the sample day list, so the Expense screen and the printed report show it */
    const p = FD.data.pots.find(x => x.party === o.pay_source); if (p && p.as_of != null) p.balance = fdR(+p.balance - total);
    FD.data.rows.unshift({ party: o.pay_source, day: o.day, kind: "spent", amount: -total, other: null, store: o.store, what: (sup ? sup + ": " : "") + text, by: "dev", bal: p && p.as_of != null ? p.balance : null,
      at: new Date().toISOString(), ref: "dev-of-" + Date.now(), invoice: o.invoice.trim() || null, supplier: sup || null, item: text });
  }
  const bill = o.pay_mode === "bill", store = o.store;
  if (!bill && FD.sp) FD.sp.day = o.day;
  FD.one = null;
  toast(dev ? (bill ? "Test page: a bill is not kept here." : "Saved in the test.") : bill ? `Bill saved · ${fdP(total)}. It waits in Bills to be checked.` : `Saved · ${fdP(total)} for ${ofStoreName(store)}.`);
  if (!dev) { if (bill && typeof bpLoad === "function") bpLoad(true); if (typeof OS_STORE !== "undefined" && OS_STORE === store && typeof Sync !== "undefined" && Sync.reload) Sync.reload(); }
  if (typeof nrLoad === "function") nrLoad(true);
  await fdLoad(true); render(); window.scrollTo(0, 0);
}
