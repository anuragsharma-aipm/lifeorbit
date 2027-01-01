import type { NextConfig } from "next";

// Everything is served from this origin: no analytics, fonts, scripts or images from anywhere else.
// The Content-Security-Policy itself is set in middleware.ts, which gives every page a script nonce.

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        // Only acted on over https, so it is harmless on a local http install.
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      ],
    },
  ],
};

export default config;
