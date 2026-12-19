/** @type {import('next').NextConfig} */
const apiInternal = process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000';
const aiInternal = process.env.AI_INTERNAL_URL || 'http://127.0.0.1:8000';

const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiInternal}/api/v1/:path*`,
      },
      {
        source: '/ai/:path*',
        destination: `${aiInternal}/:path*`,
      },
    ];
  },
};

export default nextConfig;
