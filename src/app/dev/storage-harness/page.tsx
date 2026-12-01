import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isTestHarnessEnabled } from '@/config/features';
import { StorageHarness } from '@/features/qa/storage-harness';

export const metadata: Metadata = { title: 'Storage harness', robots: { index: false } };

/**
 * Cross-tab storage test harness (Phase 2D-1, TD-01) — exists only in development / test-harness
 * builds (404 otherwise). Never linked from the app; writes only into the test browser context.
 */
export default function StorageHarnessPage() {
  if (!isTestHarnessEnabled) notFound();
  return <StorageHarness />;
}
