# Adding things

## A car

1. Copy `src/data/cars/sonet-htk-plus.ts`, change the numbers and give it a new `id`.
2. Add it to `CARS` in `src/data/registry.ts`. A car picker appears in Settings by itself.
3. Its 3D body: copy `src/render/sonet.ts`, then add one line to `CAR` in `src/render/stage.ts`. Until then the new car uses the Sonet's body.
4. Check that every lesson still works with it. The practice gates are laid out for a car about 1.8 m wide and 4 m long, so a much bigger car may need wider ones.

```bash
CAR=your-car-id npm test
```

## A city

1. Copy `tools/cities/ranchi.config.mjs`. Set the centre point, the size, the signals and the places players can start from. Positions are in metres east and north of the centre.
2. Download and build the map. The builder also writes a `.preview.html` picture so you can check it.

```bash
npm run city:fetch -- patna
```
```bash
npm run city -- patna
```
3. Copy `src/data/cities/ranchi.ts`. Set the name, the plate (`BR01`), the home place, the shop signs and the traffic mix.
4. Add it to `CITIES` in `src/data/registry.ts`. The Free drive page shows it by itself.
5. Lessons that belong to one city say so with `city: 'ranchi'`. Write new ones for the new city if you like.

This path was tried with a piece of Patna: map, traffic, signs and navigation all worked without touching the engine. The trial map was then removed.

## A lesson

Add an entry to a file in `src/data/lessons/`. The menu, the progress page and the tests pick it up.

```ts
{ id: 'myparking', chapter: 3, skills: ['parking', 'reverse'], mins: 4, world: 'ground',
  title: T('Tight spot', 'तंग जगह'), goal: T('Park between two cars.', 'दो गाड़ियों के बीच पार्क करें।'),
  setup(k) {
    k.at(-4, -20, 0);                     // where the car starts: x, z, heading
    k.step({ say: T('Drive into the box', 'डिब्बे में जाएँ'), ok: c => still(c) && inBox(c), path: c => turtle(c).go(20, 3).stop().legs });
  },
  score(m, c) { ... } }
```

The board sentence (`say`) must stay under 68 letters in English and 72 in Hindi. The tests check this.

Useful step options:

- `path`: the line a careful driver takes. The animated hand and "Show me" both follow it.
- `guide`: what the hand shows, when a path is not enough.
- `limit`: returns a sentence when the learner has gone wrong. The step then starts again.
- `back: 2`: for steps that need a rolling car. A retry starts two steps earlier, and "Show me" starts at speed.
- `solo`: the learner tries alone first. The hand helps only after a failed try or a long wait.

## A traffic type

Add a line to `src/data/traffic/types.ts`, a shape in `src/render/vehicles.ts`, and use its id in a city's `mix`.

## A language

Every sentence is written as `T('English', 'हिन्दी')`. For a third language, add the field to `Text` in `src/core/types.ts`. The type checker then lists every sentence that still needs a translation.

## The voice

Every sentence the guide says is a recording. After you add or change a lesson text, record the new sentences:

```bash
OPENAI_API_KEY=your-key npm run voice
```

Only missing sentences are recorded, in English and Hindi, and packed into `public/vo`. The key is read from the environment and never saved, so keep it out of the project. `npm test` fails and names a sentence that still needs a recording.
