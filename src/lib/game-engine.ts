export type GamePhase = 'countdown' | 'roam' | 'turning' | 'watch';
export type GameStatus = 'playing' | 'paused' | 'won' | 'lost';
export type GameMode = 'journey' | 'endless';
export type EndReason = 'finished' | 'time' | 'sparks' | null;

export interface Level {
  id: number;
  name: string;
  shortName: string;
  description: string;
  distance: number;
  timeLimit: number;
  speed: number;
  roamRange: readonly [number, number];
  watchRange: readonly [number, number];
  warningDuration: number;
  gracePeriod: number;
}

export interface GameState {
  levelIndex: number;
  mode: GameMode;
  status: GameStatus;
  phase: GamePhase;
  phaseElapsed: number;
  phaseDuration: number;
  distance: number;
  timeRemaining: number;
  strikes: number;
  holding: boolean;
  violationThisWatch: boolean;
  score: number;
  endReason: EndReason;
}

export const LEVELS: readonly Level[] = [
  {
    id: 1,
    name: 'Whispering Fields',
    shortName: 'Fields',
    description: 'Find your rhythm beneath the first moon.',
    distance: 80,
    timeLimit: 48,
    speed: 7.6,
    roamRange: [2.8, 4.6],
    watchRange: [1.7, 2.8],
    warningDuration: 0.7,
    gracePeriod: 0.22,
  },
  {
    id: 2,
    name: 'Echoing Ruins',
    shortName: 'Ruins',
    description: 'Quicker turns. Fewer certainties.',
    distance: 100,
    timeLimit: 50,
    speed: 8.4,
    roamRange: [2.1, 3.8],
    watchRange: [1.9, 3.2],
    warningDuration: 0.52,
    gracePeriod: 0.16,
  },
  {
    id: 3,
    name: 'The Moon Gate',
    shortName: 'Moon Gate',
    description: 'One last crossing. Keep your nerve.',
    distance: 120,
    timeLimit: 54,
    speed: 9.1,
    roamRange: [1.55, 3.15],
    watchRange: [2.1, 3.5],
    warningDuration: 0.4,
    gracePeriod: 0.12,
  },
] as const;

export const MAX_STRIKES = 3;
export const ENDLESS_TIME_LIMIT = 60;
const COUNTDOWN_SECONDS = 3;
const STEP_SECONDS = 1 / 60;
const STRIKE_PENALTY_METRES = 4;

function between(range: readonly [number, number], random: number): number {
  return range[0] + (range[1] - range[0]) * random;
}

function durationFor(phase: GamePhase, level: Level, random: number): number {
  switch (phase) {
    case 'countdown':
      return COUNTDOWN_SECONDS;
    case 'roam':
      return between(level.roamRange, random);
    case 'turning':
      return level.warningDuration;
    case 'watch':
      return between(level.watchRange, random);
  }
}

function nextPhase(phase: GamePhase): GamePhase {
  switch (phase) {
    case 'countdown':
    case 'watch':
      return 'roam';
    case 'roam':
      return 'turning';
    case 'turning':
      return 'watch';
  }
}

export function calculateScore(state: GameState): number {
  const distancePoints = Math.floor(state.distance) * 12;
  if (state.status !== 'won') return distancePoints;

  const timeBonus = Math.ceil(state.timeRemaining) * 40;
  const sparkBonus = (MAX_STRIKES - state.strikes) * 350;
  const pathBonus = (state.levelIndex + 1) * 500;
  return distancePoints + timeBonus + sparkBonus + pathBonus;
}

export function createGame(levelIndex = 0, mode: GameMode = 'journey'): GameState {
  const safeLevelIndex = mode === 'endless'
    ? LEVELS.length - 1
    : Math.max(0, Math.min(levelIndex, LEVELS.length - 1));
  const level = LEVELS[safeLevelIndex];

  return {
    levelIndex: safeLevelIndex,
    mode,
    status: 'playing',
    phase: 'countdown',
    phaseElapsed: 0,
    phaseDuration: COUNTDOWN_SECONDS,
    distance: 0,
    timeRemaining: mode === 'endless' ? ENDLESS_TIME_LIMIT : level.timeLimit,
    strikes: 0,
    holding: false,
    violationThisWatch: false,
    score: 0,
    endReason: null,
  };
}

export function setHolding(state: GameState, holding: boolean): GameState {
  if (state.status !== 'playing' || state.holding === holding) return state;
  return { ...state, holding };
}

export function pauseGame(state: GameState): GameState {
  if (state.status !== 'playing') return state;
  return { ...state, status: 'paused', holding: false };
}

export function resumeGame(state: GameState): GameState {
  if (state.status !== 'paused') return state;
  return { ...state, status: 'playing', holding: false };
}

function finish(state: GameState, status: 'won' | 'lost', reason: EndReason): void {
  state.status = status;
  state.endReason = reason;
  state.holding = false;
  state.score = calculateScore(state);
}

function enterPhase(state: GameState, phase: GamePhase, random: number): void {
  const level = LEVELS[state.levelIndex];
  state.phase = phase;
  state.phaseElapsed = 0;
  state.phaseDuration = durationFor(phase, level, random);
  state.violationThisWatch = false;
}

function step(state: GameState, dt: number, random: number): void {
  const level = LEVELS[state.levelIndex];
  state.phaseElapsed += dt;

  if (state.phase !== 'countdown') {
    state.timeRemaining = Math.max(0, state.timeRemaining - dt);
  }

  if (state.holding && (state.phase === 'roam' || state.phase === 'turning')) {
    const speedTier = state.mode === 'endless' ? Math.floor(state.distance / 40) : 0;
    const speed = level.speed + Math.min(4, speedTier * 0.55);
    state.distance = state.mode === 'endless'
      ? state.distance + speed * dt
      : Math.min(level.distance, state.distance + speed * dt);
  }

  if (state.mode === 'journey' && state.distance >= level.distance) {
    finish(state, 'won', 'finished');
    return;
  }

  if (state.timeRemaining <= 0) {
    finish(state, 'lost', 'time');
    return;
  }

  if (
    state.phase === 'watch' &&
    state.holding &&
    !state.violationThisWatch &&
    state.phaseElapsed >= level.gracePeriod
  ) {
    state.violationThisWatch = true;
    state.strikes += 1;
    state.distance = Math.max(0, state.distance - STRIKE_PENALTY_METRES);
    if (state.strikes >= MAX_STRIKES) {
      finish(state, 'lost', 'sparks');
      return;
    }
  }

  if (state.phaseElapsed >= state.phaseDuration) {
    enterPhase(state, nextPhase(state.phase), random);
  }

  state.score = calculateScore(state);
}

/**
 * Advances the authoritative game simulation. Small fixed steps keep collision
 * windows and phase transitions consistent on high- and low-refresh screens.
 */
export function advanceGame(
  current: GameState,
  deltaSeconds: number,
  random: () => number = Math.random,
): GameState {
  if (current.status !== 'playing' || deltaSeconds <= 0) return current;

  const state = { ...current };
  let remaining = deltaSeconds;

  while (remaining > 0 && state.status === 'playing') {
    const dt = Math.min(STEP_SECONDS, remaining);
    step(state, dt, random());
    remaining -= dt;
  }

  return state;
}
