# 화색(HWASAEK) 인수인계

## 2026-12-19 · Google Play 프로덕션 액세스 승인 확인

사용자가 공유한 [Play Console 대시보드](https://play.google.com/console/u/0/developers/8954951362422839820/app/4973917221004306981/app-dashboard) 캡처에서 “앱에 Google Play 프로덕션 액세스 권한이 부여되었습니다” 문구를 확인했다. 화색 - 메이크업 미리보기(`app.hwasaek.android`)의 액세스 신청은 완료됐다. 정식 출시 버전 제출이나 공개 게시 여부는 이 화면에서 확인되지 않는다.

**다음 작업은 정식 출시 준비다.** 대시보드의 ‘버전 생성 및 게시 → 할 일 보기’를 펼치고 [Alpha 트랙](https://play.google.com/console/u/0/developers/8954951362422839820/app/4973917221004306981/tracks/4699523356734847913)과 게시 개요에서 실제 게시 버전과 관리형 게시 여부를 확인한다. 프로덕션의 영국 및 EEA 30개국 제외 여부, 스토어 자료, 광고 동의 설정, 출시 후보 검증을 점검한 뒤 사용자와 정식 배포를 진행한다.

12월 17일 비공개 버전 게시, 12명 이상 참여, 14일 이상 테스트 조건 충족을 확인했고 오후 5시 59분(한국 시간)에 신청이 접수됐다. 사용자는 테스트 초기에 한 번 정도 업데이트했다고 기억한다. 개발 버전 수로 실제 배포 횟수를 추정하지 않는다.

## Android 출시 후보

- 12월 3일 [진행 기록](PROJECT_NOTES.txt)상 Alpha 1.0.3(4)는 게시됐고 1.0.4(5)와 EEA 제외 변경은 검토 중이었다. 이후 결과는 미확인이다. RESUME_ANDROID.md와 스토어 문서에는 초기 상태가 남아 있다.
- 현재 소스는 1.0.4(5)다. [검증 기록](android/ZOOM_BACKGROUND_1_0_4_QA.md)에 서명 AAB 경로와 SHA-256이 있다. 축소 비교 배경 수정은 브라우저에서 확인했고 Android 실행 검사는 남았다. 출시 전 실제 설치, 사진 선택, 확대·축소 비교, 저장과 업데이트를 확인한다. 광고 테스트에는 공식 테스트 광고를 사용한다.
- [android-release.json](android-release.json)의 latestVersionCode와 minimumVersionCode는 모두 1이다. 새 버전을 모든 대상 사용자가 Play에서 설치할 수 있는지 확인한 뒤 두 값을 함께 조정한다. 공개 후 AdMob 스토어 연결과 app-ads.txt 인증도 확인한다.

## 웹과 앱인토스

- [웹](https://hwasaek.vercel.app/)과 Android, 토스가 사진 편집기를 공유한다. 사진은 기기에서 분석한다. 웹은 main 푸시 시 Vercel 자동 배포로 설정했다.
- 토스 0.1.2까지 GitHub main에 반영했다(`c50f840`, `07b75ed`). [토스 QA](toss/QA.md)와 [iOS 이슈](toss/IOS_COMPATIBILITY_0_1_1.md)를 참고한다. Chrome에서 실제 모델과 모의 SDK로 검사했다. 최신 번들의 콘솔 업로드 여부를 확인하고 iOS 기본 사진 인식·앨범 권한과 양쪽 OS의 네이티브 저장·광고·캡처 차단은 실기기에서 확인한다.

## 새 환경에서 복구

1. [GitHub 저장소](https://github.com/appleap385-aaz0919/Makeup_demo) main에서 시작한다. 기존 폴더에서는 로컬 변경을 먼저 확인한다. 모델 준비 파일은 `vendor/vision/ready.json`이다.
2. 새 환경에서는 루트에서 `npm.cmd --prefix toss ci`로 토스 의존성을 설치한다. `npm.cmd run check`, `npm.cmd test`, `npm.cmd --prefix toss test`를 실행한다. 12월 17일 구문 검사와 공통 22개, 토스 8개 테스트가 통과했다.
3. [Android 빌드 안내](android/README.md)와 [실행 검사 절차](.agents/skills/run-hwasaek/SKILL.md)를 참고한다. 업로드 키, 서명·광고·SDK 로컬 설정, 환경 파일과 빌드 산출물은 Git으로 복원되지 않는다. PC 초기화 전 별도 보관 여부를 확인한다. 서명에는 비공개 백업의 기존 업로드 키를 사용한다.
4. [토스 빌드 안내](toss/README.md)에 따라 콘솔 앱 이름과 광고 설정을 확인하고 `npm.cmd --prefix toss run build`로 번들을 다시 만든다. [등록 이미지](toss/registration/README.md)는 Git에 있지만 재촬영용 원본은 별도 홈페이지 프로젝트에 있다.
