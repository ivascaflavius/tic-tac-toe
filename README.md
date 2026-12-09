# Tic-Tac-Toe

Tic-Tac-Toe on a sheet of graph paper (or a chalkboard), built with plain HTML, CSS, and JavaScript — ready for GitHub Pages with zero build steps.

**▶ Play it here: [ivascaflavius.github.io/tic-tac-toe](https://ivascaflavius.github.io/tic-tac-toe/)**

Source: [github.com/ivascaflavius/tic-tac-toe](https://github.com/ivascaflavius/tic-tac-toe)

## Features
- **Play the computer or a friend**
  - **Computer** with 3 difficulty levels — Easy (random), Medium (wins and blocks), Hard (unbeatable Minimax)
  - **A friend** on the same device (pass and play)
- **Who goes first**: you, the other side, or take turns each round
- **Undo** (`U`) — takes back your move and the computer's reply
- **Hint** (`H`) — marks the best square for whoever is to move
- **Saved scoreboard and stats** — scores persist per mode; stats track played / won / lost / drawn, win rate, and win streaks for each difficulty (all in `localStorage`)
- **Hand-drawn look** — every grid line and mark is drawn with a slight random wobble, scores are kept as tally marks, and wins get a highlighter swipe
- **Settings**: Paper or Chalk surface, sound effects on/off (synthesized with the Web Audio API)
- Keyboard: `R` new round, `U` undo, `H` hint, `Esc` closes dialogs

## Run Locally
Open `index.html` directly in your browser, or serve it with any static file server:

```bash
python3 -m http.server 8080
```

## Deploy to GitHub Pages
1. Push this repository to GitHub (`main` branch).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
4. After a minute or two the game is live at https://ivascaflavius.github.io/tic-tac-toe/
