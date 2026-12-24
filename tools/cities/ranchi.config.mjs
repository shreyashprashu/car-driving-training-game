// Compiler config for one city. To add a city: copy this file, change the numbers, run `npm run city -- <id>`.
export default {
  id: 'ranchi',
  raw: ['ranchi_raw.json', 'ranchi_buildings.json'],
  origin: { lat: 23.3703, lon: 85.3250 },            // metres are measured from here (Albert Ekka Chowk)
  bounds: { x0: -1020, x1: 780, n0: -640, n1: 1030 }, // east/north extents of the drivable area
  tile: 120,
  // width = full paved width in metres, foot = footpath width, park = share of kerb used by parked vehicles
  roads: {
    primary:      { two: 13, one: 7.4, foot: 2.2, speed: 45, park: .12, rank: 4 },
    primary_link: { two: 6,  one: 5.5, foot: 1.6, speed: 30, park: 0, rank: 4 },
    secondary:    { two: 9.5, one: 7.4, foot: 2.2, speed: 40, park: .2, rank: 3 },
    tertiary:     { two: 8,  one: 6.5, foot: 1.6, speed: 35, park: .22, rank: 2 },
    unclassified: { two: 7.4, one: 6.6, foot: 1.6, speed: 32, park: .15, rank: 2 },
    residential:  { two: 5.8, one: 5.2, foot: .7, speed: 22, park: .06, rank: 1 },
  },
  junctions: [ // signals: name + centre (east,north) + radius that groups its nodes
    { name: 'Shaheed Chowk', x: -170, n: 92, r: 34 },
    { name: 'Circular Road Junction', x: 348, n: 868, r: 34 },
    { name: 'Line Tank Junction', x: 652, n: 118, r: 28 },
    { name: 'Purulia Road Junction', x: -20, n: -170, r: 30 },
    { name: 'Purulia Road East', x: 580, n: -205, r: 30 },
  ],
  // statues stand on the nearest roundabout island (n = metres north of the origin)
  statues: [{ t: 'ekka', x: 0, n: -25, h: 0 }],
  places: [ // spawn points / destinations shown to the player
    { id: 'ekka', name: { en: 'Albert Ekka Chowk', hi: 'अल्बर्ट एक्का चौक' }, x: 0, n: -15 },
    { id: 'kutchery', name: { en: 'Kutchery Chowk', hi: 'कचहरी चौक' }, x: 12, n: 955 },
    { id: 'shaheed', name: { en: 'Shaheed Chowk', hi: 'शहीद चौक' }, x: -170, n: 92 },
    { id: 'lake', name: { en: 'Bada Talab (Ranchi Lake)', hi: 'बड़ा तालाब' }, x: -640, n: -545 },
    { id: 'purulia', name: { en: 'Purulia Road', hi: 'पुरुलिया रोड' }, x: 300, n: -195 },
    { id: 'circular', name: { en: 'Circular Road', hi: 'सर्कुलर रोड' }, x: 560, n: 760 },
    { id: 'linetank', name: { en: 'Line Tank Road', hi: 'लाइन टैंक रोड' }, x: 200, n: 380 },
  ],
};
