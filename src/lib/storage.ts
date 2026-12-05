const STORAGE_KEY = 'hushbound:progress:v1';

export interface Progress {
  unlocked: number;
  bestScores: number[];
  sound: boolean;
  reduceMotion: boolean;
}

export const DEFAULT_PROGRESS: Progress = {
  unlocked: 1,
  bestScores: [0, 0, 0, 0],
  sound: true,
  reduceMotion: false,
};

export function loadProgress(): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Progress>;
    return {
      unlocked: Math.max(1, Math.min(3, Number(saved.unlocked) || 1)),
      bestScores: [0, 1, 2, 3].map((index) => Math.max(0, Number(saved.bestScores?.[index]) || 0)),
      sound: typeof saved.sound === 'boolean' ? saved.sound : true,
      reduceMotion: typeof saved.reduceMotion === 'boolean' ? saved.reduceMotion : false,
    };
  } catch {
    return { ...DEFAULT_PROGRESS, bestScores: [...DEFAULT_PROGRESS.bestScores] };
  }
}

export function saveProgress(progress: Progress): Progress {
  const latest = loadProgress();
  const merged: Progress = {
    ...progress,
    unlocked: Math.max(latest.unlocked, progress.unlocked),
    bestScores: progress.bestScores.map((score, index) => Math.max(score, latest.bestScores[index] ?? 0)),
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Private browsing or storage policies should not interrupt a run.
  }
  return merged;
}
