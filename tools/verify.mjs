/**
 * Browser checks for the renderer and controls. Needs Google Chrome and a finished build.
 *   npm run build && npm run verify
 *   node tools/verify.mjs yard track     only some sections; the sections do not depend on each other,
 *                                        but run together they slow each other down and spoil the frame times
 * Uses ?test, where this script drives every frame, so results are repeatable.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const SECTIONS = ['yard', 'track', 'fleet', 'town', 'streets', 'police', 'combat', 'sky', 'story', 'menus', 'maps', 'delhi', 'touch', 'sound', 'page'];
const asked = process.argv.slice(2), sections = asked.length > 0 ? asked : SECTIONS;
if (sections.some((s) => !SECTIONS.includes(s))) throw new Error(`Sections are ${SECTIONS.join(', ')}`);
const wanted = (name) => sections.includes(name);
const OUT = '.verify';
mkdirSync(OUT, { recursive: true });
const server = await preview({ preview: { port: 5188, strictPort: false }, logLevel: 'error' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist'].slice(process.platform === 'darwin' ? 0 : 1) });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.setDefaultTimeout(8000);
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) problems.push(m.text()); });

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const place = (x, y, z) => page.evaluate(([x, y, z]) => {
  const g = window.monsoon;
  g.player.teleport({ x, y, z });
  g.rig.cut({ x, y: y + 0.8, z });
  for (let i = 0; i < 40; i++) g.frame(1 / 60);
}, [x, y, z]);
const run = (frames) => page.evaluate((n) => { for (let i = 0; i < n; i++) window.monsoon.frame(1 / 60); }, frames);
const state = () => page.evaluate(() => {
  const p = window.monsoon.player;
  return { ...p.position, state: p.state, speed: p.speed, stamina: p.stamina.value };
});

// Shimmer: slide the camera by odd sub-texel amounts with time frozen, line the low-res frames
// up by whole texels, and count static-world texels whose colour changed at all.
const shimmer = (snap, x0 = -14, z0 = 7, y0 = 0) => page.evaluate(([snap, x0, z0, y0]) => {
  const { pipeline: p } = window.monsoon;
  const saved = { ...p.options };
  Object.assign(p.options, { rain: 0, mist: 0, snap });
  const subject = { x: 300, y: 0, z: 300 };
  let compared = 0, changed = 0, prev = null;
  for (let i = 0; i < 90; i++) {
    const focus = { x: x0 + i * 0.213, y: y0 + 0.8 + Math.sin(i / 9) * 0.1, z: z0 - i * 0.0617 };
    p.render(focus, subject, 1, 5);
    const { width, height, pixels } = p.readWorld();
    const v = p.lastView;
    if (prev) {
      const dx = v.texelX - prev.x, dy = v.texelY - prev.y;
      // Reflections reach 128 texels up, so rows nearer the top than that may truly differ.
      for (let y = 8; y < height - 140; y++) for (let x = 12; x < width - 12; x++) {
        const a = (y * width + x) * 4, b = ((y + dy) * width + x + dx) * 4;
        compared++;
        if (pixels[a] !== prev.pixels[b] || pixels[a + 1] !== prev.pixels[b + 1] || pixels[a + 2] !== prev.pixels[b + 2]) changed++;
      }
    }
    prev = { x: v.texelX, y: v.texelY, pixels };
  }
  Object.assign(p.options, saved);
  return (changed / compared) * 100;
}, [snap, x0, z0, y0]);
const car = () => page.evaluate(() => {
  const g = window.monsoon, c = g.vehicles[0];
  return { ...c.current.position, speed: c.speed, slip: c.slipAngle, inside: g.driving.vehicle === c, zoom: g.rig.zoom };
});
const put = (x, z, heading) => page.evaluate(([x, z, h]) => {
  const g = window.monsoon;
  g.vehicles[0].place({ x, y: 0, z }, h);
  g.rig.cut({ x, y: 0.8, z });
}, [x, z, heading]);

try {
  if (wanted('yard')) {
    await page.goto(`${url}?test&level=yard`);
    await page.waitForFunction(() => window.monsoon, null, { timeout: 20000 });
    console.log('GPU  ', await page.evaluate(() => {
      const gl = window.monsoon.pipeline.renderer.getContext();
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    }));

    const on = await shimmer(true), off = await shimmer(false);
    check('Static world holds still while the camera moves', on < 0.02, `${on.toFixed(4)}% of texels change; ${off.toFixed(1)}% with snapping off`);

    // Smoothness: at 4x, a quarter-texel camera move must shift the picture by one output pixel.
    const glide = await page.evaluate(() => {
      const { pipeline: p } = window.monsoon;
      const saved = { ...p.options };
      Object.assign(p.options, { rain: 0, mist: 0 });
      const gl = p.renderer.getContext();
      const W = gl.drawingBufferWidth, rows = 200;
      const H = Math.SQRT1_2, step = 1 / (14 * 4);
      const grab = (n) => {
        p.render({ x: 2 + H * step * n, y: 0.8, z: 10 - H * step * n }, { x: 300, y: 0, z: 300 }, 1, 5);
        const out = new Uint8Array(W * rows * 4);
        gl.readPixels(0, 300, W, rows, gl.RGBA, gl.UNSIGNED_BYTE, out);
        return out;
      };
      const shifts = [];
      let prev = grab(0);
      for (let n = 1; n <= 16; n++) {
        const next = grab(n);
        let best = 0, bestError = Infinity;
        for (let s = -5; s <= 5; s++) {
          let error = 0;
          for (let i = 8 * 4; i < W * rows * 4 - 64; i += 4 * 37) error += Math.abs(next[i] - prev[i + s * 4]);
          if (error < bestError) { bestError = error; best = s; }
        }
        shifts.push(best);
        prev = next;
      }
      Object.assign(p.options, saved);
      return shifts;
    });
    check('Sub-pixel remainder gives even motion', glide.every((s) => s === 1), `output pixels moved per step: ${glide.join(' ')}`);

    // Controls, through real key events.
    await place(-2, 0, 10.5);
    let before = await state();
    await page.keyboard.down('KeyD');
    await run(60);
    let after = await state();
    check('D walks towards screen right', after.x > before.x + 1.5 && after.z < before.z - 0.9 && after.state === 'ground', `${after.speed.toFixed(1)} m/s`);
    await page.keyboard.up('KeyD');

    await place(-20, 0, 2);
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyD');
    await page.keyboard.down('KeyS');
    await run(50);
    after = await state();
    check('Shift sprints and uses stamina', after.speed > 6 && after.stamina < 90, `${after.speed.toFixed(1)} m/s, stamina ${after.stamina.toFixed(0)}`);
    await page.screenshot({ path: `${OUT}/sprint.png` });
    await page.keyboard.up('ShiftLeft');
    await page.keyboard.press('Space');
    await run(10);
    check('Space rolls', (await state()).state === 'roll');
    await page.screenshot({ path: `${OUT}/roll.png` });
    await page.keyboard.up('KeyS');
    await page.keyboard.up('KeyD');

    await place(4, 0, 14);
    await page.keyboard.down('KeyS');
    await page.keyboard.down('KeyA');
    await run(16);
    await page.keyboard.press('Space');
    await run(10);
    check('Space vaults a low wall', (await state()).state === 'vault');
    await page.screenshot({ path: `${OUT}/vault.png` });
    await run(110);
    after = await state();
    check('Leaving the quay starts a swim', after.state === 'swim', `y ${after.y.toFixed(2)}`);
    await page.screenshot({ path: `${OUT}/swim.png` });
    await page.keyboard.up('KeyS');
    await page.keyboard.up('KeyA');

    await place(18, 0.14, 7.2);
    const faded = await page.evaluate(() => Math.min(...window.monsoon.fader.opacity.values(), 1));
    check('A building hiding the player fades', faded < 0.3, `opacity ${faded.toFixed(2)}`);
    await page.screenshot({ path: `${OUT}/fade.png` });

    // Cost of a frame, with a read-back so the GPU has truly finished.
    await place(6, 0, 7);
    const cost = await page.evaluate(() => {
      const g = window.monsoon, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
      for (let i = 0; i < 240; i++) {
        const t = performance.now();
        g.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return { median: times[120], p99: times[237] };
    });
    check('Frame fits in 16.7 ms at 1080p', cost.p99 < 16.7, `median ${cost.median.toFixed(1)} ms, p99 ${cost.p99.toFixed(1)} ms on this machine`);

    for (const [width, height] of [[1366, 768], [1024, 768], [2560, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction((w) => document.querySelector('#view').width === w, width);
      const lit = await page.evaluate(() => {
        const g = window.monsoon, gl = g.pipeline.renderer.getContext();
        g.frame(1 / 60);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4), seen = new Set();
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        for (let i = 0; i < px.length; i += 4 * 97) seen.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
        return seen.size;
      });
      check(`Draws at ${width}x${height}`, lit > 100, `${lit} colours sampled`);
      await page.screenshot({ path: `${OUT}/window-${width}x${height}.png` });
  }

  }

  if (wanted('track')) {
    // Driving, on the test track.
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${url}?test&level=track`);
    await page.waitForFunction(() => window.monsoon && document.querySelector('#view').width === 1920);
    await place(-36, 0, 46.2);
    await page.keyboard.press('KeyE');
    await run(2);
    check('E gets in the car', (await car()).inside);
    await page.keyboard.down('KeyW');
    await run(150);
    let ride = await car();
    check('W drives off', ride.speed > 12 && ride.x > -24, `${(ride.speed * 3.6).toFixed(0)} km/h`);
    await run(40);
    check('Camera opens out at speed', (await car()).zoom > 1.1, `zoom ${(await car()).zoom.toFixed(2)}`);
    await page.screenshot({ path: `${OUT}/drive.png` });

    // The car is the subject of the shot, so it must keep pace with the camera and not jitter.
    const jitter = await page.evaluate(() => {
      const g = window.monsoon, R = Math.SQRT1_2 * 14, seen = [];
      for (let i = 0; i < 40; i++) {
        g.frame(1 / 144);
        const v = g.views[0].shown, f = g.rig.focus;
        seen.push(((v.x - f.x) - (v.z - f.z)) * R);
      }
      let worst = 0;
      for (let i = 2; i < seen.length; i++) worst = Math.max(worst, Math.abs(seen[i] - 2 * seen[i - 1] + seen[i - 2]));
      return worst;
    });
    check('Car moves smoothly on screen at 144 Hz', jitter < 0.25, `worst step change ${jitter.toFixed(3)} texels`);

    await put(-14, 45, Math.PI / 2);
    let peak = 0;
    for (let i = 0; i < 45; i++) {
      await run(6);
      const now = await car();
      if (now.y > peak) {
        peak = now.y;
        if (peak > 0.8) await page.screenshot({ path: `${OUT}/jump.png` });
      }
  }
  check('The ramp gives a jump', peak > 0.9, `${peak.toFixed(2)} m`);

  await put(32, -66, Math.PI / 2);
  await run(95);
  const facing = () => page.evaluate(() => (window.monsoon.vehicles[0].heading * 180) / Math.PI);
  const before = await facing();
  await page.keyboard.down('KeyA');
  await page.keyboard.down('Space');
  await run(34);
  ride = await car();
  await page.keyboard.up('Space');
  check('The handbrake swings it round', (await facing()) - before > 50, `${((await facing()) - before).toFixed(0)} degrees in 0.6 s`);
  await page.screenshot({ path: `${OUT}/drift.png` });
  await page.keyboard.up('KeyA');
  await run(30);
  check('Full grip pulls it straight again', Math.abs((await car()).slip) < 0.06);
  await page.keyboard.down('KeyA');
  const load = await page.evaluate(() => {
    const g = window.monsoon, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
    for (let i = 0; i < 240; i++) {
      const t = performance.now();
      g.frame(1 / 60);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    return { median: times[120], p99: times[237] };
  });
  check('Hard driving with effects fits in 16.7 ms', load.p99 < 16.7, `median ${load.median.toFixed(1)} ms, p99 ${load.p99.toFixed(1)} ms on this machine`);
  await page.keyboard.up('KeyA');
  await page.keyboard.up('KeyW');

  await page.keyboard.press('Backquote');
  await run(2);
  const slider = page.locator('.tuning label', { hasText: 'Tyre grip' }).locator('input');
  await slider.fill('0.8');
  check('Tuning sliders change the car at once', (await page.evaluate(() => window.monsoon.vehicles[0].tuning.grip)) === 0.8);
  await page.getByRole('button', { name: 'Reset' }).click();
  check('Reset restores the file values', (await page.evaluate(() => window.monsoon.vehicles[0].tuning.grip)) === 2.5);
  await page.keyboard.press('Backquote');
  await run(2);

  await put(60, -46, 0);
  await run(60);
  await page.keyboard.press('KeyE');
  await run(3);
  check('E gets out again', !(await car()).inside && (await state()).state === 'ground');
  await page.screenshot({ path: `${OUT}/out.png` });

  }

  if (wanted('fleet')) {
    // All ten vehicles, then what happens to them.
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${url}?test&level=track`);
    await page.waitForFunction(() => window.monsoon && document.querySelector('#view').width === 1920);
    const count = await page.evaluate(() => window.monsoon.vehicles.length);
    for (let i = 0; i < count; i++) {
      const name = await page.evaluate((i) => {
        const g = window.monsoon, v = g.vehicles[i], boat = v.wheels.length === 0;
        if (!boat) v.place({ x: -34, y: 0, z: 42 }, Math.PI / 2);
        for (let k = 0; k < 30; k++) g.frame(1 / 60);
        const p = v.current.position;
        g.player.teleport({ x: p.x, y: boat ? 0.05 : 0.02, z: boat ? 55.5 : p.z + v.spec.size.width / 2 + 0.6 });
        g.player.heading = Math.PI;
        g.rig.cut({ x: p.x, y: 0.8, z: p.z });
        for (let k = 0; k < 5; k++) g.frame(1 / 60);
        return v.spec.name;
      }, i);
      const prompt = await page.evaluate(() => document.querySelector('.prompt').textContent);
      await page.keyboard.press('KeyE');
      await run(2);
      await page.keyboard.down('KeyW');
      if (i === count - 1) await page.keyboard.down('KeyD');
      await run(75);
      const now = await page.evaluate((i) => {
        const g = window.monsoon, v = g.vehicles[i];
        return { in: g.driving.vehicle === v, speed: v.speed * 3.6, health: g.damage.of(v).health, tuned: document.querySelector('.tuning h2').textContent };
      }, i);
      await page.screenshot({ path: `${OUT}/fleet-${i}.png` });
      await page.keyboard.up('KeyW');
      await page.keyboard.up('KeyD');
      check(`${name} can be entered and driven`, now.in && now.speed > 14 && now.health === 100 && prompt.includes(name) && now.tuned === name, `${now.speed.toFixed(0)} km/h after 1.25 s`);
      await page.evaluate((i) => {
        const g = window.monsoon, v = g.vehicles[i];
        g.driving.eject();
        g.changedSeats();
        v.place(v.wheels.length ? { x: -100 + i * 4, y: 0, z: -84 } : { x: 60, y: -1.3, z: 62 }, 0);
      }, i);
    }

    // A crash into a parked truck, at the wheel.
    await page.evaluate(() => {
      const g = window.monsoon, [car] = g.vehicles, truck = g.vehicles.find((v) => v.spec.id === 'truck');
      car.place({ x: -34, y: 0, z: 42 }, Math.PI / 2);
      truck.place({ x: 4, y: 0, z: 42 }, 0);
      g.driving.enter(car);
      g.changedSeats();
      g.rig.cut({ x: -34, y: 0.8, z: 42 });
    });
    await page.keyboard.down('KeyW');
    await run(230);
    await page.keyboard.up('KeyW');
    const crash = await page.evaluate(() => window.monsoon.damage.of(window.monsoon.vehicles[0]).health);
    check('A crash costs health', crash < 85 && crash > 20, `${crash.toFixed(0)} left`);
    await page.screenshot({ path: `${OUT}/crash.png` });

    // On fire at the wheel, next to a row of others: jump out, and time the worst of the blast.
    await page.evaluate(() => {
      const g = window.monsoon;
      g.vehicles.filter((v) => v.wheels.length).forEach((v, i) => v.place({ x: -30 + i * 3.4, y: 0, z: -20 }, 0));
      g.rig.cut({ x: -18, y: 0.8, z: -16 });
      for (let k = 0; k < 30; k++) g.frame(1 / 60);
      g.damage.hurt(g.vehicles[0], 100);
      g.frame(1 / 60);
    });
    await run(3);
    check('Fire warns the driver', (await page.evaluate(() => document.querySelector('.prompt').textContent)).startsWith('On fire'));
    await page.screenshot({ path: `${OUT}/fire.png` });
    await page.keyboard.press('KeyE');
    await run(2);
    check('E gets out of a burning car', await page.evaluate(() => window.monsoon.driving.vehicle === null));
    const blast = await page.evaluate(() => {
      const g = window.monsoon, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
      for (let i = 0; i < 1500; i++) {
        const t = performance.now();
        g.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return { median: times[750], p99: times[1485], worst: times[1499], wrecks: g.vehicles.filter((v) => v.wrecked).length, player: g.player.state, thrown: Math.hypot(g.player.position.x + 30, g.player.position.z + 20) };
    });
    check('One fire sets off its neighbours in turn', blast.wrecks >= 5, `${blast.wrecks} wrecks`);
    check('Zoya is thrown clear and gets up', blast.player === 'ground' && blast.thrown > 2.5, `${blast.thrown.toFixed(1)} m away`);
    check('A chain of explosions fits in 16.7 ms a frame', blast.p99 < 16.7, `median ${blast.median.toFixed(1)} ms, p99 ${blast.p99.toFixed(1)} ms, worst ${blast.worst.toFixed(1)} ms`);
    await page.screenshot({ path: `${OUT}/wrecks.png` });
  }

  if (wanted('town')) {
    // The town.
    await page.setViewportSize({ width: 1920, height: 1080 });
    const began = Date.now();
    await page.goto(`${url}?test`);
    await page.waitForFunction(() => window.monsoon && document.querySelector('#view').width === 1920);
    check('Town loads quickly', Date.now() - began < 6000, `${((Date.now() - began) / 1000).toFixed(1)} s`);
    const timed = (frames) => page.evaluate((frames) => {
      const g = window.monsoon, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
      for (let i = 0; i < frames; i++) {
        const t = performance.now();
        g.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      const info = g.pipeline.renderer.info.render;
      return { median: times[frames >> 1], p99: times[Math.floor(frames * 0.99)], calls: info.calls, triangles: info.triangles };
    }, frames);
    await page.keyboard.down('KeyS');
    await run(40);
    await page.keyboard.up('KeyS');
    await page.screenshot({ path: `${OUT}/town-start.png` });
    const districts = [
      ['Ferry Ghat', -160, 0.2, 366], ['Lantern Bazaar', -158, 0.2, -20], ['Terrace Colony', -380, 0.2, -226],
      ['Millworks', 300, 0.2, -120], ['Marsh Road', 320, 0.2, 299],
    ];
    for (const [name, x, y, z] of districts) {
      await place(x, y, z);
      await page.screenshot({ path: `${OUT}/town-${name.toLowerCase().replace(' ', '-')}.png` });
      const label = await page.evaluate(() => document.querySelector('.place').textContent);
      const t = await timed(150);
      check(`${name} is named, solid underfoot and fast`, label === name && (await state()).state === 'ground' && t.p99 < 16.7, `median ${t.median.toFixed(1)} ms, p99 ${t.p99.toFixed(1)} ms, ${t.calls} draws, ${(t.triangles / 1000).toFixed(0)}k triangles`);
  }
  for (const [name, x, z, y] of [['Bazaar', -170, 10, 0], ['Mill Bridge', 80, -330, 2.4], ['Marsh', 330, 290, 0]]) {
    const moving = await shimmer(true, x, z, y);
    check(`${name} holds still while the camera moves`, moving < 0.05, `${moving.toFixed(4)}% of texels change`);
  }

  // The roads are emptied first: this is about the road and the car, and traffic has its own section.
  await page.evaluate(() => {
    const { traffic, people } = window.monsoon.street;
    traffic.most = people.most = 0;
    traffic.clear();
    people.clear();
  });
  // Drive the first car along the Dock Road, up on to the Ghat Road and over the Ferry Bridge.
  await place(-205, 0.2, 364.7);
  await page.keyboard.press('KeyE');
  await run(2);
  check('The first car can be driven', (await car()).inside);
  await put(-40, 302.6, Math.PI / 2);
  await page.keyboard.down('KeyW');
  let crest = 0;
  for (let i = 0; i < 11; i++) {
    await run(60);
    crest = Math.max(crest, (await car()).y);
    if (i === 6) await page.screenshot({ path: `${OUT}/town-bridge.png` });
  }
  const ride = await car();
  check('W alone carries it straight over the Ferry Bridge', crest > 2.2 && ride.x > 140 && Math.abs(ride.z - 302.6) < 2, `crest ${crest.toFixed(1)} m, x ${ride.x.toFixed(0)}, ${(ride.speed * 3.6).toFixed(0)} km/h`);
  await put(-300, -132.8, Math.PI / 2);
  const rushed = await timed(240);
  check('Driving through town fits in 16.7 ms', rushed.p99 < 16.7, `median ${rushed.median.toFixed(1)} ms, p99 ${rushed.p99.toFixed(1)} ms on this machine`);
  await page.keyboard.up('KeyW');

  }

  if (wanted('streets')) {
    // Traffic and people, in the rain.
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${url}?test`);
    await page.waitForFunction(() => window.monsoon && document.querySelector('#view').width === 1920);
    const settle = (x, z) => page.evaluate(([x, z]) => {
      const g = window.monsoon;
      g.player.teleport({ x, y: 0.2, z });
      g.rig.cut({ x, y: 1, z });
      g.street.traffic.clear();
      g.street.people.clear();
      g.frame(1 / 60);
      g.street.populate(g.player.position);
    }, [x, z]);
    const spots = [['ferry', -160, 366], ['bazaar', -158, -20], ['bazaar-lights', -246, -86], ['terrace', -380, -226], ['mill', 300, -120], ['marsh', 320, 299]];
    for (const [name, x, z] of spots) {
      await settle(x, z);
      const seen = await page.evaluate(() => {
        const g = window.monsoon, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [], { traffic, people } = g.street;
        g.sky.held = true;
        g.sky.hour = 12;
        g.sky.turn('downpour', true);
        const from = new Map(traffic.cars.map((c) => [c, { ...c.vehicle.current.position }]));
        for (let i = 0; i < 480; i++) {
          const t = performance.now();
          g.frame(1 / 60);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          times.push(performance.now() - t);
        }
        times.sort((a, b) => a - b);
        const driven = traffic.cars.filter((c) => c.state === 'driven');
        const moved = driven.filter((c) => Math.hypot(c.vehicle.current.position.x - from.get(c).x, c.vehicle.current.position.z - from.get(c).z) > 5).length;
        return { cars: traffic.active, people: people.active, moved, median: times[240], p99: times[475], low: Math.min(...driven.map((c) => c.vehicle.current.position.y)) };
      });
      check(`Streets at ${name} are busy and fit in 16.7 ms`, seen.cars > (name === 'marsh' ? 5 : 12) && seen.people > (name === 'marsh' ? 5 : 12) && seen.moved > 3 && seen.low > -0.5 && seen.p99 < 16.7, `${seen.cars} cars, ${seen.moved} moved, ${seen.people} people, median ${seen.median.toFixed(1)} ms, p99 ${seen.p99.toFixed(1)} ms`);
      await page.screenshot({ path: `${OUT}/streets-${name}.png` });
    }

    // Taking a car from its driver, through the real key.
    await settle(-246, -86);
    const beside = await page.evaluate(() => {
      const g = window.monsoon, { traffic } = g.street;
      window.seen = [];
      g.events.on('driver:out', (e) => window.seen.push(`out:${e.why}`));
      g.events.on('crime:committed', (e) => window.seen.push(`crime:${e.kind}`));
      g.events.on('crime:reported', () => window.seen.push('reported'));
      g.events.on('vehicle:horn', () => window.seen.push('horn'));
      for (let i = 0; i < 1500; i++) {
        g.frame(1 / 60);
        const c = traffic.cars.find((c) => c.state === 'driven' && c.vehicle.speed < 0.2 && c.vehicle.wheels.length === 4 && Math.hypot(c.vehicle.current.position.x - g.player.position.x, c.vehicle.current.position.z - g.player.position.z) < 40);
        if (!c || i < 120) continue;
        const v = c.vehicle, p = v.current.position, side = v.spec.size.width / 2 + 0.5;
        window.target = v;
        g.player.teleport({ x: p.x - Math.cos(v.heading) * side, y: p.y + 0.1, z: p.z + Math.sin(v.heading) * side });
        g.rig.cut({ x: p.x, y: 0.8, z: p.z });
        g.frame(1 / 60);
        return v.spec.name;
      }
      return null;
    });
    await page.keyboard.press('KeyE');
    await run(4);
    const took = await page.evaluate(() => ({ mine: window.monsoon.driving.vehicle === window.target, seen: window.seen }));
    check('E takes a car from its driver', took.mine && took.seen.includes('out:robbed') && took.seen.includes('crime:carTheft'), `${beside}; ${[...new Set(took.seen)].join(', ')}`);
    await run(20);
    await page.screenshot({ path: `${OUT}/streets-taken.png` });
    await page.keyboard.press('KeyE');
    await run(3);

    // Standing in the way.
    await settle(-300, -137);
    await page.evaluate(() => { window.seen.length = 0; });
    // How soon a driver is held up depends on who comes along.
    for (let i = 0; i < 45 && !(await page.evaluate(() => window.seen.includes('horn'))); i++) await run(60);
    check('Drivers stop and honk at Zoya standing in the road', (await page.evaluate(() => window.seen.includes('horn'))) && (await state()).state === 'ground');
    await page.screenshot({ path: `${OUT}/streets-blocked.png` });

    // A blast clears the street.
    await settle(-158, -20);
    const fled = await page.evaluate(() => {
      const g = window.monsoon, p = g.player.position;
      for (let i = 0; i < 60; i++) g.frame(1 / 60);
      g.events.emit('vehicle:exploded', { id: -1, x: p.x + 6, y: 0.7, z: p.z });
      for (let i = 0; i < 70; i++) g.frame(1 / 60);
      return g.street.people.people.filter((q) => q.active && q.mood === 'flee').length;
    });
    check('People run from an explosion', fled > 3, `${fled} running`);
    await page.screenshot({ path: `${OUT}/streets-flee.png` });
  }

  if (wanted('police')) {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${url}?test`);
    await page.waitForFunction(() => window.monsoon && document.querySelector('#view').width === 1920);
    // Puts Zoya somewhere with a Heat of `value`, and the police told where she is for `seconds`.
    const wantedFor = (x, z, value, seconds, until = 'false') => page.evaluate(([x, z, value, seconds, until]) => {
      const g = window.monsoon, { police } = g.street, done = new Function('g', 'police', `return ${until}`), gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
      g.player.teleport({ x, y: 0.2, z });
      g.rig.cut({ x, y: 1, z });
      g.zoya.health.restore();
      g.street.restart(g.player.position);
      g.frame(1 / 60);
      police.heat.value = value;
      police.heat.look = { coat: g.zoya.coat, vehicle: null };
      for (let i = 0; i < seconds * 60 && !done(g, police); i++) {
        if (police.heat.value > 0) police.heat.seenAt(g.player.position.x, g.player.position.z);
        const t = performance.now();
        g.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return { done: !!done(g, police), fate: g.zoya.fate, cash: g.zoya.cash, median: times[times.length >> 1], p99: times[Math.floor(times.length * 0.99)] };
    }, [x, z, value, seconds, until]);
    const snap = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/police-${name}.png` }); };

    const caught = await wantedFor(-300, -137, 10, 60, 'g.zoya.fate !== null');
    await run(30);
    await snap('arrest');
    check('A constable arrests Zoya if she waits for one', caught.fate === 'arrested');
    await run(200);
    const freed = await page.evaluate(() => ({ ...window.monsoon.player.position, cash: window.monsoon.zoya.cash, heat: window.monsoon.street.police.heat.value }));
    await snap('station');
    check('She walks out of the station poorer, with no Heat', Math.hypot(freed.x + 372, freed.z - 85.6) < 3 && freed.cash < caught.cash && freed.heat === 0, `Rs ${caught.cash} to ${freed.cash}`);

    await wantedFor(-160, 189, 0, 0.5);
    await page.keyboard.press('KeyF');
    await run(3);
    await snap('coat');
    check('F swaps her coat at a washing line', await page.evaluate(() => window.monsoon.zoya.coat !== 0));

    const chase = await wantedFor(-158, -20, 60, 25, "police.units.some((u) => u.job === 'chase' && Math.hypot(u.vehicle.current.position.x - g.player.position.x, u.vehicle.current.position.z - g.player.position.z) < 18)");
    await snap('jeep');
    check('Jeeps reach her at tier 3', chase.done);
    const lockdown = await wantedFor(-300, -137, 92, 8, 'g.zoya.fate !== null');
    await snap('lockdown');
    check('A full lockdown fits in 16.7 ms', lockdown.p99 < 16.7, `median ${lockdown.median.toFixed(1)} ms, p99 ${lockdown.p99.toFixed(1)} ms`);
    check('Bridges are shut in a lockdown', await page.evaluate(() => window.monsoon.street.police.barriers.gates.every((g) => g.down === 1)) || lockdown.fate !== null);

    // The way out: nobody sees her, so it all drains away.
    const lost = await page.evaluate(() => {
      const g = window.monsoon, { police } = g.street;
      g.street.restart(g.player.position);
      police.heat.value = 30;
      police.heat.seenAt(400, 400);
      police.heat.known = { x: 400, z: 400 };
      let i = 0;
      for (; i < 3600 && police.heat.value > 0; i++) { police.heat.unseen = Math.max(police.heat.unseen, 5); g.frame(1 / 60); }
      return { value: police.heat.value, seconds: i / 60 };
    });
    check('Out of sight, tier 2 drains to nothing', lost.value === 0, `${lost.seconds.toFixed(0)} s`);
  }

  if (wanted('combat')) {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${url}?test`);
    await page.waitForFunction(() => window.monsoon && document.querySelector('#view').width === 1920);
    const at = { x: -212, z: 348 }, middle = { x: 960, y: 540 };
    const snap = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/combat-${name}.png` }); };
    // An empty street, so that only what is placed here gets hit.
    const alone = () => page.evaluate(({ x, z }) => {
      const g = window.monsoon;
      g.player.teleport({ x, y: 0.1, z });
      g.rig.cut({ x, y: 0.8, z });
      g.street.people.share = 0;
      g.street.restart(g.player.position);
      g.street.people.clear();
      g.street.police.heat.value = 0;
      for (const t of ['pistol', 'shotgun', 'rifle', 'flare', 'smoke']) g.street.combat.arsenal.add(t, 200);
      for (let i = 0; i < 60; i++) g.frame(1 / 60);
    }, at);
    // Someone to aim at. Returns where on the page their chest is.
    const target = (angle, away) => page.evaluate(({ x, z, angle, away }) => {
      const g = window.monsoon, p = g.street.people.people[0], X = x + Math.sin(angle) * away, Z = z + Math.cos(angle) * away;
      Object.assign(p, { active: true, x: X, y: g.player.position.y, z: Z, px: X, py: g.player.position.y, pz: Z, vx: 0, vz: 0, vy: 0, mood: 'idle', time: 0, lasts: 999, health: 55, out: false, outfit: 3, civic: 0, bold: 0, arms: 'down' });
      // The picture is flat, so three points tell where every other one is.
      const h = g.player.position.y + 0.85, o = g.pipeline.under(960, 540, h), a = g.pipeline.under(961, 540, h), b = g.pipeline.under(960, 541, h);
      const ax = a.x - o.x, az = a.z - o.z, bx = b.x - o.x, bz = b.z - o.z, d = ax * bz - az * bx, dx = X - o.x, dz = Z - o.z;
      return { x: 960 + (dx * bz - dz * bx) / d, y: 540 + (ax * dz - az * dx) / d };
    }, { ...at, angle, away });
    const click = async (frames = 2) => { await page.mouse.down(); await run(frames); await page.mouse.up(); };
    await alone();

    await page.keyboard.press('Digit3');
    let hits = 0;
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2, spot = await target(angle, 3.4);
      await page.mouse.move(spot.x, spot.y);
      await run(1);
      await click();
      await run(18);
      hits += await page.evaluate(() => window.monsoon.street.people.people[0].health < 55) ? 1 : 0;
      await run(70);
    }
    check('Clicking on someone hits them, in all 16 directions', hits === 16, `${hits} of 16`);

    await alone();
    const near = await target(Math.PI / 2, 0.9);
    await page.evaluate(() => { window.monsoon.street.combat.arsenal.current = null; });
    await page.mouse.move(near.x, near.y);
    await page.mouse.down();
    await run(9);
    await snap('punch');
    await run(60);
    await page.mouse.up();
    check('Holding the button punches until they go down', await page.evaluate(() => ['tumble', 'down'].includes(window.monsoon.street.people.people[0].mood)));

    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(80);
    await run(2);
    const first = await page.evaluate(() => window.monsoon.street.combat.arsenal.current);
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(80);
    await run(2);
    check('The wheel moves along the belt', first === 'wrench' && await page.evaluate(() => window.monsoon.street.combat.arsenal.current) === 'flare');
    check('The belt shows what is in hand', await page.evaluate(() => document.querySelectorAll('.belt li')[1].classList.contains('held')));

    // Each gun as it fires.
    for (const [key, name] of [['Digit4', 'shotgun'], ['Digit5', 'rifle'], ['Digit3', 'pistol']]) {
      await alone();
      await page.keyboard.press(key);
      const spot = await target(0.6, 6);
      await page.mouse.move(spot.x, spot.y);
      await run(3);
      await click(3);
      await snap(name);
    }
    const before = await page.evaluate(() => window.monsoon.street.combat.arsenal.loaded('pistol'));
    await page.keyboard.press('KeyR');
    await run(70);
    const after = await page.evaluate(() => window.monsoon.street.combat.arsenal.loaded('pistol'));
    check('R fills the magazine', before < 8 && after === 8, `${before} to ${after}`);

    // Officers behind a van, with smoke, flares and gunfire all at once.
    await alone();
    const fight = await page.evaluate(({ x, z }) => {
      const g = window.monsoon, { police, people, combat, shots } = g.street, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [], arms = new Set();
      g.street.people.share = 1;
      g.street.populate(g.player.position);
      const van = g.vehicles.find((v) => v.spec.id === 'van');
      van.place({ x: x - 3, y: 0.1, z: z + 9 }, Math.PI / 2);
      police.heat.value = 80;
      police.heat.look = { coat: g.zoya.coat, vehicle: null };
      for (let i = 0; i < 3; i++) people.addOfficer(x - 5 + i * 2, 0.1, z + 13, 30, true, true);
      combat.arsenal.current = 'rifle';
      let shown = false;
      for (let i = 0; i < 900; i++) {
        police.heat.seenAt(x, z);
        g.zoya.health.restore();
        if (i % 150 === 60) g.street.smoke.add({ x: x + 6, y: 0, z: z - 4 }, 4.6, 9);
        if (i % 90 === 30) shots.shoot({ x, y: 1.2, z }, { x: 1, y: 0.1, z: 0.4 }, { kind: 'flare', damage: 0, vehicle: 0, speed: 26, gravity: 7, range: 40, spread: 0.3, pellets: 1, push: 0 });
        const t = performance.now();
        g.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - t);
        for (const o of people.officers) arms.add(o.arms);
        if (!shown && i > 200 && people.officers.filter((o) => o.arms === 'crouch').length > 1) { shown = true; break; }
      }
      times.sort((a, b) => a - b);
      return { arms: [...arms], frames: times.length, median: times[times.length >> 1], p99: times[Math.floor(times.length * 0.99)] };
    }, at);
    await snap('cover');
    check('Armed officers crouch behind cover and rise to shoot', fight.arms.includes('crouch') && fight.arms.includes('aim'), fight.arms.join(', '));
    check('A gunfight in smoke fits in 16.7 ms', fight.p99 < 16.7, `${fight.frames} frames, median ${fight.median.toFixed(1)} ms, p99 ${fight.p99.toFixed(1)} ms`);

    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(300);
    await run(5);
    await snap('narrow');
    check('The belt clears its neighbours in a narrow window', await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect(), belt = box('.belt');
      return belt.left > box('.stamina').right && belt.right < box('.controls').left;
    }));
  }

  if (wanted('sky')) {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${url}?test`);
    await page.waitForFunction(() => window.monsoon && document.querySelector('#view').width === 1920);
    // Stands or drives somewhere at a given hour, in a given weather, and times two seconds of it.
    const visit = async (name, x, z, hour, weather, heading = null) => {
      const r = await page.evaluate(([x, z, hour, weather, heading]) => {
        const g = window.monsoon, { sky } = g, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
        sky.held = true;
        sky.hour = hour;
        sky.turn(weather, true);
        if (heading !== null) {
          const car = g.vehicles[0];
          car.place({ x, y: 0.1, z }, heading);
          g.player.teleport({ x: x + 2, y: 0.2, z });
          g.driving.enter(car);
          g.changedSeats();
        } else g.player.teleport({ x, y: 0.2, z });
        g.rig.cut({ x, y: 1, z });
        g.street.restart({ x, y: 0, z });
        for (let i = 0; i < 160; i++) {
          const t = performance.now();
          g.frame(1 / 60);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          if (i >= 40) times.push(performance.now() - t);
        }
        times.sort((a, b) => a - b);
        const { width, height, pixels } = g.pipeline.readWorld();
        let light = 0;
        for (let i = 0; i < pixels.length; i += 4) light += pixels[i] + pixels[i + 1] + pixels[i + 2];
        return { light: light / (width * height * 3), lamps: g.pipeline.shared.uLampCount.value, median: times[60], p99: times[118] };
      }, [x, z, hour, weather, heading]);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT}/sky-${name}.png` });
      check(`${name} fits in 16.7 ms`, r.p99 < 16.7 && r.lamps <= 8, `median ${r.median.toFixed(1)} ms, p99 ${r.p99.toFixed(1)} ms, ${r.lamps} real lights, brightness ${r.light.toFixed(0)}`);
      return r;
    };
    await visit('dawn', -212, 348, 6.4, 'drizzle');
    const noon = await visit('noon', -212, 348, 12, 'clear');
    await visit('dusk', -212, 348, 17.6, 'clear');
    const night = await visit('night', -212, 348, 21, 'clear');
    check('Night is dark but can still be read', night.light < noon.light * 0.6 && night.light > 38, `${night.light.toFixed(0)} against ${noon.light.toFixed(0)}`);
    check('Noon needs no lamps and night does', noon.lamps === 0 && night.lamps > 2);
    await visit('storm at noon', -212, 348, 13, 'storm');
    await visit('storm at night', -405, -120, 21, 'storm');
    const still = await shimmer(true, -405, -135);
    check('Lamplit streets hold still while the camera moves', still < 0.5, `${still.toFixed(4)}% of texels change`);
    await visit('night drive', -300, -137, 21.5, 'downpour', Math.PI / 2);
    await page.evaluate(() => { const g = window.monsoon; g.driving.eject(); g.changedSeats(); });

    // A whole day in 48 steps, with the clock running and nothing else changing.
    const day = await page.evaluate(() => {
      const g = window.monsoon, seen = [];
      g.sky.turn('clear', true);
      for (let i = 0; i < 48; i++) {
        g.sky.hour = i / 2;
        for (let k = 0; k < 4; k++) g.frame(1 / 60);
        const { pixels } = g.pipeline.readWorld();
        let light = 0;
        for (let k = 0; k < pixels.length; k += 40) light += pixels[k + 1];
        seen.push(light / (pixels.length / 40));
      }
      return Math.max(...seen.map((v, i) => Math.abs(v - seen[(i + 47) % 48])));
    });
    check('Light changes smoothly round the clock', day < 32, `at most ${day.toFixed(0)} of 255 in half an hour`);
    check('The clock is on screen', await page.evaluate(() => /^\d\d:\d0 {2}\w+$/.test(document.querySelector('.clock').textContent)));
  }

  if (wanted('story')) {
    const open = async (query) => {
      await page.goto(`${url}?${query}`);
      await page.waitForFunction(() => window.monsoon?.adventure, null, { timeout: 20000 });
    };
    const shot = (name) => page.screenshot({ path: `${OUT}/story-${name}.png` });
    const stand = (x, z) => page.evaluate(([x, z]) => {
      const g = window.monsoon, y = Math.max(0, g.adventure.heightAt(x, z));
      if (g.driving.vehicle) g.driving.eject();
      g.physics.focus(x, z);
      g.physics.step();
      g.player.teleport({ x, y: y + 0.05, z });
      g.rig.cut({ x, y: y + 0.8, z });
      for (let i = 0; i < 20; i++) g.frame(1 / 60);
    }, [x, z]);
    const seen = (selector) => page.locator(selector).isVisible();
    const text = (selector) => page.locator(selector).innerText();
    const told = () => page.evaluate(() => {
      const { missions, menu, talk } = window.monsoon.adventure;
      return { running: missions.running?.spec.id ?? null, step: missions.running?.step ?? null, menu: menu?.title ?? null, line: talk.current?.text ?? null, done: [...missions.done] };
    });
    const press = async (key) => { await page.keyboard.press(key); await run(2); };

    await open('test');
    await run(90);
    await shot('start');
    const names = await page.evaluate(() => window.monsoon.adventure.marks.map((m) => m.kind));
    check('Marks point to the giver, the shops, the houses and the races', ['story', 'shop', 'house', 'race'].every((k) => names.includes(k)));

    // Low Tide, from the first word to the money.
    await stand(-206, 346.4);
    check('The giver offers the first job', /Madam Oriel: Low Tide/.test(await text('#ui')));
    await press('f');
    let now = await told();
    check('F takes it on, and she starts to talk', now.running === 'low-tide' && now.line !== null);
    await run(10);
    check('The line is on screen, with a name', (await text('.line')).includes('Madam Oriel') && (await text('.line')).includes(now.line));
    await shot('talk');
    for (let i = 0; i < 3; i++) await press('f');
    now = await told();
    check('F skips what has been read', now.step === 0 && now.line === null);
    check('The objective is on screen', (await text('.goal')).includes("Look at the ferry's engine"));
    await run(200);
    check('An arrow points to a place that is out of sight', !(await page.locator('.arrow').evaluate((e) => e.hidden)) && /\d+ m/.test(await text('.arrow')));
    await shot('arrow');
    await stand(-319, 370.4);
    await press('f');
    await run(90);
    now = await told();
    check('The engine is looked at, and the search begins', now.step === 1 && /Tide\s+[45]:\d\d/.test(await text('.goal')));
    await stand(-60, 341);
    await run(200);
    await shot('part');
    for (const [x, z] of [[-56, 338], [-212, 5], [-336, 62]]) await stand(x, z);
    now = await told();
    check('Walking over the parts picks them up', now.step === 2);
    await stand(-319, 370.4);
    await press('f');
    await run(195);
    now = await told();
    check('The ferry runs, and Oriel pays', now.done.includes('low-tide') && (await text('.earned')).includes('300'));
    await run(20);
    await shot('passed');

    // Losing, and the choice that follows.
    await page.evaluate(() => window.monsoon.adventure.talk.hush());
    await stand(-206, 346.4);
    await press('f');
    for (let i = 0; i < 4; i++) await press('f');
    await page.evaluate(() => {
      const g = window.monsoon;
      g.driving.enter(g.adventure.fleet.get('urns').vehicle);
      for (let i = 0; i < 40; i++) g.frame(1 / 60);
    });
    now = await told();
    check('Hot Chai starts at the wheel, with a meter for the tea', now.running === 'hot-chai' && now.step === 1 && (await text('.goal')).includes('Tea'));
    await shot('chai');
    for (const [width, height] of [[1024, 768], [1366, 768]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      await run(3);
      const boxes = await page.evaluate(() => ['.goal', '.line', '.place', '.heat', '.controls', '.health', '.condition', '.speed', '.cash'].map((s) => [s, document.querySelector(s)?.getBoundingClientRect()]).filter(([, r]) => r && r.width > 0).map(([s, r]) => [s, r.left, r.top, r.right, r.bottom]));
      const clash = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a[1] < b[3] && b[1] < a[3] && a[2] < b[4] && b[2] < a[4]).map((b) => `${a[0]} and ${b[0]}`));
      check(`Nothing overlaps at ${width}x${height}`, clash.length === 0, clash.join(', '));
      await shot(`small-${width}`);
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await run(2);
    await page.evaluate(() => window.monsoon.adventure.missions.fail('There is more tea in the street than in the urns.'));
    await run(4);
    check('Losing asks what to do next', await seen('.menu') && (await told()).menu === 'Hot Chai');
    await shot('failed');
    const still = await page.evaluate(() => { const g = window.monsoon, t = g.sky.hour; for (let i = 0; i < 60; i++) g.frame(1 / 60); return g.sky.hour === t; });
    check('The game stands still behind the menu', still);
    await press('Enter');
    now = await told();
    check('Enter tries again', now.running === 'hot-chai' && now.menu === null);
    await page.evaluate(() => window.monsoon.adventure.missions.abandon());

    // Shops, by keyboard and by mouse.
    await page.evaluate(() => { window.monsoon.zoya.cash = 3000; });
    await stand(-210, 5.5);
    await run(200);
    await press('f');
    check('The tailor opens', (await told()).menu === 'Needle and Oilskin' && (await text('.menu')).includes('Rs 3000'));
    const marked = () => page.evaluate(() => [...document.querySelectorAll('.menu button')].findIndex((b) => b.classList.contains('on')));
    const first = await marked();
    await press('s');
    await press('ArrowDown');
    check('W, S and the arrow keys move through the list', (await marked()) === first + 2, `${first} to ${await marked()}`);
    await shot('shop');
    await page.getByRole('button', { name: /plum/ }).click();
    await run(2);
    check('A click buys a coat, and she puts it on', await page.evaluate(() => window.monsoon.zoya.coat === 4 && window.monsoon.zoya.cash === 2860));
    await press('Escape');
    check('Escape leaves', (await told()).menu === null && !(await seen('.menu')));
    await shot('coat');
    await stand(-120, 352);
    await run(200);
    await press('f');
    await press('Enter');
    check('A house can be bought', await page.evaluate(() => window.monsoon.adventure.shops.houses.has('loft')));
    await shot('house');
    await press('Escape');

    // The rest of the cast, and things that lie about.
    await stand(-228, 63);
    await run(60);
    await shot('biju');
    await stand(-586, 357);
    await run(60);
    await shot('dace');
    await stand(-341, 366);
    await run(60);
    await shot('lantern');

    // The chase, the escort and the boats.
    const mission = (id, done, step) => page.evaluate(([id, done, step]) => {
      const { missions, talk } = window.monsoon.adventure;
      done.forEach((d) => missions.done.add(d));
      if (missions.running) missions.abandon();
      missions.start(id);
      talk.hush();
      window.monsoon.frame(1 / 60);
      missions.enter(step);
    }, [id, done, step]);
    await mission('dead-air', [], 1);
    await stand(536, 6);
    await run(30);
    check('The signal meter is there, and no mark gives the van away', /Signal/.test(await text('.goal')) && await page.locator('.arrow').evaluate((e) => e.hidden));
    await shot('signal');
    await mission('causeway', ['hot-chai', 'dead-air'], 1);
    await stand(478, -117);
    await run(150);
    check('The truck sets off', await page.evaluate(() => window.monsoon.adventure.fleet.get('truck').vehicle.speed > 3));
    await shot('truck');
    await page.evaluate(() => {
      const g = window.monsoon, { missions, fleet } = g.adventure;
      missions.abandon();
      missions.done.add('causeway');
      missions.start('high-water');
      g.adventure.talk.hush();
      g.frame(1 / 60);
      const boat = fleet.get('skiff').vehicle;
      g.driving.enter(boat);
      g.physics.focus(-560, 380);
      g.physics.step();
      boat.place({ x: -590, y: -1.3, z: 372 }, 1.4);
      missions.enter(2);
      missions.enter(3);
      for (let i = 0; i < 60; i++) g.frame(1 / 60);
    });
    check('The crates are aboard, and the channel is marked', await page.evaluate(() => { const a = window.monsoon.adventure; return a.missions.load?.kind === 'crate' && a.marks[0]?.kind === 'gate'; }));
    await shot('boat');
    await page.evaluate(() => window.monsoon.adventure.missions.abandon());

    // A race, on the line.
    await page.evaluate(() => {
      const g = window.monsoon, v = g.vehicles.find((c) => c.spec.id === 'coupe') ?? g.vehicles[0];
      if (g.driving.vehicle) g.driving.eject();
      g.physics.focus(-130, 300);
      g.physics.step();
      v.place({ x: -130, y: 0, z: 300 }, -Math.PI / 2);
      g.driving.enter(v);
      g.rig.cut({ x: -130, y: 0.8, z: 300 });
      for (let i = 0; i < 30; i++) g.frame(1 / 60);
    });
    check('A race is offered on its line', (await text('#ui')).includes('Race the Kettle Run, Rs 40'));
    await press('f');
    await run(40);
    check('The countdown is on screen', /[123]/.test(await text('.banner')));
    await shot('race');

    // Saving: whatever was there comes back after a reload.
    await open('test&save');
    await page.evaluate(() => localStorage.clear());
    await open('test&save');
    await page.evaluate(() => { const g = window.monsoon; g.zoya.cash = 1234; g.adventure.missions.done.add('low-tide'); g.adventure.lanterns.found.add(3); g.sky.hour = 19; });
    await stand(-206, 346.4);
    await press('f');
    for (let i = 0; i < 4; i++) await press('f');
    await page.evaluate(() => { const g = window.monsoon; g.driving.enter(g.adventure.fleet.get('urns').vehicle); for (let i = 0; i < 60; i++) g.frame(1 / 60); });
    await open('test&save');
    await run(3);
    const back = await page.evaluate(() => { const g = window.monsoon; return { cash: g.zoya.cash, done: g.adventure.missions.done.has('low-tide'), lamp: g.adventure.lanterns.found.has(3), hour: g.sky.hour, menu: g.adventure.menu?.title }; });
    check('A reload brings back the money, the story, the lanterns and the hour', back.cash === 1234 && back.done && back.lamp && Math.abs(back.hour - 19) < 0.2, JSON.stringify(back));
    check('And offers to carry on with the job', back.menu === 'Welcome back');
    await shot('welcome');
    await press('Enter');
    await run(30);
    check('Carrying on puts her back in the job', (await told()).running === 'hot-chai');
    await page.evaluate(() => { window.monsoon.saveNow = () => {}; localStorage.setItem('monsoon-mile.save', '{ broken'); });
    await open('test&save');
    await run(30);
    check('A broken save starts a new game, and is kept to one side', await page.evaluate(() => window.monsoon.adventure.missions.done.size === 0 && localStorage.getItem('monsoon-mile.save.unreadable') === '{ broken'));
    await page.evaluate(() => { window.monsoon.saveNow = () => {}; localStorage.clear(); });
  }

  if (wanted('menus')) {
    const open = async (query, size = { width: 1920, height: 1080 }) => {
      await page.setViewportSize(size);
      await page.goto(`${url}?${query}`);
      await page.waitForFunction(() => window.monsoon?.adventure, null, { timeout: 20000 });
    };
    const shot = (name) => page.screenshot({ path: `${OUT}/menus-${name}.png` });
    const seen = (selector) => page.locator(selector).isVisible();
    const text = (selector) => page.locator(selector).innerText();
    const press = async (key) => { await page.keyboard.press(key); await run(2); };
    const pick = async (label) => { await page.locator('.menu button', { hasText: label }).first().click(); await run(2); };
    const hour = () => page.evaluate(() => window.monsoon.sky.hour);
    const settings = () => page.evaluate(() => window.monsoon.settings.data);

    await open('test&title&save');
    await page.evaluate(() => localStorage.clear());
    await open('test&title&save');
    // Reads a copy, so that the game's own canvas keeps its fast path.
    await page.evaluate(() => {
      window.pixels = (canvas) => {
        const c = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d', { willReadFrequently: true });
        c.drawImage(canvas, 0, 0);
        return c.getImageData(0, 0, canvas.width, canvas.height).data;
      };
    });
    await run(30);
    check('The title opens the game, with the rest of the display put away', (await text('.menu h2')) === 'Monsoon Mile' && !(await seen('.health')) && !(await seen('.minimap')));
    const early = await hour();
    await run(60);
    check('The town goes about its day behind the title', (await hour()) > early);
    await shot('title');
    await press('Enter');
    check('Enter starts the game', !(await seen('.menu')) && (await seen('.health')) && (await seen('.minimap')));
    const awake = await page.evaluate(() => {
      const g = window.monsoon, c = document.querySelector('.minimap canvas'), d = window.pixels(c), colors = new Set();
      for (let i = 0; i < d.length; i += 400) colors.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
      return { colors: colors.size, menu: g.screen };
    });
    check('The small map draws the streets', awake.colors > 4, `${awake.colors} colours`);

    await press('Escape');
    const still = await hour();
    await run(60);
    check('Escape pauses, and nothing moves', (await text('.menu h2')) === 'Paused' && (await hour()) === still);
    await shot('pause');
    await press('Escape');
    await run(10);
    check('Escape again carries on', !(await seen('.menu')) && (await hour()) > still);

    await press('m');
    const map = await page.evaluate(() => {
      const c = document.querySelector('.map > canvas').getBoundingClientRect();
      return { wide: c.width, tall: c.height, legend: document.querySelector('.map ul').innerText };
    });
    check('M opens the whole map, with a legend', (await seen('.map')) && map.wide > 1500 && /You/.test(map.legend) && /Shop/.test(map.legend) && /Police/.test(map.legend));
    await shot('map');
    await press('m');
    check('M puts it away', !(await seen('.map')) && (await seen('.health')));

    // Police on the map.
    const cones = async () => page.evaluate(() => {
      const g = window.monsoon, { x, z } = g.player.position;
      for (let i = 0; i < 90; i++) g.frame(1 / 60);
      const c = document.querySelector('.minimap canvas'), d = window.pixels(c);
      let red = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 120 && d[i] > d[i + 1] * 1.25 && d[i] > d[i + 2] * 1.25 && d[i + 2] > 55) red++;
      return { red, officers: [...g.street.police.watchers()].filter((w) => Math.hypot(w.x - x, w.z - z) < 50).length };
    });
    await page.evaluate(() => { const g = window.monsoon, { x, z } = g.player.position; g.street.police.heat.report('officerHurt', x, z); });
    let hunt = await cones();
    for (let i = 0; i < 12 && hunt.officers === 0; i++) hunt = await cones();
    check('Police show on the small map with what they can see', hunt.officers > 0 && hunt.red > 300, `${hunt.officers} near, ${hunt.red} pixels`);
    await shot('hunted');
    await page.evaluate(() => { window.monsoon.street.police.clear(); });

    // Settings, by keyboard and by mouse.
    await press('Escape');
    await pick('Settings');
    await pick('Sound');
    await press('ArrowDown');
    await press('ArrowRight');
    const bar = await page.locator('.menu button[role=slider] div').nth(5).boundingBox();
    await page.mouse.click(bar.x + bar.width * 0.25, bar.y + bar.height / 2);
    await run(2);
    let now = await settings();
    check('Volumes move by key and by mouse', Math.abs(now.volume.vehicles - 0.75) < 0.01 && Math.abs(now.volume.radio - 0.25) < 0.06, `${now.volume.vehicles}, ${now.volume.radio}`);
    await shot('sound');
    await press('Escape');
    await pick('Comfort and display');
    for (const label of ['Subtitles', 'Screen shake', 'Flashes', 'Colour-blind', 'Aim assist']) await pick(label);
    await pick('Graphics');
    await pick('Graphics');
    await pick('Text size');
    await pick('Text size');
    await shot('comfort');
    now = await settings();
    const used = await page.evaluate(() => { const g = window.monsoon, o = g.pipeline.options; g.rig.shake(1); return { shake: g.rig.shaking, flashes: o.flashes, reflections: o.reflections, assist: g.street.combat.assist }; });
    check('Comfort settings reach the game', !used.shake && !used.flashes && !used.reflections && used.assist && now.text === 'largest' && now.safeColors);
    await press('Escape');
    await pick('Keys and gamepad');
    await pick('Get in or out');
    check('A line waits for a key', (await text('.menu')).includes('Press something'));
    await press('f');
    now = await settings();
    check('A key that is taken is swapped, and says so', now.bindings.enter.keys[0] === 'KeyF' && now.bindings.interact.keys[0] === 'KeyE' && (await text('.menu > div > p')).includes('took the old one'));
    check('The message stays in view above the long list', await page.evaluate(() => { const r = document.querySelector('.menu > div > p').getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight / 3; }));
    await shot('keys');
    await press('Escape');
    await press('Escape');
    await press('Escape');
    check('Escape leads all the way out', !(await seen('.menu')));
    check('The key list follows', /F\s+Get in a vehicle/.test(await text('.controls')));
    await page.evaluate(() => { const g = window.monsoon, v = g.vehicles.find((c) => c.spec.id === 'coupe'), { x, z } = v.current.position; g.player.teleport({ x: x + 1.6, y: 0.1, z }); g.rig.cut({ x, y: 0.8, z }); });
    await run(20);
    check('So does the prompt', /^F\s+Drive/.test(await text('.prompt')), await text('.prompt'));
    await press('f');
    await run(5);
    check('And the key works', await page.evaluate(() => window.monsoon.driving.vehicle !== null));
    const tuned = await page.evaluate(() => window.monsoon.settings.data.station);
    await press('q');
    check('Q changes the station', (await settings()).station !== tuned && /FM|Hour|Radio/.test(await text('.notice')), await text('.notice'));
    await shot('large');

    // The largest text still fits.
    await page.evaluate(() => { const g = window.monsoon; g.driving.eject(); g.settings.change((d) => { d.subtitles = true; }); g.adventure.missions.start('low-tide'); });
    for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      await run(3);
      const boxes = await page.evaluate(() => ['.goal', '.line', '.heat', '.controls', '.minimap', '.health', '.stamina', '.cash', '.clock', '.belt'].map((s) => [s, document.querySelector(s)?.getBoundingClientRect()]).filter(([, r]) => r && r.width > 0).map(([s, r]) => [s, r.left, r.top, r.right, r.bottom]));
      const clash = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a[1] < b[3] && b[1] < a[3] && a[2] < b[4] && b[2] < a[4]).map((b) => `${a[0]} and ${b[0]}`));
      const out = boxes.filter((b) => b[1] < 0 || b[2] < 0 || b[3] > width || b[4] > height).map((b) => b[0]);
      check(`Largest text fits at ${width}x${height}`, clash.length === 0 && out.length === 0, [...clash, ...out.map((o) => `${o} off the page`)].join(', '));
      await shot(`largest-${width}`);
    }
    await page.setViewportSize({ width: 1920, height: 1080 });

    // Kept for next time.
    await page.evaluate(() => window.monsoon.saveNow());
    await open('test&title&save');
    await run(2);
    now = await settings();
    check('Settings and keys are kept', now.text === 'largest' && now.bindings.enter.keys[0] === 'KeyF' && (await text('.menu')).includes('Carry on'));
    await pick('New game');
    check('Starting over asks first', (await text('.menu')).includes('wipe it') && (await page.evaluate(() => localStorage.getItem('monsoon-mile.save') !== null)));
    await press('Escape');

    // A gamepad alone.
    await open('test&title');
    await run(2);
    const pad = (down, axes = [0, 0, 0, 0]) => page.evaluate(([down, axes]) => {
      const g = window.monsoon, at = (d) => ({ connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: d.includes(i), value: d.includes(i) ? 1 : 0 })) });
      g.input.pollGamepad([at(down)]);
      g.frame(1 / 60);
      g.input.pollGamepad([{ ...at([]), axes: [0, 0, 0, 0] }]);
      g.frame(1 / 60);
    }, [down, axes]);
    // Backwards past the first line comes to the last, which is the language. The settings are above it.
    await pad([], [0, 1, 0, 0]);
    await pad([], [0, 1, 0, 0]);
    await pad([0]);
    check('A gamepad moves through the menus', (await text('.menu h2')) === 'Settings');
    await pad([1]);
    await pad([12]);
    await pad([12]);
    await pad([0]);
    check('And starts the game, naming its own buttons', !(await seen('.menu')) && /Y\s+Get in a vehicle/.test(await text('.controls')));
    await shot('pad');
    await pad([9]);
    check('Its Menu button pauses', (await text('.menu h2')) === 'Paused');
    await pad([9]);
    await pad([8]);
    check('Its View button opens the map', await seen('.map'));
    await pad([1]);

    // What the light setting saves.
    const cost = (light) => page.evaluate((light) => {
      const g = window.monsoon, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
      g.settings.change((d) => { d.graphics = light ? 'light' : 'full'; });
      for (let i = 0; i < 240; i++) {
        const t = performance.now();
        g.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i > 40) times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return times[times.length >> 1];
    }, light);
    const full = await cost(false), light = await cost(true);
    await shot('light');
    check('Light graphics cost no more', light < full * 1.1, `${light.toFixed(1)} ms against ${full.toFixed(1)} ms`);
  }

  if (wanted('maps')) {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(`${url}?test&lessons`);
    await page.waitForFunction(() => window.monsoon?.adventure, null, { timeout: 20000 });
    const press = async (key) => { await page.keyboard.press(key); await run(2); };
    const pin = () => page.evaluate(() => window.monsoon.adventure.pin);
    const lesson = () => page.locator('.goal').innerText();
    await run(90);
    check('A new player is told how to walk, in the keys that do it', /1 of 6/.test(await lesson()) && /W A S D to walk/.test(await lesson()), (await lesson()).replace(/\n+/g, ', '));
    await page.screenshot({ path: `${OUT}/maps-lesson.png` });
    await page.keyboard.down('d');
    await run(180);
    await page.keyboard.up('d');
    check('And then how to run', /2 of 6/.test(await lesson()) && /Shift/.test(await lesson()));
    await press('Escape');
    await page.locator('.menu button', { hasText: 'Skip the lessons' }).click();
    await run(3);
    check('Lessons can be skipped', !(await page.locator('.goal').isVisible()));

    await press('m');
    await page.locator('.map > canvas').click({ position: { x: 500, y: 250 } });
    await run(2);
    const first = await pin(), way = await page.evaluate(() => window.monsoon.adventure.guide.line.length);
    check('A click marks a place, with a way to it', first !== null && way > 20, `${way} points`);
    await page.screenshot({ path: `${OUT}/maps-pin.png` });
    await page.mouse.move(700, 400);
    // The first notch leaves the whole town, which sits in the middle whatever the pointer does.
    await page.mouse.wheel(0, -600);
    await run(2);
    const under = () => page.evaluate(() => window.monsoon.mapView.frame.under(676, 380));
    const was = await under();
    await page.mouse.wheel(0, -600);
    await run(2);
    const now = await under(), scale = await page.evaluate(() => { const f = window.monsoon.mapView.frame; return f.scale / f.least; });
    check('The wheel zooms to the pointer', scale > 1.3 && Math.hypot(now[0] - was[0], now[1] - was[1]) < 1, `${scale.toFixed(1)} times`);
    await page.mouse.down();
    await page.mouse.move(560, 330, { steps: 5 });
    await page.mouse.up();
    await run(2);
    const moved = await under(), still = await pin();
    check('Dragging moves the sheet and leaves the mark alone', Math.hypot(moved[0] - now[0], moved[1] - now[1]) > 20 && still[0] === first[0]);
    await page.screenshot({ path: `${OUT}/maps-zoom.png` });
    await page.locator('.map button', { hasText: 'Clear mark' }).click();
    await run(2);
    check('The mark can be cleared', (await pin()) === null);
    await page.keyboard.down('a');
    await run(25);
    await page.keyboard.up('a');
    await press('Enter');
    check('Keys alone can mark a place too', (await pin()) !== null);
    await press('m');
    check('M still puts the map away', !(await page.locator('.map').isVisible()));
    await run(20);
    check('The way shows on the small map', await page.evaluate(() => {
      const from = document.querySelector('.minimap canvas'), c = Object.assign(document.createElement('canvas'), { width: from.width, height: from.height }).getContext('2d', { willReadFrequently: true });
      c.drawImage(from, 0, 0);
      const d = c.getImageData(0, 0, from.width, from.height).data;
      let pink = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] === 245 && d[i + 1] === 143 && d[i + 2] === 208) pink++;
      return pink > 100;
    }));
    await page.evaluate(() => { for (let i = 0; i < 12; i++) window.monsoon.adventure.lanterns.found.add(i); });
    await press('m');
    check('Lanterns are counted, and the rest circled', /Lanterns 12 of 20/.test(await page.locator('.map .tally').innerText()) && /A lantern is in here/.test(await page.locator('.map ul').innerText()));
    await page.screenshot({ path: `${OUT}/maps-lanterns.png` });
    await press('m');
  }

  if (wanted('delhi')) {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const began = Date.now();
    await page.goto(`${url}?test&city=delhi`);
    await page.waitForFunction(() => window.monsoon?.adventure && document.querySelector('#view').width === 1920, null, { timeout: 20000 });
    check('Delhi is ready soon after opening', Date.now() - began < 12000, `${((Date.now() - began) / 1000).toFixed(1)} s`);
    const timed = (x, z) => page.evaluate(([x, z]) => {
      const g = window.monsoon, gl = g.pipeline.renderer.getContext(), px = new Uint8Array(4), times = [];
      g.player.teleport({ x, y: 0.3, z });
      g.rig.cut({ x, y: 1, z });
      for (let i = 0; i < 700; i++) {
        const t = performance.now();
        g.frame(1 / 60);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (i >= 300) times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return { median: times[200], p99: times[396] };
    }, [x, z]);
    for (const [name, x, z] of [['Chandni Chowk', -20, -454], ['Connaught Place', -60, -232], ['India Gate', 90, -76], ['the Lotus Temple', 325, 470]]) {
      const { median, p99 } = await timed(x, z);
      check(`A frame at ${name} fits in 16.7 ms`, p99 < 16.7, `median ${median.toFixed(1)} ms, p99 ${p99.toFixed(1)} ms on this machine`);
      await page.screenshot({ path: `${OUT}/delhi-${name.replace(/^the /, '').replace(/ /g, '-').toLowerCase()}.png` });
    }

    // Up to the south gate of Sis Ganj Sahib with a spanner in hand, and in.
    await place(20, 0.2, -420);
    await page.evaluate(() => { window.monsoon.street.combat.arsenal.current = 'wrench'; });
    await page.keyboard.down('w');
    await page.keyboard.down('d');
    await run(150);
    await page.keyboard.up('w');
    await page.keyboard.up('d');
    const within = () => page.evaluate(() => ({ place: window.monsoon.street.combat.sanctuary?.name ?? null, tool: window.monsoon.street.combat.arsenal.current, swing: window.monsoon.street.combat.swing !== null }));
    const calm = await within();
    check('She walks into a gurdwara, and her spanner goes away', calm.place === 'Gurdwara Sis Ganj Sahib' && calm.tool === null, JSON.stringify(calm));
    await page.screenshot({ path: `${OUT}/delhi-gurdwara.png` });
    await page.mouse.move(1100, 500);
    await page.mouse.down();
    await run(3);
    const still = await within();
    await page.mouse.up();
    await run(2);
    check('A click there is not a blow', !still.swing && still.tool === null && /No fighting/.test(await page.locator('body').innerText()));

    await page.keyboard.press('m');
    await run(2);
    check('The map names holy places', /Holy place/.test(await page.locator('.map ul').innerText()));
    await page.screenshot({ path: `${OUT}/delhi-map.png` });
    await page.keyboard.press('m');

    await page.goto(`${url}?test&title&save`);
    await page.waitForFunction(() => window.monsoon, null, { timeout: 20000 });
    await run(3);
    for (const [to, label] of [['delhi', 'Go to Delhi'], ['kesar', 'Go to Kesar Ghat']]) {
      await page.evaluate(() => { window.before = true; });
      await page.locator('.menu button', { hasText: label }).click();
      // The choice is acted on in the next frame, and the page may be gone before that returns.
      await run(2).catch(() => {});
      await page.waitForFunction(() => !window.before && window.monsoon, null, { timeout: 20000 });
      await run(3);
      const title = await page.locator('.menu').innerText();
      check(`The title can go to ${to === 'delhi' ? 'Delhi' : 'Kesar Ghat'}`, title.includes(to === 'delhi' ? 'Go to Kesar Ghat' : 'Go to Delhi'));
      await page.screenshot({ path: `${OUT}/delhi-title-${to}.png` });
    }
  }

  if (wanted('touch')) {
    const phone = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const p = await phone.newPage(), cdp = await phone.newCDPSession(p), at = (list) => list.map(([x, y, id]) => ({ x, y, id }));
    p.setDefaultTimeout(8000);
    p.on('pageerror', (e) => problems.push(e.message));
    const fingers = (type, list = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at(list) });
    const frames = (n) => p.evaluate((n) => { for (let i = 0; i < n; i++) window.monsoon.frame(1 / 60); }, n);
    const middle = async (selector) => { const b = await p.locator(selector).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await p.goto(`${url}?test&title&lessons`);
    await p.waitForFunction(() => window.monsoon?.adventure, null, { timeout: 20000 });
    await frames(5);
    await p.locator('.menu button', { hasText: 'Start' }).tap();
    await frames(80);
    check('A tap starts the game, with thumb controls and no key list', (await p.locator('.touch .main').first().isHidden()) !== (await p.locator('.touch .main').nth(1).isHidden()) && !(await p.locator('.controls').isVisible()));
    check('A phone starts with light graphics', await p.evaluate(() => !window.monsoon.pipeline.options.reflections));
    check('Lessons speak of thumbs', /left thumb/.test(await p.locator('.goal').innerText()));
    const pace = async (reach) => {
      await fingers('touchStart', [[120, 280, 1]]);
      await fingers('touchMove', [[120 + reach, 280, 1]]);
      await frames(40);
      const speed = await p.evaluate(() => window.monsoon.player.speed);
      await fingers('touchEnd');
      await frames(30);
      return { speed, after: await p.evaluate(() => window.monsoon.player.speed) };
    };
    const walk = await pace(-45), run = await pace(90);
    check('The stick walks, runs when pushed further, and stops when let go', walk.speed > 1 && run.speed > walk.speed * 1.3 && walk.after < 0.2 && run.after < 0.2, `${walk.speed.toFixed(1)}, then ${run.speed.toFixed(1)} m/s`);
    await p.screenshot({ path: `${OUT}/touch-foot.png` });

    // At the wheel, with both thumbs at once.
    await p.evaluate(() => { const g = window.monsoon, v = g.vehicles.find((c) => c.spec.id === 'coupe'), { x, z } = v.current.position; g.player.teleport({ x: x + 1.6, y: 0.1, z }); g.rig.cut({ x, y: 0.8, z }); });
    await frames(10);
    const deed = await p.locator('.deeds button').first().innerText();
    await p.locator('.deeds button').first().tap();
    await frames(5);
    check('A button names the car and gets her in', /^Drive the/.test(deed) && (await p.evaluate(() => window.monsoon.driving.vehicle !== null)), deed);
    await p.evaluate(() => { const g = window.monsoon; g.street.traffic.clear(); g.driving.vehicle.place({ x: -60, y: 0.1, z: 303 }, -1.5708); });
    await frames(5);
    const go = await middle('.touch .wheel.main'), brake = await middle('.touch .wheel.second'), drift = await middle('.touch .wheel.third'), left = await middle('.touch .steer.left'), right = await middle('.touch .steer.right');
    check('At the wheel there are arrows in place of the stick', !(await p.locator('.touch .zone').isVisible()));
    await fingers('touchStart', [[...go, 1]]);
    await frames(60);
    const wheel = () => p.evaluate(() => { const { input, driving: { vehicle: v } } = window.monsoon; return { go: input.value('accelerate'), steer: input.steer(), wheels: v.steerInput, heading: v.heading, speed: v.speed }; });
    const straight = await wheel();
    await fingers('touchStart', [[...go, 1], [...left, 2]]);
    await frames(2);
    const nudged = await wheel();
    await frames(20);
    const both = await wheel();
    check('Go and the left arrow work together, and the wheels turn gradually', both.go === 1 && both.steer === -1 && both.speed > 5 && Math.abs(nudged.wheels) < 0.5 && Math.abs(both.wheels) > Math.abs(nudged.wheels) && both.heading - straight.heading > 0.1, JSON.stringify({ nudged: nudged.wheels, ...both }));
    await p.screenshot({ path: `${OUT}/touch-drive.png` });
    await fingers('touchMove', [[...go, 1], [...right, 2]]);
    await frames(30);
    const over = await wheel();
    check('The thumb slides to the right arrow and the car turns back', over.steer === 1 && over.go === 1 && over.heading < both.heading, JSON.stringify(over));
    await fingers('touchStart', [[...go, 1], [...right, 2], [...left, 3]]);
    check('With both arrows down, the newest wins', (await wheel()).steer === -1);
    await fingers('touchMove', [[...brake, 1], [...right, 2], [...left, 3]]);
    const slid = await p.evaluate(() => { const { input } = window.monsoon; return [input.value('accelerate'), input.value('brake')]; });
    check('A thumb slides from Go to Brake', slid[0] === 0 && slid[1] === 1, slid.join(', '));
    await fingers('touchEnd');
    await fingers('touchStart', [[...drift, 3]]);
    check('Drift pulls the handbrake', await p.evaluate(() => window.monsoon.input.held('handbrake')));
    await fingers('touchEnd');
    check('Letting go lets go of everything', await p.evaluate(() => { const { input } = window.monsoon; return !input.held('handbrake') && input.value('brake') === 0 && input.steer() === 0; }));

    // Browsers follow a tap on the street with a pretend mouse, which must not bring the keyboard display back.
    for (const [x, y] of [[422, 195], [500, 130], [422, 195]]) {
      await p.touchscreen.tap(x, y);
      await p.waitForTimeout(350);
      await frames(2);
    }
    check('Tapping the middle of the screen keeps the thumb controls', await p.evaluate(() => { const { input } = window.monsoon; return input.device === 'touch' && input.pointer === null && !input.held('attack') && document.querySelector('#ui').hasAttribute('data-touch'); }));

    // The tool wheel: tap and tap, or slide and let go.
    await p.evaluate(() => { const g = window.monsoon; g.driving.eject(); g.street.combat.arsenal.add('pistol', 20); g.street.combat.arsenal.add('shotgun', 8); });
    await frames(90);
    const hand = () => p.evaluate(() => window.monsoon.street.combat.arsenal.current), tools = await middle('.touch .tools');
    const item = async (i) => { const b = await p.locator('.picker .tool').nth(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    await fingers('touchStart', [[...tools, 1]]);
    await fingers('touchEnd');
    await frames(2);
    const opened = await p.locator('.picker').isVisible(), was = await p.evaluate(() => window.monsoon.time);
    await frames(40);
    const slowed = (await p.evaluate(() => window.monsoon.time)) - was;
    await p.screenshot({ path: `${OUT}/touch-wheel.png` });
    await p.touchscreen.tap(...(await item(3)));
    await frames(3);
    const tapped = await hand(), closed = !(await p.locator('.picker').isVisible());
    check('A tap opens the tool wheel, time slows, and a second tap takes a tool', opened && slowed < 0.25 && tapped === 'pistol' && closed, `${tapped}, ${slowed.toFixed(2)} s passed`);
    await fingers('touchStart', [[...tools, 1]]);
    await fingers('touchMove', [[...(await item(4)), 1]]);
    await fingers('touchEnd');
    await frames(3);
    const slid2 = await hand();
    await fingers('touchStart', [[...tools, 1]]);
    await fingers('touchMove', [[...(await item(5)), 1]]);
    const lit = await p.locator('.picker .on').count();
    await fingers('touchMove', [[...(await item(0)), 1]]);
    await fingers('touchEnd');
    await frames(3);
    check('Sliding to a tool and letting go takes it, a missing one cannot be taken, and Fists puts all away', slid2 === 'shotgun' && lit === 0 && (await hand()) === null, `${slid2}, then ${await hand()}`);
    await fingers('touchStart', [[...tools, 1]]);
    await fingers('touchEnd');
    await p.touchscreen.tap(422, 195);
    await frames(2);
    check('A tap elsewhere shuts the wheel', !(await p.locator('.picker').isVisible()));

    // Shooting, by thumb. One foe stands behind her and one off to the right of the screen.
    const stage = (tool) => p.evaluate((tool) => {
      const g = window.monsoon, { combat, people } = g.street, x = -212, z = 348;
      g.player.teleport({ x, y: 0.1, z });
      g.rig.cut({ x, y: 0.9, z });
      for (let i = 0; i < 20; i++) g.frame(1 / 60);
      for (const q of people.people) q.active = false;
      const put = (dx, dz) => Object.assign(people.people.find((q) => !q.active && !q.officer), { active: true, x: x + dx, y: g.player.position.y, z: z + dz, px: x + dx, py: g.player.position.y, pz: z + dz, vx: 0, vy: 0, vz: 0, mood: 'fight', time: 0, lasts: 999, health: 500, out: false, sore: Infinity, bold: 0, civic: 0, crime: null, arms: 'down' });
      window.foes = [put(-4, -4), put(6, -6)];
      combat.arsenal.add(tool, 40);
      combat.arsenal.current = tool;
      g.player.heading = Math.PI / 4;
      window.shots ??= (g.events.on('weapon:fired', ({ heading }) => window.shots.push(heading)), []);
      window.shots.length = 0;
      g.frame(1 / 60);
    }, tool);
    const fired = () => p.evaluate(() => ({ shots: window.shots.length, way: window.shots.at(-1), hurt: window.foes.map((f) => 500 - f.health) }));
    await stage('pistol');
    const trigger = await middle('.touch .foot.main'), slideTo = (dx, dy) => fingers('touchMove', [[trigger[0] + dx, trigger[1] + dy, 1]]);
    const marked = await p.evaluate(() => document.querySelector('.mark.locked')?.hidden === false);
    await p.screenshot({ path: `${OUT}/touch-aim.png` });
    await fingers('touchStart', [[...trigger, 1]]);
    await frames(1);
    await fingers('touchEnd');
    await frames(20);
    const tap = await fired();
    check('A foe is marked, and one tap is one shot that hits them, even behind her', marked && tap.shots === 1 && tap.hurt[0] > 0 && tap.hurt[1] === 0, JSON.stringify(tap));
    await stage('pistol');
    await fingers('touchStart', [[...trigger, 1]]);
    await frames(60);
    const kept = await fired();
    // People run from gunfire, so the second one is put back where the thumb is going to point.
    await p.evaluate(() => Object.assign(window.foes[1], { x: -217, z: 353, px: -217, pz: 353, mood: 'fight', time: 0, vx: 0, vz: 0 }));
    await slideTo(-60, 0);
    await frames(40);
    await p.screenshot({ path: `${OUT}/touch-shoot.png` });
    const swung = await fired();
    await fingers('touchEnd');
    await frames(5);
    const ended = (await fired()).shots;
    await frames(40);
    check('Holding keeps firing, sliding turns the fire on someone else, and letting go stops it', kept.shots >= 3 && kept.hurt[1] === 0 && swung.hurt[1] > 0 && (await fired()).shots === ended, `${kept.shots} shots, then ${JSON.stringify(swung)}`);
    // With nobody about, the gun waits a moment for the thumb to aim.
    await stage('shotgun');
    await p.evaluate(() => { for (const f of window.foes) f.active = false; window.monsoon.frame(1 / 60); });
    await fingers('touchStart', [[...trigger, 1]]);
    await frames(1);
    const early = (await fired()).shots;
    await slideTo(0, -60);
    await frames(3);
    const first = await fired();
    await fingers('touchEnd');
    await frames(30);
    // Up the screen is north-west.
    check('The first shot waits for the aim', early === 0 && first.shots === 1 && Math.cos(first.way + (Math.PI * 3) / 4) > 0.99, JSON.stringify(first));
    const thrown = [];
    for (const far of [30, 90]) {
      await stage('smoke');
      await p.evaluate(() => { for (const f of window.foes) f.active = false; });
      await fingers('touchStart', [[...trigger, 1]]);
      await slideTo(far, 0);
      await frames(5);
      const held = await p.evaluate(() => window.monsoon.street.combat.canisters.length);
      await fingers('touchEnd');
      await frames(2);
      thrown.push(await p.evaluate((held) => { const c = window.monsoon.street.combat.canisters[0]; return held === 0 && c ? Math.hypot(c.to.x - c.from.x, c.to.z - c.from.z) : 0; }, held));
      await frames(90);
    }
    check('Smoke goes when the thumb lets go, further for a longer slide', thrown[0] > 2 && thrown[1] > thrown[0] * 1.8, thrown.map((d) => `${d.toFixed(1)} m`).join(', '));
    // Walking one way with a gun in hand, then another.
    await stage('pistol');
    await p.evaluate(() => { for (const f of window.foes) f.active = false; });
    const faced = [];
    for (const dx of [40, -40]) {
      await fingers('touchStart', [[120, 280, 2]]);
      await fingers('touchMove', [[120 + dx, 280, 2]]);
      await frames(25);
      faced.push(await p.evaluate(() => window.monsoon.player.heading));
      await fingers('touchEnd');
      await frames(10);
    }
    check('She turns round with a gun in hand', Math.cos(faced[0] - faced[1]) < -0.95);

    // The map, by touch.
    await p.locator('.minimap').tap();
    await frames(2);
    check('The small map opens the large one', await p.locator('.map').isVisible());
    await fingers('touchStart', [[380, 180, 1]]);
    await fingers('touchEnd');
    await frames(2);
    const put = await p.evaluate(() => ({ pin: window.monsoon.adventure.pin, scale: window.monsoon.mapView.frame.scale }));
    await fingers('touchStart', [[360, 180, 1], [440, 180, 2]]);
    await fingers('touchMove', [[300, 180, 1], [500, 180, 2]]);
    await fingers('touchEnd');
    await frames(2);
    const pinched = await p.evaluate(() => ({ pin: window.monsoon.adventure.pin, scale: window.monsoon.mapView.frame.scale }));
    check('A tap marks a place, and two fingers zoom without marking another', put.pin !== null && pinched.scale > put.scale * 1.5 && pinched.pin[0] === put.pin[0], `${(pinched.scale / put.scale).toFixed(1)} times`);
    await p.screenshot({ path: `${OUT}/touch-map.png` });
    await p.locator('.map button', { hasText: 'Close' }).tap();
    await frames(2);

    // Nothing in the way of anything else, from the smallest phone to a tablet.
    await p.evaluate(() => { const g = window.monsoon; g.adventure.setPin(null); g.adventure.lessons.skip(); g.adventure.missions.done.add('low-tide'); g.street.police.heat.report('officerHurt', 0, 0); g.adventure.missions.start('low-tide'); });
    for (const [width, height, text] of [[667, 375, 'normal'], [667, 300, 'normal'], [740, 360, 'normal'], [844, 390, 'largest'], [932, 430, 'normal'], [1180, 820, 'normal']]) for (const riding of [true, false]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(([text, riding]) => { const g = window.monsoon; g.settings.change((d) => { d.text = text; }); if (!riding && g.driving.vehicle) g.driving.eject(); if (riding && !g.driving.vehicle) g.driving.enter(g.vehicles.find((c) => c.spec.id === 'coupe')); if (g.adventure.talk.quiet) g.adventure.talk.say([{ who: 'dace', text: 'Mechanic. That truck is my evidence. Kindly fall in the river.' }]); }, [text, riding]);
      await p.waitForTimeout(150);
      await frames(12);
      const { clash, out } = await p.evaluate(([w, h]) => {
        const list = ['.goal', '.line', '.heat', '.minimap', '.purse', '.vitals', '.touch button', '.deeds button'].flatMap((s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility()).map((e) => [e.textContent.slice(0, 14) || s, e.getBoundingClientRect()])).filter(([, r]) => r.width > 0);
        // Round buttons do not reach into their own corners.
        const near = (a, b) => a.left < b.right - 3 && b.left < a.right - 3 && a.top < b.bottom - 3 && b.top < a.bottom - 3, round = (r) => Math.abs(r.width - r.height) < 0.5 && r.width > 30;
        const hit = (a, b) => (round(a) && round(b) ? Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2) < (a.width + b.width) / 2 : near(a, b));
        return { clash: list.flatMap(([n, a], i) => list.slice(i + 1).filter(([m, b]) => a !== b && !(a.left === b.left && a.top === b.top) && hit(a, b)).map(([m]) => `${n} and ${m}`)), out: list.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > w || r.bottom > h).map(([n]) => n) };
      }, [width, height]);
      check(`Thumb controls fit at ${width}x${height}, ${text} text, ${riding ? 'driving' : 'on foot'}`, clash.length === 0 && out.length === 0, [...clash, ...out.map((o) => `${o} off the page`)].join('; '));
      await p.screenshot({ path: `${OUT}/touch-${width}x${height}-${riding ? 'drive' : 'foot'}.png` });
      if (!riding) continue;
      // Flat out in every direction, the car has to stay out from under everything.
      const hidden = await p.evaluate(() => {
        const { rig, pipeline } = window.monsoon, panels = ['.goal', '.line', '.heat', '.minimap', '.purse', '.vitals', '.touch button'].flatMap((s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility()).map((e) => [e.textContent.slice(0, 12) || e.getAttribute('aria-label') || s, e.getBoundingClientRect()])), under = [];
        for (let turn = 0; turn < 8; turn++) {
          const h = (turn * Math.PI) / 4, v = { x: Math.sin(h) * 28, y: 0, z: Math.cos(h) * 28 }, at = { x: 0, y: 0.8, z: 0 };
          rig.cut(at);
          for (let i = 0; i < 240; i++) { at.x += v.x / 60; at.z += v.z / 60; rig.update(at, v, 1 / 60, null, true); }
          pipeline.render(rig.view, at, rig.zoom, 0);
          const q = pipeline.over(at), half = innerWidth * 0.045;
          for (const [name, r] of panels) if (q.x + half > r.left && q.x - half < r.right && q.y + half * 0.7 > r.top && q.y - half * 0.7 < r.bottom) under.push(`${turn * 45}° ${name}`);
        }
        return under;
      });
      check(`The car stays in the clear at ${width}x${height}, ${text} text`, hidden.length === 0, hidden.join('; '));
    }
    await p.setViewportSize({ width: 390, height: 844 });
    check('Held upright, it asks to be turned', await p.locator('.turn').isVisible());
    await p.screenshot({ path: `${OUT}/touch-upright.png` });
    await p.setViewportSize({ width: 844, height: 390 });

    // A processor four times slower than this one, as in an older phone.
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const spent = await p.evaluate(() => {
      const g = window.monsoon, times = [];
      g.settings.change((d) => { d.text = 'normal'; });
      if (!g.driving.vehicle) g.driving.enter(g.vehicles.find((c) => c.spec.id === 'coupe'));
      g.input.touch.hold('accelerate', true);
      for (let i = 0; i < 360; i++) { const t = performance.now(); g.frame(1 / 60); times.push(performance.now() - t); }
      times.sort((a, b) => a - b);
      return { median: times[180], p95: times[342] };
    });
    check('A processor four times slower still keeps up with 30 frames a second', spent.p95 < 33, `median ${spent.median.toFixed(1)} ms, p95 ${spent.p95.toFixed(1)} ms`);
    await phone.close();
  }

  if (wanted('sound')) {
    await page.goto(`${url}?test&sound&level=yard`);
    await page.waitForFunction(() => window.monsoon, null, { timeout: 20000 });
    check('No sound card is asked for before a key is pressed', await page.evaluate(() => window.monsoon.sound.mixer === null));
    await page.keyboard.press('x');
    check('The first key wakes the sound', await page.evaluate(() => window.monsoon.sound.mixer !== null));
    // Everything is played into a buffer and measured, as nobody is listening.
    const heard = await page.evaluate(async () => {
      const { sound, settings, events } = window.monsoon, Scape = sound.constructor, Mixer = sound.mixer.constructor, Radio = sound.radio.constructor, RATE = 24000;
      const measure = (d) => { let peak = 0, sum = 0; for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } return { peak, rms: Math.sqrt(sum / d.length) }; };
      /** Strength at one frequency. */
      const at = (d, hz) => { const w = (2 * Math.PI * hz) / RATE, k = 2 * Math.cos(w); let a = 0, b = 0; for (const v of d) [a, b] = [v + k * a - b, a]; return Math.sqrt(a * a + b * b - k * a * b) / d.length; };
      const names = ['step', 'stepWet', 'splash', 'punch', 'shot', 'shotgun', 'crash', 'bump', 'glass', 'blast', 'door', 'horn', 'thunder', 'done', 'lost', 'wanted', 'cash', 'menuMove'];
      const effects = Object.fromEntries(await Promise.all(names.map(async (name) => {
        const c = new OfflineAudioContext(1, RATE * 2, RATE), m = new Mixer(c);
        m.setVolumes(1, Object.fromEntries(Object.keys(settings.data.volume).map((k) => [k, 1])));
        m.play(name);
        return [name, measure((await c.startRendering()).getChannelData(0)).peak];
      })));
      const stations = await Promise.all([1, 2, 3].map(async (n) => {
        const c = new OfflineAudioContext(1, RATE * 30, RATE), r = new Radio(c, c.destination);
        r.tune(n);
        r.schedule(n, 0, 30);
        return measure((await c.startRendering()).getChannelData(0));
      }));
      // One vehicle at a set speed, with the radio off.
      const drive = async (speed, more = {}, quiet = false) => {
        const c = new OfflineAudioContext(1, RATE * 2, RATE), bus = new events.constructor(), s = new Scape(bus, () => c), wheel = { grounded: true, slide: more.slide ?? 0 };
        s.apply({ ...settings.data, station: 0 });
        s.wake();
        s.hush(quiet);
        const v = { id: 1, wrecked: false, forwardSpeed: speed, speed, reversing: false, braking: false, spec: { id: 'coupe', wheels: {}, seat: null }, tuning: { topSpeed: 28 }, wheels: [wheel, wheel], current: { position: { x: 0, y: 0, z: 0 } } };
        const tick = () => s.update({ dt: 1 / 30, here: { x: 0, y: 0, z: 0 }, driven: more.walking ? null : v, throttle: 0.6, handbrake: false, others: [], sirens: [], rain: 0, wind: 0.4, wet: 0, tool: null, sick: 0, ...more });
        tick();
        for (let t = 1 / 30; t < 1.95; t += 1 / 30) c.suspend(t).then(() => { tick(); c.resume(); });
        return (await c.startRendering()).getChannelData(0).subarray(RATE);
      };
      // The lowest strong tone, which is the note. Those above it are its overtones.
      const tone = (d) => { const all = Array.from({ length: 460 }, (_, i) => at(d, 40 + i)), most = Math.max(...all); return 40 + all.findIndex((v, i) => v > most * 0.4 && v >= (all[i + 1] ?? 0)); };
      const slow = await drive(2), fast = await drive(27), dry = await drive(0, { walking: true });
      return {
        effects, stations, slow: tone(slow), fast: tone(fast), engine: measure(fast).rms, idle: measure(dry).rms, quiet: measure(await drive(27, {}, true)).rms,
        rain: measure(await drive(0, { walking: true, rain: 1 })).rms, skid: measure(await drive(15, { slide: 1 })).rms, grip: measure(await drive(15)).rms,
      };
    });
    const peaks = Object.values(heard.effects), odd = Object.entries(heard.effects).filter(([, p]) => p < 0.02 || p > 1).map(([n, p]) => `${n} ${p.toFixed(3)}`);
    check('Every effect can be heard, and none clips', odd.length === 0, odd.join(', ') || `peaks ${Math.min(...peaks).toFixed(2)} to ${Math.max(...peaks).toFixed(2)}`);
    check('A blast is louder than a crash, and a crash than a footstep', heard.effects.blast > heard.effects.crash && heard.effects.crash > heard.effects.step * 2);
    const loud = heard.stations.map((s) => s.rms);
    check('Three stations play, about as loud as each other', Math.min(...loud) > 0.05 && Math.max(...loud) < Math.min(...loud) * 1.6 && heard.stations.every((s) => s.peak < 1), loud.map((v) => v.toFixed(3)).join(', '));
    check('The engine note rises with the revs', heard.fast > heard.slow * 1.8, `${heard.slow} Hz, then ${heard.fast} Hz`);
    check('Rain and skids add to it', heard.rain > heard.idle * 2 + 0.002 && heard.skid > heard.grip * 1.1, `rain ${heard.rain.toFixed(4)}, skid ${heard.skid.toFixed(4)} over ${heard.grip.toFixed(4)}`);
    check('A menu silences the game', heard.quiet < 0.0005 && heard.engine > 0.01, `${heard.quiet.toFixed(5)} against ${heard.engine.toFixed(4)}`);

    // In the real game, with everything on.
    await page.goto(`${url}?test&sound`);
    await page.waitForFunction(() => window.monsoon?.adventure, null, { timeout: 20000 });
    await page.keyboard.press('x');
    const spent = await page.evaluate(() => {
      const g = window.monsoon, times = [], v = g.vehicles.find((c) => c.spec.id === 'coupe');
      g.driving.enter(v);
      g.sky.turn('storm', true);
      const real = g.sound.update.bind(g.sound);
      g.sound.update = (scene) => { const t = performance.now(); real(scene); times.push(performance.now() - t); };
      for (let i = 0; i < 400; i++) g.frame(1 / 60);
      times.sort((a, b) => a - b);
      return { median: times[times.length >> 1], p99: times[Math.floor(times.length * 0.99)], frames: times.length };
    });
    check('Sound takes little of each frame', spent.median < 0.6 && spent.frames > 300, `median ${spent.median.toFixed(2)} ms, p99 ${spent.p99.toFixed(2)} ms`);
  }

  if (wanted('page')) {
    // The ordinary page: its own loop, no test hooks.
    await page.setViewportSize({ width: 1920, height: 1080 });
    const rate = () => page.evaluate(() => new Promise((done) => {
      const start = performance.now();
      let n = 0;
      const tick = () => { n++; const t = performance.now() - start; if (t < 2500) requestAnimationFrame(tick); else done((n * 1000) / t); };
      requestAnimationFrame(tick);
    }));
    // Chrome halves its own rate on a low battery, so judge the game against an empty page.
    await page.goto('about:blank');
    const ceiling = await rate();
    await page.goto(url, { waitUntil: 'commit' });
    await page.locator('.loading').waitFor();
    await page.locator('.menu h2').waitFor();
    check('A loading screen comes before the title, and goes', !(await page.locator('.loading').isVisible()));
    await page.waitForTimeout(1200);
    const fps = await rate();
    check('The page opens on the title', (await page.locator('.menu h2').innerText()) === 'Monsoon Mile');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const played = await rate();
    check('The game itself keeps up, sound and maps included', played > Math.min(60, ceiling) * 0.96, `${played.toFixed(0)} fps`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    check('Escape pauses it', (await page.locator('.menu h2').innerText()) === 'Paused');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForTimeout(100);
    check('Clicking another window pauses it', (await page.locator('.menu h2').innerText()) === 'Paused');
    check('Normal page keeps up with the browser', fps > Math.min(60, ceiling) * 0.96, `${fps.toFixed(0)} fps; an empty page gets ${ceiling.toFixed(0)}`);
    if (ceiling < 58) console.log('NOTE  This browser is capped below 60 fps, so 60 fps was not shown here. Plug in and run again.');
    check('Test hook is absent from the normal page', await page.evaluate(() => window.monsoon === undefined));
  }
  check('No console errors or warnings', problems.length === 0, problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
console.log(failed ? `${failed} check(s) failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
