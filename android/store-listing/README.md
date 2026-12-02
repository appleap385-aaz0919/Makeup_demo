# 화색 글로벌 등록정보 초안

`ko-KR`, `en-US`, `ja-JP`, `zh-CN`, `es-ES` 파일에 앱 이름·간단한 설명·자세한 설명을 준비했습니다. 앱 이름은 30자, 간단한 설명은 80자 이내로 검증했습니다. 2026-12-01 Play Console에 화색 앱을 생성했습니다. 아직 검토 제출·공개 출시한 상태는 아닙니다.

- 패키지: `app.hwasaek.android`
- 카테고리 후보: 뷰티
- 연락 이메일: `appleap385@gmail.com`
- Google Play 심사·운영 연락 이메일: `aaz0919@gmail.com`. 사용자에게 공개되는 스토어 문의 이메일과 구분합니다.
- 개인정보 처리방침: `https://hwasaek.vercel.app/privacy.html` (언어별 `?lang=en`, `?lang=ja`, `?lang=zh-CN`, `?lang=es` 지원)
- 문의: `https://hwasaek.vercel.app/support.html`
- 광고 포함: 예. 보상형 이미지 저장 광고를 사용합니다.
- 계정 생성/로그인: 없음.
- 타깃 연령: 만 13세 이상. 사용자 확인 완료.
- 테스트 참여자 관리: `hwasaek-testers@googlegroups.com` 생성 완료. 가입 주소는 https://groups.google.com/g/hwasaek-testers 이며 승인 없이 가입할 수 있습니다. 개발자 계정과 첫 테스터 계정을 포함한 멤버 2명입니다. Alpha 트랙에 Google Groups와 공개 의견 수신 이메일을 입력하고 저장했습니다. 테스터 모집은 아직 진행 중이며, 그룹 멤버 수와 Play 테스트 참여자 수는 다릅니다.
- 배포 범위: 글로벌, **영국만 제외**. EU/EEA는 유지하라는 2026-12-02 사용자 지시입니다. Console에서 전체 국가를 선택한 후 영국 체크 해제까지 화면으로 확인했으나 저장 완료 여부는 아직 확인하지 못했습니다. 공개 출시 국가에도 같은 제외 조건을 별도로 반영해야 합니다.
- 이 앱의 Console에 표시된 공개 출시 조건: 12명 이상의 참여 테스터를 대상으로 14일 이상 비공개 테스트 후 프로덕션 액세스 신청.
- 기기 내 사진 처리와 광고 SDK 데이터 처리는 구분하여 데이터 보안 양식을 작성해야 합니다.

화색 전용 업로드 키는 저장소 밖에 생성했고, 로컬 `android/signing.properties`를 사용해 1.0.0(1) AAB 서명을 완료했습니다. 키와 비밀번호는 Git에 포함하지 않습니다. 개인정보처리방침 URL·로그인 불필요·광고 포함 응답은 Console에 저장했습니다. 남은 항목은 AAB 업로드, 실제 스토어 이미지와 등록정보 저장, 타깃 연령·콘텐츠 등급·데이터 보안 응답 확인, 글로벌 AdMob 동의 메시지 게시·지역별 테스트입니다.

`media/icon.png`은 512×512 앱 아이콘, `media/feature.png`는 1024×500 그래픽 이미지입니다. 언어별 `media/<locale>/editor.png`, `eyes.png`는 실제 Android 앱 캡처입니다. `node scripts/prepare-store-assets.mjs`는 이전 검증에서 수집한 `screenshots/info-footer/android-final/` 캡처로 파일을 재생성합니다. 캡처 원본은 로컬 검증 산출물이므로 Git에 포함하지 않으며, 업로드용 PNG는 이 디렉터리에 보관합니다.

등록 진행 화면: https://play.google.com/console/u/0/developers/8954951362422839820/app/4973917221004306981/app-dashboard

Alpha 트랙: https://play.google.com/console/u/0/developers/8954951362422839820/app/4973917221004306981/tracks/4699523356734847913

예정된 테스트 참여 주소: https://play.google.com/apps/testing/app.hwasaek.android . 아직 테스트 버전을 게시하지 않았으므로 현재 참여·설치가 가능하다고 안내하지 않습니다.

EU/EEA 출시 검토는 [GDPR_REVIEW.md](GDPR_REVIEW.md)에 정리했습니다. 검토에 따라 앱을 수정하거나 해당 국가를 제외하지는 않았습니다. 2026-12-02 Console 자동 조작 중 Chrome 탭 전환과 포커스 문제로 영국 제외 저장·AAB 업로드 단계에서 대기 중입니다. 다른 페이지에서 좌표 클릭을 반복하지 않고 사용자가 Console을 앞으로 가져온 뒤 이어서 진행합니다.

2026-12-01 확인: 로컬 서명 AAB 빌드와 Release lint가 통과했고 `jarsigner -verify`에서 서명을 확인했습니다. Play의 AAB 처리·설치 검증은 아직 수행하지 않았습니다. 백업 폴더에는 키·비밀번호·서명/광고/SDK 경로 설정·공개 인증서·복구 안내와 SHA-256 목록을 저장했습니다. 키 폴더 경로는 비공개 로컬 기록으로 관리합니다.
