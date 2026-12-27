const RARITY_ORDER = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4 };

let allItems = [];
let allContainers = [];
let allStaticContainers = [];
let allTables = [];
let currentTab = 'items';
let sortKey = 'name';
let sortAsc = true;
let selectedId = null;

async function loadData() {
  let data;
  try {
    const r = await fetch('data/encyclopedia.json');
    if (r.ok) data = await r.json();
  } catch { /* fall through */ }

  if (!data) {
    const r = await fetch('data/items.json');
    const raw = await r.json();
    data = {
      items: raw.map(it => ({
        id: it.ids[0],
        name: it.name,
        rarity: it.rarity || 'Common',
        icon: it.icon,
        weight: null,
        maxStack: null,
        category: null,
        subcategory: null,
        type: null,
        maps: [],
        tags: [],
        source: 'basic',
      })),
      containers: [],
      lootTables: [],
      meta: { itemCount: raw.length, containerCount: 0 },
    };
  }

  allItems = data.items;
  allContainers = data.containers || [];
  allStaticContainers = data.staticContainers || [];
  allTables = data.lootTables || [];

  const meta = document.getElementById('meta');
  meta.textContent = `${allItems.length} items · ${allContainers.length} containers`;

  populateFilters();
  render();
}

function populateFilters() {
  const cats = new Set(), rarities = new Set(), types = new Set();
  for (const it of allItems) {
    if (it.category) cats.add(it.category);
    if (it.rarity) rarities.add(it.rarity);
    if (it.type) types.add(it.type);
  }

  fillSelect('f-category', [...cats].sort());
  fillSelect('f-rarity', [...rarities].sort((a, b) => (RARITY_ORDER[a] ?? 9) - (RARITY_ORDER[b] ?? 9)));
  fillSelect('f-type', [...types].sort());
}

function fillSelect(id, values) {
  const sel = document.getElementById(id);
  const first = sel.options[0];
  sel.innerHTML = '';
  sel.appendChild(first);
  for (const v of values) {
    const o = document.createElement('option');
    o.value = v; o.textContent = v;
    sel.appendChild(o);
  }
}

function getFiltered() {
  const q = document.getElementById('search').value.toLowerCase().trim();
  const cat = document.getElementById('f-category').value;
  const rar = document.getElementById('f-rarity').value;
  const typ = document.getElementById('f-type').value;

  return allItems.filter(it => {
    if (q && !it.name.en.toLowerCase().includes(q) && !(it.name.pl || '').toLowerCase().includes(q) && !it.id.toLowerCase().includes(q)) return false;
    if (cat && it.category !== cat) return false;
    if (rar && it.rarity !== rar) return false;
    if (typ && it.type !== typ) return false;
    return true;
  });
}

function getSorted(items) {
  const cmp = (a, b) => {
    let va, vb;
    switch (sortKey) {
      case 'rarity':
        va = RARITY_ORDER[a.rarity] ?? 9;
        vb = RARITY_ORDER[b.rarity] ?? 9;
        break;
      case 'weight':
        va = a.weight ?? 999;
        vb = b.weight ?? 999;
        break;
      case 'category':
        va = a.category || 'zzz';
        vb = b.category || 'zzz';
        break;
      default:
        va = a.name.en.toLowerCase();
        vb = b.name.en.toLowerCase();
    }
    if (va < vb) return sortAsc ? -1 : 1;
    if (va > vb) return sortAsc ? 1 : -1;
    return a.name.en.localeCompare(b.name.en);
  };
  return [...items].sort(cmp);
}

function render() {
  if (currentTab === 'items') renderItems();
  else if (currentTab === 'containers') renderContainers();
  else if (currentTab === 'tables') renderTables();
}

function renderItems() {
  const grid = document.getElementById('p-items');
  const items = getSorted(getFiltered());
  grid.innerHTML = '';
  for (const it of items) {
    const tile = document.createElement('div');
    tile.className = 'tile';
    if (it.id === selectedId) tile.classList.add('selected');
    tile.dataset.id = it.id;

    const img = document.createElement('img');
    img.src = `icons/${it.icon}.webp`;
    img.alt = it.name.en;
    img.loading = 'lazy';
    tile.appendChild(img);

    const bar = document.createElement('div');
    bar.className = `rarity-bar rarity-${it.rarity || 'Common'}`;
    tile.appendChild(bar);

    if (it.source === 'basic') {
      const badge = document.createElement('div');
      badge.className = 'unknown-badge';
      badge.title = 'Partial data';
      tile.appendChild(badge);
    }

    tile.addEventListener('click', () => openDetail(it));
    grid.appendChild(tile);
  }
}

function renderContainers() {
  const page = document.getElementById('p-containers');
  page.innerHTML = '';
  if (!allContainers.length) {
    page.innerHTML = '<p style="color:var(--muted)">No container data loaded. Build encyclopedia.json for enriched data.</p>';
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'container-grid';

  for (const c of allContainers) {
    const card = document.createElement('div');
    card.className = 'container-card';

    if (c.thumb) {
      const img = document.createElement('img');
      img.className = 'container-thumb';
      img.src = `thumbs/${c.thumb}`;
      img.alt = c.name?.en || c.id;
      img.loading = 'lazy';
      card.appendChild(img);
    }

    const h = document.createElement('h3');
    h.textContent = c.name?.en || c.id;
    card.appendChild(h);

    if (c.name?.pl) {
      const pl = document.createElement('div');
      pl.className = 'container-name-pl';
      pl.textContent = c.name.pl;
      card.appendChild(pl);
    }

    if (c.dynamicLootType) {
      const tag = document.createElement('div');
      tag.className = 'tag';
      tag.textContent = c.dynamicLootType;
      card.appendChild(tag);
    }

    if (c.slots?.length) {
      const bar = document.createElement('div');
      bar.className = 'slot-bar';
      for (const s of c.slots) {
        const seg = document.createElement('div');
        seg.className = 'slot-seg';
        seg.style.flex = String(s.probability);
        seg.textContent = `${s.count}× ${Math.round(s.probability * 100)}%`;
        bar.appendChild(seg);
      }
      card.appendChild(bar);
    }

    if (c.notes) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = c.notes;
      card.appendChild(note);
    }

    if (!c.lootTableKnown) {
      const srv = document.createElement('div');
      srv.className = 'server-only';
      srv.textContent = 'Loot table: server-side only';
      card.appendChild(srv);
    }

    card.style.cursor = 'pointer';
    card.addEventListener('click', () => openContainerDetail(c));
    wrap.appendChild(card);
  }
  page.appendChild(wrap);

  if (allStaticContainers.length) {
    const h2 = document.createElement('h2');
    h2.className = 'section-title';
    h2.textContent = `Static containers (${allStaticContainers.length} families)`;
    page.appendChild(h2);

    const swrap = document.createElement('div');
    swrap.className = 'container-grid';

    for (const sc of allStaticContainers) {
      const card = document.createElement('div');
      card.className = 'container-card static';

      if (sc.thumb) {
        const img = document.createElement('img');
        img.className = 'container-thumb';
        img.src = `thumbs/${sc.thumb}`;
        img.alt = sc.family;
        img.loading = 'lazy';
        card.appendChild(img);
      }

      const h = document.createElement('h3');
      h.textContent = sc.family;
      card.appendChild(h);

      const info = document.createElement('div');
      info.className = 'tag';
      info.textContent = `${sc.count} containers · ${sc.uniqueSlots ?? '?'} slots`;
      card.appendChild(info);

      if (sc.lootTables?.length) {
        const tl = document.createElement('div');
        tl.className = 'sc-tables';
        tl.innerHTML = '<span class="sc-label">Loot tables:</span> ' +
          sc.lootTables.map(t => t.replace(/^StaticValueLootTable_/, '')).join(', ');
        card.appendChild(tl);
      }

      if (sc.examples?.length) {
        const ex = document.createElement('div');
        ex.className = 'note';
        ex.textContent = sc.examples.slice(0, 3).join(', ');
        card.appendChild(ex);
      }

      card.style.cursor = 'pointer';
      card.addEventListener('click', () => openStaticContainerDetail(sc));
      swrap.appendChild(card);
    }
    page.appendChild(swrap);
  }
}

function openContainerDetail(container) {
  const panel = document.getElementById('detail');
  const body = document.getElementById('detail-body');
  body.innerHTML = '';

  if (container.thumb) {
    const img = document.createElement('img');
    img.className = 'detail-icon';
    img.style.width = '120px';
    img.style.height = '120px';
    img.src = `thumbs/${container.thumb}`;
    img.alt = container.name?.en || container.id;
    body.appendChild(img);
  }

  const name = document.createElement('h2');
  name.className = 'detail-name';
  name.textContent = container.name?.en || container.id;
  body.appendChild(name);

  if (container.name?.pl) {
    const pl = document.createElement('div');
    pl.className = 'detail-name-pl';
    pl.textContent = container.name.pl;
    body.appendChild(pl);
  }

  const dl = document.createElement('dl');
  dl.className = 'detail-props';

  if (container.dynamicLootType) addProp(dl, 'Loot Type', container.dynamicLootType);
  if (container.containerTags?.length) addProp(dl, 'Tags', container.containerTags.join(', '));

  if (container.slots?.length) {
    addProp(dl, 'Item Slots', () => {
      const div = document.createElement('div');
      for (const s of container.slots) {
        div.innerHTML += `<div>${s.count} items — ${Math.round(s.probability * 100)}% chance</div>`;
      }
      return div;
    });
  }

  addProp(dl, 'Loot Data', () => {
    const sp = document.createElement('span');
    if (container.lootTableKnown) {
      sp.className = 'rarity-badge Uncommon';
      sp.textContent = 'Known';
    } else {
      sp.className = 'server-only';
      sp.textContent = 'Server-side only — exact drops unknown';
    }
    return sp;
  });

  body.appendChild(dl);

  panel.hidden = false;
  requestAnimationFrame(() => panel.classList.add('open'));
}

function openStaticContainerDetail(sc) {
  const panel = document.getElementById('detail');
  const body = document.getElementById('detail-body');
  body.innerHTML = '';

  if (sc.thumb) {
    const img = document.createElement('img');
    img.className = 'detail-icon';
    img.style.width = '120px';
    img.style.height = '120px';
    img.src = `thumbs/${sc.thumb}`;
    img.alt = sc.family;
    body.appendChild(img);
  }

  const name = document.createElement('h2');
  name.className = 'detail-name';
  name.textContent = sc.family + ' Containers';
  body.appendChild(name);

  const sub = document.createElement('div');
  sub.className = 'detail-name-pl';
  sub.textContent = `${sc.instanceCount} instances · ${sc.uniqueSlots ?? '?'} slots`;
  body.appendChild(sub);

  if (sc.associatedTables?.length) {
    const section = document.createElement('div');
    section.className = 'detail-section';

    const h3 = document.createElement('h3');
    h3.textContent = 'Loot tables';
    section.appendChild(h3);

    for (const tId of sc.associatedTables) {
      const tname = tId.replace(/^StaticValueLootTable_/, '');
      const badge = document.createElement('div');
      badge.style.cssText = 'font-size:13px;font-weight:600;margin:4px 0 2px';
      badge.textContent = tname;
      section.appendChild(badge);

      const table = allTables.find(t => t.id === tId);
      if (table?.entries) {
        const ul = document.createElement('ul');
        ul.className = 'found-in-list';
        for (const e of table.entries) {
          const li = document.createElement('li');
          li.innerHTML = `<span>${e.query || 'any'}</span> <span class="stack-range">${e.stackMin ?? '?'}–${e.stackMax ?? '?'} szt.</span>`;
          ul.appendChild(li);
        }
        section.appendChild(ul);
      }
    }

    body.appendChild(section);

    // Show matching items
    const matchedItems = allItems.filter(it =>
      it.foundIn?.some(f => sc.associatedTables.includes(f.table))
    );

    if (matchedItems.length) {
      const isection = document.createElement('div');
      isection.className = 'detail-section';

      const ih3 = document.createElement('h3');
      ih3.textContent = `Possible drops (${matchedItems.length} items)`;
      isection.appendChild(ih3);

      const igrid = document.createElement('div');
      igrid.className = 'detail-item-grid';
      for (const it of matchedItems.slice(0, 40)) {
        const tile = document.createElement('div');
        tile.className = 'detail-item-tile';
        tile.title = it.name.en;

        const iimg = document.createElement('img');
        iimg.src = `icons/${it.icon}.webp`;
        iimg.alt = it.name.en;
        iimg.loading = 'lazy';
        tile.appendChild(iimg);

        const bar = document.createElement('div');
        bar.className = `rarity-bar rarity-${it.rarity || 'Common'}`;
        tile.appendChild(bar);

        tile.addEventListener('click', (e) => { e.stopPropagation(); openDetail(it); });
        igrid.appendChild(tile);
      }
      if (matchedItems.length > 40) {
        const more = document.createElement('div');
        more.style.cssText = 'font-size:12px;color:var(--muted);padding:4px';
        more.textContent = `+${matchedItems.length - 40} more`;
        igrid.appendChild(more);
      }
      isection.appendChild(igrid);
      body.appendChild(isection);
    }
  }

  if (sc.exampleContainers?.length) {
    const section = document.createElement('div');
    section.className = 'detail-section';
    const h3 = document.createElement('h3');
    h3.textContent = 'Example containers';
    section.appendChild(h3);
    const list = document.createElement('div');
    list.style.cssText = 'font-size:11px;color:var(--muted);word-break:break-all';
    list.textContent = sc.exampleContainers.slice(0, 8).join(', ');
    section.appendChild(list);
    body.appendChild(section);
  }

  panel.hidden = false;
  requestAnimationFrame(() => panel.classList.add('open'));
}

function renderTables() {
  const page = document.getElementById('p-tables');
  page.innerHTML = '';
  if (!allTables.length) {
    page.innerHTML = '<p style="color:var(--muted)">No loot table data loaded.</p>';
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'table-list';

  for (const t of allTables) {
    const card = document.createElement('div');
    card.className = 'lt-card';

    const h = document.createElement('h3');
    h.textContent = t.id.replace(/^StaticValueLootTable_/, '');
    card.appendChild(h);

    if (t.entries?.length) {
      const ul = document.createElement('ul');
      ul.className = 'lt-entries';
      for (const e of t.entries.slice(0, 10)) {
        const li = document.createElement('li');
        li.textContent = `${e.query || 'any'} — stack ${e.stackMin ?? '?'}–${e.stackMax ?? '?'}`;
        ul.appendChild(li);
      }
      if (t.entries.length > 10) {
        const li = document.createElement('li');
        li.textContent = `… and ${t.entries.length - 10} more`;
        ul.appendChild(li);
      }
      card.appendChild(ul);
    }

    wrap.appendChild(card);
  }
  page.appendChild(wrap);
}

function openDetail(item) {
  selectedId = item.id;
  const panel = document.getElementById('detail');
  const body = document.getElementById('detail-body');

  body.innerHTML = '';

  const img = document.createElement('img');
  img.className = 'detail-icon';
  img.src = `icons/${item.icon}.webp`;
  img.alt = item.name.en;
  body.appendChild(img);

  const name = document.createElement('h2');
  name.className = 'detail-name';
  name.textContent = item.name.en;
  body.appendChild(name);

  if (item.name.pl) {
    const pl = document.createElement('div');
    pl.className = 'detail-name-pl';
    pl.textContent = item.name.pl;
    body.appendChild(pl);
  }

  const dl = document.createElement('dl');
  dl.className = 'detail-props';

  addProp(dl, 'Rarity', () => {
    const sp = document.createElement('span');
    sp.className = `rarity-badge ${item.rarity || 'Common'}`;
    sp.textContent = item.rarity || 'Common';
    return sp;
  });

  if (item.category) addProp(dl, 'Category', item.category);
  if (item.subcategory) addProp(dl, 'Subcategory', item.subcategory);
  if (item.type) addProp(dl, 'Type', item.type);
  if (item.weight != null) addProp(dl, 'Weight', `${item.weight} kg`);
  if (item.maxStack != null) addProp(dl, 'Max Stack', String(item.maxStack));
  if (item.maps?.length) addProp(dl, 'Maps', item.maps.join(', '));

  addProp(dl, 'Internal ID', () => {
    const code = document.createElement('code');
    code.style.fontSize = '11px';
    code.style.wordBreak = 'break-all';
    code.textContent = item.id;
    return code;
  });

  if (item.tags?.length) {
    addProp(dl, 'Tags', () => {
      const div = document.createElement('div');
      div.style.fontSize = '11px';
      div.style.color = 'var(--muted)';
      div.textContent = item.tags.join(', ');
      return div;
    });
  }

  if (item.source === 'basic') {
    addProp(dl, 'Data', () => {
      const sp = document.createElement('span');
      sp.className = 'server-only';
      sp.textContent = 'Partial — run export script for full data';
      return sp;
    });
  }

  body.appendChild(dl);

  if (item.foundIn?.length) {
    const section = document.createElement('div');
    section.className = 'detail-section';

    const h3 = document.createElement('h3');
    h3.textContent = 'Found in loot tables';
    section.appendChild(h3);

    const ul = document.createElement('ul');
    ul.className = 'found-in-list';
    for (const f of item.foundIn) {
      const li = document.createElement('li');
      const tname = (f.table || '').replace(/^StaticValueLootTable_/, '');
      li.innerHTML = `<strong>${tname}</strong> <span class="stack-range">${f.stackMin ?? '?'}–${f.stackMax ?? '?'} szt.</span>`;
      ul.appendChild(li);
    }
    section.appendChild(ul);
    body.appendChild(section);
  }

  const matchingContainers = allContainers.filter(c => {
    if (!item.foundIn?.length) return false;
    return true;
  });
  const dynamicMatch = allContainers.filter(c => {
    if (!item.tags?.length) return false;
    const tagStr = item.tags.join(' ');
    if (c.dynamicLootType?.includes('AmmoBox') && tagStr.includes('Equipment.Weapon')) return true;
    if (c.dynamicLootType?.includes('WeaponCase') && tagStr.includes('Equipment.Weapon.Firearm')) return true;
    if (c.dynamicLootType?.includes('MedicalBag') && (tagStr.includes('Medical') || tagStr.includes('Healing'))) return true;
    if (c.dynamicLootType?.includes('FruitBasket') && tagStr.includes('Nature')) return true;
    return false;
  });

  if (dynamicMatch.length) {
    const section = document.createElement('div');
    section.className = 'detail-section';

    const h3 = document.createElement('h3');
    h3.textContent = 'Possibly found in (server-side)';
    section.appendChild(h3);

    const list = document.createElement('div');
    list.className = 'container-mini-list';
    for (const c of dynamicMatch) {
      const row = document.createElement('div');
      row.className = 'container-mini';
      if (c.thumb) {
        const img = document.createElement('img');
        img.src = `thumbs/${c.thumb}`;
        img.alt = c.name?.en || c.id;
        img.className = 'container-mini-thumb';
        row.appendChild(img);
      }
      const span = document.createElement('span');
      span.textContent = c.name?.en || c.id;
      row.appendChild(span);
      list.appendChild(row);
    }
    section.appendChild(list);

    const note = document.createElement('div');
    note.className = 'server-only';
    note.textContent = 'Exact drop rates are server-side only';
    section.appendChild(note);

    body.appendChild(section);
  }

  panel.hidden = false;
  requestAnimationFrame(() => panel.classList.add('open'));

  document.querySelectorAll('.tile.selected').forEach(t => t.classList.remove('selected'));
  const tile = document.querySelector(`.tile[data-id="${CSS.escape(item.id)}"]`);
  if (tile) tile.classList.add('selected');
}

function addProp(dl, label, value) {
  const dt = document.createElement('dt');
  dt.textContent = label;
  dl.appendChild(dt);
  const dd = document.createElement('dd');
  if (typeof value === 'function') dd.appendChild(value());
  else dd.textContent = value;
  dl.appendChild(dd);
}

function closeDetail() {
  const panel = document.getElementById('detail');
  panel.classList.remove('open');
  setTimeout(() => { panel.hidden = true; }, 200);
  selectedId = null;
  document.querySelectorAll('.tile.selected').forEach(t => t.classList.remove('selected'));
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('.page').forEach(p => {
    p.classList.toggle('active', p.id === `p-${tab}`);
  });
  closeDetail();
  render();
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.tab').forEach(b => {
    b.addEventListener('click', () => switchTab(b.dataset.tab));
  });

  document.getElementById('search').addEventListener('input', render);
  document.getElementById('f-category').addEventListener('change', render);
  document.getElementById('f-rarity').addEventListener('change', render);
  document.getElementById('f-type').addEventListener('change', render);

  document.getElementById('sort').addEventListener('change', e => {
    sortKey = e.target.value;
    render();
  });

  document.getElementById('sort-dir').addEventListener('click', () => {
    sortAsc = !sortAsc;
    document.getElementById('sort-dir').classList.toggle('desc', !sortAsc);
    render();
  });

  document.getElementById('detail-close').addEventListener('click', closeDetail);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeDetail();
  });

  switchTab('items');
  loadData();
});
