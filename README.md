# Half Clutch

A 3D game that teaches manual driving on real Indian roads. It runs in the browser on a phone, tablet or computer. The Android app is a thin shell around the same game.

Version 1 has one car (matte black Sonet HTK Plus, 5-speed manual), one city (Ranchi, built from the real map), a hill highway, a practice ground and 24 lessons, in English and Hindi.

## Run it

```bash
npm install
```
```bash
npm run dev
```
Then open http://127.0.0.1:5188.

| Command | What it does |
|---|---|
| `npm test` | Runs every check, including robot drivers that finish all 24 lessons |
| `npm run build` | Makes the finished website in `dist/`. Any static web host can serve it |
| `npm run preview` | Opens the finished website at http://127.0.0.1:5189 |
| `npm run android` | Builds the game and puts it inside the Android project. See [android/README.md](android/README.md) |
| `npm run voice` | Records sentences that have no recording yet. Needs `OPENAI_API_KEY` in the environment; the key is never stored |
| `npm run city:fetch -- <id>` | Downloads the map data for a city |
| `npm run city -- <id>` | Turns that data into a drivable city |

## Computer keys

| Key | Action |
|---|---|
| ↑ ↓ ← → or W S A D | Accelerator, brake, steering |
| Space or Shift | Clutch. Letting go releases it slowly through the bite |
| 1 to 5, R, N | Gears |
| F, G, B, H | Handbrake, engine, seat belt, horn (P and I work too) |
| Z, X | Left and right indicator |
| C (hold) | Hold the clutch exactly at the bite |
| V, L, Esc | Camera, lights, pause |
| Backspace | Put the car back on the road |

A game controller works too.

## Read next

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the parts fit together
- [docs/ADDING.md](docs/ADDING.md): add a car, a city, a lesson or a language

## Credits

Map data © OpenStreetMap contributors, under the Open Database Licence. The game must keep showing this line. Fonts: Khand and Mukta, SIL Open Font Licence. 3D engine: three.js, MIT. All models, textures and effect sounds are made by code in this project. The guide's voice is AI-generated with OpenAI speech; the game says so under Settings, and that line must stay.
