# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Google 로그인 개발 빌드

프로젝트 루트의 `.env.local`에 아래 공개 설정을 입력합니다.

```dotenv
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<Google 웹 OAuth 클라이언트 ID>
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=<iOS OAuth 클라이언트 ID>
EXPO_PUBLIC_API_BASE_URL=https://<기기에서 접근 가능한 백엔드 호스트>
DOMEET_ANDROID_PACKAGE=<등록한 Android 패키지 이름>
DOMEET_IOS_BUNDLE_IDENTIFIER=<등록한 iOS 번들 ID>
```

- 웹 OAuth 클라이언트 ID는 서버의 `DOMEET_GOOGLE_CLIENT_ID`와 동일해야 합니다.
- Android OAuth 클라이언트에는 개발 빌드의 패키지 이름과 서명 인증서 SHA-1을 등록합니다. iOS는 iOS OAuth 클라이언트 ID와 번들 ID를 사용하며 앱 설정이 역순 URL 스킴을 등록합니다.
- `8080`에서 HTTP로 실행하는 로컬 서버를 쓸 때는 기기에서 신뢰하는 인증서가 있는 HTTPS 개발 주소를 연결합니다. 환경 변수에는 OAuth 클라이언트 비밀키를 넣지 않습니다.
- Android 로컬 빌드는 `pnpm exec expo run:android`, iOS 로컬 빌드는 macOS에서 `pnpm exec expo run:ios`로 실행합니다. Expo Go에서는 네이티브 Google 인증을 실행할 수 없고, 웹 개발 모드에서는 기존 화면 전환 테스트 메뉴를 사용할 수 있습니다.
- 백엔드 #28과 V6 마이그레이션을 적용한 서버에서 가입을 완료한 Google 계정으로 로그인합니다. `LOGGED_IN` 응답의 Access Token은 앱 메모리에 유지하고, Refresh Token은 Expo SecureStore로 OS 보안 저장소에 저장한 뒤 홈으로 이동합니다. SecureStore를 포함하려면 개발 빌드를 다시 설치합니다.
- `SIGNUP_REQUIRED`를 반환하는 계정은 `nextStep`에 해당하는 가입 화면으로 이동합니다. 웹 개발 모드의 Google 테스트 메뉴에서도 화면 전환을 확인할 수 있습니다.

## Android 본인인증 테스트

- 포트원 SDK가 사용하는 WebView를 포함하도록 `pnpm exec expo run:android`로 Android 개발 빌드를 다시 설치합니다.
- 백엔드는 본인인증 API가 포함된 버전으로 실행하고, V2 KG이니시스 테스트 채널과 가입 토큰 설정을 준비합니다. 포트원 API 비밀키는 백엔드 환경 변수로만 설정합니다.
- Google 로그인과 약관 동의를 마친 뒤 **본인인증 시작**을 눌러 인증창이 열리는지 확인합니다. 닫으면 새 시도를 시작할 수 있고, 서버의 가입 자격 검증을 통과하면 프로필 설정 화면으로 이동합니다.

## 가입 완료 개발 테스트

- 백엔드 #26의 가입 완료 API와 V5 마이그레이션을 적용하고 활성 지역·관심사 데이터를 준비합니다. 목록 조회 API가 제공되기 전까지 아래 두 변수에 백엔드의 활성 항목을 JSON 배열로 설정합니다. `label`은 화면 표시명입니다.
  - `EXPO_PUBLIC_SIGNUP_REGIONS`의 항목 형식은 `{ "value": "<활성 지역 코드>", "label": "<지역명>" }`입니다.
  - `EXPO_PUBLIC_SIGNUP_INTERESTS`의 항목에는 백엔드의 정수 관심사 ID를 `value`에, 관심사명을 `label`에 넣습니다.
- 사진 보관함에서 프로필 사진을 선택할 수 있도록 Expo ImagePicker를 추가했습니다. `pnpm exec expo run:android`로 개발 빌드를 다시 설치합니다.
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
