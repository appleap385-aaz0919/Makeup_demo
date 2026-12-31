'use strict';
/* Looks you collect (담기), keep (보관함) and resume (이어서 하기).
   Everything stays on this device. The photo is kept only after the user agrees. */
(function () {
  const MAX_LOOKS = 4, MAX_LIBRARY = 50, LETTERS = 'ABCD';
  const KEEP_KEY = 'hwasaek.keepPhoto.v1', EXPIRE_MS = 30 * 24 * 60 * 60 * 1000;
  const partLabels = { foundation: '피부', lip: '립', blush: '블러셔', eyes: '눈 화장', hair: '머리색' };
  let looks = [];          // {id, state} for the current editing session
  let library = [];        // {id, name, state, thumb, createdAt}
  let selected = -1, pendingRestore = null, promptShown = false;
  let persistTimer = 0, lastPersistKey = '', photoSavedFor = -1, clearArmed = 0;
  // A fresh launch must not overwrite the previous session before the user acts.
  let touched = false;
  // The keep question waits for real work on the current photo.
  let promptBaseline = 0, lookAddedOnPhoto = false, promptPhoto = -1;
  const thumbCache = new Map();

  // ---- Storage: IndexedDB when available, otherwise nothing is kept. ----
  let dbPromise = null;
  function openDb() {
    dbPromise ??= new Promise(resolve => {
      try {
        const request = indexedDB.open('hwasaek', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('kv');
        request.onsuccess = () => resolve(request.result);
        request.onerror = request.onblocked = () => resolve(null);
      } catch { resolve(null); }
    });
    return dbPromise;
  }
  async function kv(mode, action) {
    const db = await openDb();
    if (!db) return undefined;
    return new Promise(resolve => {
      try {
        const tx = db.transaction('kv', mode), request = action(tx.objectStore('kv'));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = tx.onabort = () => resolve(undefined);
      } catch { resolve(undefined); }
    });
  }
  const getItem = key => kv('readonly', store => store.get(key));
  const setItem = (key, value) => kv('readwrite', store => store.put(value, key));
  const removeItem = key => kv('readwrite', store => store.delete(key));

  function keepPhoto() { try { const v = localStorage.getItem(KEEP_KEY); return v === 'yes' ? true : v === 'no' ? false : null; } catch { return null; } }
  function deviceWord() { return window.HwasaekApp?.isAndroid || window.HwasaekApp?.isToss || phoneLayout.matches ? '이 휴대폰' : '이 브라우저'; }
  function hasEdits(s) { return Object.keys(initial).some(part => JSON.stringify(s[part]) !== JSON.stringify(initial[part])); }
  function lookColors(s) {
    const colors = [];
    for (const part of ['hair', 'lip', 'eyes', 'blush', 'foundation']) {
      if (s[part]?.color) colors.push({ part, name: s[part].color.name, hex: s[part].color.hex });
      if (part === 'hair' && s.hair?.style && s.hair.style !== 'solid' && s.hair.color2) colors.push({ part, name: s.hair.color2.name, hex: s.hair.color2.hex });
    }
    if (s.eyes?.liner) colors.push({ part: 'eyes', name: s.eyes.linerColor?.name, hex: s.eyes.linerColor?.hex });
    return colors;
  }
  function lookName(s) {
    // Two-color hair is named by its technique, or looks that differ only in that would read the same.
    const hair = s.hair, style = hair?.style !== 'solid' && hairStyles[hair?.style];
    if (style && (hair.color || hair.color2)) {
      const other = lookColors(s).find(color => color.part !== 'hair')?.name;
      return `${style.name} · ${hair.color?.name || '원래 머리'} → ${hair.color2?.name || '원래 머리'}${other ? ` · ${other}` : ''}`;
    }
    const names = lookColors(s).map(color => color.name); return names.length ? names.slice(0, 2).join(' · ') : '내 룩';
  }
  function dateText(time) { try { return new Date(time).toLocaleDateString(window.HwasaekI18n?.language || document.documentElement.lang || 'ko', { month: 'long', day: 'numeric' }); } catch { return ''; } }
  function swatchRow(container, s) {
    container.replaceChildren();
    for (const color of lookColors(s).slice(0, 5)) {
      const dot = document.createElement('span'); dot.className = 'look-dot'; dot.style.background = color.hex; container.append(dot);
    }
  }

  // ---- Thumbnails come from the same renderer as the editor. ----
  function renderLook(s, size, face = false) {
    if (!livePhoto) return null;
    const key = JSON.stringify([photoSequence, size, face, s]);
    if (thumbCache.has(key)) return thumbCache.get(key);
    let full = $('rendered-photo'), own = false;
    if (JSON.stringify(s) !== renderedStateKey) { full = document.createElement('canvas'); livePhoto.render(full, s); own = true; }
    // A face crop: a square around the landmarks, for small round previews.
    let sx = 0, sy = 0, sw = full.width, sh = full.height;
    const points = livePhoto.points, bw = livePhoto.base.width, bh = livePhoto.base.height;
    if (face && points?.length) {
      const xs = points.map(p => p.x / bw * full.width), ys = points.map(p => p.y / bh * full.height);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const side = Math.min(full.width, full.height, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.25);
      sx = Math.max(0, Math.min(full.width - side, cx - side / 2)); sy = Math.max(0, Math.min(full.height - side, cy - side / 2)); sw = sh = side;
    }
    const ratio = Math.min(1, size / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * ratio)); canvas.height = Math.max(1, Math.round(sh * ratio));
    canvas.getContext('2d').drawImage(full, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', .85);
    // Empty the full-size canvas right away: iOS Safari limits total canvas memory.
    if (own) full.width = full.height = 0;
    canvas.width = canvas.height = 0;
    if (thumbCache.size > 40) thumbCache.clear();
    thumbCache.set(key, url);
    return url;
  }
  const canvasBlob = canvas => canvas.convertToBlob ? canvas.convertToBlob({ type: 'image/jpeg', quality: .92 }).catch(() => null)
    : new Promise(resolve => { try { canvas.toBlob(resolve, 'image/jpeg', .92); } catch { resolve(null); } });

  // ---- Resume data: state and looks always, the photo only when kept. ----
  function schedulePersist(delay = 700) { clearTimeout(persistTimer); persistTimer = setTimeout(persist, delay); }
  // Writes run one at a time, so a later call never skips an unfinished one.
  let persistChain = Promise.resolve();
  function persist() { persistChain = persistChain.then(writeSession, writeSession); return persistChain; }
  async function writeSession() {
    if (!livePhoto) return;
    const keep = keepPhoto() === true;
    const meaningful = hasEdits(state) || looks.length;
    const key = JSON.stringify([sampleMode, keep, photoSequence, state, looks.map(look => look.state)]);
    if (key === lastPersistKey) return;
    lastPersistKey = key;
    if (!meaningful) { if (!touched) return; await removeItem('session'); if (sampleMode || !keep) await removeItem('photo'); return; }
    touched = true;
    const withPhoto = !sampleMode && keep;
    if (withPhoto && photoSavedFor !== photoSequence) {
      const blob = await canvasBlob(livePhoto.base);
      if (blob) { await setItem('photo', blob); photoSavedFor = photoSequence; }
    }
    if (!withPhoto) { await removeItem('photo'); photoSavedFor = -1; }
    await setItem('session', {
      updatedAt: Date.now(), sampleMode, hasPhoto: withPhoto, tab: activeTab,
      state: clone(state), looks: looks.map(look => look.state),
      thumb: sampleMode || withPhoto ? renderLook(state, 200) : null,
    });
  }
  renderHooks.push(() => {
    if (livePhoto && !pendingRestore) schedulePersist();
    // Editing on means the user chose to start over; the offer to continue steps aside.
    if (history.length && !$('resume-prompt').hidden) $('resume-prompt').hidden = true;
    maybeAskKeep();
  });

  // ---- Asking once whether to keep the photo. ----
  function maybeAskKeep() {
    if (promptShown || sampleMode || !livePhoto || keepPhoto() !== null) return;
    if (promptPhoto !== photoSequence) { promptPhoto = photoSequence; promptBaseline = history.length; lookAddedOnPhoto = false; return; }
    if (history.length - promptBaseline < 3 && !lookAddedOnPhoto) return;
    promptShown = true;
    $('keep-prompt-text').textContent = `이 사진을 ${deviceWord()}에만 보관해 둘게요. 서버로 보내지 않고, 언제든 지울 수 있어요.`;
    $('keep-prompt').hidden = false; placeKeepPrompt();
  }
  function setKeepPhoto(value) {
    try { localStorage.setItem(KEEP_KEY, value ? 'yes' : 'no'); } catch {}
    lastPersistKey = '';
    renderKeepSetting();
    // Turning keeping off removes the photo right away, also when there is nothing new to save:
    // the kept photo, the resume preview drawn from it, and library previews of the user's photo.
    if (!value) persistChain = persistChain.then(dropKeptPhoto, dropKeptPhoto);
    schedulePersist(0);
  }
  async function dropKeptPhoto() {
    await removeItem('photo'); photoSavedFor = -1;
    const session = await getItem('session');
    if (session?.hasPhoto) await setItem('session', { ...session, hasPhoto: false, thumb: null });
    if (library.some(item => item.ownPhoto && item.thumb)) {
      library = library.map(item => item.ownPhoto ? { ...item, thumb: null, ownPhoto: false } : item);
      await setItem('library', library); renderLibrary();
    }
  }
  // The question floats over the bottom of the photo so the editing controls stay usable.
  function placeKeepPrompt() {
    const view = document.querySelector('.portrait-viewport').getBoundingClientRect();
    for (const card of [$('keep-prompt'), $('resume-prompt')]) {
      if (card.hidden) continue;
      card.style.left = Math.round(view.left + 12) + 'px';
      card.style.width = Math.round(Math.min(440, view.width - 24)) + 'px';
      card.style.bottom = Math.round(innerHeight - view.bottom + 12) + 'px';
    }
  }
  // The photo area also changes size with the editor view, not only with the window.
  new ResizeObserver(placeKeepPrompt).observe(document.querySelector('.portrait-viewport'));
  addEventListener('resize', placeKeepPrompt);
  $('keep-prompt-yes').addEventListener('click', () => { $('keep-prompt').hidden = true; setKeepPhoto(true); notify('사진을 보관할게요. 보관함에서 언제든 끌 수 있어요.'); });
  $('keep-prompt-no').addEventListener('click', () => { $('keep-prompt').hidden = true; setKeepPhoto(false); });

  // Text that is measured right away is translated first, so its width is final.
  const tr = text => window.HwasaekI18n?.t ? window.HwasaekI18n.t(text) : text;
  // ---- My choices: which color families the person keeps choosing. Counted only from
  // looks they act on (collect, keep, save), on this device, and never judged. ----
  let taste = { count: 0, keys: [], parts: {} };
  const tasteParts = ['hair', 'lip', 'blush', 'eyes', 'foundation'];
  const toneNames = { N: '뉴트럴', C: '쿨', W: '웜' };
  function familyOf(part, color) { return part === 'hair' ? color.category : part === 'foundation' ? toneNames[color.tone] : color.family; }
  async function recordTaste(s) {
    const colorsOf = part => [s[part]?.color, part === 'hair' && s.hair?.style && s.hair.style !== 'solid' ? s.hair.color2 : null].filter(Boolean);
    const key = JSON.stringify(tasteParts.map(part => colorsOf(part).map(color => color.hex).join('+')));
    if (!s || key === JSON.stringify(tasteParts.map(() => '')) || taste.keys.includes(key)) return;
    taste.keys = [...taste.keys, key].slice(-200); taste.count += 1;
    for (const part of tasteParts) for (const color of colorsOf(part)) {
      const family = familyOf(part, color); if (!family) continue;
      const entry = taste.parts[part] ||= { total: 0, families: {}, colors: {} };
      entry.total += 1; entry.families[family] = (entry.families[family] || 0) + 1;
      entry.colors[color.name] = { hex: color.hex, family, n: (entry.colors[color.name]?.n || 0) + 1 };
    }
    await setItem('taste', taste);
  }
  function renderTaste() {
    const box = $('taste'), list = $('taste-list'); list.replaceChildren();
    for (const part of tasteParts) {
      const entry = taste.parts[part]; if (!entry || entry.total < 2) continue;
      const [family, k] = Object.entries(entry.families).sort((a, b) => b[1] - a[1])[0];
      if (k < 2) continue;
      const top = Object.entries(entry.colors).filter(([, c]) => c.family === family).sort((a, b) => b[1].n - a[1].n)[0];
      const row = document.createElement('li');
      const dot = document.createElement('i'); dot.style.background = top[1].hex; dot.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span'); name.className = 'taste-part'; name.textContent = partNames[part] === '헤어' ? '머리색' : partNames[part];
      const value = document.createElement('strong'); value.textContent = family;
      const count = document.createElement('span'); count.className = 'taste-count'; count.textContent = `${k}/${entry.total}`;
      row.append(dot, name, value, count); list.append(row);
    }
    box.hidden = taste.count < 3 || !list.childElementCount;
  }

  // ---- Collecting looks to compare. ----
  function renderLooksChip() {
    const button = $('looks-button'), thumbs = $('looks-thumbs');
    button.hidden = !looks.length && !library.length;
    thumbs.replaceChildren();
    for (const look of looks.slice(-2)) {
      const url = renderLook(look.state, 72, true);
      if (!url) continue;
      const image = document.createElement('img'); image.src = url; image.alt = ''; thumbs.append(image);
    }
    thumbs.hidden = !thumbs.childElementCount;
    $('looks-button').setAttribute('aria-label', looks.length ? `담은 룩 ${looks.length}` : '보관함');
    layoutOverlay();
  }
  // The center chip (whole face / original only) shares the bottom row with the looks
  // and add buttons. If they would touch, the looks button drops its words, and if that
  // is not enough, the center chip moves up one row.
  const centerGroup = document.querySelector('.overlay-bottom-center');
  function layoutBottomRow() {
    const left = $('looks-button'), right = $('add-look'), label = $('looks-label');
    centerGroup.classList.remove('lifted'); left.classList.remove('compact');
    label.textContent = tr(looks.length ? `담은 룩 ${looks.length}` : '보관함');
    if (![...centerGroup.children].some(child => !child.hidden)) return;
    const clash = (a, b) => { if (a.hidden || b.hidden) return false; const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.right > y.left - 6 && x.left < y.right + 6 && x.bottom > y.top && x.top < y.bottom; };
    if (looks.length && clash(left, centerGroup)) { left.classList.add('compact'); label.textContent = String(looks.length); }
    if (clash(left, centerGroup) || clash(right, centerGroup)) centerGroup.classList.add('lifted');
  }
  // Long labels (some languages) can make the looks and add buttons meet on narrow phones.
  function fitLooksAndAdd() {
    const left = $('looks-button'), right = $('add-look');
    if (!looks.length || left.hidden || left.classList.contains('compact')) return;
    const x = left.getBoundingClientRect(), y = right.getBoundingClientRect();
    if (x.right > y.left - 6) { left.classList.add('compact'); $('looks-label').textContent = String(looks.length); }
  }
  // The photo tools on the right edge drop their captions when the photo area is too
  // short for the full column above the add button.
  const rail = document.querySelector('.overlay-top-right');
  function fitRail() {
    rail.classList.remove('compact');
    if (!phoneLayout.matches) return;
    const add = $('add-look').getBoundingClientRect();
    if (rail.getBoundingClientRect().bottom > add.top - 6) rail.classList.add('compact');
  }
  function layoutOverlay() { layoutBottomRow(); fitLooksAndAdd(); fitRail(); }
  new ResizeObserver(() => layoutOverlay()).observe(document.querySelector('.portrait-viewport'));
  new MutationObserver(() => fitRail()).observe(rail, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => layoutOverlay()).observe(centerGroup, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  addEventListener('resize', () => layoutOverlay());
  document.addEventListener('hwasaek:languagechange', () => requestAnimationFrame(layoutOverlay));
  $('add-look').addEventListener('click', () => {
    if (!canEdit()) return;
    if (!hasEdits(state)) { notify('색을 하나 이상 입힌 뒤에 담을 수 있어요.'); return; }
    const key = JSON.stringify(state);
    if (looks.some(look => JSON.stringify(look.state) === key)) { notify('이미 담은 룩이에요.'); return; }
    if (looks.length >= MAX_LOOKS) { notify('4개까지 담을 수 있어요. 하나를 빼면 새로 담을 수 있어요.'); openLooks('current'); return; }
    lookAddedOnPhoto = true; recordTaste(clone(state));
    looks.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, state: clone(state) });
    renderLooksChip();
    notify(looks.length === 1 ? '룩을 담았어요. 하나 더 담으면 나란히 비교할 수 있어요.' : '룩을 담았어요. 4개까지 담을 수 있어요.');
    schedulePersist(); maybeAskKeep();
  });
  $('looks-button').addEventListener('click', () => openLooks(looks.length ? 'current' : 'library'));

  // ---- The looks screen: current looks and the library. ----
  function openLooks(tab) {
    selected = looks.length === 1 ? 0 : -1;
    showLooksTab(tab);
    if (!$('looks-screen').open) $('looks-screen').showModal();
  }
  function showLooksTab(tab) {
    const current = tab === 'current';
    $('looks-tab-current').setAttribute('aria-selected', String(current));
    $('looks-tab-library').setAttribute('aria-selected', String(!current));
    $('looks-current').hidden = !current; $('looks-library').hidden = current;
    if (current) renderLooksGrid(); else renderLibrary();
  }
  function differingParts() {
    if (looks.length < 2) return [];
    return Object.keys(partLabels).filter(part => new Set(looks.map(look => JSON.stringify(look.state[part]))).size > 1);
  }
  function renderLooksGrid() {
    $('looks-count').textContent = looks.length; $('library-count').textContent = library.length;
    const grid = $('looks-grid'); grid.replaceChildren();
    grid.classList.toggle('single', looks.length === 1);
    looks.forEach((look, i) => {
      const tile = document.createElement('div'); tile.className = 'look-tile'; tile.setAttribute('aria-selected', String(i === selected));
      const choose = document.createElement('button'); choose.className = 'look-choose'; choose.setAttribute('aria-pressed', String(i === selected));
      choose.setAttribute('aria-label', `${LETTERS[i]} ${lookName(look.state)}`);
      const image = document.createElement('img'); image.alt = ''; image.src = renderLook(look.state, 480) || '';
      const caption = document.createElement('span'); caption.className = 'look-caption';
      const letter = document.createElement('b'); letter.textContent = LETTERS[i];
      caption.append(letter, document.createTextNode(` ${lookName(look.state)}`));
      choose.append(image, caption);
      choose.addEventListener('click', () => { selected = i; renderLooksGrid(); });
      const remove = document.createElement('button'); remove.className = 'look-remove'; remove.setAttribute('aria-label', `${LETTERS[i]} 빼기`);
      remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
      remove.addEventListener('click', () => { looks.splice(i, 1); if (selected >= looks.length) selected = looks.length - 1; renderLooksGrid(); renderLooksChip(); schedulePersist(); });
      tile.append(choose, remove); grid.append(tile);
    });
    const parts = differingParts();
    $('looks-diff').textContent = looks.length < 2 ? (looks.length ? '룩을 하나 더 담으면 나란히 비교할 수 있어요.' : '') : parts.length ? `다른 부위: ${parts.map(part => partLabels[part]).join(' · ')}` : '';
    $('looks-empty').hidden = looks.length > 0;
    $('looks-apply').disabled = $('looks-keep').disabled = selected < 0 || !looks[selected];
  }
  $('looks-tab-current').addEventListener('click', () => showLooksTab('current'));
  $('looks-tab-library').addEventListener('click', () => showLooksTab('library'));
  $('looks-back').addEventListener('click', () => $('looks-screen').close());
  $('looks-apply').addEventListener('click', () => {
    const look = looks[selected]; if (!look || !livePhoto) return;
    remember(); state = onThisPhoto(look.state); render();
    $('looks-screen').close(); notifyApplied('이 룩으로 바꿨어요. 되돌리기로 돌아갈 수 있어요.');
  });
  $('looks-keep').addEventListener('click', () => { const look = looks[selected]; if (look) openKeep(look.state); });

  // Moles mark spots on one face, so a saved look keeps the moles of the photo on screen.
  function onThisPhoto(lookState) { const next = withDefaults(lookState); next.foundation.moles = clone(state.foundation.moles); return next; }
  function renderLibrary() {
    $('looks-count').textContent = looks.length; $('library-count').textContent = library.length;
    const list = $('library-list'); list.replaceChildren();
    for (const item of library) {
      const row = document.createElement('li'); row.className = 'library-item';
      const preview = document.createElement('span'); preview.className = 'library-preview';
      if (item.thumb) { const image = document.createElement('img'); image.src = item.thumb; image.alt = ''; preview.append(image); }
      else { const dots = document.createElement('span'); dots.className = 'library-dots'; swatchRow(dots, item.state); preview.append(dots); }
      const text = document.createElement('span'); text.className = 'library-text';
      const name = document.createElement('strong'); name.textContent = item.name;
      const meta = document.createElement('span'); meta.textContent = `${dateText(item.createdAt)} · ${item.thumb ? '사진 포함' : '색 조합만'}`;
      text.append(name, meta);
      const apply = document.createElement('button'); apply.className = 'text-button library-apply'; apply.textContent = '지금 사진에 입히기';
      apply.addEventListener('click', () => { if (!livePhoto) { notify('사진을 확인하고 있어요. 잠시 기다려주세요.'); return; } remember(); state = onThisPhoto(item.state); render(); $('looks-screen').close(); notifyApplied('보관한 룩을 입혔어요. 되돌리기로 돌아갈 수 있어요.'); });
      const remove = document.createElement('button'); remove.className = 'look-remove library-remove'; remove.setAttribute('aria-label', `${item.name} 지우기`);
      remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
      remove.addEventListener('click', async () => { library = library.filter(entry => entry.id !== item.id); await setItem('library', library); renderLibrary(); renderLooksChip(); });
      row.append(preview, text, apply, remove); list.append(row);
    }
    $('library-empty').hidden = library.length > 0;
    renderTaste();
    renderKeepSetting();
  }
  function renderKeepSetting() {
    const keep = keepPhoto() === true;
    $('keep-photo-switch').setAttribute('aria-checked', String(keep));
  }
  $('keep-photo-switch').addEventListener('click', () => { const next = keepPhoto() !== true; setKeepPhoto(next); notify(next ? '사진을 보관할게요. 보관함에서 언제든 끌 수 있어요.' : '보관한 사진을 지웠어요. 앞으로 사진은 보관하지 않아요.'); });
  $('clear-kept').addEventListener('click', async () => {
    if (!clearArmed) { clearArmed = setTimeout(() => { clearArmed = 0; $('clear-kept').textContent = '보관한 사진과 룩 모두 지우기'; }, 4000); $('clear-kept').textContent = '한 번 더 누르면 모두 지워요'; return; }
    clearTimeout(clearArmed); clearArmed = 0; $('clear-kept').textContent = '보관한 사진과 룩 모두 지우기';
    library = []; taste = { count: 0, keys: [], parts: {} };
    await Promise.all([removeItem('library'), removeItem('session'), removeItem('photo'), removeItem('taste')]);
    lastPersistKey = ''; photoSavedFor = -1;
    renderLibrary(); renderLooksChip(); notify('보관한 사진과 룩을 모두 지웠어요.');
  });

  // ---- Keeping a look in the library. ----
  let keepTarget = null;
  function openKeep(s) {
    if (!livePhoto) return;
    if (library.length >= MAX_LIBRARY) { notify('보관함에는 50개까지 넣을 수 있어요. 안 쓰는 룩을 지운 뒤 다시 넣어 주세요.'); return; }
    keepTarget = clone(s);
    $('keep-name').value = lookName(keepTarget);
    $('keep-dialog-note').textContent = sampleMode || keepPhoto() === true ? '미리보기 사진과 함께 보관해요.' : '사진 없이 색 조합만 보관해요.';
    if ($('save-sheet').open) $('save-sheet').close();
    $('keep-dialog').showModal();
    $('keep-name').select();
  }
  $('keep-cancel').addEventListener('click', () => $('keep-dialog').close());
  $('keep-confirm').addEventListener('click', async () => {
    if (!keepTarget || $('keep-confirm').disabled) return;
    $('keep-confirm').disabled = true;
    try { await livePhoto?.settled?.(); } finally { $('keep-confirm').disabled = false; }
    if (!keepTarget) return;
    recordTaste(keepTarget);
    const withThumb = sampleMode || keepPhoto() === true;
    library.unshift({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: $('keep-name').value.trim() || lookName(keepTarget), state: keepTarget, thumb: withThumb ? renderLook(keepTarget, 200) : null, ownPhoto: withThumb && !sampleMode, createdAt: Date.now() });
    keepTarget = null;
    // put() reports the stored key; nothing means storage refused it (for example, the device is full).
    const kept = await setItem('library', library) !== undefined;
    $('keep-dialog').close(); renderLooksChip();
    if ($('looks-screen').open) renderLooksGrid();
    notify(kept ? '보관함에 넣었어요.' : '보관함에 넣지 못했어요. 기기 저장 공간을 확인해 주세요.');
    maybeAskKeep();
  });

  // ---- Save sheet: saving the photo, keeping the look. ----
  $('save-open').addEventListener('click', () => {
    if ($('save-open').disabled) return;
    $('save-sheet-note').hidden = !comparisonMode && !originalMode;
    $('save-sheet-note').textContent = originalMode ? '원본 화면 그대로 저장해요.' : '비교 화면 그대로 저장해요.';
    $('save-sheet').showModal();
  });
  $('save-button').addEventListener('click', () => { if ($('save-sheet').open) $('save-sheet').close(); });
  $('save-sheet-close').addEventListener('click', () => $('save-sheet').close());
  $('sheet-keep').addEventListener('click', () => openKeep(state));
  $('save-button').addEventListener('click', () => { if (livePhoto) recordTaste(clone(state)); });
  $('sheet-library').addEventListener('click', () => { $('save-sheet').close(); openLooks('library'); });
  // Only a tap on the backdrop closes a sheet; the sheet's own padding and gaps also report the dialog as the target.
  const onBackdrop = (dialog, event) => { if (event.target !== dialog) return false; const r = dialog.getBoundingClientRect(); return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom; };
  window.HwasaekOnBackdrop = onBackdrop;
  for (const id of ['save-sheet', 'keep-dialog', 'photo-menu']) $(id).addEventListener('click', event => { if (onBackdrop($(id), event)) $(id).close(); });

  // ---- Offering to continue the last session. ----
  function renderResume(session) {
    $('resume-thumb').hidden = !session.thumb;
    if (session.thumb) $('resume-thumb').src = session.thumb;
    $('resume-title').textContent = lookName(session.state);
    swatchRow($('resume-swatches'), session.state);
    $('resume-button').textContent = session.looks.length > 1 ? '담은 룩 이어서 비교하기' : '이어서 편집하기';
    $('resume-photo-note').textContent = session.hasPhoto ? '보관한 사진으로 이어서 할 수 있어요' : session.sampleMode ? '샘플 사진으로 편집했어요' : '사진은 보관하지 않았어요. 사진을 다시 고르면 같은 색을 입혀 볼 수 있어요.';
  }
  async function offerResume() {
    const session = await getItem('session');
    if (!session || touched || history.length || window.HwasaekShare?.incoming) return;
    renderResume(session);
    $('resume-prompt').hidden = false; placeKeepPrompt();
  }
  async function resume() {
    $('resume-prompt').hidden = true;
    const session = await getItem('session');
    if (!session) return;
    touched = true;
    looks = session.looks.map((lookState, i) => ({ id: `r${i}`, state: withDefaults(lookState) }));
    pendingRestore = { state: withDefaults(session.state), tab: session.tab, openLooks: session.looks.length > 1 };
    if (session.hasPhoto) {
      const blob = await getItem('photo');
      if (blob && await usePhotoFile(new File([blob], 'hwasaek-resume.jpg', { type: 'image/jpeg' }))) return;
      notify('보관한 사진을 찾지 못했어요. 색 조합만 이어서 보여 드려요.');
    } else if (!session.sampleMode) notify('사진은 보관하지 않았어요. 새 사진을 고르면 같은 색을 입혀 볼 수 있어요.');
    // Without a kept photo, the same colors go on the photo already on screen (without the other photo's moles).
    pendingRestore.state.foundation.moles = []; for (const look of looks) look.state.foundation.moles = [];
    if (livePhoto) applyPending();
  }
  function applyPending() {
    const pending = pendingRestore; if (!pending || !livePhoto) return;
    pendingRestore = null;
    state = clone(pending.state); history = [];
    if (pending.tab && pending.tab !== activeTab) selectTab(pending.tab); else render();
    renderLooksChip();
    if (pending.openLooks) openLooks('current');
  }
  document.addEventListener('hwasaek:photo', event => {
    thumbCache.clear(); lastPersistKey = '';
    if (!event.detail.ready) return;
    if (pendingRestore) applyPending(); else renderLooksChip();
  });
  // Previews drawn before the hair edge was ready are drawn again.
  document.addEventListener('hwasaek:edge', () => {
    thumbCache.clear(); lastPersistKey = ''; schedulePersist(); renderLooksChip();
    if ($('looks-screen').open && !$('looks-current').hidden) showLooksTab('current');
  });
  $('resume-button').addEventListener('click', resume);
  $('resume-dismiss').addEventListener('click', () => { $('resume-prompt').hidden = true; });

  // ---- The intro. Android and Toss show their own before the editor appears. ----
  const INTRO_KEY = 'hwasaek.intro.v1';
  const intro = $('web-intro'), hostIntro = Boolean(window.HwasaekApp?.isAndroid || window.HwasaekApp?.isToss);
  let introClosed;
  const introDone = new Promise(resolve => { introClosed = resolve; });
  function showIntro() { if (!intro.open) intro.showModal(); }
  if (hostIntro) { intro.remove(); introClosed(); }
  else {
    intro.addEventListener('cancel', event => event.preventDefault());
    // Like an app launch, the intro opens once per visit (browser tab), not on every reload.
    intro.addEventListener('close', () => { try { sessionStorage.setItem(INTRO_KEY, 'seen'); } catch {} introClosed(); });
    $('web-intro-start').addEventListener('click', () => intro.close());
    let seen = false; try { seen = sessionStorage.getItem(INTRO_KEY) === 'seen'; } catch {}
    if (seen) introClosed(); else showIntro();
  }

  // Returning visitors with something to continue see the start screen first.
  // Wait for every script (language, onboarding) before deciding. Toss loads the
  // scripts after DOMContentLoaded and signals when its intro has finished.
  const scriptsReady = (window.HwasaekApp?.isToss && window.HwasaekApp.whenStarted)
    || new Promise(resolve => {
      // Deferred scripts run while readyState is already 'interactive', before DOMContentLoaded.
      if (document.readyState === 'complete') { resolve(); return; }
      document.addEventListener('DOMContentLoaded', resolve, { once: true }); addEventListener('load', resolve, { once: true });
    });
  scriptsReady.then(() => new Promise(resolve => setTimeout(resolve, 0))).then(async () => {
    library = ((await getItem('library')) || []).map(item => ({ ...item, state: withDefaults(item.state) }));
    taste = (await getItem('taste')) || taste;
    let session = await getItem('session');
    if (session && Date.now() - session.updatedAt > EXPIRE_MS && session.hasPhoto) {
      await removeItem('photo'); session = { ...session, hasPhoto: false, thumb: null }; await setItem('session', session);
    }
    renderLooksChip();
    if (!session) return;
    // Offer to continue once the intro and the first-visit guide are out of the way.
    await introDone;
    const tour = $('onboarding-dialog');
    if (tour?.open) tour.addEventListener('close', offerResume, { once: true }); else offerResume();
  });

  // Dates are formatted per language, so redraw them when the language changes.
  document.addEventListener('hwasaek:languagechange', async () => {
    renderLibrary();
    if (!$('resume-prompt').hidden) renderResume(await getItem('session'));
  });

  window.HwasaekLooks = { openLooks, showIntro, introDone, lookName, thumb: s => renderLook(s, 72, true), get looks() { return looks; }, get library() { return library; }, persistNow: () => persist(),
    clearMoles() { for (const look of looks) look.state.foundation.moles = []; } };
})();
