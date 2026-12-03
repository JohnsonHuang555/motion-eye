/** Resolved by next.config.ts (turbopack.resolveAlias): real page in dev / E2E harness builds, stub otherwise. */
declare module '#layout-fixture' {
  import type { ComponentType } from 'react';
  export const LayoutFixture: ComponentType;
}
declare module '#storage-harness' {
  import type { ComponentType } from 'react';
  export const StorageHarness: ComponentType;
}
