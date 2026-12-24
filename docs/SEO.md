# ZipyZee search plan

Written 2026-12-25. Search words below are informed guesses, not measured: check them against Search Console once it
has a few weeks of data.

## Where to compete

"Merge PDF" and "compress PDF" are held by very large sites. A new site will not rank there soon. Start where the
competition is weaker and ZipyZee has something of its own:

| Focus | Example searches | Pages |
| --- | --- | --- |
| Urdu | اردو OCR, تصویر سے متن, image to Urdu text | `/ur/tools/urdu-ocr`, `/en/tools/urdu-ocr` |
| Privacy | merge PDF without uploading, offline PDF compressor | the PDF tool pages |
| Exact need | compress image to 50 KB, passport size photo maker | `compress-image`, `passport-photo` |
| Local use | CV maker Pakistan, resume for first job | `/resume` |
| Broad (later) | merge PDF, PDF to Word, remove background | the tool pages |

## What the site does now

- A search title and description on every working tool page, in English and Urdu. The 13 most searched tools have
  hand-written ones (`src/seo/toolContent.ts`), with "How to use" and questions on the page.
- "Related tools" links between tool pages.
- Structured data: the site and organisation on Home; the app and breadcrumb on each tool.
- Sitemap with both languages; canonical and hreflang links; tools not on the web yet are `noindex`.

## To do after deploying (owner)

1. **Google Search Console**: add `zipyzee.com` as a domain property, submit `https://www.zipyzee.com/sitemap.xml`,
   then "Request indexing" for Home, `/ur`, and the 13 main tool pages.
2. **Bing Webmaster Tools**: import from Search Console.
3. **Links from other sites** (the thing on-page work cannot replace): list ZipyZee on AlternativeTo and Product Hunt,
   link it from your social profiles and the Play Store listings, and share the Urdu tools with Urdu-speaking students
   and teachers. Do not buy links.
4. Check that Vercel has `NEXT_PUBLIC_SITE_URL=https://www.zipyzee.com`.

## Every month

In Search Console, Performance:

- Pages shown often but rarely clicked: rewrite the title and description.
- Searches at positions 5 to 20: add a useful answer about them to that page.
- A tool that starts getting searches: give it its own text in `toolContent.ts`.

Expect first results in weeks and steady traffic in months. No change guarantees a ranking.

## Android apps (when they are on Google Play)

- Title: name plus the main job, for example "ZipyZee: PDF & Photo Tools".
- Short description (80 characters): the three main jobs and "offline" where it is true.
- Screenshots: one job per picture, with a short caption; add an Urdu listing.
- Link each listing to the website and back (the site switches on with `NEXT_PUBLIC_ANDROID_APP_LIVE`).
