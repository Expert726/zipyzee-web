# Deploying the website (Vercel + your domain)

The website is this repo only. Nothing here is copied into the Android app (ZipyZee), and the app's own files are
never changed for the website. The two share one Firebase project (zipyzee-e92f1): the website's `firestore.rules`
holds the app's rules plus the website's, and rules are deployed from here only (step 5).

## 1. Push the code

The repo is `https://github.com/Expert726/zipyzee-web`. Commit and push `main`; Vercel builds every push.
Generated files stay out of git (`.gitignore`): `public/pdfjs`, `ort`, `tesseract`, `mediapipe`, `zxing`,
`libarchive` are copied by `scripts/copy-pdfjs.mjs`, which runs before every build (`prebuild`).

## 2. Create the Vercel project

1. vercel.com → Add New → Project → import `zipyzee-web` from GitHub.
2. Framework: Next.js (found by itself). Build command, output and install: leave the defaults
   (`npm run build`, which runs `prebuild` first).
3. Settings → General → Node.js version: 22.x.
4. Settings → Environment Variables (Production, and Preview if you use preview links):

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://yourdomain.com` (no slash at the end): canonical links and the sitemap |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | the reCAPTCHA Enterprise site key from step 4 (needed for Ask Zee and ZeeMake) |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_APP_ID` | optional: the defaults in `src/config.ts` are already the zipyzee-e92f1 web app |
| `NEXT_PUBLIC_ZEE_MODEL` | optional: another Gemini model |
| `NEXT_PUBLIC_ANDROID_APP_LIVE` | `true` once the Android app is on Google Play (turns on its links); redeploy after changing |

Never set `NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN` on Vercel: it is for your own computer only.

5. Deploy. Every page and tool works on Vercel as-is: the security headers for the photo AI tools
   (`next.config.ts`) and the Web page to PDF route (`src/app/api/page/route.ts`, Node runtime, about 15 s at
   most) need nothing extra.

Plan: Vercel's free Hobby plan is for non-commercial use. Once the site shows ads (see the terms), move to Pro.

## 3. Connect your domain

1. Vercel → the project → Settings → Domains → add `yourdomain.com` and `www.yourdomain.com` (let one redirect to
   the other).
2. At your domain registrar, add the DNS records Vercel shows. They are usually:
   - `yourdomain.com`: an `A` record to `76.76.21.21`
   - `www`: a `CNAME` record to `cname.vercel-dns.com`

   Use exactly what Vercel shows, as it can differ per account.
3. Wait until Vercel shows "Valid configuration". HTTPS is issued by itself.
4. Set `NEXT_PUBLIC_SITE_URL` to the final address and redeploy.

## 4. Firebase console (project zipyzee-e92f1)

1. **Authentication → Settings → Authorized domains:** add `yourdomain.com` and `www.yourdomain.com` (and the
   `….vercel.app` address if you'll sign in on preview links). Without this, Google sign-in (Chats, Delete account,
   the admin page) refuses to open.
2. **App Check → Apps → the web app:** register reCAPTCHA Enterprise with your domain(s), copy the site key into
   `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` (step 2), redeploy.
3. **App Check enforcement:** turn it on for **Firebase AI Logic** only (it protects Ask Zee and ZeeMake). Do **not**
   enforce it for Cloud Firestore: the Android app no longer sends App Check tokens (Zee runs on the phone), so
   enforcing Firestore would break chat and ZeeShare in the app.
4. **AI Logic:** Gemini Developer API enabled (it already is for ZeeMake).

## 5. Firestore rules and auto-delete (from this repo only)

```
firebase deploy --only firestore --project zipyzee-e92f1
```

This deploys `firestore.rules` (the app's chat rules + ZeeShare + account deletion requests + the admin role) and
`firestore.indexes.json` (the auto-delete times: chat messages, ZeeShare rooms / sessions / items). Until it runs,
the database is on Firebase's open test-mode rules. Never deploy rules from the app's folder: it would remove the
website's.

## 6. Google Play (in the Play Console, not in the app)

- Privacy policy URL: `https://yourdomain.com/en/privacy`
- Data safety → Delete account URL: `https://yourdomain.com/en/account/delete`

The app's own privacy policy and terms (in the app, and `hosting/privacy.html` / `terms.html` in the app repo) stay
the app's; the website's pages describe the website.

## 7. Check after the first deploy

- Home, a tool (Merge PDF), Background remover (its AI download starts), Web page to PDF with `https://example.com`.
- `/en/chats`: sign in with Google (fails with "unauthorized domain" until step 4.1).
- `/en/zee`: ask something (fails with "couldn't confirm this website" until step 4.2).
- `/en/privacy`, `/en/terms`, `/en/contact`, `/en/account/delete`, `/ur` (Urdu, right to left).
