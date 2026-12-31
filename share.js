/* Sharing without a server: look links carry only colors, and cards are images the
   user saves or hands to another app. Nothing here uploads a photo. */
(function () {
  'use strict';
  // Sheets marked autofocus take focus themselves when they open. Browsers otherwise focus
  // their first button (Close), and some phones then draw a focus box on it.
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () {
    showModal.call(this);
    if (this.hasAttribute('autofocus')) { this.tabIndex = -1; this.focus({ preventScroll: true }); }
  };
  const host = window.HwasaekApp || {};
  const inApp = Boolean(host.isAndroid || host.isToss);
  // The Android app can send a card through its own share sheet; Toss can only save images.
  const appSend = Boolean(host.canShareImages && host.confirmShare && host.shareCanvas);
  const tr = text => window.HwasaekI18n?.t ? window.HwasaekI18n.t(text) : text;
  const LINK_PARAM = 'look';

  // ---- Look links: colors by hex value, numbers within their slider ranges. ----
  // Colors are found by value, not by position, so reordering a palette keeps old links working.
  const colorFields = {
    'foundation.color': () => palettes.foundation, 'lip.color': () => palettes.lip, 'blush.color': () => palettes.blush,
    'hair.color': () => palettes.hair, 'hair.color2': () => palettes.hair, 'eyes.color': () => palettes.eyes, 'eyes.linerColor': () => MakeupPalettes.liner,
    'eyes.browColor': () => MakeupPalettes.brow, 'eyes.lensColor': () => MakeupPalettes.lens,
  };
  const ranges = { linerAngle: [-35, 45], aegyoPosition: [-100, 100] };
  const choices = { finish: ['matte', 'gloss'], shadowFinish: ['matte', 'gloss'], style: ['solid', 'ombre', 'root', 'underneath', 'split'] };
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  function nearest(list, hex, finish) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
    const exact = list.filter(color => color.hex.toLowerCase() === hex.toLowerCase());
    if (exact.length) return exact.find(color => !finish || color.finish === finish) || exact[0];
    const target = rgb(hex); let best = null, distance = Infinity;
    for (const color of list) { const d = rgb(color.hex).reduce((sum, v, i) => sum + (v - target[i]) ** 2, 0); if (d < distance && (!finish || color.finish === finish)) { best = color; distance = d; } }
    return best;
  }
  function encodeLook(s) {
    const out = {};
    for (const part of Object.keys(initial)) {
      const diff = {};
      for (const [key, value] of Object.entries(s[part] || {})) {
        if (key === 'moles') continue; // Moles belong to one face, not to a look.
        if (JSON.stringify(value) === JSON.stringify(initial[part][key])) continue;
        diff[key] = value && typeof value === 'object' ? (value.finish ? `${value.hex}:${value.finish}` : value.hex) : value;
      }
      if (Object.keys(diff).length) out[part] = diff;
    }
    const json = JSON.stringify(out);
    const bytes = new TextEncoder().encode(json);
    let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
    return '1.' + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeLook(code) {
    try {
      if (typeof code !== 'string' || code.length > 2000 || !code.startsWith('1.')) return null;
      const base = code.slice(2).replace(/-/g, '+').replace(/_/g, '/');
      const binary = atob(base + '==='.slice((base.length + 3) % 4));
      const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0))));
      if (!data || typeof data !== 'object') return null;
      const result = clone(initial);
      for (const part of Object.keys(initial)) {
        const source = data[part]; if (!source || typeof source !== 'object') continue;
        for (const [key, value] of Object.entries(source)) {
          if (!(key in initial[part]) || key === 'moles') continue;
          const field = `${part}.${key}`, base = initial[part][key];
          if (colorFields[field]) {
            // The liner keeps a color even when it is off, and drawing reads it.
            if (value === null) { if (field !== 'eyes.linerColor') result[part][key] = null; continue; }
            if (typeof value !== 'string') continue;
            const [hex, finish] = value.split(':');
            const color = nearest(colorFields[field](), hex, choices.finish.includes(finish) ? finish : undefined);
            if (color) result[part][key] = color;
          } else if (choices[key]) { if (choices[key].includes(value)) result[part][key] = value; }
          else if (typeof base === 'boolean') { if (typeof value === 'boolean') result[part][key] = value; }
          else if (typeof base === 'number' || key === 'lensSize') {
            const [min, max] = ranges[key] || [0, 100];
            if (Number.isFinite(value)) result[part][key] = Math.round(Math.max(min, Math.min(max, value)));
          }
        }
      }
      return result;
    } catch { return null; }
  }
  // The app runs from a local origin, so its links point at the public web app (which the app also opens).
  const linkBase = () => (host.isAndroid || !location.protocol.startsWith('http') ? 'https://hwasaek.vercel.app/' : location.origin + location.pathname);
  const lookLink = s => `${linkBase()}?${LINK_PARAM}=${encodeLook(s)}`;

  // A link opened here applies its colors once the photo is ready.
  const params = new URLSearchParams(location.search);
  let incoming = params.has(LINK_PARAM) ? decodeLook(params.get(LINK_PARAM)) : null;
  // A broken link is reported after the photo is ready, so the ready message does not cover it.
  let brokenLink = params.has(LINK_PARAM) && !incoming;
  // Kept to hand the same look to the Android app (see offerApp).
  const receivedCode = incoming && /^[A-Za-z0-9._-]+$/.test(params.get(LINK_PARAM)) ? params.get(LINK_PARAM) : null;
  if (params.has(LINK_PARAM)) {
    params.delete(LINK_PARAM);
    const query = params.toString();
    window.history.replaceState(window.history.state, '', location.pathname + (query ? `?${query}` : '') + location.hash);
  }
  function applyIncoming() {
    if (!incoming || !livePhoto) return;
    const look = incoming; incoming = null;
    // A whole look is applied even when the open tab's part is unavailable on this photo (mutate would refuse it).
    remember();
    for (const part of Object.keys(initial)) state[part] = { ...look[part], ...(part === 'foundation' ? { moles: state.foundation.moles } : {}) };
    render();
    const parts = ['hair', 'lip', 'eyes', 'blush', 'foundation'].filter(part => JSON.stringify(look[part]) !== JSON.stringify(initial[part]));
    if (parts[0] && parts[0] !== activeTab) selectTab(parts[0]);
    const message = sampleMode ? '받은 룩을 입혔어요. 사진 바꾸기로 내 사진에도 입혀 보세요.' : '받은 룩을 입혔어요. 되돌리기로 돌아갈 수 있어요.';
    (window.HwasaekLooks?.introDone || Promise.resolve()).then(() => notifyApplied(message));
  }
  // On Android a look link belongs in the app: it opens there with the same look when installed,
  // and the Play Store page otherwise. Messengers such as KakaoTalk open links in their own browser,
  // where Android never offers the app, so the page sends the visitor on at once. Browsers that block
  // a launch without a tap keep the button; iPhone stays on the web app.
  const ANDROID_PACKAGE = 'app.hwasaek.android';
  if (receivedCode && !inApp && /Android/i.test(navigator.userAgent)) {
    const store = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
    $('app-open-link').href = `intent://hwasaek.vercel.app/?${LINK_PARAM}=${receivedCode}#Intent;scheme=https;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(store)};end`;
    $('app-open').hidden = false;
    $('app-open-link').click();
  }
  $('app-open-close').addEventListener('click', () => { $('app-open').hidden = true; });
  // The Android app passes a look link it was opened with (or receives while running).
  function receive(code) {
    const look = decodeLook(String(code || ''));
    if (!look) { if (livePhoto) notify('링크를 열지 못했어요. 링크가 잘렸는지 확인해 주세요.'); else brokenLink = true; return; }
    incoming = look; applyIncoming();
  }
  document.addEventListener('hwasaek:photo', event => {
    if (!event.detail.ready) return;
    if (brokenLink) { brokenLink = false; notify('링크를 열지 못했어요. 링크가 잘렸는지 확인해 주세요.'); }
    applyIncoming();
  });
  if (incoming) setTimeout(applyIncoming, 0);

  // ---- Card images. ----
  const fontFamily = getComputedStyle(document.documentElement).fontFamily || 'sans-serif';
  const font = (weight, size) => `${weight} ${size}px ${fontFamily}`;
  function faceBox(scaleX, scaleY, lift) {
    const w = livePhoto.base.width, h = livePhoto.base.height, points = livePhoto.points;
    if (!points?.length) return { x: 0, y: 0, w, h };
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const fw = Math.max(...xs) - Math.min(...xs), fh = Math.max(...ys) - Math.min(...ys);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2 - fh * lift;
    const bw = Math.min(w, fw * scaleX), bh = Math.min(h, fh * scaleY);
    return { x: Math.max(0, Math.min(w - bw, cx - bw / 2)), y: Math.max(0, Math.min(h - bh, cy - bh / 2)), w: bw, h: bh };
  }
  // Crop a box with the target's aspect ratio out of a source canvas.
  function drawCover(ctx, source, box, x, y, w, h) {
    const ratio = w / h; let { x: sx, y: sy, w: sw, h: sh } = box;
    if (sw / sh > ratio) { const nw = sh * ratio; sx += (sw - nw) / 2; sw = nw; } else { const nh = sw / ratio; sy += (sh - nh) / 2; sh = nh; }
    sx = Math.max(0, Math.min(source.width - sw, sx)); sy = Math.max(0, Math.min(source.height - sh, sy));
    ctx.drawImage(source, sx, sy, sw, sh, x, y, w, h);
  }
  function rounded(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fitText(ctx, text, maxWidth) { if (ctx.measureText(text).width <= maxWidth) return text; let t = text; while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1); return t + '…'; }
  // Advice for the hairdresser must not lose its end: a long line gets smaller type before it is cut.
  function drawFitted(ctx, text, x, y, maxWidth, weight, size) {
    let s = size; ctx.font = font(weight, s); while (s > size * .7 && ctx.measureText(text).width > maxWidth) ctx.font = font(weight, --s);
    ctx.fillText(fitText(ctx, text, maxWidth), x, y);
  }
  // Wraps at spaces, and inside a word when it is too long (Japanese and Chinese have no spaces).
  function wrap(ctx, text, maxWidth) {
    const lines = []; let line = '';
    for (const token of text.split(/(\s+)/)) {
      const pieces = ctx.measureText(token).width > maxWidth ? [...token] : [token];
      for (const piece of pieces) {
        const next = line + piece;
        if (ctx.measureText(next).width > maxWidth && line.trim()) { lines.push(line.trimEnd()); line = piece.trimStart(); } else line = next;
      }
    }
    if (line.trim()) lines.push(line.trim()); return lines;
  }
  // The renderer draws the whole photo with the makeup, at the analysis size. One canvas is
  // reused and emptied afterwards: iOS Safari caps total canvas memory and draws nothing past it.
  let scratch = null;
  function rendered(s) { scratch ||= document.createElement('canvas'); livePhoto.render(scratch, s); return scratch; }
  function releaseScratch() { if (scratch) { scratch.width = scratch.height = 0; scratch = null; } }
  function cardFrame(title, subtitle) {
    const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    const bg = ctx.createLinearGradient(0, 0, 0, 1350); bg.addColorStop(0, '#f3eafa'); bg.addColorStop(.5, '#fcf9f7'); ctx.fillStyle = bg; ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = '#5b21b6'; ctx.font = font(800, 34); ctx.textBaseline = 'alphabetic'; ctx.fillText(tr('화색'), 64, 96);
    ctx.fillStyle = '#221c29'; ctx.font = font(800, 60); ctx.fillText(fitText(ctx, tr(title), 952), 64, 186);
    ctx.fillStyle = '#5c5657'; ctx.font = font(500, 32); ctx.fillText(fitText(ctx, tr(subtitle), 952), 64, 240);
    return { canvas, ctx };
  }
  function footer(ctx, text) { ctx.fillStyle = '#8a8183'; ctx.font = font(500, 26); wrap(ctx, tr(text), 952).forEach((line, i) => ctx.fillText(line, 64, 1290 - (wrap(ctx, tr(text), 952).length - 1 - i) * 36)); }

  function voteCard(looks = window.HwasaekLooks.looks.slice(0, 4)) {
    const { canvas, ctx } = cardFrame('어떤 게 더 어울려?', '마음에 드는 걸 골라서 답장해 줘');
    const n = looks.length, gap = 24, left = 64, top = 290, width = 952, height = 900;
    const cols = 2, rows = n > 2 ? 2 : 1, tw = (width - gap) / cols, th = (height - gap * (rows - 1)) / rows;
    // Looks that differ at the ends of the hair need the ends on the card.
    const ends = looks.some(({ state: { hair } }) => hairStyles[hair?.style]?.long && !hairLocked(hair.style) && (hair.color || hair.color2));
    const box = ends ? hairBox(tw / th) : faceBox(1.9, 1.75, .12);
    looks.forEach((look, i) => {
      const row = Math.floor(i / cols); let col = i % cols;
      let x = left + col * (tw + gap); const y = top + row * (th + gap);
      if (n === 3 && i === 2) x = left + (width - tw) / 2;
      ctx.save(); rounded(ctx, x, y, tw, th, 28); ctx.clip();
      drawCover(ctx, rendered(look.state), box, x, y, tw, th);
      const shade = ctx.createLinearGradient(0, y + th - 150, 0, y + th); shade.addColorStop(0, '#0000'); shade.addColorStop(1, '#000a'); ctx.fillStyle = shade; ctx.fillRect(x, y + th - 150, tw, 150);
      ctx.restore();
      ctx.fillStyle = '#5b21b6'; ctx.beginPath(); ctx.arc(x + 48, y + 48, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = font(800, 32); ctx.textAlign = 'center'; ctx.fillText('ABCD'[i], x + 48, y + 59); ctx.textAlign = 'left';
      drawFitted(ctx, window.HwasaekLooks.lookName(look.state).split(' · ').map(tr).join(' · '), x + 24, y + th - 30, tw - 48, 700, 30);
    });
    footer(ctx, '화색으로 만든 가상 메이크업이에요. 실제 제품 색과 다를 수 있어요.');
    return canvas;
  }
  // The photo decides what shows: short or tied hair draws a gradient as one color, and the card says the same.
  function shownHair(hair) {
    const style = hairStyles[hair.style] ? hair.style : 'solid';
    if (style === 'solid') return { ...hair, style, color2: null };
    if (!hairLocked(style)) return { ...hair, style };
    return { ...hair, style: 'solid', color: hair.color || hair.color2, intensity: hair.color ? hair.intensity : hair.intensity2, color2: null };
  }
  function hairSentence(hair) {
    if (hair.style === 'ombre') return { '귀': '귀 높이부터 색이 바뀌어요', '턱선': '턱선부터 색이 바뀌어요', '어깨': '어깨부터 색이 바뀌어요', '가슴': '가슴부터 색이 바뀌어요' }[hairPlace(hair)];
    if (hair.style === 'underneath') return { '귀': '귀 아래쪽 머리만 색이 달라요', '턱선': '턱선 아래쪽 머리만 색이 달라요', '어깨': '어깨 아래쪽 머리만 색이 달라요', '가슴': '가슴 아래쪽 머리만 색이 달라요' }[hairPlace(hair)];
    if (hair.style === 'root') return hair.position < 34 ? '정수리 가까이만 색이 달라요' : hair.position < 67 ? '이마 높이까지 색이 달라요' : '눈높이까지 색이 달라요';
    return '사진에 보이는 왼쪽과 오른쪽이에요';
  }
  // Hair from the crown down, so the ends of a gradient are on the card.
  function hairBox(ratio) {
    const e = livePhoto.hairExtent, w = livePhoto.base.width, h = livePhoto.base.height, xs = livePhoto.points.map(p => p.x);
    const top = Math.max(0, e.top - h * .02), bottom = Math.min(h, e.bottom + h * .02), bw = Math.min(w, (bottom - top) * ratio), bh = Math.min(h - top, bw / ratio);
    return { x: Math.max(0, Math.min(w - bw, (Math.min(...xs) + Math.max(...xs)) / 2 - bw / 2)), y: top, w: bw, h: bh };
  }
  const guideLines = color => { const found = window.HwasaekHairGuide?.guide[color.name]; return found ? [`${tr('밝기(레벨)')} ${tr(found[0])}`, `${tr('검은 머리에서 탈색')}: ${tr(found[1])}`] : []; };
  function hairDot(ctx, color, x, y, r) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (color) ctx.fillStyle = color.hex; else { const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r); g.addColorStop(.5, '#3a2a24'); g.addColorStop(.5, '#5a463d'); ctx.fillStyle = g; }
    ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.stroke();
  }
  function salonCard(source = state.hair) {
    const hair = shownHair(source), two = hair.style !== 'solid', info = hairStyles[hair.style];
    const { canvas, ctx } = two ? cardFrame('이 머리로 해 주세요', '화색에서 미리 입혀 본 머리예요') : cardFrame('이 머리색으로 해 주세요', '화색에서 미리 입혀 본 머리색이에요');
    const top = 290, tw = 464, th = two ? 520 : 600, box = two && info.long ? hairBox(tw / th) : faceBox(2.3, 2.3, .3);
    [[livePhoto.base, '지금'], [null, two ? '원하는 머리' : '원하는 색']].forEach(([image, label], i) => {
      image ||= rendered({ ...clone(initial), hair: clone(hair) });
      const x = 64 + i * (tw + 24);
      ctx.save(); rounded(ctx, x, top, tw, th, 28); ctx.clip(); drawCover(ctx, image, box, x, top, tw, th); ctx.restore();
      ctx.fillStyle = i ? '#5b21b6' : '#29252699';
      ctx.font = font(700, 28); const w = ctx.measureText(tr(label)).width + 40; rounded(ctx, x + 20, top + 20, w, 52, 26); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(tr(label), x + 40, top + 56);
    });
    if (two) {
      // Technique and where it sits, then what each slot takes.
      const y = top + th + 30; ctx.font = font(700, 28); const name = tr(info.name), w = ctx.measureText(name).width + 44;
      ctx.fillStyle = '#ece1f9'; rounded(ctx, 64, y, w, 52, 26); ctx.fill(); ctx.fillStyle = '#5b21b6'; ctx.fillText(name, 86, y + 36);
      ctx.fillStyle = '#221c29'; drawFitted(ctx, tr(hairSentence(hair)), 64 + w + 20, y + 37, 952 - w - 20, 600, 30);
      [['color', 'intensity'], ['color2', 'intensity2']].forEach(([key, strength], i) => {
        const color = hair[key], ry = y + 78 + i * 140; hairDot(ctx, color, 104, ry + 50, 38);
        ctx.fillStyle = '#5b21b6'; ctx.font = font(700, 30); const tag = hairSlotLabel(info.slots[i]); ctx.fillText(tag, 172, ry + 38); const lead = ctx.measureText(tag).width + 18;
        ctx.fillStyle = '#221c29'; ctx.font = font(800, 38); ctx.fillText(fitText(ctx, tr(color ? color.name : '원래 머리'), 844 - lead), 172 + lead, ry + 39);
        ctx.fillStyle = '#5c5657';
        const guide = color ? guideLines(color) : [], lines = color ? [[color.hex.toUpperCase(), `${tr('진하기')} ${hair[strength]}%`, ...guide.slice(0, 1)].join('  ·  '), ...guide.slice(1)] : [tr('시술하지 않아요')];
        lines.forEach((line, n) => drawFitted(ctx, line, 172, ry + 78 + n * 36, 844, 500, 27));
      });
    } else {
      const color = hair.color, y = top + th + 50; hairDot(ctx, color, 120, y + 56, 56);
      ctx.fillStyle = '#221c29'; ctx.font = font(800, 52); ctx.fillText(fitText(ctx, tr(color.name), 780), 204, y + 46);
      ctx.fillStyle = '#5c5657'; ctx.font = font(500, 32); ctx.fillText([tr(color.category || ''), color.hex.toUpperCase(), `${tr('진하기')} ${hair.intensity}%`].filter(Boolean).join('  ·  '), 204, y + 98);
      guideLines(color).forEach((line, n) => drawFitted(ctx, line, 204, y + 146 + n * 40, 812, 500, 29));
    }
    footer(ctx, '화면 속 가상 색상이에요. 실제 결과는 모발 상태와 시술 방법에 따라 달라질 수 있어요.');
    return canvas;
  }

  // ---- Preview, save and share. ----
  // A web page cannot write to the phone's photo library: a download lands in Files or
  // Downloads. The share sheet's "Save image" is the way into the library, so phones use it.
  let current = null;
  const touch = window.matchMedia('(pointer: coarse)');
  const canShareFiles = file => !inApp && typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [file] }));
  const viaShareSheet = file => touch.matches && canShareFiles(file);
  function download(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
  // Returns how the file left: shared, cancelled, preview (needs one more tap) or downloaded.
  async function saveFile(blob, name, title) {
    const file = new File([blob], name, { type: blob.type || 'image/png' });
    if (viaShareSheet(file)) {
      try { await navigator.share({ files: [file] }); return 'shared'; }
      catch (error) {
        if (error?.name === 'AbortError') return 'cancelled';
        // iOS allows the share sheet only right after a tap; preparing the photo can take longer.
        if (error?.name === 'NotAllowedError') { showPreview({ kind: 'file', file, canvas: null }, title); return 'preview'; }
        throw error;
      }
    }
    const url = URL.createObjectURL(blob); download(url, name); setTimeout(() => URL.revokeObjectURL(url), 1500);
    return 'downloaded';
  }
  function releaseCurrent() {
    if (!current) return;
    if (current.url) URL.revokeObjectURL(current.url);
    if (current.canvas) current.canvas.width = current.canvas.height = 0;
    current = null;
  }
  function showPreview(next, title) {
    releaseCurrent();
    current = { ...next, url: URL.createObjectURL(next.file) };
    const sheet = viaShareSheet(current.file);
    $('card-title').textContent = title;
    $('card-preview').src = current.url;
    if (next.kind === 'file') $('card-pick').hidden = true;
    // Apps save to the gallery only (sending comes with the native share bridge), so their
    // notes say to save first.
    const saveOnly = inApp && !appSend;
    $('card-note').textContent = next.kind === 'vote'
      ? (saveOnly ? '이미지를 저장해 메신저로 보내면 친구가 답장으로 골라 줄 수 있어요.' : '카드를 보내면 친구가 답장으로 골라 줄 수 있어요. 사진은 내가 보내는 곳에만 전달돼요.')
      : next.kind === 'salon'
        ? (saveOnly ? '이미지를 저장해 두고 미용실에서 보여 주세요.' : '미용실에서 이 카드를 보여 주세요. 사진은 내가 보내는 곳에만 전달돼요.')
        : '아래 버튼을 누르면 공유 창이 열려요.';
    if (sheet) $('card-note').textContent += ' ' + tr("공유 창에서 '이미지 저장'을 누르면 사진 앱에 저장돼요.");
    // Phones: one button opens the share sheet (save to photos or send). Elsewhere: save, and share if supported.
    if (inApp) {
      // Apps: save to the gallery, and send through the app's share sheet where it exists.
      $('card-save').hidden = false; $('card-save').textContent = '저장하기';
      $('card-share').hidden = !appSend; $('card-share').textContent = '보내기';
    } else {
      $('card-save').hidden = sheet; $('card-save').textContent = '이미지 저장';
      $('card-share').hidden = !sheet && !canShareFiles(current.file);
      $('card-share').textContent = sheet ? '저장하거나 보내기' : '공유하기';
    }
    if ($('save-sheet').open) $('save-sheet').close();
    if (!$('card-dialog').open) $('card-dialog').showModal();
  }
  // What goes on the card. The default needs no choice (every collected look; the hair on
  // screen); a small picker appears only when there is something to choose.
  let pick = null;
  function hairChoices() {
    const seen = new Set(), list = [];
    for (const hair of [state.hair, ...(window.HwasaekLooks?.looks || []).map(look => look.state.hair)]) {
      if (!hair) continue; const shown = shownHair(hair);
      const key = JSON.stringify(shown.style === 'solid' ? [shown.color?.hex, shown.intensity] : [shown.style, shown.color?.hex, shown.intensity, shown.color2?.hex, shown.intensity2, shown.position, shown.blend]);
      if ((!shown.color && !shown.color2) || seen.has(key)) continue;
      seen.add(key); list.push(clone(shown));
    }
    return list;
  }
  function renderPicker() {
    const box = $('card-pick-options'); box.replaceChildren();
    if (pick.kind === 'vote') {
      const looks = window.HwasaekLooks.looks.slice(0, 4);
      $('card-pick').hidden = looks.length < 3;
      $('card-pick-label').textContent = '카드에 넣을 룩';
      looks.forEach((look, i) => {
        const on = pick.vote.has(i), button = document.createElement('button');
        button.type = 'button'; button.className = 'card-pick-option'; button.setAttribute('aria-pressed', String(on));
        const thumb = window.HwasaekLooks.thumb?.(look.state);
        if (thumb) { const img = document.createElement('img'); img.src = thumb; img.alt = ''; button.append(img); }
        const name = document.createElement('span'); name.textContent = window.HwasaekLooks.lookName(look.state); button.append(name);
        button.addEventListener('click', () => {
          if (on && pick.vote.size <= 2) { notify('2개 이상 골라 주세요.'); return; }
          on ? pick.vote.delete(i) : pick.vote.add(i); renderCard().catch(() => notify('이미지를 만들지 못했어요. 다시 시도해 주세요.'));
        });
        box.append(button);
      });
    } else {
      const choices = pick.hairs;
      $('card-pick').hidden = choices.length < 2;
      $('card-pick-label').textContent = '카드에 넣을 머리색';
      choices.forEach((hair, i) => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'card-pick-option'; button.setAttribute('aria-pressed', String(i === pick.hair));
        const natural = '#3a2a24', dot = document.createElement('i'); dot.style.background = hair.style === 'solid' ? hair.color.hex : `linear-gradient(${hair.style === 'split' ? '90deg' : '180deg'},${(hair.style === 'root' ? hair.color2 : hair.color)?.hex || natural} 50%,${(hair.style === 'root' ? hair.color : hair.color2)?.hex || natural} 50%)`; dot.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span'); name.textContent = (hair.color2 || hair.color).name;
        button.append(dot);
        if (hair.style !== 'solid') { button.classList.add('two-color'); const style = document.createElement('span'); style.className = 'card-pick-style'; style.textContent = hairStyles[hair.style].name; button.append(style); }
        button.append(name);
        button.addEventListener('click', () => { if (pick.hair !== i) { pick.hair = i; renderCard().catch(() => notify('이미지를 만들지 못했어요. 다시 시도해 주세요.')); } });
        box.append(button);
      });
    }
  }
  // Only the latest render may show: a closed sheet or a newer choice makes older ones stale.
  let renderJob = 0;
  async function renderCard() {
    const kind = pick.kind, job = ++renderJob;
    await livePhoto.settled?.(); if (!pick || !livePhoto || job !== renderJob) return;
    let canvas;
    try {
      canvas = kind === 'vote' ? voteCard(window.HwasaekLooks.looks.slice(0, 4).filter((_, i) => pick.vote.has(i))) : salonCard(pick.hairs[pick.hair]);
    } finally { releaseScratch(); }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!pick || job !== renderJob) { canvas.width = canvas.height = 0; return; }
    if (!blob) { notify('이미지를 만들지 못했어요. 다시 시도해 주세요.'); return; }
    const file = new File([blob], `hwasaek-${kind === 'vote' ? 'question' : 'salon'}-${Date.now()}.png`, { type: 'image/png' });
    // Apps save the canvas itself; the web needs only the file.
    if (!inApp) canvas.width = canvas.height = 0;
    showPreview({ kind, file, canvas: inApp ? canvas : null }, kind === 'vote' ? '친구에게 물어보기' : '미용실 카드');
    renderPicker();
  }
  function openCard(kind) {
    if (!livePhoto) return;
    pick = kind === 'vote' ? { kind, vote: new Set(window.HwasaekLooks.looks.slice(0, 4).map((_, i) => i)) } : { kind, hairs: hairChoices(), hair: 0 };
    if (kind === 'salon' && !pick.hairs.length) return;
    return renderCard().catch(() => notify('이미지를 만들지 못했어요. 다시 시도해 주세요.'));
  }
  let cardSaving = false;
  async function saveCard() {
    // A second tap while the first save waits for confirmation would cancel the first one.
    if (!current || savingImage || cardSaving) return;
    cardSaving = true;
    try {
      if (inApp) { await host.confirmSave(); await host.saveCanvas(current.canvas); notify(host.exportNotice || '사진 앱의 Pictures/Hwasaek에 저장했어요.'); }
      else { download(current.url, current.file.name); notify('이미지를 저장했어요.'); }
      $('card-dialog').close();
    } catch (error) {
      if (inApp) await host.request?.('cancelSave').catch(() => {});
      if (!error.handled) notify(inApp && error.message ? error.message : '이미지를 저장하지 못했어요. 다시 시도해 주세요.');
    } finally { cardSaving = false; }
  }
  async function shareCard() {
    if (!current) return;
    if (inApp) {
      if (!appSend || savingImage) return;
      try { await host.confirmShare(); await host.shareCanvas(current.canvas); $('card-dialog').close(); }
      catch (error) {
        await host.request?.('cancelSave').catch(() => {});
        if (!error.handled && error.message) notify(error.message);
      }
      return;
    }
    try { await navigator.share({ files: [current.file] }); $('card-dialog').close(); }
    catch (error) {
      if (error?.name === 'AbortError') return;
      if (!$('card-save').hidden) notify('공유하지 못했어요. 이미지 저장 후 보내 주세요.');
      else { download(current.url, current.file.name); notify('공유 창을 열지 못해 이미지 파일로 저장했어요.'); }
    }
  }
  async function shareLink() {
    if (!hasAnyColor()) { notify('색을 하나 이상 입힌 뒤에 보낼 수 있어요.'); return; }
    const url = lookLink(state), text = tr('화색에서 만든 룩이에요. 내 사진에도 입혀 볼 수 있어요.');
    $('save-sheet').close();
    if (host.canShareLinks) {
      try { await host.shareLink(text, url); } catch (error) { if (error?.message && !error.handled) notify(error.message); }
      return;
    }
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: tr('화색'), text, url }); return; }
      catch (error) { if (error?.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); notify('링크를 복사했어요. 사진 없이 색 조합만 담겨 있어요.'); }
    catch { window.prompt(tr('이 링크를 복사해 보내 주세요.'), url); }
  }
  const hasAnyColor = () => Object.keys(state).some(part => typeof changedPart === 'function' ? changedPart(part) : JSON.stringify(state[part]) !== JSON.stringify(initial[part]));

  // ---- The save sheet shows what each option needs. ----
  function syncSheet() {
    const looks = window.HwasaekLooks?.looks || [];
    const ask = $('sheet-ask'), salon = $('sheet-salon');
    ask.disabled = looks.length < 2 || !livePhoto;
    $('sheet-ask-note').textContent = looks.length < 2 ? '룩을 2개 이상 담으면 만들 수 있어요' : `담은 룩 ${Math.min(4, looks.length)}개를 카드 한 장으로 만들어요`;
    const hairs = hairChoices().length;
    salon.disabled = !hairs || !livePhoto;
    $('sheet-salon-note').textContent = hairs ? '미용실에 보여 줄 머리색 카드를 만들어요' : '머리색을 고르면 만들 수 있어요';
    $('sheet-link').hidden = inApp && !host.canShareLinks; // Toss can share neither files nor links here.
    // Toss can only save images, and asking a friend is about sending: it is left out there.
    $('sheet-ask').hidden = Boolean(host.isToss);
    const probe = new File([new Blob([''], { type: 'image/png' })], 'probe.png', { type: 'image/png' });
    $('save-button-note').textContent = inApp ? '지금 보이는 사진을 갤러리에 저장해요' : viaShareSheet(probe) ? "공유 창에서 '이미지 저장'을 누르면 사진 앱에 저장돼요" : '지금 보이는 사진을 이미지 파일로 저장해요';
  }
  $('save-open').addEventListener('click', syncSheet);
  $('sheet-ask').addEventListener('click', () => openCard('vote'));
  $('sheet-salon').addEventListener('click', () => openCard('salon'));
  $('sheet-link').addEventListener('click', shareLink);
  $('card-save').addEventListener('click', saveCard);
  $('card-share').addEventListener('click', shareCard);
  $('card-close').addEventListener('click', () => $('card-dialog').close());
  $('card-dialog').addEventListener('click', event => { if (window.HwasaekOnBackdrop?.($('card-dialog'), event)) $('card-dialog').close(); });
  $('card-dialog').addEventListener('close', () => { releaseCurrent(); pick = null; $('card-pick').hidden = true; });

  // Situational guides live on the official site (Korean only). Toss leaves outbound links
  // out; the Android info sheet is native and lists them itself.
  function syncGuides() {
    const guides = $('info-guides'); if (!guides) return;
    guides.hidden = Boolean(host.isToss) || (window.HwasaekI18n?.language || 'ko') !== 'ko';
  }
  syncGuides();
  document.addEventListener('hwasaek:languagechange', syncGuides);

  window.HwasaekShare = { encodeLook, decodeLook, lookLink, receive, voteCard, salonCard, saveFile, get incoming() { return Boolean(incoming); } };
})();
