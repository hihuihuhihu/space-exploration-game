// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between six screens: title, play, paused,
// survey (a planet's card), mission complete and game over.
//
// ?seed=N fixes the system. ?shot=title|play|survey|complete (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, SHIP, STEP, VIEW, WORLD } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_COMPLETE, EVENT_DOCK, EVENT_HIT, EVENT_MINE, EVENT_OVER, EVENT_SCAN } from './world.js';
import { ACTION_CONFIRM, ACTION_INTERACT, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_SURVEY, SCREEN_TITLE } from './render.js';
import { autopilotStep, stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function scoreOf(state) {
  return state.ship.credits + state.surveyed * 50 + state.mined * 10;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, { surveyPlanet: scene.surveyPlanet, target: world.state.target, time: world.state.elapsed });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let surveyPlanet = null;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    surveyPlanet = null;
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Fly to a world and press E to survey it.');
  }

  function endGame(complete) {
    screen = complete ? SCREEN_COMPLETE : SCREEN_OVER;
    const score = scoreOf(world.state);
    if (score > best) {
      best = score;
      saveBest(best);
    }
    if (complete) audio.complete();
    else audio.over();
    announce(complete ? `Mission complete. Score ${score}.` : `Mission failed. Score ${score}. Best ${best}.`);
  }

  /** What E / Space does right now, from the nearest thing in range. */
  function interactNow() {
    const near = world.nearestPlanet();
    if (near && near.edge < SHIP.scanRange && !near.planet.surveyed) return 'survey';
    const rock = world.nearestAsteroid();
    if (rock && rock.edge < SHIP.mineRange) return 'mine';
    const station = world.nearestStation();
    if (station && station.edge < SHIP.dockRange) {
      if (station.station.home) return 'dock';
      if (!station.station.boarded) return 'dock';
    }
    const a = world.state.anomaly;
    if (!a.charted && Math.hypot(world.state.ship.x - a.x, world.state.ship.y - a.y) - a.radius < SHIP.scanRange) return 'anomaly';
    return null;
  }

  function handleEvents(events) {
    if (events & EVENT_SCAN) {
      audio.scan();
      surveyPlanet = world.state.surveyTarget;
      if (surveyPlanet) screen = SCREEN_SURVEY;
    }
    if (events & EVENT_MINE) audio.pickup();
    if (events & EVENT_DOCK) audio.dock();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_COMPLETE) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (screen === SCREEN_SURVEY) {
      if (actions & (ACTION_INTERACT | ACTION_CONFIRM)) {
        surveyPlanet = null;
        world.state.surveyTarget = null;
        screen = SCREEN_PLAY;
      }
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_COMPLETE)) {
      audio.unlock();
      startGame();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_INTERACT && screen === SCREEN_PLAY) {
      const kind = interactNow();
      if (kind) {
        const events = world.step(0, { turn: 0, thrust: 0, brake: 0 }, kind, false);
        handleEvents(events);
      }
    }
  }

  // Click a point in space: the ship autopilots there. Clicking also starts
  // the game from the title screen, like Space does.
  function handleClick() {
    const click = input.takeClick();
    if (!click) return;
    if (screen !== SCREEN_PLAY) return;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / VIEW.width, rect.height / VIEW.height);
    const ox = (rect.width - VIEW.width * scale) / 2;
    const oy = (rect.height - VIEW.height * scale) / 2;
    const lx = (click.x - ox) / scale;
    const ly = (click.y - oy) / scale;
    const ship = world.state.ship;
    const camX = Math.min(Math.max(ship.x - VIEW.width / 2, 0), WORLD.width - VIEW.width);
    const camY = Math.min(Math.max(ship.y - VIEW.height / 2, 0), WORLD.height - VIEW.height);
    world.state.target = { x: camX + lx, y: camY + ly };
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, thrust: 0, brake: 0 }, null, true);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    // Click-to-autopilot: steer toward the clicked point until the player
    // takes the stick back with a key.
    let ctl = { turn: input.turn(), thrust: input.thrust(), brake: input.brake() };
    const target = world.state.target;
    if (target && ctl.turn === 0 && ctl.thrust === 0) {
      const dx = target.x - world.state.ship.x;
      const dy = target.y - world.state.ship.y;
      if (Math.hypot(dx, dy) < 60) {
        world.state.target = null;
      } else {
        // Reuse the screenshot autopilot's steering for one step.
        const before = world.state.ship;
        const want = Math.atan2(dy, dx);
        let diff = want - before.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ctl = {
          turn: Math.abs(diff) < 0.08 ? 0 : diff > 0 ? 1 : -1,
          thrust: Math.abs(diff) < 0.6 ? 1 : 0,
          brake: Math.hypot(dx, dy) < 140 && Math.hypot(before.vx, before.vy) > 90 ? 1 : 0,
        };
      }
    } else if (ctl.turn !== 0 || ctl.thrust !== 0) {
      world.state.target = null;
    }
    const events = world.step(STEP, ctl, null, false);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    handleClick();
    while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
      if (screen !== SCREEN_TITLE && screen !== SCREEN_PLAY) {
        accumulator = 0;
        break;
      }
    }
    if (screen !== SCREEN_TITLE && screen !== SCREEN_PLAY) accumulator = 0;
    renderer.draw(world.state, screen, best, { surveyPlanet, target: world.state.target, time: world.state.elapsed });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Helix Drift. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
