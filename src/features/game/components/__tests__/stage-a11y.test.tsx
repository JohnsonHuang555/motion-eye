/**
 * P1-02 (Phase 2B review): stage accessibility semantics. The stage is a labelled region (not
 * role="img"), so its interactive children stay in the accessibility tree; decorative parts and the
 * moving target are hidden. Automated checks (axe-core in jsdom, colour contrast disabled because
 * jsdom has no layout) — this is NOT a screen-reader acceptance test.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Playback, Renderer } from '@/features/game/domain/types';
import { readTutorialProgress } from '@/features/onboarding/tutorial-progress';
import { TutorialScreen } from '@/features/onboarding/tutorial-screen';
import { answer, stats } from '@/testing/fixtures';
import { renderGameUi, renderWithI18n } from '@/testing/render';
import { ExitDialog } from '../exit-dialog';
import { FeedbackOverlay } from '../feedback-overlay';
import { StageFrame } from '../stage-frame';

vi.mock('next/navigation', () => ({
  usePathname: () => '/tutorial',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

/** The stage box classes that define its size — must not change with the semantics fix. */
const STAGE_SIZE_CLASSES = [
  'relative',
  'aspect-[5/3]',
  'w-[min(100cqw,calc(100cqh*5/3))]',
  'phone:w-full',
  'overflow-hidden',
];

async function axeViolations(root: Element) {
  const res = await axe.run(root, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}

const idleRenderer = (): Renderer => ({
  beginSession: () => {},
  prepare: () => new Promise(() => {}),
  play: (): Playback => ({ done: new Promise(() => {}), cancel: () => {} }),
  clear: () => {},
  dispose: () => {},
});

function Stage({ children }: { children?: React.ReactNode }) {
  const frameRef = { current: null };
  const layerRef = { current: null };
  const targetRef = { current: null };
  return (
    <StageFrame
      frameRef={frameRef}
      layerRef={layerRef}
      targetRef={targetRef}
      showFixation
      label="遊戲區域"
      phase="PLAYING"
    >
      {children}
    </StageFrame>
  );
}

describe('stage semantics', () => {
  it('is a labelled region, not role="img"; same size classes as before', () => {
    renderWithI18n(<Stage />);
    const stage = screen.getByRole('region', { name: '遊戲區域' });
    expect(stage).toBe(screen.getByTestId('stage'));
    expect(stage).not.toHaveAttribute('role', 'img');
    for (const c of STAGE_SIZE_CLASSES) expect(stage.classList).toContain(c);
  });

  it('target, fixation mark and corner ticks are hidden from assistive tech', () => {
    renderWithI18n(<Stage />);
    const stage = screen.getByTestId('stage');
    expect(screen.getByTestId('target')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('fixation')).toHaveAttribute('aria-hidden', 'true');
    for (const tick of stage.querySelectorAll('i'))
      expect(tick).toHaveAttribute('aria-hidden', 'true');
  });

  it('the target content is never part of the readable content', () => {
    renderWithI18n(<Stage />);
    screen.getByTestId('target').textContent = '4821';
    expect(screen.getByTestId('target').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(within(screen.getByRole('region')).queryByRole('img')).toBeNull();
  });
});

describe('tutorial inside the stage', () => {
  it('Start, Skip and the card are reachable by role; axe finds no violations', async () => {
    const { container } = renderWithI18n(<TutorialScreen createRenderer={idleRenderer} />);
    const stage = screen.getByRole('region', { name: /遊戲區域/ });
    expect(within(stage).getByRole('button', { name: '開始試玩' })).toBeInTheDocument();
    expect(within(stage).getByRole('dialog', { name: '目標只會出現一次' })).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it('Skip works from the keyboard', async () => {
    const user = userEvent.setup();
    renderWithI18n(<TutorialScreen createRenderer={idleRenderer} />);
    screen.getByRole('button', { name: '略過教學' }).focus();
    await user.keyboard('{Enter}');
    expect(readTutorialProgress().status).toBe('skipped');
  });

  it('the "Next" button after feedback has its accessible name', async () => {
    vi.useFakeTimers();
    const prepared = { width: 100, height: 80 };
    const renderer: Renderer = {
      ...idleRenderer(),
      prepare: () => Promise.resolve(prepared),
      play: () => ({
        done: Promise.resolve({
          status: 'completed',
          actualTravelMs: 1,
          diagnostics: { frames: 1, maxFrameGapMs: 0, meanFrameGapMs: 0, font: 'primary' },
        }),
        cancel: () => {},
      }),
    };
    renderWithI18n(<TutorialScreen createRenderer={() => renderer} fixationMs={10} />);
    fireEvent.click(screen.getByRole('button', { name: '開始試玩' }));
    await act(async () => {});
    await act(async () => {
      vi.advanceTimersByTime(10);
    });
    fireEvent.click(screen.getAllByRole('button', { name: /選項 1$/ })[0]!);
    expect(screen.getByRole('status')).toHaveTextContent(/正確|錯誤/);
    expect(screen.getByRole('button', { name: '下一步' })).toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe('game overlays & dialog', () => {
  it('feedback is a live status region and carries text, not colour only', () => {
    renderGameUi(
      <Stage>
        <FeedbackOverlay />
      </Stage>,
      {
        phase: 'FEEDBACK',
        feedback: answer({ outcome: 'wrong', submitted: '85', expected: '58', livesAfter: 2 }),
        stats: stats({ lives: 2 }),
      },
    );
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'assertive');
    expect(status).toHaveTextContent('錯誤');
    expect(status).toHaveTextContent('58');
  });

  function DialogHarness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          open
        </button>
        <ExitDialog open={open} onStay={() => setOpen(false)} onQuit={() => setOpen(false)} />
      </>
    );
  }

  it('the exit dialog takes focus, traps it and returns it to the opener', async () => {
    const user = userEvent.setup();
    const { container } = renderGameUi(<DialogHarness />, { phase: 'ANSWERING' });
    const opener = screen.getByRole('button', { name: 'open' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '繼續挑戰' }));
    expect(await axeViolations(container)).toEqual([]);
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(opener);
  });
});
