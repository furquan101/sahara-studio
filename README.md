# Sahara Studio

A voice-first practice app for spoken Levantine Arabic. Pick a scene, such as a
market or a taxi, and talk it through with an AI tutor.

This is the open source version of [saharastudio.cc](https://www.saharastudio.cc).

## What's inside

- Live audio conversations with Gemini Live, straight from the browser
- Practice scenes and tutor prompts (`app/scenarios.ts`, `app/tutor.ts`)
- Suggested replies, translations and a recap after each session (OpenRouter)
- Sign-in, voice credits and rate limits (Supabase, `supabase/migrations`)
- Playwright tests that fake the paid APIs

## Run it locally

You need Node.js 22.13 or newer and a Gemini API key.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Add your keys to `.env.local`. Without Supabase you can still use the local
preview account from the sign-in dialog; it only works on localhost in
development.

## Set up Supabase

1. Create a project and add its URL and publishable key to `.env.local`.
2. Run the files in `supabase/migrations` in order.
3. Under Auth, turn on Email sign-in and add
   `http://localhost:3000/auth/callback` to the redirect URLs, plus the same
   path on your live domain.
4. Optional: paste `supabase/templates` into the Auth email templates, and turn
   on the Google provider.

## Deploying

The app runs on Vercel. There, server keys are **not** read from environment
variables: `app/runtime-config.ts` signs in to Google Cloud with Vercel's OIDC
token and reads one Secret Manager secret, a flat JSON object with the keys in
`app/runtime-config-core.ts`. Set the `GCP_*` values and
`RUNTIME_CONFIG_SECRET`. If you'd rather use plain environment variables,
make `getRuntimeConfig()` return `configFromEnv(process.env)`.

Before you go live, replace the example text in `app/privacy/page.tsx`.

## Checks

```bash
npm run lint
npx tsc --noEmit -p .
npm run test:e2e
```

## Licence

The code is [MIT](LICENSE). The Sahara Studio name and logo aren't included, so
please use your own if you launch a version. Ambient audio is CC0
([details](public/audio/LICENSES.md)); other third-party material is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Scene pictures, videos and
tutor voices are included only so the demo works. They are not covered by the
MIT licence, so replace them with your own if you launch a version.

Left out of this version: the grammar lessons, which are based on Dania
Shaikha's [Filblad](https://filblad.com) workbook, and the recorded demo session.
