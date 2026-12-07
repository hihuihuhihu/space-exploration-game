// HELIX DRIFT — every tuning number and colour in one place.
// The world is a 3400x2400 star system; the camera follows the ship and the
// renderer scales a 1280x720 logical view to the window, so no rule below
// depends on the screen size.

export const WORLD = { width: 3400, height: 2400, cx: 1700, cy: 1200 };
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  radius: 13,
  thrust: 260, // px/s^2
  maxSpeed: 320,
  turn: 3.4, // rad/s
  brake: 0.9, // velocity kept per second while braking
  fuelBurn: 1.4, // per second of thrust
  fuelMax: 100,
  hullMax: 100,
  scanRange: 150,
  dockRange: 120,
  mineRange: 110,
};

export const BEST_KEY = 'helix-drift.best';

// The Helix system: the sun at the centre, eight named worlds on slow orbits,
// three derelict stations and one anomaly. Each world has its own palette,
// a resource it yields, and a one-line survey note the log records.
export const PLANETS = [
  { name: 'Veyra Prime', kind: 'Ocean world', orbit: 330, radius: 52, angle: 0.6, speed: 0.020, base: '#2f7fd0', deep: '#123a6b', accent: '#7fd4ff', ring: false, yield: { helium: 6, credits: 120 }, note: 'Shallow seas hide vent fields rich in helium-3.' },
  { name: 'Kargath', kind: 'Volcanic world', orbit: 470, radius: 40, angle: 2.4, speed: 0.016, base: '#d0542f', deep: '#571505', accent: '#ffb347', ring: false, yield: { crystal: 4, credits: 150 }, note: 'Lava tubes glitter with xenocrystals — and with heat.' },
  { name: 'Sable-9', kind: 'Desert world', orbit: 610, radius: 46, angle: 4.1, speed: 0.013, base: '#d9a441', deep: '#6b4a12', accent: '#ffe9a8', ring: false, yield: { salvage: 8, credits: 100 }, note: 'Buried wrecks under the dunes. Salvage crews dream of this place.' },
  { name: 'Ilyss', kind: 'Ice world', orbit: 760, radius: 44, angle: 5.3, speed: 0.011, base: '#9fd8e8', deep: '#2b5d75', accent: '#ffffff', ring: false, yield: { helium: 8, credits: 130 }, note: 'Frozen methane lakes. Beautiful, silent, and very cold.' },
  { name: 'Thorne', kind: 'Ringed gas giant', orbit: 950, radius: 86, angle: 1.3, speed: 0.008, base: '#c98a4b', deep: '#5f3a17', accent: '#f2c98a', ring: true, yield: { helium: 12, credits: 180 }, note: 'Its rings are a shepherd\'s graveyard of old freighters.' },
  { name: 'Mirell', kind: 'Jungle world', orbit: 1120, radius: 50, angle: 3.5, speed: 0.007, base: '#3f9e57', deep: '#123d20', accent: '#a8f0b0', ring: false, yield: { crystal: 6, credits: 160 }, note: 'Canopy spores glow at night. The air is not breathable. The view is.' },
  { name: 'Vask', kind: 'Iron world', orbit: 1290, radius: 38, angle: 0.2, speed: 0.006, base: '#8a8f99', deep: '#33363d', accent: '#d7dce6', ring: false, yield: { salvage: 12, credits: 140 }, note: 'A stripped core. Every crater is an old mine someone walked away from.' },
  { name: 'Nyx', kind: 'Dark world', orbit: 1450, radius: 42, angle: 2.9, speed: 0.005, base: '#5b4a8a', deep: '#1d1438', accent: '#c9b8ff', ring: false, yield: { crystal: 8, credits: 200 }, note: 'It never sees its sun. Something down there hums at 40 hertz.' },
];

export const STATIONS = [
  { name: 'Kestrel Anchorage', kind: 'Home station', x: 1700, y: 860, home: true, note: 'Home. Fuel, repairs and a warm bunk. Dock to refuel and patch the hull.' },
  { name: 'Derelict Meridian', kind: 'Derelict station', x: 2350, y: 1650, home: false, note: 'Dead for eleven years. Her holds are still sealed — and still full.' },
  { name: 'Derelict Halcyon', kind: 'Derelict station', x: 950, y: 1750, home: false, note: 'Her beacon still blinks. Her crew log ends mid-sentence.' },
];

export const ANOMALY = { name: 'The Helix Anomaly', x: 2750, y: 620, radius: 46, note: 'A knot in space itself. Charting it is worth a fortune — if it lets you.' };

// Five contracts. Finish all five and the mission is complete.
export const CONTRACTS = [
  { id: 'survey', text: 'Survey 3 worlds', target: 3, done: (s) => s.surveyed },
  { id: 'mine', text: 'Mine 10 salvage', target: 10, done: (s) => s.mined },
  { id: 'derelict', text: 'Board a derelict', target: 1, done: (s) => s.derelicts },
  { id: 'anomaly', text: 'Chart the anomaly', target: 1, done: (s) => s.anomalyDone },
  { id: 'credits', text: 'Earn 500 credits', target: 500, done: (s) => s.ship.credits },
];

export const ASTEROIDS = { count: 42, beltInner: 520, beltOuter: 900, minR: 7, maxR: 20, mineYield: 2 };

export const PALETTE = {
  backdrop: '#05060f',
  panel: '#0a1020', // opaque: a bright world object must never show through a HUD panel (v3 survey-shot defect)
  panelEdge: '#2c3d63',
  text: '#eef1f5',
  muted: '#93a1bd',
  gold: '#f2c94c',
  cyan: '#4fc3f7',
  green: '#5fd68a',
  red: '#e5534b',
  orange: '#ff9a3d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
