'use client';
import { useI18n } from '@/i18n/i18n-provider';
import { Badge } from './badge';

/** Marks a feature that is shown as an entry point only — it cannot be started. */
export function ComingSoon({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <Badge tone="soon" className={className}>
      <span data-testid="coming-soon">{t('common.comingSoon')}</span>
    </Badge>
  );
}
