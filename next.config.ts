import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  compress: false, // shortcut: uncompressed API responses keep the local Vite proxy valid; enable after its header forwarding is fixed.
  turbopack: { root: path.dirname(fileURLToPath(import.meta.url)) },
};
export default nextConfig;
