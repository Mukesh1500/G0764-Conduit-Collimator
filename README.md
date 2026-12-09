# G0764: Conduit Collimator

A substation relay-trench vehicle and plasma-beam alignment puzzle game built with HTML5 Canvas, CSS, and vanilla JavaScript.

Navigate futuristic substation relay trenches with your **Plasma-Conduit Collimator**, align parallel particle rays into **Target Apertures**, dodge **Electrical Voltage Surges**, and collect **Energy Tokens** before **Wind Gusts** push lightweight tokens off unguarded ledges across **10 progressive levels**.

---

## Features

- **10 Progressive Levels** with LocalStorage progression tracking and a level selection matrix.
- **Plasma Beam Collimation**: Adjust vehicle position, collimator angle, and beam focus/width (`W` / `S`) to thread parallel rays through narrow conduit slits into target apertures.
- **Multi-Beam Levels (Levels 6–10)**: Switch between 2 or 3 independent collimators (`1`–`3`, `Tab`, or clicking directly on the canvas).
- **Environmental Hazards**:
  - **Electrical Voltage Surges**: Periodic high-voltage zones requiring careful timing.
  - **Wind Gusts & Unguarded Ledges**: Directional wind systems that push lightweight (`!`) energy tokens toward abyss ledges.
  - **Moving Obstacles & Moving Apertures**: Dynamic relay-trench barriers and oscillating targets.
- **Procedural Web Audio SFX**: Built-in `SoundFX` synthesizer with an HUD and menu sound toggle.
- **Live Telemetry HUD**: Tracks energy/health, collected tokens, activated targets, beam alignment status, voltage surge warnings, wind gusts, and level timer.

---

## Controls

| Input | Action |
| --- | --- |
| `←` `→` `↑` `↓` | Move vehicle / adjust vertical & horizontal positioning |
| `A` / `D` | Rotate active collimator angle |
| `W` / `S` | Fine-tune beam alignment & width |
| `Spacebar` | Activate / release plasma beam |
| `Mouse Drag` | Click & drag collimator controls on the canvas |
| `1`–`3` / `Tab` | Switch active collimator (Multi-Beam Levels 6–10) |
| `P` | Pause / Resume |
| `R` | Restart current level |
| `Esc` | Return to Main Menu |

---

## Levels

1. **Basic Beam Alignment** — Stationary conduit and single target aperture.
2. **Introduction to Voltage Surges** — Periodic red electrical surges around the conduit path.
3. **Wind Gust Challenge** — Periodic south wind gusts pushing lightweight tokens toward an unguarded ledge.
4. **Multiple Conduits** — Thread parallel rays through two sequential plasma-conduit sections while guarding the west ledge.
5. **Moving Target Apertures** — Track an oscillating target aperture under north wind gusts.
6. **Dual Beam Challenge** — Align two separate plasma beams (`C1` & `C2`) into their respective apertures.
7. **Advanced Relay Trenches** — Moving obstacles and unpredictable wind intervals across dual ledges.
8. **High Voltage Challenge** — Rapid voltage surges, moving apertures, and narrow alignment tolerances.
9. **Extreme Collimator Challenge** — 95-second time limit combining dual beams, moving apertures, alternating gusts, moving obstacles, and surges.
10. **Ultimate Substation Finale** — 120-second finale requiring three plasma beams (`C1`, `C2`, `C3`) aligned simultaneously.

---

## Getting Started

No build step or external dependencies are required.

1. Clone the repository:
   ```bash
   git clone https://github.com/Mukesh1500/G0764-Conduit-Collimator.git
   cd G0764-Conduit-Collimator
   ```
2. Open `index.html` directly in a modern web browser (or serve the folder with any static HTTP server).

---

## Project Structure

```text
.
├── index.html   # Game shell, HUD, canvas stage, and modal overlays
├── style.css    # Dark substation UI theme, HUD, overlays, and responsive layout
├── script.js    # Audio engine, physics/raycasting, entities, 10 levels, and GameManager
└── README.md    # Project documentation
```
