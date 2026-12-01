/**
 * Keyboard event policy for game shortcuts (Phase 2B review P1-01).
 *
 * Game shortcuts must never break native keyboard behaviour:
 * - events already handled (`defaultPrevented`), IME composition, and Ctrl/Meta/Alt combinations
 *   are ignored;
 * - nothing is captured while focus is in an editable element (input, textarea, select,
 *   contenteditable) or while a modal dialog is open;
 * - on interactive elements (buttons, links, …) Enter and Space keep their native activation —
 *   the focused button does its own job (exit opens the dialog, Clear clears, a keypad key types,
 *   Confirm submits once);
 * - digit / Backspace / Delete / 1–4 shortcuts still work while focus sits on a game button, so
 *   players can mix mouse/touch and the physical keyboard;
 * - auto-repeat is ignored (a held key never answers the next question), except Backspace.
 * Callers call preventDefault() only when they actually handled the key.
 */

const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const INTERACTIVE =
  'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"]';

export type ShortcutContext = 'enter' | 'shortcut';

export function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    (target.closest(EDITABLE) !== null || (target as HTMLElement).isContentEditable === true)
  );
}

export function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE) !== null;
}

/** A modal dialog (ours or any other) is open in the document. */
export function isModalOpen(doc: Document = document): boolean {
  return (
    doc.querySelector(
      '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
    ) !== null
  );
}

/**
 * Should a game shortcut look at this event at all?
 * `kind` = 'enter' for submit-type keys (Enter/Space), which must yield to focused controls.
 */
export function mayHandleShortcut(e: KeyboardEvent, kind: ShortcutContext): boolean {
  if (e.defaultPrevented) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.repeat && e.key !== 'Backspace') return false;
  if (isEditableTarget(e.target)) return false;
  if (kind === 'enter' && isInteractiveTarget(e.target)) return false;
  if (isModalOpen()) return false;
  return true;
}
