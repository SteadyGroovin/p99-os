/* motion-v2.js — four small movements (v0.74.0, 2026-12-26; Stefan: "Add these or some of these", from a reel of ten).
   Chosen because they tell the user something: hold to delete (no delete by accident), a moving bar while saving, grey lines while loading,
   the marking that glides to the tapped choice. Left out: toggle squash (the app has no toggles), magnetic button and velocity tilt (need a mouse),
   search expand (hides the search), origin menu, liquid heart. The app redraws the whole page, so this file looks at #app after each draw.
   A phone set to "reduce motion" gets the same functions without the movement (styles.css). */
const MO = { pos: new Map(), hadLoad: false, hold: null, ok: false, MS: 900 };
/* sure(text): the old question, but not a second time after a finished hold. Keyboard and screen reader still get the question. */
function sure(msg) { return MO.ok || confirm(msg); }
const moCalm = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
function moHoldEnd() { const h = MO.hold; if (!h) return; clearTimeout(h.t); h.el.classList.remove("holding"); MO.hold = null; }
document.addEventListener("pointerdown", ev => {
  const el = ev.target.closest && ev.target.closest("[data-hold]"); moHoldEnd(); MO.done = null; if (!el || el.disabled || ev.button > 0) return;
  el.classList.add("holding");
  MO.hold = { el, x: ev.clientX, y: ev.clientY, t: setTimeout(() => { moHoldEnd(); if (!el.isConnected) return; MO.done = el; if (navigator.vibrate) navigator.vibrate(20); MO.ok = true; try { el.click(); } finally { MO.ok = false; } }, MO.MS) };
});
document.addEventListener("pointermove", ev => { const h = MO.hold; if (h && Math.hypot(ev.clientX - h.x, ev.clientY - h.y) > 14) moHoldEnd(); });
["pointerup", "pointercancel"].forEach(t => document.addEventListener(t, moHoldEnd)); window.addEventListener("blur", moHoldEnd);
document.addEventListener("contextmenu", ev => { if (ev.target.closest && ev.target.closest("[data-hold]")) ev.preventDefault(); });
document.addEventListener("click", ev => {   /* capture: a short tap on a hold button does nothing but say so; detail 0 = keyboard, screen reader or the finished hold */
  if (MO.done && ev.detail) { MO.done = null; ev.stopPropagation(); ev.preventDefault(); return; }   /* the finger lifting after a finished hold must not press what is drawn there now */
  const el = ev.target.closest && ev.target.closest("[data-hold]"); if (!el || MO.ok || !ev.detail) return;
  ev.stopPropagation(); ev.preventDefault(); toast(el.dataset.hold || "Hold the button to delete");
}, true);
function moGlide(box) {
  const on = box.querySelectorAll(":scope > .on"); const key = box.className + "|" + [...box.children].filter(c => !c.classList.contains("glide")).map(c => c.textContent).join("|");
  if (on.length !== 1) { MO.pos.delete(key); return; }
  const b = on[0], now = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight }, was = MO.pos.get(key); MO.pos.set(key, now);
  if (!was || !now.w || (was.x === now.x && was.y === now.y) || moCalm() || !b.animate) return;
  const g = document.createElement("i"); g.className = "glide"; g.setAttribute("aria-hidden", "true"); box.appendChild(g);
  const at = p => ({ transform: `translate(${p.x}px,${p.y}px)`, width: p.w + "px", height: p.h + "px" });
  const a = g.animate([at(was), at(now)], { duration: 220, easing: "cubic-bezier(.3,.9,.3,1)" }); a.onfinish = a.oncancel = () => g.remove(); setTimeout(() => g.remove(), 450);   /* a page in the background never finishes the animation */
}
function moDrawn() {
  const app = document.getElementById("app"); if (!app) return; let load = false;
  app.querySelectorAll(".mut").forEach(e => { if (!e.children.length && /^Loading\b.*…$/.test(e.textContent.trim())) { load = true; e.classList.add("skl"); e.setAttribute("role", "status"); } });
  if (MO.hadLoad && !load) { const w = app.querySelector("main") || app.firstElementChild; if (w && w.animate && !moCalm()) w.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 200, easing: "ease-out" }); }
  MO.hadLoad = load;
  app.querySelectorAll(".btn:disabled").forEach(b => { if (/^(Saving|Sending|Deleting)…$/.test(b.textContent.trim())) b.classList.add("busy"); });
  app.querySelectorAll(".seg,.tabs3,.btsteps").forEach(moGlide);
}
{ const app = document.getElementById("app"); if (app && window.MutationObserver) new MutationObserver(L => { if (L.some(m => [...m.addedNodes, ...m.removedNodes].some(n => !(n.classList && n.classList.contains("glide"))))) moDrawn(); }).observe(app, { childList: true, subtree: true }); }
