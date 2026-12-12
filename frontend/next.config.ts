import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const nextConfig: NextConfig = {
  reactCompiler: true,
  async headers() {
    return [{
      source: '/ipgenz-player.html',
      headers: [{ key: 'Content-Disposition', value: 'attachment; filename="ipgenz-player.html"' }],
    }];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.BACKEND_API_URL || 'http://localhost:3001'}/:path*`,
      },
    ];
  },
};

export default function config(phase: string): NextConfig {
  // Also prepare the decoder when hosting runs "next build" directly.
  if (phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_BUILD) {
    // Self-host the single-thread core for browsers without cross-origin isolation.
    const ffmpeg = join(process.cwd(), "public", "ffmpeg");
    mkdirSync(ffmpeg, { recursive: true });
    cpSync(require.resolve("@ffmpeg/core"), join(ffmpeg, "ffmpeg-core.js"));
    cpSync(require.resolve("@ffmpeg/core/wasm"), join(ffmpeg, "ffmpeg-core.wasm"));
    const source = dirname(require.resolve("@cbingb666/libmedia"));
    const target = join(process.cwd(), "public", "libmedia");
    mkdirSync(target, { recursive: true });
    for (const entry of ["avplayer.js", "wasm", "COPYING.LGPLv3", "THIRD_PARTY_NOTICES.txt"]) {
      cpSync(join(source, entry), join(target, entry), { recursive: true });
    }
  }
  return nextConfig;
}
