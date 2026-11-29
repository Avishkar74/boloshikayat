# Bolo Shikayat app

Expo (SDK 58, React Native, TypeScript) with Expo Router. Android first.

The app uses native modules that Expo Go does not ship (SMS autofill later, audio now), so it always
runs in a **custom development build** (TRD decision 8d).

```sh
cp .env.example .env              # fill in the publishable key from `supabase status`
npx eas-cli@latest build --profile development --platform android   # once; install the APK on the phone
npm start                          # Metro for the dev client
```

Or build locally without an Expo account: `npm run android` (needs the Android SDK and JDK 17+).

### Local builds on Windows

The new-architecture C++ build produces paths longer than Windows' 260-character limit. Once per machine:

1. In an **Administrator** PowerShell:
   `New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force`
2. Install CMake 4.1.2 (its ninja 1.12 supports long paths; the default CMake 3.22.1 does not):
   `sdkmanager "cmake;4.1.2"`
3. Add to `app/android/local.properties` (machine-specific, not committed):
   `cmake.dir=C:/Users/<you>/AppData/Local/Android/Sdk/cmake/4.1.2`

On the emulator, the app reaches your laptop's local Supabase at `http://10.0.2.2:54321`.

- Onboarding is skipped in the MVP; the app signs in an anonymous Supabase user (TRD 13.1).
- UI strings live in `src/i18n/{en,hi}.json`; step codes from `@bolo/shared` render through `steps.*`.
- Design tokens are in `src/theme.ts`.
