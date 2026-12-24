# Half Clutch for Android

The app shows the same game full screen, without internet. It adds vibration and "keep the screen on", and uses the phone's own voice if a recording cannot be played. It works on Android 7 and newer, on phones and tablets, and asks for no personal permissions.

## Build it

You need Android Studio with the Android SDK. Installing it means accepting Google's SDK licence.

1. In the project folder:
```bash
npm run android
```
2. Open this `android` folder in Android Studio and let it sync. It downloads the build tools the first time.
3. Press Run for a phone, or Build > Generate Signed App Bundle for the Play Store.

Repeat step 1 after every change to the game.

Without Android Studio, use Java 17 and the Android SDK command line tools, set `ANDROID_HOME`, then run this in the `android` folder:

```bash
./gradlew assembleDebug
```

The test app is then in `app/build/outputs/apk/debug/`. It is signed with a test key, so it can be installed on a phone but not uploaded to the Play Store.

## Check on a real phone first

- Voice in English and in Hindi
- Vibration on kerbs and potholes
- The Back button: pauses, goes back, then closes
- A phone call or a locked screen in the middle of a drive
- A cheap phone with 3 to 4 GB memory for 15 minutes, for heat and smoothness

## Before the Play Store

- Make a release key and keep it safe. Put `HC_STORE_FILE`, `HC_STORE_PASSWORD`, `HC_KEY_ALIAS` and `HC_KEY_PASSWORD` in `~/.gradle/gradle.properties`. Never put them in this folder.
- The car is styled after a Kia Sonet. Get Kia's permission or use a neutral name before a public release.
- Raise the version in `package.json`. The Android version follows by itself.
