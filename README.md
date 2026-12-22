# 두밋 모바일

## 개발 환경

Node.js, pnpm과 플랫폼별 네이티브 개발 도구를 준비합니다. Android는 Android Studio 및 Android SDK, iOS는 macOS, Xcode 및 CocoaPods가 필요합니다.

1. `pnpm install --frozen-lockfile`로 의존성을 설치합니다.
2. 아래 Google 로그인 개발 빌드 항목을 참고해 `.env.local`을 준비합니다.
3. 첫 번째 터미널에서 `pnpm start`로 Metro를 실행합니다.
4. iOS를 처음 실행하거나 네이티브 의존성이 바뀌면 macOS에서 `cd ios && pod install`을 실행합니다. macOS·Linux에서 Android 래퍼에 실행 권한이 필요하면 저장소 루트에서 `chmod +x android/gradlew`를 실행합니다.
5. 두 번째 터미널에서 에뮬레이터 또는 기기를 연결하고 저장소 루트에서 `pnpm android` 또는 `pnpm ios`를 실행합니다. Windows PowerShell에서 실행 정책으로 `pnpm.ps1`이 차단되면 `pnpm.cmd`를 사용합니다.
6. 개발 빌드의 실행 메뉴가 열리면 Metro 터미널에서 Android는 `a`, iOS 시뮬레이터는 `i`를 눌러 두밋을 엽니다. 실기기에서는 Metro에 표시된 QR 코드를 스캔합니다.

Android와 iOS 앱의 빌드 및 설치에는 React Native Community CLI를 사용합니다. Expo Router는 Expo CLI의 Metro와 릴리스 번들링을 사용합니다. 웹은 `pnpm web`으로 실행합니다.

스토어 제출용 Android 빌드는 Gradle에서 릴리스 서명을 구성한 후 `android` 디렉터리에서 `bash ./gradlew app:bundleRelease`를 실행합니다. Windows에서는 `.\gradlew.bat app:bundleRelease`를 사용합니다. iOS에서는 CocoaPods 설치 후 Xcode에서 워크스페이스를 열고 Release 서명 설정과 Archive를 사용합니다.

## Android 출시 빌드

Google Play 업로드 키를 안전한 로컬 경로에 보관하고 Gradle 실행 환경에 설정합니다.

| 환경변수 | 용도 |
| --- | --- |
| `DOMEET_ANDROID_UPLOAD_KEYSTORE` | 업로드 키 저장소의 절대 경로 |
| `DOMEET_ANDROID_UPLOAD_STORE_PASSWORD` | 키 저장소 비밀번호 |
| `DOMEET_ANDROID_UPLOAD_KEY_ALIAS` | 업로드 키 별칭 |
| `DOMEET_ANDROID_UPLOAD_KEY_PASSWORD` | 업로드 키 비밀번호 |
| `DOMEET_ANDROID_VERSION_CODE` | 출시 버전 코드, 업데이트마다 증가 |
| `DOMEET_ANDROID_VERSION_NAME` | 사용자에게 표시할 버전명 |

서명 값 네 개를 모두 설정하면 릴리스 변형에 업로드 키가 적용됩니다. 일부만 설정하면 빌드가 실패하며, 모두 생략하면 로컬 검증용 미서명 번들을 만들 수 있습니다. 실제 업로드 키와 비밀번호는 Git에 저장하지 않습니다.

출시 빌드 전에 운영 API의 HTTPS 주소, Google 웹 클라이언트 ID, 카카오 네이티브 앱 키, Firebase 설정, 기기 푸시 활성화, 서버 가입 지역·관심사 마스터 데이터와 고객센터 주소를 준비합니다. Play App Signing 인증서와 로컬 업로드 인증서는 각각 해당 Google OAuth·카카오 설정에 등록합니다. 백엔드는 정식 약관, 운영 포트원 채널, FCM 발송 설정을 준비합니다.

운영 빌드에서는 위 설정과 공개 Expo 환경변수를 Gradle 실행 프로세스의 환경변수로 제공합니다. 사전 검증 명령은 누락된 운영 설정, Firebase 패키지, 업로드 서명 설정, 대상 SDK 36 이상 및 ARM64를 확인합니다. 검증은 자격의 값을 출력하지 않습니다. 개발용 미서명 번들은 기존 app:bundleRelease 명령으로 생성할 수 있습니다.

Windows에서는 CMake·Ninja의 경로 길이 오류를 피할 수 있도록 짧은 로컬 경로에 프로젝트를 배치합니다. PowerShell에서 `android` 디렉터리로 이동한 뒤 실행합니다.

```powershell
.\gradlew.bat :app:verifyProductionRelease
.\gradlew.bat :app:bundleRelease -PdomeetProductionRelease=true
jarsigner -verify app/build/outputs/bundle/release/app-release.aab
```

번들 경로는 `android/app/build/outputs/bundle/release/app-release.aab`입니다. 서명 검증 후 Google Play 내부 테스트 트랙에서 실제 기기 로그인·가입·푸시·채팅을 확인합니다. [Android 앱 서명 공식 문서](https://developer.android.com/studio/publish/app-signing)

## Google 로그인 개발 빌드

프로젝트 루트의 `.env.local`에 아래 공개 설정을 입력합니다.

```dotenv
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<Google 웹 OAuth 클라이언트 ID>
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=<iOS OAuth 클라이언트 ID>
EXPO_PUBLIC_API_BASE_URL=https://<기기에서 접근 가능한 백엔드 호스트>
```

- 웹 OAuth 클라이언트 ID는 서버의 `DOMEET_GOOGLE_CLIENT_ID`와 동일해야 합니다.
- Android OAuth 클라이언트에는 `android/app/build.gradle`의 `applicationId`와 개발 빌드 서명 인증서 SHA-1을 등록합니다. 기존 개발 키를 사용하는 경우 로컬 `android/app/debug.keystore`에 둡니다. 기본 키를 사용한 빌드는 해당 키의 SHA-1을 등록합니다.
- iOS OAuth 클라이언트는 Xcode의 Bundle Identifier와 일치해야 합니다. iOS 클라이언트 ID를 변경할 때는 `.env.local`의 값과 `ios/domeetmobile/Info.plist`의 Google 역순 URL 스킴을 함께 갱신합니다.
- `8080`에서 HTTP로 실행하는 로컬 서버를 쓸 때는 기기에서 신뢰하는 인증서가 있는 HTTPS 개발 주소를 연결합니다. 환경 변수에는 OAuth 클라이언트 비밀키를 넣지 않습니다.
- Android 로컬 빌드는 `pnpm android`, iOS 로컬 빌드는 macOS에서 `pnpm ios`로 실행합니다. Expo Go에서는 네이티브 Google 인증을 실행할 수 없고, 웹 개발 모드에서는 기존 화면 전환 테스트 메뉴를 사용할 수 있습니다.
- 백엔드 #28과 V6 마이그레이션을 적용한 서버에서 가입을 완료한 Google 계정으로 로그인합니다. `LOGGED_IN` 응답의 Access Token은 앱 메모리에 유지하고, Refresh Token은 Expo SecureStore로 OS 보안 저장소에 저장한 뒤 홈으로 이동합니다. SecureStore를 포함하려면 개발 빌드를 다시 설치합니다.
- `SIGNUP_REQUIRED`를 반환하는 계정은 `nextStep`에 해당하는 가입 화면으로 이동합니다. 웹 개발 모드의 Google 테스트 메뉴에서도 화면 전환을 확인할 수 있습니다.

## 계정 연결 문의

공식 두밋 고객센터의 HTTPS 주소가 준비되면 `.env.local` 또는 빌드 환경에 `EXPO_PUBLIC_DOMEET_SUPPORT_URL`을 설정합니다. 로그인 화면의 소셜 계정 복구 안내에 계정 연결 문의 링크가 표시됩니다.

## Android 카카오 로그인 개발 빌드

- 카카오 디벨로퍼스에서 카카오 로그인과 OpenID Connect를 활성화합니다. Android 패키지 `com.teamdomeet.domeet`과 사용하는 개발·릴리스 서명의 키 해시를 등록합니다.
- 프로젝트 루트의 `.env.local`에 공개 네이티브 앱 키 `EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY`를 설정합니다. `pnpm android`는 `.env`와 `.env.local`을 자동으로 읽고 Metro도 로컬 설정을 읽습니다. 키가 변경되면 Android 개발 앱을 다시 설치합니다. CI 또는 직접 Gradle 실행에서는 빌드 환경에 키를 제공합니다.
- 백엔드에는 같은 앱의 네이티브 앱 키를 `DOMEET_KAKAO_CLIENT_ID`에 설정하고 `domeet.auth.social-login-attempts-enabled=true`로 로그인 시도 발급을 활성화합니다. 앱은 기존 `EXPO_PUBLIC_API_BASE_URL`을 사용합니다.
- 기존 계정 로그인, 신규 가입 진입, 인증 취소를 각각 확인합니다. 키 변경 시 개발 앱을 다시 빌드합니다.

## Android 기기 푸시 등록

- Firebase에 Android 패키지 `com.teamdomeet.domeet`을 등록하고 `google-services.json`을 `android/app/`에 둡니다. 이 파일은 Git에서 제외됩니다.
- Metro 또는 번들 빌드 환경에 `EXPO_PUBLIC_ANDROID_PUSH_ENABLED=true`를 설정하고 Android 개발 앱을 다시 설치합니다. 백엔드는 푸시 토큰 API와 Flyway V39가 적용된 버전을 연결합니다.
- 로그인하고 알림함에서 기기 알림을 허용합니다. 앱이 백엔드에 FCM 기기 토큰을 등록합니다. 이후 시스템 설정에서 권한을 끄고 앱으로 돌아오면 등록을 해제합니다.
- 실제 푸시를 수신하려면 백엔드에 FCM 발송 기능과 동일 Firebase 프로젝트의 서버 자격 설정이 필요합니다.

## iOS Apple 로그인 테스트

- Apple Developer에서 `com.teamdomeet.domeet`의 Sign in with Apple capability를 활성화하고 해당 권한이 포함된 프로비저닝 프로파일을 사용합니다. Mac에서 `pnpm install`, `cd ios`, `pod install` 후 Xcode 개발 빌드를 설치합니다.
- 백엔드 Apple 로그인 PR을 연결하고 서버 환경에 `DOMEET_APPLE_CLIENT_ID`(iOS 번들 ID), `DOMEET_APPLE_CLIENT_SECRET`(Apple 서명 JWT), `DOMEET_APPLE_TOKEN_ENCRYPTION_KEY`(별도로 생성한 32바이트 무작위 키의 표준 Base64 값), `domeet.auth.social-login-attempts-enabled=true`를 설정합니다. 비밀 키와 JWT는 서버에만 유지하며 모든 서버 인스턴스가 동일한 암호화 키를 사용합니다.
- iPhone에서 신규 가입, 기존 계정 로그인, 인증 취소, 만료된 로그인 시도를 확인합니다. Android·웹의 Apple 로그인은 별도 로그인 방식 연결이 필요합니다.
- Apple 계정으로 가입한 회원의 탈퇴 요청 후 서버에서 Apple 토큰 폐기가 성공하고 재인증을 통한 신규 가입이 가능한지 확인합니다.
- 관련 SDK: [Expo AppleAuthentication](https://docs.expo.dev/versions/latest/sdk/apple-authentication/).

## Android 본인인증 테스트

- 포트원 SDK가 사용하는 WebView를 포함하도록 `pnpm android`로 Android 개발 빌드를 다시 설치합니다.
- 백엔드는 본인인증 API가 포함된 버전으로 실행하고, V2 KG이니시스 테스트 채널과 가입 토큰 설정을 준비합니다. 포트원 API 비밀키는 백엔드 환경 변수로만 설정합니다.
- Google 로그인과 약관 동의를 마친 뒤 **본인인증 시작**을 눌러 인증창이 열리는지 확인합니다. 닫으면 새 시도를 시작할 수 있고, 서버의 가입 자격 검증을 통과하면 프로필 설정 화면으로 이동합니다.

## 가입 완료 개발 테스트

- 백엔드 #26의 가입 완료 API와 V5 마이그레이션을 적용하고 활성 지역·관심사 데이터를 준비합니다. 가입 및 내 프로필 수정 화면은 `GET /api/v1/users/profile-options`에서 활성 지역·관심사를 조회합니다. 아래 두 변수는 화면 미리보기용으로만 사용합니다. `label`은 화면 표시명입니다.
  - `EXPO_PUBLIC_SIGNUP_REGIONS`의 항목 형식은 `{ "value": "<활성 지역 코드>", "label": "<지역명>" }`입니다.
  - `EXPO_PUBLIC_SIGNUP_INTERESTS`의 항목에는 백엔드의 정수 관심사 ID를 `value`에, 관심사명을 `label`에 넣습니다.
- 사진 보관함에서 프로필 사진을 선택할 수 있도록 Expo ImagePicker를 추가했습니다. `pnpm android`로 개발 빌드를 다시 설치합니다.
- 본인인증 후 사진·프로필을 저장하고 관심사 1~5개를 제출합니다. 프로필 저장 뒤 재로그인했을 때 관심사 단계가 열리는지, 제출 성공 시 가입 완료 안내가 뜨는지 확인합니다.

## Get a fresh project


When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
