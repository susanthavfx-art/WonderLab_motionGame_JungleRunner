# Standalone motion game

## Run
Use Node.js 22+. Run `npm install`, then `npm run dev`. For production: `npm run build`, then serve **dist/** over HTTPS (`npm run preview` for local testing). Do not double-click index.html: file:// is unsupported. Camera requires HTTPS or localhost, permission and full-body framing. First npm install requires internet; pose runtime/model files are bundled locally by Vite. Never enable a camera automatically.

## Play and safety
Choose Enable webcam or Use keyboard instead. Calibrate with head, hands, knees and feet visible; retain countdown/tracking-loss pause. A/D: lanes, Space: jump, S: duck, W: run in run-in-place mode. Escape pauses. The 1,000-point goal is an optional score challenge; the original 60-second and lives-based ending rules are unchanged. Optional synthesized pickup and collision sounds are off until enabled. Check safe movement space, framing, jump choice and collisions before an event. No recordings or browser projects are exported.

## Tests
Run `npm test` for simulation and synthetic motion-landmark regression tests. These do not replace testing webcam permission, real body tracking and movement on the actual event device.

## Edit
- game.json: exported settings, branding, animation mappings and only assigned assets. Missing slots use generated geometry.
- src/runner-game.js: gameplay rules/scoring.
- src/motion/: tracking, detection and hands-free safety.
- src/runner.js, src/assets/*-view.js, src/style.css: visuals; keep collision rules independent.
- src/main.js: shared player controller; src/projects/host.js: standalone asset hydration. No IndexedDB/library/editor modules are included. Non-player diagnostic bindings remain hidden in the shared controller shell.
- public/game-assets/: content-addressed assigned files. Update game.json SHA-256 and size if replacing files (or re-export). This is a snapshot, not a two-way sync with WonderLab.

## GitHub
Create an empty repo, copy/extract this project's files, then commit/push (exclude node_modules and dist). Build via npm install and npm run build; publish dist using GitHub Actions/Pages or another static HTTPS host. Relative asset paths support project subdirectories. No GitHub credentials or automatic upload are included.

## Rights
Retain CREDITS.txt and licenses/ in source and client delivery. Review rights to all supplied assets. Export includes current unsaved edits, not a backup of the studio library. Camera data/calibration/session scores are not exported. Test on your event device before deployment.
