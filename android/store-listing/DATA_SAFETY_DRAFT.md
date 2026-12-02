# 화색 Play 데이터 보안 입력 초안

검토일: 2026-12-02. 대상: 현재 `app.hwasaek.android`, Mobile Ads **legacy `play-services-ads:25.5.0`**, UMP `4.0.0`. 앱 수정·콘솔 조작 없이 공식 Google 문서와 코드를 대조했다. 실제 SDK 패킷·AdMob 콘솔·Vercel 로그 설정은 확인하지 않았다. 따라서 미확인 항목을 사실처럼 제출하지 않는다.

## 지금 입력 가능한 핵심 초안

- 개인정보 수집/공유 여부: **예**. 광고 SDK를 포함하므로 “수집 없음”이 아니다.
- 수집·공유 유형: **대략적인 위치, 앱 상호작용, 비정상 종료 로그, 진단, 기기 또는 기타 ID**를 포함하는 초안이다. “진단”은 SDK 시작 시간·멈춤·에너지 사용 등이며, 현재 Console의 번역된 항목명을 대조한다.
- 사진: **기기에서만 처리하므로 수집/공유 신고에서 제외**하는 초안이다. 기기 접근 권한과 원격 수집은 서로 다르다.
- 일반 광고 SDK 데이터: 아래 사전 로딩 구조 때문에 현재는 **필수 수집**, **일시 처리 아님**을 기준으로 검토한다. 광고가 없는 사용자의 무료 저장은 수집에 대한 전 세계 공통 옵트아웃이 아니다.
- 앱 계정 생성: **없음**. Google Play/기기 Google 계정은 화색 자체 계정 생성 기능이 아니다.
- 삭제 요청 수단: 정책의 이메일 요청 경로가 실제 운영된다면 **예**에 부합하는 근거가 있다. 광고 SDK 전체 데이터가 앱 삭제나 동의 철회로 즉시 삭제된다고 약속하지 않는다.
- 독립 보안 심사: 그러한 심사를 받은 증거가 없으므로 **아니요**.

이는 Google Play 신고 초안이며 GDPR 적합성 판정이 아니다. 관련 법률 검토는 [GDPR_REVIEW.md](GDPR_REVIEW.md)를 참고한다.

## SDK 자료와 항목 대응

Google의 legacy Mobile Ads 공개 문서는 IP, 제품 상호작용, 진단, 기기·계정 식별자를 기본 수집·공유 대상으로 설명하고 목적을 광고·분석·부정 사용 방지로 제시한다. TLS 전송도 명시한다. Android 광고 ID만 삭제해도 app set ID 등 다른 식별자까지 없어지는 것은 아니다. [공식 SDK 데이터 공개](https://developers.google.com/admob/android/privacy/play-data-disclosure)

| Play 항목 | 공식 SDK의 대응 데이터 | 수집 | 공유 초안 | 목적 초안 |
|---|---|---|---|---|
| 위치 → 대략적인 위치 | IP로 추정하는 일반적인 기기 위치 | 예 | 예 | 광고 또는 마케팅, 분석, 사기 예방·보안·규정 준수 |
| 앱 활동 → 앱 상호작용 | 실행, 탭, 동영상 시청 등 | 예 | 예 | 위와 동일 |
| 앱 정보 및 성능 → 비정상 종료 로그 | SDK·앱 crash logs | 예 | 예 | 위와 동일 |
| 앱 정보 및 성능 → 진단 | 앱 실행 시간, 멈춤 비율, 에너지 사용 등 | 예 | 예 | 위와 동일 |
| 기기 또는 기타 ID | 광고 ID, app set ID, 해당 시 기기 로그인 계정 관련 식별자 | 예 | 예 | 위와 동일 |

목적 열은 Google이 묶어서 공개한 SDK 목적에 따른 초안이다. Google은 데이터별·설정별 상세 목적 매트릭스를 해당 문서에 제공하지 않으므로 개별 요청에서 어떤 목적이 실제 적용되는지 계측한 결과로 표현하지 않는다. 자체 회원 관리·결제·제품 추천 기능이 있다는 의미의 목적은 임의로 추가하지 않는다.

“정확한 위치”를 수집한다는 근거는 없다. 앱 위치 권한이 없어도 IP 기반 위치는 별도 검토해야 한다. Android 공식 안내도 IP에서 유도한 위치를 위치 항목의 예로 들며, 로그·진단·상호작용을 서로 다른 유형으로 구분한다. [Android: Declare your app’s data use](https://developer.android.com/privacy-and-security/declare-data-use)

## 코드 확인과 필수/선택 판정

| 위치 | 직접 확인 |
|---|---|
| `android/app/build.gradle:76–77` | 위 두 SDK 버전 사용. Next-Gen 전용 위치 수집 안내를 이 앱에 그대로 적용하지 않는다. |
| `native-app.js:22–27` | 앱 시작·첫 온보딩 종료 후 `prepareAds` 자동 요청. 저장 버튼을 누르기 전에 광고 준비가 가능하다. |
| `MainActivity.java:301–343` | UMP 갱신/필요 폼 → `canRequestAds()` → MobileAds 초기화 → RewardedAd 로딩. 지역별 동의 처리와 SDK 요청 가능 여부 게이트가 있다. |
| `MainActivity.java:285–289` | 광고 실패·없음 시 무료 저장. 중도 종료와는 다르다. |
| `MainActivity.java:164–180` | 실행·복귀 시 Vercel 버전 JSON HTTPS 요청. 사진이나 사용자 이메일 본문은 없다. |
| release manifest merger report | INTERNET/NETWORK_STATE와 광고 SDK가 병합한 AD_ID 권한 등이 있다. COARSE/FINE_LOCATION 권한은 확인되지 않았다. 권한만으로 수집 여부를 단정하지 않는다. |

“선택”은 모든 기기·지역 사용자가 해당 데이터 제공/수집을 선택하거나 거부하면서 앱을 사용할 수 있을 때 가능하다. 현재 코드에는 전 세계 공통 광고 데이터 수집 OFF 선택지가 없고 UMP 거부도 모든 데이터를 전혀 보내지 않는다는 보장이 아니다. **저장 행위가 선택이라는 이유로 자동 사전 로딩 데이터까지 선택 수집으로 표시하지 않는다.** 기본 초안은 필수이며, 변경하려면 모든 지역의 수집 선택 경로를 검증해야 한다. [Play 데이터 보안: Data handling](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)

## 공유 예외를 적용할 수 있는가

Google은 AdMob에서 게시자와 Google이 독립적인 개인정보 처리자(controller)라고 설명한다. 단순한 화색의 수탁자라고 간주할 근거가 아니다. [Google: Controller responsibilities](https://support.google.com/admob/answer/7666366?hl=en)

Play의 서비스 제공자 예외는 개발자 지시와 개발자를 위한 처리에 한정된다. SDK가 여러 고객 데이터를 이용해 광고 프로필을 만들면 예외가 아니다. 사용자 동작/명확한 고지와 동의에 따른 공유 예외도 있으나 **저장 동의·UMP 존재만으로 모든 자동 사전 로딩 공유에 예외를 적용하지 않는다.** 현 초안은 공식 SDK 공개에 맞춰 공유 **예**를 유지한다. GDPR의 controller 명칭과 Play의 공유 예외는 각각의 정의에 따라 판단한다. [Play 데이터 보안: Data sharing 및 service providers](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)

## 일시 처리·암호화·삭제

- **일시 처리:** 광고 프로필 등 서버 활용 가능성을 배제할 근거가 없다. 광고 SDK 데이터는 “아니요” 초안이다. 기기 메모리에서만 처리하는 사진은 일시 원격 처리로 신고하는 것이 아니라 애초 원격 수집 범위 밖이다. Play 안내는 원격 일시 처리도 양식에 포함하는 원칙을 제시하며, 메모리에서 실시간 요청 수행에 필요한 기간만 보관하는 경우로 제한한다. [Play 원칙](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)
- **전송 암호화:** Google Mobile Ads는 TLS, 앱 버전 요청은 HTTPS, manifest는 cleartext 금지. 이 범위에서는 “예”를 뒷받침한다. 그러나 전체 앱/SDK 전송에 해당해야 하므로 UMP·활성 광고 공급자도 포함하는 검증을 남긴다. 외부 메일 앱의 SMTP 동작을 화색 HTTPS 구현과 혼동하지 않는다. [SDK 전송 안내](https://developers.google.com/admob/android/privacy/play-data-disclosure)
- **삭제 요청:** `privacy.html:17`은 열람·정정·삭제·처리 정지 요청을 `appleap385@gmail.com`으로 접수한다고 설명한다. 접근 가능한 요청 수단이 실제로 운영되면 Play가 허용하는 이메일 기반 수단에 해당한다고 해석할 수 있다. 다만 광고 식별자 삭제·UMP 동의 철회·앱 삭제는 서버 광고 기록의 전면 삭제를 증명하지 않는다. **90일 자동 삭제를 선택할 근거는 없다.** 일반 삭제 요청 수단과 자체 계정 삭제 요구는 구분한다. [Play: deletion request mechanism](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)

## 문의 이메일을 데이터 유형에 넣을지

앱 정보 모달의 이메일은 일반 텍스트이다. `support.html`, `privacy.html`의 mailto는 외부 메일 앱을 열며, 현재 화색에는 발신자 이메일·본문을 입력받거나 가져오거나 앱 서버로 전송하는 폼/API가 없다. **이 구조만으로 “이메일 주소”와 “이메일 내용”을 화색 앱 수집 유형으로 추가하지 않는 초안**이다.

이는 “문의 메일은 개인정보가 아니다”라는 뜻이 아니다. 운영자가 실제 받은 메일은 정책에 따라 관리해야 한다. Google의 앱 수집 정의(앱에서 기기 밖으로 보내는 데이터)와 실제 코드 흐름을 대조한 **판단**이며, Google이 mailto 문의를 명시적으로 면제한다는 공식 조항을 찾은 것은 아니다. 앱 내 문의 폼, 자동 첨부 진단, 발신자·본문 미리 채움/회수, 화색 제어 WebView 문의 수집이 추가되면 재검토한다. [Play 수집 범위](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en)

## 아직 확정하지 못한 사항

1. **UMP 4.0.0 자체의 상세 데이터 공개:** UMP 연동 문서는 상태 요청·폼·옵션 경로를 설명하지만, 이번 조사에서 해당 버전만의 데이터 유형·보유기간·삭제 매트릭스를 확정할 자료를 찾지 못했다. Mobile Ads 공개 자료가 UMP의 모든 데이터를 완전히 포괄한다고 단정하지 않는다. 지역 판정을 위한 서버 통신, 동의 선택·앱/기기 맥락의 실제 전송과 목적을 SDK Index/공급자 답변 및 계측으로 추가 확인한다. [UMP 공식 연동 문서](https://developers.google.com/admob/android/privacy)
2. **Vercel:** 필수 업데이트 요청의 IP·경로·시간 처리와 로그 보관 설정, IP의 식별·위치 추정 활용을 미확인. IP가 전송됐다는 이유만으로 무조건 위치 수집이라 하지는 않으며 용도별로 분류한다. 광고 때문에 이미 표시하는 대략 위치/식별자 항목이 Vercel의 모든 처리 고지를 대신하지는 않는다.
3. **기기 로그인 계정 관련 식별자:** 공식 SDK 문구는 해당 시 수집 가능이라고 설명한다. 앱 자체 로그인은 없지만 SDK가 어떤 계정 기반 식별자를 실제 보내는지는 미확인이다. 별도 개인 사용자 ID 항목 필요 여부를 확정하려면 이 지점도 확인한다.
4. **AdMob 활성화된 기능·미디에이션:** 코드상 별도 어댑터는 찾지 못했지만 콘솔 공급자/옵션 상태는 확인하지 않았다. 추가 SDK나 선택 기능이 활성화되면 초안을 다시 검토한다.

공식 문서의 일반 동작과 현재 앱 코드의 결합에 근거한 초안이다. 모든 수집·공유 없음, 모든 데이터 익명, 전부 일시 처리, 무조건 선택 수집이라는 제출은 현재 증거와 맞지 않는다.
