# Android owner/tester preview

Use Node compatible with the installed Capacitor CLI, Android Studio, its bundled JDK, and the Android SDK requested by the generated Gradle project. From the repository root:

```sh
npm ci
npm test
npm run build
npx cap add android
node --import tsx tools/android_configure.ts
npx cap sync android
npx cap open android
```

Run `cap add` only once. After a web change, use:

```sh
npm run build
node --import tsx tools/android_configure.ts
npx cap sync android
```

Build/run on a physical Android phone or create a debug APK with `cd android && ./gradlew assembleDebug` (Windows: `gradlew.bat assembleDebug`). The output is normally `android/app/build/outputs/apk/debug/app-debug.apk`. Share privately with the four testers; do not use a production signing key for the debug build.

The config uses `dist` with no remote server URL. The native theme helper locks the main activity to landscape and sets the native Android 12+ launch background plus older window/status-bar backgrounds to #0B1725. The app uses light status-bar icons and safe-area styling for edge-to-edge devices (Android 15+ may ignore plugin background and overlay flags). Large-screen Android 16+ devices may override fixed orientation; phone landscape behavior must be checked on device. AppShell owns hardware back: close overlay, return home, then confirm exit; rollover blocks back.

Check offline launch in airplane mode, landscape orientation, splash/status bar, back hierarchy and save slots. Actual APK size and native runtime behavior require building the Android project with its SDK.

References: https://capacitorjs.com/docs/android/configuration and https://capacitorjs.com/docs/apis/status-bar
