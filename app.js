'use strict';

// Sample and uploaded photos share the same on-device analysis and renderer.
const $ = (id) => document.getElementById(id);
const clone = (value) => JSON.parse(JSON.stringify(value));
// Saved looks from older versions lack newer fields; fill them in the defaults' key order so equal looks compare equal.
const withDefaults = saved => Object.fromEntries(Object.keys(initial).map(part => [part, { ...clone(initial[part]), ...clone(saved?.[part] || {}) }]));
const initial = {
  foundation: { color: null, moles: [] },
  lip: { color: null, intensity: 50, finish: 'matte' },
  blush: { color: null, intensity: 40, size: 50 },
  eyes: { color: null, intensity: 55, shadowFinish: 'matte', shadowHeight: 50, shadowWidth: 50, liner: false, linerColor: MakeupPalettes.liner[0], linerThickness: 50, linerLength: 40, linerIntensity: 75, linerAngle: 15, browColor: null, browIntensity: 55, lashes: false, lashesThickness: 35, lashesLength: 40, lashesIntensity: 65, aegyo: false, aegyoIntensity: 40, aegyoPosition: 0, lensColor: null, lensIntensity: 60, lensRing: 30, lensSize: 0 },
  // Two-color techniques: color is the top, lengths or screen-left; color2 the ends, roots, underneath or right.
  hair: { color: null, intensity: 60, style: 'solid', color2: null, intensity2: 70, position: 45, blend: 60 },
};
let state = clone(initial);
let activeTab = 'foundation';
let eyeTool = 'shadow';
let skinTool = 'foundation';
let selectedMole = -1, moleArmed = false;
let moleOverlay = null;
const colorFamilies = {lip:'전체',blush:'전체',eyes:'전체'};
const eyeToolNames = { shadow: '아이섀도', liner: '아이라이너', brow: '눈썹', lashes: '속눈썹', aegyo: '애교살', lens: '컬러 렌즈' };
const eyeToolKeys = { shadow: ['color','intensity','shadowFinish','shadowHeight','shadowWidth'], liner: ['liner','linerColor','linerThickness','linerLength','linerIntensity','linerAngle'], brow: ['browColor','browIntensity'], lashes: ['lashes','lashesThickness','lashesLength','lashesIntensity'], aegyo: ['aegyo','aegyoIntensity','aegyoPosition'], lens: ['lensColor','lensIntensity','lensRing','lensSize'] };
let activeTone = 'all';
let hairCategory = '전체';
// Hair techniques: the slot the swatches fill, and what the folded panel's slider moves.
let hairSlot = 'color2', quickHairMode = 'position', hairLockNotice = null;
const hairStyles = {
  solid: { name: '단색' },
  ombre: { name: '그라데이션', desc: '위에서 아래로 두 색이 자연스럽게 이어져요.', slots: ['위', '아래'], position: ['바뀌기 시작하는 위치', '귀', '가슴'], blend: true, long: true },
  root: { name: '뿌리 염색', desc: '정수리 쪽만 다른 색이에요.', slots: ['기장', '뿌리'], position: ['뿌리 길이', '짧게', '길게'] },
  underneath: { name: '밑단 투톤', desc: '아래쪽 머리만 다른 색이에요.', slots: ['위', '밑단'], position: ['밑단 시작 위치', '귀', '가슴'], long: true },
  split: { name: '좌우 반반', desc: '가르마를 기준으로 좌우 색이 달라요.', slots: ['왼쪽', '오른쪽'] },
};
const hairLockedMessage = '머리를 묶었거나 짧은 사진이라 쓸 수 없어요. 머리를 풀고 어깨 아래까지 보이게 찍은 사진에서 써 보세요.';
const hairStyle = () => hairStyles[state.hair.style] ? state.hair.style : 'solid';
const hairTwoColor = () => hairStyle() !== 'solid';
// Gradient and underneath need hair that falls below the chin; the engine reports it per photo.
const hairLocked = style => Boolean(hairStyles[style]?.long && livePhoto && !livePhoto.hairLong);
// Two slots are edited only while both show. A photo that cannot show the technique is drawn in one color, so that one is edited.
const hairTwoSlots = () => hairTwoColor() && !hairLocked(hairStyle());
const hairEditSlot = () => hairTwoSlots() ? hairSlot : hairTwoColor() && !state.hair.color && state.hair.color2 ? 'color2' : 'color';
const hairIntensityKey = (slot = hairEditSlot()) => slot === 'color' ? 'intensity' : 'intensity2';
const hairOneColorMessage = '머리를 묶었거나 짧은 사진이라 한 가지 색으로 보여 드려요. 머리를 풀고 어깨 아래까지 보이게 찍은 사진에서 써 보세요.';
const hairShownInOneColor = () => Boolean(livePhoto && photoAssessment?.available?.hair && hairTwoColor() && hairLocked(hairStyle()) && (state.hair.color || state.hair.color2));
// Applying a whole look says what happened; when its technique cannot show here, saying why matters more.
const notifyApplied = message => notify(hairShownInOneColor() ? hairOneColorMessage : message);
// Some short labels also mean something else elsewhere (up, down, vivid), so other languages look them up by a longer key.
const hairSlotKeys = { '위': '위 (머리)', '아래': '아래 (머리)' };
const hairSlotLabel = label => window.HwasaekI18n && window.HwasaekI18n.language !== 'ko' ? window.HwasaekI18n.t(hairSlotKeys[label] || label) : label;
// Rebuilding a row drops keyboard focus; give it back to the button at the same place.
function keepFocus(row, build) {
  const at = [...row.querySelectorAll('button')].indexOf(document.activeElement); build();
  if (at >= 0) row.querySelectorAll('button')[at]?.focus({ preventScroll: true });
}
// Named by where the line falls on this photo, since hair length changes what a slider value means.
function hairPlace(hair = state.hair) {
  const y = livePhoto?.hairLineY?.(hair.style, hair), e = livePhoto?.hairExtent;
  if (y == null || !e) return '어깨';
  const face = e.chin - e.forehead;
  return y < (e.eyes + e.chin) / 2 ? '귀' : y < e.chin + face * .2 ? '턱선' : y < e.chin + face * .7 ? '어깨' : '가슴';
}
const hairPositionText = value => hairStyle() === 'root' ? `${value}%` : hairPlace();
// Brows take the hair's own color, except beside vivid colors, where a neutral brow looks natural (owner's choice, 2026-12-31).
const browMatches = { '와인 레드': '로즈 브라운', '라벤더': '토프', '딥 블루': '차콜', '딥 그린': '차콜' };
function browMatch() {
  if (!livePhoto?.browAvailable || !photoAssessment?.available?.hair) return null;
  // The hair around the face decides: the top of a gradient, the roots of a root dye. A split has no single answer.
  const style = hairStyle(), basis = style === 'split' ? null : style === 'root' ? state.hair.color2 : style !== 'solid' && hairLocked(style) ? state.hair.color || state.hair.color2 : state.hair.color;
  return basis ? MakeupPalettes.brow.find(color => color.name === (browMatches[basis.name] || basis.name)) || null : null;
}
function renderBrowMatch() {
  const button = $('brow-match'), color = activeTab === 'hair' ? browMatch() : null;
  button.hidden = !color; if (!color) return;
  const done = state.eyes.browColor?.code === color.code && state.eyes.browIntensity > 0;
  button.disabled = done;
  $('brow-match-dot').style.background = color.hex;
  $('brow-match-text').textContent = done ? '눈썹을 머리색에 맞췄어요' : '눈썹도 머리색에 맞추기';
  $('brow-match-name').textContent = color.name;
}
let history = [];
let sampleMode = true;
let comparisonMode = false;
let originalMode = false;
let holdingOriginal = false;
let photoZoom = null;
// Other modules (looks.js) observe edits without changing this file's flow.
const renderHooks = [];
// Loose hair below the shoulders, so every hair technique works on the sample too.
const SAMPLE_PHOTO = 'assets/sample-long-hair.jpg', SAMPLE_RATIO = 1122 / 1402;
let photoUrl = SAMPLE_PHOTO;
let toastTimer;
let livePhoto = null;
let photoAssessment = null;
let photoSequence = 0;
let photoLoadSequence = 0;
let renderedStateKey = '';
let savingImage = false;

const foundations = [
  ['13', '#f5dfd3', '#f5d6d1', '#f2ddbd'], ['17', '#ead0bd', '#edc8c1', '#e9cea8'],
  ['19', '#dfbda5', '#e4b7ae', '#dfbb92'], ['21', '#d2ae92', '#d7a79e', '#d3ad82'],
  ['23', '#c39c7f', '#ca998c', '#c29a6c'], ['25', '#b58b6c', '#bd8a7e', '#b68c5e'],
  ['27', '#a67c5e', '#ac776b', '#a47b50'], ['30', '#8c634c', '#99685b', '#91663f'],
].flatMap(([code, ...colors]) => colors.map((hex, i) => ({ code: `${code}${['N', 'C', 'W'][i]}`, name: `${code}호 ${['뉴트럴', '쿨', '웜'][i]}`, hex, tone: ['N', 'C', 'W'][i] })));

const {lip:lips,blush:blushes,eyes:shadows}=MakeupPalettes;
const hairs = [
  ['소프트 블랙','#292630','내추럴'],['다크 브라운','#47332c','내추럴'],['초콜릿','#654437','브라운'],
  ['체스트넛','#805340','브라운'],['밀크 브라운','#a47d59','브라운'],['허니 브라운','#b28a55','브라운'],
  ['애쉬 브라운','#827a6e','애쉬'],['애쉬 그레이','#92949d','애쉬'],['애쉬 베이지','#b4a291','애쉬'],
  ['로즈 브라운','#a77580','포인트'],['와인 레드','#883e57','포인트'],['코퍼','#b26c47','포인트'],
  ['라벤더','#a294bd','포인트'],['딥 블루','#465d80','포인트'],['딥 그린','#4d7163','포인트'],
  ['실버','#bcbcc0','애쉬'],['밀크티','#bfa68c','브라운'],['핑크 베이지','#c19da1','포인트'],
].map(([name, hex, category], i) => ({ name, hex, category, code: `H${String(i + 1).padStart(2, '0')}` }));
hairs.push(...MakeupPalettes.blondes.map((color,i)=>({...color,code:`H${String(i+19).padStart(2,'0')}`})));
const palettes = { foundation: foundations, lip: lips, blush: blushes, eyes: shadows, hair: hairs };
const colorHeadings = {
  foundation: '파운데이션 컬러',
  lip: '립스틱 컬러',
  blush: '블러셔 컬러',
  eyes: '아이섀도 컬러',
  hair: '헤어 컬러',
};
const partNames = { foundation: '파운데이션', lip: '립스틱', blush: '블러셔', eyes: '아이섀도', hair: '헤어' };

function notify(message) {
  $('toast').textContent = message;
  $('toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3500);
}
function remember() {
  history.push(clone(state));
  if (history.length > 60) history.shift();
}
function changedPart(part) { return JSON.stringify(state[part]) !== JSON.stringify(initial[part]); }
function hasEffect(part) {
  if(part==='foundation'&&livePhoto&&state.foundation.moles.length)return true;
  if(part==='eyes'&&livePhoto?.browAvailable&&state.eyes.browColor&&state.eyes.browIntensity>0)return true;
  if (!photoAssessment?.available?.[part]) return false;
  const s = state[part];
  if (part === 'hair' && s.style && s.style !== 'solid' && s.color2 && s.intensity2 > 0) return true;
  return Boolean((s.color && (part === 'foundation' || s.intensity > 0)) || (part === 'eyes' && ((s.liner && s.linerIntensity > 0) || (s.lashes && s.lashesIntensity > 0) || (s.aegyo && s.aegyoIntensity > 0) || (s.lensColor&&s.lensIntensity>0&&livePhoto?.lensAvailable))));
}
function partAvailable(){return activeTab==='foundation'&&skinTool==='moles'?Boolean(livePhoto):activeTab==='eyes'&&eyeTool==='brow'?Boolean(livePhoto?.browAvailable):activeTab==='eyes'&&eyeTool==='lens'?Boolean(livePhoto?.lensAvailable):Boolean(photoAssessment?.available?.[activeTab]);}
function canEdit() {
  if (livePhoto && partAvailable()) return true;
  notify(photoAssessment?.message || '사진을 확인하고 있어요. 잠시 기다려주세요.');
  return false;
}
function mutate(callback, shouldRemember = true) {
  if (!canEdit()) return;
  if (shouldRemember) remember();
  callback();
  render();
}
function chooseColor(color) { mutate(() => { if(activeTab==='eyes'&&eyeTool==='lens')state.eyes.lensColor=color;else if(activeTab==='hair'){state.hair[hairEditSlot()]=color;if(!color&&!hairTwoSlots())state.hair.color=state.hair.color2=null;}else state[activeTab].color = color; }); }
function selectHairStyle(style) {
  if (!canEdit()) return;
  if (hairLocked(style)) { notify(hairLockedMessage); return; }
  if (style === hairStyle()) return;
  mutate(() => {
    // From one color to two: the top keeps the natural hair and the chosen color moves to the second slot.
    const hair = state.hair, previous = hairStyle();
    if (style === 'solid') { if (!hair.color && hair.color2) { hair.color = hair.color2; hair.intensity = hair.intensity2; } hair.color2 = null; hair.intensity2 = initial.hair.intensity2; }
    else if (previous === 'solid') { if (hair.color) { hair.color2 = hair.color; hair.intensity2 = hair.intensity; } hair.color = null; }
    hair.style = style;
  });
  hairSlot = 'color2'; render(); autoZoom();
}
// A chosen chip may sit past the edge of its one-line row; bring it in when the choice changes.
function revealPressedChip(row) {
  const chip = row.querySelector('[aria-pressed=true]'), key = chip?.textContent || '';
  if (!chip || row.dataset.pressed === key || !row.clientWidth) return;
  row.dataset.pressed = key;
  const a = row.getBoundingClientRect(), b = chip.getBoundingClientRect();
  if (b.left < a.left || b.right > a.right) row.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
}
function hairSlotButton(key, label, className) {
  const color = state.hair[key], button = document.createElement('button');
  button.type = 'button'; button.className = className; button.setAttribute('aria-pressed', String(hairSlot === key));
  const dot = document.createElement('span'); dot.className = `slot-dot${color ? '' : ' natural'}`; dot.setAttribute('aria-hidden', 'true'); if (color) dot.style.background = color.hex;
  const tag = document.createElement('span'); tag.className = 'slot-label'; tag.textContent = label; if (hairSlotKeys[label]) tag.dataset.i18n = hairSlotKeys[label];
  const name = document.createElement('strong'); name.textContent = color ? color.name : '원래 머리';
  button.append(dot, tag, name); button.disabled = !livePhoto || !partAvailable();
  button.addEventListener('click', () => { hairSlot = key; render(); });
  return button;
}
function renderHairStyle() {
  const style = hairStyle(), info = hairStyles[style], chips = $('hair-style-chips'), scroll = chips.scrollLeft;
  keepFocus(chips, () => {
  chips.replaceChildren();
  for (const [key, item] of Object.entries(hairStyles)) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'tool-chip'; button.textContent = item.name;
    button.setAttribute('aria-pressed', String(key === style));
    if (hairLocked(key)) { button.setAttribute('aria-disabled', 'true'); button.setAttribute('aria-description', hairLockedMessage); }
    button.disabled = !livePhoto || !partAvailable();
    button.addEventListener('click', () => selectHairStyle(key)); chips.append(button);
  }
  });
  chips.scrollLeft = scroll; revealPressedChip(chips);
  $('hair-style-desc').textContent = info.desc || ''; $('hair-style-desc').hidden = !info.desc || hairLocked(style);
  const slots = $('hair-slots'), two = hairTwoSlots(); slots.hidden = !two;
  keepFocus(slots, () => { slots.replaceChildren(); if (two) ['color', 'color2'].forEach((key, i) => slots.append(hairSlotButton(key, info.slots[i], 'hair-slot'))); });
  $('hair-settings').hidden = !info.position || hairLocked(style);
  if (info.position) { $('hair-position-label').textContent = info.position[0]; $('hair-position-start').textContent = info.position[1]; $('hair-position-end').textContent = info.position[2]; }
  $('hair-blend-row').hidden = !info.blend;
  for (const [id, value, text] of [['hair-position', state.hair.position, hairPositionText(state.hair.position)], ['hair-blend', state.hair.blend, `${state.hair.blend}%`]]) {
    $(id).value = value; $(id).style.setProperty('--progress', `${value}%`); $(`${id}-value`).textContent = text; $(id).disabled = !livePhoto || !partAvailable();
  }
}
// While a position slider moves, a dashed line on the photo shows where the change happens.
let hairLineTimer = 0;
function showHairLine() {
  const y = livePhoto?.hairLineY?.(hairStyle(), state.hair), rect = moleImageRect();
  let line = $('hair-line');
  if (!line) {
    const box = document.createElement('div'); box.className = 'hair-line-box'; box.setAttribute('aria-hidden', 'true');
    line = document.createElement('div'); line.id = 'hair-line'; line.append(document.createElement('span')); box.append(line); document.querySelector('.preview-section .portrait-viewport').append(box);
  }
  if (y == null || !rect) { line.hidden = true; return; }
  // Kept to the part of the photo in view, also when it is zoomed in.
  const view = line.parentElement.getBoundingClientRect(), left = Math.max(0, rect.left - view.left), right = Math.min(view.width, rect.left + rect.width - view.left), top = rect.top + y * rect.height / livePhoto.base.height - view.top;
  if (top < 0 || top > view.height || right <= left) { line.hidden = true; return; }
  line.hidden = false; line.style.left = `${left}px`; line.style.width = `${right - left}px`; line.style.top = `${top}px`; line.classList.toggle('below', top < 32);
  line.firstChild.textContent = window.HwasaekI18n?.t ? window.HwasaekI18n.t(hairStyle() === 'root' ? '여기까지 뿌리 색이에요' : '여기부터 바뀌어요') : (hairStyle() === 'root' ? '여기까지 뿌리 색이에요' : '여기부터 바뀌어요');
  clearTimeout(hairLineTimer); hairLineTimer = setTimeout(() => { line.hidden = true; }, 1200);
}

function moleImageRect(){
  if(!livePhoto)return null;
  const rect=$('rendered-photo').getBoundingClientRect(),ratio=Math.min(rect.width/livePhoto.base.width,rect.height/livePhoto.base.height);
  const width=livePhoto.base.width*ratio,height=livePhoto.base.height*ratio;
  return {left:rect.left+(rect.width-width)/2,top:rect.top+(rect.height-height)/2,width,height};
}
function moleEditing(){return activeTab==='foundation'&&skinTool==='moles'&&Boolean(livePhoto)&&!originalMode&&!comparisonMode;}
function renderMoleHandles(){
  if(!moleOverlay)return;
  moleOverlay.hidden=!moleEditing();
  if(moleOverlay.hidden)return;
  const image=moleImageRect(),viewport=moleOverlay.getBoundingClientRect();
  if(!image)return;
  state.foundation.moles.forEach((mole,i)=>{
    const x=image.left+mole.x*image.width-viewport.left,y=image.top+mole.y*image.height-viewport.top;
    let button=moleOverlay.querySelector(`[data-mole-index="${i}"]`);
    if(!button){button=document.createElement('button');button.className='mole-handle';button.dataset.moleIndex=i;button.innerHTML='<span></span>';button.addEventListener('click',()=>{selectedMole=i;moleArmed=false;render();});moleOverlay.append(button);}
    button.hidden=x<0||y<0||x>viewport.width||y>viewport.height;
    button.setAttribute('aria-label',`점 ${i+1} 선택 및 이동`);button.setAttribute('aria-pressed',String(i===selectedMole));button.style.left=`${x}px`;button.style.top=`${y}px`;
  });
  for(const button of moleOverlay.querySelectorAll('[data-mole-index]'))if(Number(button.dataset.moleIndex)>=state.foundation.moles.length)button.remove();
}
function renderMoleControls(){
  const moles=state.foundation.moles;selectedMole=Math.min(selectedMole,moles.length-1);
  $('mole-count').textContent=moles.length?` · ${moles.length}`:'';
  $('mole-total').textContent=`${moles.length} / 3`;
  $('mole-list').replaceChildren();
  moles.forEach((mole,i)=>{const button=document.createElement('button');button.textContent=`점 ${i+1}`;button.setAttribute('aria-pressed',String(i===selectedMole));button.addEventListener('click',()=>{selectedMole=i;moleArmed=false;render();});$('mole-list').append(button);});
  $('add-mole').disabled=!livePhoto||moles.length>=3;
  $('add-mole').setAttribute('aria-pressed',String(moleArmed));
  $('add-mole').textContent=moleArmed?'위치 선택 취소':'사진에 점 찍기';
  $('delete-mole').disabled=!livePhoto||selectedMole<0;
  $('reset-moles').disabled=!livePhoto||moles.length===0;
  $('mole-settings').hidden=selectedMole<0;
  $('mole-size').value=moles[selectedMole]?.size??40;
  $('mole-size').disabled=!livePhoto||selectedMole<0;
  $('mole-size').style.setProperty('--progress',`${moles[selectedMole]?.size??40}%`);
  $('mole-size-value').textContent=`${moles[selectedMole]?.size??40}%`;
  $('mole-instruction').textContent=moleArmed?'사진의 얼굴을 터치해 점을 찍어주세요.':moles.length?'사진의 점을 드래그하거나 아래 화살표로 위치를 조절하세요.':'최대 3개까지 추가할 수 있어요.';
}
function clearMolesForNewPhoto(){
  state.foundation.moles=[];for(const snapshot of history)snapshot.foundation.moles=[];
  window.HwasaekLooks?.clearMoles();
  selectedMole=-1;moleArmed=false;
}

function renderPalette() {
  const grid = $('swatch-grid');
  grid.replaceChildren();
  grid.classList.toggle('hair-grid', activeTab === 'hair');
  const lensView=activeTab==='eyes'&&eyeTool==='lens';
  let colors = lensView?MakeupPalettes.lens:palettes[activeTab];
  if(activeTab==='eyes'&&!lensView)colors=colors.filter(color=>color.finish===state.eyes.shadowFinish);
  if(colorFamilies[activeTab]&&colorFamilies[activeTab]!=='전체'&&!lensView)colors=colors.filter(color=>color.family===colorFamilies[activeTab]);
  if (activeTab === 'foundation' && activeTone !== 'all') colors = colors.filter(c => c.tone === activeTone);
  if (activeTab === 'hair' && hairCategory !== '전체') colors = colors.filter(c => c.category === hairCategory);
  $('color-count').textContent = `${colors.length}가지`;
  // A visible 'none' option makes removing eyeshadow discoverable, without an extra toggle.
  const hairSlots = activeTab === 'hair' && hairTwoSlots();
  const selected = lensView?state.eyes.lensColor:activeTab==='hair'?state.hair[hairEditSlot()]:state[activeTab].color;
  if (activeTab !== 'foundation') {
    const none = makeSwatch({ code: 'NONE', name: hairSlots ? '원래 머리' : '없음', hex: '#fff' }, !selected, () => chooseColor(null));
    none.classList.add('no-color'); if (hairSlots) none.classList.add('natural-color');
    grid.append(none);
  }
  for (const color of colors) grid.append(makeSwatch(color, selected?.code === color.code, () => chooseColor(color)));
  $('selected-chip').style.background = selected?.hex || '';
  $('selected-name').textContent = selected ? selected.name : hairSlots ? '원래 머리' : (lensView?'렌즈 미적용':activeTab === 'eyes' ? '아이섀도 미적용' : '아직 선택한 색상이 없어요');
  $('selected-detail').textContent = selected ? `${selected.hex.toUpperCase()} · 가상 색상` : '색상칩을 눌러 시작해보세요.';
  $('custom-color-label').hidden = activeTab === 'foundation';
  if (selected) $('custom-color').value = selected.hex;
}
function makeSwatch(color, selected, handler) {
  const button = document.createElement('button');
  button.className = 'swatch';
  button.type = 'button';
  button.style.setProperty('--swatch', color.hex);
  button.style.setProperty('--check-color', ['foundation','blush'].includes(activeTab) ? '#6c4248' : '#fff');
  button.setAttribute('aria-label', color.name);
  button.setAttribute('aria-pressed', String(selected));
  button.title = color.code === 'NONE' ? color.name : `${color.name} ${color.hex}`;
  if(color.finish==='gloss')button.classList.add('gloss-swatch');
  const circle = document.createElement('span');
  circle.className = 'swatch-circle';
  const label = document.createElement('span');
  label.textContent = color.name;
  button.append(circle, label);
  button.addEventListener('click', handler);
  return button;
}
function renderDetailPalette(tool) {
  const grid=$(`${tool}-palette`),colors=MakeupPalettes[tool],selected=state.eyes[`${tool}Color`];
  grid.replaceChildren();
  for(const color of tool==='brow'?[null,...colors]:colors){
    const button=document.createElement('button');button.type='button';button.className=`detail-swatch${color?'':' no-color'}`;
    button.style.setProperty('--swatch',color?.hex||'#fff');
    button.setAttribute('aria-label',`${eyeToolNames[tool]} ${color?.name||'미적용'}`);
    button.setAttribute('aria-pressed',String((selected?.code??null)===(color?.code??null)));
    button.title=color?`${color.name} ${color.hex}`:'미적용';
    button.append(document.createElement('span'),Object.assign(document.createElement('span'),{textContent:color?.name||'미적용'}));
    button.disabled=!partAvailable()||(tool==='liner'&&!state.eyes.liner);
    button.addEventListener('click',()=>mutate(()=>{state.eyes[`${tool}Color`]=color;}));grid.append(button);
  }
}
// One row of square chips filters the colors: tones, hair groups or color families. Eyeshadow puts its finish first.
function setShadowFinish(value) {
  if (value === state.eyes.shadowFinish) return;
  mutate(() => { state.eyes.shadowFinish = value; if (state.eyes.color) { const match = shadows.find(color => color.hex === state.eyes.color.hex && color.finish === value); if (match) state.eyes.color = match; } });
}
function filterGroups() {
  const families = () => ({ label: '색상 계열', items: ['전체', ...new Set(palettes[activeTab].map(color => color.family))].map(value => ({ label: value, pressed: colorFamilies[activeTab] === value, run: () => { colorFamilies[activeTab] = value; render(); } })) });
  if (activeTab === 'foundation') return [{ label: '파운데이션 톤 필터', items: [['all','전체'],['N','뉴트럴'],['C','쿨'],['W','웜']].map(([value, label]) => ({ label, pressed: activeTone === value, run: () => { activeTone = value; render(); } })) }];
  if (activeTab === 'hair') return [{ label: '헤어 색상 계열 필터', items: hairCategories.map(value => ({ label: value, pressed: hairCategory === value, run: () => { hairCategory = value; render(); } })) }];
  if (activeTab !== 'eyes') return [families()];
  if (eyeTool !== 'shadow') return [];
  return [{ label: '아이섀도 질감', items: [['matte','매트'],['gloss','글로시']].map(([value, label]) => ({ label, pressed: state.eyes.shadowFinish === value, run: () => setShadowFinish(value) })) }, families()];
}
function renderFilters() {
  const container = $('tone-filters'), groups = filterGroups(), view = `${activeTab}/${eyeTool}`;
  container.hidden = !groups.length;
  if (container.hidden) return;
  const scroll = container.dataset.view === view ? container.scrollLeft : 0, focused = container.contains(document.activeElement) ? document.activeElement.textContent : null;
  container.dataset.view = view; container.replaceChildren();
  for (const group of groups) {
    const box = document.createElement('div'); box.className = 'filter-group'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', group.label);
    for (const item of group.items) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = item.label;
      button.classList.toggle('active', item.pressed); button.setAttribute('aria-pressed', String(item.pressed));
      button.addEventListener('click', item.run); box.append(button);
      if (focused === item.label) queueMicrotask(() => button.focus({ preventScroll: true }));
    }
    container.append(box);
  }
  container.scrollLeft = scroll;
}
function renderEffects() {
  if (livePhoto) {
    const key = JSON.stringify(state);
    if (key !== renderedStateKey) { livePhoto.render($('rendered-photo'),state); renderedStateKey = key; }
  }
  $('rendered-photo').hidden = !livePhoto;
  $('effect-badge').textContent = originalMode ? '원본' : (comparisonMode ? '원본 / 적용 후' : Object.keys(state).some(hasEffect) ? '적용 후' : '원본');
  $('preview-caption').textContent = !sampleMode ? (photoAssessment?.message || '사진을 확인하고 있어요.') : comparisonMode ? '구분선을 움직여 원본과 비교해보세요.' : Object.keys(state).some(hasEffect) ? '샘플 사진에 적용한 메이크업입니다.' : '색상을 선택하면 이 사진에 미리 적용됩니다.';
  // The frame fills the photo viewport, so the clip never needs to extend past it.
  $('comparison-original').style.clipPath = originalMode ? 'inset(0px 0px 0px 0px)' : comparisonMode ? `inset(0px ${100 - Number($('split-slider').value)}% 0px 0px)` : 'inset(0 100% 0 0)';
  $('split-line').hidden = !comparisonMode || originalMode;
  $('split-slider').hidden = !comparisonMode || originalMode;
  $('split-line').style.left = `${$('split-slider').value}%`;
  $('portrait-frame').classList.toggle('showing-original',originalMode);
  $('portrait-frame').classList.toggle('comparing',comparisonMode);
  $('original-button').hidden = (!comparisonMode && !originalMode) || holdingOriginal;
  renderMoleHandles();
}
function render() {
  document.querySelectorAll('.steps span').forEach((step,i)=>{const current=i===(savingImage?2:livePhoto?1:0);step.classList.toggle('step-active',current);if(current)step.setAttribute('aria-current','step');else step.removeAttribute('aria-current');});
  for (const button of document.querySelectorAll('[data-tab]')) {
    const selected = button.dataset.tab === activeTab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    button.querySelector('.applied-dot').hidden = !hasEffect(button.dataset.tab);
  }
  $('editor-panel').setAttribute('aria-labelledby', `tab-${activeTab}`);
  $('color-heading').textContent = colorHeadings[activeTab];
  $('reset-part').textContent = '초기화';
  $('reset-part').title = `${partNames[activeTab]} 초기화`;
  $('eye-controls').hidden = activeTab !== 'eyes';
  $('hair-style').hidden = activeTab !== 'hair';
  if (activeTab === 'hair') renderHairStyle(); else $('hair-settings').hidden = true;
  renderBrowMatch();
  // A look with a technique this photo cannot show is drawn in one color; say so once per photo.
  if (hairShownInOneColor() && hairLockNotice !== photoSequence) { hairLockNotice = photoSequence; notify(hairOneColorMessage); }
  const moleView=activeTab==='foundation'&&skinTool==='moles';
  const lensView=activeTab==='eyes'&&eyeTool==='lens';
  if(lensView)$('reset-part').title='컬러 렌즈 초기화';
  $('skin-menu').hidden=activeTab!=='foundation';
  $('mole-controls').hidden=!moleView;
  for(const button of document.querySelectorAll('[data-skin-tool]'))button.setAttribute('aria-pressed',String(button.dataset.skinTool===skinTool));
  const eyeDetail = activeTab === 'eyes' && ['liner','aegyo','brow','lashes'].includes(eyeTool);
  $('color-section').hidden = eyeDetail||moleView;
  $('intensity-section').hidden = activeTab === 'foundation' || eyeDetail;
  $('color-heading').textContent=lensView?'컬러 렌즈':colorHeadings[activeTab];
  $('liner-controls').hidden = eyeTool !== 'liner';
  $('brow-controls').hidden = eyeTool !== 'brow';
  $('lashes-controls').hidden = eyeTool !== 'lashes';
  $('lashes-settings').hidden = !state.eyes.lashes;
  $('lashes-toggle').hidden=eyeTool!=='lashes';
  $('lashes-toggle').setAttribute('aria-checked',String(state.eyes.lashes));
  $('aegyo-controls').hidden = eyeTool !== 'aegyo';
  $('liner-toggle').hidden = eyeTool !== 'liner';
  $('aegyo-toggle').hidden = eyeTool !== 'aegyo';
  $('tool-heading').hidden = !eyeDetail;
  $('tool-title').textContent = eyeToolNames[eyeTool];
  for (const button of document.querySelectorAll('[data-eye-tool]')) {
    button.setAttribute('aria-pressed', String(button.dataset.eyeTool === eyeTool));
    const tool = button.dataset.eyeTool;
    const applied={shadow:state.eyes.color&&state.eyes.intensity>0,liner:state.eyes.liner&&state.eyes.linerIntensity>0,lashes:state.eyes.lashes&&state.eyes.lashesIntensity>0,brow:state.eyes.browColor&&state.eyes.browIntensity>0&&livePhoto?.browAvailable,lens:state.eyes.lensColor&&state.eyes.lensIntensity>0&&livePhoto?.lensAvailable,aegyo:state.eyes.aegyo&&state.eyes.aegyoIntensity>0};
    applied[tool]=Boolean(applied[tool]&&(tool==='brow'?livePhoto?.browAvailable:tool==='lens'?livePhoto?.lensAvailable:photoAssessment?.available?.eyes));
    button.querySelector('.tool-dot').hidden = !applied[tool];
  }
  syncEyeMenuOverflow();
  $('liner-settings').hidden = !state.eyes.liner;
  $('blush-settings').hidden = activeTab !== 'blush';
  $('shadow-settings').hidden = activeTab !== 'eyes' || eyeTool !== 'shadow';
  $('lens-settings').hidden=!lensView;
  $('reset-eye-tool').disabled = !livePhoto || !partAvailable() || !eyeToolKeys[eyeTool].some(key => JSON.stringify(state.eyes[key]) !== JSON.stringify(initial.eyes[key]));
  $('lip-finish').hidden = activeTab !== 'lip';
  $('liner-toggle').setAttribute('aria-checked', String(state.eyes.liner));
  $('aegyo-toggle').setAttribute('aria-checked', String(state.eyes.aegyo));
  $('aegyo-strength').hidden = !state.eyes.aegyo;
  $('aegyo-intensity').value = state.eyes.aegyoIntensity;
  $('aegyo-intensity').style.setProperty('--progress', `${state.eyes.aegyoIntensity}%`);
  $('aegyo-intensity-value').textContent = `${state.eyes.aegyoIntensity}%`;
  for (const [id,value] of [['brow-intensity',state.eyes.browIntensity],['lashes-thickness',state.eyes.lashesThickness],['lashes-length',state.eyes.lashesLength],['lashes-intensity',state.eyes.lashesIntensity],['shadow-height',state.eyes.shadowHeight],['shadow-width',state.eyes.shadowWidth],['liner-thickness',state.eyes.linerThickness],['liner-length',state.eyes.linerLength],['liner-intensity',state.eyes.linerIntensity],['liner-angle',state.eyes.linerAngle],['lens-ring',state.eyes.lensRing],['lens-size',state.eyes.lensSize??0],['blush-size',state.blush.size],['aegyo-position',state.eyes.aegyoPosition]]) {
    $(id).value = value;
    $(id).style.setProperty('--progress', `${id === 'aegyo-position' ? (value+100)/2 : id==='liner-angle'?(value+35)/80*100:value}%`);
    $(`${id}-value`).textContent = id==='lens-size'?(value===0?'기본':`+${Math.round(value/4)}%`):id==='liner-angle'?(value===0?'수평':`${value>0?'위로':'아래로'} ${Math.abs(value)}°`):id === 'aegyo-position' ? (value === 0 ? '자동' : `${value > 0 ? '아래' : '위'} ${Math.abs(value)}%`) : `${value}%`;
  }
  $('aegyo-fit-note').textContent = livePhoto?.aegyoFit?.every(fit=>fit.detected) ? '사진 속 눈 아래 명암으로 위치를 추정했어요. 맞지 않으면 조절해주세요.' : '눈 아래 윤곽을 기준으로 배치했어요. 원래 애교살과 맞지 않으면 위치를 조절해주세요.';
  const intensity=lensView?state.eyes.lensIntensity:activeTab==='hair'?state.hair[hairIntensityKey()]:state[activeTab].intensity??50;
  $('intensity').value = intensity;
  $('intensity').style.setProperty('--progress', `${intensity}%`);
  $('intensity-value').innerHTML = `${intensity}<span>%</span>`;
  document.querySelector('label[for="intensity"]').textContent = lensView?'렌즈 발색':activeTab === 'eyes' ? '아이섀도 적용 강도' : '적용 강도';
  $('intensity-hint').textContent = activeTab === 'hair' ? '밝은 색상은 원래 머리색에 따라 표현이 달라질 수 있어요.' : '선택한 색상을 얼마나 진하게 표현할지 조절해요.';
  const editingReady = Boolean(livePhoto);
  $('reset-part').disabled = !changedPart(activeTab) || !editingReady || (!photoAssessment?.available?.[activeTab]);
  if (activeTab === 'eyes') $('reset-part').disabled = !editingReady || !partAvailable() || !eyeToolKeys[lensView?'lens':'shadow'].some(key => JSON.stringify(state.eyes[key]) !== JSON.stringify(initial.eyes[key]));
  if(activeTab==='foundation')$('reset-part').disabled=!editingReady||!photoAssessment?.available?.foundation||!state.foundation.color;
  $('reset-all').disabled = !Object.keys(state).some(changedPart) || !editingReady;
  $('undo-button').disabled = history.length === 0 || !editingReady;
  $('save-button').disabled = savingImage || !editingReady;
  $('save-open').disabled = savingImage || !editingReady;
  for (const button of document.querySelectorAll('[data-finish]')) {
    const selected = button.dataset.finish === state.lip.finish;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  const summary = [];
  if (hairTwoSlots() && photoAssessment?.available?.hair && (state.hair.color || state.hair.color2)) summary.push(`${partNames.hair} ${hairStyles[hairStyle()].name} ${state.hair.color?.name || '원래 머리'} · ${state.hair.color2?.name || '원래 머리'}`);
  for (const part of Object.keys(state)) {
    if (part === 'hair' && hairTwoSlots()) continue;
    const color = part === 'hair' ? state.hair[hairEditSlot()] : state[part].color, strength = part === 'hair' ? state.hair[hairIntensityKey()] : state[part].intensity;
    if (color && photoAssessment?.available?.[part]) summary.push(`${partNames[part]} ${color.name}${part === 'foundation' ? '' : ` ${strength}%`}`);
  }
  if (state.eyes.liner && (photoAssessment?.available?.eyes)) summary.push(`아이라이너 ${state.eyes.linerColor.name}`);
  if(state.eyes.browColor&&livePhoto?.browAvailable)summary.push(`눈썹 ${state.eyes.browColor.name}`);
  if(state.eyes.lashes&&photoAssessment?.available?.eyes)summary.push(`속눈썹 ${state.eyes.lashesIntensity}%`);
  if (state.eyes.aegyo && (photoAssessment?.available?.eyes)) summary.push(`애교살 ${state.eyes.aegyoIntensity}%`);
  if(state.eyes.lensColor&&livePhoto?.lensAvailable)summary.push(`렌즈 ${state.eyes.lensColor.name}`);
  if(state.foundation.moles.length)summary.push(`점 ${state.foundation.moles.length}개`);
  $('look-summary').textContent = !editingReady ? '사진 확인 후 메이크업을 적용할 수 있어요.' : summary.join(' · ') || '아직 적용한 메이크업이 없어요.';
  renderFilters(); renderPalette(); renderEffects();
  if(activeTab==='eyes'&&['liner','brow'].includes(eyeTool))renderDetailPalette(eyeTool);
  const unavailable = !partAvailable();
  for(const control of document.querySelectorAll('.swatch, #intensity, #custom-color, [data-finish]')) control.disabled = unavailable;
  $('liner-toggle').disabled = !photoAssessment?.available?.eyes;
  $('aegyo-toggle').disabled = !photoAssessment?.available?.eyes;
  $('lashes-toggle').disabled = !photoAssessment?.available?.eyes;
  for(const id of ['lashes-thickness','lashes-length','lashes-intensity'])$(id).disabled=!photoAssessment?.available?.eyes||!state.eyes.lashes;
  $('brow-intensity').disabled=!livePhoto?.browAvailable||!state.eyes.browColor;
  for (const id of ['aegyo-intensity','aegyo-position','liner-thickness','liner-length','liner-intensity','liner-angle']) $(id).disabled = !photoAssessment?.available?.eyes || !(id.startsWith('liner') ? state.eyes.liner : state.eyes.aegyo);
  $('lens-ring').disabled=!livePhoto?.lensAvailable;
  $('lens-size').disabled=!livePhoto?.lensAvailable;
  $('blush-size').disabled = !photoAssessment?.available?.blush;
  for (const id of ['shadow-height','shadow-width']) $(id).disabled = !photoAssessment?.available?.eyes;
  $('part-unavailable').hidden = !unavailable || photoAssessment?.status === 'loading';
  $('part-unavailable').textContent = unavailable ? (lensView&&livePhoto?'홍채 위치를 충분히 확인하지 못해 렌즈 기능을 꺼두었어요. 눈이 잘 보이는 사진을 선택해주세요.':photoAssessment?.message || '사진 확인 중에는 메이크업을 선택할 수 없어요.') : '';
  if(unavailable&&livePhoto&&activeTab==='eyes'&&eyeTool==='brow')$('part-unavailable').textContent='눈썹의 명암을 충분히 확인하지 못했어요. 눈썹이 잘 보이는 사진을 선택해주세요.';
  renderMoleControls();
  renderQuick();
  for(const hook of renderHooks)hook();
}

// Compact editor for phones: one row of choices, one row of colors and the main
// strength. It reads and writes the same state as the full panel below it.
const hairCategories = ['전체','내추럴','브라운','애쉬','블론드','포인트'];
let quickStrength = null, quickChipsKey = '', quickSwatchKey = '', quickScrollKey = '';
function eyeToolApplied(tool){
  const e=state.eyes,eyes=photoAssessment?.available?.eyes;
  return Boolean({shadow:e.color&&e.intensity>0&&eyes,liner:e.liner&&e.linerIntensity>0&&eyes,lashes:e.lashes&&e.lashesIntensity>0&&eyes,brow:e.browColor&&e.browIntensity>0&&livePhoto?.browAvailable,lens:e.lensColor&&e.lensIntensity>0&&livePhoto?.lensAvailable,aegyo:e.aegyo&&e.aegyoIntensity>0&&eyes}[tool]);
}
function quickModel(){
  // Buttons outlive this call (they are rebuilt only when their key changes), so their handlers read state.eyes afresh: undo and reset replace the state object.
  const e=state.eyes,none={code:'NONE',name:'없음',hex:'#fff'};
  const family=list=>colorFamilies[activeTab]==='전체'?list:list.filter(color=>color.family===colorFamilies[activeTab]);
  const familyChips=()=>['전체',...new Set(palettes[activeTab].map(color=>color.family))].map(value=>({label:value,pressed:colorFamilies[activeTab]===value,run:()=>{colorFamilies[activeTab]=value;render();}}));
  const strength=(value,set,enabled=true)=>({value,set,enabled});
  if(activeTab==='foundation'){
    const tones=[['all','전체'],['N','뉴트럴'],['C','쿨'],['W','웜']];
    return {chips:[{label:'파운데이션',tool:true,pressed:skinTool==='foundation',run:()=>{skinTool='foundation';render();}},{label:'점',tool:true,pressed:skinTool==='moles',dot:state.foundation.moles.length>0,run:()=>{skinTool='moles';setEditorView('colors');}},
      ...tones.map(([value,label],i)=>({label,divider:i===0,pressed:skinTool==='foundation'&&activeTone===value,run:()=>{skinTool='foundation';activeTone=value;render();}}))],
      colors:foundations.filter(color=>activeTone==='all'||color.tone===activeTone),selected:state.foundation.color,choose:color=>chooseColor(color),none:false,
      name:state.foundation.color?.name||'아직 고르지 않았어요',strength:null,detail:false};
  }
  if(activeTab==='lip'||activeTab==='blush')return {chips:familyChips(),colors:family(palettes[activeTab]),selected:state[activeTab].color,choose:color=>chooseColor(color),none,
    name:state[activeTab].color?.name||'없음',strength:strength(state[activeTab].intensity,value=>{state[activeTab].intensity=value;}),detail:true};
  if(activeTab==='hair'){
    const style=hairStyle(),info=hairStyles[style],two=hairTwoSlots(),slot=hairEditSlot(),mode=two&&info.position?quickHairMode:null;
    return {chips:Object.entries(hairStyles).map(([key,item])=>({label:item.name,pressed:key===style,locked:hairLocked(key),tool:true,run:()=>selectHairStyle(key)})),
      colors:palettes.hair.filter(color=>hairCategory==='전체'||color.category===hairCategory),selected:state.hair[slot],choose:color=>chooseColor(color),none,noneLabel:two?'원래 머리':'없음',
      slots:two?['color','color2'].map((key,i)=>({key,label:info.slots[i]})):null,mode,
      name:two?'':state.hair[slot]?.name||'없음',
      strength:mode==='position'?strength(state.hair.position,value=>{state.hair.position=value;showHairLine();}):strength(state.hair[hairIntensityKey(slot)],value=>{state.hair[hairIntensityKey(slot)]=value;}),detail:false};
  }
  const chips=['shadow','liner','brow','lashes','aegyo','lens'].map(tool=>({label:eyeToolNames[tool],pressed:eyeTool===tool,dot:eyeToolApplied(tool),tool:true,run:()=>selectEyeTool(tool)}));
  if(eyeTool==='shadow')return {chips,colors:family(shadows.filter(color=>color.finish===e.shadowFinish)),selected:e.color,choose:color=>chooseColor(color),none,name:e.color?.name||'없음',strength:strength(e.intensity,value=>{state.eyes.intensity=value;}),detail:true};
  if(eyeTool==='lens')return {chips,colors:MakeupPalettes.lens,selected:e.lensColor,choose:color=>chooseColor(color),none,name:e.lensColor?.name||'없음',strength:strength(e.lensIntensity,value=>{state.eyes.lensIntensity=value;}),detail:true};
  if(eyeTool==='liner')return {chips,colors:MakeupPalettes.liner,selected:e.liner?e.linerColor:null,choose:color=>mutate(()=>{if(color){state.eyes.liner=true;state.eyes.linerColor=color;}else state.eyes.liner=false;}),none,name:e.liner?e.linerColor.name:'없음',strength:strength(e.linerIntensity,value=>{state.eyes.linerIntensity=value;},e.liner),detail:true};
  if(eyeTool==='brow')return {chips,colors:MakeupPalettes.brow,selected:e.browColor,choose:color=>mutate(()=>{state.eyes.browColor=color;}),none,name:e.browColor?.name||'없음',strength:strength(e.browIntensity,value=>{state.eyes.browIntensity=value;},Boolean(e.browColor)),detail:false};
  const key=eyeTool==='lashes'?'lashes':'aegyo';
  return {chips,colors:null,toggle:{checked:e[key],run:()=>mutate(()=>{state.eyes[key]=!state.eyes[key];})},name:eyeToolNames[eyeTool],strength:strength(e[`${key}Intensity`],value=>{state.eyes[`${key}Intensity`]=value;},e[key]),detail:true};
}
function renderQuick(){
  const model=quickModel(),available=Boolean(livePhoto)&&partAvailable();
  const chipsKey=JSON.stringify([activeTab,model.chips.map(chip=>[chip.label,chip.pressed,Boolean(chip.dot),Boolean(chip.locked),Boolean(chip.tool)])]);
  if(chipsKey!==quickChipsKey){
    quickChipsKey=chipsKey;const row=$('quick-chips'),scroll=row.scrollLeft;keepFocus(row,()=>{row.replaceChildren();
    row.setAttribute('aria-label',activeTab==='eyes'?'눈 화장 종류':activeTab==='foundation'?'피부 메이크업':activeTab==='hair'?'염색 방법':'색 계열');
    for(const chip of model.chips){
      if(chip.divider)row.append(Object.assign(document.createElement('span'),{className:'chip-divider'}));
      const button=document.createElement('button');button.type='button';button.className=chip.tool?'quick-chip tool-chip':'quick-chip';button.textContent=chip.label;
      if(chip.locked){button.setAttribute('aria-disabled','true');button.setAttribute('aria-description',hairLockedMessage);}
      button.setAttribute('aria-pressed',String(chip.pressed));
      if(chip.dot){const dot=document.createElement('span');dot.className='quick-dot';dot.setAttribute('aria-hidden','true');button.append(dot);button.setAttribute('aria-description','적용함');}
      button.addEventListener('click',chip.run);row.append(button);
    }});
    row.scrollLeft=scroll;
  }
  revealPressedChip($('quick-chips'));
  const swatches=$('quick-swatches');
  swatches.hidden=!model.colors;
  if(model.colors){
    const list=model.none?[null,...model.colors]:model.colors;
    const swatchKey=JSON.stringify([activeTab,eyeTool,list.map(color=>color?.code??'NONE'),model.selected?.code??null,available,model.noneLabel||'']);
    if(swatchKey!==quickSwatchKey){
      quickSwatchKey=swatchKey;const scroll=swatches.scrollLeft;swatches.replaceChildren();
      for(const color of list){
        const button=document.createElement('button');button.type='button';button.className=`quick-swatch${color?'':' no-color'}`;
        button.style.setProperty('--swatch',color?.hex||'#fff');
        button.style.setProperty('--check-color',color&&['foundation','blush'].includes(activeTab)?'#6c4248':'#fff');
        if(color?.finish==='gloss')button.classList.add('gloss-swatch');
        button.setAttribute('aria-label',color?.name||model.noneLabel||'없음');button.title=color?.name||model.noneLabel||'없음';if(!color&&model.noneLabel==='원래 머리')button.classList.add('natural-color');
        button.setAttribute('aria-pressed',String((model.selected?.code??null)===(color?.code??null)));
        button.disabled=!available;
        button.addEventListener('click',()=>model.choose(color));swatches.append(button);
      }
      const scrollKey=[activeTab,eyeTool,colorFamilies[activeTab],hairCategory,activeTone].join('|');
      if(scrollKey!==quickScrollKey){quickScrollKey=scrollKey;const current=swatches.querySelector('[aria-pressed=true]');swatches.scrollLeft=0;if(current&&current.offsetLeft>swatches.clientWidth-50)swatches.scrollLeft=current.offsetLeft-swatches.clientWidth/2+current.offsetWidth/2;}
      else swatches.scrollLeft=scroll;
    }
  }
  const slotRow=$('quick-slots');slotRow.hidden=!model.slots;
  keepFocus(slotRow,()=>{slotRow.replaceChildren();if(model.slots)for(const slot of model.slots)slotRow.append(hairSlotButton(slot.key,slot.label,'quick-slot'));});
  $('quick-mode').hidden=!model.mode;
  for(const button of document.querySelectorAll('[data-quick-mode]'))button.setAttribute('aria-pressed',String(button.dataset.quickMode===model.mode));
  $('quick-color').style.background=model.selected?.hex||'';
  $('quick-color').hidden=!model.colors||!model.selected||Boolean(model.slots);
  $('quick-name').textContent=model.name;$('quick-name').hidden=!model.name;
  $('quick-switch').hidden=!model.toggle;
  if(model.toggle){$('quick-switch').setAttribute('aria-checked',String(model.toggle.checked));$('quick-switch').setAttribute('aria-label',eyeToolNames[eyeTool]);$('quick-switch').disabled=!available;}
  quickStrength=model.strength;
  $('quick-strength').hidden=!model.strength;document.querySelector('.quick-label').hidden=!model.strength||Boolean(model.mode);
  $('quick-strength').setAttribute('aria-label',model.mode==='position'?hairStyles[hairStyle()].position[0]:'진하기');
  if(model.strength){$('quick-strength').value=model.strength.value;$('quick-strength').style.setProperty('--progress',`${model.strength.value}%`);$('quick-strength').disabled=!available||!model.strength.enabled;}
  $('quick-detail').hidden=!model.detail;$('quick-detail').disabled=!available;
  document.querySelector('.quick-row').classList.toggle('no-strength',!model.strength);
}
$('brow-match').addEventListener('click', () => {
  const color = browMatch(); if (!color) return;
  mutate(() => { if (!state.eyes.browColor && state.eyes.browIntensity === initial.eyes.browIntensity) state.eyes.browIntensity = 60; state.eyes.browColor = color; });
  notify('눈썹을 머리색에 맞췄어요. 되돌리기로 돌아갈 수 있어요.');
});
$('quick-switch').addEventListener('click',()=>quickModel().toggle?.run());
for(const button of document.querySelectorAll('[data-quick-mode]'))button.addEventListener('click',()=>{quickHairMode=button.dataset.quickMode;render();});
{
  const input=$('quick-strength');let started=false;
  input.addEventListener('pointerdown',()=>{if(livePhoto&&quickStrength?.enabled){remember();started=true;}});
  input.addEventListener('input',()=>{
    if(!quickStrength||!canEdit()){input.value=quickStrength?.value??50;return;}
    if(!started){remember();started=true;}
    quickStrength.set(Number(input.value));render();
  });
  input.addEventListener('change',()=>{started=false;});input.addEventListener('blur',()=>{started=false;});
}

// Phones switch between three panel states. Larger screens always show the full panel.
let editorView='normal';
const phoneLayout=window.matchMedia('(max-width: 800px)');
const detailTargets={lip:'lip-finish',blush:'blush-settings',shadow:'shadow-settings',liner:'liner-controls',lashes:'lashes-controls',aegyo:'aegyo-controls',lens:'lens-settings'};
function setEditorView(view,{detail=false}={}){
  editorView=view;document.body.dataset.editorView=view;
  $('photo-big-button').setAttribute('aria-pressed',String(view==='photo'));
  $('quick-more').setAttribute('aria-expanded',String(view==='colors'));
  render();
  if(view==='colors'){
    $('editor-panel').scrollTop=0;
    const target=detail&&$(detailTargets[activeTab==='eyes'?eyeTool:activeTab]);
    if(target)requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
  }
  if(photoZoom)autoZoom();
}
$('photo-big-button').addEventListener('click',()=>setEditorView(editorView==='photo'?'normal':'photo'));
$('quick-more').addEventListener('click',()=>setEditorView('colors'));
$('quick-detail').addEventListener('click',()=>setEditorView('colors',{detail:true}));
$('sheet-close').addEventListener('click',()=>{if(skinTool==='moles'){skinTool='foundation';moleArmed=false;}setEditorView('normal');});
// Phones: drag the panel's top edge (or the color sheet's bar) up or down. The panel
// follows the finger and settles on the nearest view: photo big, normal or all colors.
(function initializePanelDrag(){
  const editor=document.querySelector('.editor'),handle=$('panel-handle'),bar=$('sheet-bar');
  const order=['photo','normal','colors'];
  const step=direction=>{const next=order[Math.max(0,Math.min(2,order.indexOf(editorView)+direction))];if(next!==editorView){if(editorView==='colors'&&skinTool==='moles'){skinTool='foundation';moleArmed=false;}setEditorView(next);}};
  let drag=null;
  function down(event){
    if(!phoneLayout.matches||event.button>0||event.target.closest('button:not(#panel-handle)'))return;
    drag={id:event.pointerId,y:event.clientY,height:editor.getBoundingClientRect().height,moved:false};event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event){
    if(drag?.id!==event.pointerId)return;
    const dy=event.clientY-drag.y;
    if(!drag.moved&&Math.abs(dy)<6)return;
    drag.moved=true;editor.classList.add('dragging');
    // The panel grows or shrinks with the finger and the photo area gives way, as before v2.
    const height=Math.max(72,Math.min(window.innerHeight*.75,drag.height-dy));
    editor.style.flex=`0 0 ${height}px`;editor.style.height=`${height}px`;
  }
  function up(event){
    if(drag?.id!==event.pointerId)return;
    const dy=event.clientY-drag.y,moved=drag.moved;drag=null;
    editor.classList.remove('dragging');editor.style.removeProperty('flex');editor.style.removeProperty('height');
    if(!moved){if(event.type==='pointerup'&&event.currentTarget===handle)step(editorView==='colors'?-1:1);return;}
    if(Math.abs(dy)>=40)step(dy<0?1:-1);
  }
  for(const target of [handle,bar]){
    target.addEventListener('pointerdown',down);target.addEventListener('pointermove',move);
    for(const name of ['pointerup','pointercancel'])target.addEventListener(name,up);
  }
  handle.addEventListener('keydown',event=>{
    if(event.key==='ArrowUp'||event.key==='ArrowDown'){event.preventDefault();step(event.key==='ArrowUp'?1:-1);}
    else if(event.key==='Enter'||event.key===' '){event.preventDefault();step(editorView==='colors'?-1:1);}
  });
})();
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&editorView==='colors'&&phoneLayout.matches&&!document.querySelector('dialog[open]')){$('sheet-close').click();}});

// On phones the photo rests filling its frame around the face (no empty bands),
// and the lip and eye tabs zoom further to those small areas.
// A zoom the user set by hand is never replaced.
const zoomLimits={lip:2.6,blush:1.8,eyes:2.2};
// A gradient or underneath color sits at the ends, which the usual view would leave out.
const hairEndsView=()=>activeTab==='hair'&&hairTwoSlots()&&Boolean(hairStyles[hairStyle()].long&&livePhoto?.hairExtent);
const zoomRegions={lip:[61,291,0,17,13,14],blush:[50,280,117,346,205,425,234,454],eyes:[33,133,159,145,263,362,386,374,70,300]};
let autoZoomed=false;
function clearAutoZoom(){if(autoZoomed||(photoZoom.atHome&&!photoZoom.userZoomed)){autoZoomed=false;photoZoom.reset();}}
function restingView(){
  if(!phoneLayout.matches)return null;
  const frame=$('portrait-frame'),image=$('portrait');
  const w=image.naturalWidth,h=image.naturalHeight;if(!w||!h||!frame.clientWidth)return null;
  const ratio=Math.min(frame.clientWidth/w,frame.clientHeight/h);
  const scale=Math.min(1.8,Math.max(frame.clientWidth/(w*ratio),frame.clientHeight/(h*ratio)));
  if(scale<1.02)return null;
  let nx=.5,ny=.45;
  const points=livePhoto?.points;
  if(points?.length){
    const bw=livePhoto.base.width,bh=livePhoto.base.height,xs=points.map(p=>p.x/bw),ys=points.map(p=>p.y/bh);
    const top=Math.min(...ys),bottom=Math.max(...ys);
    nx=(Math.min(...xs)+Math.max(...xs))/2;
    // Hair sits above the face: when the frame is short (color sheet open), keep the hairline in view.
    ny=activeTab==='hair'?top:(top+bottom)/2;
  }
  return {nx,ny,scale};
}
// Pressing a part always brings it into view; other changes leave a view the person set by hand.
function autoZoom(chosen=false){
  if(!phoneLayout.matches){clearAutoZoom();return;}
  if(!livePhoto?.points||moleEditing())return;
  if(chosen){photoZoom.release();autoZoomed=true;}else if(comparisonMode||originalMode||photoZoom.userZoomed)return;
  const frame=$('portrait-frame'),w=livePhoto.base.width,h=livePhoto.base.height;
  const ratio=Math.min(frame.clientWidth/w,frame.clientHeight/h);
  if(hairEndsView()){
    const extent=livePhoto.hairExtent;
    const top=Math.max(0,extent.top-h*.02),bottom=Math.min(h,extent.bottom+h*.02),xs=livePhoto.points.map(p=>p.x/w);
    autoZoomed=true;photoZoom.focus((Math.min(...xs)+Math.max(...xs))/2,(top+bottom)/2/h,Math.min(restingView()?.scale||1,frame.clientHeight/((bottom-top)*ratio)));return;
  }
  const indices=zoomRegions[activeTab];
  if(indices){
    const points=indices.map(i=>livePhoto.points[i]).filter(Boolean);
    if(!points.length)return;
    const xs=points.map(p=>p.x/w),ys=points.map(p=>p.y/h);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const regionW=Math.max(.01,maxX-minX)*w*ratio,regionH=Math.max(.01,maxY-minY)*h*ratio;
    const target=Math.max(restingView()?.scale||1,Math.min(zoomLimits[activeTab],frame.clientWidth*.75/regionW,frame.clientHeight*.55/regionH));
    autoZoomed=true;photoZoom.focus((minX+maxX)/2,(minY+maxY)/2,target);return;
  }
  clearAutoZoom();
}

function selectTab(tab, focus = false) {
  moleArmed=false;
  activeTab = tab;
  render();
  $('editor-panel').scrollTop = 0;
  if(tab==='eyes')revealEyeTool();
  if (focus) $(`tab-${tab}`).focus();
  autoZoom(true);
}
document.querySelectorAll('[data-tab]').forEach(button => {
  button.addEventListener('click', () => selectTab(button.dataset.tab));
  button.addEventListener('keydown', event => {
    const keys = ['ArrowRight','ArrowLeft','Home','End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const tabs = Object.keys(state);
    const index = tabs.indexOf(activeTab);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    selectTab(tabs[next], true);
  });
});
$('liner-toggle').addEventListener('click', () => mutate(() => { state.eyes.liner = !state.eyes.liner; }));
$('lashes-toggle').addEventListener('click', () => mutate(() => { state.eyes.lashes = !state.eyes.lashes; }));
$('aegyo-toggle').addEventListener('click', () => mutate(() => { state.eyes.aegyo = !state.eyes.aegyo; }));
function syncEyeMenuOverflow(){
  const menu=document.querySelector('.eye-menu'),wrap=menu.parentElement;
  wrap.classList.toggle('can-scroll-prev',menu.scrollLeft>2);
  wrap.classList.toggle('can-scroll-next',menu.scrollWidth-menu.clientWidth-menu.scrollLeft>2);
}
function revealEyeTool(){
  const menu=document.querySelector('.eye-menu'),button=menu.querySelector(`[data-eye-tool="${eyeTool}"]`);
  if(!matchMedia('(max-width:600px)').matches)return;
  const r=button.getBoundingClientRect(),m=menu.getBoundingClientRect();
  if(r.left<m.left+12||r.right>m.right-20)menu.scrollTo({left:menu.scrollLeft+r.left-m.left-(m.width-r.width)/2,behavior:'instant'});
  syncEyeMenuOverflow();
}
function selectEyeTool(tool,focus=false){eyeTool=tool;render();$('editor-panel').scrollTop=0;revealEyeTool();if(focus)document.querySelector(`[data-eye-tool="${tool}"]`).focus({preventScroll:true});}
document.querySelectorAll('[data-eye-tool]').forEach(button=>{
  button.addEventListener('click',()=>selectEyeTool(button.dataset.eyeTool));
  button.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();const tools=Array.from(document.querySelectorAll('[data-eye-tool]')).map(b=>b.dataset.eyeTool),i=tools.indexOf(button.dataset.eyeTool);
    selectEyeTool(tools[event.key==='Home'?0:event.key==='End'?tools.length-1:(i+(event.key==='ArrowRight'?1:-1)+tools.length)%tools.length],true);
  });
});
document.querySelector('.eye-menu').addEventListener('scroll',syncEyeMenuOverflow,{passive:true});
document.querySelectorAll('.eye-menu-cue').forEach(button=>button.addEventListener('click',()=>{
  const menu=document.querySelector('.eye-menu'),direction=button.classList.contains('eye-menu-cue-prev')?-1:1;
  menu.scrollBy({left:direction*Math.max(100,menu.clientWidth*.6),behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
}));
new ResizeObserver(()=>{syncEyeMenuOverflow();if(activeTab==='eyes')revealEyeTool();}).observe(document.querySelector('.eye-menu'));
document.querySelectorAll('[data-skin-tool]').forEach(button=>button.addEventListener('click',()=>{skinTool=button.dataset.skinTool;moleArmed=false;render();$('editor-panel').scrollTop=0;}));
$('reset-eye-tool').addEventListener('click', () => mutate(() => { for (const key of eyeToolKeys[eyeTool]) state.eyes[key] = clone(initial.eyes[key]); }));
for (const [id, getter, setter] of [
  ['brow-intensity', () => state.eyes.browIntensity, value => { state.eyes.browIntensity = value; }],
  ['lashes-thickness', () => state.eyes.lashesThickness, value => { state.eyes.lashesThickness = value; }],
  ['lashes-length', () => state.eyes.lashesLength, value => { state.eyes.lashesLength = value; }],
  ['lashes-intensity', () => state.eyes.lashesIntensity, value => { state.eyes.lashesIntensity = value; }],
  ['intensity', () => activeTab==='eyes'&&eyeTool==='lens'?state.eyes.lensIntensity:activeTab==='hair'?state.hair[hairIntensityKey()]:state[activeTab].intensity, value => { if(activeTab==='eyes'&&eyeTool==='lens')state.eyes.lensIntensity=value;else if(activeTab==='hair')state.hair[hairIntensityKey()]=value;else state[activeTab].intensity = value; }],
  ['hair-position', () => state.hair.position, value => { state.hair.position = value; showHairLine(); }],
  ['hair-blend', () => state.hair.blend, value => { state.hair.blend = value; }],
  ['aegyo-intensity', () => state.eyes.aegyoIntensity, value => { state.eyes.aegyoIntensity = value; }],
  ['aegyo-position', () => state.eyes.aegyoPosition, value => { state.eyes.aegyoPosition = value; }],
  ['liner-thickness', () => state.eyes.linerThickness, value => { state.eyes.linerThickness = value; }],
  ['liner-length', () => state.eyes.linerLength, value => { state.eyes.linerLength = value; }],
  ['liner-intensity', () => state.eyes.linerIntensity, value => { state.eyes.linerIntensity = value; }],
  ['liner-angle', () => state.eyes.linerAngle, value => { state.eyes.linerAngle = value; }],
  ['lens-ring', () => state.eyes.lensRing, value => { state.eyes.lensRing = value; }],
  ['lens-size', () => state.eyes.lensSize??0, value => { state.eyes.lensSize = value; }],
  ['mole-size', () => state.foundation.moles[selectedMole]?.size??40, value => { if(state.foundation.moles[selectedMole])state.foundation.moles[selectedMole].size=value; }],
  ['blush-size', () => state.blush.size, value => { state.blush.size = value; }],
  ['shadow-height', () => state.eyes.shadowHeight, value => { state.eyes.shadowHeight = value; }],
  ['shadow-width', () => state.eyes.shadowWidth, value => { state.eyes.shadowWidth = value; }],
]) {
  const input = $(id);
  let started = false;
  input.addEventListener('pointerdown', () => { if (livePhoto) { remember(); started = true; } });
  input.addEventListener('input', () => {
    if (!canEdit()) { input.value = getter(); return; }
    if (!started) { remember(); started = true; }
    setter(Number(input.value));
    render();
  });
  input.addEventListener('change', () => { started = false; });
  input.addEventListener('blur', () => { started = false; });
}
$('custom-color').addEventListener('change', event => chooseColor({ code: 'CUSTOM', name: '직접 고른 색상', hex: event.target.value }));
document.querySelectorAll('[data-finish]').forEach(button => button.addEventListener('click', () => mutate(() => { state.lip.finish = button.dataset.finish; })));
$('undo-button').addEventListener('click', () => { if (history.length && (livePhoto)) { state = history.pop(); render(); notify('직전 변경을 되돌렸어요.'); } });
$('reset-part').addEventListener('click', () => { const name = activeTab==='eyes'&&eyeTool==='lens'?'컬러 렌즈':partNames[activeTab]; mutate(() => { if (activeTab === 'eyes') { for (const key of eyeToolKeys[eyeTool==='lens'?'lens':'shadow']) state.eyes[key] = clone(initial.eyes[key]); } else if(activeTab==='foundation')state.foundation.color=null;else state[activeTab] = clone(initial[activeTab]); }); notify(`${name}을 초기화했어요.`); });
$('reset-all').addEventListener('click', () => { if(!livePhoto)return; remember(); state=clone(initial); render(); notify('메이크업을 모두 지웠어요. 되돌리기로 돌아갈 수 있어요.'); });
$('add-mole').addEventListener('click',()=>{if(!livePhoto||state.foundation.moles.length>=3)return;moleArmed=!moleArmed;setComparison(false);render();});
$('delete-mole').addEventListener('click',()=>{if(selectedMole<0)return;mutate(()=>state.foundation.moles.splice(selectedMole,1));});
$('reset-moles').addEventListener('click',()=>mutate(()=>{state.foundation.moles=[];selectedMole=-1;moleArmed=false;}));
document.querySelectorAll('[data-mole-move]').forEach(button=>button.addEventListener('click',()=>{
  const mole=state.foundation.moles[selectedMole];if(!mole)return;
  const direction=button.dataset.moleMove,x=mole.x+(direction==='left'?-.003:direction==='right'?.003:0),y=mole.y+(direction==='up'?-.003:direction==='down'?.003:0);
  if(livePhoto?.isFacePoint(x,y))mutate(()=>{mole.x=x;mole.y=y;});
}));

function setComparison(value) {
  comparisonMode = value;
  originalMode = false;
  if(value&&autoZoomed&&!hairEndsView()){autoZoomed=false;photoZoom.reset();}
  $('original-button').setAttribute('aria-pressed', 'false');
  $('original-button').querySelector('span').textContent = '원본만 보기';
  $('compare-view').classList.toggle('selected', value);
  $('compare-view').setAttribute('aria-pressed', String(value));
  renderEffects();
}
$('compare-view').addEventListener('click', () => { setComparison(!comparisonMode); autoZoom(); });
$('split-slider').addEventListener('input', renderEffects);
$('original-button').addEventListener('click', () => {
  const showOriginal = !originalMode;
  setComparison(false);
  originalMode = showOriginal;
  $('original-button').setAttribute('aria-pressed', String(originalMode));
  $('original-button').querySelector('span').textContent = originalMode ? '적용 후 보기' : '원본만 보기';
  renderEffects();
});

// With a sample, choosing a photo is the only action. With the user's own photo,
// the sample remains one tap away.
$('upload-button').addEventListener('click', () => { if(sampleMode)$('photo-input').click(); else $('photo-menu').showModal(); });
$('pick-photo').addEventListener('click', () => { $('photo-menu').close(); $('photo-input').click(); });
$('photo-menu-close').addEventListener('click', () => $('photo-menu').close());
const previewSection = document.querySelector('.preview-section');
// Phones keep saving in the header; larger screens keep it under the palette.
function syncLayout(){
  // Save lives in the header on every screen size, so it is visible without scrolling.
  const save=$('save-open'),target=$('header-actions');
  if(save.parentElement!==target)target.append(save);
  if(!savingImage)$('save-button-label').textContent=saveLabel();
  if(!phoneLayout.matches&&editorView!=='normal')setEditorView('normal');
  else if(photoZoom)autoZoom();
}
function saveLabel(){return '사진 저장';}
phoneLayout.addEventListener('change',syncLayout);
syncLayout();
document.body.dataset.editorView=editorView;
moleOverlay=document.createElement('div');moleOverlay.className='mole-overlay';moleOverlay.setAttribute('aria-label','점 위치 편집');
const photoViewport=previewSection.querySelector('.portrait-viewport');photoViewport.append(moleOverlay);
photoZoom = createPhotoZoom({
  viewport: photoViewport,
  frame: $('portrait-frame'),
  isComparing: () => comparisonMode && !originalMode,
  compare: value => { $('split-slider').value = value; renderEffects(); },
  allowGesture: () => !moleArmed,
  onViewChange: ({zoomed}) => { if(!zoomed)autoZoomed=false; $('zoom-fit-button').hidden=!zoomed; renderMoleHandles(); },
  home: restingView,
});
$('zoom-fit-button').addEventListener('click',()=>{autoZoomed=false;photoZoom.reset();});
// Holding the photo shows the original until release. The comparison controls
// offer the same view with a button.
{
  let timer=0,start=null;const active=new Set();
  const cancel=()=>{clearTimeout(timer);timer=0;};
  photoViewport.addEventListener('pointerdown',event=>{
    active.add(event.pointerId);
    if(active.size>1){cancel();return;}
    if(event.button>0||event.target.closest('button,.photo-status')||comparisonMode||originalMode||moleEditing()||!livePhoto)return;
    start={x:event.clientX,y:event.clientY};cancel();
    timer=setTimeout(()=>{timer=0;holdingOriginal=true;originalMode=true;renderEffects();},450);
  });
  photoViewport.addEventListener('pointermove',event=>{if(timer&&start&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>8)cancel();});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])photoViewport.addEventListener(name,event=>{
    active.delete(event.pointerId);cancel();
    if(holdingOriginal&&!active.size){holdingOriginal=false;originalMode=false;renderEffects();}
  });
  photoViewport.addEventListener('contextmenu',event=>event.preventDefault());
}
let moleGesture=null;
const molePointers=new Set();
photoViewport.addEventListener('pointerdown',event=>{
  if(!moleEditing()||event.button>0||event.target.closest('.photo-status'))return;
  const handle=event.target.closest('[data-mole-index]');
  if(!handle&&!moleArmed&&!moleGesture)return;
  molePointers.add(event.pointerId);if(molePointers.size>1){moleGesture=null;return;}
  if(!handle&&!moleArmed)return;
  if(handle){event.preventDefault();selectedMole=Number(handle.dataset.moleIndex);moleArmed=false;renderMoleControls();for(const button of moleOverlay.querySelectorAll('[data-mole-index]'))button.setAttribute('aria-pressed',String(Number(button.dataset.moleIndex)===selectedMole));}
  moleGesture={id:event.pointerId,x:event.clientX,y:event.clientY,index:handle?selectedMole:-1,remembered:false};
},{capture:true});
function moveMole(event){
  if(moleGesture?.id!==event.pointerId||moleGesture.index<0||molePointers.size!==1||!moleEditing()||!state.foundation.moles[moleGesture.index])return;
  const rect=moleImageRect();if(!rect)return;
  const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
  if(!livePhoto.isFacePoint(x,y)||Math.hypot(event.clientX-moleGesture.x,event.clientY-moleGesture.y)<2&&!moleGesture.remembered)return;
  if(!moleGesture.remembered){remember();moleGesture.remembered=true;}
  const mole=state.foundation.moles[moleGesture.index];mole.x=x;mole.y=y;renderEffects();
}
document.addEventListener('pointermove',moveMole);
document.addEventListener('pointerup',event=>{
  moveMole(event);
  const gesture=moleGesture;molePointers.delete(event.pointerId);moleGesture=null;
  if(!gesture||gesture.id!==event.pointerId||gesture.index>=0||!moleArmed||!moleEditing()||Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>8)return;
  const rect=moleImageRect();if(!rect)return;
  const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
  if(!livePhoto.isFacePoint(x,y)){notify('얼굴 안쪽의 위치를 선택해주세요.');return;}
  if(state.foundation.moles.length>=3)return;
  mutate(()=>{state.foundation.moles.push({x,y,size:40});selectedMole=state.foundation.moles.length-1;moleArmed=false;});
});
document.addEventListener('pointercancel',event=>{molePointers.delete(event.pointerId);moleGesture=null;});
window.addEventListener('blur',()=>{molePointers.clear();moleGesture=null;});
new ResizeObserver(renderMoleHandles).observe(photoViewport);
function showPhotoStatus(kind,title,message,retry=false) {
  $('photo-status').hidden = false;
  $('photo-status').dataset.state = kind;
  $('photo-status-title').textContent = title;
  $('photo-status-message').textContent = message;
  $('retry-analysis').hidden = !retry;
  $('use-sample-photo').hidden = sampleMode;
}
async function analyzeCurrentPhoto() {
  autoZoomed=false;photoZoom.reset();
  const sequence = ++photoSequence;
  livePhoto = null; renderedStateKey = '';
  photoAssessment = {status:'loading',message:'사진을 확인하고 있어요.',available:{}};
  showPhotoStatus('loading','사진 확인 중',photoAssessment.message);
  $('sample-badge').hidden = !sampleMode;
  setComparison(false); render();
  try {
    const image = new Image(); image.src = photoUrl; await image.decode();
    const result = await window.HwasaekPhotoEngine.analyze(image,message=>{
      if(sequence !== photoSequence)return;
      showPhotoStatus('loading','사진 확인 중',message);
    },()=>sequence===photoSequence);
    if(sequence !== photoSequence)return;
    photoAssessment = result.assessment;
    livePhoto = result.renderer || null;
    if(livePhoto)livePhoto.onEdge=()=>{if(sequence===photoSequence){renderedStateKey='';render();document.dispatchEvent(new CustomEvent('hwasaek:edge'));}};
    if(photoAssessment.status === 'ready') {
      $('photo-status').hidden = true;
      notify('준비를 마쳤어요. 색을 골라 보세요.');
      autoZoom();
    } else showPhotoStatus(photoAssessment.status,livePhoto?'일부 기능만 사용할 수 있어요':'다른 사진이 필요해요',photoAssessment.message,Boolean(livePhoto));
  } catch(error) {
    if(sequence !== photoSequence)return;
    const unsupported = error.message === 'unsupported-browser';
    const analysisFailed = error.message === 'analysis-error';
    photoAssessment = {status:'error',code:unsupported?'unsupported-browser':analysisFailed?'analysis-error':'model-error',message:unsupported?'이 브라우저에서는 얼굴 분석을 실행할 수 없어요. 최신 Chrome 또는 Safari에서 다시 열어주세요.':analysisFailed?'사진 분석을 완료하지 못했어요. 다시 시도하거나 다른 사진을 선택해주세요.':'얼굴 분석 기능을 불러오지 못했어요. 연결을 확인하고 다시 시도해주세요. 사진의 문제는 아니에요.',available:{}};
    showPhotoStatus('error',unsupported?'브라우저를 확인해주세요':analysisFailed?'사진 분석을 완료하지 못했어요':'분석 기능을 준비하지 못했어요',photoAssessment.message,!unsupported);
  }
  render();
  document.dispatchEvent(new CustomEvent('hwasaek:photo',{detail:{ready:Boolean(livePhoto),sequence}}));
}
$('retry-analysis').addEventListener('click',analyzeCurrentPhoto);
$('choose-another-photo').addEventListener('click',()=>$('photo-input').click());
$('use-sample-photo').addEventListener('click',()=>$('return-sample').click());
// Shared by the photo picker and by resuming a photo kept on this device.
async function usePhotoFile(file) {
  const loadSequence = ++photoLoadSequence;
  if (!file) return false;
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { notify('JPG, PNG, WebP 사진을 선택해주세요.'); return false; }
  if (file.size > 20 * 1024 * 1024) { notify('20MB 이하의 사진을 선택해주세요.'); return false; }
  const nextUrl = URL.createObjectURL(file);
  const image = new Image();
  image.src = nextUrl;
  try { await image.decode(); } catch { URL.revokeObjectURL(nextUrl); notify('사진을 읽을 수 없어요. 다른 사진을 선택해주세요.'); return false; }
  if(loadSequence !== photoLoadSequence) { URL.revokeObjectURL(nextUrl); return false; }
  if (photoUrl?.startsWith('blob:')) URL.revokeObjectURL(photoUrl);
  clearMolesForNewPhoto();
  photoUrl = nextUrl;
  sampleMode = false;
  $('portrait').src = photoUrl;
  $('portrait-frame').style.setProperty('--photo-ratio', image.naturalWidth / image.naturalHeight);
  $('portrait').alt = '사용자가 선택한 사진 미리보기';
  $('comparison-original').querySelector('img').src = photoUrl;
  $('portrait-frame').classList.add('photo-mode');
  $('save-button').removeAttribute('title');
  analyzeCurrentPhoto();
  return true;
}
$('photo-input').addEventListener('change', async event => {
  await usePhotoFile(event.target.files[0]);
  event.target.value = '';
});
$('return-sample').addEventListener('click', () => {
  if($('photo-menu').open)$('photo-menu').close();
  clearMolesForNewPhoto();
  photoLoadSequence++;
  photoSequence++;
  livePhoto = null; photoAssessment = null; renderedStateKey = '';
  $('photo-status').hidden = true;
  sampleMode = true;
  $('portrait').src = SAMPLE_PHOTO;
  $('portrait-frame').style.setProperty('--photo-ratio', SAMPLE_RATIO);
  $('portrait').alt = '메이크업을 체험할 수 있는 정면 샘플 얼굴';
  $('comparison-original').querySelector('img').src = $('portrait').src;
  $('portrait-frame').classList.remove('photo-mode');
  $('sample-badge').hidden = false;
  $('save-button').disabled = false;
  $('save-button').removeAttribute('title');
  if (photoUrl?.startsWith('blob:')) URL.revokeObjectURL(photoUrl);
  photoUrl = SAMPLE_PHOTO;
  analyzeCurrentPhoto();
});

$('save-button').addEventListener('click', async () => {
  if (savingImage || !livePhoto) return;
  const exportRenderer = livePhoto, exportState = clone(state);
  const exportOriginal = originalMode, exportComparison = comparisonMode, exportSplit = Number($('split-slider').value);
  const button = $('save-button');
  savingImage = true;
  button.disabled = true;
  try {
    if(window.HwasaekApp?.isAndroid)await window.HwasaekApp.confirmSave();
    $('save-button-label').textContent='저장 중…';button.setAttribute('aria-busy','true');
    await exportRenderer.settled?.();
    const canvas = document.createElement('canvas');
    canvas.width = exportRenderer.base.width;
    canvas.height = exportRenderer.base.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(exportRenderer.base,0,0);
    const overlay = document.createElement('canvas');
    if(exportRenderer===livePhoto&&JSON.stringify(exportState)===renderedStateKey){
      overlay.width=canvas.width;overlay.height=canvas.height;
      overlay.getContext('2d').drawImage($('rendered-photo'),0,0);
    }else exportRenderer.render(overlay,exportState);
    if (!exportOriginal) {
      ctx.save();
      if (exportComparison) {
        const split = canvas.width * exportSplit / 100;
        ctx.beginPath(); ctx.rect(split, 0, canvas.width - split, canvas.height); ctx.clip();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
    if(window.HwasaekApp?.isAndroid){
      await window.HwasaekApp.saveCanvas(canvas);
      notify('사진 앱의 Pictures/Hwasaek에 저장했어요.');
      return;
    }
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    // Empty the full-size canvases now: iOS Safari limits total canvas memory.
    canvas.width = canvas.height = overlay.width = overlay.height = 0;
    if (!blob) throw new Error('Image encoding failed');
    $('save-sheet').close();
    // Phones save through the share sheet ("Save image" puts it in the photo library).
    const how = await window.HwasaekShare.saveFile(blob, `hwasaek-${Date.now()}.png`, '사진 저장');
    if (how === 'downloaded') notify('이미지를 저장했어요.');
  } catch (error) {
    if(window.HwasaekApp?.isAndroid)await window.HwasaekApp.request('cancelSave').catch(()=>{});
    if(!error.handled)notify(window.HwasaekApp?.isAndroid?error.message:'이미지를 저장하지 못했어요. 다시 시도해주세요.');
  } finally {
    savingImage = false;
    $('save-button-label').textContent=saveLabel();button.removeAttribute('aria-busy');
    button.disabled = !livePhoto;
  }
});
render();
analyzeCurrentPhoto();
