/* Интерактивная интеллект-карта: раскладка, рендер, навигация, экспорт. */

const NS = 'http://www.w3.org/2000/svg';
const stage   = document.getElementById('stage');
const svg     = document.getElementById('map');
const viewport= document.getElementById('viewport');
const linksG  = document.getElementById('links');
const nodesG  = document.getElementById('nodes');
const panel   = document.getElementById('panel');
const hint    = document.getElementById('hint');

const SIZES = [
  { w: 286, minH: 108 },
  { w: 216, minH: 46 },
  { w: 198, minH: 38 },
  { w: 202, minH: 34 }
];
const FONTS = [
  '700 15px "Segoe UI", Arial, sans-serif',
  '700 13.5px "Segoe UI", Arial, sans-serif',
  '600 13px "Segoe UI", Arial, sans-serif',
  '500 12.5px "Segoe UI", Arial, sans-serif'
];
const LH   = [21, 18, 16, 15];
const GAPX = [52, 44, 38];
const gapY = d => d <= 1 ? 36 : d === 2 ? 14 : 10;

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d');

function wrapText(text, maxW, font) {
  ctx.font = font;
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width <= maxW || !line) line = test;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/* ── подготовка данных ───────────────────────────── */

let uid = 0;
function prep(node, depth, inheritedColor, side, parent) {
  node.id = node.id || 'n' + (++uid);
  node.depth = depth;
  node.parent = parent;
  node.color = node.color || inheritedColor;
  node._side = depth === 1 ? node.side : side;
  node._src = node.src || (parent && parent.src) || (parent && parent._src) || '';

  const s = SIZES[Math.min(depth, 3)];
  node.w = s.w;
  const maxW = s.w - (depth === 0 ? 46 : 36);
  node.lines = wrapText(node.title, maxW, FONTS[Math.min(depth, 3)]);

  if (depth === 0) {
    node.h = Math.max(108, node.lines.length * LH[0] + 46);
  } else {
    const lh = LH[Math.min(depth, 3)];
    const pad = depth === 1 ? 20 : 14;
    node.h = Math.max(s.minH, node.lines.length * lh + pad);
  }

  if (node.children) {
    if (depth === 2) node.collapsed = true;
    node.children.forEach(c => prep(c, depth + 1, node.color, node._side, node));
  }
}

/* ── видимое дерево, замер и раскладка ───────────── */

const visible = [];
function collect(node) {
  node._kids = !node.collapsed && node.children ? node.children : [];
  visible.push(node);
  node._kids.forEach(collect);
}

function measure(node) {
  if (!node._kids.length) { node._h = node.h; return node._h; }
  let h = 0;
  node._kids.forEach((c, i) => {
    h += measure(c);
    if (i) h += gapY(c.depth);
  });
  node._sub = h;
  node._h = Math.max(node.h, h);
  return node._h;
}

function place(node, x, yTop, dir) {
  node._x = x;
  node._y = yTop + node._h / 2;
  if (!node._kids.length) return;

  const sub = node._sub || 0;
  let cy = yTop + (node._h - sub) / 2;
  node._kids.forEach((c, i) => {
    const d = c.depth === 1 ? c._side : dir;
    const gap = GAPX[Math.min(node.depth, 2)];
    place(c, x + d * (node.w / 2 + gap + c.w / 2), cy, d);
    cy += c._h;
    if (i < node._kids.length - 1) cy += gapY(c.depth);
  });
}

function layoutSide(list, dir) {
  if (!list.length) return;
  let total = 0;
  list.forEach((c, i) => { total += measure(c); if (i) total += gapY(c.depth); });
  let y = -total / 2;
  list.forEach((c, i) => {
    place(c, dir * (TREE.w / 2 + GAPX[0] + c.w / 2), y, dir);
    y += c._h;
    if (i < list.length - 1) y += gapY(c.depth);
  });
}

/* ── отрисовка ───────────────────────────────────── */

const nodeEls = new Map();
let selectedId = null;
let searchQuery = '';

function mk(tag, attrs) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  return el;
}

function cardStyle(node) {
  const c = node.color;
  if (node.depth === 0) return { fill: '#1F2933', stroke: '#1F2933', width: 1.5 };
  if (node.depth === 1) return { fill: rgba(c, .09), stroke: rgba(c, .42), width: 1.4 };
  if (node.depth === 2) return { fill: '#FFFFFF', stroke: '#E4DACA', width: 1 };
  return { fill: 'rgba(255,255,255,.68)', stroke: '#E9E1D4', width: 1 };
}

function createNode(node) {
  const g = mk('g', { class: 'node', tabindex: '0', role: 'button' });
  g.dataset.id = node.id;

  const st = cardStyle(node);
  const rect = mk('rect', {
    x: -node.w / 2, y: -node.h / 2, width: node.w, height: node.h,
    rx: node.depth === 0 ? 18 : 12, ry: node.depth === 0 ? 18 : 12,
    fill: st.fill, stroke: st.stroke, 'stroke-width': st.width, class: 'card'
  });
  g.appendChild(rect);

  if (node.depth === 0) {
    const glow = mk('rect', {
      x: -node.w / 2 + 10, y: -node.h / 2 + 10, width: 4, height: node.h - 20,
      rx: 2, fill: '#C2603F'
    });
    g.appendChild(glow);
  } else {
    g.appendChild(mk('circle', {
      cx: -node.w / 2 + 15, cy: 0,
      r: node.depth === 1 ? 4 : 3,
      fill: node.depth === 1 ? node.color : rgba(node.color, .55)
    }));
  }

  const tx = -node.w / 2 + (node.depth === 0 ? 28 : 27);
  const anchor = 'start';
  const lh = LH[Math.min(node.depth, 3)];
  const fill = node.depth === 0 ? '#F8F4EC' : node.depth === 2 ? '#2E3944' : '#46515D';
  const size = node.depth === 0 ? 15 : node.depth === 1 ? 13.5 : node.depth === 2 ? 13 : 12.5;
  const weight = node.depth === 0 ? 700 : node.depth === 1 ? 700 : node.depth === 2 ? 600 : 500;

  const text = mk('text', {
    x: tx, y: 0, fill, 'font-family': '"Segoe UI", Arial, sans-serif',
    'font-size': size, 'font-weight': weight, 'letter-spacing': node.depth === 0 ? '-0.01em' : '0'
  });

  const shift = node.depth === 0 ? (node.sub ? -6 : 0) : 0;
  node.lines.forEach((line, i) => {
    const t = mk('tspan', {
      x: tx,
      y: (i - (node.lines.length - 1) / 2) * lh + shift,
      'dominant-baseline': 'central'
    });
    t.textContent = line;
    text.appendChild(t);
  });
  g.appendChild(text);

  if (node.depth === 0 && node.sub) {
    const sub = mk('text', {
      x: tx, y: node.h / 2 - 17, fill: 'rgba(248,244,236,.62)',
      'font-family': '"Segoe UI", Arial, sans-serif', 'font-size': '9.5',
      'letter-spacing': '.08em'
    });
    sub.textContent = node.sub.toUpperCase();
    g.appendChild(sub);
  }

  if (node.children && node.children.length) {
    const dir = node._side || 1;
    const badge = mk('g', { class: 'badge', style: 'cursor:pointer' });
    const bg = mk('circle', {
      cx: dir * (node.w / 2), cy: 0, r: 8,
      fill: '#FFFDF9', stroke: rgba(node.color, .7), 'stroke-width': 1.3
    });
    const sign = mk('text', {
      x: dir * (node.w / 2), y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central',
      'font-size': '12', 'font-weight': '700', fill: node.color
    });
    sign.textContent = node.collapsed ? '+' : '−';
    badge.appendChild(bg);
    badge.appendChild(sign);
    badge.addEventListener('click', e => {
      e.stopPropagation();
      node.collapsed = !node.collapsed;
      render();
      select(node, false);
    });
    g.appendChild(badge);
    g._badge = sign;
  }

  g.addEventListener('click', e => {
    e.stopPropagation();
    if (suppressClick) return;
    if (node.children && node.children.length) {
      if (node.collapsed) { node.collapsed = false; render(); }
      select(node, false);
    } else {
      select(node, false);
    }
  });

  g.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (node.children && node.children.length) {
        node.collapsed = !node.collapsed;
        render();
      }
      select(node, false);
    }
  });

  return g;
}

function drawLinks() {
  const frag = document.createDocumentFragment();
  visible.forEach(node => {
    node._kids.forEach(child => {
      const dir = child.depth === 1 ? child._side : node._side;
      const x1 = node._x + dir * (node.w / 2);
      const x2 = child._x - dir * (child.w / 2);
      const mx = (x1 + x2) / 2;
      const d = `M${x1},${node._y} C${mx},${node._y} ${mx},${child._y} ${x2},${child._y}`;
      frag.appendChild(mk('path', {
        d, class: 'link',
        stroke: child.color,
        'stroke-width': child.depth === 1 ? 2.4 : child.depth === 2 ? 1.5 : 1.2,
        opacity: child.depth === 1 ? .5 : .38
      }));
    });
  });
  linksG.replaceChildren(frag);
}

function render() {
  visible.length = 0;
  collect(TREE);
  TREE._h = TREE.h;
  TREE._x = 0;
  TREE._y = 0;

  const left = TREE._kids.filter(c => c._side < 0);
  const right = TREE._kids.filter(c => c._side > 0);
  layoutSide(left, -1);
  layoutSide(right, 1);

  const alive = new Set(visible.map(n => n.id));
  for (const [id, el] of nodeEls) {
    if (!alive.has(id)) { el.remove(); nodeEls.delete(id); }
  }

  visible.forEach(node => {
    let el = nodeEls.get(node.id);
    if (!el) {
      el = createNode(node);
      nodesG.appendChild(el);
      nodeEls.set(node.id, el);
    }
    el.setAttribute('transform', `translate(${node._x},${node._y})`);
    if (el._badge) el._badge.textContent = node.collapsed ? '+' : '−';
    const isMatch = searchQuery && node.title.toLowerCase().includes(searchQuery);
    el.classList.toggle('is-dim', !!searchQuery && !isMatch);
    el.classList.toggle('is-match', !!isMatch);
    el.classList.toggle('is-selected', selectedId === node.id);
  });

  drawLinks();
}

/* ── масштаб и панорама ──────────────────────────── */

let zoom = 1, panX = 0, panY = 0;

function apply() {
  viewport.setAttribute('transform', `translate(${panX},${panY}) scale(${zoom})`);
  document.getElementById('zoomPct').textContent = Math.round(zoom * 100) + '%';
}

function bounds() {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  visible.forEach(n => {
    x1 = Math.min(x1, n._x - n.w / 2);
    y1 = Math.min(y1, n._y - n._h / 2);
    x2 = Math.max(x2, n._x + n.w / 2);
    y2 = Math.max(y2, n._y + n._h / 2);
  });
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function fit() {
  const b = bounds();
  const W = svg.clientWidth || window.innerWidth;
  const H = svg.clientHeight || window.innerHeight;
  const open = panel.classList.contains('is-open') && window.innerWidth > 900;
  const availW = W - (open ? 368 : 0);
  const pad = 66;
  zoom = Math.min(Math.max(0.18, Math.min((availW - pad * 2) / b.w, (H - pad * 2) / b.h)), 1.08);
  panX = availW / 2 - (b.x + b.w / 2) * zoom;
  panY = H / 2 - (b.y + b.h / 2) * zoom;
  apply();
}

function centerOn(node, k) {
  if (node._x == null) return;
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  const open = panel.classList.contains('is-open') && window.innerWidth > 900;
  if (k) zoom = k;
  panX = (W - (open ? 360 : 0)) / 2 - node._x * zoom;
  panY = H / 2 - node._y * zoom;
  apply();
}

stage.addEventListener('wheel', e => {
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const next = Math.min(2.4, Math.max(0.16, zoom * Math.exp(-e.deltaY * 0.0015)));
  panX = mx - (mx - panX) * (next / zoom);
  panY = my - (my - panY) * (next / zoom);
  zoom = next;
  apply();
}, { passive: false });

let drag = null, suppressClick = false, pinch = null;
const pointers = new Map();

stage.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const r = stage.getBoundingClientRect();
    pinch = {
      d: Math.hypot(a.x - b.x, a.y - b.y),
      zoom, panX, panY,
      mx: (a.x + b.x) / 2 - r.left,
      my: (a.y + b.y) / 2 - r.top
    };
    drag = null;
    suppressClick = true;
  } else if (pointers.size === 1) {
    drag = { x: e.clientX, y: e.clientY, px: panX, py: panY, moved: false };
    suppressClick = false;
    stage.classList.add('is-dragging');
  }
});

window.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (!pinch.d) return;
    const r = stage.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left;
    const my = (a.y + b.y) / 2 - r.top;
    const sx = (pinch.mx - pinch.panX) / pinch.zoom;
    const sy = (pinch.my - pinch.panY) / pinch.zoom;
    const k = Math.min(2.4, Math.max(0.16, pinch.zoom * (d / pinch.d)));
    zoom = k;
    panX = mx - sx * k;
    panY = my - sy * k;
    apply();
    return;
  }

  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) { drag.moved = true; suppressClick = true; }
  panX = drag.px + dx;
  panY = drag.py + dy;
  apply();
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size > 0) return;

  const moved = drag && drag.moved;
  drag = null;
  stage.classList.remove('is-dragging');
  if (!moved && !e.target.closest('.node') && !e.target.closest('.panel')) closePanel();
  setTimeout(() => { suppressClick = false; }, 0);
}
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);

document.getElementById('zoomIn').onclick = () => {
  const W = svg.clientWidth / 2, H = svg.clientHeight / 2;
  const next = Math.min(2.4, zoom * 1.2);
  panX = W - (W - panX) * (next / zoom);
  panY = H - (H - panY) * (next / zoom);
  zoom = next; apply();
};
document.getElementById('zoomOut').onclick = () => {
  const W = svg.clientWidth / 2, H = svg.clientHeight / 2;
  const next = Math.max(0.16, zoom / 1.2);
  panX = W - (W - panX) * (next / zoom);
  panY = H - (H - panY) * (next / zoom);
  zoom = next; apply();
};
document.getElementById('fit').onclick = fit;

/* ── панель ──────────────────────────────────────── */

const kickerEl = document.getElementById('panelKicker');
const titleEl  = document.getElementById('panelTitle');
const noteEl   = document.getElementById('panelNote');
const bodyEl   = document.getElementById('panelBody');
const srcEl    = document.getElementById('panelSrc');

function pathOf(node) {
  const parts = [];
  let p = node.parent;
  while (p && p.depth > 0) { parts.unshift(p.title); p = p.parent; }
  if (parts.length) return parts.join(' → ');
  return node.depth === 0 ? 'обзор карты' : 'ветвь карты';
}

function select(node, center) {
  selectedId = node.id;
  document.querySelectorAll('.node.is-selected').forEach(el => el.classList.remove('is-selected'));
  const el = nodeEls.get(node.id);
  if (el) el.classList.add('is-selected');

  kickerEl.textContent = pathOf(node);
  titleEl.textContent = node.title;
  noteEl.textContent = node.note || '';
  bodyEl.innerHTML = '';

  if (node.stats) {
    const grid = document.createElement('div');
    grid.className = 'stats';
    node.stats.forEach(s => {
      const card = document.createElement('div');
      card.className = 'stat';
      const v = document.createElement('b');
      v.textContent = s.v;
      const l = document.createElement('span');
      l.textContent = s.l;
      const c = document.createElement('i');
      c.textContent = s.s || '';
      card.append(v, l, c);
      grid.appendChild(card);
    });
    bodyEl.appendChild(grid);

    const caveat = document.createElement('p');
    caveat.className = 'caveat';
    caveat.textContent = node.caveat || '';
    if (node.caveat) bodyEl.appendChild(caveat);
  }

  if (node.children && node.children.length) {
    const label = document.createElement('p');
    label.className = 'panel__label';
    label.textContent = 'Ветви';
    bodyEl.appendChild(label);

    const chips = document.createElement('div');
    chips.className = 'chips';
    node.children.forEach(child => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = child.title;
      b.onclick = () => {
        let p = node;
        while (p) { p.collapsed = false; p = p.parent; }
        render();
        select(child, true);
      };
      chips.appendChild(b);
    });
    bodyEl.appendChild(chips);
  }

  srcEl.textContent = node._src ? 'Источники: ' + node._src : '';
  srcEl.style.display = node._src ? '' : 'none';

  panel.classList.add('is-open');
  if (center) centerOn(node);
}

function closePanel() {
  panel.classList.remove('is-open');
  selectedId = null;
  document.querySelectorAll('.node.is-selected').forEach(el => el.classList.remove('is-selected'));
}
document.getElementById('panelClose').onclick = closePanel;

/* ── поиск ───────────────────────────────────────── */

let nodesIndex = [];
const searchInput = document.getElementById('search');
const searchCount = document.getElementById('searchCount');
let searchTimer = null;

function indexNodes(node) {
  nodesIndex.push(node);
  (node.children || []).forEach(indexNodes);
}

function runSearch(raw) {
  searchQuery = raw.trim().toLowerCase();
  nodesIndex.forEach(n => {
    n._match = !!searchQuery && n.title.toLowerCase().includes(searchQuery);
  });

  if (searchQuery) {
    let first = null, count = 0;
    nodesIndex.forEach(n => {
      if (!n._match) return;
      count++;
      first = first || n;
      let p = n.parent;
      while (p) { p.collapsed = false; p = p.parent; }
    });
    searchCount.textContent = count ? count + ' найд.' : 'нет';
    render();
    if (first) {
      select(first, false);
      centerOn(first, Math.max(zoom, 0.75));
    }
  } else {
    searchCount.textContent = '';
    render();
  }
}

searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runSearch(searchInput.value), 140);
});
searchInput.addEventListener('keydown', e => {
  if (e.key === 'Escape') { searchInput.value = ''; runSearch(''); searchInput.blur(); }
});

/* ── кнопки обзора ───────────────────────────────── */

document.getElementById('expandAll').onclick = () => {
  nodesIndex.forEach(n => { if (n.children) n.collapsed = false; });
  render(); fit();
};
document.getElementById('collapseAll').onclick = () => {
  nodesIndex.forEach(n => { if (n.depth >= 2) n.collapsed = true; });
  render(); fit();
};

/* ── легенда ─────────────────────────────────────── */

const legend = document.getElementById('legend');
TREE.children.forEach(branch => {
  const item = document.createElement('span');
  const dot = document.createElement('i');
  dot.style.background = branch.color;
  item.appendChild(dot);
  item.appendChild(document.createTextNode(branch.title));
  legend.appendChild(item);
});

/* ── экспорт PNG ─────────────────────────────────── */

function exportPng() {
  const b = bounds();
  const pad = 56;
  const W = Math.ceil(b.w + pad * 2);
  const H = Math.ceil(b.h + pad * 2);

  const clone = svg.cloneNode(true);
  clone.querySelectorAll('.node').forEach(el => {
    el.removeAttribute('tabindex');
    el.classList.remove('is-selected', 'is-match', 'is-dim');
  });
  clone.setAttribute('xmlns', NS);
  clone.setAttribute('width', W);
  clone.setAttribute('height', H);
  clone.setAttribute('viewBox', `0 0 ${W} ${H}`);

  const targets = clone.querySelectorAll('g');
  const vpClone = Array.from(targets).find(g => (g.getAttribute('transform') || '').includes('scale'));
  if (vpClone) vpClone.setAttribute('transform', `translate(${-b.x + pad},${-b.y + pad})`);

  const style = document.createElementNS(NS, 'style');
  style.textContent = Array.from(document.querySelectorAll('style')).map(s => s.textContent).join('\n');
  clone.insertBefore(style, clone.firstChild);

  const bg = document.createElementNS(NS, 'rect');
  bg.setAttribute('width', W);
  bg.setAttribute('height', H);
  bg.setAttribute('fill', '#F6F2EA');
  const firstRect = clone.querySelector('rect');
  clone.insertBefore(bg, firstRect);

  const data = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.onload = () => {
    const maxSide = 16000;
    const scale = Math.min(2, maxSide / Math.max(W, H));
    const c = document.createElement('canvas');
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    const cx = c.getContext('2d');
    cx.fillStyle = '#F6F2EA';
    cx.fillRect(0, 0, c.width, c.height);
    cx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'mental-map-pedagog-stress.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    }, 'image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
}
document.getElementById('exportPng').onclick = exportPng;

/* ── мобильный аккордеон ────────────────────────── */

function buildMobile() {
  const host = document.getElementById('mobile');
  if (!host) return;

  const root = document.createElement('div');
  root.className = 'm-root';
  const h1 = document.createElement('h1');
  h1.textContent = TREE.title;
  const p = document.createElement('p');
  p.textContent = TREE.note;
  root.append(h1, p);

  if (TREE.stats) {
    const grid = document.createElement('div');
    grid.className = 'stats';
    TREE.stats.forEach(s => {
      const card = document.createElement('div');
      card.className = 'stat';
      const v = document.createElement('b');
      v.textContent = s.v;
      const l = document.createElement('span');
      l.textContent = s.l;
      const c = document.createElement('i');
      c.textContent = s.s || '';
      card.append(v, l, c);
      grid.appendChild(card);
    });
    root.appendChild(grid);
  }
  host.appendChild(root);

  const note = (text, cls) => {
    if (!text) return null;
    const el = document.createElement('p');
    el.className = cls;
    el.textContent = text;
    return el;
  };

  TREE.children.forEach(branch => {
    const det = document.createElement('details');
    det.className = 'm-item';

    const sum = document.createElement('summary');
    const dot = document.createElement('span');
    dot.className = 'm-dot';
    dot.style.background = branch.color;
    sum.appendChild(dot);
    sum.appendChild(document.createTextNode(branch.title));
    det.appendChild(sum);
    det.appendChild(note(branch.note, 'm-note'));

    (branch.children || []).forEach(child => {
      if (child.children && child.children.length) {
        const grp = document.createElement('details');
        grp.className = 'm-group';
        const gs = document.createElement('summary');
        gs.textContent = child.title;
        grp.appendChild(gs);
        grp.appendChild(note(child.note, 'm-note'));
        child.children.forEach(leaf => {
          const row = document.createElement('div');
          row.className = 'm-leaf';
          const b = document.createElement('b');
          b.textContent = leaf.title;
          const s = document.createElement('span');
          s.textContent = leaf.note || '';
          row.append(b, s);
          grp.appendChild(row);
        });
        det.appendChild(grp);
      } else {
        const row = document.createElement('div');
        row.className = 'm-leaf';
        const b = document.createElement('b');
        b.textContent = child.title;
        const s = document.createElement('span');
        s.textContent = child.note || '';
        row.append(b, s);
        det.appendChild(row);
      }
    });

    if (branch.src) {
      const src = document.createElement('div');
      src.className = 'm-src';
      src.textContent = 'Источники: ' + branch.src;
      det.appendChild(src);
    }
    host.appendChild(det);
  });
}

/* ── запуск ──────────────────────────────────────── */

function syncTop() {
  const bar = document.querySelector('.topbar');
  document.documentElement.style.setProperty('--top', bar.offsetHeight + 'px');
}

prep(TREE, 0, TREE.color, 1, null);
indexNodes(TREE);
buildMobile();
syncTop();
render();
let resizeTimer = null;
window.addEventListener('resize', () => {
  syncTop();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (window.innerWidth > 900) fit(); }, 180);
});
document.addEventListener('keydown', e => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea') return;
  if (e.key === 'Escape') {
    closePanel();
    if (searchQuery) { searchInput.value = ''; runSearch(''); }
  }
  if (e.key === '0') fit();
  if (e.key === '+' || e.key === '=') document.getElementById('zoomIn').click();
  if (e.key === '-' || e.key === '_') document.getElementById('zoomOut').click();
});

if (location.hash === '#stats') {
  requestAnimationFrame(() => {
    if (window.innerWidth > 900) select(TREE, false);
    fit();
  });
}
if (location.hash === '#all') {
  requestAnimationFrame(() => {
    nodesIndex.forEach(n => { if (n.children) n.collapsed = false; });
    render();
    fit();
  });
}
if (location.hash === '#poster') {
  document.body.classList.add('is-poster');
  requestAnimationFrame(() => {
    nodesIndex.forEach(n => { if (n.children) n.collapsed = false; });
    render();
    requestAnimationFrame(fit);
  });
}

requestAnimationFrame(() => {
  fit();
  if (window.innerWidth < 900) hint.textContent = 'Тап — раскрыть · двумя пальцами — масштаб';
  setTimeout(() => hint.classList.add('is-hidden'), 9000);
});
