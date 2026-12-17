# 토스 0.1.1 · iOS 분석 및 사진 선택 / 등록 이미지

사용자가 iOS 27.2.1의 토스에서 인트로 추가 후 기본 사진에 `no-face`가 표시되고, 사진을 선택할 때 권한 오류가 발생한다고 보고했다.

## 확인한 원인과 수정 범위

- 사진 선택은 콘솔용 photos/read 선언만 있었으며 런타임 getPermission/openPermissionDialog 호출이 빠져 있었다. SDK 사진 API를 바로 호출해 NOT_ALLOWED를 받으면 OS 설정으로 잘못 안내했다. 공식 SDK의 권한 확인과 요청을 거친 뒤에만 앨범을 열도록 수정했다. 동의하지 않으면 기존 편집을 유지하며, 사용자가 다시 사진 바꾸기를 누르면 재요청한다. 허용 뒤 네이티브 권한이 바뀌면 한 번만 권한 확인 창과 앨범 호출을 다시 시도한다.
- iOS 실기기의 기본 사진 no-face 원인은 아직 확정하지 못했다. Windows WebKit 27.2에서는 필요한 브라우저 기능이 없어 인트로 유무와 관계없이 unsupported-browser가 반환됐다. 이 결과는 실제 iOS 오류의 재현이나 수정 검증으로 취급하지 않는다. 증거는 artifacts/webkit.json에 있다.
- iOS 호환성 보완으로 토스 버전만 입력 사진을 RGBA ArrayBuffer로 전달하고, 모델에도 명시적인 ImageData를 입력한다. GPU backing을 가진 입력 ImageBitmap을 워커로 전달하지 않는다. 워커에서 분석과 마스크 생성을 수행하는 구조는 유지한다. 일반 웹/Android 파일은 변경하지 않았다.
- 인트로 중 분석은 계속 병렬로 시작한다. 기본 샘플에 한해서 최초 결과가 no-face이면 시작 버튼 이후 한 번 더 실제 모델로 분석한다. 반복 실패하면 다른 사진이 필요하다고 단정하지 않고 샘플 분석 재시도와 사진 선택을 제공한다. 임의 얼굴 좌표나 미리 만든 성공 결과로 대체하지 않는다.

## 검증

- 단위 검사 8개: 최초 권한 요청 순서, 거절 후 선택기 미호출, 사용자가 다시 시도해 허용, 기존 허용 상태에서 재요청 생략, 네이티브 권한 변경 복구와 비권한 오류 전달, 기존 광고·사진 데이터 검사.
- Chrome + 실제 얼굴/피부/헤어 모델로 RGBA 입력, 기본 샘플, 선택 사진, PNG 픽셀 및 비교, 취소, 광고 미제공 무료 저장 등 기존 실행 검사를 수행한다. 토스 SDK는 모의 동작이다.
- 초기 no-face 한 번만 주입한 별도 복구 시나리오에서 시작 버튼 이후 실제 모델 재시도를 검사하며, 실제 빈 사진은 여전히 no-face로 거절하는지 검사한다.
- 등록 이미지는 636×1048 화면을 1배로 캡처했다. 2배 확대 및 팔레트 60% 확장을 제거하고 36%로 맞췄다. 사용자 제공 홈페이지 가상 인물을 사용하며, 앱 자체의 팔레트 스타일은 변경하지 않았다.

## 실기기에서 남은 확인

업데이트된 hwasaek.ait를 콘솔에 다시 올린 뒤 iOS 27.2.1 토스에서 기본 샘플 자동 분석 및 사진 권한 안내/앨범 열기를 확인해야 한다. Windows/Chrome에서 통과했다는 이유로 iOS 실기기 오류가 해결됐다고 확정하지 않는다.

## 근거

- https://developers-apps-in-toss.toss.im/documentation/common/permission
- https://developers-apps-in-toss.toss.im/documentation/common/permission/album
- 설치된 @apps-in-toss/web-framework 3.12.1의 getPermission / openPermissionDialog / Device.getAlbumItems 타입과 구현
- https://developers.google.com/edge/mediapipe/solutions/agents (Web ImageData 입력)
