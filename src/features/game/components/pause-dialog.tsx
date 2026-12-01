'use client';
/**
 * Practice pause (Phase 2C). The engine has already voided the unsettled question and the renderer
 * cleared the target, so nothing can be re-watched behind this dialog. Resume starts a fresh 3·2·1
 * countdown and a NEW question. Esc resumes.
 */
import type { PauseReason } from '@/features/game/domain/types';
import { useI18n } from '@/i18n/i18n-provider';
import type { MessageKey } from '@/i18n/translate';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';

export function PauseDialog({
  reason,
  onResume,
  onEnd,
}: {
  reason: PauseReason | null;
  onResume: () => void;
  onEnd: () => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog
      open={reason !== null}
      title={t('practice.paused.title')}
      icon="pause"
      tone="primary"
      onClose={onResume}
      testId="pause-dialog"
      actions={
        <>
          <Button variant="secondary" icon="stop" onClick={onEnd} data-testid="pause-end">
            {t('practice.end')}
          </Button>
          <Button icon="play" onClick={onResume} data-autofocus data-testid="pause-resume">
            {t('practice.resume')}
          </Button>
        </>
      }
    >
      {reason && (
        <p data-testid="pause-reason" data-reason={reason}>
          {t(`practice.paused.reason.${reason}` as MessageKey)}
        </p>
      )}
      <p className="text-text-2 mt-2">{t('practice.paused.body')}</p>
    </Dialog>
  );
}
