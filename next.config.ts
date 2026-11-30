import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import type { NextConfig } from 'next';

export default function config(phase: string): NextConfig {
  const isDevServer = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    reactStrictMode: true,
    // Docker production images build a self-contained server (NEXT_OUTPUT=standalone).
    ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const } : {}),
    poweredByHeader: false,
    turbopack: {
      // The dev-only debug panel is swapped for an empty component in every non-dev build,
      // so its code is not shipped at all (not merely hidden).
      resolveAlias: {
        '#debug-panel': isDevServer
          ? './src/features/game/components/debug-panel.tsx'
          : './src/features/game/components/debug-panel.noop.tsx',
      },
    },
  };
}
