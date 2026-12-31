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
  function sync() {
    const box = $('hair-guide'); if (!box) return;
    // With a two-color technique the guide follows the slot being chosen.
    const color = activeTab !== 'hair' ? null : hairTwoColor() ? state.hair[hairSlot] : state.hair.color, row = color && guide[color.name];
    box.hidden = !row;
    if (!row || shownFor === color.name) return;
    shownFor = color.name;
    $('hair-guide-level').textContent = row[0];
    $('hair-guide-bleach').textContent = row[1];
    $('hair-guide-fade').textContent = row[2];
  }
  renderHooks.push(sync);
  window.HwasaekHairGuide = { guide };
})();
