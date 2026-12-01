'use client';
import { useI18n } from '@/i18n/i18n-provider';
import { LoadingState } from '@/ui/loading-state';

export function PlayLoading() {
  const { t } = useI18n();
  return <LoadingState label={t('common.loading')} />;
}
