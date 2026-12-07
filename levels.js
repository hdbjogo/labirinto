// Gerador das fases. Cada fase sai sempre igual (semente fixa) e é testada antes de ser usada:
// tem que existir um caminho por onde a bolinha passa sem cair em nenhum buraco.
// Unidades: 1 = uma casa do labirinto.
(function (root) {
  "use strict";

  const T = 0.14;          // espessura das paredes
  const BALL_R = 0.15;     // raio da bolinha
  const GOAL_R = 0.30;     // raio do buraco de chegada
  const FALL = 0.92;       // a bolinha cai quando o centro dela fica a menos de R*FALL do centro do buraco
  const SAFE = 0.12;       // folga extra exigida no teste de "dá para passar"

  const DIFFS = [
    { id: "facil", name: "Fácil", desc: "Labirintos pequenos, poucos buracos e linha-guia. Se cair, volta ao último número.",
      cols: [4, 6], rows: [6, 9], holes: [2, 7], pathHoles: [0, 3], R: 0.26, lip: 1.5, braid: 0, guide: true, cpEvery: 4 },
    { id: "medio", name: "Médio", desc: "Mais buracos no caminho. Ainda com linha-guia e números.",
      cols: [5, 7], rows: [8, 11], holes: [6, 12], pathHoles: [3, 6], R: 0.28, lip: 2.5, braid: 0, guide: true, cpEvery: 6 },
    { id: "dificil", name: "Difícil", desc: "Sem linha-guia. Caiu, volta para o começo.",
      cols: [6, 8], rows: [10, 13], holes: [11, 19], pathHoles: [5, 9], R: 0.30, lip: 3.5, braid: 0.08, guide: false },
    { id: "mestre", name: "Mestre", desc: "Buracos grandes até nas curvas, que puxam a bolinha. Sem guia.",
      cols: [7, 9], rows: [12, 14], holes: [17, 28], pathHoles: [8, 14], R: 0.32, lip: 4.5, braid: 0.12, guide: false, turnHoles: true },
  ];
  const PHASES = 10;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, rand) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const lerp = (r, t) => Math.round(r[0] + (r[1] - r[0]) * t);

  // ---------- labirinto (grade de casas) ----------
  // h[y][x] = parede em cima da casa (x,y) (y vai até rows); v[y][x] = parede à esquerda da casa (x,y) (x vai até cols)
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N L S O
  function wallBetween(m, x, y, d) {
    if (d === 0) return m.h[y][x];
    if (d === 2) return m.h[y + 1][x];
    if (d === 3) return m.v[y][x];
    return m.v[y][x + 1];
  }
  function setWall(m, x, y, d, val) {
    if (d === 0) m.h[y][x] = val; else if (d === 2) m.h[y + 1][x] = val;
    else if (d === 3) m.v[y][x] = val; else m.v[y][x + 1] = val;
  }
  function inside(m, x, y) { return x >= 0 && y >= 0 && x < m.cols && y < m.rows; }
  function openDirs(m, x, y) {
    const r = [];
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
      if (inside(m, nx, ny) && !wallBetween(m, x, y, d)) r.push(d);
    }
    return r;
  }

  function carve(cols, rows, rand) {
    const m = {
      cols, rows,
      h: Array.from({ length: rows + 1 }, () => Array(cols).fill(true)),
      v: Array.from({ length: rows }, () => Array(cols + 1).fill(true)),
    };
    const seen = Array.from({ length: rows }, () => Array(cols).fill(false));
    const stack = [[0, 0]]; seen[0][0] = true;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const nb = [];
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (inside(m, nx, ny) && !seen[ny][nx]) nb.push(d);
      }
      if (!nb.length) { stack.pop(); continue; }
      // preferência leve por seguir reto: corredores mais compridos, mais parecidos com o tabuleiro de madeira
      const d = nb[Math.floor(rand() * nb.length)];
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
      setWall(m, x, y, d, false); seen[ny][nx] = true; stack.push([nx, ny]);
    }
    return m;
  }

  function braid(m, p, rand) {
    if (!p) return;
    for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
      if (openDirs(m, x, y).length !== 1 || rand() >= p) continue;
      const opts = [];
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (inside(m, nx, ny) && wallBetween(m, x, y, d)) opts.push(d);
      }
      if (opts.length) setWall(m, x, y, opts[Math.floor(rand() * opts.length)], false);
    }
  }

  function bfsCells(m, sx, sy) {
    const dist = Array.from({ length: m.rows }, () => Array(m.cols).fill(-1));
    const prev = Array.from({ length: m.rows }, () => Array(m.cols).fill(null));
    const q = [[sx, sy]]; dist[sy][sx] = 0;
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      for (const d of openDirs(m, x, y)) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (dist[ny][nx] < 0) { dist[ny][nx] = dist[y][x] + 1; prev[ny][nx] = [x, y]; q.push([nx, ny]); }
      }
    }
    return { dist, prev };
  }

  // paredes viram retângulos; trechos seguidos na mesma linha são juntados (a bolinha não "engancha" nas emendas)
  function wallRects(m) {
    const rects = [];
    for (let y = 0; y <= m.rows; y++) {
      let s = -1;
      for (let x = 0; x <= m.cols; x++) {
        const on = x < m.cols && m.h[y][x];
        if (on && s < 0) s = x;
        if (!on && s >= 0) { rects.push({ x0: s - T / 2, x1: x + T / 2, y0: y - T / 2, y1: y + T / 2 }); s = -1; }
      }
    }
    for (let x = 0; x <= m.cols; x++) {
      let s = -1;
      for (let y = 0; y <= m.rows; y++) {
        const on = y < m.rows && m.v[y][x];
        if (on && s < 0) s = y;
        if (!on && s >= 0) { rects.push({ x0: x - T / 2, x1: x + T / 2, y0: s - T / 2, y1: y + T / 2 }); s = -1; }
      }
    }
    return rects;
  }

  // índice espacial: para cada casa, as paredes que podem tocar a bolinha ali
  function buildBuckets(cols, rows, rects) {
    const b = Array.from({ length: rows * cols }, () => []);
    rects.forEach((r, i) => {
      const x0 = Math.max(0, Math.floor(r.x0 - 1)), x1 = Math.min(cols - 1, Math.floor(r.x1 + 1));
      const y0 = Math.max(0, Math.floor(r.y0 - 1)), y1 = Math.min(rows - 1, Math.floor(r.y1 + 1));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) b[y * cols + x].push(i);
    });
    return b;
  }
  function wallsNear(L, x, y) {
    const cx = Math.min(L.cols - 1, Math.max(0, Math.floor(x)));
    const cy = Math.min(L.rows - 1, Math.max(0, Math.floor(y)));
    return L.buckets[cy * L.cols + cx];
  }
  function distToRect(px, py, r) {
    const dx = Math.max(r.x0 - px, 0, px - r.x1), dy = Math.max(r.y0 - py, 0, py - r.y1);
    return Math.hypot(dx, dy);
  }
  function wallFree(L, px, py, margin) {
    if (px < BALL_R || py < BALL_R || px > L.cols - BALL_R || py > L.rows - BALL_R) return false;
    for (const i of wallsNear(L, px, py)) if (distToRect(px, py, L.rects[i]) < BALL_R + margin) return false;
    return true;
  }
  function holeFree(holes, px, py) {
    for (const h of holes) if (Math.hypot(px - h.x, py - h.y) < h.R * FALL + SAFE) return false;
    return true;
  }

  // ---------- testes de "dá para passar" ----------
  const RES = 10; // pontos por casa no teste fino
  function wallGrid(L) {
    const W = L.cols * RES, H = L.rows * RES, g = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++)
      g[j * W + i] = wallFree(L, (i + 0.5) / RES, (j + 0.5) / RES, 0.005) ? 1 : 0;
    return g;
  }
  function reachable(L, wg, holes) {
    const W = L.cols * RES, H = L.rows * RES;
    const free = new Uint8Array(wg);
    for (const h of holes) {
      const rr = h.R * FALL + SAFE;
      const i0 = Math.max(0, Math.floor((h.x - rr) * RES)), i1 = Math.min(W - 1, Math.ceil((h.x + rr) * RES));
      const j0 = Math.max(0, Math.floor((h.y - rr) * RES)), j1 = Math.min(H - 1, Math.ceil((h.y + rr) * RES));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++)
        if (Math.hypot((i + 0.5) / RES - h.x, (j + 0.5) / RES - h.y) < rr) free[j * W + i] = 0;
    }
    const si = Math.floor(L.start.x * RES), sj = Math.floor(L.start.y * RES);
    if (!free[sj * W + si]) return false;
    const seen = new Uint8Array(W * H), q = new Int32Array(W * H);
    let qh = 0, qt = 0; q[qt++] = sj * W + si; seen[sj * W + si] = 1;
    while (qh < qt) {
      const k = q[qh++], i = k % W, j = (k - i) / W;
      if (Math.hypot((i + 0.5) / RES - L.goal.x, (j + 0.5) / RES - L.goal.y) < GOAL_R * 0.7) return true;
      const nb = [k - 1, k + 1, k - W, k + W];
      if (i === 0) nb[0] = -1; if (i === W - 1) nb[1] = -1;
      for (const n of nb) if (n >= 0 && n < W * H && !seen[n] && free[n]) { seen[n] = 1; q[qt++] = n; }
    }
    return false;
  }

  // linha-guia: centro das casas do caminho, empurrado para longe dos buracos
  function buildGuide(L, path, holes) {
    const lo = 0.07 + BALL_R + 0.02, hi = 0.93 - BALL_R - 0.02;
    const pts = path.map(([x, y], idx) => {
      let px = x + 0.5, py = y + 0.5;
      if (idx === path.length - 1) return [L.goal.x, L.goal.y];
      for (let it = 0; it < 3; it++) for (const h of holes) {
        const dx = px - h.x, dy = py - h.y, d = Math.hypot(dx, dy), want = h.R + 0.1;
        if (d < want) {
          const ux = d > 1e-6 ? dx / d : 1, uy = d > 1e-6 ? dy / d : 0;
          px = h.x + ux * want; py = h.y + uy * want;
          px = Math.min(x + hi, Math.max(x + lo, px)); py = Math.min(y + hi, Math.max(y + lo, py));
        }
      }
      return [px, py];
    });
    return pts;
  }
  function guideOK(L, pts, holes) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.03));
      for (let k = 0; k <= n; k++) {
        const px = ax + (bx - ax) * k / n, py = ay + (by - ay) * k / n;
        if (i === pts.length - 2 && Math.hypot(px - L.goal.x, py - L.goal.y) < GOAL_R) continue;
        if (!wallFree(L, px, py, 0.01) || !holeFree(holes, px, py)) return false;
      }
    }
    return true;
  }

  function generate(di, pi) {
    const D = DIFFS[di], t = pi / (PHASES - 1);
    for (let attempt = 0; attempt < 30; attempt++) {
      const L = tryGenerate(D, di, pi, t, 9001 + di * 1000 + pi * 37 + attempt * 7919);
      if (L) return L;
    }
    throw new Error("não consegui gerar a fase " + di + "-" + pi);
  }

  function tryGenerate(D, di, pi, t, seed) {
    const rand = rng(seed);
    const cols = lerp(D.cols, t), rows = lerp(D.rows, t);
    const m = carve(cols, rows, rand);
    braid(m, D.braid, rand);
    const { dist } = bfsCells(m, 0, 0);
    // chegada = casa mais longe do começo (desempate pelo canto de baixo)
    let gx = 0, gy = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++)
      if (dist[y][x] > dist[gy][gx] || (dist[y][x] === dist[gy][gx] && y > gy)) { gx = x; gy = y; }
    const sp = bfsCells(m, gx, gy).prev; // caminho do começo até a chegada
    const path = [[0, 0]];
    while (path[path.length - 1][0] !== gx || path[path.length - 1][1] !== gy) {
      const [x, y] = path[path.length - 1];
      path.push(sp[y][x]);
    }
    if (path.length < 6) return null;

    const rects = wallRects(m);
    const L = {
      di, pi, id: D.id, cols, rows, rects, buckets: buildBuckets(cols, rows, rects),
      start: { x: 0.5, y: 0.5 }, goal: { x: gx + 0.5, y: gy + 0.5, R: GOAL_R },
      lip: D.lip, ballR: BALL_R, fall: FALL, wallT: T, holes: [], guide: null, checkpoints: [],
      restartAtCheckpoint: !!D.guide,
    };
    const wg = wallGrid(L);
    if (!reachable(L, wg, [])) return null;

    const total = lerp(D.holes, t), wantPath = lerp(D.pathHoles, t);
    const onPath = new Set(path.map(([x, y]) => y * cols + x));
    const holes = [];
    const R = () => D.R * (0.9 + rand() * 0.2);
    const lo = 0.07; // face interna da parede

    const ok = (h) => {
      if (Math.hypot(h.x - L.start.x, h.y - L.start.y) < h.R + 0.9) return false;
      if (Math.hypot(h.x - L.goal.x, h.y - L.goal.y) < h.R + GOAL_R + 0.2) return false;
      for (const o of holes) if (Math.hypot(h.x - o.x, h.y - o.y) < h.R + o.R + 0.1) return false;
      const next = holes.concat([h]);
      if (!reachable(L, wg, next)) return false;
      if (D.guide && !guideOK(L, buildGuide(L, path, next), next)) return false;
      return true;
    };
    const tryAdd = (h) => { if (ok(h)) { holes.push(h); return true; } return false; };

    // 1) buracos no próprio caminho: encostados numa parede lateral (retas) ou no canto de fora (curvas)
    const pathCands = [];
    for (let i = 2; i < path.length - 2; i++) {
      const [x, y] = path[i], [px, py] = path[i - 1], [nx, ny] = path[i + 1];
      const din = [x - px, y - py], dout = [nx - x, ny - y];
      if (din[0] === dout[0] && din[1] === dout[1]) {
        // reta: buraco encostado num lado que tenha parede
        const sides = din[0] !== 0 ? [0, 2] : [1, 3];
        for (const s of shuffle(sides.slice(), rand)) {
          if (!wallBetween(m, x, y, s)) continue;
          pathCands.push((r) => {
            const off = lo + r * 0.55, along = 0.3 + rand() * 0.4;
            if (s === 0) return { x: x + along, y: y + off, R: r };
            if (s === 2) return { x: x + along, y: y + 1 - off, R: r };
            if (s === 3) return { x: x + off, y: y + along, R: r };
            return { x: x + 1 - off, y: y + along, R: r };
          });
          break;
        }
      } else if (D.turnHoles) {
        // curva: canto oposto às duas aberturas
        // ox/oy = 1 quando o canto de fora fica à direita/embaixo (longe da entrada e da saída)
        const ox = dout[0] !== 0 ? (dout[0] > 0 ? 0 : 1) : (din[0] > 0 ? 1 : 0);
        const oy = dout[1] !== 0 ? (dout[1] > 0 ? 0 : 1) : (din[1] > 0 ? 1 : 0);
        pathCands.push((r) => {
          const off = lo + r * 0.5;
          return { x: x + (ox ? 1 - off : off), y: y + (oy ? 1 - off : off), R: r };
        });
      }
    }
    shuffle(pathCands, rand);
    let placedPath = 0;
    for (const mk of pathCands) {
      if (placedPath >= wantPath) break;
      if (tryAdd(mk(R()))) placedPath++;
    }

    // 2) o resto fora do caminho: primeiro nos becos sem saída (armadilhas), depois em qualquer lugar
    const dead = [], other = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (onPath.has(y * cols + x)) continue;
      (openDirs(m, x, y).length === 1 ? dead : other).push([x, y]);
    }
    shuffle(dead, rand); shuffle(other, rand);
    for (const [x, y] of dead) {
      if (holes.length >= total) break;
      tryAdd({ x: x + 0.5, y: y + 0.5, R: R() });
    }
    for (const [x, y] of other) {
      if (holes.length >= total) break;
      const r = R(), a = lo + r * 0.5, b = 1 - a;
      tryAdd({ x: x + a + rand() * (b - a), y: y + a + rand() * (b - a), R: r });
    }
    // 3) se ainda faltar, mais buracos no caminho
    for (const mk of pathCands) {
      if (holes.length >= total) break;
      tryAdd(mk(R()));
    }
    if (holes.length < Math.ceil(total * 0.8)) return null;

    L.holes = holes;
    if (D.guide) {
      L.guide = buildGuide(L, path, holes);
      let n = 1;
      for (let i = D.cpEvery; i < path.length - 2; i += D.cpEvery) {
        L.checkpoints.push({ x: L.guide[i][0], y: L.guide[i][1], n: n++ });
      }
    }
    L.pathLen = path.length;
    return L;
  }

  const cache = {};
  function getLevel(di, pi) {
    const k = di + "-" + pi;
    return cache[k] || (cache[k] = generate(di, pi));
  }

  const api = { DIFFS, PHASES, getLevel, wallsNear, distToRect, BALL_R, GOAL_R };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Levels = api;
})(typeof self !== "undefined" ? self : this);
