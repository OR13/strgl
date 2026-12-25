# strgl

A tiny pixel art strategy game. Two AI towns, Good and Evil, gather, build and send waves at each other. You only choose the upgrades.

## Play locally

    npm start

Then open http://localhost:8080. There is nothing to install or build; Node is only used to serve the files.

## Controls

| Input | Action |
| --- | --- |
| Click an upgrade, or its key | Learn it |
| Drag, arrow keys, minimap | Move the camera (Follow turns off) |
| Wheel or pinch | Zoom |
| Space | Pause |
| P | Pixel size: 3, 4, 2, raw 3D |

## How it fits together

- `src/data.js`: every number, unit, building and upgrade. Start here to tune.
- `src/sim.js`, `src/map.js`: the game itself, with no rendering, so it also runs in Node.
- `src/models.js`: units and buildings made from instanced boxes, cones and drums.
- `src/view.js`: scene, day and night, lights, particles, camera.
- `src/post.js`: the pixelizer. Renders 3D into a small target, then adds outlines, bloom, dithering and a fixed palette.
- `src/main.js`: HUD, input and the main loop.

`npm test` checks the rules. `npm run balance` plays 200 AI matches and reports win rates.

Bundled: [three.js](https://threejs.org) (MIT), Jacquard 12 and Jersey 10 fonts (OFL).
