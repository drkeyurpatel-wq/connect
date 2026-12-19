/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Lead upload files come in through a server action; the default limit of 1 MB is too small for 5,000 rows.
    serverActions: { allowedOrigins: ['localhost:3000', 'h1connect.vercel.app'], bodySizeLimit: '4mb' },
  },
};

export default nextConfig;
