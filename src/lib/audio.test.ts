import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from './audio';

const contexts: Array<{ state: string; resume: () => Promise<void> }> = [];
const started = vi.fn();

class MockAudioContext {
  state = 'suspended';
  currentTime = 0;
  destination = {};

  constructor() {
    contexts.push(this);
  }

  resume = vi.fn(() => new Promise<void>((resolve) => {
    queueMicrotask(() => {
      this.state = 'running';
      resolve();
    });
  }));

  close = vi.fn(async () => {
    this.state = 'closed';
  });

  createOscillator() {
    return {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: started,
      stop: vi.fn(),
    };
  }

  createGain() {
    return {
      gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      connect: vi.fn(),
    };
  }
}

beforeEach(() => {
  contexts.length = 0;
  started.mockClear();
  vi.stubGlobal('AudioContext', MockAudioContext);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('game audio', () => {
  it('plays the first cue after a suspended context finishes resuming', async () => {
    const audio = new GameAudio();
    audio.play('click');

    expect(contexts).toHaveLength(1);
    expect(started).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(started).toHaveBeenCalledTimes(1));
    expect(contexts[0].resume).toHaveBeenCalledTimes(1);
    audio.destroy();
  });

  it('does not create a context while sound is disabled', () => {
    const audio = new GameAudio();
    audio.enabled = false;
    audio.play('start');

    expect(contexts).toHaveLength(0);
    expect(started).not.toHaveBeenCalled();
  });
});
