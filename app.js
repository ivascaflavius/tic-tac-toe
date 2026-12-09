(function () {
  'use strict';

  const SETTINGS_KEY = 'ttt_settings';
  const DATA_KEY = 'ttt_data';

  const X = 'X';
  const O = 'O';
  // In vs-computer mode the person is always X and the computer always O.
  const HUMAN = X;
  const CPU = O;

  const CPU_DELAY_MS = 380;
  const CPU_OPENING_DELAY_MS = 650; // lets the grid finish drawing before the CPU opens

  const WIN_LINES = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];

  const DIFFICULTY_LABELS = {
    easy: 'Easy',
    medium: 'Medium',
    hard: 'Hard',
  };

  const MODES = ['cpu', 'pvp'];
  const STARTERS = ['x', 'o', 'alternate'];

  /**
   * Lightweight Web Audio synthesizer for tactile UI & game feedback.
   */
  const soundFX = (function () {
    let ctx = null;

    function getContext() {
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          ctx = new AudioCtx();
        }
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function playTone(freqStart, freqEnd, duration, type, gainPeak, delay) {
      const audio = getContext();
      if (!audio) return;

      const startTime = audio.currentTime + (delay || 0);
      const osc = audio.createOscillator();
      const gain = audio.createGain();

      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqStart, startTime);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, startTime + duration);
      }

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(gainPeak || 0.08, startTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(audio.destination);

      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    }

    return {
      move(player, enabled) {
        if (!enabled) return;
        if (player === HUMAN) {
          playTone(480, 660, 0.075, 'triangle', 0.08, 0);
        } else {
          playTone(380, 310, 0.085, 'sine', 0.08, 0);
        }
      },
      win(enabled) {
        if (!enabled) return;
        playTone(523.25, 523.25, 0.12, 'triangle', 0.08, 0);
        playTone(659.25, 659.25, 0.12, 'triangle', 0.08, 0.09);
        playTone(783.99, 783.99, 0.22, 'triangle', 0.09, 0.18);
      },
      loss(enabled) {
        if (!enabled) return;
        playTone(349.23, 329.63, 0.14, 'sine', 0.075, 0);
        playTone(261.63, 246.94, 0.22, 'sine', 0.075, 0.12);
      },
      draw(enabled) {
        if (!enabled) return;
        playTone(392, 392, 0.09, 'sine', 0.06, 0);
        playTone(392, 392, 0.12, 'sine', 0.05, 0.11);
      },
      click(enabled) {
        if (!enabled) return;
        playTone(540, 540, 0.035, 'sine', 0.04, 0);
      },
    };
  })();

  // ---------------------------------------------------------------------------
  // DOM references
  // ---------------------------------------------------------------------------
  const $ = function (id) { return document.getElementById(id); };

  const boardEl = $('board');
  const cells = Array.from(document.querySelectorAll('.cell'));
  const winLine = $('win-line');
  const statusBanner = $('status-banner');
  const statusText = $('status-text');
  const difficultyBadge = $('difficulty-badge');

  const scoreXEl = $('score-x');
  const scoreOEl = $('score-o');
  const scoreDrawEl = $('score-draw');
  const scoreCardX = $('score-card-x');
  const scoreCardO = $('score-card-o');
  const nameXEl = $('name-x');
  const nameOEl = $('name-o');
  const tallyXEl = $('tally-x');
  const tallyOEl = $('tally-o');
  const tallyDrawEl = $('tally-draw');

  const newRoundBtn = $('new-round-btn');
  const undoBtn = $('undo-btn');
  const hintBtn = $('hint-btn');

  // Settings
  const openSettingsBtn = $('open-settings-btn');
  const settingsBackdrop = $('settings-backdrop');
  const modeButtons = Array.from(document.querySelectorAll('[data-mode]'));
  const starterButtons = Array.from(document.querySelectorAll('[data-starter]'));
  const difficultyRow = $('difficulty-row');
  const difficultyButtons = Array.from(document.querySelectorAll('[data-difficulty]'));
  const themeButtons = Array.from(document.querySelectorAll('[data-theme-value]'));
  const soundToggle = $('sound-toggle');

  // Stats
  const openStatsBtn = $('open-stats-btn');
  const statsBackdrop = $('stats-backdrop');
  const statsBody = $('stats-body');
  const statsStreak = $('stats-streak');
  const resetScoresBtn = $('reset-scores-btn');
  const clearStatsBtn = $('clear-stats-btn');

  // ---------------------------------------------------------------------------
  // Persistence
  // ---------------------------------------------------------------------------
  function getSystemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function readJSON(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // Storage can be unavailable (private mode, file:// in some browsers) — play on.
    }
  }

  function loadSettings() {
    const defaults = {
      theme: getSystemTheme(),
      difficulty: 'medium',
      sound: true,
      mode: 'cpu',
      starter: 'x',
    };
    const parsed = readJSON(SETTINGS_KEY);
    if (!parsed) return defaults;
    return {
      theme: parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : defaults.theme,
      difficulty: DIFFICULTY_LABELS[parsed.difficulty] ? parsed.difficulty : defaults.difficulty,
      sound: typeof parsed.sound === 'boolean' ? parsed.sound : defaults.sound,
      mode: MODES.indexOf(parsed.mode) !== -1 ? parsed.mode : defaults.mode,
      starter: STARTERS.indexOf(parsed.starter) !== -1 ? parsed.starter : defaults.starter,
    };
  }

  function saveSettings() {
    writeJSON(SETTINGS_KEY, state.settings);
  }

  function emptyScores() {
    return { X: 0, O: 0, draws: 0 };
  }

  function emptyStats() {
    const stats = {};
    Object.keys(DIFFICULTY_LABELS).forEach(function (d) {
      stats[d] = { won: 0, lost: 0, drawn: 0, streak: 0, best: 0 };
    });
    return stats;
  }

  function toCount(n) {
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }

  function loadData() {
    const data = { scores: { cpu: emptyScores(), pvp: emptyScores() }, stats: emptyStats(), lastStarter: O };
    const parsed = readJSON(DATA_KEY);
    if (!parsed) return data;

    MODES.forEach(function (mode) {
      const s = parsed.scores && parsed.scores[mode];
      if (s) {
        data.scores[mode] = { X: toCount(s.X), O: toCount(s.O), draws: toCount(s.draws) };
      }
    });
    Object.keys(DIFFICULTY_LABELS).forEach(function (d) {
      const s = parsed.stats && parsed.stats[d];
      if (s) {
        data.stats[d] = {
          won: toCount(s.won),
          lost: toCount(s.lost),
          drawn: toCount(s.drawn),
          streak: toCount(s.streak),
          best: toCount(s.best),
        };
      }
    });
    if (parsed.lastStarter === X || parsed.lastStarter === O) data.lastStarter = parsed.lastStarter;
    return data;
  }

  function saveData() {
    writeJSON(DATA_KEY, state.data);
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const state = {
    board: Array(9).fill(null),
    history: [], // [{ index, player }]
    currentTurn: X,
    isGameOver: false,
    isThinking: false,
    hintIndex: -1,
    cpuTimer: null,
    settings: loadSettings(),
    data: loadData(),
  };

  function isVsCpu() {
    return state.settings.mode === 'cpu';
  }

  function currentScores() {
    return state.data.scores[state.settings.mode];
  }

  function other(player) {
    return player === X ? O : X;
  }

  // ---------------------------------------------------------------------------
  // Pure game logic
  // ---------------------------------------------------------------------------
  function getWinner(board) {
    for (let i = 0; i < WIN_LINES.length; i++) {
      const [a, b, c] = WIN_LINES[i];
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line: WIN_LINES[i] };
      }
    }
    return null;
  }

  function getAvailableMoves(board) {
    const moves = [];
    for (let i = 0; i < board.length; i++) {
      if (board[i] === null) moves.push(i);
    }
    return moves;
  }

  function findWinningMove(board, player) {
    const available = getAvailableMoves(board);
    for (let i = 0; i < available.length; i++) {
      const idx = available[i];
      board[idx] = player;
      const result = getWinner(board);
      board[idx] = null;
      if (result && result.winner === player) return idx;
    }
    return -1;
  }

  function pickRandom(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  // Scores the position from `me`'s point of view; `toMove` is whoever plays next.
  function minimax(board, depth, toMove, me) {
    const win = getWinner(board);
    if (win) return win.winner === me ? 10 - depth : depth - 10;

    const available = getAvailableMoves(board);
    if (available.length === 0) return 0;

    const maximizing = toMove === me;
    let best = maximizing ? -Infinity : Infinity;
    for (let i = 0; i < available.length; i++) {
      const idx = available[i];
      board[idx] = toMove;
      const score = minimax(board, depth + 1, other(toMove), me);
      board[idx] = null;
      best = maximizing ? Math.max(best, score) : Math.min(best, score);
    }
    return best;
  }

  // Best move for `player`; ties are broken randomly so games don't repeat.
  function getBestMove(board, player) {
    const available = getAvailableMoves(board);
    if (available.length === 9) return pickRandom([0, 2, 4, 6, 8]);

    let bestScore = -Infinity;
    let bestMoves = [];
    for (let i = 0; i < available.length; i++) {
      const idx = available[i];
      board[idx] = player;
      const score = minimax(board, 0, other(player), player);
      board[idx] = null;
      if (score > bestScore) {
        bestScore = score;
        bestMoves = [idx];
      } else if (score === bestScore) {
        bestMoves.push(idx);
      }
    }
    return pickRandom(bestMoves);
  }

  function getComputerMove(board, difficulty) {
    const available = getAvailableMoves(board);
    if (available.length === 0) return -1;

    if (difficulty === 'easy') return pickRandom(available);

    if (difficulty === 'medium') {
      const winMove = findWinningMove(board, CPU);
      if (winMove !== -1) return winMove;
      const blockMove = findWinningMove(board, HUMAN);
      if (blockMove !== -1) return blockMove;
      if (board[4] === null && Math.random() < 0.65) return 4;
      return pickRandom(available);
    }

    return getBestMove(board, CPU); // Hard: unbeatable
  }

  // Rendering Helpers — everything is "hand-drawn": small random wobbles
  // so no two marks (or boards) look exactly alike.
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function jitter(amount) {
    return (Math.random() * 2 - 1) * amount;
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (key) {
      el.setAttribute(key, attrs[key]);
    });
    return el;
  }

  // A slightly bowed stroke from (x1,y1) to (x2,y2).
  function wobblyLine(x1, y1, x2, y2, wobble) {
    const mx = (x1 + x2) / 2 + jitter(wobble);
    const my = (y1 + y2) / 2 + jitter(wobble);
    return (
      'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) +
      ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) +
      ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1)
    );
  }

  // A hand-drawn loop: radius drifts and the end overshoots the start.
  function wobblyCircle(cx, cy, r) {
    const startAngle = -Math.PI / 2 + jitter(0.6);
    const sweep = Math.PI * 2 + 0.35 + Math.random() * 0.25;
    const steps = 28;
    const squash = 1 + jitter(0.08);
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = startAngle - sweep * t; // counter-clockwise, like most people draw an O
      const rr = r * (1 + 0.06 * Math.sin(t * Math.PI * 3 + jitter(1))) - t * 3;
      points.push([cx + Math.cos(a) * rr * squash, cy + Math.sin(a) * rr / squash]);
    }
    let d = 'M' + points[0][0].toFixed(1) + ' ' + points[0][1].toFixed(1);
    for (let i = 1; i < points.length - 1; i++) {
      const xc = (points[i][0] + points[i + 1][0]) / 2;
      const yc = (points[i][1] + points[i + 1][1]) / 2;
      d += ' Q' + points[i][0].toFixed(1) + ' ' + points[i][1].toFixed(1) + ' ' + xc.toFixed(1) + ' ' + yc.toFixed(1);
    }
    return d;
  }

  function createMarkSVG(player) {
    const svg = svgEl('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    svg.classList.add('mark');
    svg.style.transform = 'rotate(' + jitter(6).toFixed(1) + 'deg)';

    if (player === HUMAN) {
      svg.classList.add('mark-x');
      svg.appendChild(svgEl('path', {
        d: wobblyLine(16 + jitter(4), 16 + jitter(4), 84 + jitter(4), 84 + jitter(4), 6),
        pathLength: '1',
      }));
      svg.appendChild(svgEl('path', {
        d: wobblyLine(84 + jitter(4), 16 + jitter(4), 16 + jitter(4), 84 + jitter(4), 6),
        pathLength: '1',
      }));
    } else {
      svg.classList.add('mark-o');
      svg.appendChild(svgEl('path', {
        d: wobblyCircle(50 + jitter(2), 50 + jitter(2), 36),
        pathLength: '1',
      }));
    }

    return svg;
  }

  function drawGrid() {
    const gridSvg = document.getElementById('grid-svg');
    if (!gridSvg) return;
    gridSvg.innerHTML = '';

    // Chalk texture filter (used in the dark theme only).
    const defs = svgEl('defs');
    const filter = svgEl('filter', { id: 'chalk', x: '-10%', y: '-10%', width: '120%', height: '120%' });
    filter.appendChild(svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.9', numOctaves: '2', result: 'noise' }));
    filter.appendChild(svgEl('feDisplacementMap', { in: 'SourceGraphic', in2: 'noise', scale: '2.2' }));
    defs.appendChild(filter);

    const lines = [
      [100, 8, 100, 292],
      [200, 8, 200, 292],
      [8, 100, 292, 100],
      [8, 200, 292, 200],
    ];
    const group = svgEl('g');
    lines.forEach(function (l) {
      group.appendChild(svgEl('path', {
        d: wobblyLine(l[0] + jitter(3), l[1] + jitter(4), l[2] + jitter(3), l[3] + jitter(4), 5),
        pathLength: '1',
      }));
    });

    gridSvg.appendChild(defs);
    // Paths must be direct children for the nth-child animation delays.
    while (group.firstChild) gridSvg.appendChild(group.firstChild);
  }

  // Tally marks: groups of four strokes crossed by a fifth.
  function renderTally(container, count) {
    container.innerHTML = '';
    const shown = Math.min(count, 25);
    if (shown === 0) return;

    const groups = Math.ceil(shown / 5);
    const width = groups * 22;
    const svg = svgEl('svg', { viewBox: '0 0 ' + width + ' 18' });
    let d = '';
    for (let i = 0; i < shown; i++) {
      const g = Math.floor(i / 5);
      const k = i % 5;
      const gx = g * 22 + 2;
      if (k < 4) {
        const x = gx + k * 4 + jitter(0.6);
        d += wobblyLine(x, 2 + jitter(0.8), x + jitter(0.8), 16 + jitter(0.8), 1) + ' ';
      } else {
        d += wobblyLine(gx - 2, 13 + jitter(1), gx + 15, 4 + jitter(1), 1) + ' ';
      }
    }
    svg.appendChild(svgEl('path', { d: d.trim() }));
    container.appendChild(svg);
  }

  // The board is always a 3×3 square, so the highlighter swipe is computed in
  // the SVG's fixed 300×300 space and scales with the board automatically.
  function drawWinLine(lineIndices) {
    if (!lineIndices) return;
    const center = function (idx) {
      return [(idx % 3) * 100 + 50, Math.floor(idx / 3) * 100 + 50];
    };
    const a = center(lineIndices[0]);
    const b = center(lineIndices[2]);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const overshoot = 34;

    winLine.setAttribute('d', wobblyLine(
      a[0] - ux * overshoot + jitter(4), a[1] - uy * overshoot + jitter(4),
      b[0] + ux * overshoot + jitter(4), b[1] + uy * overshoot + jitter(4),
      10
    ));
    winLine.setAttribute('pathLength', '1');

    winLine.classList.remove('is-visible');
    void winLine.getBoundingClientRect();
    winLine.classList.add('is-visible');
  }

  // ---------------------------------------------------------------------------
  // Board rendering
  // ---------------------------------------------------------------------------
  function updateCellUI(index) {
    const cell = cells[index];
    const value = state.board[index];
    const row = Math.floor(index / 3) + 1;
    const col = (index % 3) + 1;

    cell.innerHTML = '';
    cell.classList.remove('is-x', 'is-o', 'is-winning', 'is-hint');

    if (value) {
      cell.classList.add(value === X ? 'is-x' : 'is-o');
      cell.appendChild(createMarkSVG(value));
      cell.setAttribute('aria-label', 'Row ' + row + ', Column ' + col + ', ' + value);
    } else {
      cell.setAttribute('aria-label', 'Row ' + row + ', Column ' + col + ', empty');
    }
  }

  function isHumanTurn() {
    return !isVsCpu() || state.currentTurn === HUMAN;
  }

  function updateBoardInteractivity() {
    const locked = state.isGameOver || state.isThinking || !isHumanTurn();
    for (let i = 0; i < cells.length; i++) {
      cells[i].disabled = locked || state.board[i] !== null;
    }
    // Hover ghost shows the mark of whoever is about to play.
    boardEl.classList.toggle('turn-o', state.currentTurn === O);
    updateActionButtons();
  }

  function canUndo() {
    if (state.isGameOver) return false;
    if (!isVsCpu()) return state.history.length > 0;
    return state.history.some(function (m) { return m.player === HUMAN; });
  }

  function updateActionButtons() {
    undoBtn.disabled = !canUndo();
    hintBtn.disabled = state.isGameOver || state.isThinking || !isHumanTurn();
  }

  function clearWinLine() {
    winLine.classList.remove('is-visible');
  }

  function clearHint() {
    if (state.hintIndex !== -1) {
      cells[state.hintIndex].classList.remove('is-hint');
      state.hintIndex = -1;
    }
  }

  // ---------------------------------------------------------------------------
  // Scoreboard, status, labels
  // ---------------------------------------------------------------------------
  function playerName(player) {
    if (isVsCpu()) return player === HUMAN ? 'You' : 'Computer';
    return player === X ? 'Player 1' : 'Player 2';
  }

  function updateScoresUI(bumpEl) {
    const scores = currentScores();
    scoreXEl.textContent = String(scores.X);
    scoreOEl.textContent = String(scores.O);
    scoreDrawEl.textContent = String(scores.draws);
    renderTally(tallyXEl, scores.X);
    renderTally(tallyOEl, scores.O);
    renderTally(tallyDrawEl, scores.draws);
    nameXEl.textContent = playerName(X);
    nameOEl.textContent = playerName(O);

    if (bumpEl) {
      bumpEl.classList.remove('is-bumped');
      void bumpEl.offsetWidth;
      bumpEl.classList.add('is-bumped');
    }
  }

  function turnMessage() {
    if (isVsCpu()) return state.currentTurn === HUMAN ? 'Your turn' : 'Computer is thinking';
    return playerName(state.currentTurn) + ' (' + state.currentTurn + ') to move';
  }

  function updateStatusUI(message, variant) {
    statusText.textContent = message;
    statusBanner.classList.remove('is-win', 'is-loss', 'is-thinking');
    if (variant) statusBanner.classList.add(variant);
    boardEl.classList.toggle('is-over', state.isGameOver);

    scoreCardX.classList.toggle('is-active', !state.isGameOver && state.currentTurn === X);
    scoreCardO.classList.toggle('is-active', !state.isGameOver && state.currentTurn === O);
  }

  function showTurnStatus() {
    const thinking = isVsCpu() && state.currentTurn === CPU;
    updateStatusUI(turnMessage(), thinking ? 'is-thinking' : null);
  }

  // ---------------------------------------------------------------------------
  // Stats
  // ---------------------------------------------------------------------------
  function recordResult(outcome) {
    if (!isVsCpu()) return;
    const s = state.data.stats[state.settings.difficulty];
    if (outcome === 'won') {
      s.won += 1;
      s.streak += 1;
      s.best = Math.max(s.best, s.streak);
    } else {
      s[outcome] += 1;
      s.streak = 0;
    }
  }

  function renderStats() {
    statsBody.innerHTML = '';
    let longestCurrent = null;

    Object.keys(DIFFICULTY_LABELS).forEach(function (d) {
      const s = state.data.stats[d];
      const played = s.won + s.lost + s.drawn;
      const tr = document.createElement('tr');
      if (d === state.settings.difficulty) tr.classList.add('is-current');

      const cellsData = [
        DIFFICULTY_LABELS[d],
        played,
        s.won,
        s.lost,
        s.drawn,
        played ? Math.round((s.won / played) * 100) + '%' : '–',
        s.best,
      ];
      cellsData.forEach(function (value, i) {
        const td = document.createElement(i === 0 ? 'th' : 'td');
        if (i === 0) td.setAttribute('scope', 'row');
        td.textContent = String(value);
        tr.appendChild(td);
      });
      statsBody.appendChild(tr);

      if (s.streak > 0 && (!longestCurrent || s.streak > longestCurrent.streak)) {
        longestCurrent = { streak: s.streak, label: DIFFICULTY_LABELS[d] };
      }
    });

    statsStreak.textContent = longestCurrent
      ? 'You’re on a ' + longestCurrent.streak + '-win streak on ' + longestCurrent.label + '.'
      : 'Stats count games against the computer. Win a few in a row to start a streak.';

    resetConfirm(clearStatsBtn, false);
  }

  // Two-step confirmation for destructive buttons: first click arms, second click acts.
  function resetConfirm(btn, armed) {
    btn.classList.toggle('is-armed', armed);
    btn.textContent = armed ? btn.dataset.confirmLabel : btn.dataset.label;
  }

  // ---------------------------------------------------------------------------
  // Game flow
  // ---------------------------------------------------------------------------
  function finishRound(winResult) {
    state.isGameOver = true;
    state.isThinking = false;
    clearHint();
    const scores = currentScores();

    if (winResult) {
      winResult.line.forEach(function (idx) { cells[idx].classList.add('is-winning'); });
      drawWinLine(winResult.line);
      scores[winResult.winner] += 1;
      updateScoresUI(winResult.winner === X ? scoreXEl : scoreOEl);

      if (isVsCpu()) {
        const humanWon = winResult.winner === HUMAN;
        recordResult(humanWon ? 'won' : 'lost');
        updateStatusUI(humanWon ? 'You win!' : 'The computer wins', humanWon ? 'is-win' : 'is-loss');
        if (humanWon) soundFX.win(state.settings.sound);
        else soundFX.loss(state.settings.sound);
      } else {
        updateStatusUI(playerName(winResult.winner) + ' (' + winResult.winner + ') wins!', 'is-win');
        soundFX.win(state.settings.sound);
      }
    } else {
      scores.draws += 1;
      recordResult('drawn');
      updateScoresUI(scoreDrawEl);
      updateStatusUI("It's a draw", null);
      soundFX.draw(state.settings.sound);
    }

    saveData();
    updateBoardInteractivity();
  }

  // Places a mark; returns true if the round ended.
  function placeMark(index, player) {
    clearHint();
    state.board[index] = player;
    state.history.push({ index: index, player: player });
    updateCellUI(index);
    soundFX.move(player, state.settings.sound);

    const winResult = getWinner(state.board);
    if (winResult || getAvailableMoves(state.board).length === 0) {
      finishRound(winResult);
      return true;
    }

    state.currentTurn = other(player);
    return false;
  }

  function cancelCpuTimer() {
    if (state.cpuTimer !== null) {
      clearTimeout(state.cpuTimer);
      state.cpuTimer = null;
    }
  }

  function triggerComputerTurn(delay) {
    state.isThinking = true;
    updateBoardInteractivity();
    showTurnStatus();

    state.cpuTimer = window.setTimeout(function () {
      state.cpuTimer = null;
      if (state.isGameOver) return;

      const moveIndex = getComputerMove(state.board.slice(), state.settings.difficulty);
      state.isThinking = false;
      if (moveIndex === -1) return;

      const finished = placeMark(moveIndex, CPU);
      if (!finished) {
        updateBoardInteractivity();
        showTurnStatus();
      }
    }, delay || CPU_DELAY_MS);
  }

  function afterMove() {
    if (isVsCpu() && state.currentTurn === CPU) {
      triggerComputerTurn();
    } else {
      updateBoardInteractivity();
      showTurnStatus();
    }
  }

  function handleCellClick(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (state.isGameOver || state.isThinking || !isHumanTurn() || state.board[index] !== null) return;

    const finished = placeMark(index, state.currentTurn);
    if (!finished) afterMove();
  }

  function chooseStarter() {
    const starter = state.settings.starter;
    if (starter === 'x') return X;
    if (starter === 'o') return O;
    // Alternate: whoever didn't start last round.
    const next = other(state.data.lastStarter);
    state.data.lastStarter = next;
    saveData();
    return next;
  }

  function startNewRound(playSound) {
    cancelCpuTimer();
    clearHint();

    state.board = Array(9).fill(null);
    state.history = [];
    state.currentTurn = chooseStarter();
    state.isGameOver = false;
    state.isThinking = false;

    clearWinLine();
    drawGrid();
    for (let i = 0; i < cells.length; i++) updateCellUI(i);

    if (playSound) soundFX.click(state.settings.sound);

    if (isVsCpu() && state.currentTurn === CPU) {
      triggerComputerTurn(CPU_OPENING_DELAY_MS);
    } else {
      updateBoardInteractivity();
      showTurnStatus();
    }
  }

  function undoMove() {
    if (!canUndo()) return;

    if (isVsCpu()) {
      cancelCpuTimer();
      state.isThinking = false;
      // Take back the computer's reply (if it has played), then your move.
      if (state.history.length && state.history[state.history.length - 1].player === CPU) {
        const m = state.history.pop();
        state.board[m.index] = null;
        updateCellUI(m.index);
      }
    }

    const last = state.history.pop();
    state.board[last.index] = null;
    updateCellUI(last.index);
    state.currentTurn = last.player;

    clearHint();
    soundFX.click(state.settings.sound);
    updateBoardInteractivity();
    showTurnStatus();
  }

  function showHint() {
    if (hintBtn.disabled) return;
    clearHint();
    const idx = getBestMove(state.board.slice(), state.currentTurn);
    if (idx === -1 || idx === undefined) return;
    state.hintIndex = idx;
    cells[idx].classList.add('is-hint');
    cells[idx].focus({ preventScroll: true });
    soundFX.click(state.settings.sound);
  }

  // ---------------------------------------------------------------------------
  // Settings UI
  // ---------------------------------------------------------------------------
  function setSelected(buttons, attr, value) {
    buttons.forEach(function (btn) {
      const selected = btn.dataset[attr] === value;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', String(selected));
    });
  }

  function applySettingsToUI() {
    const s = state.settings;
    document.documentElement.setAttribute('data-theme', s.theme);

    const badge = isVsCpu() ? DIFFICULTY_LABELS[s.difficulty] : '2 players';
    difficultyBadge.textContent = badge;
    difficultyBadge.setAttribute('aria-label', badge + '. Open settings');

    setSelected(modeButtons, 'mode', s.mode);
    setSelected(starterButtons, 'starter', s.starter);
    setSelected(difficultyButtons, 'difficulty', s.difficulty);
    setSelected(themeButtons, 'themeValue', s.theme);
    soundToggle.setAttribute('aria-checked', String(s.sound));

    difficultyRow.hidden = !isVsCpu();
    starterButtons.forEach(function (btn) {
      if (btn.dataset.starter === 'x') btn.textContent = isVsCpu() ? 'You' : 'Player 1';
      if (btn.dataset.starter === 'o') btn.textContent = isVsCpu() ? 'Computer' : 'Player 2';
    });
  }

  // ---------------------------------------------------------------------------
  // Modals (settings + stats share one small controller)
  // ---------------------------------------------------------------------------
  let openModal = null;

  function focusables(root) {
    return Array.from(root.querySelectorAll('button:not([disabled]), [href], input, select, [tabindex]:not([tabindex="-1"])'))
      .filter(function (el) { return el.offsetParent !== null; });
  }

  function showModal(backdrop, opener) {
    soundFX.click(state.settings.sound);
    backdrop.hidden = false;
    openModal = { backdrop: backdrop, opener: opener };
    const first = focusables(backdrop)[0];
    if (first) first.focus();
  }

  function hideModal() {
    if (!openModal) return;
    soundFX.click(state.settings.sound);
    openModal.backdrop.hidden = true;
    const opener = openModal.opener;
    openModal = null;
    if (opener) opener.focus();
  }

  [settingsBackdrop, statsBackdrop].forEach(function (backdrop) {
    backdrop.addEventListener('click', function (event) {
      if (event.target === backdrop || event.target.closest('[data-close]')) hideModal();
    });
  });

  // ---------------------------------------------------------------------------
  // Event listeners
  // ---------------------------------------------------------------------------
  cells.forEach(function (cell) {
    cell.addEventListener('click', handleCellClick);
  });

  newRoundBtn.addEventListener('click', function () { startNewRound(true); });
  undoBtn.addEventListener('click', undoMove);
  hintBtn.addEventListener('click', showHint);

  openSettingsBtn.addEventListener('click', function () { showModal(settingsBackdrop, openSettingsBtn); });
  difficultyBadge.addEventListener('click', function () { showModal(settingsBackdrop, difficultyBadge); });
  openStatsBtn.addEventListener('click', function () {
    renderStats();
    showModal(statsBackdrop, openStatsBtn);
  });

  function onSettingChange(key, value, restart) {
    if (state.settings[key] === value) return;
    state.settings[key] = value;
    saveSettings();
    applySettingsToUI();
    soundFX.click(state.settings.sound);
    if (restart) {
      updateScoresUI();
      startNewRound(false);
    }
  }

  modeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { onSettingChange('mode', btn.dataset.mode, true); });
  });
  starterButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { onSettingChange('starter', btn.dataset.starter, false); });
  });
  difficultyButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { onSettingChange('difficulty', btn.dataset.difficulty, false); });
  });
  themeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () { onSettingChange('theme', btn.dataset.themeValue, false); });
  });

  soundToggle.addEventListener('click', function () {
    state.settings.sound = !state.settings.sound;
    saveSettings();
    applySettingsToUI();
    if (state.settings.sound) soundFX.click(true);
  });

  resetScoresBtn.addEventListener('click', function () {
    state.data.scores[state.settings.mode] = emptyScores();
    saveData();
    updateScoresUI();
    hideModal();
    startNewRound(false);
  });

  clearStatsBtn.addEventListener('click', function () {
    if (!clearStatsBtn.classList.contains('is-armed')) {
      resetConfirm(clearStatsBtn, true);
      return;
    }
    state.data.stats = emptyStats();
    saveData();
    renderStats();
    soundFX.click(state.settings.sound);
  });

  document.addEventListener('keydown', function (event) {
    if (openModal) {
      if (event.key === 'Escape') {
        hideModal();
      } else if (event.key === 'Tab') {
        // Keep focus inside the open dialog.
        const items = focusables(openModal.backdrop);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'r') startNewRound(true);
    else if (key === 'u') undoMove();
    else if (key === 'h') showHint();
  });

  // ---------------------------------------------------------------------------
  // Initial render
  // ---------------------------------------------------------------------------
  applySettingsToUI();
  updateScoresUI();
  startNewRound(false);
})();
