# Read this first: run the game

## What you need

- Node.js and npm installed. The project was run with Node.js 22 and npm 10; check with `node --version` and `npm --version`.
- A modern browser.
- A PowerShell terminal opened in the repository root (the folder containing `package.json`).

## Start the game

1. If dependencies are not installed yet, run:

   ```powershell
   npm ci
   ```

2. Start the development server:

   ```powershell
   npm run dev
   ```

3. Open the **Local** URL printed in the terminal, usually `http://localhost:5173/`. Leave the terminal running while you play; press `Ctrl+C` there to stop the server.
4. Choose **New Game**, or use a direct level URL such as `http://localhost:5173/?level=duel`. Other level IDs are `prototype`, `hazard`, `move`, and `mirror`. If Vite selects a different port, use the URL it prints.
5. Press a key or click the game to allow browser audio. Press `M` or click the speaker icon to mute or unmute.

## Basic controls

- Arrow keys or WASD: move; Up jumps and Down crouches.
- Shift + direction: careful step.
- Space or Z: draw the sword and attack; Up parries and Down sheathes when the sword is out.
- Esc or P: pause; R: restart from the last checkpoint.
- The main menu's **Controls** option has the full control list.

## Verify changes

Run these from the repository root:

```powershell
npm run typecheck
npm test
npm run build
```

`npm run build` type-checks and creates the production build in `dist`. To preview that build locally, run `npm run preview` and open the URL it prints.

## Documentation

- [Project overview and engine options](./game-development-guide.md)
- [Level design guide](./level-design-guide.md) and [detailed level walkthrough](./howto.md)
- [Backgrounds and lighting](./background-lighting-guide.md)
- [Music and sound](./music-guide.md) and [music implementation notes](./howtoEditMusic.md)
- [Historical build log](./BUILD-LOG.md)
- [Project specifications](../specs/) remain in their original folder.
