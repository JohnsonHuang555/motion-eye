import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import type { NextConfig } from 'next';

export default function config(phase: string): NextConfig {
  const isDevServer = phase === PHASE_DEVELOPMENT_SERVER;
  // Test harness pages (layout fixture, storage harness) are compiled only into development and
  // dedicated E2E builds (NEXT_PUBLIC_ENABLE_TEST_HARNESS=true). Every other build gets empty stubs,
  // so no harness code is shipped (the pages 404 either way).
  const harnessBuild = isDevServer || process.env.NEXT_PUBLIC_ENABLE_TEST_HARNESS === 'true';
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
        '#layout-fixture': harnessBuild
          ? './src/features/game/components/layout-fixture.tsx'
          : './src/features/game/components/layout-fixture.noop.tsx',
        '#storage-harness': harnessBuild
          ? './src/features/qa/storage-harness.tsx'
          : './src/features/qa/storage-harness.noop.tsx',
      },
    },
  };
}
