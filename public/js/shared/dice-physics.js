'use strict';

// Physique des dés 3D. Partagé par le navigateur et les tests.
//
// Le serveur tire le résultat ; ce fichier ne fait que le mettre en scène. Le lancer est
// simulé en entier avant d'être montré, puis le dé est tourné dès le départ selon une de
// ses symétries : la face posée sur le dessus porte alors le nombre tiré, sans tricherie visible.
//
// La simulation n'emploie que + − × ÷ et √, exacts partout : une même graine donne le même
// lancer sur tous les appareils (Math.sin peut différer d'un navigateur à l'autre).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DicePhysics = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  // --- Vecteurs et quaternions [x, y, z, w] -------------------------------------------------
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const length = a => Math.sqrt(dot(a, a));
  const unit = a => scale(a, 1 / (length(a) || 1));
  const turn = (q, v) => {
    const t = scale(cross(q, v), 2);
    return add(add(v, t, q[3]), cross(q, t));
  };
  const multiply = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
  const normalized = q => { const n = 1 / Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]); return [q[0] * n, q[1] * n, q[2] * n, q[3] * n]; };
  /** Quaternion de la rotation qui envoie le repère (a, b, a×b) sur (c, d, c×d). */
  function between(a, b, c, d) {
    const e = cross(a, b), f = cross(c, d);
    const m = [0, 1, 2].map(i => [0, 1, 2].map(j => c[i] * a[j] + d[i] * b[j] + f[i] * e[j]));
    const trace = m[0][0] + m[1][1] + m[2][2];
    if (trace > 0) {
      const s = Math.sqrt(trace + 1) * 2;
      return normalized([(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]);
    }
    const i = m[0][0] > m[1][1] && m[0][0] > m[2][2] ? 0 : m[1][1] > m[2][2] ? 1 : 2, j = (i + 1) % 3, k = (i + 2) % 3;
    const s = Math.sqrt(Math.max(0, 1 + m[i][i] - m[j][j] - m[k][k])) * 2, q = [0, 0, 0, 0];
    q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s; q[3] = (m[k][j] - m[j][k]) / s;
    return normalized(q);
  }

  /** Suite pseudo-aléatoire entière, identique partout. */
  function sequence(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --- Formes ------------------------------------------------------------------------------------
  const PHI = (1 + Math.sqrt(5)) / 2, SIGNS = [1, -1];
  const POINTS = {
    d4: () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
    d6: () => SIGNS.flatMap(x => SIGNS.flatMap(y => SIGNS.map(z => [x, y, z]))),
    d8: () => SIGNS.flatMap(s => [[s, 0, 0], [0, s, 0], [0, 0, s]]),
    d10: () => {
      const c1 = PHI / 2, s1 = Math.sqrt(1 - c1 * c1), c2 = (PHI - 1) / 2, s2 = Math.sqrt(1 - c2 * c2);
      const ring = [[1, 0], [c1, s1], [c2, s2], [-c2, s2], [-c1, s1], [-1, 0], [-c1, -s1], [-c2, -s2], [c2, -s2], [c1, -s1]];
      const top = 1.02, wave = top * (1 - c1) / (1 + c1); // chaque face reste plane
      return [...ring.map(([x, y], i) => [x, y, i % 2 ? -wave : wave]), [0, 0, top], [0, 0, -top]];
    },
    d12: () => [...POINTS.d6(), ...SIGNS.flatMap(a => SIGNS.flatMap(b => [[0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [b * PHI, 0, a / PHI]]))],
    d20: () => SIGNS.flatMap(a => SIGNS.flatMap(b => [[0, a, b * PHI], [a, b * PHI, 0], [b * PHI, 0, a]]))
  };
  // Rayon du dé, et inertie rapportée à m·r² (la même autour de tous les axes d'un solide régulier).
  const SIZES = { d4: [1.2, 0.133], d6: [1.13, 0.222], d8: [1.12, 0.2], d10: [1.1, 0.22], d12: [1.08, 0.3], d20: [1.15, 0.3] };

  function faces(points) {
    const found = [];
    for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) for (let k = j + 1; k < points.length; k++) {
      let normal = cross(add(points[j], points[i], -1), add(points[k], points[i], -1));
      if (length(normal) < 1e-6) continue;
      normal = unit(normal);
      if (dot(normal, points[i]) < 0) normal = scale(normal, -1);
      const offset = dot(normal, points[i]);
      if (points.some(p => dot(normal, p) > offset + 1e-6) || found.some(f => dot(f.normal, normal) > 1 - 1e-6)) continue;
      found.push({ normal, offset, corners: points.flatMap((p, index) => (dot(normal, p) > offset - 1e-6 ? [index] : [])) });
    }
    for (const face of found) {
      // Tour de la face dans l'ordre, vue de l'extérieur.
      face.center = scale(face.corners.reduce((sum, i) => add(sum, points[i]), [0, 0, 0]), 1 / face.corners.length);
      const x = unit(add(points[face.corners[0]], face.center, -1)), y = cross(face.normal, x);
      const angle = i => { const p = add(points[i], face.center, -1); return Math.atan2(dot(p, y), dot(p, x)); };
      face.corners.sort((a, b) => angle(a) - angle(b));
    }
    return found;
  }

  /** Numérote les faces ; les faces opposées ont une somme constante, comme sur un vrai dé. */
  function numbers(directions) {
    const values = Array(directions.length).fill(0), total = directions.length;
    const pairs = [];
    directions.forEach((d, i) => { if (!pairs.some(p => p.includes(i))) pairs.push([i, directions.findIndex(e => dot(d, e) < -1 + 1e-6)]); });
    if (pairs.some(p => p[1] < 0)) return values.map((_, i) => i + 1);
    pairs.forEach(([a, b], i) => { const low = i % 2 ? total - i : i + 1; values[a] = low; values[b] = total + 1 - low; });
    return values;
  }

  const shapes = Object.create(null);
  function shape(kind) {
    if (shapes[kind]) return shapes[kind];
    if (!Object.hasOwn(POINTS, kind)) return null;
    const [radius, inertia] = SIZES[kind];
    const raw = POINTS[kind](), size = radius / Math.max(...raw.map(length));
    const points = raw.map(p => scale(p, size)), sides = faces(points);
    // Un dé à quatre faces se lit à sa pointe, les autres sur leur dessus.
    const byCorner = kind === 'd4';
    const readings = byCorner ? points.map(unit) : sides.map(face => face.normal);
    const values = numbers(readings);
    // Haut du nombre sur chaque face : vers un sommet, sauf sur le cube.
    const ups = sides.map(face => {
      let target = points[face.corners[0]];
      if (kind === 'd6') target = scale(add(target, points[face.corners[1]]), 0.5);
      if (kind === 'd10') target = points[face.corners.find(i => i >= 10)];
      return unit(add(target, face.center, -1));
    });
    // Rotations qui laissent la forme inchangée.
    const symmetries = [], first = sides[0], from = unit(add(points[first.corners[0]], first.center, -1));
    for (const face of sides) for (const corner of face.corners) {
      const q = between(first.normal, from, face.normal, unit(add(points[corner], face.center, -1)));
      const map = readings.map(d => { const t = turn(q, d); return readings.findIndex(e => dot(t, e) > 1 - 1e-6); });
      if (map.includes(-1) || points.some(p => { const t = turn(q, p); return !points.some(o => length(add(t, o, -1)) < 1e-5); })) continue;
      symmetries.push({ q, map });
    }
    const inner = Math.min(...sides.map(face => face.offset));
    // Directions d'arêtes, sans les parallèles.
    const edges = [];
    for (const face of sides) face.corners.forEach((corner, i) => {
      const along = unit(add(points[face.corners[(i + 1) % face.corners.length]], points[corner], -1));
      if (!edges.some(e => { const d = dot(e, along); return d > 1 - 1e-6 || d < -1 + 1e-6; })) edges.push(along);
    });
    return (shapes[kind] = { kind, radius, inner, inertia: inertia * radius * radius, points, faces: sides, readings, values, ups, symmetries, edges, byCorner });
  }

  /** Dés à montrer pour un jet, ou null si l'un d'eux n'existe pas en vrai (d3, d1000…) ou s'ils sont trop nombreux. */
  const MAX_DICE = 12;
  function diceOf(terms) {
    const dice = [];
    for (const term of terms || []) {
      if (!term.dice) continue;
      for (const { value, kept } of term.dice) {
        if (term.sides === 100) dice.push({ kind: 'd10', skin: 'tens', value: (Math.floor(value / 10) % 10) || 10, kept }, { kind: 'd10', skin: 'units', value: (value % 10) || 10, kept });
        else if (Object.hasOwn(POINTS, `d${term.sides}`)) dice.push({ kind: `d${term.sides}`, skin: 'plain', value, kept });
        else return null;
        if (dice.length > MAX_DICE) return null;
      }
    }
    return dice.length ? dice : null;
  }

  // --- Lancer --------------------------------------------------------------------------------------
  const STEP = 1 / 180, FRAME = 3, GRAVITY = 46, LIMIT = 6, LONGEST = 3.5; // 60 images par seconde ; durées en secondes
  const BOUNCE = 0.48, FRICTION = 0.36, SLOP = 0.012;
  const arena = count => 3.4 + 1.35 * Math.sqrt(count);

  /**
   * Chevauchement de deux dés : axe de moindre pénétration parmi leurs faces, dirigé de b vers a,
   * et points d'appui. Renvoie null s'ils ne se touchent pas.
   */
  function overlap(a, b) {
    let deepest = -Infinity, normal = null, owner = null;
    for (const [one, other, flip] of [[b, a, 1], [a, b, -1]]) for (const face of one.form.faces) {
      const n = turn(one.q, face.normal), limit = dot(n, one.p) + face.offset;
      let low = Infinity;
      for (const point of other.world) { const d = dot(n, point); if (d < low) low = d; }
      if (low - limit > 0) return null;
      if (low - limit > deepest) { deepest = low - limit; normal = scale(n, flip); owner = one; }
    }
    // Arête contre arête : deux dés peuvent encore être séparés par un axe perpendiculaire aux deux.
    if (deepest > -0.3) for (const e of a.form.edges) for (const f of b.form.edges) {
      const axis = cross(turn(a.q, e), turn(b.q, f)), size = length(axis);
      if (size < 0.05) continue;
      let lowA = Infinity, highA = -Infinity, lowB = Infinity, highB = -Infinity;
      for (const p of a.world) { const d = dot(axis, p); if (d < lowA) lowA = d; if (d > highA) highA = d; }
      for (const p of b.world) { const d = dot(axis, p); if (d < lowB) lowB = d; if (d > highB) highB = d; }
      if (lowA > highB || lowB > highA) return null;
    }
    const within = (point, die) => {
      const local = turn([-die.q[0], -die.q[1], -die.q[2], die.q[3]], add(point, die.p, -1));
      return die.form.faces.every(face => dot(face.normal, local) < face.offset + 0.02);
    };
    const depth = -deepest, points = [];
    const other = owner === a ? b : a, outward = scale(normal, owner === b ? 1 : -1);
    const surface = Math.max(...owner.world.map(p => dot(outward, p)));
    for (const point of other.world) if (within(point, owner)) points.push({ point, depth: Math.min(depth, Math.max(0, surface - dot(outward, point))) });
    for (const point of owner.world) if (within(point, other)) points.push({ point, depth });
    if (!points.length) points.push({ point: scale(add(a.p, b.p), 0.5), depth });
    return { normal, depth, points };
  }

  function attempt(dice, { seed, force, angle }) {
    const random = sequence(seed), spread = () => random() * 2 - 1;
    const R = arena(dice.length), toward = angle;
    const side = [-toward[1], toward[0], 0];
    const bodies = dice.map(({ kind }, i) => {
      const form = shape(kind), row = Math.floor(i / 4), column = (i % 4) - (Math.min(4, dice.length - row * 4) - 1) / 2;
      const p = add(add([0, 0, 3.4 + row * 2.4 + random() * 0.5], toward, -R * 0.62), side, column * 2.25);
      const speed = (8 + 15 * force) * (0.85 + random() * 0.3);
      let q; do { q = [spread(), spread(), spread(), spread()]; } while (dot(q, q) + q[3] * q[3] > 1 || dot(q, q) < 0.01);
      let axis; do { axis = [spread(), spread(), spread()]; } while (dot(axis, axis) > 1 || dot(axis, axis) < 0.05);
      // Le dé part en roulant dans le sens du geste, avec un effet propre à chacun.
      const spin = add(scale(cross([0, 0, 1], toward), 6 + 12 * force), unit(axis), 7 + 11 * force);
      return { form, p, q: normalized(q), v: add(add(scale(toward, speed), side, spread() * 3), [0, 0, 1], 2 + random() * 4 * force), w: spin, still: 0, asleep: false, frames: [], turned: null };
    });
    const impacts = [];
    let time = 0;
    const record = () => { for (const b of bodies) b.frames.push([...b.p, ...b.q]); };
    const refresh = b => { b.world = b.form.points.map(p => add(turn(b.q, p), b.p)); };
    const velocity = (b, r) => add(b.v, cross(b.w, r));
    const push = (b, r, impulse) => { b.v = add(b.v, impulse); b.w = add(b.w, cross(r, impulse), 1 / b.form.inertia); };
    const ease = (b, r, n) => { const c = cross(r, n); return 1 + dot(c, c) / b.form.inertia; };
    bodies.forEach(refresh);
    record();
    for (let step = 1; time < LIMIT; step++) {
      time = step * STEP;
      for (const b of bodies) if (!b.asleep) b.v = [b.v[0], b.v[1], b.v[2] - GRAVITY * STEP];
      const contacts = [];
      const touch = (a, b, point, normal, depth) => {
        const ra = add(point, a.p, -1), rb = b && add(point, b.p, -1);
        const relative = () => (b ? add(velocity(a, ra), velocity(b, rb), -1) : velocity(a, ra));
        const closing = dot(relative(), normal);
        contacts.push({ a, b, ra, rb, normal, depth, relative, mass: 1 / (ease(a, ra, normal) + (b ? ease(b, rb, normal) : 0)), want: closing < -2.2 ? -BOUNCE * closing : 0, sum: 0, rub: [0, 0, 0] });
        if (closing < -3) impacts.push({ time, speed: -closing, dice: Boolean(b), at: point, die: bodies.indexOf(a) });
      };
      for (const b of bodies) {
        if (b.asleep) continue;
        for (const point of b.world) {
          if (point[2] < 0) touch(b, null, point, [0, 0, 1], -point[2]);
          const far = Math.sqrt(point[0] * point[0] + point[1] * point[1]);
          if (far > R) touch(b, null, point, [-point[0] / far, -point[1] / far, 0], far - R);
        }
      }
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j], gap = add(a.p, b.p, -1), far = length(gap);
        if ((a.asleep && b.asleep) || far > a.form.radius + b.form.radius) continue;
        const before = contacts.length, hit = overlap(a, b);
        if (hit) for (const { point, depth } of hit.points) touch(a, b, point, hit.normal, depth);
        if (hit && hit.depth > 0.06) a.still = b.still = 0; // deux dés encore mêlés ne se figent pas
        if (contacts.length > before) { // un choc réveille un dé posé
          const hard = contacts.slice(before).some(c => dot(c.relative(), c.normal) < -1);
          for (const die of [a, b]) if (die.asleep && hard) { die.asleep = false; die.still = 0; }
        }
      }
      for (let round = 0; round < 7; round++) for (const c of contacts) {
        const { a, b, ra, rb, normal } = c;
        const pull = Math.min(4, Math.max(0, c.depth - SLOP) * 0.12 / STEP);
        const impulse = (Math.max(c.want, pull) - dot(c.relative(), normal)) * c.mass;
        const next = Math.max(0, c.sum + impulse), change = scale(normal, next - c.sum);
        c.sum = next;
        if (!a.asleep) push(a, ra, change);
        if (b && !b.asleep) push(b, rb, scale(change, -1));
        // Frottement de Coulomb, borné par l'appui.
        const slip = c.relative(), along = add(slip, normal, -dot(slip, normal)), speed = length(along);
        if (speed < 1e-6) continue;
        const direction = scale(along, 1 / speed);
        const wanted = add(c.rub, direction, -speed / (ease(a, ra, direction) + (b ? ease(b, rb, direction) : 0)));
        const most = FRICTION * c.sum, size = length(wanted);
        const rub = size > most ? scale(wanted, most / (size || 1)) : wanted, drag = add(rub, c.rub, -1);
        c.rub = rub;
        if (!a.asleep) push(a, ra, drag);
        if (b && !b.asleep) push(b, rb, scale(drag, -1));
      }
      let moving = false;
      for (const b of bodies) {
        if (b.asleep) continue;
        b.v = scale(b.v, 0.9994); b.w = scale(b.w, 0.9985);
        b.p = add(b.p, b.v, STEP);
        const [x, y, z, w] = multiply([b.w[0], b.w[1], b.w[2], 0], b.q);
        b.q = normalized([b.q[0] + x * STEP / 2, b.q[1] + y * STEP / 2, b.q[2] + z * STEP / 2, b.q[3] + w * STEP / 2]);
        refresh(b);
        b.still = dot(b.v, b.v) < 0.09 && dot(b.w, b.w) < 0.12 ? b.still + 1 : 0;
        if (b.still > 16) { b.asleep = true; b.v = [0, 0, 0]; b.w = [0, 0, 0]; } else moving = true;
      }
      if (step % FRAME === 0) record();
      if (!moving) break;
    }
    record();
    // Un dé en appui sur un autre ou contre le bord n'est pas lisible : on relance.
    const flat = bodies.every(b => {
      const highest = Math.max(...b.form.faces.map(face => -turn(b.q, face.normal)[2]));
      return b.asleep && highest > 0.9995 && b.p[2] < b.form.radius;
    });
    return { bodies, impacts, flat, radius: R };
  }

  /**
   * Prépare un lancer. `dice` vient de `diceOf` ; `seed` entier, `force` 0–1, `angle` [x, y] unitaire.
   * Renvoie les images (position et rotation à 60 par seconde), les chocs et la durée.
   */
  function simulate(dice, { seed = 1, force = 0.5, angle = [0, 1] } = {}) {
    const size = Math.sqrt(angle[0] * angle[0] + angle[1] * angle[1]) || 1;
    const throwing = { force: Math.max(0, Math.min(1, force)), angle: [angle[0] / size, angle[1] / size, 0] };
    const lengthOf = ({ bodies }) => Math.max(...bodies.map(b => b.frames.length));
    let run, tries = 0;
    // Un dé peut glisser longtemps avant de s'arrêter : on garde alors un essai plus court, le résultat n'attend pas.
    for (let i = 0; i < 8; i++) {
      const next = attempt(dice, { ...throwing, seed: (seed + i * 7919) >>> 0 });
      tries++;
      if (!run || (next.flat && (!run.flat || lengthOf(next) < lengthOf(run)))) run = next;
      if (run.flat && lengthOf(run) <= LONGEST * 60) break;
    }
    const count = lengthOf(run);
    const rolls = run.bodies.map((body, i) => {
      const { form, q, frames } = body;
      const heights = form.readings.map(d => turn(q, d)[2]), up = heights.indexOf(Math.max(...heights));
      const wanted = form.values.indexOf(dice[i].value);
      // Parmi les symétries possibles, celle qui laisse le nombre le plus droit à la lecture.
      let best = null, straight = -Infinity;
      for (const s of form.symmetries) {
        if (s.map[wanted] !== up) continue;
        const upright = form.byCorner ? 0 : turn(q, turn(s.q, form.ups[wanted]))[1];
        if (upright > straight) { straight = upright; best = s; }
      }
      return { ...dice[i], form, frames: frames.map(f => [f[0], f[1], f[2], ...normalized(multiply(f.slice(3), best.q))]) };
    });
    return { tries, dice: rolls, impacts: run.impacts, radius: run.radius, frames: count, duration: (count - 1) / 60, flat: run.flat };
  }

  /** Nombre lisible une fois le dé posé : sert aux tests, le résultat vient du serveur. */
  function read({ form, frames }) {
    const q = frames.at(-1).slice(3), heights = form.readings.map(d => turn(q, d)[2]);
    return form.values[heights.indexOf(Math.max(...heights))];
  }

  return { overlap, KINDS: Object.keys(POINTS), MAX_DICE, shape, diceOf, simulate, read, arena, turn, multiply, normalized, sequence };
});
