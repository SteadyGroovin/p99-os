/* sync.js — the store's own records live in the database (migration 016, 2026-11-03). Loaded after data.js, before the views.
   S (Store) stays the in-memory working copy every screen already uses. This file makes it a cache of the database instead of the record:
     boot    → os_load() replaces receipts, counts, tickets, tasks, cash, checklist runs and transfers with the database's rows (every phone sees the same store)
     save()  → every changed or new record is queued in an outbox (localStorage, survives a closed app) and sent with os_submit(); a retry is safe (client_id)
     photos  → the camera capture is uploaded to the private 'photos' bucket; records carry the path, the phone keeps a thumbnail; other phones fetch a signed link
   Without a database (dev.html, or a login that is not a member) nothing here runs and the app behaves as before, on this device only.
   What is NOT synced: the count draft (S.draft) until it is sent, the theme, the chosen name. */

const EDIT_KINDS = ["supplier", "location", "account", "opening", "close_month", "recipe", "member_role", "setting"];
const Sync = {
  on: false, outbox: [], snap: {}, photos: {}, busy: false, err: null, lastOk: null, lastLoad: null, failed: {},
  K: { outbox: "p99os_outbox", snap: "p99os_synced", photos: "p99os_photo_paths" },
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } },
  put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { try { Store.prunePhotos(4); (this.persist || Store.save).call(Store); localStorage.setItem(k, JSON.stringify(v)); } catch (e2) { } } },   /* v0.74.1: storage full → photos go first, the queue stays */

  /* ---------- boot: the database is the record ---------- */
  init(L) {
    this.outbox = this.get(this.K.outbox) || []; this.snap = this.get(this.K.snap) || {}; this.photos = this.get(this.K.photos) || {};
    this.on = true;
    if (L && !L.dev) {
      const st = Store.load();
      const pending = {}; this.outbox.forEach(o => pending[o.kind + ":" + o.rec.id] = o.rec); /* a record typed here and not yet sent beats the server copy */
      const photoId = path => path ? String(path).split("/").pop().replace(/\.jpg$/, "") : null;
      const regPhoto = path => { const id = photoId(path); if (id) this.photos[id] = path; return id; };
      const arr = (kind, rows, fix) => (rows || []).map(r => { fix && fix(r); return pending[kind + ":" + r.id] || r; });
      st.receipts = arr("receipt", L.receipts, r => { r.photo = regPhoto(r.photo_path); r.amount = r.amount == null ? null : +r.amount; r.lines.forEach(l => { l.qty = +l.qty; if (l.price != null) l.price = +l.price; }); });
      st.counts = arr("count", L.counts, r => { for (const k in r.lines) r.lines[k] = +r.lines[k]; r.submitted = r.submitted ? this.local(r.submitted) : r.submitted; r.started = r.started ? this.local(r.started) : r.started; });
      st.tickets = arr("ticket", L.tickets, r => { r.photo = regPhoto(r.photo_path); r.fixPhoto = regPhoto(r.fix_photo_path); r.created = this.local(r.created); if (r.closed) r.closed = this.local(r.closed); });
      const reps = L.task_repeats || {};   /* v0.16: repeating tasks */
      st.tasks = arr("task", L.tasks, r => { if (reps[r.id]) { r.repeat_unit = reps[r.id].unit; r.repeat_every = reps[r.id].every; } r.created = this.local(r.created); if (r.done_at) r.done_at = this.local(r.done_at); r.store = r.store || "GROUP"; r.sort = +r.sort || 0; });
      st.people = L.people || st.people || []; st.stores = L.stores || st.stores || [];   /* tasks_load(): everyone who can own a task, every venue (v0.10.0) */
      st.cash = arr("cash", L.cash, r => { r.photo = regPhoto(r.photo_path); r.total = +r.total; ["fund", "pos", "pos_gcash", "gcash", "variance"].forEach(k => { if (r[k] != null) r[k] = +r[k]; }); r.at = this.local(r.at); for (const k in r.d) r.d[k] = +r.d[k]; });
      st.runs = {}; Object.keys(L.runs || {}).forEach(k => { const r = L.runs[k]; const ph = {}; Object.keys(r.ph || {}).forEach(pk => { const id = regPhoto(r.ph[pk]); if (id) ph[pk] = id; }); Object.values(r.done || {}).forEach(d => { if (d.at) d.at = this.local(d.at); }); st.runs[k] = pending["checklist_run:" + k] || { done: r.done || {}, ph }; });
      st.transfers = arr("transfer", L.transfers, r => { r.photo = regPhoto(r.photo_path); r.lines.forEach(l => { if (l.released != null) l.released = +l.released; if (l.received != null) l.received = +l.received; }); });
      st.orders = arr("po", L.orders, r => { r.lines.forEach(l => { l.qty = +l.qty; }); });
      st.moves = arr("money_move", L.moves, r => { r.amount = +r.amount; });   /* v0.15: money moved between people and funds */
      /* v0.74.1 (27 Dec): one-shot records live only as long as they wait in the outbox. Before, a saved recipe edit stayed "not synced" on the phone and was sent again at every start, to whichever store was open (176 refusals on 26 Dec) */
      const waits = kind => a => !a.synced && !!pending[(kind || a.kind) + ":" + a.id];
      st.approvals = (st.approvals || []).filter(waits("po_approve")); st.billPaid = (st.billPaid || []).filter(waits("bill_paid")); st.sizeDecisions = (st.sizeDecisions || []).filter(waits("pack_size")); st.edits = (st.edits || []).filter(waits());
      if (typeof dbRefresh === "function") dbRefresh(L);
      st.locations = L.locations || []; st.held = (L.held || []).map(h => ({ location: h.location, item: h.item, on_hand: +h.on_hand, count_units: h.count_units == null ? null : +h.count_units }));
      /* v0.10.0: no more re-seeding the HR list into an empty table — a store login that sees no tasks would have re-created them */
      this.snapAll(); this.lastLoad = new Date(); Store.save();
      this.fetchPhotos();
    } else { const st = Store.load(); st.transfers = st.transfers || []; st.locations = st.locations || [{ code: "P99", name: "Pizza 99", kind: "store" }, { code: "STO", name: "D'Mall Storage", kind: "storage" }, { code: "DC", name: "Dragon Crepe", kind: "store" }, { code: "MCC", name: "My Crepes Cafe", kind: "store" }, { code: "MCBC", name: "My Crepes Beach Club", kind: "store" }, { code: "BK", name: "Burger Kong", kind: "store" }]; st.held = st.held || []; }
    if (!this.persist) {   /* once: a refresh (reload) runs init again */
      const orig = this.persist = Store.save.bind(Store); Store.save = () => { orig(); if (Sync.on) Sync.collect(); };
      window.addEventListener("online", () => this.flush());
      setInterval(() => { if (this.outbox.length && !this.busy) this.flush(); }, 45000);
    }
    this.collect();
  },
  local(iso) { if (!iso) return iso; const d = new Date(iso); if (isNaN(d)) return iso; const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; },

  /* ---------- what gets sent: the record in the server's shape ---------- */
  /* app clocks are local "YYYY-MM-DDTHH:MM" (nowISO); the database keeps instants, so the zone goes with them */
  ts(s) { if (!s || typeof s !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s) || /(Z|[+-]\d\d:?\d\d)$/.test(s)) return s || null; const d = new Date(s); return isNaN(d) ? s : d.toISOString(); },
  payload(kind, r) {
    const ph = id => id ? (this.photos[id] || null) : null; const ts = s => this.ts(s); const log = l => (l || []).map(e => Object.assign({}, e, { at: ts(e.at) })); const unit = id => { const it = typeof Store !== "undefined" && Store.item(id); return it ? it.unit : null; };
    if (kind === "receipt") return { id: r.id, day: r.day, kind: r.kind, supplier: r.supplier, by: r.by, photo_path: ph(r.photo), amount: r.amount, location: r.location || null, invoice: r.invoice || null, total: r.total == null ? null : r.total, pay_mode: r.pay_mode || null, pay_source: r.pay_source || null, po: r.po || null, description: r.description || null, account: r.account || null, lines: r.lines.map(l => ({ item: l.item, qty: l.qty, unit: unit(l.item), text: l.text || null, price: l.price == null ? null : l.price, size: l.size > 0 ? l.size : null, exp: l.exp || null })) };
    if (kind === "pack_size") return { id: r.id, item: r.item, qty: r.qty };
    if (EDIT_KINDS.includes(kind)) return Object.assign({ id: r.id }, r.rec);   /* v0.14 suppliers, stores · v0.16 settings, recipes, accounts, books, roles */
    if (kind === "po") return { id: r.id, day: r.day, supplier: r.supplier, by: r.by || null, expected: r.expected || null, note: r.note || null, lines: r.lines.map(l => ({ item: l.item, qty: l.qty, unit: l.unit })) };
    if (kind === "money_move") return { id: r.id, day: r.day, from: r.from, to: r.to, amount: r.amount, method: r.method, reason: r.reason || null, receipts: r.receipts || [] };
    if (kind === "po_approve") return { id: r.id, decision: r.decision, note: r.note || null };
    if (kind === "bill_paid") return { id: r.id, receipts: r.receipts, paid_on: r.paid_on, note: r.note || null, from: r.from || null };   /* v0.46: which pot paid (migration 072) */
    if (kind === "count") { const units = {}; Object.keys(r.lines).forEach(k => units[k] = unit(k)); return { id: r.id, day: r.day, kind: r.kind, by: r.by, started: ts(r.started), submitted: ts(r.submitted), note: r.note || null, lines: r.lines, text: r.text || {}, units, var: r.var || null }; }
    if (kind === "ticket") return { id: r.id, title: r.title, note: r.note || null, priority: r.priority, status: r.status, by: r.by, created: ts(r.created), photo_path: ph(r.photo), fix_photo_path: ph(r.fixPhoto), assigned: r.assigned || null, scheduled: r.scheduled || null, closed: ts(r.closed), closed_note: r.closed_note || null, log: log(r.log) };
    if (kind === "task") return { id: r.id, title: r.title, detail: r.detail || null, owner: r.owner || null, due: r.due || null, status: r.status, source: r.source || null, created: ts(r.created), done_at: ts(r.done_at), log: log(r.log), store: r.store || "P99", area: r.area || null, sort: +r.sort || 0, repeat_unit: r.repeat_unit || null, repeat_every: r.repeat_unit ? (+r.repeat_every || 1) : null };
    if (kind === "cash") return { id: r.id, day: r.day, kind: r.kind, d: r.d, total: r.total, fund: r.fund, pos: r.pos, pos_gcash: r.pos_gcash, gcash: r.gcash, ref: r.ref || null, photo_path: ph(r.photo), variance: r.variance, reason: r.reason || null, by: r.by, at: ts(r.at) };
    if (kind === "checklist_run") { const phs = {}; Object.keys(r.ph || {}).forEach(k => { const p = ph(r.ph[k]); if (p) phs[k] = p; }); const done = {}; Object.keys(r.done || {}).forEach(k => done[k] = Object.assign({}, r.done[k], { at: ts(r.done[k].at) })); return { id: r.id, done, ph: phs }; }
    if (kind === "transfer") { const side = r._side || (r.received_at ? "receive" : "release"); return { id: r.id, from: r.from, to: r.to, day: r.day, side, by: side === "release" ? r.released_by : r.received_by, at: ts(side === "release" ? r.released_at : r.received_at), note: side === "release" ? r.released_note : r.received_note, photo_path: ph(r.photo), lines: r.lines.map(l => ({ item: l.item, qty: side === "release" ? l.released : l.received, unit: unit(l.item) || l.unit || null, text: l.text || null })).filter(l => l.qty != null) }; }
    return null;
  },
  each(fn) {
    const st = Store.load();
    (st.receipts || []).forEach(r => { if (!/^r-0[89]\d\d[a-z]?$/.test(r.id)) fn("receipt", r); });            /* seed rows from the chat stay out of the database */
    (st.counts || []).forEach(r => { if (r.submitted && !r.seed) fn("count", r); });
    (st.tickets || []).forEach(r => fn("ticket", r));
    (st.tasks || []).forEach(r => fn("task", r));
    (st.cash || []).forEach(r => { if (!r.id) r.id = "cash-" + r.day + "-" + String(r.at || "").replace(/\D/g, ""); fn("cash", r); });
    Object.keys(st.runs || {}).forEach(k => { const r = st.runs[k]; if (r && r.done && Object.keys(r.done).length) fn("checklist_run", Object.assign({ id: k }, r)); });
    (st.transfers || []).forEach(r => { if (r._side) fn("transfer", r); });
    (st.orders || []).forEach(r => fn("po", r));
    (st.moves || []).forEach(r => fn("money_move", r));                                /* v0.15 */                                      /* v0.12: the evening order list */
    (st.approvals || []).forEach(r => { if (!r.synced) fn("po_approve", r); });          /* one-shot: dropped once the database has it */
    (st.billPaid || []).forEach(r => { if (!r.synced) fn("bill_paid", r); });
    (st.sizeDecisions || []).forEach(r => { if (!r.synced) fn("pack_size", r); });   /* v0.13 */
    (st.edits || []).forEach(r => { if (!r.synced && !r.refused) fn(r.kind, r); });                 /* v0.14: suppliers and stores */
  },
  snapAll() { this.snap = {}; this.each((k, r) => { if (r.synced !== false) this.snap[k + ":" + r.id] = JSON.stringify(this.payload(k, r)); }); this.put(this.K.snap, this.snap); },
  /* after every save: anything whose server shape differs from the last synced shape goes to the outbox */
  collect() {
    let n = 0;
    this.each((kind, r) => { const key = kind + ":" + r.id, j = JSON.stringify(this.payload(kind, r)); if (this.snap[key] === j) return;
      const i = this.outbox.findIndex(o => o.kind === kind && o.rec.id === r.id); const entry = { kind, rec: JSON.parse(j), at: Date.now(), store: (EDIT_KINDS.includes(kind) && r.store) || (i >= 0 && this.outbox[i].store) || curStore() };   /* v0.74.1: the store it was typed in, not the store open when it is sent */
      if (i >= 0) this.outbox[i] = entry; else this.outbox.push(entry); n++; });
    if (n) { this.put(this.K.outbox, this.outbox); this.flush(); }
  },
  async flush() {
    if (!this.on || this.busy || !this.outbox.length || typeof sb === "undefined" || !sb.rpc) return; this.busy = true; this.err = null;
    try {
      while (this.outbox.length) {
        const o = this.outbox[0]; let res;
        try { res = await sb.rpc("os_submit", { p: { kind: o.kind, rec: o.rec, store: o.store || curStore() } }); } catch (e) { res = { error: e }; }
        if (res.error) { const msg = res.error.message || String(res.error); const net = /fetch|network|timed? ?out|load failed/i.test(msg);
          this.err = msg; if (net) break;                                             /* offline: keep everything, try again later */
          this.failed[o.kind + ":" + o.rec.id] = msg; this.outbox.shift(); this.put(this.K.outbox, this.outbox);
          if (EDIT_KINDS.includes(o.kind)) { const e = (Store.load().edits || []).find(x => x.id === o.rec.id); if (e) { e.refused = msg; this.persist(); } if (typeof toast === "function") toast("Not saved: " + msg); }   /* asked once, not again at every tap */
          continue; /* the server refused this one: drop it from the queue, keep the reason */
        }
        this.snap[o.kind + ":" + o.rec.id] = JSON.stringify(o.rec); delete this.failed[o.kind + ":" + o.rec.id]; this.outbox.shift(); this.lastOk = new Date();
        const st = Store.load(); const col = { receipt: "receipts", count: "counts", ticket: "tickets", task: "tasks", cash: "cash", transfer: "transfers", po: "orders", po_approve: "approvals", bill_paid: "billPaid", pack_size: "sizeDecisions", supplier: "edits", location: "edits", money_move: "moves" }[o.kind] || (EDIT_KINDS.includes(o.kind) ? "edits" : null);
        if (o.kind === "po" && res.data) { const rec = (st.orders || []).find(x => x.id === o.rec.id); if (rec && rec.status === "draft") rec.status = res.data.approval_needed ? "requested" : "approved"; if (rec) rec.approval_needed = !!res.data.approval_needed; }
        if (col) { const rec = (st[col] || []).find(x => x.id === o.rec.id); if (rec) { rec.synced = true; if (o.kind === "transfer") { if (res.data && res.data.status) rec.status = res.data.status; delete rec._side; } } }
        this.put(this.K.outbox, this.outbox); this.put(this.K.snap, this.snap); this.persist();   /* v0.74.1: written down at once, so closing the app now cannot send it twice */
      }
      this.put(this.K.outbox, this.outbox); this.put(this.K.snap, this.snap);
    } finally { this.busy = false; if (typeof render === "function" && /#\/(more|today|transfers?|order|approve|bills|sizes|suppliers?|stores|money|settings|users|rules|purchases|accounts|books|recipes?)/.test(location.hash || "#/today")) render(); }
  },
  pending() { return this.outbox.length; },
  state() { const n = this.pending(), f = Object.keys(this.failed).length; return { n, f, err: this.err, label: n ? `${n} waiting to save${this.err ? " · " + (navigator.onLine ? "retrying" : "offline") : ""}` : f ? `${f} refused by the database` : "all saved", cls: n ? "warn" : f ? "bad" : "ok" }; },

  /* ---------- photos ---------- */
  /* v0.75.0 (29 Dec): one upload per photo at a time. The camera and the Expenses form both sent the same photo; the second try was refused
     (a saved photo cannot be overwritten) and came back every 30 s, about 300 times. Now the second caller waits for the first, and a photo
     that is already in the bucket counts as saved. The path is fixed at the first try, so switching store cannot save it twice. */
  uploading: {},
  upload(id, path) {
    if (this.photos[id]) return Promise.resolve();
    if (!this.uploading[id]) this.uploading[id] = this.sendPhoto(id, path || `${typeof curStore === "function" ? curStore() : "P99"}/${id}.jpg`).finally(() => { delete this.uploading[id]; });
    return this.uploading[id];
  },
  async sendPhoto(id, path) {
    if (!this.on || typeof sb === "undefined" || !sb.storage) return; const data = Store.load().photos[id]; if (!data || !data.startsWith("data:")) return;
    try { const blob = await (await fetch(data)).blob();
      const { error } = await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (error && !(String(error.statusCode || error.status) === "409" || /already exists|duplicate/i.test(error.message || ""))) throw error;
      this.photos[id] = path; if (/^photo not uploaded/.test(this.err || "")) this.err = null; this.put(this.K.photos, this.photos); this.collect();                /* records that carry this photo now get their path */
    } catch (e) { this.err = "photo not uploaded: " + (e.message || e); setTimeout(() => this.upload(id, path), 30000); }
  },
  async fetchPhotos() {
    if (typeof sb === "undefined" || !sb.storage) return; const st = Store.load(); st.photos = st.photos || {};
    const need = Object.keys(this.photos).filter(id => !st.photos[id] || /^https?:/.test(st.photos[id])); if (!need.length) return;
    try { const { data } = await sb.storage.from("photos").createSignedUrls(need.map(id => this.photos[id]), 3600);
      (data || []).forEach((d, i) => { if (d && d.signedUrl) st.photos[need[i]] = d.signedUrl; });
      if (typeof render === "function") render();
    } catch (e) { /* thumbnails stay empty; the record is still there */ }
  },
  /* a fresh read of the database (More → Refresh); local unsent records are kept */
  async reload() { if (typeof sb === "undefined" || !sb.rpc || typeof loadRecords !== "function") return; const { data, error } = await loadRecords(); if (error) { this.err = error.message; return; } const ob = this.outbox; this.init(data); this.outbox = ob; this.put(this.K.outbox, ob); if (typeof render === "function") render(); },
};
/* the camera capture goes to the bucket as soon as it is taken; app.js (loaded after this file) calls hookPhoto() once takePhoto exists */
Sync.hookPhoto = function () { if (typeof takePhoto !== "function" || takePhoto._synced) return; const _takePhoto = takePhoto; takePhoto = function (cb, gallery) { _takePhoto(id => { Sync.upload(id); cb(id); }, gallery); }; takePhoto._synced = true; };
Sync.hookPhoto();
if (window.OS_LOADED) Sync.init(window.OS_LOADED);
