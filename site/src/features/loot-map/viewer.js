// Full-screen view of a spot's renders, on the same page: wheel / pinch zooms, drag moves, Esc or Back closes.
let dlg, stage, img, cap, seg, items, at, s = 1, x = 0, y = 0, leaving = false, onView;
const pts = new Map();
const fitScale = () => Math.min(stage.clientWidth / img.naturalWidth, stage.clientHeight / img.naturalHeight);

function apply() {
  const W = stage.clientWidth, H = stage.clientHeight;
  const w = img.naturalWidth * s, h = img.naturalHeight * s;
  // smaller than the screen: centred; larger: no gap at the edges
  x = w <= W ? (W - w) / 2 : Math.min(0, Math.max(W - w, x));
  y = h <= H ? (H - h) / 2 : Math.min(0, Math.max(H - h, y));
  img.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
}
function fit() { if (img.naturalWidth) { s = fitScale(); apply(); } }
function zoomAt(px, py, f) {
  if (!img.naturalWidth) return;
  const min = fitScale(), n = Math.min(min * 10, Math.max(min, s * f));
  x = px - (px - x) * n / s;
  y = py - (py - y) * n / s;
  s = n;
  apply();
}
function show(i) {
  at = (i + items.length) % items.length;
  img.src = items[at].src;
  [...seg.children].forEach((b, k) => {
    b.classList.toggle('on', k === at);
    b.setAttribute('aria-pressed', String(k === at));
  });
  onView?.(items[at]);
}
function build() {
  dlg = document.createElement('dialog');
  dlg.id = 'viewer';
  dlg.setAttribute('aria-label', 'Render of the spot, full screen');
  dlg.innerHTML = `<div class="stage"><img alt="Render of the spot" draggable="false"></div>
    <div class="bar"><b></b><div class="seg"></div><button class="btn shut" type="button">Close</button></div>`;
  document.body.append(dlg);
  stage = dlg.querySelector('.stage');
  img = dlg.querySelector('img');
  cap = dlg.querySelector('b');
  seg = dlg.querySelector('.seg');
  img.addEventListener('load', fit);
  addEventListener('resize', () => { if (dlg.open) fit(); });
  dlg.querySelector('.shut').onclick = () => dlg.close();
  // the page's own shortcuts (Esc closes the card, / searches) stay off while the view is open
  dlg.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'ArrowLeft') show(at - 1);
    if (e.key === 'ArrowRight') show(at + 1);
  });
  dlg.addEventListener('close', () => {
    pts.clear();
    if (history.state?.shot) { leaving = true; history.back(); }
  });
  dlg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
  stage.addEventListener('pointermove', (e) => {
    const was = pts.get(e.pointerId);
    if (!was) return;
    const now = [e.clientX, e.clientY];
    const other = [...pts].find(([id]) => id !== e.pointerId)?.[1];
    pts.set(e.pointerId, now);
    if (!other) { x += now[0] - was[0]; y += now[1] - was[1]; apply(); return; }
    const d = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]);
    x += (now[0] - was[0]) / 2;
    y += (now[1] - was[1]) / 2;
    zoomAt((now[0] + other[0]) / 2, (now[1] + other[1]) / 2, d(now) / Math.max(1, d(was)));
  });
  for (const t of ['pointerup', 'pointercancel']) stage.addEventListener(t, (e) => pts.delete(e.pointerId));
  stage.addEventListener('dblclick', (e) => {
    if (s > fitScale() * 1.01) fit(); else zoomAt(e.clientX, e.clientY, 2.5);
  });
}

// pictures: [{ label, src }]; `changed` hears about every switch, so the card shows the same picture afterwards
export function openViewer(pictures, i, title, changed) {
  if (!dlg) build();
  items = pictures;
  onView = changed;
  cap.textContent = title;
  seg.replaceChildren(...items.map((p, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = p.label;
    b.onclick = () => show(k);
    return b;
  }));
  dlg.showModal();
  show(i);
  history.pushState({ ...history.state, shot: true }, ''); // Back closes the view, not the card
}
// for the page's popstate handler: true when this Back belonged to the full-screen view
export function viewerPop() {
  if (leaving) { leaving = false; return true; }
  if (!dlg?.open) return false;
  dlg.close();
  return true;
}
// reloaded with the view open: drop its leftover history entry
if (history.state?.shot) history.back();
