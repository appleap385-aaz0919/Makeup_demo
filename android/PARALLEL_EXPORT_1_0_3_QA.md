# 1.0.3(4) 광고 중 이미지 준비

## 동작

저장 확인 후 현재 편집 결과를 RGBA 픽셀로 Android에 한 번 전달합니다. 전용 `exportWorker`에서 PNG를 만드는 동안 광고 로딩·표시가 진행됩니다. 광고 Activity가 WebView를 가려 JavaScript가 일시 정지되어도 PNG 변환은 계속됩니다. 최신 WebView에서는 ArrayBuffer를 사용하며, 이를 지원하지 않는 WebView에서는 같은 픽셀 패킷을 Base64로 전달합니다. PNG를 JavaScript에서 생성하지 않습니다.

준비된 PNG는 메모리에만 보관합니다. 보상 콜백과 광고 닫힘이 모두 확인되거나 광고를 제공할 수 없을 때만 MediaStore에 기록합니다. PNG 준비가 늦으면 완료 후 기록합니다. 중도 종료 시 작업을 취소 상태로 바꾸고 늦게 도착한 준비 결과를 폐기하므로 저장되지 않습니다. PNG 준비 실패 시 오류와 재시도를 제공합니다. 편집 중 다음 광고 사전 로딩과 2.5초 대기 제한은 유지합니다.

확인 후부터 완료까지 버튼은 비활성 상태로 ‘저장 중…’을 표시하고 `aria-busy=true`를 설정합니다. 완료·실패·취소 시 원래 상태로 복원합니다. 한국어·영어·일본어·중국어 간체·스페인어 문구를 추가했습니다. 사진을 네트워크로 보내지 않습니다. R8 난독화·리소스 축소, 사진 선택·확대 비교 변경은 유지합니다.

## 검증

- `npm.cmd run check`, Node 검사 22개, Android QA 단위 검사 10개가 통과했습니다. 신규 브리지 검사는 바이너리/문자 전송 패킷과 완료 응답까지 대기, 확인 취소 시 이미지 미전송을 확인합니다.
- 최적화 QA APK와 AndroidTest APK를 빌드했습니다. `npm.cmd run verify:ui`도 통과했습니다. 웹 PNG 저장·확대·모바일/태블릿 배치·오류 복구를 포함하며, 오류 복구 검사 일부는 모델 결과를 주입합니다.
- API 35 Android 에뮬레이터에서 아래 5개 시나리오가 한 실행에서 모두 통과했습니다. `OK (5 tests)`, 423.726초입니다.
  - 실제 Android PNG 인코더의 빨강·초록·파랑·투명 픽셀 확인.
  - 실제 2.5초 광고 대기 제한 후 무료 저장. 이 실행의 요청부터 갤러리 기록까지 4523ms.
  - 실제 샘플 모델 분석, 온보딩 중 분석, 저장 확인/취소 반복, 화면 크기 변경, 캡처 차단, Google 공식 테스트 광고 완료 후 1장 저장 및 다음 광고 자동 캐시.
  - 별도 실패 fixture를 통한 광고 없음·불러오기/표시 실패·시간 초과·중도 종료·재시도·늦은 콜백 검사.
  - 지연된 이미지 준비 중 ‘저장 중…’과 비활성/aria-busy 표시, 취소 후 늦은 준비 결과의 미저장, 구형 WebView용 문자 전송 강제 경로, PNG 준비 오류 시 미저장.
- 실제 Google 테스트 광고 위에 있는 동안 PNG가 준비됐고, 광고 닫기 전 갤러리 이미지 수는 늘지 않았습니다. PNG는 닫힘보다 19301ms 먼저 준비됐습니다. 닫힘에서 갤러리 쓰기 완료까지 2537ms였으며, 이 값은 해당 에뮬레이터의 측정값입니다. 실제 휴대전화·저장 장치의 속도 보장이 아닙니다.
- `android-saving.png`를 직접 확인했습니다. 저장 버튼의 ‘저장 중…’과 비활성 스타일이 보입니다. 화면 증거는 테스트 코드에서만 일시적으로 FLAG_SECURE를 해제하여 수집하며 앱의 캡처 차단은 유지합니다.

명령: `adb -e shell am instrument -w -e liveAd true -e class 'app.hwasaek.android.AndroidFlowsTest#rgbaEncodingPreservesColorChannels,app.hwasaek.android.AndroidFlowsTest#savingLabelCancellationLatePreparationAndTextBridge,app.hwasaek.android.AndroidFlowsTest#pendingAdStopsWaitingBeforeImageEncoding,app.hwasaek.android.AndroidFlowsTest#unavailableAdSavesButViewerCancellationRequiresRetry,app.hwasaek.android.AndroidFlowsTest#realModelOnboardingCancelAndCompletedRewardSave' app.hwasaek.android.test/androidx.test.runner.AndroidJUnitRunner`

로그: `screenshots/release-1.0.3/{build.txt,web-ui.txt,android-flows.txt,runtime-timing.txt}`. 화면: `screenshots/release-1.0.3/android/qa/`.

## 배포 파일과 범위

`screenshots/apk/hwasaek-1.0.3-test.apk`는 공식 Google 테스트 광고를 사용하는 최적화 QA 빌드이며 APK v2 서명을 확인했습니다. SHA-256: `EA75259499FFF11275858CEBA820BD21CC9F9150A1FDB1DCEDA249F2B50216B9`.

SM-F700N 실기기의 이번 변경과 구형 WebView 자체는 미검증이며, 문자 호환 경로는 현재 에뮬레이터에서 강제로 검증했습니다. 사진 선택 코드는 변경하지 않았고 이전 버전 사진 선택 회귀 시나리오를 재실행하지 않았습니다. 지역별 실제 동의 양식, 운영 광고, 전체 5개 언어 UI 재검증은 하지 않았습니다. 이번 실행은 서명된 운영 Release 빌드가 아닌 난독화 QA 빌드 검증입니다. Play 업로드·웹 운영 배포·강제 업데이트 기준은 변경하지 않았습니다.

지정된 비공개 백업에 APK·QA 매핑·검증 기록을 보관합니다. 기존 키·설정 7개의 체크섬은 모두 일치했습니다. APK에 사용자 사진 fixture가 포함되지 않는지도 확인합니다.
