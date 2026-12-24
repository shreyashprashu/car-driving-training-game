# How Half Clutch is built

The rule that keeps it easy to grow: **content is data, the engine knows no names.** The engine never mentions Ranchi or the Sonet. It reads them from files listed in `src/data/registry.ts`.

```
src/
  data/      cars, cities, traffic types, lessons, languages. Content plugs in here
  core/      physics, roads, traffic, worlds. Plain maths, no screen, no browser
  game/      one drive: rules, lessons, instructor, coach, hazards, demo driver
  app/       Session (one drive from start to finish) and saved progress
  render/    draws a drive with three.js. Only reads from core and game
  ui/        menus, pedals, gear gate, wheel, animated hand
  input/     touch, keys, controller and tilt become the same five numbers
  audio/     engine, horns and rain made by code; the guide speaks from recordings in public/vo
  main.ts    connects the parts and runs the clock
```

`core` and `game` never touch the screen, so the tests can drive whole lessons at many times real speed.

## One drive, step by step

1. The menu makes a `Plan`: a lesson id, or a free drive with place, time of day and traffic. It also carries the chosen car and city.
2. `Session` builds a `World` (city, highway or practice ground), a `Drive` (car, traffic, law) and the lesson.
3. Physics runs in fixed small steps. Drawing runs as fast as the screen allows and blends between steps, so a slow phone drives the same car as a fast one.
4. `Drive` reports events such as `stall`, `hit`, `fine`, `close` and `gear`. The coach, sound, voice and screen react to them.

## The car

`core/car.ts` simulates the engine speed and the wheel speed separately. The clutch joins them with a limited grip that grows as the pedal comes up. Stalling, creeping at the bite, rolling back on a slope and engine braking all come out of that one model. Nothing is scripted.

## Traffic

Every drive uses a new random seed. Each road user has its own speed, patience and habits taken from its type in `data/traffic/types.ts`. Vehicles choose a sideways position as well as a lane, which is how motorbikes slip past on both sides. `game/director.ts` adds sudden events (someone steps out, an auto stops, a bike filters past) at a rate that follows the learner's level.

## Lessons and the instructor

A lesson is a list of steps. Each step has a sentence, a check for "done" and, if needed, a path. `game/instructor.ts` looks at the real state of the car and works out the next thing a learner's hands and feet should do. The animated hand shows exactly that. This is why the hand stays right even after a mistake.

## Speed

`render/stage.ts` has three quality levels. The game picks one, watches the frame time and moves down or up. Buildings and road pieces are drawn in tiles near the car, repeated objects are drawn in one go, and tiles are built a little at a time.

## Tests

| File | What it guards |
|---|---|
| `car` | Bite, stall, creep, hill hold, gears, braking distances |
| `world`, `traffic` | Roads connect, traffic flows, nobody drives through the player |
| `lessons`, `roads` | A robot driver can finish all 24 lessons |
| `obey` | A beginner who only copies the animated hand finishes the practice lessons |
| `monkey` | Random key bashing in every world never breaks anything |
| `content`, `text` | New cars, cities, lessons and translations are complete |
| `coach` | Progress, review timing and saved data |

Browser tools in `tools/`: `see.mjs` (photos), `obey.mjs` (a beginner with real touches or keys), `soak.mjs` (memory and frame time over many drives), `ride.mjs` (demo driver with photos).
