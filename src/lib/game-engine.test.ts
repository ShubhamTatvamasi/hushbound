import { describe, expect, it } from 'vitest';
import {
  advanceGame,
  calculateScore,
  createGame,
  ENDLESS_TIME_LIMIT,
  LEVELS,
  MAX_STRIKES,
  pauseGame,
  resumeGame,
  setHolding,
  type GameState,
} from './game-engine';

const steadyRandom = () => 0.5;

function readyToRun(levelIndex = 0): GameState {
  const game = createGame(levelIndex);
  return advanceGame(game, 3.01, steadyRandom);
}

function forcePhase(state: GameState, phase: GameState['phase']): GameState {
  return {
    ...state,
    phase,
    phaseElapsed: 0,
    phaseDuration: 10,
    violationThisWatch: false,
  };
}

describe('game engine', () => {
  it('starts with a countdown and does not consume the path timer', () => {
    const game = createGame();
    const later = advanceGame(game, 1, steadyRandom);

    expect(later.phase).toBe('countdown');
    expect(later.distance).toBe(0);
    expect(later.timeRemaining).toBe(LEVELS[0].timeLimit);
  });

  it('moves only while the player holds during roam or turning', () => {
    const ready = readyToRun();
    const idle = advanceGame(ready, 0.5, steadyRandom);
    const running = advanceGame(setHolding(idle, true), 1, steadyRandom);

    expect(idle.distance).toBe(0);
    expect(running.distance).toBeCloseTo(LEVELS[0].speed, 5);

    const turning = forcePhase(running, 'turning');
    const advanced = advanceGame(turning, 0.2, steadyRandom);
    expect(advanced.distance).toBeGreaterThan(running.distance);

    const stopped = advanceGame(setHolding(advanced, false), 0.5, steadyRandom);
    expect(stopped.distance).toBe(advanced.distance);
  });

  it('cycles through countdown, roam, turning, watch, and back to roam', () => {
    const countdown = createGame();
    const roam = advanceGame(countdown, 3.01, steadyRandom);
    expect(roam.phase).toBe('roam');

    const turning = advanceGame(roam, roam.phaseDuration + 0.01, steadyRandom);
    expect(turning.phase).toBe('turning');

    const watch = advanceGame(turning, LEVELS[0].warningDuration + 0.01, steadyRandom);
    expect(watch.phase).toBe('watch');

    const nextRoam = advanceGame(watch, watch.phaseDuration + 0.01, steadyRandom);
    expect(nextRoam.phase).toBe('roam');
  });

  it('allows a short release grace period when the gaze begins', () => {
    const running = setHolding(forcePhase(readyToRun(), 'watch'), true);
    const withinGrace = advanceGame(running, LEVELS[0].gracePeriod / 2, steadyRandom);
    expect(withinGrace.strikes).toBe(0);

    const released = setHolding(withinGrace, false);
    const later = advanceGame(released, 0.5, steadyRandom);
    expect(later.strikes).toBe(0);
  });

  it('penalizes movement once per watch phase and applies a distance setback', () => {
    const moved = advanceGame(setHolding(readyToRun(), true), 1, steadyRandom);
    const watching = setHolding(forcePhase(moved, 'watch'), true);
    const caught = advanceGame(watching, 0.5, steadyRandom);

    expect(caught.strikes).toBe(1);
    expect(caught.distance).toBeLessThan(moved.distance);

    const stillCaught = advanceGame(caught, 0.5, steadyRandom);
    expect(stillCaught.strikes).toBe(1);
  });

  it('ends the run after all sparks are lost', () => {
    let game = setHolding(readyToRun(), true);

    for (let strike = 0; strike < MAX_STRIKES; strike += 1) {
      game = forcePhase(game, 'watch');
      game = setHolding(game, true);
      game = advanceGame(game, 0.5, steadyRandom);
    }

    expect(game.status).toBe('lost');
    expect(game.endReason).toBe('sparks');
    expect(game.strikes).toBe(MAX_STRIKES);
    expect(game.holding).toBe(false);
  });

  it('ends the run when time expires', () => {
    const game = { ...readyToRun(), timeRemaining: 0.1 };
    const expired = advanceGame(game, 0.2, steadyRandom);

    expect(expired.status).toBe('lost');
    expect(expired.endReason).toBe('time');
    expect(expired.timeRemaining).toBe(0);
  });

  it('wins at the gate and awards completion bonuses', () => {
    const almostThere = {
      ...readyToRun(),
      distance: LEVELS[0].distance - 0.1,
      holding: true,
    };
    const won = advanceGame(almostThere, 0.1, steadyRandom);

    expect(won.status).toBe('won');
    expect(won.endReason).toBe('finished');
    expect(won.distance).toBe(LEVELS[0].distance);
    expect(won.score).toBe(calculateScore(won));
    expect(won.score).toBeGreaterThan(LEVELS[0].distance * 12);
  });

  it('pauses without advancing and always releases input', () => {
    const running = setHolding(readyToRun(), true);
    const paused = pauseGame(running);
    const unchanged = advanceGame(paused, 5, steadyRandom);

    expect(paused.status).toBe('paused');
    expect(paused.holding).toBe(false);
    expect(unchanged).toBe(paused);

    const resumed = resumeGame(paused);
    expect(resumed.status).toBe('playing');
    expect(resumed.holding).toBe(false);
  });

  it('clamps invalid level indexes', () => {
    expect(createGame(-10).levelIndex).toBe(0);
    expect(createGame(99).levelIndex).toBe(LEVELS.length - 1);
  });

  it('starts endless mode on the final path with a 60-second score-attack timer', () => {
    const game = createGame(0, 'endless');

    expect(game.mode).toBe('endless');
    expect(game.levelIndex).toBe(LEVELS.length - 1);
    expect(game.timeRemaining).toBe(ENDLESS_TIME_LIMIT);
  });

  it('keeps endless mode running beyond the journey gate distance', () => {
    const ready = advanceGame(createGame(0, 'endless'), 3.01, steadyRandom);
    const running = setHolding({
      ...ready,
      distance: LEVELS[LEVELS.length - 1].distance + 10,
    }, true);
    const later = advanceGame(running, 0.5, steadyRandom);

    expect(later.status).toBe('playing');
    expect(later.distance).toBeGreaterThan(LEVELS[LEVELS.length - 1].distance + 10);
    expect(later.endReason).toBeNull();
  });

  it('ramps endless speed every 40 metres without exceeding the speed cap', () => {
    const ready = advanceGame(createGame(0, 'endless'), 3.01, steadyRandom);
    const base = setHolding({ ...forcePhase(ready, 'roam'), distance: 0 }, true);
    const baseMoved = advanceGame(base, 0.5, steadyRandom);
    const baseSpeed = baseMoved.distance / 0.5;

    const tier = setHolding({ ...forcePhase(ready, 'roam'), distance: 40 }, true);
    const tierMoved = advanceGame(tier, 0.5, steadyRandom);
    const tierSpeed = (tierMoved.distance - 40) / 0.5;

    expect(tierSpeed).toBeCloseTo(baseSpeed + 0.55, 5);

    const capped = setHolding({ ...forcePhase(ready, 'roam'), distance: 1000 }, true);
    const cappedMoved = advanceGame(capped, 0.5, steadyRandom);
    expect((cappedMoved.distance - 1000) / 0.5).toBeCloseTo(baseSpeed + 4, 5);
  });

  it('ends endless mode on time and keeps the distance score', () => {
    const ready = advanceGame(createGame(0, 'endless'), 3.01, steadyRandom);
    const expired = advanceGame({ ...ready, distance: 143, timeRemaining: 0.05 }, 0.1, steadyRandom);

    expect(expired.status).toBe('lost');
    expect(expired.endReason).toBe('time');
    expect(expired.score).toBe(143 * 12);
  });
});
