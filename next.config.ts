import type { NextConfig } from "next";
import { ISOLATED_TOOLS } from "./src/lib/isolated";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // no Next.js "N" badge in the corner while developing (it never shows on the live site); errors still open the
  // full-screen error overlay
  devIndicators: false,
  // The tools that run a big model in the browser (src/lib/isolated.ts) get cross-origin isolation, which lets
  // ONNX Runtime's WebAssembly use several CPU cores (about 3x faster than one). Only these pages: isolation stops
  // cross-origin iframes and popups (reCAPTCHA, Google sign-in) that Zee and Make with Zee will need. "credentialless"
  // keeps cross-origin downloads (the models from Hugging Face) working; browsers that don't know it just stay
  // single-core.
  async headers() {
    const embedder = { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' };
    return [
      // every page: no other site may frame ZipyZee, no content sniffing, and other sites only see the origin
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      ...ISOLATED_TOOLS.map((id) => ({
        source: `/:lang/tools/${id}`,
        headers: [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin' }, embedder],
      })),
      // an isolated page may only start workers that are served with the embedder policy too (segment.worker.ts, and
      // ONNX Runtime's threads from /ort)
      { source: '/_next/static/:path*', headers: [embedder] },
      { source: '/ort/:path*', headers: [embedder] },
    ];
  },
  // AirShare is now ZeeShare: old links (and scanned QR codes) still land in the right place; the query (?join=123456)
  // is passed through and ZeeShare checks the code itself
  async redirects() {
    return [{ source: '/:lang/airshare', destination: '/:lang/zeeshare', permanent: true }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
