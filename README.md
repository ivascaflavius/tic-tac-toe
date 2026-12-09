# Tic-Tac-Toe

A clean, responsive Tic-Tac-Toe web app built with plain HTML, CSS, and JavaScript — ready for GitHub Pages with zero build steps.

## Features
- **Play vs Computer** with 3 difficulty levels:
  - **Easy**: Random moves
  - **Medium**: Blocks immediate threats and takes winning moves
  - **Hard**: Unbeatable Minimax AI
- **Settings Menu**:
  - **Theme**: Light & Dark mode (persisted in `localStorage`)
  - **Difficulty**: Easy, Medium, Hard
  - **Sound Effects**: On / Off (synthesized with the Web Audio API)
- **Scoreboard & Animations**: Animated SVG X/O strokes and winning strike-through line.

## Run Locally
Open `index.html` directly in your browser, or serve it with any static file server:

```bash
python3 -m http.server 8080
```

## Deploy to GitHub Pages
1. Push this repository to GitHub (`main` branch).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
