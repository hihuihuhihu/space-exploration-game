// The screenshot scenes behind ?shot=play|survey|title|complete. Each one plays
// the real rules forward from a fresh world, steered by an autopilot that picks
// the next unsurveyed world, flies to it, surveys it, mines asteroids on the
// way, boards a derelict and charts the anomaly — so every frame is what a
// real game looks like, and the same seed always gives the same frame.
import { SHIP, STEP } from './config.js';
import { SCREEN_COMPLETE, SCREEN_PLAY, SCREEN_SURVEY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 26;
const LIMIT_SECONDS = 600;

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Steer toward (tx, ty) and stop `stop` px short of it: turn to face it,
 * thrust when lined up and still far, brake once inside the standoff.
 * Flying into a planet's centre is how ships die, so the pilot never does.
 */
function steerTo(state, tx, ty, stop) {
  const ship = state.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  const want = Math.atan2(dy, dx);
  const diff = angleDiff(want, ship.angle);
  const speed = Math.hypot(ship.vx, ship.vy);
  return {
    turn: Math.abs(diff) < 0.08 ? 0 : diff > 0 ? 1 : -1,
    thrust: Math.abs(diff) < 0.6 && dist > stop + 40 ? 1 : 0,
    brake: dist < stop + 120 && speed > 60 ? 1 : 0,
  };
}

/**
 * The autopilot's next goal: refuel first, then survey three worlds, mine
 * the belt, finish the surveys, board a derelict, chart the anomaly.
 */
function pickGoal(world) {
  const state = world.state;
  const ship = state.ship;
  if (ship.fuel < 30) {
    const home = state.stations[0];
    return { kind: 'dock', x: home.x, y: home.y, stop: 60 };
  }
  if (state.surveyed < 3) {
    for (const p of state.planets) {
      if (!p.surveyed) {
        const pos = world.planetPos(p);
        return { kind: 'survey', x: pos.x, y: pos.y, planet: p, stop: p.radius + SHIP.scanRange - 40 };
      }
    }
  }
  if (state.mined < 10) {
    const rock = world.nearestAsteroid();
    if (rock) return { kind: 'mine', x: rock.rock.x, y: rock.rock.y, stop: 40 };
  }
  for (const p of state.planets) {
    if (!p.surveyed) {
      const pos = world.planetPos(p);
      return { kind: 'survey', x: pos.x, y: pos.y, planet: p, stop: p.radius + SHIP.scanRange - 40 };
    }
  }
  for (const s of state.stations) {
    if (!s.home && !s.boarded) return { kind: 'dock', x: s.x, y: s.y, stop: 60 };
  }
  if (!state.anomaly.charted) return { kind: 'anomaly', x: state.anomaly.x, y: state.anomaly.y, stop: state.anomaly.radius + SHIP.scanRange - 40 };
  return null;
}

/** One autopilot step: returns the events from world.step. */
export function autopilotStep(world) {
  const state = world.state;
  const goal = pickGoal(world);
  if (!goal) return world.step(STEP, { turn: 0, thrust: 0, brake: 1 }, null, false);
  const ctl = steerTo(state, goal.x, goal.y, goal.stop || 60);
  let interact = null;
  const ship = state.ship;
  if (goal.kind === 'survey') {
    const pos = world.planetPos(goal.planet);
    if (Math.hypot(ship.x - pos.x, ship.y - pos.y) - goal.planet.radius < SHIP.scanRange) interact = 'survey';
  } else if (goal.kind === 'mine') {
    const near = world.nearestAsteroid();
    if (near && near.edge < SHIP.mineRange) interact = 'mine';
  } else if (goal.kind === 'dock') {
    const near = world.nearestStation();
    if (near && near.edge < SHIP.dockRange) interact = 'dock';
  } else if (goal.kind === 'anomaly') {
    if (Math.hypot(ship.x - state.anomaly.x, ship.y - state.anomaly.y) - state.anomaly.radius < SHIP.scanRange) interact = 'anomaly';
  }
  return world.step(STEP, ctl, interact, false);
}

/**
 * Set `world` to the named scene and return what to draw over it: the screen,
 * the best score to show, and the surveyed planet for the survey card.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'title' || !name) {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { turn: 0, thrust: 0, brake: 0 }, null, true);
    return { screen: SCREEN_TITLE, best: 0, surveyPlanet: null };
  }
  if (name === 'play') {
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
      autopilotStep(world);
      if (world.state.complete || world.state.over) break;
    }
    return { screen: SCREEN_PLAY, best: 0, surveyPlanet: null };
  }
  if (name === 'survey') {
    for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
      autopilotStep(world);
      if (world.state.surveyTarget) break;
      if (world.state.complete || world.state.over) break;
    }
    const planet = world.state.surveyTarget;
    if (planet) return { screen: SCREEN_SURVEY, best: 0, surveyPlanet: planet };
    return { screen: SCREEN_PLAY, best: 0, surveyPlanet: null };
  }
  // complete: play until every contract is done (or the limit).
  for (let i = 0; i < LIMIT_SECONDS / STEP; i += 1) {
    autopilotStep(world);
    if (world.state.complete || world.state.over) break;
  }
  return { screen: world.state.complete ? SCREEN_COMPLETE : SCREEN_PLAY, best: 0, surveyPlanet: null };
}
