'use client';
/**
 * "Quit this run?" — fairness: a formal run is NOT paused while this is open. The target keeps moving
 * (behind the scrim) and the answer deadline keeps running; the dialog cannot be used to re-watch a
 * target or extend the answer window. Answer shortcuts are disabled while it is open.
 */
import { useI18n } from '@/i18n/i18n-provider';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';

export function ExitDialog({
  open,
  onStay,
  onQuit,
}: {
  open: boolean;
  onStay: () => void;
  onQuit: () => void;
}) {
  const { t } = useI18n();
  return (
    <Dialog
      open={open}
      title={t('exit.title')}
      icon="exit"
      tone="warn"
      onClose={onStay}
      testId="exit-dialog"
      actions={
        <>
          <Button variant="danger" onClick={onQuit} data-testid="exit-confirm">
            {t('exit.quit')}
          </Button>
          <Button onClick={onStay} data-autofocus data-testid="exit-stay">
            {t('exit.stay')}
          </Button>
        </>
      }
    >
      <p>{t('exit.body')}</p>
    </Dialog>
  );
}
