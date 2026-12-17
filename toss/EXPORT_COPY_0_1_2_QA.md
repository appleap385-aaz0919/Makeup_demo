# 토스 0.1.2 저장 안내 문구 및 영향도

## 변경

- 공식 SDK Device.os(getPlatformOS)를 읽어 iOS·Android의 안내 문구를 구분한다. 미확인 OS에는 공통 저장·공유 안내를 표시한다.
- iOS: 공유 화면에서 ‘이미지 저장’을 선택해 사진 앱에 저장한다고 안내한다.
- Android: 사진 저장 뒤 공유 화면이 열리며 공유하지 않을 때 닫아도 된다고 안내한다. 광고 없는 확인 버튼은 ‘사진 저장’이다.
- 광고가 있으면 기존 보상형 광고 안내를 앞에 함께 표시한다.
- 요청 후 토스트에서도 저장 위치를 선택하라는 기존 안내를 제거한다. 실제 저장 완료를 확인했다고 단정하지 않는다.

## 영향도 검토

0.1.1 이후의 기능 변경은 문구 선택과 전달뿐이다. PNG 워커, 사진 입력/권한, 모델 및 마스크, 보상 판단과 광고 사전 로딩, SDK 저장 호출의 인자와 순서, 확인/취소 처리와 DOM value는 유지했다. 루트 웹 및 Android 파일은 변경하지 않았다. 등록 스크린샷도 이번 문구 수정으로 다시 생성하지 않았다.

SDK 3.12.1의 Device.os getter가 getPlatformOS를 호출하고 ios/android를 반환하는 것을 설치된 공식 코드에서 확인했다. 따라서 사용자 에이전트 문자열 추정이나 새 권한 요청을 추가하지 않았다.

## 실행 검증

- npm.cmd test: 8개 통과.
- node scripts/verify-export-copy.mjs: 실제 확인 UI에서 iOS/Android/미확인 OS와 광고 유무, 확인·취소를 검증했다. OS 정보만 개발용 SDK에서 모의했다. iOS·Android 팝업 스크린샷을 직접 확인했다.
- npm.cmd run verify: 실제 얼굴/피부/헤어 모델, 기본·선택 사진, 비교 PNG의 픽셀 차이, 50/250% 확대 비교, 저장 취소, 모의 광고 중도 종료·미제공 무료 저장, 권한 거절·허용, 초기 샘플 실패 후 실제 모델 재시도, 빈 사진 거절, 온보딩·정책·편집 상태 보존, 릴리스의 모의 코드 제외 검사 통과.
- npm.cmd run build: 운영 hwasaek.ait 생성 및 모델·워커 자산 검사 통과.
- git diff --check 통과.

확인한 범위에서 다른 기능에 대한 영향은 발견하지 못했다. 토스 네이티브 저장·광고는 브라우저에서 모의했으며, 이번 버전에서 실기기로 다시 실행한 검사는 아니다. 사용자가 보고한 기기별 저장 순서를 안내에 반영했고 해당 네이티브 동작은 변경하지 않았다.

증거: artifacts/export-copy.json, artifacts/export-copy-ios.png, artifacts/export-copy-android.png, artifacts/verification.json.
