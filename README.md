# XLR HUB · Dreamer

An interactive 14-track album by LO.KRAIN. Select a song, then use the mixer to listen to its individual stems and try the different listening modes.

The site runs as static HTML, CSS and JavaScript. To preview it locally, run `python3 -m http.server 8000` from the repository root and open `http://localhost:8000/`.

GitHub Pages serves the root of the `main` branch. Track data lives in `src/tracks.js`, and artwork and stems live under `songs/`.

Concert sound effects are CC0 recordings from Freesound. See `src/pop-in.js` for the original recording links.
