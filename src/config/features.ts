/**
 * Build-time feature switches.
 * - Debug panel: development only (`next dev`). Never rendered in production builds.
 * - Test harness: lets `/play?level=…&seed=…` start a debug session. Enabled in development,
 *   or in a dedicated E2E build with NEXT_PUBLIC_ENABLE_TEST_HARNESS=true. Harness sessions are
 *   always debug sessions and are never written to records. Do not enable it for real deployments.
 */
export const isDevelopment = process.env.NODE_ENV !== 'production';
export const isDebugPanelEnabled = isDevelopment;
export const isTestHarnessEnabled =
  isDevelopment || process.env.NEXT_PUBLIC_ENABLE_TEST_HARNESS === 'true';
