# Bolo Shikayat app

Expo (SDK 58, React Native, TypeScript) with Expo Router. Android first.

The app uses native modules that Expo Go does not ship (SMS autofill later, audio now), so it always
runs in a **custom development build** (TRD decision 8d).

```sh
cp .env.example .env              # fill in the publishable key from `supabase status`
npx eas-cli@latest build --profile development --platform android   # once; install the APK on the phone
npm start                          # Metro for the dev client
```

Or build locally with Android Studio installed: `npm run android`.

- Onboarding is skipped in the MVP; the app signs in an anonymous Supabase user (TRD 13.1).
- UI strings live in `src/i18n/{en,hi}.json`; step codes from `@bolo/shared` render through `steps.*`.
- Design tokens are in `src/theme.ts`.
