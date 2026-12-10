// Labirinto do Ik: telas, controles (inclinação / dedo / teclado), física da bolinha, desenho e sons.
(function () {
  "use strict";
  const { DIFFS, PHASES, getLevel, wallsNear, distToRect } = window.Levels;
  const DIFF_COLORS = ["#7ad37a", "#ffc94a", "#ff8a3d", "#ff4f6a"];
  const $ = (id) => document.getElementById(id);

  // ---------- física (unidades = casas do labirinto, tempo em segundos) ----------
  const ACC = 46;          // aceleração com o tabuleiro em pé (já reduzida para ficar jogável)
  const FRICTION = 0.35;   // resistência do ar/rolamento proporcional à velocidade (baixa = bola pesada mantém o embalo)
  const ROLL_RES = 1.5;    // resistência de rolamento constante: freia de leve até parar
  const START_ACC = 1.6;   // aceleração mínima para a bola parada "desgrudar" (bola pesada não sai com qualquer inclinação)
  const MAXV = 9;          // velocidade máxima
  const BOUNCE = 0.15;     // quanto a bolinha quica na parede (pesada: bate e quase para)
  const SCRAPE = 0.96;     // quanto do deslize ao longo da parede sobra depois de uma batida
  const MAX_TILT = 35 * Math.PI / 180;
  const MARGIN = 0.42;     // moldura de madeira mínima em volta do labirinto (cresce para encher a tela)
  let MX = MARGIN, MY = MARGIN; // moldura real dos lados e de cima/baixo

  // ---------- pontuação ----------
  // 1000 pontos chegando no "tempo de referência" da fase (0,5 s por casa do caminho), até 2000 se for bem mais rápido.
  // Penalidades entram como tempo extra: cada batida na parede soma 10% do tempo de referência e cada queda, 30%.
  const PAR_CELL = 0.5, HIT_PAR = 0.1, FALL_PAR = 0.3, TOP = 10;
  const MODES = { classico: "Clássico", maluco: "Buraco maluco" };
  function score(L, t, hits, falls) {
    const par = L.pathLen * PAR_CELL;
    const tt = t + par * (hits * HIT_PAR + falls * FALL_PAR);
    return Math.round(1000 * Math.min(2, par / Math.max(tt, 0.1)));
  }
  // estrelas pela pontuação: 3 no tempo de referência ou melhor, 2 indo bem, 1 deixando a desejar, 0 muito ruim
  const STAR_PTS = [500, 750, 1000];
  const stars = (p) => STAR_PTS.filter((x) => p >= x).length;
  const starStr = (n) => "★".repeat(n) + "☆".repeat(3 - n);
  const curMode = () => (MODES[save.settings.mode] ? save.settings.mode : "classico");
  const scoreKey = (di, pi, mode) => (mode || curMode()) + ":" + di + "-" + pi;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- dados salvos ----------
  const KEY = "labirinto-ik-v1";
  const isTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  const save = (() => {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* sem armazenamento */ }
    s = s || {};
    s.unlocked = s.unlocked || [1, 1, 1, 1];
    if (s.levels !== 3) { // fases refeitas: recordes antigos não valem (o que já foi liberado continua liberado)
      if (s.levels !== 2) s.unlocked = [1, 1, 1, 1];
      s.best = {}; s.scores = {}; s.levels = 3;
    }
    s.best = s.best || {};
    if (s.scoreV !== 2) { s.scores = {}; s.scoreV = 2; } // conta de pontos mudou: recordes de pontos antigos não valem
    s.scores = s.scores || {}; // "modo:nível-fase" -> 10 melhores { p, t, hits, falls, name, d }
    s.settings = Object.assign({ control: isTouch ? "tilt" : "drag", sens: "1", sound: "1", vibe: "1", fps: "60", theme: "classico", ball: "tema", mode: "classico", name: "", awake: "1" }, s.settings || {});
    return s;
  })();

  // ---------- temas (texturas e bolinhas renderizadas no Blender: blender/temas.py) ----------
  // tile = casas cobertas por uma repetição da textura; side = face da parede virada para a gente
  const THEMES = {
    classico: { name: "Clássico", ball: "classica" },
    bordo: { name: "Bordo", ball: "cromo", tile: 3.2, wtile: 1.6, side: "#b89a6c", edge: "rgba(255, 250, 235, .5)", shadow: "rgba(70, 50, 20, .45)",
      hole: ["#000", "#120c06", "#4a3820"], rimL: "rgba(255, 245, 220, .5)", rimD: "rgba(70, 50, 25, .7)", frame: "rgba(90, 65, 30, .22)", glow: "rgba(230, 205, 160, .3)" },
    papelao: { name: "Papelão", ball: "madeira", tile: 4, wtile: 0.9, side: "#9c7340", edge: "rgba(255, 235, 200, .35)", shadow: "rgba(60, 35, 10, .5)",
      hole: ["#000", "#140c04", "#5a3c18"], rimL: "rgba(255, 230, 190, .4)", rimD: "rgba(70, 40, 10, .7)", frame: "rgba(70, 45, 15, .18)", glow: "rgba(200, 150, 90, .3)" },
    jardim: { name: "Jardim", ball: "cristal", tile: 2.6, wtile: 1.4, side: "#3c4a1a", edge: "rgba(220, 240, 150, .35)", shadow: "rgba(0, 0, 0, .6)",
      hole: ["#000", "#050403", "#1e1a16"], rimL: "rgba(200, 190, 170, .35)", rimD: "rgba(0, 0, 0, .7)", frame: "rgba(0, 20, 0, .15)", glow: "rgba(120, 110, 100, .3)" },
    pedra: { name: "Pedra", ball: "prata", tile: 3, wtile: 2.2, side: "#7f8b8b", edge: "rgba(240, 250, 250, .5)", shadow: "rgba(10, 10, 10, .55)",
      hole: ["#000", "#0a0a0a", "#2e2c2a"], rimL: "rgba(220, 220, 215, .4)", rimD: "rgba(10, 10, 10, .7)", frame: "rgba(20, 25, 25, .2)", glow: "rgba(150, 150, 150, .3)" },
  };
  const BALLS = { classica: "Clássica", cromo: "Cromo", grafite: "Grafite", prata: "Prata martelada", madeira: "Madeira", cristal: "Cristal" };
  // material de cada bolinha, para a legenda que aparece ao escolher
  const BALL_DESC = { classica: "aço", cromo: "metal espelhado", grafite: "metal escuro", prata: "metal martelado", madeira: "madeira", cristal: "vidro" };
  let ballTipTimer = 0;
  function showBallTip(id) {
    const tip = $("ballTip"), real = id === "tema" ? curTheme().ball : id;
    tip.textContent = (id === "tema" ? "Auto: a do tabuleiro, " + BALLS[real] : BALLS[real]) + " · " + BALL_DESC[real];
    tip.classList.add("show");
    clearTimeout(ballTipTimer);
    ballTipTimer = setTimeout(() => tip.classList.remove("show"), 2200);
  }
  const images = {};
  function img(src) {
    if (!images[src]) {
      const im = new Image();
      im.onload = () => { if (state.L && !$("game").hidden) layout(); };
      im.src = src; images[src] = im;
    }
    const im = images[src];
    return im.complete && im.naturalWidth ? im : null;
  }
  // ---------- bolinha que gira de verdade ----------
  // textura aberta (mapa-múndi) gira com a bolinha; luz e brilho ficam parados (vêm do Blender)
  const ROLL = {
    madeira: { tex: "bolas/madeira-tex.jpg", luz: "bolas/madeira-luz.png", brilho: "bolas/madeira-brilho.png" },
    prata: { tex: "bolas/prata-tex.jpg", base: "bolas/prata-liso.png" },
  };
  const spinM = [1, 0, 0, 0, 1, 0, 0, 0, 1]; // orientação: mundo = M · corpo (x direita, y para baixo, z para dentro da tela)
  let spinN = 0;
  // rola sem deslizar: o ponto que toca o chão fica parado
  function spin(vx, vy, dt, R) {
    const sp = Math.hypot(vx, vy); if (sp < 1e-4) return;
    const th = sp * dt / R, ax = vy / sp, ay = -vx / sp, c = Math.cos(th), s = Math.sin(th), t = 1 - c;
    const r = [t * ax * ax + c, t * ax * ay, s * ay, t * ax * ay, t * ay * ay + c, -s * ax, -s * ay, s * ax, c];
    const m = spinM.slice();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) spinM[i * 3 + j] = r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j];
    if (++spinN % 120 === 0) { // tira o erro acumulado (Gram-Schmidt nas colunas)
      const col = (j) => [spinM[j], spinM[3 + j], spinM[6 + j]], put = (j, v) => { spinM[j] = v[0]; spinM[3 + j] = v[1]; spinM[6 + j] = v[2]; };
      const nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
      const a0 = nrm(col(0)); let a1 = col(1); const d = a0[0] * a1[0] + a0[1] * a1[1] + a0[2] * a1[2];
      a1 = nrm(a1.map((x, i) => x - d * a0[i]));
      put(0, a0); put(1, a1); put(2, [a0[1] * a1[2] - a0[2] * a1[1], a0[2] * a1[0] - a0[0] * a1[2], a0[0] * a1[1] - a0[1] * a1[0]]);
    }
  }
  const pixCache = {};
  function pixels(im, w, h) { // imagem redimensionada em bytes (guardada por tamanho)
    const key = im.src + "@" + w + "x" + h;
    if (!pixCache[key]) {
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const c = cv.getContext("2d"); c.imageSmoothingQuality = "high"; c.drawImage(im, 0, 0, w, h);
      pixCache[key] = c.getImageData(0, 0, w, h).data;
    }
    return pixCache[key];
  }
  // conversão sRGB <-> linear por tabela (para misturar luz e cor do jeito certo)
  const TO_LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const TO_SRGB = new Uint8ClampedArray(4096).map((_, i) => { const c = i / 4095; return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); });
  const enc = (v) => TO_SRGB[v >= 1 ? 4095 : (v * 4095) | 0];
  const rollCache = {};
  function rollPrep(id, D) {
    const spec = ROLL[id], tex = img(spec.tex), a = img(spec.luz || spec.base), b = spec.brilho ? img(spec.brilho) : true;
    if (!tex || !a || !b) return null;
    const key = id + ":" + D;
    if (rollCache[key]) return rollCache[key];
    const A = pixels(a, D, D), B = spec.brilho ? pixels(b, D, D) : null;
    const idx = [], nx = [], ny = [], nz = [];
    for (let py = 0; py < D; py++) for (let px = 0; px < D; px++) {
      const p = (py * D + px) * 4; if (!A[p + 3]) continue;
      const fx = (px + 0.5) / D * 2 - 1, fy = (py + 0.5) / D * 2 - 1, q = 1 - fx * fx - fy * fy;
      idx.push(p); nx.push(fx); ny.push(fy); nz.push(-Math.sqrt(Math.max(0, q)));
    }
    const cv = document.createElement("canvas"); cv.width = cv.height = D;
    const c = cv.getContext("2d"), out = c.createImageData(D, D);
    const T = pixels(tex, tex.naturalWidth, tex.naturalHeight);
    return (rollCache[key] = { cv, c, out, A, B, T, tw: tex.naturalWidth, th: tex.naturalHeight, H: new Float32Array(D * D),
      idx: Int32Array.from(idx), nx: Float32Array.from(nx), ny: Float32Array.from(ny), nz: Float32Array.from(nz) });
  }
  // desenha a bolinha girando em (x, y) com raio r (unidades do tabuleiro); false se as imagens não chegaram
  function drawRolling(c2, id, x, y, r) {
    const D = Math.max(8, Math.min(320, Math.round(2 * r * scale * dpr)));
    const R = rollPrep(id, D); if (!R) return false;
    const m = spinM, o = R.out.data, A = R.A, B = R.B, T = R.T, tw = R.tw, th = R.th, wood = !!B;
    const TAU2 = Math.PI * 2;
    for (let i = 0; i < R.idx.length; i++) {
      const nx = R.nx[i], ny = R.ny[i], nz = R.nz[i];
      // direção no corpo da bolinha (M transposta), depois eixos do Blender (y para cima, z para a câmera)
      const dx = m[0] * nx + m[3] * ny + m[6] * nz, dy = m[1] * nx + m[4] * ny + m[7] * nz, dz = m[2] * nx + m[5] * ny + m[8] * nz;
      let u = Math.atan2(-dy, dx) / TAU2; if (u < 0) u += 1;
      const v = Math.asin(dz < -1 ? 1 : dz > 1 ? -1 : -dz) / Math.PI + 0.5;
      const t = ((Math.min(th - 1, ((1 - v) * th) | 0) * tw) + Math.min(tw - 1, (u * tw) | 0)) * 4;
      const p = R.idx[i];
      if (wood) {
        // cor × luz (a camada de luz veio pela metade) + brilho, tudo em linear
        o[p] = enc(TO_LIN[T[t]] * TO_LIN[A[p]] * 2 + TO_LIN[B[p]]);
        o[p + 1] = enc(TO_LIN[T[t + 1]] * TO_LIN[A[p + 1]] * 2 + TO_LIN[B[p + 1]]);
        o[p + 2] = enc(TO_LIN[T[t + 2]] * TO_LIN[A[p + 2]] * 2 + TO_LIN[B[p + 2]]);
        o[p + 3] = A[p + 3];
      } else R.H[p >> 2] = T[t] / 255;   // prata: guarda a altura dos amassados para o segundo passo
    }
    if (!wood) { // amassados entortam o reflexo: pega o reflexo deslocado pela inclinação do amassado
      const H = R.H, K = D * 0.09, M = metalBase("prata", D, x, y) || A;
      for (let i = 0; i < R.idx.length; i++) {
        const p = R.idx[i], q = p >> 2, px = q % D, py = (q / D) | 0;
        const gx = H[q + (px < D - 1 ? 1 : 0)] - H[q - (px > 0 ? 1 : 0)], gy = H[q + (py < D - 1 ? D : 0)] - H[q - (py > 0 ? D : 0)];
        let sx = Math.round(px - gx * K), sy = Math.round(py - gy * K);
        sx = sx < 0 ? 0 : sx >= D ? D - 1 : sx; sy = sy < 0 ? 0 : sy >= D ? D - 1 : sy;
        let s = (sy * D + sx) * 4; if (!A[s + 3]) s = p;
        const k = 0.8 + 0.35 * H[q];
        o[p] = M[s] * k; o[p + 1] = M[s + 1] * k; o[p + 2] = M[s + 2] * k; o[p + 3] = A[p + 3];
      }
    }
    R.c.putImageData(R.out, 0, 0);
    c2.drawImage(R.cv, x - r, y - r, r * 2, r * 2);
    return true;
  }

  // ---------- reflexos de verdade (cromo, grafite, prata e o brilho do cristal) ----------
  // vista de cima: o centro da bolinha reflete o teto (render do Blender), a borda reflete o que está em volta.
  // Para cada ponto, segue o raio refletido pelo tabuleiro: bateu numa parede, mostra a parede; chegou ao chão, mostra o chão.
  // exagerado de propósito para o reflexo aparecer: paredes mais altas, faixa refletida mais larga, enxerga mais longe
  const WALL_H = 0.55, RSTEP = 0.06, RMAX = 3.5, RS = 12, BULGE = 1.3, REACH = 1.8;
  const METAL = { cromo: [0.95, 0.97, 1], grafite: [0.45, 0.47, 0.52], prata: [0.9, 0.9, 0.92] };
  let reflSrc = null;   // tabuleiro em baixa resolução + máscara das paredes (refeito a cada layout)
  function reflSource() {
    if (reflSrc) return reflSrc;
    const L = state.L; if (!L || !boardImg) return null;
    const W = Math.ceil((L.cols + MX * 2) * RS), H = Math.ceil((L.rows + MY * 2) * RS);
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const c = cv.getContext("2d"); c.imageSmoothingQuality = "high"; c.drawImage(boardImg, 0, 0, W, H);
    const px = c.getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H);
    const mark = (x0, y0, x1, y1) => {
      for (let y = Math.max(0, Math.floor((y0 + MY) * RS)); y < Math.min(H, Math.ceil((y1 + MY) * RS)); y++)
        for (let x = Math.max(0, Math.floor((x0 + MX) * RS)); x < Math.min(W, Math.ceil((x1 + MX) * RS)); x++) mask[y * W + x] = 1;
    };
    L.rects.forEach((w) => mark(w.x0, w.y0, w.x1, w.y1));
    mark(-MX, -MY, L.cols + MX, 0); mark(-MX, L.rows, L.cols + MX, L.rows + MY); mark(-MX, 0, 0, L.rows); mark(L.cols, 0, L.cols + MX, L.rows); // moldura
    return (reflSrc = { W, H, px, mask });
  }
  const reflGeo = {};
  function reflGeom(D, R0) { // direção do raio refletido em cada pixel (não muda: a câmera é fixa)
    const key = D + ":" + R0;
    if (reflGeo[key]) return reflGeo[key];
    const idx = [], ux = [], uy = [], sl = [], h0 = [], sx = [], sy = [], fr = [];
    for (let py = 0; py < D; py++) for (let px = 0; px < D; px++) {
      const fx0 = (px + 0.5) / D * 2 - 1, fy0 = (py + 0.5) / D * 2 - 1;
      if (fx0 * fx0 + fy0 * fy0 > 1.06) continue;
      // normal "inchada": o horizonte chega mais perto do centro e mais da bolinha reflete o tabuleiro
      const fl = Math.hypot(fx0, fy0), fb = Math.min(0.999, fl * BULGE), fx = fl > 1e-6 ? fx0 / fl * fb : 0, fy = fl > 1e-6 ? fy0 / fl * fb : 0;
      const q = 1 - fx * fx - fy * fy;
      const nz = -Math.sqrt(Math.max(0, q)), rx = -2 * nz * fx, ry = -2 * nz * fy, rz = 1 - 2 * nz * nz, rxy = Math.hypot(rx, ry);
      idx.push((py * D + px) * 4);
      ux.push(rxy > 1e-4 ? rx / rxy * REACH : 0); uy.push(rxy > 1e-4 ? ry / rxy * REACH : 0);
      sl.push(rxy > 1e-4 ? rz / rxy : -1e9);   // quanto o raio desce por casa andada (negativo = sobe)
      h0.push(R0 * (1 - nz)); sx.push(R0 * fx); sy.push(R0 * fy);
      fr.push(Math.min(0.9, 0.12 + 2.2 * Math.pow(1 + nz, 3)));   // "Fresnel" reforçado (vidro reflete mais na borda)
    }
    const F = (a) => Float32Array.from(a);
    return (reflGeo[key] = { idx: Int32Array.from(idx), ux: F(ux), uy: F(uy), sl: F(sl), h0: F(h0), sx: F(sx), sy: F(sy), fr: F(fr) });
  }
  // segue o raio do pixel i da bolinha em (x, y): -1 = céu/teto; senão índice no tabuleiro * 2 (+1 se bateu em parede)
  function trace(G, i, x, y, S) {
    const sl = G.sl[i], h0 = G.h0[i];
    if (sl < 0 && h0 > WALL_H) return -1;
    const ux = G.ux[i], uy = G.uy[i], bx = x + G.sx[i] + MX, by = y + G.sy[i] + MY;
    const dFloor = sl > 0 ? h0 / sl : Infinity, end = Math.min(dFloor, RMAX);
    for (let d = RSTEP * 0.5; d < end; d += RSTEP) {
      const h = h0 - sl * d; if (h > WALL_H) return -1;   // já passou por cima das paredes
      const X = ((bx + ux * d) * RS) | 0, Y = ((by + uy * d) * RS) | 0;
      if (X < 0 || Y < 0 || X >= S.W || Y >= S.H) return -1;
      const k = Y * S.W + X; if (S.mask[k]) return k * 2 + 1;
    }
    if (dFloor > RMAX) return sl > 0 ? -2 : -1;   // longe demais: horizonte
    const X = Math.min(S.W - 1, Math.max(0, ((bx + ux * dFloor) * RS) | 0)), Y = Math.min(S.H - 1, Math.max(0, ((by + uy * dFloor) * RS) | 0));
    return (Y * S.W + X) * 2;
  }
  const reflBuf = {};
  // aparência base de uma bolinha de metal: teto do render + o tabuleiro refletido em volta
  function metalBase(id, D, x, y) {
    const S = reflSource(), skyIm = img(id === "prata" ? "bolas/prata-liso.png" : `bolas/${id}.png`);
    if (!S || !skyIm || state.anim) return null;
    const A = pixels(skyIm, D, D), G = reflGeom(D, state.L.ballR), t = METAL[id];
    const out = reflBuf[id + D] || (reflBuf[id + D] = new Uint8ClampedArray(D * D * 4));
    for (let i = 0; i < G.idx.length; i++) {
      const p = G.idx[i], h = trace(G, i, x, y, S);
      if (h === -1) { out[p] = A[p]; out[p + 1] = A[p + 1]; out[p + 2] = A[p + 2]; }
      else if (h === -2) { out[p] = A[p] * 0.6; out[p + 1] = A[p + 1] * 0.6; out[p + 2] = A[p + 2] * 0.6; }
      else {
        const k = (h >> 1) * 4, w = h & 1 ? 0.8 : 1;   // parede: a face lateral um pouco mais escura que o topo
        // mais contraste para o reflexo aparecer
        out[p] = (S.px[k] * 1.3 - 30) * t[0] * w; out[p + 1] = (S.px[k + 1] * 1.3 - 30) * t[1] * w; out[p + 2] = (S.px[k + 2] * 1.3 - 30) * t[2] * w;
      }
      out[p + 3] = A[p + 3];
    }
    return out;
  }
  const ballCv = {};
  function ballCanvas(key, D) {
    let b = ballCv[key];
    if (!b || b.D !== D) { const cv = document.createElement("canvas"); cv.width = cv.height = D; const c = cv.getContext("2d"); b = ballCv[key] = { D, cv, c, im: c.createImageData(D, D) }; }
    return b;
  }
  function drawMetal(c2, id, x, y, r) {
    const D = Math.max(8, Math.min(320, Math.round(2 * r * scale * dpr)));
    const base = metalBase(id, D, x, y); if (!base) return false;
    const b = ballCanvas(id, D); b.im.data.set(base); b.c.putImageData(b.im, 0, 0);
    c2.drawImage(b.cv, x - r, y - r, r * 2, r * 2);
    return true;
  }
  // cristal: reflexo do que está em volta, forte só na borda (Fresnel), por cima da lente
  function drawGlassRefl(c2, x, y, r) {
    const S = reflSource(); if (!S || state.anim) return;
    const D = Math.max(8, Math.min(320, Math.round(2 * r * scale * dpr))), G = reflGeom(D, state.L.ballR);
    const b = ballCanvas("vidro", D), o = b.im.data; o.fill(0);
    for (let i = 0; i < G.idx.length; i++) {
      const p = G.idx[i], h = trace(G, i, x, y, S);
      if (h < 0) continue;
      const k = (h >> 1) * 4, w = h & 1 ? 0.75 : 1;
      o[p] = S.px[k] * w; o[p + 1] = S.px[k + 1] * w; o[p + 2] = S.px[k + 2] * w; o[p + 3] = 255 * G.fr[i];
    }
    b.c.putImageData(b.im, 0, 0);
    c2.save(); c2.beginPath(); c2.arc(x, y, r, 0, Math.PI * 2); c2.clip();
    c2.drawImage(b.cv, x - r, y - r, r * 2, r * 2); c2.restore();
  }

  function curTheme() { const id = THEMES[save.settings.theme] ? save.settings.theme : "classico"; return Object.assign({ id }, THEMES[id]); }
  function curBall() { const b = save.settings.ball; return BALLS[b] ? b : curTheme().ball; }
  function preloadLook() {
    const t = curTheme();
    if (t.id !== "classico") { img(`temas/${t.id}/chao.jpg`); img(`temas/${t.id}/parede.jpg`); }
    if (curBall() !== "classica") img(`bolas/${curBall()}.png`);
    const rs = ROLL[curBall()]; if (rs) Object.values(rs).forEach(img);
  }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignora */ } }

  // ---------- telas ----------
  const screens = ["menu", "phases", "game"];
  function show(id) { screens.forEach((s) => { $(s).hidden = s !== id; }); }
  function overlay(id, on) { $(id).hidden = !on; }
  let toastTimer = 0;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }
  const fmt = (t) => {
    const m = Math.floor(t / 60), s = t - m * 60;
    return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
  };

  function renderMenu() {
    const box = $("diffs"); box.innerHTML = "";
    DIFFS.forEach((D, di) => {
      const st = Array.from({ length: PHASES }, (_, pi) => { const t = (save.scores[scoreKey(di, pi)] || [])[0]; return t ? stars(t.p) : 0; }).reduce((a, b) => a + b, 0);
      const b = document.createElement("button");
      b.className = "diff";
      b.innerHTML = `<span class="dot" style="background:${DIFF_COLORS[di]}"></span>
        <span class="txt"><b>${D.name}</b><small>${D.desc}</small></span>
        <span class="prog">★ ${st}/${PHASES * 3}</span>`;
      b.onclick = () => { audio.unlock(); openPhases(di); };
      box.appendChild(b);
    });
  }

  let curDi = 0, curPi = 0;
  function openPhases(di) {
    curDi = di;
    $("phTitle").textContent = DIFFS[di].name;
    $("phDesc").textContent = DIFFS[di].desc + (curMode() === "maluco" ? " · Modo Buraco maluco" : "");
    const g = $("phGrid"); g.innerHTML = "";
    for (let pi = 0; pi < PHASES; pi++) {
      const best = save.best[di + "-" + pi], locked = pi >= save.unlocked[di];
      const top = (save.scores[scoreKey(di, pi)] || [])[0];
      const b = document.createElement("button");
      b.className = "ph" + (best ? " done" : "") + (locked ? " locked" : "");
      b.innerHTML = `<b>${locked ? "🔒" : pi + 1}</b>${top ? `<span class="st">${starStr(stars(top.p))}</span>` : ""}<small>${top ? top.p + " pts" : best ? fmt(best.t) : locked ? "" : "nova"}</small>`;
      b.onclick = () => {
        if (locked) { toast("Termine a fase " + pi + " para liberar esta"); return; }
        startPhase(di, pi);
      };
      g.appendChild(b);
    }
    show("phases");
  }

  // ---------- ajustes ----------
  function syncSettingsUI() {
    renderLooks();
    document.querySelectorAll(".seg").forEach((seg) => {
      const k = seg.dataset.key;
      seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === save.settings[k]));
    });
  }
  // escolha do tabuleiro e da bolinha (com amostras das texturas)
  function renderLooks() {
    const tl = $("themeList"), bl = $("ballList");
    tl.innerHTML = ""; bl.innerHTML = "";
    for (const [id, t] of Object.entries(THEMES)) {
      const b = document.createElement("button");
      b.className = id === curTheme().id ? "on" : "";
      b.innerHTML = `<i></i>${t.name}`;
      if (id === "classico") {
        b.style.background = "linear-gradient(135deg, #d9a466, #b97c41)";
        b.firstChild.style.background = "#e7bd84";
      } else {
        b.style.backgroundImage = `url(temas/${id}/chao.jpg)`;
        b.firstChild.style.backgroundImage = `url(temas/${id}/parede.jpg)`;
      }
      b.onclick = () => { save.settings.theme = id; persist(); lookChanged(); };
      tl.appendChild(b);
    }
    const opts = [["tema", "Auto"]].concat(Object.entries(BALLS));
    for (const [id, name] of opts) {
      const b = document.createElement("button");
      b.className = (save.settings.ball === id || (id === "tema" && !BALLS[save.settings.ball])) ? "on" : "";
      b.title = id === "tema" ? "A do tabuleiro" : name; b.setAttribute("aria-label", b.title);
      if (id === "tema") b.textContent = "Auto";
      else if (id === "classica") b.style.backgroundImage = "radial-gradient(circle at 38% 35%, rgba(255,255,255,.95) 0, rgba(255,255,255,0) 22%), radial-gradient(circle closest-side, #d4d8de 0, #8d949e 60%, #40454d 96%, transparent 100%)";
      else b.style.backgroundImage = `url(bolas/${id}.png)`;
      b.onclick = () => { save.settings.ball = id; persist(); lookChanged(); showBallTip(id); };
      bl.appendChild(b);
    }
  }
  function lookChanged() {
    renderLooks(); preloadLook(); audio.retune();
    if (state.L && !$("game").hidden) layout();
  }
  preloadLook();

  document.querySelectorAll(".seg").forEach((seg) => {
    seg.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      save.settings[seg.dataset.key] = b.dataset.v; persist(); syncSettingsUI();
      if (seg.dataset.key === "mode") renderMenu();
      if (seg.dataset.key === "awake") keepAwake();
      if (seg.dataset.key === "control" && b.dataset.v === "tilt") enableGyro(true);
      updateHint();
    });
  });

  // ---------- sons ----------
  // material de cada bolinha e de cada tabuleiro (chão, parede): o som muda com a combinação escolhida
  const BALL_MAT = { classica: "metal", cromo: "metal", grafite: "metal", prata: "metal", madeira: "madeira", cristal: "vidro" };
  const THEME_MAT = { classico: ["madeira", "madeira"], bordo: ["madeira", "madeira"], papelao: ["papelao", "papelao"], jardim: ["cascalho", "sebe"], pedra: ["pedra", "pedra"] };
  function soundSet() {
    const b = BALL_MAT[curBall()] || "metal", [chao, parede] = THEME_MAT[curTheme().id] || THEME_MAT.classico;
    // metal na madeira tem gravações separadas por velocidade e força; os outros têm uma de cada, variada no tom
    const roll = b + "-" + chao === "metal-madeira" ? ["rolar-lento", "rolar-medio", "rolar-rapido"] : Array(3).fill("rolar-" + b + "-" + chao);
    const hit = b + "-" + parede === "metal-madeira" ? ["batida-fraca", "batida-media", "batida-forte"] : Array(3).fill("bater-" + b + "-" + parede);
    return { key: roll[0] + hit[0], files: roll.concat(hit), single: roll[0] === roll[1] };
  }
  const audio = (() => {
    let ctx = null, rollGain = null, rollFilter = null;
    // sons gravados (bola de metal em madeira, CC0): 3 loops de rolamento por faixa de velocidade e 3 batidas por força
    let rec = null; // { loops: [lento, médio, rápido] como {src, gain, rate}, hits: [fraca, média, forte], hitRate }
    let recKey = null;
    const ROLL_SPEEDS = [0.8, 2.6, 5]; // velocidade (casas/s) em que cada loop toca sozinho
    const bufCache = {};
    const getBuf = (n) => bufCache[n] || (bufCache[n] = fetch("sons/" + n + ".wav").then((r) => r.arrayBuffer()).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))));
    function loadSamples() {
      const set = soundSet();
      if (set.key === recKey) return;
      recKey = set.key;
      Promise.all(set.files.map(getBuf))
        .then((bufs) => {
          if (recKey !== set.key) return; // trocou de novo enquanto carregava
          if (rec) rec.loops.forEach((l) => { l.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05); l.src.stop(ctx.currentTime + 0.3); });
          // com uma gravação só, as três faixas usam a mesma, mais grave devagar e mais aguda rápido
          const rates = set.single ? [0.82, 1, 1.18] : [1, 1, 1];
          const loops = bufs.slice(0, 3).map((buf, i) => {
            const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
            src.loopStart = 0; src.start(0, Math.random() * buf.duration);
            const gain = ctx.createGain(); gain.gain.value = 0;
            src.connect(gain).connect(ctx.destination);
            return { src, gain, rate: rates[i] };
          });
          rec = { loops, hits: bufs.slice(3), hitRate: set.single ? [1.1, 1, 0.9] : [1, 1, 1] };
          if (rollGain) rollGain.gain.value = 0; // o gravado substitui o sintetizado
        })
        .catch(() => { recKey = null; /* sem os arquivos: fica o que já estava (ou o sintetizado) */ });
    }
    const on = () => save.settings.sound === "1";
    function unlock() {
      if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC();
      // ruído contínuo filtrado = barulho da bolinha rolando na madeira
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 8; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      rollFilter = ctx.createBiquadFilter(); rollFilter.type = "bandpass"; rollFilter.frequency.value = 160; rollFilter.Q.value = 1.1;
      rollGain = ctx.createGain(); rollGain.gain.value = 0;
      src.connect(rollFilter).connect(rollGain).connect(ctx.destination); src.start();
      loadSamples();
    }
    function roll(speed) {
      if (!ctx || !rollGain) return;
      if (rec) {
        // escolhe os dois loops vizinhos da velocidade atual e mistura (volume natural da gravação)
        const t = ctx.currentTime, S = ROLL_SPEEDS;
        const fadeIn = on() ? Math.min(1, Math.max(0, (speed - 0.08) / 0.5)) : 0;
        let w = [0, 0, 0];
        if (speed <= S[0]) w[0] = 1;
        else if (speed >= S[2]) w[2] = 1;
        else { const j = speed < S[1] ? 0 : 1, f = (speed - S[j]) / (S[j + 1] - S[j]); w[j] = Math.cos(f * Math.PI / 2); w[j + 1] = Math.sin(f * Math.PI / 2); }
        const boost = speed > S[2] ? Math.min(1.4, speed / S[2]) : 1; // além do rápido: só mais alto
        rec.loops.forEach((l, i) => {
          l.gain.gain.setTargetAtTime(w[i] * fadeIn * boost * 1.5, t, 0.06);
          // dentro de cada faixa, o tom acompanha a velocidade de leve
          l.src.playbackRate.setTargetAtTime(l.rate * Math.max(0.85, Math.min(1.2, 0.9 + (speed / S[i] - 1) * 0.15)), t, 0.1);
        });
        return;
      }
      // bola pesada: ronco grave que sobe um pouco com a velocidade
      const g = on() ? Math.min(speed / 6, 1) * 0.3 : 0;
      rollGain.gain.setTargetAtTime(g, ctx.currentTime, 0.05);
      rollFilter.frequency.setTargetAtTime(120 + speed * 40, ctx.currentTime, 0.05);
    }
    function tone(freq, dur, type, vol, slideTo, delay) {
      if (!ctx || !on()) return;
      const t = ctx.currentTime + (delay || 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    }
    return {
      unlock, roll,
      retune() { if (ctx) loadSamples(); },
      // "toc" grave de metal na madeira: corpo grave + estalo curto, mais forte quanto mais rápida a batida
      hit(v) {
        // "tranco" grave e curto: o alto-falante faz o celular tremer na mão (no iPhone, site não consegue vibrar de verdade)
        if (save.settings.vibe === "1" && v > 1.2) {
          const k = Math.min(1, (v - 1.2) / 3.5);
          // faixa que o alto-falante do celular reproduz (abaixo de ~200 Hz ele quase não toca)
          tone(250, 0.2, "sine", 0.5 + k * 0.6, 180);
          tone(320, 0.12, "sine", 0.15 + k * 0.25, 240);
          tone(500, 0.05, "sine", 0.08 + k * 0.12, 360);
        }
        if (rec && ctx && on()) {
          // batida gravada pela força: fraca, média ou forte
          const i = v < 2 ? 0 : v < 3.5 ? 1 : 2, src = ctx.createBufferSource(), g = ctx.createGain();
          src.buffer = rec.hits[i]; src.playbackRate.value = rec.hitRate[i] * (0.95 + Math.random() * 0.1);
          g.gain.value = Math.min(1.6, 0.6 + v * 0.22);
          src.connect(g).connect(ctx.destination); src.start();
          return;
        }
        const vol = Math.min(0.08 + v * 0.07, 0.55);
        tone(170 + Math.random() * 40, 0.11, "sine", vol, 85);
        tone(700 + Math.random() * 150, 0.025, "triangle", vol * 0.35);
      },
      fall() { tone(420, 0.35, "sine", 0.35, 70); tone(90, 0.25, "triangle", 0.4, 50, 0.3); },
      ping() { tone(1046, 0.18, "sine", 0.18); tone(1568, 0.22, "sine", 0.12, null, 0.07); },
      spit() { tone(80, 0.15, "triangle", 0.45, 380); tone(300, 0.22, "sine", 0.25, 1100, 0.05); },
      win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, "triangle", 0.22, null, i * 0.1)); },
    };
  })();
  // vibração: Android usa a API normal. iPhone não tem API; tentamos o truque do interruptor nativo
  // (<input type=checkbox switch>), que dá um "toque" leve em algumas versões do iOS. Nas mais novas pode não fazer nada.
  const iosTap = (() => {
    if (navigator.vibrate || !/iP(hone|ad|od)/.test(navigator.userAgent)) return null;
    const lab = document.createElement("label"), inp = document.createElement("input");
    inp.type = "checkbox"; inp.setAttribute("switch", ""); lab.appendChild(inp);
    lab.style.cssText = "position:fixed;left:-99px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    document.body.appendChild(lab);
    let lastTap = 0;
    return () => { const t = performance.now(); if (t - lastTap < 60) return; lastTap = t; try { lab.click(); } catch (e) { /* ignora */ } };
  })();
  const vibrate = (p) => {
    if (save.settings.vibe !== "1") return;
    if (navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* ignora */ } return; }
    if (iosTap) { const n = Array.isArray(p) ? Math.ceil(p.length / 2) : 1; for (let i = 0; i < n; i++) setTimeout(iosTap, i * 90); }
  };

  // ---------- controles ----------
  const input = { tx: 0, ty: 0 };           // inclinação atual (radianos), +x = direita desce, +y = baixo desce
  const gyro = { listening: false, active: false, raw: null, base: null, wantCalib: true, lastEvent: 0 };
  function screenAngle() {
    if (screen.orientation && typeof screen.orientation.angle === "number") return screen.orientation.angle;
    return typeof window.orientation === "number" ? window.orientation : 0;
  }
  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    const a = ((screenAngle() % 360) + 360) % 360;
    let x = e.gamma, y = e.beta; // retrato
    if (a === 90) { x = e.beta; y = -e.gamma; }
    else if (a === 270) { x = -e.beta; y = e.gamma; }
    else if (a === 180) { x = -e.gamma; y = -e.beta; }
    gyro.raw = { x, y }; gyro.lastEvent = performance.now();
    if (!gyro.active) { gyro.active = true; updateHint(); }
    if (gyro.wantCalib) { gyro.base = { x, y }; gyro.wantCalib = false; }
  }
  function enableGyro(fromTap) {
    if (gyro.listening) return;
    const start = () => {
      gyro.listening = true;
      window.addEventListener("deviceorientation", onOrient);
      setTimeout(() => { if (!gyro.active && save.settings.control === "tilt" && !$("game").hidden) updateHint(); }, 1500);
    };
    const DOE = window.DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === "function") {
      if (!fromTap) return;
      // iPhone: precisa pedir permissão dentro de um toque
      DOE.requestPermission().then((r) => {
        if (r === "granted") start();
        else { toast("Sem permissão para o sensor. Usando o dedo."); save.settings.control = "drag"; persist(); syncSettingsUI(); updateHint(); }
      }).catch(() => { toast("Não deu para ativar o sensor. Usando o dedo."); save.settings.control = "drag"; persist(); syncSettingsUI(); updateHint(); });
    } else if (DOE) start();
  }
  function calibrate() { gyro.wantCalib = true; if (gyro.raw) { gyro.base = { x: gyro.raw.x, y: gyro.raw.y }; gyro.wantCalib = false; } }
  const useGyro = () => save.settings.control === "tilt" && gyro.active;

  // dedo / mouse: o tabuleiro inclina para o lado em que se arrasta (como um joystick)
  const drag = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
  const stage = $("stage");
  $("game").addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    audio.unlock();
    drag.id = e.pointerId; drag.x0 = drag.x = e.clientX; drag.y0 = drag.y = e.clientY;
  });
  addEventListener("pointermove", (e) => { if (e.pointerId === drag.id) { drag.x = e.clientX; drag.y = e.clientY; } });
  const endDrag = (e) => { if (e.pointerId === drag.id) drag.id = null; };
  addEventListener("pointerup", endDrag); addEventListener("pointercancel", endDrag);

  const keys = {};
  addEventListener("keydown", (e) => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === "Escape" && $("game").classList.contains("focus")) setFocus(false);
    else if (e.key === "Escape" && state.mode === "play") pause();
    if (e.key.toLowerCase() === "f" && !$("game").hidden) setFocus(!$("game").classList.contains("focus"));
    if (e.key.startsWith("Arrow")) e.preventDefault();
  });
  addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });

  // controle (Xbox, PlayStation etc.): analógico esquerdo ou direcional inclina; Start pausa; A/X aperta o botão principal
  const padPrev = {};
  function padPressed(gp, i) {
    const now = !!(gp.buttons[i] && gp.buttons[i].pressed), k = gp.index + ":" + i, was = padPrev[k];
    padPrev[k] = now; return now && !was;
  }
  function readPad() {
    if (!navigator.getGamepads) return null;
    let out = null;
    for (const gp of navigator.getGamepads()) {
      if (!gp) continue;
      let x = gp.axes[0] || 0, y = gp.axes[1] || 0;
      const dz = 0.15, m = Math.hypot(x, y);
      if (m < dz) { x = 0; y = 0; } else { const f = Math.min(1, (m - dz) / (1 - dz)) / m; x *= f; y *= f; }
      const b = (i) => (gp.buttons[i] && gp.buttons[i].pressed ? 1 : 0);
      const dx = b(15) - b(14), dy = b(13) - b(12);
      if (dx || dy) { x = dx; y = dy; }
      if (padPressed(gp, 9)) { if (state.mode === "play") pause(); else if (state.mode === "paused") resume(); }
      if (padPressed(gp, 0)) {
        const ov = ["ovWin", "ovPause", "ovSettings", "ovHelp"].find((id) => !$(id).hidden);
        if (ov) { const p = $(ov).querySelector(".btn.primary"); if (p) p.click(); }
      }
      if (x || y) { out = [x, y]; if (!padSeen) { padSeen = true; updateHint(); } }
    }
    return out;
  }
  let padSeen = false;
  addEventListener("gamepadconnected", () => { padSeen = true; toast("Controle conectado: use o analógico esquerdo"); updateHint(); });

  function readInput(dt) {
    const sens = parseFloat(save.settings.sens) || 1;
    let tx = 0, ty = 0, any = false;
    const kx = (keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a ? 1 : 0);
    const ky = (keys.arrowdown || keys.s ? 1 : 0) - (keys.arrowup || keys.w ? 1 : 0);
    const pad = readPad();
    if (window.__labAuto) { [tx, ty] = window.__labAuto(); any = true; } // piloto automático dos testes
    else if (pad) { tx = pad[0] * 0.4; ty = pad[1] * 0.4; any = true; }
    else if (kx || ky) { tx = kx * 0.28; ty = ky * 0.28; any = true; }
    else if (drag.id !== null) {
      const ref = Math.min(innerWidth, innerHeight) * 0.22;
      tx = Math.max(-1, Math.min(1, (drag.x - drag.x0) / ref)) * 0.4;
      ty = Math.max(-1, Math.min(1, (drag.y - drag.y0) / ref)) * 0.4;
      any = true;
    } else if (useGyro() && gyro.raw && gyro.base) {
      tx = (gyro.raw.x - gyro.base.x) * Math.PI / 180;
      ty = (gyro.raw.y - gyro.base.y) * Math.PI / 180;
      // zona morta pequena: segurar "quase reto" deixa a bolinha parada
      const dz = 1.2 * Math.PI / 180;
      tx = Math.sign(tx) * Math.max(0, Math.abs(tx) - dz);
      ty = Math.sign(ty) * Math.max(0, Math.abs(ty) - dz);
      any = true;
    }
    tx = Math.max(-MAX_TILT, Math.min(MAX_TILT, tx * sens));
    ty = Math.max(-MAX_TILT, Math.min(MAX_TILT, ty * sens));
    // suaviza (teclado e dedo); o sensor já é suave
    const k = any && useGyro() && drag.id === null && !(kx || ky) ? 1 : 1 - Math.exp(-dt * 12);
    input.tx += (tx - input.tx) * k; input.ty += (ty - input.ty) * k;
  }

  function updateHint() {
    let h;
    if (padSeen) h = "Controle: analógico ou direcional inclina · Start pausa";
    else if (!isTouch) h = "Arraste com o mouse · setas / W A S D · ou use um controle";
    else if (save.settings.control === "tilt") {
      h = gyro.active ? "Incline o celular · bolinha correndo sozinha? Toque em Nivelar"
        : gyro.listening ? "Esperando o sensor… se não funcionar, arraste o dedo" : "Toque na tela para ativar a inclinação, ou arraste o dedo";
    } else h = "Arraste o dedo para o lado em que a bolinha deve rolar";
    $("hint").textContent = h;
  }

  // ---------- estado do jogo ----------
  const state = {
    mode: "idle", L: null, ball: { x: 0, y: 0, vx: 0, vy: 0 }, time: 0, started: false, falls: 0,
    cp: 0, anim: null, freeze: 0, hitCool: 0, hits: 0, hitCount: 0, calm: 0,
  };
  // tela acesa: Wake Lock do navegador e, junto, um vídeo mudo de 2 s em loop (truque para iPhone/app da tela
  // de início, onde o Wake Lock pode não funcionar). Liga jogando e sempre que estiver no modo tela cheia.
  let wakeLock = null, wakeVideo = null;
  function wantAwake() {
    if (save.settings.awake !== "1" || $("game").hidden || document.hidden) return false;
    return state.mode === "play" || $("game").classList.contains("focus");
  }
  function keepAwake() {
    const on = wantAwake();
    try {
      if (on && "wakeLock" in navigator && !wakeLock) {
        wakeLock = { pending: true };
        navigator.wakeLock.request("screen").then((w) => {
          wakeLock = w; w.addEventListener("release", () => { if (wakeLock === w) wakeLock = null; });
          if (!wantAwake()) { w.release(); wakeLock = null; }
        }).catch(() => { wakeLock = null; });
      }
      if (!on && wakeLock && wakeLock.release) { wakeLock.release(); wakeLock = null; }
    } catch (e) { wakeLock = null; }
    try {
      if (on) {
        if (!wakeVideo) {
          wakeVideo = document.createElement("video");
          wakeVideo.src = "acordado.mp4"; wakeVideo.loop = true; wakeVideo.muted = true;
          wakeVideo.setAttribute("playsinline", ""); wakeVideo.setAttribute("muted", "");
          wakeVideo.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0";
          document.body.appendChild(wakeVideo);
        }
        if (wakeVideo.paused) { const p = wakeVideo.play(); if (p && p.catch) p.catch(() => {}); }
      } else if (wakeVideo && !wakeVideo.paused) wakeVideo.pause();
    } catch (e) { /* sem vídeo: fica só o Wake Lock */ }
  }

  // trava em retrato onde o navegador deixa (Android, app instalado ou tela cheia). O iPhone não tem essa trava
  // para sites: se o celular girar no meio do jogo, avisa uma vez para travar a rotação na Central de Controle.
  function lockPortrait() {
    try { const o = screen.orientation; if (o && o.lock) o.lock("portrait").catch(() => {}); } catch (e) { /* sem trava */ }
  }
  let rotTip = false;
  function checkRotation() {
    if (rotTip || !isTouch || $("game").hidden) return;
    const land = window.innerWidth > window.innerHeight && Math.min(screen.width, screen.height) < 600;
    if (land) { rotTip = true; toast("A tela girou? No iPhone, trave a rotação na Central de Controle (ícone do cadeado)"); }
  }

  function startPhase(di, pi) {
    lockPortrait();
    audio.unlock();
    if (save.settings.control === "tilt") enableGyro(true);
    curDi = di; curPi = pi;
    state.L = getLevel(di, pi);
    $("gName").textContent = (curMode() === "maluco" ? "🌀 " : "") + DIFFS[di].name + " · Fase " + (pi + 1);
    $("gName").style.color = DIFF_COLORS[di];
    show("game");
    layout();
    resetPhase();
    updateHint();
    keepAwake();
  }
  function resetPhase() {
    const L = state.L;
    Object.assign(state.ball, { x: L.start.x, y: L.start.y, vx: 0, vy: 0 });
    state.time = 0; state.started = false; state.falls = 0; state.hits = 0; state.hitCount = 0; state.calm = 0;
    state.cp = 0; state.anim = null; state.freeze = 0.3;
    state.mode = "play";
    calibrate();
    updateHud();
    overlay("ovWin", false); overlay("ovPause", false);
    keepAwake();
  }
  function updateHud() { $("gFalls").textContent = "● " + state.falls; $("gHits").textContent = "✦ " + state.hits; $("gTime").textContent = fmt(state.time); }
  function pause() {
    if (state.mode !== "play") return;
    state.mode = "paused"; audio.roll(0); overlay("ovPause", true); keepAwake();
  }
  function resume() { overlay("ovPause", false); if (state.mode === "paused") { state.mode = "play"; state.freeze = 0.25; calibrate(); } keepAwake(); }
  function exitToPhases() { state.mode = "idle"; audio.roll(0); setFocus(false); keepAwake(); overlay("ovPause", false); overlay("ovWin", false); openPhases(curDi); }

  // ---------- física ----------
  function step(dt) {
    const L = state.L, b = state.ball, r = L.ballR;
    if (state.freeze > 0) { state.freeze -= dt; b.vx = b.vy = 0; return; }
    const ax = ACC * Math.sin(input.tx), ay = ACC * Math.sin(input.ty);
    const n = Math.min(24, Math.max(2, Math.ceil(Math.hypot(b.vx, b.vy) * dt / 0.03)));
    const h = dt / n;
    let impact = 0;
    const resting = Math.hypot(b.vx, b.vy) < 0.05 && Math.hypot(ax, ay) < START_ACC;
    for (let s = 0; s < n; s++) {
      if (resting) { b.vx = b.vy = 0; break; }
      b.vx += ax * h; b.vy += ay * h;
      { const sp0 = Math.hypot(b.vx, b.vy); if (sp0 > 1e-6) { const k = Math.max(0, sp0 - ROLL_RES * h) / sp0; b.vx *= k; b.vy *= k; } }
      // borda dos buracos puxa a bolinha
      for (const o of L.holes) {
        const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy), reach = o.R + r * 0.5;
        if (d < reach && d > 1e-4) { const f = L.lip * (1 - d / reach) * 2; b.vx += dx / d * f * h; b.vy += dy / d * f * h; }
      }
      const fr = Math.exp(-FRICTION * h); b.vx *= fr; b.vy *= fr;
      const sp = Math.hypot(b.vx, b.vy); if (sp > MAXV) { b.vx *= MAXV / sp; b.vy *= MAXV / sp; }
      b.x += b.vx * h; b.y += b.vy * h;

      // paredes
      for (const i of wallsNear(L, b.x, b.y)) {
        const w = L.rects[i];
        const cx = Math.max(w.x0, Math.min(b.x, w.x1)), cy = Math.max(w.y0, Math.min(b.y, w.y1));
        let dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy);
        if (d >= r) continue;
        if (d < 1e-6) { // centro dentro da parede: sai pelo lado mais perto
          const opts = [[b.x - w.x0, -1, 0], [w.x1 - b.x, 1, 0], [b.y - w.y0, 0, -1], [w.y1 - b.y, 0, 1]].sort((p, q) => p[0] - q[0]);
          dx = opts[0][1]; dy = opts[0][2]; d = 0;
          b.x += dx * (opts[0][0] + r); b.y += dy * (opts[0][0] + r);
        } else {
          dx /= d; dy /= d; b.x += dx * (r - d); b.y += dy * (r - d);
        }
        const vn = b.vx * dx + b.vy * dy;
        if (vn < 0) {
          // separa a velocidade em "contra a parede" (quica pouco) e "ao longo da parede" (raspa e perde um pouco)
          const tx = b.vx - vn * dx, ty = b.vy - vn * dy;
          b.vx = -BOUNCE * vn * dx + tx * SCRAPE; b.vy = -BOUNCE * vn * dy + ty * SCRAPE;
          impact = Math.max(impact, -vn);
        }
      }
      b.x = Math.max(r, Math.min(L.cols - r, b.x)); b.y = Math.max(r, Math.min(L.rows - r, b.y));

      // chegada
      if (Math.hypot(b.x - L.goal.x, b.y - L.goal.y) < L.goal.R * 0.8) { win(); return; }
      // buracos
      for (const o of L.holes) if (Math.hypot(b.x - o.x, b.y - o.y) < o.R * L.fall) { fall(o); return; }
      // números (pontos de retorno)
      for (const c of L.checkpoints) if (c.n > state.cp && Math.hypot(b.x - c.x, b.y - c.y) < 0.35) { state.cp = c.n; audio.ping(); }
    }
    if (!state.started && Math.hypot(b.x - L.start.x, b.y - L.start.y) > 0.05) state.started = true;
    state.hitCool -= dt; state.hitCount -= dt; state.calm -= dt;
    if (impact > 1.2 && state.hitCool <= 0) { audio.hit(impact); state.hitCool = 0.06; if (impact > 2) vibrate(Math.min(30, 8 + impact * 3)); }
    // batida que conta ponto: a mesma que faz som, sem contar quiques seguidos nem as batidas logo depois de um arremesso
    if (impact > 1.2 && state.hitCount <= 0 && state.calm <= 0) { state.hits++; state.hitCount = 0.25; }
    audio.roll(Math.hypot(b.vx, b.vy));
  }

  function fall(o) {
    state.falls++; updateHud();
    state.mode = "falling"; audio.roll(0); audio.fall(); vibrate([30, 40, 60]);
    state.anim = { t: 0, dur: 0.5, x0: state.ball.x, y0: state.ball.y, x1: o.x, y1: o.y, hole: o };
  }
  // modo Buraco maluco: a bolinha sai por outro buraco qualquer, arremessada com força para um lado qualquer
  const SPIT_V = 7;
  function spit(from) {
    const L = state.L, r = L.ballR;
    const others = L.holes.filter((h) => h !== from);
    for (let k = others.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [others[k], others[j]] = [others[j], others[k]]; }
    for (const h of others) {
      for (let tries = 0; tries < 16; tries++) {
        const a = Math.random() * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a);
        const d = h.R * L.fall + r + 0.04, x = h.x + ux * d, y = h.y + uy * d;
        if (x < r || y < r || x > L.cols - r || y > L.rows - r) continue;
        if (wallsNear(L, x, y).some((i) => distToRect(x, y, L.rects[i]) < r + 0.01)) continue;
        if (L.holes.some((o) => o !== h && Math.hypot(x - o.x, y - o.y) < o.R * L.fall + 0.05)) continue;
        if (Math.hypot(x - L.goal.x, y - L.goal.y) < L.goal.R + 0.2) continue;
        Object.assign(state.ball, { x, y, vx: ux * SPIT_V, vy: uy * SPIT_V });
        state.mode = "play"; state.freeze = 0; state.anim = null; state.calm = 1;
        audio.spit(); vibrate([15, 20, 40]);
        return true;
      }
    }
    return false;
  }
  function respawn() {
    const L = state.L;
    const from = state.anim && state.anim.hole;
    if (curMode() === "maluco" && from && L.holes.length > 1 && spit(from)) return;
    let p = L.start;
    if (L.restartAtCheckpoint && state.cp > 0) p = L.checkpoints[state.cp - 1];
    Object.assign(state.ball, { x: p.x, y: p.y, vx: 0, vy: 0 });
    state.mode = "play"; state.freeze = 0.6; state.anim = null;
  }
  function win() {
    state.mode = "winning"; audio.roll(0); audio.win(); vibrate([20, 30, 20, 30, 60]);
    state.anim = { t: 0, dur: 0.55, x0: state.ball.x, y0: state.ball.y, x1: state.L.goal.x, y1: state.L.goal.y };
  }
  function showWin() {
    state.mode = "won"; keepAwake();
    const k = curDi + "-" + curPi, prev = save.best[k];
    const t = Math.round(state.time * 10) / 10;
    if (!prev) save.best[k] = { t, falls: state.falls };
    else { if (t < prev.t) prev.t = t; if (state.falls < prev.falls) prev.falls = state.falls; }
    // tabela de recordes (10 melhores por fase e por modo, só neste aparelho)
    const p = score(state.L, t, state.hits, state.falls);
    const sk = scoreKey(curDi, curPi), list = save.scores[sk] || (save.scores[sk] = []);
    const entry = { p, t, hits: state.hits, falls: state.falls, name: (save.settings.name || "").trim() || "Jogador", d: Date.now() };
    list.push(entry);
    list.sort((a, b) => b.p - a.p || a.t - b.t || a.d - b.d);
    list.length = Math.min(list.length, TOP);
    const pos = list.indexOf(entry);
    save.unlocked[curDi] = Math.min(PHASES, Math.max(save.unlocked[curDi], curPi + 2));
    persist();
    $("wTime").textContent = fmt(t); $("wFalls").textContent = state.falls;
    $("wHits").textContent = state.hits; $("wPts").textContent = p;
    const ns = stars(p);
    $("wStars").innerHTML = [0, 1, 2].map((i) => `<span class="${i < ns ? "on" : ""}" style="animation-delay:${0.15 + i * 0.18}s">★</span>`).join("");
    $("wStars").setAttribute("aria-label", ns + " de 3 estrelas");
    $("wTitle").textContent = ["Precisa melhorar", "Deixou a desejar", "Muito bem!", "Perfeito!"][ns];
    const rec = pos === 0 ? (list.length > 1 ? "Novo recorde da fase!" : "Primeiro recorde da fase!")
      : pos > 0 ? pos + 1 + "º lugar nos recordes" : "Fora dos 10 melhores";
    $("wRec").textContent = rec;
    $("wRank").innerHTML = rankTable(list, pos);
    const last = curPi === PHASES - 1;
    $("wNext").textContent = last ? (curDi < DIFFS.length - 1 ? "Ir para o " + DIFFS[curDi + 1].name : "Voltar ao início") : "Próxima fase";
    overlay("ovWin", true);
  }

  function rankTable(list, mark) {
    if (!list.length) return '<p class="empty">Nenhum recorde ainda.</p>';
    return "<table><tr><th>#</th><th>Nome</th><th>Pts</th><th>Tempo</th><th>✦</th><th>●</th></tr>" +
      list.map((e, i) => `<tr${i === mark ? ' class="me"' : ""}><td>${i + 1}</td><td>${esc(e.name)}</td><td>${e.p}</td><td>${fmt(e.t)}</td><td>${e.hits}</td><td>${e.falls}</td></tr>`).join("") +
      "</table>";
  }
  // janela de recordes: escolhe a fase do nível aberto
  let rankPi = 0;
  function openRanks(pi) {
    rankPi = pi;
    $("rTitle").textContent = "Recordes · " + DIFFS[curDi].name;
    $("rMode").textContent = MODES[curMode()] + " · neste aparelho";
    const sel = $("rPhases"); sel.innerHTML = "";
    for (let i = 0; i < PHASES; i++) {
      const b = document.createElement("button");
      b.textContent = i + 1; b.className = i === pi ? "on" : "";
      b.onclick = () => openRanks(i);
      sel.appendChild(b);
    }
    $("rTable").innerHTML = rankTable(save.scores[scoreKey(curDi, pi)] || [], -1);
    overlay("ovRank", true);
  }

  // ---------- desenho ----------
  const canvas = $("board"), ctx = canvas.getContext("2d");
  let scale = 40, dpr = 1, boardImg = null;
  function layout() {
    const L = state.L; if (!L) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = stage.clientWidth, h = stage.clientHeight;
    // tamanho pela moldura mínima; a sobra de tela vira moldura mais grossa (até um limite, para iPad/computador)
    scale = Math.max(8, Math.min(w / (L.cols + MARGIN * 2), h / (L.rows + MARGIN * 2)));
    const cap = MARGIN * 2.5;
    MX = Math.min(cap, Math.max(MARGIN, (w / scale - L.cols) / 2 - 0.001));
    MY = Math.min(cap, Math.max(MARGIN, (h / scale - L.rows) / 2 - 0.001));
    const W = L.cols + MX * 2, H = L.rows + MY * 2;
    canvas.style.width = W * scale + "px"; canvas.style.height = H * scale + "px";
    canvas.width = Math.round(W * scale * dpr); canvas.height = Math.round(H * scale * dpr);
    boardImg = drawBoard(L);
    reflSrc = null;
  }
  addEventListener("resize", () => { if (!$("game").hidden) layout(); });
  // muda a orientação: o sensor muda de eixo, então nivela de novo
  addEventListener("orientationchange", () => setTimeout(() => { calibrate(); if (!$("game").hidden) layout(); checkRotation(); }, 300));

  function unitTransform(c) { const k = scale * dpr; c.setTransform(k, 0, 0, k, MX * k, MY * k); }

  function drawBoard(L) {
    const t = curTheme();
    if (t.id !== "classico") {
      const fl = img(`temas/${t.id}/chao.jpg`), wl = img(`temas/${t.id}/parede.jpg`);
      if (fl && wl) return drawThemed(L, t, fl, wl);
    }
    return drawClassic(L);
  }

  // tabuleiro com texturas: chão e paredes repetidos, paredes com a face da frente aparecendo (dá altura)
  function drawThemed(L, t, fl, wl) {
    const off = document.createElement("canvas"); off.width = canvas.width; off.height = canvas.height;
    const c = off.getContext("2d"), k = scale * dpr;
    c.imageSmoothingQuality = "high";
    const pat = (im, cells) => {
      const p = c.createPattern(im, "repeat");
      p.setTransform(new DOMMatrix().scaleSelf(cells / im.width));
      return p;
    };
    const floor = pat(fl, t.tile), wall = pat(wl, t.wtile);
    unitTransform(c);
    const W = L.cols + MX * 2, H = L.rows + MY * 2;
    // chão
    c.fillStyle = floor; c.fillRect(-MX, -MY, W, H);
    // moldura (borda elevada, da mesma matéria das paredes) com sombra caindo para dentro
    const inset = 0.02;
    c.save();
    c.beginPath(); c.rect(-MX, -MY, W, H); c.rect(-inset, -inset, L.cols + inset * 2, L.rows + inset * 2);
    c.shadowColor = t.shadow; c.shadowBlur = 0.16 * k; c.shadowOffsetX = 0.05 * k; c.shadowOffsetY = 0.08 * k;
    c.fillStyle = wall; c.fill("evenodd");
    c.restore();
    c.beginPath(); c.rect(-MX, -MY, W, H); c.rect(-inset, -inset, L.cols + inset * 2, L.rows + inset * 2);
    c.fillStyle = t.frame; c.fill("evenodd");
    c.strokeStyle = t.edge; c.lineWidth = 0.03;
    c.strokeRect(-MX + 0.015, -MY + 0.015, W - 0.03, H - 0.03);
    c.strokeStyle = t.rimD; c.lineWidth = 0.025;
    c.strokeRect(-inset, -inset, L.cols + inset * 2, L.rows + inset * 2);

    if (L.guide) {
      c.strokeStyle = "rgba(20, 12, 4, .5)"; c.lineWidth = 0.05; c.lineJoin = "round"; c.lineCap = "round";
      c.beginPath(); L.guide.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
    }
    c.strokeStyle = "rgba(255, 255, 255, .45)"; c.lineWidth = 0.03; c.setLineDash([0.06, 0.05]);
    c.beginPath(); c.arc(L.start.x, L.start.y, 0.24, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);

    // buracos
    const hole = (x, y, R) => {
      const hg = c.createRadialGradient(x - R * 0.15, y - R * 0.2, R * 0.1, x, y, R);
      hg.addColorStop(0, t.hole[0]); hg.addColorStop(0.7, t.hole[1]); hg.addColorStop(1, t.hole[2]);
      c.fillStyle = hg; c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
      c.lineWidth = 0.03;
      c.strokeStyle = t.rimL; c.beginPath(); c.arc(x, y, R, Math.PI * 0.1, Math.PI * 0.9); c.stroke();
      c.strokeStyle = t.rimD; c.beginPath(); c.arc(x, y, R, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    };
    L.holes.forEach((o) => hole(o.x, o.y, o.R));
    hole(L.goal.x, L.goal.y, L.goal.R);

    // paredes: sombra, face da frente (mais escura) e o topo com a textura
    const D = 0.06;
    const each = (f) => L.rects.forEach((w) => f(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0));
    c.save();
    c.shadowColor = t.shadow; c.shadowBlur = 0.14 * k; c.shadowOffsetX = 0.05 * k; c.shadowOffsetY = 0.09 * k;
    c.fillStyle = t.side; each((x, y, w, h) => c.fillRect(x, y, w, h + D));
    c.restore();
    c.fillStyle = t.side; each((x, y, w, h) => c.fillRect(x, y, w, h + D));
    c.fillStyle = "rgba(0, 0, 0, .18)"; each((x, y, w, h) => c.fillRect(x, y + h + D * 0.55, w, D * 0.45));
    c.fillStyle = wall; each((x, y, w, h) => c.fillRect(x, y, w, h));
    c.fillStyle = t.edge; each((x, y, w, h) => c.fillRect(x, y, w, Math.min(0.025, h)));
    c.fillStyle = "rgba(0, 0, 0, .12)"; each((x, y, w, h) => c.fillRect(x + w - 0.02, y, 0.02, h));
    return off;
  }

  function drawClassic(L) {
    const off = document.createElement("canvas"); off.width = canvas.width; off.height = canvas.height;
    const c = off.getContext("2d"), k = scale * dpr;
    // madeira com veios
    const g = c.createLinearGradient(0, 0, off.width, off.height);
    g.addColorStop(0, "#d9a466"); g.addColorStop(0.5, "#c98f51"); g.addColorStop(1, "#b97c41");
    c.fillStyle = g; c.fillRect(0, 0, off.width, off.height);
    let seed = (L.di * 31 + L.pi * 7 + 1) * 9973;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    c.lineCap = "round";
    for (let i = 0; i < 70; i++) {
      const y0 = rnd() * off.height, amp = (2 + rnd() * 8) * dpr, fq = 0.002 + rnd() * 0.006, ph = rnd() * 6;
      c.strokeStyle = rnd() < 0.5 ? `rgba(110, 60, 20, ${0.05 + rnd() * 0.1})` : `rgba(255, 220, 170, ${0.04 + rnd() * 0.07})`;
      c.lineWidth = (0.5 + rnd() * 2) * dpr;
      c.beginPath();
      for (let x = 0; x <= off.width; x += 6 * dpr) {
        const y = y0 + Math.sin(x * fq / dpr + ph) * amp + Math.sin(x * fq * 3.1 / dpr) * amp * 0.3;
        x ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.stroke();
    }
    // moldura
    const fx = MX * k, fy = MY * k;
    c.fillStyle = "rgba(80, 40, 12, .38)";
    c.fillRect(0, 0, off.width, fy); c.fillRect(0, off.height - fy, off.width, fy);
    c.fillRect(0, fy, fx, off.height - 2 * fy); c.fillRect(off.width - fx, fy, fx, off.height - 2 * fy);
    c.strokeStyle = "rgba(255, 225, 180, .25)"; c.lineWidth = 1.5 * dpr;
    c.strokeRect(dpr, dpr, off.width - 2 * dpr, off.height - 2 * dpr);

    unitTransform(c);
    // fundo do labirinto levemente mais escuro
    c.fillStyle = "rgba(90, 45, 10, .10)"; c.fillRect(0, 0, L.cols, L.rows);

    // linha-guia (como a linha preta do tabuleiro de verdade)
    if (L.guide) {
      c.strokeStyle = "rgba(45, 22, 6, .55)"; c.lineWidth = 0.05; c.lineJoin = "round"; c.lineCap = "round";
      c.beginPath(); L.guide.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
    }
    // começo
    c.strokeStyle = "rgba(255, 255, 255, .35)"; c.lineWidth = 0.03; c.setLineDash([0.06, 0.05]);
    c.beginPath(); c.arc(L.start.x, L.start.y, 0.24, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);

    // buracos
    const hole = (x, y, R) => {
      const hg = c.createRadialGradient(x - R * 0.15, y - R * 0.2, R * 0.1, x, y, R);
      hg.addColorStop(0, "#000"); hg.addColorStop(0.7, "#120803"); hg.addColorStop(1, "#3a1e0a");
      c.fillStyle = hg; c.beginPath(); c.arc(x, y, R, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "rgba(255, 220, 170, .35)"; c.lineWidth = 0.025;
      c.beginPath(); c.arc(x, y, R, Math.PI * 0.1, Math.PI * 0.9); c.stroke();
      c.strokeStyle = "rgba(40, 18, 4, .7)";
      c.beginPath(); c.arc(x, y, R, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    };
    L.holes.forEach((o) => hole(o.x, o.y, o.R));
    hole(L.goal.x, L.goal.y, L.goal.R);

    // paredes: sombra e depois a madeira clara
    c.save();
    c.shadowColor = "rgba(40, 18, 4, .55)"; c.shadowBlur = 0.12 * k; c.shadowOffsetX = 0.05 * k; c.shadowOffsetY = 0.08 * k;
    c.fillStyle = "#e7bd84";
    L.rects.forEach((w) => c.fillRect(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0));
    c.restore();
    c.fillStyle = "#e7bd84";
    L.rects.forEach((w) => c.fillRect(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0));
    c.fillStyle = "rgba(255, 245, 220, .45)";
    L.rects.forEach((w) => c.fillRect(w.x0, w.y0, w.x1 - w.x0, Math.min(0.035, w.y1 - w.y0)));
    c.fillStyle = "rgba(120, 70, 25, .35)";
    L.rects.forEach((w) => c.fillRect(w.x0, w.y1 - 0.03, w.x1 - w.x0, 0.03));
    return off;
  }

  // texto em pixels de verdade (fonte menor que 1px não funciona em todos os navegadores)
  function text(str, x, y, size, color) {
    const k = scale * dpr;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = color; ctx.font = `bold ${Math.round(size * k)}px -apple-system, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(str, (x + MX) * k, (y + MY) * k);
    ctx.restore();
  }

  function drawFrame(now) {
    const L = state.L; if (!L || !boardImg) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(boardImg, 0, 0);
    unitTransform(ctx);

    // chegada brilhando
    const pulse = 0.5 + 0.5 * Math.sin(now / 300);
    ctx.strokeStyle = `rgba(255, 205, 70, ${0.6 + pulse * 0.4})`; ctx.lineWidth = 0.05 + pulse * 0.03;
    ctx.beginPath(); ctx.arc(L.goal.x, L.goal.y, L.goal.R + 0.04, 0, Math.PI * 2); ctx.stroke();
    text("★", L.goal.x, L.goal.y + 0.01, 0.3, "#ffd24a");

    // números
    for (const cp of L.checkpoints) {
      const got = cp.n <= state.cp;
      ctx.fillStyle = got ? "rgba(90, 180, 90, .95)" : "rgba(255, 248, 235, .9)";
      ctx.beginPath(); ctx.arc(cp.x, cp.y, 0.13, 0, Math.PI * 2); ctx.fill();
      text(String(cp.n), cp.x, cp.y + 0.01, 0.17, got ? "#fff" : "#4a2a10");
    }

    // bolinha
    let { x, y } = state.ball, r = L.ballR, fade = 1;
    if (state.anim) {
      const a = state.anim, t = Math.min(1, a.t / a.dur), e = t * t * (3 - 2 * t);
      x = a.x0 + (a.x1 - a.x0) * Math.min(1, e * 1.6); y = a.y0 + (a.y1 - a.y0) * Math.min(1, e * 1.6);
      r *= 1 - 0.6 * e; fade = 1 - 0.85 * e;
    }
    if (state.freeze > 0 && state.mode === "play" && Math.floor(now / 90) % 2) fade *= 0.55;
    ctx.globalAlpha = fade;
    ctx.fillStyle = "rgba(30, 12, 2, .35)";
    ctx.beginPath(); ctx.ellipse(x + r * 0.3, y + r * 0.4, r * 1.05, r * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    const bk = curBall(), sprite = bk === "classica" ? null : img(`bolas/${bk}.png`);
    if (sprite) {
      if (bk === "cristal") {
        // lente: o chão logo abaixo aparece ampliado dentro da bolinha
        const k = scale * dpr, px = (x + MX) * k, py = (y + MY) * k, m = 1.7;
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.beginPath(); ctx.arc(px, py, r * k, 0, Math.PI * 2); ctx.clip();
        ctx.translate(px, py); ctx.scale(m, m); ctx.translate(-px, -py);
        ctx.drawImage(boardImg, 0, 0);
        ctx.restore();
        unitTransform(ctx);
        const lg = ctx.createRadialGradient(x, y, r * 0.5, x, y, r);
        lg.addColorStop(0, "rgba(255, 255, 255, 0)"); lg.addColorStop(0.8, "rgba(230, 245, 255, .12)"); lg.addColorStop(1, "rgba(240, 250, 255, .5)");
        ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(0, 0, 0, .35)"; ctx.lineWidth = r * 0.06;
        ctx.beginPath(); ctx.arc(x, y, r * 0.97, 0, Math.PI * 2); ctx.stroke();
      }
      if (bk === "cristal") drawGlassRefl(ctx, x, y, r);
      if (!(ROLL[bk] && drawRolling(ctx, bk, x, y, r)) && !(METAL[bk] && drawMetal(ctx, bk, x, y, r)))
        ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
      if (bk === "cristal") {   // brilho forte para a bolinha transparente não sumir
        const hg = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, 0, x - r * 0.38, y - r * 0.42, r * 0.45);
        hg.addColorStop(0, "rgba(255, 255, 255, .95)"); hg.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      const bg = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
      bg.addColorStop(0, "#ffffff"); bg.addColorStop(0.25, "#e4e8ee"); bg.addColorStop(0.7, "#8d949e"); bg.addColorStop(1, "#40454d");
      ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      // reflexo do chão embaixo
      ctx.fillStyle = curTheme().glow || "rgba(220, 160, 90, .28)";
      ctx.beginPath(); ctx.arc(x + r * 0.2, y + r * 0.45, r * 0.45, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // inclinação visível do tabuleiro (só no dedo/teclado; com o sensor o próprio celular já inclina)
    const vis = useGyro() && drag.id === null ? 0 : 1;
    const deg = 180 / Math.PI * 0.22 * vis;
    canvas.style.transform = `rotateX(${(-input.ty * deg).toFixed(2)}deg) rotateY(${(input.tx * deg).toFixed(2)}deg)`;
  }

  // ---------- laço principal ----------
  // taxa de quadros escolhida nos Ajustes: pula quadros da tela para ficar em 30/60/120
  // (acima do que a tela mostra não dá: numa tela de 60 Hz, 120 vira 60)
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const gap = 1000 / (+save.settings.fps || 60);
    if (now - last < gap - 3) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (state.L && !$("game").hidden) {
      readInput(dt);
      if (state.mode === "play") {
        step(dt);
        spin(state.ball.vx, state.ball.vy, dt, state.L.ballR);
        if (state.started && state.mode === "play") state.time += dt;
        updateHud();
      } else if (state.mode === "falling" || state.mode === "winning") {
        state.anim.t += dt;
        if (state.anim.t >= state.anim.dur) state.mode === "falling" ? respawn() : showWin();
      }
      drawFrame(now);
    }
  }
  requestAnimationFrame(frame);

  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); keepAwake(); });

  // ---------- botões ----------
  $("phBack").onclick = () => { renderMenu(); show("menu"); };
  $("gBack").onclick = pause;
  // modo só tabuleiro: esconde placar e botões; onde o navegador deixa (computador, Android, iPad), entra em tela cheia de verdade
  function setFocus(on) {
    $("game").classList.toggle("focus", on);
    const d = document, el = d.documentElement;
    const fsEl = d.fullscreenElement || d.webkitFullscreenElement;
    try {
      if (on && !fsEl) { const req = el.requestFullscreen || el.webkitRequestFullscreen; if (req) { const r = req.call(el); if (r && r.catch) r.catch(() => {}); } }
      if (!on && fsEl) { const ex = d.exitFullscreen || d.webkitExitFullscreen; if (ex) { const r = ex.call(d); if (r && r.catch) r.catch(() => {}); } }
    } catch (e) { /* sem tela cheia: fica só o modo do jogo */ }
    requestAnimationFrame(() => { if (!$("game").hidden) layout(); });
    if (on) setTimeout(lockPortrait, 300); // no Android a trava costuma exigir tela cheia
    keepAwake();
  }
  $("gFocus").onclick = () => setFocus(true);
  $("gUnfocus").onclick = (e) => { e.stopPropagation(); setFocus(false); };
  $("gFocusCalib").onclick = () => $("gCalib").onclick(); // mesmo "Nivelar" da barra, em ícone
  $("gFocusRestart").onclick = (e) => { e.stopPropagation(); $("gRestart").onclick(); }; // mesmo "Recomeçar" da barra
  // saiu da tela cheia pelo navegador (Esc, gesto): sai do modo também
  const onFs = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && $("game").classList.contains("focus")) setFocus(false); };
  document.addEventListener("fullscreenchange", onFs); document.addEventListener("webkitfullscreenchange", onFs);
  $("gCalib").onclick = () => { if (save.settings.control === "tilt") enableGyro(true); calibrate(); toast("Nivelado: esse jeito de segurar agora é o \"reto\""); };
  $("gRestart").onclick = () => { if (state.mode === "play" || state.mode === "paused") resetPhase(); };
  $("pResume").onclick = resume;
  $("pRestart").onclick = resetPhase;
  $("pExit").onclick = exitToPhases;
  $("pSettings").onclick = () => { syncSettingsUI(); overlay("ovSettings", true); };
  $("wAgain").onclick = () => { resetPhase(); };
  $("wList").onclick = exitToPhases;
  $("wNext").onclick = () => {
    overlay("ovWin", false);
    if (curPi < PHASES - 1) startPhase(curDi, curPi + 1);
    else if (curDi < DIFFS.length - 1) { state.mode = "idle"; openPhases(curDi + 1); }
    else { state.mode = "idle"; renderMenu(); show("menu"); toast("Você terminou todos os níveis!"); }
  };
  $("btnSettings").onclick = () => { syncSettingsUI(); overlay("ovSettings", true); };
  $("sClose").onclick = () => overlay("ovSettings", false);
  $("btnHelp").onclick = () => overlay("ovHelp", true);
  $("phRank").onclick = () => openRanks(Math.min(rankPi, PHASES - 1));
  $("rClose").onclick = () => overlay("ovRank", false);
  $("sName").value = save.settings.name;
  $("sName").addEventListener("input", (e) => { save.settings.name = e.target.value.slice(0, 16); persist(); });
  $("sName").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); });
  $("hClose").onclick = () => overlay("ovHelp", false);
  // iPhone: o primeiro toque na tela do jogo também pode liberar o sensor
  $("game").addEventListener("click", () => { if (save.settings.control === "tilt" && !gyro.listening) enableGyro(true); });

  renderMenu();
  syncSettingsUI();
  let firstRun = false;
  try { firstRun = !localStorage.getItem(KEY); } catch (e) { /* ignora */ }
  if (firstRun) setTimeout(() => overlay("ovHelp", true), 300);
  persist();

  // para testes automáticos
  window.__lab = {
    state, startPhase, input, save, score, spit,
    sim(sec) { // testes: roda a física sem esperar o relógio
      for (let t = 0; t < sec; t += 1 / 120) {
        readInput(1 / 120);
        if (state.mode === "play") { step(1 / 120); if (state.started && state.mode === "play") state.time += 1 / 120; }
        else if (state.mode === "falling" || state.mode === "winning") { state.anim.t += 1 / 120; if (state.anim.t >= state.anim.dur) state.mode === "falling" ? respawn() : showWin(); }
        else break;
      }
      return { mode: state.mode, time: state.time, falls: state.falls, hits: state.hits };
    },
  };
})();
