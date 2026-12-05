import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROGRESS, loadProgress, saveProgress } from './storage';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('progress storage', () => {
  it('does not let stale settings relock paths or reduce best scores', () => {
    store.set('hushbound:progress:v1', JSON.stringify({
      unlocked: 3,
      bestScores: [3200, 4100, 0, 1800],
      sound: true,
      reduceMotion: false,
    }));

    const merged = saveProgress({
      ...DEFAULT_PROGRESS,
      bestScores: [100, 0, 0, 0],
      sound: false,
    });

    expect(merged.unlocked).toBe(3);
    expect(merged.bestScores).toEqual([3200, 4100, 0, 1800]);
    expect(merged.sound).toBe(false);
    expect(loadProgress().bestScores[0]).toBe(3200);
  });

  it('keeps the highest score independently for every mode', () => {
    store.set('hushbound:progress:v1', JSON.stringify({
      unlocked: 2,
      bestScores: [3200, 0, 0, 1800],
    }));

    const merged = saveProgress({
      unlocked: 2,
      bestScores: [3500, 4200, 0, 900],
      sound: true,
      reduceMotion: true,
    });

    expect(merged.bestScores).toEqual([3500, 4200, 0, 1800]);
    expect(merged.reduceMotion).toBe(true);
  });

  it('falls back safely when saved data is malformed', () => {
    store.set('hushbound:progress:v1', '{not-json');
    const progress = loadProgress();

    expect(progress.unlocked).toBe(1);
    expect(progress.bestScores).toEqual([0, 0, 0, 0]);
  });
});
