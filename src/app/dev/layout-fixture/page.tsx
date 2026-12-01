import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { isTestHarnessEnabled } from '@/config/features';
import { LayoutFixture } from '@/features/game/components/layout-fixture';

export const metadata: Metadata = { title: 'Layout fixture', robots: { index: false } };

/** Layout stress fixture — exists only in development / test-harness builds (404 otherwise). */
export default function LayoutFixturePage() {
  if (!isTestHarnessEnabled) notFound();
  return (
    <Suspense>
      <LayoutFixture />
    </Suspense>
  );
}
