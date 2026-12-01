'use client';
/**
 * Mounted once in the root layout: keeps document attributes in sync with the settings and unlocks the
 * AudioContext on the first user gesture when sound is enabled (autoplay policy).
 */
import { useEffect } from 'react';
import { unlockAudio } from '@/lib/audio';
import { applyToDocument, getSettings, subscribeSettings, useSettings } from './settings-store';

export function SettingsRuntime() {
  useSettings(); // subscribes to data-changed (Reset settings / Clear all)
  useEffect(() => {
    applyToDocument(getSettings());
    const unsubscribe = subscribeSettings(() => applyToDocument(getSettings()));
    const onGesture = () => {
      if (getSettings().soundEnabled) unlockAudio();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture);
    return () => {
      unsubscribe();
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);
  return null;
}
