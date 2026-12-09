(function () {
  'use strict';

  const STORAGE_KEY = 'ttt_settings';
  const HUMAN = 'X';
  const CPU = 'O';
  const CPU_DELAY_MS = 380;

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

  // DOM References
  const boardEl = document.getElementById('board');
  const cells = Array.from(document.querySelectorAll('.cell'));
  const winLineSvg = document.getElementById('win-line-svg');
  const winLine = document.getElementById('win-line');
  const statusBanner = document.getElementById('status-banner');
  const statusText = document.getElementById('status-text');
  const difficultyBadge = document.getElementById('difficulty-badge');

  const scoreXEl = document.getElementById('score-x');
  const scoreOEl = document.getElementById('score-o');
  const scoreDrawEl = document.getElementById('score-draw');
  const scoreCardX = document.getElementById('score-card-x');
  const scoreCardO = document.getElementById('score-card-o');

  const newRoundBtn = document.getElementById('new-round-btn');
  const resetScoresBtn = document.getElementById('reset-scores-btn');

  // Settings Modal DOM
  const openSettingsBtn = document.getElementById('open-settings-btn');
  const closeSettingsBtn = document.getElementById('close-settings-btn');
  const doneSettingsBtn = document.getElementById('done-settings-btn');
  const settingsBackdrop = document.getElementById('settings-backdrop');
  const difficultyButtons = Array.from(document.querySelectorAll('[data-difficulty]'));
  const themeButtons = Array.from(document.querySelectorAll('[data-theme-value]'));
  const soundToggle = document.getElementById('sound-toggle');

  // Application State
  const state = {
    board: Array(9).fill(null),
    currentTurn: HUMAN,
    isGameOver: false,
    isThinking: false,
    winLineIndices: null,
    cpuTimer: null,
    scores: {
      X: 0,
      O: 0,
      draws: 0,
    },
    settings: loadSettings(),
  };

  function getSystemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function loadSettings() {
    const defaults = {
      theme: getSystemTheme(),
      difficulty: 'medium',
      sound: true,
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        theme: parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : defaults.theme,
        difficulty: DIFFICULTY_LABELS[parsed.difficulty] ? parsed.difficulty : defaults.difficulty,
        sound: typeof parsed.sound === 'boolean' ? parsed.sound : defaults.sound,
      };
    } catch (e) {
      return defaults;
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
    } catch (e) {
      // Ignore storage failures in restricted contexts
    }
  }

  function applySettingsToUI() {
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    difficultyBadge.textContent = DIFFICULTY_LABELS[state.settings.difficulty];

    difficultyButtons.forEach(function (btn) {
      const selected = btn.dataset.difficulty === state.settings.difficulty;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', String(selected));
    });

    themeButtons.forEach(function (btn) {
      const selected = btn.dataset.themeValue === state.settings.theme;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', String(selected));
    });

    soundToggle.setAttribute('aria-checked', String(state.settings.sound));
  }

  // Pure Game Logic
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
      if (result && result.winner === player) {
        return idx;
      }
    }
    return -1;
  }

  function pickRandom(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function minimax(board, depth, isMaximizing) {
    const win = getWinner(board);
    if (win) {
      return win.winner === CPU ? 10 - depth : depth - 10;
    }

    const available = getAvailableMoves(board);
    if (available.length === 0) {
      return 0;
    }

    if (isMaximizing) {
      let best = -Infinity;
      for (let i = 0; i < available.length; i++) {
        const idx = available[i];
        board[idx] = CPU;
        const score = minimax(board, depth + 1, false);
        board[idx] = null;
        if (score > best) best = score;
      }
      return best;
    } else {
      let best = Infinity;
      for (let i = 0; i < available.length; i++) {
        const idx = available[i];
        board[idx] = HUMAN;
        const score = minimax(board, depth + 1, true);
        board[idx] = null;
        if (score < best) best = score;
      }
      return best;
    }
  }

  function getBestMoveMinimax(board) {
    const available = getAvailableMoves(board);
    if (available.length === 9) {
      return pickRandom([0, 2, 4, 6, 8]);
    }

    let bestScore = -Infinity;
    let bestMoves = [];

    for (let i = 0; i < available.length; i++) {
      const idx = available[i];
      board[idx] = CPU;
      const score = minimax(board, 0, false);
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

    if (difficulty === 'easy') {
      return pickRandom(available);
    }

    if (difficulty === 'medium') {
      const winMove = findWinningMove(board, CPU);
      if (winMove !== -1) return winMove;

      const blockMove = findWinningMove(board, HUMAN);
      if (blockMove !== -1) return blockMove;

      if (board[4] === null && Math.random() < 0.65) {
        return 4;
      }
      return pickRandom(available);
    }

    // Hard: unbeatable Minimax
    return getBestMoveMinimax(board);
  }

  // Rendering Helpers
  function createMarkSVG(player) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('aria-hidden', 'true');

    if (player === HUMAN) {
      svg.classList.add('mark-x');
      const l1 = document.createElementNS(svgNS, 'line');
      l1.setAttribute('x1', '20');
      l1.setAttribute('y1', '20');
      l1.setAttribute('x2', '80');
      l1.setAttribute('y2', '80');

      const l2 = document.createElementNS(svgNS, 'line');
      l2.setAttribute('x1', '80');
      l2.setAttribute('y1', '20');
      l2.setAttribute('x2', '20');
      l2.setAttribute('y2', '80');

      svg.appendChild(l1);
      svg.appendChild(l2);
    } else {
      svg.classList.add('mark-o');
      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '50');
      circle.setAttribute('cy', '50');
      circle.setAttribute('r', '34');
      svg.appendChild(circle);
    }

    return svg;
  }

  function updateCellUI(index) {
    const cell = cells[index];
    const value = state.board[index];
    const row = Math.floor(index / 3) + 1;
    const col = (index % 3) + 1;

    cell.innerHTML = '';
    cell.classList.remove('is-x', 'is-o', 'is-winning');

    if (value) {
      cell.classList.add(value === HUMAN ? 'is-x' : 'is-o');
      cell.appendChild(createMarkSVG(value));
      cell.disabled = true;
      cell.setAttribute('aria-label', 'Row ' + row + ', Column ' + col + ', ' + value);
    } else {
      cell.disabled = state.isGameOver || state.isThinking;
      cell.setAttribute('aria-label', 'Row ' + row + ', Column ' + col + ', empty');
    }
  }

  function updateBoardInteractivity() {
    for (let i = 0; i < cells.length; i++) {
      const occupied = state.board[i] !== null;
      cells[i].disabled = occupied || state.isGameOver || state.isThinking;
    }
  }

  function drawWinLine(lineIndices) {
    if (!lineIndices) return;
    const boardRect = boardEl.getBoundingClientRect();
    const startRect = cells[lineIndices[0]].getBoundingClientRect();
    const endRect = cells[lineIndices[2]].getBoundingClientRect();

    if (!boardRect.width || !boardRect.height) return;

    const x1 = startRect.left - boardRect.left + startRect.width / 2;
    const y1 = startRect.top - boardRect.top + startRect.height / 2;
    const x2 = endRect.left - boardRect.left + endRect.width / 2;
    const y2 = endRect.top - boardRect.top + endRect.height / 2;

    winLineSvg.setAttribute('viewBox', '0 0 ' + boardRect.width + ' ' + boardRect.height);
    winLine.setAttribute('x1', x1.toFixed(1));
    winLine.setAttribute('y1', y1.toFixed(1));
    winLine.setAttribute('x2', x2.toFixed(1));
    winLine.setAttribute('y2', y2.toFixed(1));

    winLine.classList.remove('is-visible');
    void winLine.offsetWidth;
    winLine.classList.add('is-visible');
  }

  function clearWinLine() {
    winLine.classList.remove('is-visible');
  }

  function updateScoresUI() {
    scoreXEl.textContent = String(state.scores.X);
    scoreOEl.textContent = String(state.scores.O);
    scoreDrawEl.textContent = String(state.scores.draws);
  }

  function updateStatusUI(message, variant) {
    statusText.textContent = message;
    statusBanner.classList.remove('is-win', 'is-loss');
    if (variant) {
      statusBanner.classList.add(variant);
    }

    scoreCardX.classList.toggle('is-active', !state.isGameOver && state.currentTurn === HUMAN);
    scoreCardO.classList.toggle('is-active', !state.isGameOver && state.currentTurn === CPU);
  }

  // Game Flow
  function placeMark(index, player) {
    state.board[index] = player;
    updateCellUI(index);
    soundFX.move(player, state.settings.sound);

    const winResult = getWinner(state.board);
    if (winResult) {
      state.isGameOver = true;
      state.isThinking = false;
      state.winLineIndices = winResult.line;

      winResult.line.forEach(function (idx) {
        cells[idx].classList.add('is-winning');
      });
      drawWinLine(winResult.line);
      updateBoardInteractivity();

      if (winResult.winner === HUMAN) {
        state.scores.X += 1;
        updateScoresUI();
        updateStatusUI('You win!', 'is-win');
        soundFX.win(state.settings.sound);
      } else {
        state.scores.O += 1;
        updateScoresUI();
        updateStatusUI('Computer wins!', 'is-loss');
        soundFX.loss(state.settings.sound);
      }
      return true;
    }

    if (getAvailableMoves(state.board).length === 0) {
      state.isGameOver = true;
      state.isThinking = false;
      state.scores.draws += 1;
      updateScoresUI();
      updateBoardInteractivity();
      updateStatusUI("It's a draw!", null);
      soundFX.draw(state.settings.sound);
      return true;
    }

    return false;
  }

  function triggerComputerTurn() {
    state.currentTurn = CPU;
    state.isThinking = true;
    updateBoardInteractivity();
    updateStatusUI('Computer is thinking...', null);

    state.cpuTimer = window.setTimeout(function () {
      state.cpuTimer = null;
      if (state.isGameOver) return;

      const moveIndex = getComputerMove(state.board.slice(), state.settings.difficulty);
      state.isThinking = false;

      if (moveIndex !== -1) {
        const finished = placeMark(moveIndex, CPU);
        if (!finished) {
          state.currentTurn = HUMAN;
          updateBoardInteractivity();
          updateStatusUI('Your turn', null);
        }
      }
    }, CPU_DELAY_MS);
  }

  function handleCellClick(event) {
    const cell = event.currentTarget;
    const index = Number(cell.dataset.index);

    if (state.isGameOver || state.isThinking || state.board[index] !== null) {
      return;
    }

    const finished = placeMark(index, HUMAN);
    if (!finished) {
      triggerComputerTurn();
    }
  }

  function startNewRound(playSound) {
    if (state.cpuTimer !== null) {
      clearTimeout(state.cpuTimer);
      state.cpuTimer = null;
    }

    state.board = Array(9).fill(null);
    state.currentTurn = HUMAN;
    state.isGameOver = false;
    state.isThinking = false;
    state.winLineIndices = null;

    clearWinLine();
    for (let i = 0; i < cells.length; i++) {
      updateCellUI(i);
    }
    updateStatusUI('Your turn', null);

    if (playSound) {
      soundFX.click(state.settings.sound);
    }
  }

  function resetScores() {
    state.scores.X = 0;
    state.scores.O = 0;
    state.scores.draws = 0;
    updateScoresUI();
    startNewRound(true);
  }

  // Settings Modal Controls
  function openSettings() {
    soundFX.click(state.settings.sound);
    settingsBackdrop.hidden = false;
    closeSettingsBtn.focus();
  }

  function closeSettings() {
    if (settingsBackdrop.hidden) return;
    soundFX.click(state.settings.sound);
    settingsBackdrop.hidden = true;
    openSettingsBtn.focus();
  }

  // Event Listeners
  cells.forEach(function (cell) {
    cell.addEventListener('click', handleCellClick);
  });

  newRoundBtn.addEventListener('click', function () {
    startNewRound(true);
  });

  resetScoresBtn.addEventListener('click', resetScores);

  openSettingsBtn.addEventListener('click', openSettings);
  closeSettingsBtn.addEventListener('click', closeSettings);
  doneSettingsBtn.addEventListener('click', closeSettings);

  settingsBackdrop.addEventListener('click', function (event) {
    if (event.target === settingsBackdrop) {
      closeSettings();
    }
  });

  difficultyButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const next = btn.dataset.difficulty;
      if (state.settings.difficulty === next) return;
      state.settings.difficulty = next;
      saveSettings();
      applySettingsToUI();
      soundFX.click(state.settings.sound);
    });
  });

  themeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const next = btn.dataset.themeValue;
      if (state.settings.theme === next) return;
      state.settings.theme = next;
      saveSettings();
      applySettingsToUI();
      soundFX.click(state.settings.sound);
    });
  });

  soundToggle.addEventListener('click', function () {
    state.settings.sound = !state.settings.sound;
    saveSettings();
    applySettingsToUI();
    if (state.settings.sound) {
      soundFX.click(true);
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !settingsBackdrop.hidden) {
      closeSettings();
    } else if (
      (event.key === 'r' || event.key === 'R') &&
      settingsBackdrop.hidden &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      startNewRound(true);
    }
  });

  window.addEventListener('resize', function () {
    if (state.winLineIndices) {
      drawWinLine(state.winLineIndices);
    }
  });

  // Initial Render
  applySettingsToUI();
  updateScoresUI();
  startNewRound(false);
})();
