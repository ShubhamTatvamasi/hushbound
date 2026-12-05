<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { GameAudio } from '../lib/audio';
  import {
    advanceGame,
    createGame,
    ENDLESS_TIME_LIMIT,
    LEVELS,
    MAX_STRIKES,
    pauseGame,
    resumeGame,
    setHolding,
    type GameMode,
    type GamePhase,
    type GameState,
  } from '../lib/game-engine';
  import { SceneRenderer } from '../lib/scene';
  import { DEFAULT_PROGRESS, loadProgress, saveProgress, type Progress } from '../lib/storage';

  type Modal = 'help' | 'pause' | null;

  const audio = new GameAudio();
  const numberFormatter = new Intl.NumberFormat('en-US');
  const phaseCopy: Record<GamePhase, { title: string; instruction: string; icon: string }> = {
    countdown: { title: 'READY?', instruction: 'The crossing is about to begin', icon: '◌' },
    roam: { title: 'ROAM', instruction: 'Hold to move with the whisper', icon: '↗' },
    turning: { title: 'STEADY', instruction: 'The watcher is turning — release', icon: '!' },
    watch: { title: 'STILL', instruction: 'Let go. Not even a step.', icon: '◉' },
  };

  let canvas: HTMLCanvasElement;
  let startButton: HTMLButtonElement;
  let screen: 'menu' | 'game' = 'menu';
  let selectedLevel = 0;
  let selectedMode: GameMode = 'journey';
  let game: GameState = createGame();
  let modal: Modal = null;
  let progress: Progress = { ...DEFAULT_PROGRESS, bestScores: [...DEFAULT_PROGRESS.bestScores] };
  let systemReducedMotion = false;
  let activePointer: number | null = null;
  let keyboardHolding = false;
  let resultRecorded = false;
  let newBest = false;
  let announcement = 'Welcome to Hushbound';
  let strikeDistanceLabel = '4';

  $: level = LEVELS[game.levelIndex];
  $: isEndless = game.mode === 'endless';
  $: activeLevelName = isEndless ? 'Endless Night' : level.name;
  $: phase = phaseCopy[game.phase];
  $: speedTier = Math.floor(game.distance / 40);
  $: progressPercent = isEndless
    ? speedTier >= 8 ? 100 : (game.distance % 40) / 40 * 100
    : Math.min(100, (game.distance / level.distance) * 100);
  $: motionIsReduced = progress.reduceMotion || systemReducedMotion;
  $: countdownValue = Math.max(1, Math.ceil(game.phaseDuration - game.phaseElapsed));
  $: timerSeconds = Math.ceil(game.timeRemaining);
  $: timerLabel = `${String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:${String(timerSeconds % 60).padStart(2, '0')}`;
  $: interfaceInert = modal !== null || game.status === 'won' || game.status === 'lost';
  $: controlLabel = game.phase === 'watch'
    ? 'Stay still. Release completely.'
    : game.phase === 'turning'
      ? 'Release now. Release to freeze.'
      : game.phase === 'countdown'
        ? 'Get ready. Release to freeze.'
        : game.holding
          ? 'Keep going. Release to freeze.'
          : 'Hold to run. Release to freeze.';

  function selectPath(levelIndex: number): void {
    selectedLevel = levelIndex;
    selectedMode = 'journey';
    game = createGame(levelIndex);
    audio.play('click');
  }

  function selectEndless(): void {
    selectedMode = 'endless';
    game = createGame(LEVELS.length - 1, 'endless');
    audio.play('click');
  }

  function beginRun(levelIndex = selectedLevel, mode: GameMode = selectedMode): void {
    selectedMode = mode;
    if (mode === 'journey') selectedLevel = levelIndex;
    audio.enabled = progress.sound;
    audio.unlock();
    audio.play('start');
    game = createGame(levelIndex, mode);
    screen = 'game';
    modal = null;
    activePointer = null;
    keyboardHolding = false;
    resultRecorded = false;
    newBest = false;
    worldTime = 0;
    impact = 0;
    announcement = `${mode === 'endless' ? 'Endless Night. Sixty second score attack' : LEVELS[levelIndex].name}. Get ready.`;
  }

  async function goHome(): Promise<void> {
    screen = 'menu';
    modal = null;
    activePointer = null;
    keyboardHolding = false;
    game = createGame(selectedLevel, selectedMode);
    announcement = 'Path selection';
    await tick();
    startButton?.focus();
  }

  function restartRun(): void {
    beginRun(game.levelIndex);
  }

  function openPause(): void {
    if (screen !== 'game' || game.status !== 'playing') return;
    game = pauseGame(game);
    activePointer = null;
    keyboardHolding = false;
    modal = 'pause';
    announcement = 'Game paused';
  }

  function closePause(): void {
    if (game.status !== 'paused') return;
    modal = null;
    game = resumeGame(game);
    announcement = `${phaseCopy[game.phase].title}. ${phaseCopy[game.phase].instruction}`;
  }

  function openHelp(): void {
    audio.play('click');
    if (screen === 'game' && game.status === 'playing') game = pauseGame(game);
    activePointer = null;
    modal = 'help';
  }

  function closeHelp(): void {
    modal = screen === 'game' && game.status === 'paused' ? 'pause' : null;
  }

  function toggleSound(): void {
    const sound = !progress.sound;
    progress = { ...progress, sound };
    audio.enabled = sound;
    progress = saveProgress(progress);
    if (sound) {
      audio.unlock();
      audio.play('click');
    }
  }

  function toggleMotion(): void {
    progress = { ...progress, reduceMotion: !progress.reduceMotion };
    progress = saveProgress(progress);
  }

  function pressInput(event: PointerEvent): void {
    if (game.status !== 'playing' || modal || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (activePointer !== null) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    const target = event.currentTarget as HTMLButtonElement;
    target.setPointerCapture(event.pointerId);
    activePointer = event.pointerId;
    audio.unlock();
    game = setHolding(game, true);
  }

  function releaseInput(event: PointerEvent): void {
    if (activePointer !== null && event.pointerId !== activePointer) return;
    activePointer = null;
    game = setHolding(game, false);
  }

  function handleKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const interactive = target?.closest('button, a, input, select, textarea, [role="button"], [role="switch"]');
    const runControl = target?.closest('.run-control');

    if ((event.code === 'Space' || event.code === 'ArrowUp') && screen === 'game' && game.status === 'playing' && !modal) {
      if (interactive && !runControl) return;
      event.preventDefault();
      keyboardHolding = true;
      if (!event.repeat) {
        audio.unlock();
        game = setHolding(game, true);
      }
      return;
    }

    if (event.repeat) return;
    if (event.code === 'KeyP' && screen === 'game' && (game.status === 'playing' || game.status === 'paused')) {
      event.preventDefault();
      if (modal === 'pause') closePause();
      else if (!modal) openPause();
    }
    if (event.code === 'Escape') {
      if (modal === 'help') closeHelp();
      else if (modal === 'pause') closePause();
      else if (screen === 'game' && game.status === 'playing') openPause();
    }
  }

  function handleKeyup(event: KeyboardEvent): void {
    if ((event.code !== 'Space' && event.code !== 'ArrowUp') || !keyboardHolding) return;
    keyboardHolding = false;
    const target = event.target as HTMLElement | null;
    const interactive = target?.closest('button, a, input, select, textarea, [role="button"], [role="switch"]');
    const runControl = target?.closest('.run-control');
    if (screen === 'game' && !modal && (!interactive || runControl)) event.preventDefault();
    game = setHolding(game, false);
  }

  function handleInterruption(): void {
    activePointer = null;
    keyboardHolding = false;
    game = setHolding(game, false);
    if (screen === 'game' && game.status === 'playing') openPause();
  }

  function recordResult(): void {
    if (resultRecorded) return;
    resultRecorded = true;
    activePointer = null;

    if (game.mode === 'endless') {
      newBest = game.score > progress.bestScores[3];
      const bestScores = [...progress.bestScores];
      bestScores[3] = Math.max(bestScores[3], game.score);
      progress = { ...progress, bestScores };
      progress = saveProgress(progress);
      audio.play(game.endReason === 'time' ? 'win' : 'lose');
      announcement = `Endless Night complete. ${Math.floor(game.distance)} metres. Score ${game.score}.`;
    } else if (game.status === 'won') {
      const index = game.levelIndex;
      newBest = game.score > progress.bestScores[index];
      const bestScores = [...progress.bestScores];
      bestScores[index] = Math.max(bestScores[index], game.score);
      progress = {
        ...progress,
        bestScores,
        unlocked: Math.max(progress.unlocked, Math.min(LEVELS.length, index + 2)),
      };
      progress = saveProgress(progress);
      audio.play('win');
      announcement = `Path cleared. Score ${game.score}.`;
    } else {
      audio.play('lose');
      announcement = game.endReason === 'time' ? 'Time ran out.' : 'All sparks were lost.';
    }
  }

  function focusDialog(node: HTMLElement) {
    const previousFocus = document.activeElement as HTMLElement | null;
    const getFocusable = () => Array.from(node.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex="0"]'));
    getFocusable()[0]?.focus();

    function trapFocus(event: KeyboardEvent) {
      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    node.addEventListener('keydown', trapFocus);
    return {
      destroy() {
        node.removeEventListener('keydown', trapFocus);
        if (previousFocus?.isConnected) previousFocus.focus();
      },
    };
  }

  let worldTime = 0;
  let impact = 0;

  onMount(() => {
    progress = loadProgress();
    audio.enabled = progress.sound;
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    systemReducedMotion = motionQuery.matches;
    const updateMotionPreference = (event: MediaQueryListEvent) => {
      systemReducedMotion = event.matches;
    };
    motionQuery.addEventListener('change', updateMotionPreference);

    const renderer = new SceneRenderer(canvas);
    renderer.resize();
    const resizeObserver = new ResizeObserver(() => renderer.resize());
    resizeObserver.observe(canvas);

    let animationFrame = 0;
    let previousTime = performance.now();
    let elapsed = 0;

    const frame = (now: number) => {
      const frameDelta = Math.max(0, (now - previousTime) / 1000);
      const animationDelta = Math.min(0.05, frameDelta);
      previousTime = now;
      elapsed += animationDelta;
      impact = Math.max(0, impact - animationDelta * 2.6);

      if (frameDelta > 0.5 && screen === 'game' && game.status === 'playing' && !modal) {
        openPause();
      } else if (screen === 'menu') {
        worldTime += animationDelta * 0.45;
      } else if (game.status === 'playing' && !modal) {
        const oldPhase = game.phase;
        const oldStrikes = game.strikes;
        const oldStatus = game.status;
        const oldDistance = game.distance;
        game = advanceGame(game, frameDelta);

        if (game.holding && (game.phase === 'roam' || game.phase === 'turning')) {
          worldTime += frameDelta * (game.mode === 'endless' ? 1 + Math.min(8, Math.floor(game.distance / 40)) * 0.07 : 1);
        }
        if (game.strikes > oldStrikes) {
          impact = 1;
          const distanceLost = Math.max(0, oldDistance - game.distance);
          strikeDistanceLabel = String(Math.round(distanceLost * 10) / 10);
          audio.play('strike');
          announcement = `Movement seen. ${strikeDistanceLabel} metres lost. ${MAX_STRIKES - game.strikes} sparks remaining.`;
          if (!motionIsReduced && 'vibrate' in navigator) navigator.vibrate?.(45);
        }
        if (game.phase !== oldPhase && game.strikes === oldStrikes) {
          if (game.phase === 'roam') audio.play('roam');
          if (game.phase === 'turning') audio.play('turning');
          if (game.phase === 'watch') audio.play('watch');
          announcement = `${phaseCopy[game.phase].title}. ${phaseCopy[game.phase].instruction}`;
        }
        if (game.status !== oldStatus) recordResult();
      }

      renderer.render({
        game,
        time: elapsed,
        worldTime,
        menu: screen === 'menu',
        reducedMotion: motionIsReduced,
        impact,
      });
      animationFrame = requestAnimationFrame(frame);
    };
    animationFrame = requestAnimationFrame(frame);

    const visibilityHandler = () => {
      if (document.hidden) handleInterruption();
    };
    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('keyup', handleKeyup);
    window.addEventListener('blur', handleInterruption);
    document.addEventListener('visibilitychange', visibilityHandler);

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      motionQuery.removeEventListener('change', updateMotionPreference);
      window.removeEventListener('keydown', handleKeydown);
      window.removeEventListener('keyup', handleKeyup);
      window.removeEventListener('blur', handleInterruption);
      document.removeEventListener('visibilitychange', visibilityHandler);
      audio.destroy();
    };
  });
</script>

<main class:menu-view={screen === 'menu'} class:watch-view={screen === 'game' && game.phase === 'watch'} class:reduced-motion={motionIsReduced} class="game-shell">
  <canvas bind:this={canvas} class="world" aria-hidden="true"></canvas>
  <div class="scene-shade" aria-hidden="true"></div>
  <div class="grain" aria-hidden="true"></div>

  <header class="topbar" inert={interfaceInert}>
    <div class="brand" aria-label="Hushbound">
      <svg class="brand-mark" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="34" height="34" rx="11" fill="rgba(8, 23, 18, .65)" stroke="rgba(199, 244, 213, .24)" />
        <path d="M11 9v18M25 9v18M11 18h14" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
        <circle cx="25" cy="8.5" r="3" fill="#ff9a82" />
      </svg>
      <span>HUSHBOUND</span>
    </div>
    <div class="top-actions">
      <button class="icon-button" onclick={toggleSound} aria-label={progress.sound ? 'Mute sound' : 'Enable sound'} title={progress.sound ? 'Mute sound' : 'Enable sound'}>
        <Icon name={progress.sound ? 'sound' : 'muted'} />
      </button>
      <button class="icon-button" onclick={openHelp} aria-label="How to play and settings" title="How to play">
        <Icon name="help" />
      </button>
      {#if screen === 'game' && game.status === 'playing'}
        <button class="icon-button" onclick={openPause} aria-label="Pause game" title="Pause (P)">
          <Icon name="pause" />
        </button>
      {/if}
    </div>
  </header>

  {#if screen === 'menu'}
    <section class="menu-screen" aria-labelledby="game-title" inert={modal !== null}>
      <div class="hero">
        <p class="eyebrow"><span></span> A game of nerve &amp; stillness</p>
        <h1 id="game-title"><span>HUSH</span><span>BOUND</span></h1>
        <p class="tagline">Run with the whisper.<br />Freeze beneath the gaze.</p>
        <div class="best-note">
          <Icon name="moon" size={16} />
          {#if selectedMode === 'endless'}
            {#if progress.bestScores[3] > 0}
              Endless best: <strong>{numberFormatter.format(progress.bestScores[3])}</strong>
            {:else}
              No gate. Just you and {ENDLESS_TIME_LIMIT} seconds
            {/if}
          {:else if progress.bestScores[selectedLevel] > 0}
            Best on {LEVELS[selectedLevel].shortName}: <strong>{numberFormatter.format(progress.bestScores[selectedLevel])}</strong>
          {:else}
            Three moonlit paths await
          {/if}
        </div>
      </div>

      <div class="menu-panel">
        <div class="path-heading">
          <span>Choose your path</span>
          <span>{progress.unlocked} / {LEVELS.length} unlocked</span>
        </div>
        <div class="path-picker" role="group" aria-label="Choose a path">
          {#each LEVELS as path, index}
            <button
              class="path-card"
              class:selected={selectedMode === 'journey' && selectedLevel === index}
              disabled={index >= progress.unlocked}
              onclick={() => selectPath(index)}
              aria-pressed={selectedMode === 'journey' && selectedLevel === index}
            >
              <span class="path-number">0{index + 1}</span>
              <span class="path-info">
                <strong>{path.shortName}</strong>
                <small>{index >= progress.unlocked ? 'Clear previous path' : `${path.distance} m · ${path.timeLimit} sec`}</small>
              </span>
              <span class="path-state">
                {#if index >= progress.unlocked}
                  <Icon name="lock" size={16} />
                {:else if progress.bestScores[index] > 0}
                  <Icon name="check" size={18} />
                {:else}
                  <span class="path-dot"></span>
                {/if}
              </span>
            </button>
          {/each}
        </div>

        <button
          class="endless-card"
          class:selected={selectedMode === 'endless'}
          disabled={progress.unlocked < 2}
          onclick={selectEndless}
          aria-pressed={selectedMode === 'endless'}
        >
          <span class="endless-symbol" aria-hidden="true">∞</span>
          <span class="endless-info">
            <strong>Endless Night</strong>
            <small>{progress.unlocked < 2 ? 'Clear Fields to unlock' : `${ENDLESS_TIME_LIMIT} sec · speed rises every 40 m`}</small>
          </span>
          <span class="endless-best">
            {#if progress.unlocked < 2}
              <Icon name="lock" size={15} />
            {:else if progress.bestScores[3] > 0}
              {numberFormatter.format(progress.bestScores[3])}
            {:else}
              NEW
            {/if}
          </span>
        </button>

        <button class="primary-button start-button" bind:this={startButton} onclick={() => beginRun()}>
          <span>{selectedMode === 'endless' ? 'Enter the endless night' : 'Begin the crossing'}</span>
          <Icon name="arrow" size={23} />
        </button>
        <button class="text-button how-button" onclick={openHelp}>
          How to play <span>·</span> 30 seconds
        </button>
      </div>

      <p class="menu-footnote">Headphones recommended <span>·</span> Progress saves on this device</p>
    </section>
  {:else}
    <section class="game-screen" aria-label={`${activeLevelName} game`} inert={interfaceInert}>
      <div class="game-hud">
        <div class="level-meta">
          <span class="hud-label">{isEndless ? 'SCORE ATTACK' : `PATH 0${level.id}`}</span>
          <strong>{activeLevelName}</strong>
          <div class="sparks" role="img" aria-label={`${MAX_STRIKES - game.strikes} of ${MAX_STRIKES} sparks remaining`}>
            {#each Array(MAX_STRIKES) as _, index}
              <span class:lost={index < game.strikes} class="spark">◆</span>
            {/each}
          </div>
        </div>
        <div class="timer" class:urgent={game.timeRemaining <= 10}>
          <span class="hud-label">TIME LEFT</span>
          <strong>{timerLabel}</strong>
        </div>
      </div>

      <div class="signal signal-{game.phase}" role="status" aria-live="off">
        <div class="signal-heading">
          <span class="signal-icon">{game.phase === 'countdown' ? countdownValue : phase.icon}</span>
          <span>{phase.title}</span>
        </div>
        <p>{phase.instruction}</p>
        {#if game.phase !== 'countdown'}
          <div class="phase-track" aria-hidden="true">
            <span style:width={`${Math.min(100, (game.phaseElapsed / game.phaseDuration) * 100)}%`}></span>
          </div>
        {/if}
      </div>

      {#if game.strikes > 0 && impact > 0.35}
        <div class="strike-message" aria-hidden="true">MOVEMENT SEEN <span>−{strikeDistanceLabel} m</span></div>
      {/if}

      <div class="control-dock">
        <div class="distance-row">
          {#if isEndless}
            <span><strong>{Math.floor(game.distance)}</strong> m travelled</span>
            <span>{speedTier >= 8 ? 'Maximum speed' : `Speed ${speedTier + 1} · boost at ${(speedTier + 1) * 40} m`}</span>
          {:else}
            <span><strong>{Math.floor(game.distance)}</strong> / {level.distance} m</span>
            <span>{Math.round(progressPercent)}% to the gate</span>
          {/if}
        </div>
        <div class="distance-track" class:endless-track={isEndless} aria-hidden="true">
          <div class="distance-fill" style:width={`${progressPercent}%`}></div>
          <span class="gate-marker">{isEndless ? '↟' : '◇'}</span>
        </div>

        <button
          class="run-control control-{game.phase}"
          class:is-holding={game.holding}
          disabled={game.status !== 'playing' || modal !== null}
          onpointerdown={pressInput}
          onpointerup={releaseInput}
          onpointercancel={releaseInput}
          onlostpointercapture={releaseInput}
          oncontextmenu={(event) => event.preventDefault()}
          aria-pressed={game.holding}
          aria-label={controlLabel}
        >
          <span class="control-rings" aria-hidden="true"></span>
          <span class="control-content">
            <span class="control-symbol" aria-hidden="true">
              {#if game.phase === 'watch'}
                ◉
              {:else if game.phase === 'turning'}
                !
              {:else if game.holding}
                ↗
              {:else}
                <Icon name="play" size={24} />
              {/if}
            </span>
            <span class="control-copy">
              <strong>
                {#if game.phase === 'countdown'}
                  GET READY
                {:else if game.phase === 'watch'}
                  STAY STILL
                {:else if game.phase === 'turning'}
                  RELEASE NOW
                {:else if game.holding}
                  KEEP GOING
                {:else}
                  HOLD TO RUN
                {/if}
              </strong>
              <small>{game.phase === 'watch' ? 'Release completely' : 'Release to freeze'}</small>
            </span>
            <span class="key-hint">SPACE</span>
          </span>
        </button>
        <p class="control-footnote"><span>Hold <kbd>Space</kbd> or <kbd>↑</kbd> to run</span><span>Release on <b>STILL</b></span></p>
      </div>
    </section>
  {/if}

  {#if modal === 'help'}
    <div class="modal-backdrop">
      <section class="modal-card help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title" use:focusDialog>
        <button class="icon-button modal-close" onclick={closeHelp} aria-label="Close instructions"><Icon name="close" /></button>
        <p class="eyebrow"><span></span> Field notes</p>
        <h2 id="help-title">Cross quietly.</h2>
        <p class="modal-intro">{isEndless ? `Travel as far as you can in ${ENDLESS_TIME_LIMIT} seconds. Your speed rises every 40 metres. The watcher changes its mind without a pattern.` : 'Reach the moon gate before time runs out. The watcher changes its mind without a pattern.'}</p>
        <ol class="rules-list">
          <li>
            <span class="rule-icon roam-rule">↗</span>
            <div><strong>ROAM — hold to run</strong><p>Press and hold the large control, Space, or the up arrow.</p></div>
          </li>
          <li>
            <span class="rule-icon turning-rule">!</span>
            <div><strong>STEADY — get ready</strong><p>The watcher is turning. Release before its eyes open.</p></div>
          </li>
          <li>
            <span class="rule-icon watch-rule">◉</span>
            <div><strong>STILL — let go completely</strong><p>Moving under its gaze costs one spark and four metres.</p></div>
          </li>
        </ol>
        <div class="settings-row">
          <div><strong>Reduce motion</strong><small>Removes shake and ambient drift</small></div>
          <button class="toggle" class:on={motionIsReduced} onclick={toggleMotion} role="switch" aria-checked={motionIsReduced} aria-label="Reduce motion" disabled={systemReducedMotion}>
            <span></span>
          </button>
        </div>
        {#if systemReducedMotion}
          <p class="system-note">Your device requests reduced motion, so it is always respected.</p>
        {/if}
        <button class="primary-button" onclick={closeHelp}>Got it <Icon name="arrow" /></button>
      </section>
    </div>
  {:else if modal === 'pause'}
    <div class="modal-backdrop">
      <section class="modal-card compact-modal" role="dialog" aria-modal="true" aria-labelledby="pause-title" use:focusDialog>
        <span class="modal-emblem">Ⅱ</span>
        <p class="eyebrow centered">Take a breath</p>
        <h2 id="pause-title">Crossing paused</h2>
        <p class="modal-intro">The timer and the watcher are waiting.</p>
        <button class="primary-button" onclick={closePause}><Icon name="play" size={18} /> Resume crossing</button>
        <div class="split-actions">
          <button class="secondary-button" onclick={restartRun}><Icon name="restart" size={17} /> Restart</button>
          <button class="secondary-button" onclick={goHome}><Icon name="home" size={17} /> Paths</button>
        </div>
        <span class="keyboard-note">Press <kbd>P</kbd> or <kbd>Esc</kbd> to resume</span>
      </section>
    </div>
  {/if}

  {#if screen === 'game' && (game.status === 'won' || game.status === 'lost')}
    <div class="modal-backdrop result-backdrop">
      <section class="modal-card result-modal" class:success={game.status === 'won' || (isEndless && game.endReason === 'time')} role="dialog" aria-modal="true" aria-labelledby="result-title" use:focusDialog>
        <span class="result-emblem">{isEndless ? '∞' : game.status === 'won' ? '◇' : '◌'}</span>
        <p class="eyebrow centered">{isEndless ? 'Endless Night complete' : game.status === 'won' ? `Path 0${level.id} cleared` : 'The crossing ended'}</p>
        <h2 id="result-title">
          {#if isEndless && game.endReason === 'time'}
            Dawn breaks.
          {:else if game.status === 'won'}
            The gate is open.
          {:else if game.endReason === 'time'}
            Night caught up.
          {:else}
            The gaze found you.
          {/if}
        </h2>
        <p class="modal-intro">
          {#if isEndless}
            You travelled {Math.floor(game.distance)} metres through an ever-quickening night.
            {game.endReason === 'time' ? 'The next crossing is already waiting.' : 'Release earlier on your next run to go even farther.'}
          {:else if game.status === 'won'}
            {level.id < LEVELS.length ? 'Another path stirs beyond the trees.' : 'Every moonlit path is yours. The grove remembers.'}
          {:else if game.endReason === 'time'}
            You travelled {Math.floor(game.distance)} metres. Hold through every whisper to go farther.
          {:else}
            Your sparks are gone. Release as the watcher turns and try again.
          {/if}
        </p>

        <div class="result-score">
          <span>{isEndless ? 'NIGHT SCORE' : game.status === 'won' ? 'PATH SCORE' : 'DISTANCE SCORE'}</span>
          <strong>{numberFormatter.format(game.score)}</strong>
          {#if newBest && (game.status === 'won' || isEndless)}<small>NEW BEST</small>{/if}
        </div>
        <div class="result-stats">
          <div><span>Distance</span><strong>{Math.floor(game.distance)} m</strong></div>
          <div><span>Time left</span><strong>{timerLabel}</strong></div>
          <div><span>Sparks</span><strong>{MAX_STRIKES - game.strikes} / {MAX_STRIKES}</strong></div>
        </div>

        {#if !isEndless && game.status === 'won' && game.levelIndex < LEVELS.length - 1}
          <button class="primary-button" onclick={() => beginRun(game.levelIndex + 1)}>Enter {LEVELS[game.levelIndex + 1].shortName} <Icon name="arrow" /></button>
        {:else}
          <button class="primary-button" onclick={restartRun}><Icon name="restart" size={18} /> {game.status === 'won' ? 'Cross again' : isEndless && game.endReason === 'time' ? 'Run again' : 'Try again'}</button>
        {/if}
        <div class="split-actions">
          {#if !isEndless && game.status === 'won' && game.levelIndex < LEVELS.length - 1}
            <button class="secondary-button" onclick={restartRun}><Icon name="restart" size={17} /> Replay</button>
          {/if}
          <button class="secondary-button full-action" onclick={goHome}><Icon name="home" size={17} /> Choose a path</button>
        </div>
      </section>
    </div>
  {/if}

  <div class="sr-only" aria-live="assertive" aria-atomic="true">{announcement}</div>
</main>

<style>
  .game-shell {
    --mint: #b8f5ce;
    --mint-bright: #d6ffe3;
    --cream: #eef6e9;
    --muted: #a5b7aa;
    --coral: #ff9a82;
    --amber: #f3cd7b;
    --topbar-total: calc(76px + env(safe-area-inset-top));
    position: relative;
    isolation: isolate;
    width: 100%;
    height: 100vh;
    height: 100dvh;
    overflow: hidden;
    background: #081512;
  }

  .world,
  .scene-shade,
  .grain {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .world {
    z-index: -3;
    display: block;
  }

  .scene-shade {
    z-index: -2;
    pointer-events: none;
    background: linear-gradient(180deg, rgba(3, 12, 9, 0.28), transparent 24%, transparent 62%, rgba(3, 12, 9, 0.58));
    transition: background 300ms ease;
  }

  .menu-view .scene-shade {
    background: linear-gradient(90deg, rgba(4, 14, 11, 0.96) 0%, rgba(4, 14, 11, 0.76) 36%, rgba(4, 14, 11, 0.08) 72%), linear-gradient(0deg, rgba(4, 14, 11, 0.75), transparent 40%);
  }

  .watch-view .scene-shade {
    background: linear-gradient(180deg, rgba(32, 7, 6, 0.26), transparent 30%, transparent 58%, rgba(25, 6, 5, 0.72));
  }

  .grain {
    z-index: -1;
    opacity: 0.045;
    pointer-events: none;
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.8'/%3E%3C/svg%3E");
  }

  .topbar {
    position: relative;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: var(--topbar-total);
    padding: calc(18px + env(safe-area-inset-top)) max(30px, env(safe-area-inset-right)) 18px max(30px, env(safe-area-inset-left));
  }

  .brand {
    display: flex;
    gap: 11px;
    align-items: center;
    color: var(--cream);
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 12px;
    font-weight: 650;
    letter-spacing: 0.13em;
  }

  .brand-mark {
    width: 36px;
    height: 36px;
    color: var(--mint);
  }

  .top-actions {
    display: flex;
    gap: 7px;
  }

  .icon-button {
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    color: #d4e2d5;
    background: rgba(8, 25, 19, 0.48);
    border: 1px solid rgba(213, 240, 218, 0.14);
    border-radius: 50%;
    backdrop-filter: blur(10px);
    transition: color 160ms ease, background 160ms ease, border-color 160ms ease, transform 160ms ease;
  }

  .icon-button:hover {
    color: var(--mint);
    background: rgba(26, 53, 41, 0.75);
    border-color: rgba(184, 245, 206, 0.35);
    transform: translateY(-1px);
  }

  .menu-screen {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    justify-content: center;
    width: min(590px, 48%);
    height: calc(100% - var(--topbar-total));
    margin-left: clamp(30px, 6vw, 100px);
    padding: 12px 0 52px;
    overflow-y: auto;
    scrollbar-width: none;
  }

  .menu-screen::-webkit-scrollbar {
    display: none;
  }

  .hero {
    flex: 0 0 auto;
  }

  .eyebrow {
    display: flex;
    gap: 9px;
    align-items: center;
    margin: 0 0 16px;
    color: var(--mint);
    font-size: 10px;
    font-weight: 750;
    letter-spacing: 0.18em;
    line-height: 1.5;
    text-transform: uppercase;
  }

  .eyebrow > span:empty {
    display: inline-block;
    width: 22px;
    height: 1px;
    background: currentColor;
  }

  h1,
  h2,
  p {
    margin-top: 0;
  }

  h1 {
    margin-bottom: 20px;
    font-family: 'Unbounded Variable', sans-serif;
    font-size: clamp(60px, 6.2vw, 102px);
    font-variation-settings: 'wght' 710;
    letter-spacing: -0.065em;
    line-height: 0.88;
  }

  h1 span {
    display: block;
  }

  h1 span:last-child {
    color: var(--mint);
  }

  .tagline {
    margin-bottom: 15px;
    color: #d8e3d6;
    font-size: clamp(16px, 1.4vw, 20px);
    font-weight: 450;
    letter-spacing: -0.02em;
    line-height: 1.55;
  }

  .best-note {
    display: flex;
    gap: 7px;
    align-items: center;
    min-height: 22px;
    margin-bottom: 26px;
    color: #a7baaa;
    font-size: 11px;
  }

  .best-note strong {
    color: #dce9dc;
    font-weight: 700;
  }

  .menu-panel {
    flex: 0 0 auto;
    width: 100%;
    max-width: 570px;
  }

  .path-heading {
    display: flex;
    justify-content: space-between;
    margin-bottom: 10px;
    color: #9aafa0;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .path-picker {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 13px;
  }

  .path-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 11px;
    align-items: flex-start;
    min-width: 0;
    min-height: 91px;
    padding: 13px;
    text-align: left;
    background: rgba(12, 31, 24, 0.66);
    border: 1px solid rgba(200, 232, 205, 0.13);
    border-radius: 14px;
    backdrop-filter: blur(12px);
    transition: border-color 160ms ease, background 160ms ease, transform 160ms ease;
  }

  .path-card:not(:disabled):hover {
    background: rgba(29, 55, 42, 0.82);
    border-color: rgba(184, 245, 206, 0.35);
    transform: translateY(-2px);
  }

  .path-card.selected {
    background: rgba(47, 78, 56, 0.72);
    border-color: rgba(184, 245, 206, 0.65);
    box-shadow: inset 0 0 0 1px rgba(184, 245, 206, 0.12);
  }

  .path-card:disabled {
    opacity: 0.46;
  }

  .path-number {
    color: #a4b8a7;
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 10px;
    letter-spacing: 0.05em;
  }

  .path-info {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .path-info strong {
    overflow: hidden;
    font-size: 12px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .path-info small {
    color: #9fb0a1;
    font-size: 9px;
    white-space: nowrap;
  }

  .path-state {
    position: absolute;
    top: 11px;
    right: 11px;
    color: var(--mint);
  }

  .path-dot {
    display: block;
    width: 6px;
    height: 6px;
    background: currentColor;
    border-radius: 50%;
    box-shadow: 0 0 9px currentColor;
  }

  .endless-card {
    display: flex;
    gap: 11px;
    align-items: center;
    width: 100%;
    min-height: 47px;
    margin: -3px 0 10px;
    padding: 9px 13px;
    color: #d8e3d6;
    text-align: left;
    background: rgba(24, 26, 42, 0.62);
    border: 1px solid rgba(190, 179, 222, 0.17);
    border-radius: 13px;
    backdrop-filter: blur(12px);
    transition: background 160ms ease, border-color 160ms ease, transform 160ms ease;
  }

  .endless-card:not(:disabled):hover {
    background: rgba(48, 43, 65, 0.75);
    border-color: rgba(211, 195, 241, 0.4);
    transform: translateY(-1px);
  }

  .endless-card.selected {
    background: rgba(61, 50, 76, 0.72);
    border-color: rgba(216, 192, 239, 0.65);
  }

  .endless-card:disabled {
    opacity: 0.46;
  }

  .endless-symbol {
    width: 25px;
    color: #d8c3ed;
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 24px;
    line-height: 1;
    text-align: center;
  }

  .endless-info {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
  }

  .endless-info strong {
    font-size: 11px;
    font-weight: 700;
  }

  .endless-info small {
    color: #a9a0b5;
    font-size: 9px;
  }

  .endless-best {
    color: #d8c3ed;
    font-size: 8px;
    font-weight: 750;
    letter-spacing: 0.08em;
  }

  .endless-track .distance-fill {
    background: #d8c3ed;
    box-shadow: 0 0 10px rgba(216, 195, 237, 0.35);
  }

  .endless-track .gate-marker {
    color: #d8c3ed;
  }

  .primary-button,
  .secondary-button,
  .text-button {
    border: 0;
  }

  .primary-button {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 58px;
    padding: 16px 22px;
    color: #0b2117;
    background: var(--mint);
    border: 1px solid var(--mint);
    border-radius: 14px;
    box-shadow: 0 8px 30px rgba(103, 211, 146, 0.12);
    font-size: 13px;
    font-weight: 800;
    letter-spacing: -0.01em;
    transition: background 160ms ease, box-shadow 160ms ease, transform 160ms ease;
  }

  .primary-button:hover {
    background: var(--mint-bright);
    box-shadow: 0 10px 35px rgba(103, 211, 146, 0.2);
    transform: translateY(-2px);
  }

  .primary-button:active {
    transform: translateY(0) scale(0.99);
  }

  .start-button {
    justify-content: space-between;
    padding-right: 19px;
    padding-left: 22px;
  }

  .text-button {
    min-height: 44px;
    padding: 8px 14px;
    color: #acbcb0;
    background: transparent;
    font-size: 11px;
  }

  .text-button:hover {
    color: var(--cream);
  }

  .how-button {
    display: block;
    margin: 4px auto 0;
  }

  .how-button span,
  .menu-footnote span {
    margin: 0 6px;
    color: #62786a;
  }

  .menu-footnote {
    position: absolute;
    bottom: 13px;
    left: 0;
    margin: 0;
    color: #71877a;
    font-size: 9px;
    letter-spacing: 0.02em;
  }

  .game-screen {
    position: absolute;
    z-index: 3;
    inset: var(--topbar-total) 0 0;
    pointer-events: none;
  }

  .game-hud {
    position: absolute;
    top: 7px;
    right: 32px;
    left: 32px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    max-width: 940px;
    margin: auto;
  }

  .hud-label {
    display: block;
    margin-bottom: 4px;
    color: #9db2a1;
    font-size: 8px;
    font-weight: 750;
    letter-spacing: 0.16em;
  }

  .level-meta > strong {
    display: block;
    font-size: 13px;
    font-weight: 650;
  }

  .sparks {
    display: flex;
    gap: 7px;
    margin-top: 9px;
  }

  .spark {
    color: var(--mint);
    font-size: 12px;
    text-shadow: 0 0 10px rgba(184, 245, 206, 0.45);
    transition: color 200ms ease, opacity 200ms ease;
  }

  .spark.lost {
    color: #627268;
    opacity: 0.45;
    text-shadow: none;
  }

  .timer {
    min-width: 74px;
    text-align: right;
  }

  .timer strong {
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 20px;
    font-variation-settings: 'wght' 520;
    letter-spacing: -0.04em;
  }

  .timer.urgent strong {
    color: var(--coral);
  }

  .signal {
    position: absolute;
    top: 67px;
    left: 50%;
    width: min(90%, 390px);
    padding: 10px 16px 12px;
    color: var(--mint);
    text-align: center;
    background: rgba(8, 25, 18, 0.34);
    border: 1px solid rgba(184, 245, 206, 0.08);
    border-radius: 18px;
    backdrop-filter: blur(5px);
    transform: translateX(-50%);
    transition: color 180ms ease, background 180ms ease, border-color 180ms ease;
  }

  .signal-heading {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 23px;
    font-variation-settings: 'wght' 630;
    letter-spacing: 0.04em;
    line-height: 1.2;
  }

  .signal-icon {
    display: inline-grid;
    place-items: center;
    min-width: 25px;
    font-family: 'Manrope Variable', sans-serif;
    font-size: 25px;
    font-weight: 500;
  }

  .signal p {
    margin: 5px 0 0;
    color: #c1d1c2;
    font-size: 10px;
    letter-spacing: 0.01em;
  }

  .phase-track {
    width: 90px;
    height: 2px;
    margin: 9px auto 0;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.12);
    border-radius: 2px;
  }

  .phase-track span {
    display: block;
    height: 100%;
    background: currentColor;
    border-radius: inherit;
  }

  .signal-turning {
    color: var(--amber);
    background: rgba(48, 39, 17, 0.5);
    border-color: rgba(243, 205, 123, 0.22);
  }

  .signal-watch {
    color: var(--coral);
    background: rgba(53, 17, 14, 0.55);
    border-color: rgba(255, 154, 130, 0.25);
  }

  .signal-countdown .signal-heading {
    font-size: 19px;
  }

  .signal-countdown .signal-icon {
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 27px;
  }

  .strike-message {
    position: absolute;
    top: 49%;
    left: 50%;
    padding: 8px 13px;
    color: #ffd4c9;
    background: rgba(76, 21, 17, 0.82);
    border: 1px solid rgba(255, 154, 130, 0.4);
    border-radius: 8px;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.13em;
    transform: translateX(-50%);
    white-space: nowrap;
  }

  .strike-message span {
    margin-left: 8px;
    color: var(--coral);
  }

  .control-dock {
    position: absolute;
    right: 0;
    bottom: max(16px, env(safe-area-inset-bottom));
    left: 0;
    width: min(540px, calc(100% - 34px));
    margin: auto;
    pointer-events: auto;
  }

  .distance-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 8px;
    color: #b6c6b7;
    font-size: 10px;
  }

  .distance-row strong {
    color: var(--cream);
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 15px;
    font-weight: 550;
  }

  .distance-track {
    position: relative;
    height: 4px;
    margin-right: 5px;
    background: rgba(213, 234, 212, 0.15);
    border-radius: 5px;
  }

  .distance-fill {
    height: 100%;
    background: var(--mint);
    border-radius: inherit;
    box-shadow: 0 0 10px rgba(184, 245, 206, 0.35);
    transition: width 70ms linear;
  }

  .gate-marker {
    position: absolute;
    top: 50%;
    right: -5px;
    color: var(--mint);
    font-size: 17px;
    line-height: 1;
    transform: translateY(-54%);
  }

  .run-control {
    position: relative;
    display: block;
    width: 100%;
    height: 86px;
    margin-top: 15px;
    padding: 0 21px;
    overflow: hidden;
    color: #10251a;
    text-align: left;
    background: var(--mint);
    border: 1px solid rgba(223, 255, 233, 0.6);
    border-radius: 22px;
    box-shadow: 0 13px 45px rgba(1, 10, 6, 0.35), inset 0 1px rgba(255, 255, 255, 0.4);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    transition: color 130ms ease, background 130ms ease, border-color 130ms ease, box-shadow 130ms ease, transform 100ms ease;
  }

  .run-control:disabled {
    cursor: default;
    opacity: 0.75;
  }

  .run-control.is-holding {
    background: #d6ffe3;
    box-shadow: 0 4px 20px rgba(1, 10, 6, 0.32), 0 0 35px rgba(184, 245, 206, 0.16);
    transform: translateY(3px) scale(0.992);
  }

  .run-control.control-turning {
    color: #32270e;
    background: var(--amber);
    border-color: #ffe3a7;
  }

  .run-control.control-watch {
    color: #ffd4ca;
    background: rgba(65, 22, 18, 0.88);
    border-color: rgba(255, 154, 130, 0.55);
    box-shadow: 0 10px 35px rgba(25, 4, 3, 0.4), inset 0 0 28px rgba(255, 126, 103, 0.05);
  }

  .control-content {
    position: relative;
    z-index: 2;
    display: flex;
    gap: 15px;
    align-items: center;
    height: 100%;
  }

  .control-symbol {
    display: grid;
    flex: 0 0 43px;
    place-items: center;
    width: 43px;
    height: 43px;
    background: rgba(8, 28, 18, 0.09);
    border: 1px solid rgba(8, 28, 18, 0.13);
    border-radius: 50%;
    font-size: 23px;
    font-weight: 650;
  }

  .control-watch .control-symbol {
    background: rgba(255, 154, 130, 0.08);
    border-color: rgba(255, 154, 130, 0.2);
  }

  .control-copy {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 3px;
  }

  .control-copy strong {
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 14px;
    font-variation-settings: 'wght' 660;
    letter-spacing: 0.035em;
  }

  .control-copy small {
    font-size: 11px;
    font-weight: 600;
    opacity: 0.88;
  }

  .key-hint {
    padding: 6px 8px;
    color: currentColor;
    border: 1px solid currentColor;
    border-radius: 6px;
    font-size: 8px;
    font-weight: 750;
    letter-spacing: 0.09em;
    opacity: 0.68;
  }

  .control-rings {
    position: absolute;
    top: 50%;
    left: 42px;
    width: 50px;
    height: 50px;
    border: 1px solid currentColor;
    border-radius: 50%;
    opacity: 0;
    transform: translate(-50%, -50%);
  }

  .is-holding .control-rings {
    animation: control-pulse 1.2s ease-out infinite;
  }

  @keyframes control-pulse {
    from { opacity: 0.2; transform: translate(-50%, -50%) scale(0.8); }
    to { opacity: 0; transform: translate(-50%, -50%) scale(4); }
  }

  .control-footnote {
    display: flex;
    justify-content: space-between;
    margin: 9px 3px 0;
    color: #7f9585;
    font-size: 8px;
  }

  .control-footnote b {
    color: var(--coral);
    font-weight: 750;
  }

  kbd {
    padding: 1px 4px;
    color: #b9cabd;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.13);
    border-radius: 4px;
    font-family: inherit;
    font-size: 0.9em;
  }

  .modal-backdrop {
    position: absolute;
    z-index: 50;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 20px;
    overflow-y: auto;
    background: rgba(3, 12, 9, 0.76);
    backdrop-filter: blur(13px);
    animation: backdrop-in 180ms ease-out;
  }

  @keyframes backdrop-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .modal-card {
    position: relative;
    width: min(100%, 440px);
    padding: 30px;
    background: linear-gradient(145deg, rgba(22, 45, 35, 0.98), rgba(10, 27, 21, 0.99));
    border: 1px solid rgba(197, 233, 203, 0.18);
    border-radius: 26px;
    box-shadow: 0 30px 90px rgba(0, 0, 0, 0.45);
    animation: modal-in 220ms cubic-bezier(0.2, 0.75, 0.25, 1);
  }

  @keyframes modal-in {
    from { opacity: 0; transform: translateY(12px) scale(0.98); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .modal-close {
    position: absolute;
    top: 16px;
    right: 16px;
  }

  .modal-card .eyebrow {
    margin-bottom: 10px;
    padding-right: 35px;
  }

  .modal-card h2 {
    margin-bottom: 11px;
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 28px;
    font-variation-settings: 'wght' 570;
    letter-spacing: -0.045em;
    line-height: 1.2;
  }

  .modal-intro {
    margin-bottom: 22px;
    color: #a9bcac;
    font-size: 12px;
    line-height: 1.65;
  }

  .rules-list {
    display: flex;
    flex-direction: column;
    gap: 18px;
    margin: 0 0 23px;
    padding: 0;
    list-style: none;
  }

  .rules-list li {
    display: flex;
    gap: 13px;
    align-items: flex-start;
  }

  .rule-icon {
    display: grid;
    flex: 0 0 36px;
    place-items: center;
    width: 36px;
    height: 36px;
    color: var(--mint);
    background: rgba(184, 245, 206, 0.07);
    border: 1px solid rgba(184, 245, 206, 0.16);
    border-radius: 11px;
    font-size: 18px;
  }

  .turning-rule {
    color: var(--amber);
    background: rgba(243, 205, 123, 0.07);
    border-color: rgba(243, 205, 123, 0.16);
  }

  .watch-rule {
    color: var(--coral);
    background: rgba(255, 154, 130, 0.07);
    border-color: rgba(255, 154, 130, 0.16);
  }

  .rules-list strong,
  .settings-row strong {
    display: block;
    margin: 1px 0 4px;
    font-size: 11px;
    font-weight: 750;
  }

  .rules-list p {
    margin: 0;
    color: #99ad9e;
    font-size: 10px;
    line-height: 1.55;
  }

  .settings-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 0 20px;
    padding: 15px 0;
    border-top: 1px solid rgba(211, 238, 214, 0.09);
    border-bottom: 1px solid rgba(211, 238, 214, 0.09);
  }

  .settings-row small {
    display: block;
    color: #8da291;
    font-size: 9px;
  }

  .toggle {
    position: relative;
    width: 48px;
    height: 28px;
    padding: 0;
    background: #273a30;
    border: 1px solid #465a4c;
    border-radius: 20px;
  }

  .toggle span {
    position: absolute;
    top: 4px;
    left: 4px;
    width: 18px;
    height: 18px;
    background: #9baca0;
    border-radius: 50%;
    transition: background 150ms ease, transform 150ms ease;
  }

  .toggle.on {
    background: #416b50;
    border-color: #77ad86;
  }

  .toggle.on span {
    background: var(--mint);
    transform: translateX(20px);
  }

  .toggle:disabled {
    opacity: 0.75;
  }

  .system-note {
    margin: -10px 0 18px;
    color: #8fa493;
    font-size: 9px;
    line-height: 1.5;
  }

  .compact-modal,
  .result-modal {
    text-align: center;
  }

  .compact-modal {
    max-width: 390px;
  }

  .modal-emblem,
  .result-emblem {
    display: grid;
    place-items: center;
    width: 58px;
    height: 58px;
    margin: 0 auto 18px;
    color: var(--mint);
    background: rgba(184, 245, 206, 0.06);
    border: 1px solid rgba(184, 245, 206, 0.18);
    border-radius: 50%;
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 23px;
  }

  .centered {
    justify-content: center;
    padding-right: 0 !important;
  }

  .compact-modal .modal-intro,
  .result-modal .modal-intro {
    max-width: 310px;
    margin-right: auto;
    margin-left: auto;
  }

  .split-actions {
    display: flex;
    gap: 9px;
    margin-top: 9px;
  }

  .secondary-button {
    display: flex;
    flex: 1;
    gap: 7px;
    align-items: center;
    justify-content: center;
    min-height: 46px;
    padding: 10px 13px;
    color: #b9cabd;
    background: rgba(211, 238, 214, 0.04);
    border: 1px solid rgba(211, 238, 214, 0.13);
    border-radius: 12px;
    font-size: 10px;
    font-weight: 650;
    transition: color 150ms ease, background 150ms ease;
  }

  .secondary-button:hover {
    color: var(--cream);
    background: rgba(211, 238, 214, 0.09);
  }

  .full-action:only-child {
    width: 100%;
  }

  .keyboard-note {
    display: block;
    margin-top: 18px;
    color: #6f8777;
    font-size: 9px;
  }

  .result-backdrop {
    background: rgba(4, 13, 10, 0.68);
  }

  .result-emblem {
    color: var(--coral);
    border-color: rgba(255, 154, 130, 0.2);
    background: rgba(255, 154, 130, 0.06);
  }

  .success .result-emblem {
    color: var(--mint);
    border-color: rgba(184, 245, 206, 0.25);
    background: rgba(184, 245, 206, 0.07);
    box-shadow: 0 0 40px rgba(184, 245, 206, 0.07);
  }

  .result-score {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    margin: 4px 0 17px;
    padding: 15px;
    background: rgba(4, 17, 11, 0.35);
    border: 1px solid rgba(211, 238, 214, 0.09);
    border-radius: 16px;
  }

  .result-score > span {
    color: #8ea592;
    font-size: 8px;
    font-weight: 750;
    letter-spacing: 0.15em;
  }

  .result-score > strong {
    margin-top: 3px;
    font-family: 'Unbounded Variable', sans-serif;
    font-size: 36px;
    font-variation-settings: 'wght' 560;
    letter-spacing: -0.04em;
  }

  .result-score > small {
    position: absolute;
    top: 12px;
    right: 12px;
    padding: 3px 6px;
    color: #10251a;
    background: var(--mint);
    border-radius: 4px;
    font-size: 7px;
    font-weight: 850;
    letter-spacing: 0.08em;
  }

  .result-stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    margin-bottom: 19px;
  }

  .result-stats > div {
    display: flex;
    flex-direction: column;
    gap: 4px;
    border-right: 1px solid rgba(211, 238, 214, 0.09);
  }

  .result-stats > div:last-child {
    border: 0;
  }

  .result-stats span {
    color: #8ca190;
    font-size: 8px;
  }

  .result-stats strong {
    font-size: 11px;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  @media (max-width: 799px) {
    .game-shell {
      --topbar-total: calc(66px + env(safe-area-inset-top));
    }

    .topbar {
      padding: calc(12px + env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) 12px max(16px, env(safe-area-inset-left));
    }

    .brand {
      gap: 8px;
      font-size: 10px;
    }

    .brand-mark {
      width: 34px;
      height: 34px;
    }

    .top-actions {
      gap: 5px;
    }

    .icon-button {
      width: 42px;
      height: 42px;
    }

    .menu-view .scene-shade {
      background: linear-gradient(0deg, rgba(4, 14, 11, 0.98) 0%, rgba(4, 14, 11, 0.79) 48%, rgba(4, 14, 11, 0.14) 100%);
    }

    .menu-screen {
      justify-content: flex-start;
      width: 100%;
      height: calc(100% - var(--topbar-total));
      margin: 0;
      padding: 20px max(18px, env(safe-area-inset-right)) 37px max(18px, env(safe-area-inset-left));
    }

    .hero,
    .menu-panel {
      width: 100%;
      max-width: 540px;
      margin-right: auto;
      margin-left: auto;
    }

    .hero {
      margin-top: auto;
    }

    .eyebrow {
      margin-bottom: 10px;
      font-size: 8px;
    }

    h1 {
      margin-bottom: 13px;
      font-size: clamp(48px, 14vw, 72px);
      line-height: 0.89;
    }

    .tagline {
      margin-bottom: 9px;
      font-size: 14px;
      line-height: 1.45;
    }

    .best-note {
      min-height: 17px;
      margin-bottom: 15px;
      font-size: 9px;
    }

    .path-heading {
      margin-bottom: 8px;
      font-size: 8px;
    }

    .path-picker {
      grid-template-columns: 1fr;
      gap: 6px;
      margin-bottom: 10px;
    }

    .path-card {
      flex-direction: row;
      gap: 12px;
      align-items: center;
      min-height: 50px;
      padding: 9px 13px;
      border-radius: 12px;
    }

    .path-number {
      min-width: 21px;
      font-size: 9px;
    }

    .path-info {
      flex: 1;
      flex-direction: row;
      gap: 10px;
      align-items: baseline;
    }

    .path-info strong {
      font-size: 11px;
    }

    .path-info small {
      font-size: 9px;
    }

    .path-state {
      position: static;
    }

    .primary-button {
      min-height: 55px;
      border-radius: 13px;
    }

    .how-button {
      min-height: 38px;
      margin-top: 1px;
      padding: 6px 12px;
    }

    .menu-footnote {
      right: 0;
      bottom: 8px;
      font-size: 7px;
      text-align: center;
    }

    .game-screen {
      inset: var(--topbar-total) 0 0;
    }

    .game-hud {
      top: 6px;
      right: 18px;
      left: 18px;
    }

    .level-meta > strong {
      font-size: 11px;
    }

    .timer strong {
      font-size: 18px;
    }

    .signal {
      top: 67px;
      padding: 9px 13px 10px;
      border-radius: 15px;
    }

    .signal-heading {
      font-size: 20px;
    }

    .signal p {
      font-size: 11px;
    }

    .control-dock {
      width: calc(100% - 28px);
    }

    .run-control {
      height: 80px;
      border-radius: 20px;
    }

    .control-footnote {
      font-size: 9px;
    }

    .key-hint {
      display: none;
    }

    .modal-card {
      padding: 26px 22px;
      border-radius: 23px;
    }

    .help-modal {
      max-height: calc(100dvh - 32px);
      overflow-y: auto;
    }

    .modal-card h2 {
      font-size: 25px;
    }
  }

  @media (max-width: 370px) {
    .brand > span {
      display: none;
    }

    .path-info small {
      font-size: 8px;
    }

    .control-copy strong {
      font-size: 12px;
    }

    .run-control {
      padding: 0 16px;
    }

    .result-score > strong {
      font-size: 31px;
    }
  }

  @media (max-height: 740px) and (min-width: 800px) {
    .menu-screen {
      padding-bottom: 32px;
    }

    h1 {
      margin-bottom: 12px;
      font-size: clamp(54px, 5.4vw, 80px);
    }

    .tagline {
      margin-bottom: 8px;
      font-size: 15px;
    }

    .best-note {
      margin-bottom: 12px;
    }

    .path-card {
      min-height: 76px;
      padding: 10px;
    }

    .primary-button {
      min-height: 52px;
      padding-top: 12px;
      padding-bottom: 12px;
    }

    .how-button {
      min-height: 34px;
    }
  }

  @media (max-height: 690px) and (max-width: 799px) {
    .menu-screen {
      padding-top: 8px;
      padding-bottom: 20px;
    }

    h1 {
      margin-bottom: 8px;
      font-size: clamp(42px, 11vh, 59px);
    }

    .tagline {
      font-size: 12px;
    }

    .best-note {
      display: none;
    }

    .path-card {
      min-height: 44px;
      padding-top: 7px;
      padding-bottom: 7px;
    }

    .primary-button {
      min-height: 48px;
    }

    .menu-footnote {
      display: none;
    }

    .signal {
      top: 55px;
    }

    .signal p,
    .phase-track {
      display: none;
    }

    .run-control {
      height: 68px;
      margin-top: 10px;
    }

    .control-footnote {
      display: none;
    }

    .distance-row {
      margin-bottom: 5px;
    }
  }

  @media (max-height: 540px) and (orientation: landscape) {
    .game-shell {
      --topbar-total: calc(52px + env(safe-area-inset-top));
    }

    .topbar {
      padding-top: calc(6px + env(safe-area-inset-top));
      padding-bottom: 6px;
    }

    .menu-screen {
      display: grid;
      grid-template-columns: 0.9fr 1.1fr;
      gap: 24px;
      align-items: safe center;
      width: 100%;
      height: calc(100% - var(--topbar-total));
      padding: 8px max(24px, env(safe-area-inset-right)) 14px max(24px, env(safe-area-inset-left));
    }

    .hero,
    .menu-panel {
      max-width: none;
    }

    h1 {
      font-size: clamp(35px, 9vh, 49px);
    }

    .tagline,
    .best-note,
    .menu-footnote,
    .how-button {
      display: none;
    }

    .path-card {
      min-height: 39px;
    }

    .path-heading {
      margin-bottom: 5px;
    }

    .path-picker {
      margin-bottom: 6px;
    }

    .endless-card {
      min-height: 38px;
      margin-bottom: 6px;
      padding-top: 6px;
      padding-bottom: 6px;
    }

    .endless-info small {
      display: none;
    }

    .game-screen {
      inset: var(--topbar-total) 0 0;
    }

    .game-hud {
      top: 2px;
      right: max(18px, env(safe-area-inset-right));
      left: max(18px, env(safe-area-inset-left));
      width: auto;
      max-width: none;
    }

    .timer {
      position: static;
    }

    .signal {
      top: 58px;
      left: 24%;
      width: 240px;
    }

    .signal-heading {
      font-size: 17px;
    }

    .control-dock {
      right: max(18px, env(safe-area-inset-right));
      bottom: max(12px, env(safe-area-inset-bottom));
      left: auto;
      width: min(410px, 49vw);
      margin: 0;
    }

    .run-control {
      height: 65px;
    }

    .control-symbol {
      flex-basis: 36px;
      width: 36px;
      height: 36px;
    }

    .modal-backdrop {
      place-items: start center;
      padding: 10px;
    }

    .modal-card {
      max-width: 480px;
      padding: 18px 24px;
    }

    .modal-emblem,
    .result-emblem {
      width: 40px;
      height: 40px;
      margin-bottom: 8px;
    }

    .modal-card h2 {
      margin-bottom: 6px;
      font-size: 21px;
    }

    .modal-intro {
      margin-bottom: 10px;
    }

    .result-score {
      margin-bottom: 8px;
      padding: 8px;
    }

    .result-score > strong {
      font-size: 27px;
    }

    .result-stats {
      margin-bottom: 9px;
    }

    .help-modal {
      max-height: calc(100dvh - 20px);
    }
  }

  .reduced-motion *,
  .reduced-motion *::before,
  .reduced-motion *::after {
    animation: none !important;
    transition: none !important;
  }

  @media (prefers-reduced-motion: reduce) {
    .distance-fill {
      transition: none;
    }
  }
</style>
