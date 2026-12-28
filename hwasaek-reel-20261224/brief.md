# 화색 첫 숏폼

한국어로 보는 15초짜리 1080×1920 세로 영상이다. 초당 30프레임, 무음이다. 염색을 고민하는 사람이 한 장의 사진으로 세 가지 머리색과 립·눈 화장의 차이를 비교한다. 첫 장과 마지막 장에는 같은 전후 비교 화면을 배치했다.

색상은 프로젝트 app.js의 애쉬 브라운과 로즈 브라운, color-palettes.js의 허니 블론드다. photo-engine.js의 실제 렌더러에 같은 사진, 헤어 강도 90을 사용했다. 설치 안내는 [화색 Android 등록정보](https://play.google.com/store/apps/details?id=app.hwasaek.android)를 기준으로 작성했다.

## 다시 만들기

프로젝트에 있는 이 폴더에서 실행한다. Node.js, Chrome, FFmpeg, 맑은 고딕이 있는 Windows 기준이다. 캡처가 이미 있으면 두 번째 명령은 생략한다.

```
npm ci --prefix engine
node engine/capture.mjs
node engine/render.mjs --html motion.html --config motion.json --out out/Hwasaek-15s.mp4 --workers 4 --preset fast --crf 16
```
