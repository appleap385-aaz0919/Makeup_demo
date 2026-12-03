# 1.0.4(5) 축소 비교 배경 수정

## 원인과 변경

원본 사진과 메이크업 캔버스는 확대 비율에 따라 축소되지만, 원본 비교 컨테이너는 원래 프레임 크기를 유지합니다. 컨테이너에 일반 편집 화면용 회색 배경이 남아 사진 밖으로 보였습니다. `#photo-dialog .comparison-original`에만 `background:transparent`를 추가했습니다. 일반 편집 화면에는 적용하지 않습니다. 비교선과 원본 클립의 전체 높이, 제스처·렌더러·내보내기·광고 코드는 변경하지 않았습니다.

## 실행 검증

- 먼저 회귀 검사를 추가하고 수정 전 코드로 실행했습니다. 50%에서 비교 레이어 왼쪽 픽셀이 `[234,232,231,255]`, 레이어를 숨겼을 때 배경은 `[250,249,247,255]`로 달라 실패했습니다. 로그: `screenshots/release-1.0.4/before-fix.txt`.
- 수정 후 `npm.cmd run check`, Node 검사 22개, `npm.cmd run verify:ui`가 통과했습니다. 50%·75%에서 비교 레이어 표시/숨김 전후 사진 밖 네 곳의 실제 스크린샷 픽셀이 일치합니다. 원본 보기로 전환해도 동일합니다. 이 검사는 PC·모바일 화면, 실제 샘플과 후반 사진/복구 시나리오에서 실행됩니다. 오류 복구 검사 일부는 모델 결과를 주입하며 실제 기기 검사가 아닙니다.
- 기존 확대 100%·125%·150%·400%, 전체 높이 비교선, 확대 모드 닫기/다시 열기, 편집 상태 보존, 실제 터치 핀치·이동, PNG 저장, 메뉴·모바일/태블릿 배치, 오류 복구 검사도 통과했습니다. `screenshots/mobile-expanded-50.png`, `mobile-expanded-75.png`와 PC 대응 캡처를 생성했고 모바일 50% 캡처를 직접 확인했습니다.
- Release APK·AAB·Release AndroidTest APK 빌드가 통과했습니다. `ProductionSmokeInstrumentation`에는 50%·75% 실제 화면 픽셀, 100%·250%·400% 전체 높이 비교선과 정상 편집 화면 복귀 검사를 추가하여 컴파일했습니다.
- 해당 Android 실행 검사는 수행하지 못했습니다. 에뮬레이터 시작을 포함한 명령이 자동 승인 검토에서 `blocked by policy`로 거부됐으며 상세 사유는 제공되지 않았습니다. 이후 `adb devices`에 연결된 기기가 없어 이번 버전의 Android 실행 증거는 없습니다. 실행하지 않은 검사를 통과로 계산하지 않습니다. 운영 광고 노출도 이번 버전에서 재실행하지 않았습니다.

## 업로드 파일

- `android/app/build/outputs/bundle/release/app-release.aab`: 버전 1.0.4, 코드 5, 패키지 `app.hwasaek.android`.
- bundletool 검증과 JAR 서명 검증을 통과했고 기존 백업의 업로드 인증서와 SHA-256 지문이 일치합니다. AAB 안의 `base/assets/web/photo-view.css`가 브라우저에서 검증한 소스와 일치하며 사용자 사진 fixture는 포함되지 않습니다.
- AAB SHA-256: `71552DFD93C08E1C43FBA830D40FDA4A44A222E753A51CB561E532C600B09C7F`.
- 빌드·검증 로그: `screenshots/release-1.0.4/`.
- AAB와 Release 난독화 매핑, 검증 기록은 지정된 비공개 백업의 `releases/1.0.4-5/`에 보관합니다. Play Console 업로드와 운영 웹 배포는 수행하지 않습니다.
