# TravelConnect

TravelConnect is a React Native mobile application built with Expo, TypeScript, and Supabase.

## Get started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and set your Supabase project URL and publishable (or legacy anon) key.

3. Start the app:

   ```bash
   npx expo start
   ```

## Supabase setup

- Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` in `.env`. These are client-side values; never put a `service_role` key or other secret in an `EXPO_PUBLIC_` variable.
- Enable email/password authentication and email confirmations in Supabase Auth.
- For the six-digit signup flow, update the **Confirm sign up** email template to include `{{ .Token }}`. The app verifies the submitted code as a signup OTP.
- The app stores the authenticated profile in a `profiles` table with `id`, `username`, `display_name`, `bio`, `location`, `avatar`, `interests`, and `updated_at` columns. The table must permit authenticated users to insert/update only their own row. No schema or Row Level Security migration is included because the existing remote database structure has not been verified.
- The app also supports the existing PKCE callback route at `auth/callback`; configure Supabase Auth redirect URLs if using email links.

## Validation

```bash
npx tsc --noEmit
npm run lint
```
