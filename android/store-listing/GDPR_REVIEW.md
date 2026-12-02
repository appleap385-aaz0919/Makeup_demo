# 화색 Android EU/EEA 출시 개인정보 검토

검토일: 2026-12-02. 대상: `app.hwasaek.android`, 현재 저장소 코드와 정책 문서. 앱·AdMob 콘솔 설정은 변경하지 않았다.

## 결론과 범위

**현재 서비스가 GDPR과 무관하다고 판단할 수 없다. 영국만 제외하더라도 EU/EEA에 서비스를 제공하면 GDPR 검토는 필요하다.** 한국에서 운영하거나 무료 서비스라는 이유로 제외되지 않는다. EU 이용자에게 서비스를 제공하거나 그 행동을 모니터링하는 역외 사업자도 적용 대상이 될 수 있다는 유럽위원회 설명에 따른 판단이다. EU/EEA 국가를 배포 대상으로 유지하고 광고 SDK를 사용하는 화색에는 적용을 전제로 준비하는 것이 합리적이다. 이는 현 구성에 대한 판단이며 법률 적합성 인증은 아니다. [European Commission: Application of the GDPR](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/application-gdpr_en)

영국 제외는 Play 배포 범위를 줄이는 조치이다. 영국 법 적용 여부는 실제 영국 대상 서비스 제공·행동 모니터링 등에 따라 달라진다. 국가 체크 해제만으로 영국 이용자 접근이나 모든 UK GDPR 의무가 기술적으로 사라진다고 단정하지 않는다. [ICO: Who does the UK GDPR apply to?](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/personal-information-what-is-it/who-does-the-uk-gdpr-apply-to)

이 문서는 출시 가능/불가능 판정을 내리지 않는다. 아래에 직접 확인한 구성, 미확인 운영 상태, 추가 법률 판단이 필요한 사항을 구분했다.

## 직접 확인한 데이터 흐름

| 항목 | 코드·문서 근거 | 확인 내용과 한계 |
|---|---|---|
| 사진·얼굴 좌표·머리카락 분석 | `photo-engine.js:18–58`, `photo-worker.js:1–14` | MediaPipe 얼굴 랜드마크와 분할 모델을 CPU/WASM으로 실행하고 Worker와 이미지·마스크를 주고받는다. 검토 경로에 사진을 원격 API로 전송하는 코드가 없다. 전체 SDK 패킷을 계측한 결과는 아니다. |
| Android 편집기·모델 | `MainActivity.java:100–108`, `android/app/build.gradle` | WebViewAssetLoader가 번들 자산을 제공하고, 해당 WebView 요청은 appassets 호스트 외 접근을 막는다. 광고 SDK의 네이티브 네트워크 요청과는 별개이다. |
| 버전 확인 | `MainActivity.java:164–180` | Vercel의 `/android-release.json`에 HTTPS 요청한다. 사진 본문은 보내지 않지만 호스팅 측에서 IP 등 연결 정보를 처리할 수 있다. 실제 로그 보관 설정은 확인하지 않았다. |
| 광고 | `MainActivity.java:301–343`, `android/app/build.gradle` | AdMob 보상형 광고와 UMP SDK가 있다. 사용자가 저장을 누르기 전에도 사전 로딩할 수 있다. 사진의 기기 내 처리와 광고 데이터 전송을 구분해야 한다. |
| 문의·설정 | `privacy.html:10–18`, `locales/legal.js` | 문의 이메일·내용 처리와 언어·온보딩 로컬 저장을 설명한다. 정책은 5개 언어로 제공한다. 번역이 있다는 사실이 각 국가의 고지 요건 충족을 의미하지 않는다. |

Google은 Mobile Ads SDK가 IP, 광고 상호작용, 진단 정보, 기기·계정 식별자를 자동 수집·공유할 수 있다고 공개한다. 따라서 **“사진을 서버로 보내지 않는다”는 설명은 유지할 수 있지만 “어떠한 개인정보도 수집·전송하지 않는다”라고 안내하면 안 된다.** Play 데이터 보안 항목도 SDK를 포함해 작성해야 한다. [Google: Mobile Ads SDK Play data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)

## 얼굴 분석과 민감정보의 구분

GDPR 전문 51, 제4조(14), 제9조는 일반 사진 처리와 고유 식별을 위한 생체정보 처리를 구분한다. 현재 확인한 코드는 화장 위치 계산용 랜드마크이며 사람을 식별·인증하는 비교 기능이 없다. 따라서 얼굴 분석이 있다는 사실만으로 제9조 생체정보 처리라고 단정하지 않는다. 사진의 일반 개인정보 해당 가능성이나 다른 민감정보 추론 가능성까지 없어지는 것은 아니다. [GDPR 원문](https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX%3A32016R0679), [ICO의 생체정보 구분 설명](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-is-special-category-data/)

## 동의 관리: 구현된 것과 남은 확인

Google의 CMP·TCF 요구는 광고 상품 정책이다. GDPR 전체 준수 판정과는 다르다. Google 인증도 모든 개인정보 법규 준수를 보증하지 않는다. EEA·영국 외 스위스도 Google 관련 요구 지역이라는 점에 유의한다. [Google: CMP requirements for publishers](https://support.google.com/admob/answer/13554116?hl=en)

| 구분 | 현 상태 | 남은 확인·개선 |
|---|---|---|
| 광고 전 동의 요청 가능 여부 | `prepareAd()`가 `requestConsentInfoUpdate()` → `loadAndShowConsentFormIfRequired()` → `canRequestAds()` 순서로 진행한다. `initializeAds()`에도 게이트가 있다. | `canRequestAds()`는 개인정보 맞춤 광고에 모두 동의했다는 뜻이 아니다. 동의 선택에 따른 광고 제공 가능 여부를 SDK가 판단하는 값이다. |
| 동의 안내 설정 | UMP 4.0.0 연동 | **AdMob 콘솔의 유럽 규정 메시지 생성·앱 연결·게시 상태는 미확인.** SDK 설치만으로 게시가 완료되지는 않는다. |
| 앱 실행 시 상태 갱신 | 실행 과정에서 광고 준비가 시작될 때 갱신한다. 같은 Activity에서는 `consentChecked`를 재사용한다. | Google 권고인 앱 시작마다 갱신되는지 실제 수명주기 시험이 필요하다. 오류 때 기존 상태를 사용하는 경로도 시험한다. |
| 설정 진입점 | `showInfo():224`에서 REQUIRED인 경우 광고 개인정보 설정을 제공한다. | 지역별 실제 REQUIRED 상태와 접근성 확인이 필요하다. 정책 본문에는 이 진입 경로 설명이 없다. |
| 동의 변경·철회 | `showPrivacyOptions():240–247`에서 UMP 설정 폼을 연다. | 폼 종료 후 기존 `cachedAd`, 진행 중 로딩 세대(`adGeneration`), `consentChecked`를 무효화하거나 다시 준비하는 로직이 없다. 저장 시 `freshAd()`가 기존 광고를 먼저 재사용할 수 있다. **변경 전 선택으로 로드한 광고가 재사용될 가능성이 있어 개선·재현 시험이 필요하다.** 실제 철회 후 부적절한 광고가 노출됐다고 실증한 것은 아니다. |

근거: [Google: Set up UMP SDK](https://developers.google.com/admob/android/privacy), [Google: EEA disclosure and consent revocation](https://developers.google.com/admob/android/privacy/gdpr). Google은 앱 실행 때 상태 갱신, 필요 시 폼 표시, 광고 요청 전 가능 여부 확인, 개인정보 옵션 진입점을 안내한다. 철회를 제공해야 한다고도 설명한다.

## 만 13세 이상 타깃

Play 타깃 연령 13세 이상 설정이 모든 EU 국가에서 독자적인 광고 동의가 가능하다는 뜻은 아니다. 동의를 근거로 하는 아동 대상 온라인 서비스의 기준은 회원국별 13–16세이다. [European Commission: safeguards for children](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data/are-there-any-specific-safeguards-data-about-children_en)

현재 코드 검색에서는 연령 분류, 보호자 승인, UMP `setTagForUnderAgeOfConsent`, Mobile Ads의 해당 연령 제한 처리를 찾지 못했다. UMP의 미성년 태그만으로 광고 SDK에 동일 설정이 전달되는 것은 아니라는 Google 설명도 있다. 설치된 SDK 버전에 맞는 광고 요청 설정을 별도로 검토해야 한다. [Google: Disclose to EEA users](https://developers.google.com/admob/android/privacy/gdpr)

권고: 국가별 연령 동의 기준과 13–15세 사용자 경로를 먼저 설계한다. 연령을 추정해 성인으로 간주하거나 전체 이용자에게 무조건 미성년 태그를 설정하는 방식을 임의로 적용하지 않는다. 개인정보를 최소화한 연령 구간 확인, 해당 사용자 광고 제한/생략 등 대안을 검토한다.

## 정책 문서와 운영 준비의 공백

`privacy.html`에는 기기 내 사진 처리, 광고 SDK 데이터 항목, 문의 이메일, 일반 권리 요청, 사진·설정 삭제 방식이 이미 있다. 다음 항목은 현재 문서·코드만으로 확정할 수 없다.

GDPR 제13조의 고지에는 처리자 신원·연락처, 목적별 법적 근거, 수신자·국외 이전, 보유기간 또는 기준, 관련 권리·철회·감독기관 민원 안내 등이 포함된다. 제27조의 역외 대표자 예외는 비정기성·비대규모 민감처리·저위험 등 조건을 검토해야 한다. 영세·개인 운영이라는 사유만으로 대표자나 모든 의무가 면제되지는 않는다. [GDPR 제13·27조](https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX%3A32016R0679)

| 공백 | 현재 문서/확인 필요 내용 |
|---|---|
| 운영 주체 식별 | “화색 운영팀”과 이메일만 표기한다. 실제 책임 주체가 개인인지 법인인지, 이 명칭으로 신원 고지가 충분한지 검토해야 한다. 사용자의 개인 실명 비공개 희망을 자동 보장할 수 없다. 사업체 명의 등 사실에 맞는 공개 대안을 검토한다. |
| 목적별 근거 | 사진 편집·광고·문의·버전 확인 각각의 적법 근거가 명시돼 있지 않다. 광고 동의를 모든 처리의 근거로 포괄하지 않는다. |
| 철회·권리 안내 | 앱 내 광고 설정 위치, 감독기관 민원, 상황별 이의 제기·이동권 등 고지를 보완할 필요가 있다. 실제 요청 처리 절차와 담당자를 정한다. |
| 보유기간·제공자 역할 | 광고 보관기간·처리지역은 제공자 정책에 따른다고만 설명한다. 실제 Google 계약상 역할, Vercel 로그 설정, 문의 메일 보존 기준, 삭제 수단을 확인해야 한다. 모르는 기간을 임의로 적지 않는다. |
| 국외 이전·계약 | Google·호스팅·메일 제공자와의 실제 계약 및 이전 근거를 확인하지 않았다. SDK 사용만으로 운영자의 모든 계약·고지 의무가 해결된다고 판단하지 않는다. |
| EU 대표자 | 상시 광고 서비스가 “비정기 처리” 예외에 해당한다고 단정하기 어렵다. 실제 제공 규모·빈도·역할을 바탕으로 필요 여부를 검토한다. 대표자와 DPO는 서로 다른 제도이며 일괄적으로 둘 다 필요하다고 결론 내리지 않는다. |
| 전체 네트워크·실환경 | EEA 테스트 기기, 거부/철회/재실행, 요청 패킷, 공급자 실제 설정은 확인하지 않았다. |

## 다음 작업 제안

1. 국가 설정은 사용자 지시대로 영국만 제외하고 EU/EEA는 임의로 제외하지 않는다.
2. AdMob 유럽 규정 메시지 게시 여부, 해당 앱 연결, 공급자 목록을 운영자가 확인한다.
3. 동의 변경 시 광고 캐시·로딩 처리와 미성년 사용자 경로를 설계하고 검증한다. 이번 검토에서는 앱 코드를 수정하지 않았다.
4. 운영 주체와 목적별 처리 근거·계약·보유기간을 확정한 후 5개 언어 정책을 일치시킨다.
5. EEA 동의 승인·거부·재설정·철회·재시작과 광고 제공 불가 시 무료 저장 경로를 실제 단말에서 확인하고, Play 데이터 보안 신고와 맞춘다.

이 절차는 확인된 공백을 해소하기 위한 제안이며, GDPR 대응 완료나 법적 출시 허가를 의미하지 않는다.
