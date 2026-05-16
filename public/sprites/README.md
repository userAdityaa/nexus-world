# Runtime sprite assets

Phaser loads character sheets from URLs like `/sprites/male1.png` (see `src/game/scenes/MainScene.ts`). The landing UI uses `/sprites/char_male1.png`, etc. (see `src/pages/index.tsx`).

Place the exported game sprites in this folder so those paths resolve when you run the Vite dev server. Design-time reference renders and mockups live under `assets/design/`.
