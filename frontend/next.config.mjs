/** @type {import('next').NextConfig} */

// Safe on every page: blocks other sites from framing this one (clickjacking),
// stops MIME sniffing and keeps full URLs (room codes) out of Referer headers.
// The CSP only sets directives that can't break Monaco, its CDN loader or the
// WebSocket; a full script-src policy would need per-request nonces.
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"
  }
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  }
};

export default nextConfig;
