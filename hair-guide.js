/* Hair dye decision guide: what a chosen color usually takes when starting from dark,
   undyed hair. General salon guidance, shown as ranges; the source notes and reasoning
   are in V2_CONTENT_DRAFT.md. DRAFT: wording awaits the owner's review. */
(function () {
  'use strict';
  // [level, bleach from dark hair, fading]
  const guide = {
    '소프트 블랙': ['1~2', '필요 없어요', '느려요'],
    '다크 브라운': ['3~4', '필요 없어요', '느려요'],
    '초콜릿': ['4~5', '대개 필요 없어요', '보통이에요'],
    '체스트넛': ['5~6', '밝은 염색약이면 필요 없을 수 있어요', '보통이에요'],
    '와인 레드': ['4~5', '은은한 색은 필요 없고, 선명한 색은 1회 정도예요', '빨라요'],
    '딥 블루': ['바탕 6~8', '1~2회 필요할 수 있어요', '아주 빨라요'],
    '딥 그린': ['바탕 6~8', '1~2회 필요할 수 있어요', '아주 빨라요'],
    '애쉬 브라운': ['6~7', '1~2회 필요할 수 있어요', '빨라요(붉은기가 올라와요)'],
    '코퍼': ['7', '1회 정도 필요할 수 있어요', '빨라요'],
    '밀크 브라운': ['7', '1회 정도 필요할 수 있어요', '보통이에요'],
    '로즈 브라운': ['6~7', '1회 정도 필요할 수 있어요', '빨라요'],
    '허니 브라운': ['7~8', '1회 정도 필요할 수 있어요', '보통이에요'],
    '애쉬 그레이': ['8~9', '2~3회 필요할 수 있어요', '빨라요(노란기가 올라와요)'],
    '라벤더': ['바탕 9~10', '2회 이상 필요할 수 있어요', '아주 빨라요'],
    '애쉬 베이지': ['8~9', '2회 이상 필요할 수 있어요', '빨라요'],
    '핑크 베이지': ['9', '2회 이상 필요할 수 있어요', '빨라요'],
    '밀크티': ['8~9', '2회 정도 필요할 수 있어요', '빨라요'],
    '허니 블론드': ['8~9', '2회 정도 필요할 수 있어요', '보통이에요'],
    '애쉬 블론드': ['9~10', '3회 이상 필요할 수 있어요', '빨라요'],
    '실버': ['10', '3회 이상 필요할 수 있어요', '빨라요(노란기가 올라와요)'],
    '골든 블론드': ['9', '2회 이상 필요할 수 있어요', '보통이에요'],
    '베이지 블론드': ['9', '2~3회 필요할 수 있어요', '빨라요'],
    '샴페인 블론드': ['10', '3회 이상 필요할 수 있어요', '빨라요'],
    '플래티넘 블론드': ['10', '3회 이상 필요할 수 있어요', '빨라요'],
  };
  const $ = id => document.getElementById(id);
  let shownFor = '';
  document.addEventListener('hwasaek:languagechange', () => { shownFor = ''; sync(); });
  function row(term, value) {
    const box = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = term; dd.textContent = value; box.append(dt, dd); return box;
  }
  // A two-color technique lists what each slot takes; an empty slot keeps the natural hair.
  function slots(info) {
    const box = $('hair-guide-slots'); box.replaceChildren();
    ['color', 'color2'].forEach((key, i) => {
      const color = state.hair[key], found = color && guide[color.name], head = document.createElement('h5'), list = document.createElement('dl');
      const dot = document.createElement('span'); dot.className = `slot-dot${color ? '' : ' natural'}`; if (color) dot.style.background = color.hex; dot.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span'), name = document.createElement('strong'); label.textContent = info.slots[i]; if (hairSlotKeys[info.slots[i]]) label.dataset.i18n = hairSlotKeys[info.slots[i]]; name.textContent = color ? color.name : '원래 머리';
      head.append(dot, label, name); box.append(head);
      if (!color) { const note = document.createElement('p'); note.className = 'hair-guide-natural'; note.textContent = '시술하지 않아요'; box.append(note); return; }
      if (!found) return;
      list.append(row('밝기(레벨)', found[0]), row('검은 머리에서 탈색', found[1]), row('색 빠짐', found[2])); box.append(list);
    });
  }
  function sync() {
    const box = $('hair-guide'); if (!box) return;
    const two = activeTab === 'hair' && hairTwoColor() && !hairLocked(hairStyle()), hair = state.hair;
    const color = activeTab !== 'hair' || two ? null : hair[hairEditSlot()], found = color && guide[color.name];
    const shown = two ? guide[hair.color?.name] || guide[hair.color2?.name] : found;
    box.hidden = !shown; if (!shown) return;
    const key = two ? [hair.style, hair.color?.name, hair.color2?.name].join('/') : color.name;
    if (shownFor === key) return;
    shownFor = key;
    $('hair-guide-title').textContent = two ? '이 조합으로 염색하려면' : '이 색으로 염색하려면';
    $('hair-guide-list').hidden = two; $('hair-guide-slots').hidden = !two;
    if (two) { slots(hairStyles[hair.style]); return; }
    $('hair-guide-level').textContent = found[0];
    $('hair-guide-bleach').textContent = found[1];
    $('hair-guide-fade').textContent = found[2];
  }
  renderHooks.push(sync);
  window.HwasaekHairGuide = { guide };
})();
