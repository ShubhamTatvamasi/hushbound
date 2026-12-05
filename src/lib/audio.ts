export type SoundCue = 'start' | 'roam' | 'turning' | 'watch' | 'strike' | 'win' | 'lose' | 'click';

/** Tiny synthesized cues keep the game self-contained and avoid media downloads. */
export class GameAudio {
  private context: AudioContext | null = null;
  private resumePromise: Promise<void> | null = null;
  enabled = true;

  unlock(): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended' && !this.resumePromise) {
        this.resumePromise = this.context.resume()
          .catch(() => undefined)
          .finally(() => {
            this.resumePromise = null;
          });
      }
      return this.resumePromise ?? Promise.resolve();
    } catch {
      return Promise.resolve();
    }
  }

  play(cue: SoundCue): void {
    if (!this.enabled) return;
    const ready = this.unlock();
    const context = this.context;
    if (!context) return;

    if (context.state === 'running') {
      this.performCue(cue);
    } else {
      void ready.then(() => {
        if (this.enabled && this.context === context && context.state === 'running') this.performCue(cue);
      });
    }
  }

  private performCue(cue: SoundCue): void {
    const context = this.context;
    if (!context) return;

    const patterns: Record<SoundCue, Array<[number, number, number, OscillatorType]>> = {
      click: [[280, 0.035, 0.025, 'sine']],
      start: [[220, 0.12, 0.05, 'sine'], [330, 0.18, 0.04, 'sine']],
      roam: [[392, 0.16, 0.035, 'sine'], [587, 0.25, 0.025, 'sine']],
      turning: [[440, 0.09, 0.04, 'triangle']],
      watch: [[116, 0.22, 0.08, 'sine'], [174, 0.18, 0.025, 'triangle']],
      strike: [[130, 0.32, 0.09, 'sawtooth'], [82, 0.45, 0.06, 'sine']],
      win: [[392, 0.22, 0.045, 'sine'], [494, 0.3, 0.04, 'sine'], [659, 0.5, 0.035, 'sine']],
      lose: [[196, 0.3, 0.04, 'triangle'], [147, 0.45, 0.04, 'sine']],
    };

    let offset = 0;
    for (const [frequency, duration, volume, type] of patterns[cue]) {
      const start = context.currentTime + offset;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (cue === 'strike' || cue === 'lose') {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.7), start + duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
      offset += cue === 'win' ? 0.11 : 0.035;
    }
  }

  destroy(): void {
    if (this.context) void this.context.close();
    this.context = null;
    this.resumePromise = null;
  }
}
