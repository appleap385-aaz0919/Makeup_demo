# Android 1.0.1(2) 검증 기록

2026-12-02 수정본을 빌드하고 Windows PC의 Android 15/API 35 에뮬레이터와 데스크톱 Chrome에서 검증했습니다. Play Console 업로드·배포와 운영 강제 업데이트 정책 변경은 하지 않았습니다.

## 수정 내용

- Release에서 R8 코드 최적화·난독화와 리소스 축소를 켰습니다.
- DEX 합계는 14,222,804바이트에서 4,291,392바이트로 약 69.8% 줄었습니다. APK 전체 크기의 감소율이 아닙니다.
- 간접 의존성으로 포함되던 Fragment 1.1.0을 1.8.9로 올렸습니다. Core 1.17.0의 `WindowCompat.enableEdgeToEdge`를 사용하고 앱의 직접적인 시스템 바 색상 API 호출을 제거했습니다. 기존 inset·밝은 상태 표시줄·캡처 차단은 유지합니다.
- 해시 이름을 `getIdentifier`로 찾는 번역 리소스를 축소 과정에서 유지합니다. 생성기에 한국어 locale도 명시해 전체 lint의 번역 누락 오류를 해결했습니다.
- Debug의 강제 업데이트 fixture는 설치 버전보다 하나 높은 버전을 사용합니다. 새 versionCode에서도 테스트가 구버전 차단을 검증합니다.

## 통과한 검사

| 범위 | 결과와 증거 |
| --- | --- |
| 빌드·서명 | Release APK/AAB 생성, APK v2 서명·AAB 서명 확인. AAB에 난독화 복원 파일 포함. 운영 DEX에 광고 결과 주입용 `qa_no_ad`·`qa_ad_case` 문자열 없음. |
| 정적 검사 | JavaScript 구문 검사, Node 단위 검사 19개, Android 단위 검사 10개 통과. Release lint는 오류 0개·기존 권고 경고 18개. |
| 실제 배포 APK | `ProductionSmokeInstrumentation`에서 실제 번들 모델, 모든 메이크업 영역 설정·렌더링, 전후 비교, 네이티브/WebView 연결, 5개 언어 전환, 저장 취소 시 파일 미생성, 종료 취소, FLAG_SECURE 확인. 운영 광고는 표시하지 않았습니다. |
| Android 회귀 | `AndroidFlowsTest`의 6개 시나리오를 확인했습니다. 밀도 보정 후 실행에서 5개가 통과했고, SDK 위에 나타난 OS 전체 화면 안내를 처리한 뒤 광고 시나리오만 재실행해 77.703초에 통과했습니다. 한 번의 무실패 전체 실행으로 기록하지 않습니다. |
| 실제 광고 | 공식 Google 테스트 광고 사전 로딩, 중복 준비 요청의 캐시 재사용, 완료·닫기 후 MediaStore 사진 1장 증가, 다음 광고 자동 사전 로딩을 확인했습니다. |
| 광고 예외 | 별도 fixture로 광고 없음·요청 실패·표시 실패·시간 초과 시 무료 저장, 중도 닫기 취소·재시청, 편집 상태 유지, 오래된 실패 콜백 무시를 확인했습니다. 실제 SDK 장애를 유발한 검사는 아닙니다. |
| 화면·언어 | 360/440dp 및 태블릿 크기의 편집 상태 유지, 인트로 반복·온보딩 최초 1회, 정보 팝업·저장 버튼 여백을 검사했습니다. 배포 APK의 한국어·영어·일본어·중국어 간체·스페인어 화면을 직접 확인했습니다. |
| 웹 실제 모델 | 서로 다른 인물 2명, 피부·립·눈 화장·눈썹·속눈썹·렌즈·헤어 마스크와 렌더링, 헤어 경계·보호 영역, 전후 비교·확대·PNG 저장, 얼굴 없음/여러 얼굴/작은 얼굴 등을 확인했습니다. 외부 분석 요청과 사진 업로드 없음. |
| 웹 복구 | 오류·손상 파일·이전 분석 취소·일부 기능 제한과 UI 복구 통과. 이 부분은 일부 모델 결과를 주입한 복구 검사입니다. |

로컬 실행 로그·화면은 `screenshots/release-1.0.1/`에 보관합니다. 주요 파일은 `production-test.txt`, `production/`, `android-flows-fullscreen-tip.txt`, `android-live-ad.txt`, `android/`, `web-ui.txt`, `web-real.txt`, `artifact-verification.json`입니다. 앞선 디스크 공간 부족·테스트 런타임 제거·잘못된 화면 밀도·OS 안내에 의한 실패도 별도 로그로 남겼습니다. 테스트 임시 캡처 해제는 instrumentation 안에서만 수행했습니다. 배포 APK의 보호된 캡처가 검은 화면인 것도 직접 확인했습니다.

## 산출물과 복구

- 배포 AAB: `app/build/outputs/bundle/release/app-release.aab`
- 배포 APK: `app/build/outputs/apk/release/app-release.apk`
- 난독화 복원 파일: `app/build/outputs/mapping/release/mapping.txt`
- 롤백 태그: `before-android-optimization-1.0.1`
- 이전 1.0.0(1) AAB와 새 AAB/APK·복원 파일·체크섬은 사용자가 지정한 비공개 키 백업 폴더에도 보관했습니다. 키·설정 백업 7개는 SHA-256으로 확인했습니다. 로컬 SDK 경로의 properties 이스케이프 수정도 백업에 반영했습니다.

`qa`는 공식 테스트 광고와 실패 fixture, instrumentation용 보호 규칙을 사용하는 별도 빌드입니다. 실제 배포 APK 직접 검사는 플랫폼 Instrumentation만 사용하므로 이 보호 규칙 없이 실행합니다. 실행 방법과 메모리가 적은 PC의 조건은 `.agents/skills/run-hwasaek/SKILL.md`에 기록했습니다.

실기기·다른 Android 버전·TalkBack·확대 글자·실제 Play 설치 업데이트는 이번에 검증하지 않았습니다. 지역별 실제 UMP 동의 양식 검증도 별도 과제로 남아 있습니다. Play Console의 최적화 수치와 SDK/화면 경고 해소 여부는 새 AAB 업로드 후 확인해야 합니다. 운영 `android-release.json`은 기존 1을 유지하며, 스토어에서 새 버전을 실제로 받을 수 있음을 확인한 뒤 변경해야 합니다.
