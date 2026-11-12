import type { NextConfig } from 'next';

// The browser talks only to this origin. /api/* is forwarded to the Python API, so session cookies stay
// same-origin (no CORS, no third-party cookie issues) in development and behind nginx in production.
const API_URL = process.env.API_URL ?? 'http://localhost:8000';

const nextConfig: NextConfig = {
  output: 'standalone',
  distDir: process.env.NEXT_DIST_DIR ?? '.next', // lets an audit build live beside a running dev server
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/v1/:path*` }];
  },
};

export default nextConfig;
