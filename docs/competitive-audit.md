# Product surface audit

This is a repository-local product review, not a claim about independently tested competitor products. Findings below come from the current application source and public-source scan log.

## Confirmed product surface

- Four primary player areas are assembled in `partials/app-screen.html`.
- Calculator presets and event rates are maintained in `js/calc-configs.js`.
- The offline shell caches same-origin app assets and all supported locale packs; external OCR scripts and training data stay network-only.
- Player-entered planner fields use the existing versioned local player-state flow.

## Roadmap opportunities

- **Offline OCR recovery:** OCR runtime and language data are loaded from external CDNs only after a scan. Add a clear, localized offline/network retry path and verify it without caching user images.
- **Evidence-linked estimates:** Some player inputs and time/power gains depend on values checked in game. Keep estimates tied to player-entered evidence and avoid silently substituting sample data.
- **Intel confidence:** Public-source scans can return zero signals. Show source freshness and distinguish “no signal found” from a verified absence before proposing game-data changes.
