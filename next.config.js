/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  eslint: {
    // No ESLint config is set up for this simple project; skip lint-as-build-gate.
    ignoreDuringBuilds: true,
  },
};

module.exports = nextConfig;
