# 화색 앱인토스

기존 웹·Android와 분리한 토스용 첫 구현입니다. 메이크업 화면·색상표·모델을 공통 소스에서 빌드할 때 복사하며, 토스용으로 수정하는 파일은 이 폴더 안에만 있습니다. 기존 Android의 서명·광고 ID·Play 업데이트 설정을 사용하거나 변경하지 않습니다.

## 실행

이 폴더에서 PowerShell로 실행합니다.

```powershell
npm.cmd ci
npm.cmd run dev
```

브라우저 미리보기: `http://localhost:4174/?preview=1`. 모델과 사진 편집은 실제로 실행하고 토스 사진 선택·광고·저장·캡처 설정만 모의 동작입니다. 화면 아래에 개발 미리보기 표식을 표시하며 실제 갤러리 저장으로 안내하지 않습니다. 일반 주소는 토스 앱이 아니면 실행을 막습니다.

```powershell
npm.cmd test
npm.cmd run build
```

토스 업로드 파일: **`toss/hwasaek.ait`**. `dist/`는 토스용 웹 출력이며 루트의 웹 `dist/`와 별개입니다. SDK는 `@apps-in-toss/web-framework` 3.12.1입니다. AAB/APK가 아닙니다.

## 연결된 기능

- 기존 메이크업 팔레트·얼굴/피부/헤어 분석·원본/전후 비교·사진 확대·실행 취소.
- 토스 SDK 사진 선택: 사진 1장, 최대 폭 1600px, Base64로 받아 기존 분석 파이프라인에서 처리. 취소·권한 거부·읽기 실패 처리.
- 토스 파일 저장 API. 저장 UI가 열렸다는 안내만 제공하며 공유 시트 종료를 갤러리 저장 성공으로 단정하지 않습니다.
- 토스 보상형 광고 사전 로딩, 보상 완료 후 닫힘 확인, 중도 종료 취소, 광고 없음·실패·2.5초 대기 초과 시 무료 저장. 캔버스 PNG는 별도 웹 워커에서 준비합니다. 이미지 준비는 30초 실패 제한이 있으며 토스의 WebView 백그라운드 동작은 실기기 확인이 필요합니다.
- 캡처 차단 요청, 토스 뒤로가기/종료, 안전 영역, 삼성 인터넷 설명을 제외한 2단계 온보딩, 정보 팝업의 언어 선택.
- 토스용 개인정보 처리방침·약관·문의. 서비스 웹/스토어 설치 링크를 넣지 않습니다.

## 콘솔 연결 전 준비

1. 앱인토스 콘솔에 워크스페이스와 화색 앱 정보를 등록합니다. `apps-in-toss.config.ts`의 `appName: 'hwasaek'`은 임시 기본값이며 콘솔에서 확정한 고유 키와 일치시켜야 합니다. 이름·브랜드 로고도 콘솔에 등록해야 합니다.
2. 사진 읽기 권한의 이용 목적을 등록합니다. 캡처 차단, 실제 앨범 선택과 공유/저장 화면을 Android·iOS 토스 앱에서 확인합니다. `hwasaek.ait`를 콘솔 테스트에 업로드하고 제공되는 테스트 링크/QR을 사용합니다. 현재 업로드·출시 요청은 하지 않았습니다.
3. 광고 그룹을 보상형으로 생성한 뒤 `.env.example`을 `.env.local`로 복사하여 `VITE_TOSS_REWARDED_AD_GROUP_ID`를 넣고 다시 빌드합니다. **비워두면 광고 없이 저장**합니다. Android의 `ca-app-pub` 단위는 넣지 않습니다. 모의 광고와 공식 테스트 광고는 구분합니다.
4. 정책상 누적 자연 유입 방문자 500명 이상이 광고 시작 조건입니다. 광고 누적 예상수익 5,000원 도달 후에는 5영업일 안에 사업자·정산 정보 등록/승인을 완료해야 합니다. 운영 전 최신 조건을 다시 확인합니다.
5. 실제 기기에서 모델 준비·PNG 준비 중 UI 반응, 광고 위에서의 워커 동작, 보상/닫힘 이벤트 순서, 다음 광고 사전 로딩, 준비 중 종료, 실제 저장 결과를 검증합니다. 토스 내비게이션·TDS·유저 식별 등 비게임 출시 체크리스트 전체 검수는 별도 진행합니다. 정책 페이지도 최종 운영 설정과 일치하는지 확인합니다.

광고 ID나 앱 등록 정보가 없어도 첫 모델·사진/저장 시험을 위한 번들은 생성할 수 있습니다. 사업자나 계정 정보를 임의로 등록하지 않습니다.

## 검증과 변경 관리

`npm.cmd run verify`는 개발 서버가 실행 중일 때 Chrome에서 검사합니다. `artifacts/`에 증거를 저장합니다. 실제 모델/PNG와 모의 SDK 검사를 구분한 결과는 [QA.md](QA.md)에 있습니다. 실제 토스 앱의 네이티브 동작은 아직 검증하지 않았습니다.

루트 공통 파일이 바뀌면 다시 빌드합니다. `scripts/prepare-shared.mjs`가 토스 변환 지점을 검사하여 예기치 않은 소스 변경 시 빌드를 중단합니다. `.shared/`, 생성된 `index.html`, `dist/`, `.ait`를 직접 편집하지 않습니다. 공통 모델을 저장소에 두고 외부 추론 API를 호출하지 않으며, 모델이 누락되면 외부 CDN으로 대체하지 않고 실패합니다.

## 공식 문서

- [기존 웹 프로젝트 연동](https://developers-apps-in-toss.toss.im/ai-vibe-coding/tutorials/webview)
- [앨범](https://developers-apps-in-toss.toss.im/documentation/common/permission/album)
- [파일 저장](https://developers-apps-in-toss.toss.im/documentation/common/file-storage/file)
- [보상형 광고](https://developers-apps-in-toss.toss.im/documentation/common/monetization/iaa/interstitial-rewarded-ad)
- [광고 운영 조건](https://developers-apps-in-toss.toss.im/guide/monetization/in-app-ad)
- [사업자 등록](https://developers-apps-in-toss.toss.im/guide/operation/register-business)
- [비게임 출시 기준](https://developers-apps-in-toss.toss.im/checklist/app-nongame)
