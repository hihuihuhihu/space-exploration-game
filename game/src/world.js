// HELIX DRIFT's rules and state, with no drawing and no browser in it: the ship,
// the orbiting worlds, the asteroid belt, stations, the anomaly, contracts, the
// resource figures and the discovery log. step() advances one fixed step and
// returns what happened as bit flags, so the caller can react without the world
// knowing about screens or sound. Nothing here allocates after createWorld returns.
import { ANOMALY, ASTEROIDS, CONTRACTS, PLANETS, SHIP, STATIONS, WORLD } from './config.js';

export const EVENT_SCAN = 1;
export const EVENT_MINE = 2;
export const EVENT_DOCK = 4;
export const EVENT_HIT = 8;
export const EVENT_OVER = 16;
export const EVENT_COMPLETE = 32;
export const EVENT_FUEL_LOW = 64;
export const EVENT_ANOMALY = 128;

const TAU = Math.PI * 2;

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createWorld(random) {
  const ship = {
    x: WORLD.cx, y: WORLD.cy - 340, vx: 0, vy: 0, angle: -Math.PI / 2,
    fuel: SHIP.fuelMax, hull: SHIP.hullMax, credits: 0,
    helium: 0, crystal: 0, salvage: 0,
    invulnerable: 0, thrusting: false, scanPulse: 0,
  };
  const planets = PLANETS.map((p) => ({
    ...p, angleNow: p.angle, surveyed: false,
    // Pre-rolled surface detail so the same seed always paints the same world.
    spots: Array.from({ length: 7 }, () => ({ a: random() * TAU, r: 0.25 + random() * 0.6, s: 0.08 + random() * 0.16 })),
  }));
  const asteroids = [];
  for (let i = 0; i < ASTEROIDS.count; i += 1) {
    const a = random() * TAU;
    const r = ASTEROIDS.beltInner + random() * (ASTEROIDS.beltOuter - ASTEROIDS.beltInner);
    asteroids.push({
      x: WORLD.cx + Math.cos(a) * r, y: WORLD.cy + Math.sin(a) * r,
      radius: ASTEROIDS.minR + random() * (ASTEROIDS.maxR - ASTEROIDS.minR),
      spin: (random() - 0.5) * 1.2, rot: random() * TAU,
      vx: (random() - 0.5) * 8, vy: (random() - 0.5) * 8,
      mined: false, seed: random(),
    });
  }
  const stations = STATIONS.map((s) => ({ ...s, boarded: false }));
  const state = {
    ship, planets, asteroids, stations,
    anomaly: { ...ANOMALY, charted: false },
    surveyed: 0, mined: 0, derelicts: 0, anomalyDone: 0,
    elapsed: 0, log: [], fuelWarned: false, complete: false, over: false,
    surveyTarget: null, // planet currently being surveyed (modal open)
    target: null, // autopilot / click target: {x, y}
  };

  function log(text) {
    state.log.push(text);
    if (state.log.length > 8) state.log.shift();
  }

  function reset() {
    ship.x = WORLD.cx; ship.y = WORLD.cy - 340; ship.vx = 0; ship.vy = 0;
    ship.angle = -Math.PI / 2; ship.fuel = SHIP.fuelMax; ship.hull = SHIP.hullMax;
    ship.credits = 0; ship.helium = 0; ship.crystal = 0; ship.salvage = 0;
    ship.invulnerable = 0; ship.thrusting = false; ship.scanPulse = 0;
    for (const p of planets) { p.angleNow = p.angle; p.surveyed = false; }
    for (const a of asteroids) a.mined = false;
    for (const s of stations) s.boarded = false;
    state.anomaly.charted = false;
    state.surveyed = 0; state.mined = 0; state.derelicts = 0; state.anomalyDone = 0;
    state.elapsed = 0; state.log = []; state.fuelWarned = false;
    state.complete = false; state.over = false; state.surveyTarget = null; state.target = null;
    log('KSV Kestrel launched from Kestrel Anchorage.');
    log('Mission: survey the Helix system. Five contracts on the board.');
  }

  function planetPos(p) {
    return { x: WORLD.cx + Math.cos(p.angleNow) * p.orbit, y: WORLD.cy + Math.sin(p.angleNow) * p.orbit };
  }

  function nearestPlanet() {
    let best = null; let bestD = Infinity;
    for (const p of planets) {
      const pos = planetPos(p);
      const d = dist2(ship.x, ship.y, pos.x, pos.y) - (p.radius + SHIP.scanRange) ** 2;
      if (d < bestD) { bestD = d; best = { planet: p, pos, edge: Math.sqrt(Math.max(0, dist2(ship.x, ship.y, pos.x, pos.y))) - p.radius }; }
    }
    return best;
  }

  function nearestAsteroid() {
    let best = null; let bestD = Infinity;
    for (const a of asteroids) {
      if (a.mined) continue;
      const d = dist2(ship.x, ship.y, a.x, a.y);
      if (d < bestD) { bestD = d; best = { rock: a, edge: Math.sqrt(d) - a.radius }; }
    }
    return best;
  }

  function nearestStation() {
    let best = null; let bestD = Infinity;
    for (const s of stations) {
      const d = dist2(ship.x, ship.y, s.x, s.y);
      if (d < bestD) { bestD = d; best = { station: s, edge: Math.sqrt(d) - 34 }; }
    }
    return best;
  }

  function checkComplete() {
    if (state.complete || state.over) return 0;
    const done = CONTRACTS.every((c) => c.done(state) >= c.target);
    if (done) {
      state.complete = true;
      log('ALL CONTRACTS COMPLETE — mission accomplished, Kestrel.');
      return EVENT_COMPLETE;
    }
    return 0;
  }

  /** Survey the planet in range (or null). Awards its yield and opens its card. */
  function survey() {
    const near = nearestPlanet();
    if (!near || near.edge > SHIP.scanRange) return 0;
    const p = near.planet;
    if (p.surveyed) return 0;
    p.surveyed = true;
    state.surveyed += 1;
    ship.credits += p.yield.credits;
    ship.helium += p.yield.helium || 0;
    ship.crystal += p.yield.crystal || 0;
    ship.salvage += p.yield.salvage || 0;
    ship.scanPulse = 1;
    state.surveyTarget = p;
    log(`Surveyed ${p.name} — ${p.kind}. +${p.yield.credits} cr.`);
    return EVENT_SCAN | checkComplete();
  }

  /** Mine the asteroid in range (or null). */
  function mine() {
    const near = nearestAsteroid();
    if (!near || near.edge > SHIP.mineRange) return 0;
    near.rock.mined = true;
    state.mined += 1;
    ship.salvage += ASTEROIDS.mineYield;
    ship.credits += 25;
    log(`Mined an asteroid. +${ASTEROIDS.mineYield} salvage, +25 cr.`);
    return EVENT_MINE | checkComplete();
  }

  /** Dock with the station in range (or null). Home refuels/repairs; derelicts pay out. */
  function dock() {
    const near = nearestStation();
    if (!near || near.edge > SHIP.dockRange) return 0;
    const s = near.station;
    if (s.home) {
      ship.fuel = SHIP.fuelMax;
      ship.hull = Math.min(SHIP.hullMax, ship.hull + 30);
      state.fuelWarned = false;
      log('Docked at Kestrel Anchorage. Fuel full, hull patched.');
      return EVENT_DOCK;
    }
    if (s.boarded) return 0;
    s.boarded = true;
    state.derelicts += 1;
    ship.salvage += 10;
    ship.credits += 150;
    log(`Boarded ${s.name}. +10 salvage, +150 cr. ${s.note}`);
    return EVENT_DOCK | checkComplete();
  }

  /** Chart the anomaly in range (or null). */
  function chartAnomaly() {
    const d = Math.sqrt(dist2(ship.x, ship.y, state.anomaly.x, state.anomaly.y)) - state.anomaly.radius;
    if (d > SHIP.scanRange || state.anomaly.charted) return 0;
    state.anomaly.charted = true;
    state.anomalyDone = 1;
    ship.credits += 200;
    ship.crystal += 4;
    log(`Charted ${state.anomaly.name}. +200 cr, +4 xenocrystals.`);
    return EVENT_ANOMALY | checkComplete();
  }

  /**
   * One fixed step. `ctl` is {turn (-1..1), thrust (0/1), brake (0/1)}.
   * `interact` is 'survey' | 'mine' | 'dock' | 'anomaly' | null for this step.
   * With `harmless` set (the title screen's backdrop) the ship drifts but
   * nothing is collected and nothing can kill it.
   */
  function step(dt, ctl, interact, harmless) {
    let events = 0;
    state.elapsed += dt;
    for (const p of planets) p.angleNow += p.speed * dt;
    for (const a of asteroids) {
      a.rot += a.spin * dt;
      a.x += a.vx * dt; a.y += a.vy * dt;
    }
    if (ship.scanPulse > 0) ship.scanPulse = Math.max(0, ship.scanPulse - dt * 0.8);
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // Steering: turn, thrust with inertia, brake, and a soft speed cap.
    ship.angle += ctl.turn * SHIP.turn * dt;
    ship.thrusting = ctl.thrust === 1 && ship.fuel > 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
      ship.fuel = Math.max(0, ship.fuel - SHIP.fuelBurn * dt);
      if (ship.fuel <= 20 && !state.fuelWarned) {
        state.fuelWarned = true;
        log('WARNING: fuel below 20%. Return to Kestrel Anchorage.');
        events |= EVENT_FUEL_LOW;
      }
    }
    if (ctl.brake === 1) {
      const keep = SHIP.brake ** dt;
      ship.vx *= keep; ship.vy *= keep;
    }
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    // The system edge is a soft wall: bounce back, gently.
    if (ship.x < 60) { ship.x = 60; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > WORLD.width - 60) { ship.x = WORLD.width - 60; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 60) { ship.y = 60; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > WORLD.height - 60) { ship.y = WORLD.height - 60; ship.vy = -Math.abs(ship.vy) * 0.5; }

    if (!harmless) {
      // Impacts hurt only at speed: drifting into a rock just bounces off.
      // Faster hits hurt more; a short grace period follows each one.
      if (ship.invulnerable === 0 && speed > 60) {
        for (const a of asteroids) {
          if (a.mined) continue;
          const d = Math.sqrt(dist2(ship.x, ship.y, a.x, a.y));
          if (d < a.radius + SHIP.radius) {
            const hit = Math.min(12, 3 + Math.round(speed / 40));
            ship.hull -= hit;
            ship.invulnerable = 1.2;
            ship.vx *= -0.4; ship.vy *= -0.4;
            log(`Hull hit by an asteroid. -${hit} hull.`);
            events |= EVENT_HIT;
            break;
          }
        }
      }
      // Planets are solid: hitting one at speed scrapes the hull.
      if (ship.invulnerable === 0 && speed > 80) {
        for (const p of planets) {
          const pos = planetPos(p);
          const d = Math.sqrt(dist2(ship.x, ship.y, pos.x, pos.y));
          if (d < p.radius + SHIP.radius) {
            ship.hull -= 4;
            ship.invulnerable = 1.2;
            ship.vx *= -0.5; ship.vy *= -0.5;
            log(`Scraped ${p.name}'s atmosphere. -4 hull.`);
            events |= EVENT_HIT;
            break;
          }
        }
      }
      if (interact === 'survey') events |= survey();
      else if (interact === 'mine') events |= mine();
      else if (interact === 'dock') events |= dock();
      else if (interact === 'anomaly') events |= chartAnomaly();

      if (ship.hull <= 0) {
        ship.hull = 0;
        state.over = true;
        log('Hull breach. The Kestrel is lost — mission failed.');
        events |= EVENT_OVER;
      } else if (ship.fuel <= 0 && speed < 5) {
        // Out of fuel and drifting to a stop far from home: stranded.
        const home = stations[0];
        if (Math.sqrt(dist2(ship.x, ship.y, home.x, home.y)) > 400) {
          state.over = true;
          log('Out of fuel, adrift in the dark. Mission failed.');
          events |= EVENT_OVER;
        }
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, planetPos, nearestPlanet, nearestAsteroid, nearestStation };
}
