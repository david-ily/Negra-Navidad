(async () => {
  const canvas = document.getElementById('glcanvas');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true });
  if (!gl) {
    document.body.innerHTML = '<p style="padding:2rem">Tu navegador no soporta WebGL2.</p>';
    return;
  }

  if (document.fonts) {
    try {
      await document.fonts.load('96px PlaylistScript');
      await document.fonts.ready;
    } catch (error) {
      console.warn('No se pudo cargar PlaylistScript; se usará la fuente alternativa.', error);
    }
  }

  document.querySelectorAll('.polaroid img[data-name]').forEach((img) => {
    const base = 'assets/' + img.dataset.name;
    const exts = Array.of('.jpeg', '.jpg', '.png');
    let idx = 0;
    const tryNext = () => {
      if (idx < exts.length) {
        img.src = base + exts.at(idx++);
      }
    };
    img.onerror = tryNext;
    tryNext();
  });

  window.zoomPhoto = (card) => {
    const src = card.querySelector('img').src;
    if (!src) return;
    document.getElementById('modal-img').src = src;
    document.getElementById('photo-modal').classList.remove('hidden');
  };

  const bgMusic = document.getElementById('bg-music');
  let musicStarted = false;
  function startMusic() {
    if (!bgMusic || musicStarted) return;
    bgMusic.volume = 0.65;
    const p = bgMusic.play();
    if (p && p.then) {
      p.then(() => { musicStarted = true; }).catch(() => {});
    }
  }
  startMusic();

  class RNG {
    constructor(seed) { this.state = seed >>> 0; }
    next() {
      let t = (this.state += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    uniform(min, max) { return min + (max - min) * this.next(); }
    integers(max) { return Math.floor(this.next() * max); }
    normal(mean = 0, std = 1) {
      let u = 0, v = 0;
      while (u === 0) u = this.next();
      while (v === 0) v = this.next();
      return mean + std * Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
    }
    choice(probs) {
      const r = this.next();
      let acc = 0;
      for (let i = 0; i < probs.length; i++) {
        acc += probs.at(i);
        if (r <= acc) return i;
      }
      return probs.length - 1;
    }
  }

  // Pausa la música al salir del navegador o cambiar de app, y la reanuda al volver
  document.addEventListener('visibilitychange', () => {
    if (!bgMusic) return;
    if (document.hidden) {
      bgMusic.pause();
    } else if (musicStarted && !paused) {
      bgMusic.play().catch(() => {});
    }
  });

  window.addEventListener('pagehide', () => {
    if (bgMusic) bgMusic.pause();
  });

  const TAU = Math.PI * 2;
  const GROUND = 0, NEEDLE = 1, METAL = 2, LIGHT = 3, STAR = 4, SNOW = 5,
        PARCEL = 6, TRUNK = 7, WIRE = 8, RIBBON = 9, BOW = 10,
        SEED = 11, EMBER = 12, GLINT = 13, TRAIL = 14, MESSAGE = 15;
  const STILL = Array.of(0, 1, 0);
  const ORIGIN = Array.of(0, 0, 0);
  const GLYPHS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/\\\\|:;.,*+@#%&=-'^`<>~";
  const CELL = 64;
  const GOLD = Array.of(1.0, 0.72, 0.31);
  const RUBY = Array.of(0.85, 0.16, 0.23);
  const SILVER = Array.of(0.74, 0.86, 0.91);

  function scaleVec(v, s) { return Array.of(v.at(0) * s, v.at(1) * s, v.at(2) * s); }
  function addVec(a, b) { return Array.of(a.at(0) + b.at(0), a.at(1) + b.at(1), a.at(2) + b.at(2)); }

  function smootherstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function compileShader(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(sh), src);
      throw new Error("Error compilando shader");
    }
    return sh;
  }

  function createProgram(vsSrc, fsSrc) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compileShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(prog));
      throw new Error("Error enlazando programa");
    }
    return prog;
  }

  function makeAtlas() {
    const c = document.createElement('canvas');
    c.width = 16 * CELL;
    c.height = 6 * CELL;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = 'bold 50px DejaVuCustom, "DejaVu Sans Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < GLYPHS.length; i++) {
      const ch = GLYPHS.charAt(i);
      const x = (i % 16 + 0.5) * CELL;
      const y = (Math.floor(i / 16) + 0.5) * CELL;
      ctx.fillText(ch, x, y);
      ctx.strokeText(ch, x, y);
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  function makeBoughTexture(rng) {
    const w = 256, h = 128;
    const cSnow = document.createElement('canvas');
    const cMask = document.createElement('canvas');
    cSnow.width = cMask.width = w;
    cSnow.height = cMask.height = h;
    const frost = cSnow.getContext('2d');
    const needles = cMask.getContext('2d');
    frost.fillStyle = '#000'; frost.fillRect(0, 0, w, h);
    needles.fillStyle = '#000'; needles.fillRect(0, 0, w, h);

    needles.fillStyle = 'rgb(252,252,252)';
    needles.beginPath();
    needles.moveTo(0, 59); needles.lineTo(173, 61); needles.lineTo(251, 64);
    needles.lineTo(159, 67); needles.lineTo(0, 69);
    needles.closePath();
    needles.fill();

    needles.strokeStyle = '#fff';
    needles.lineWidth = 2;

    for (const sign of Array.of(-1, 1)) {
      for (let i = 0; i < 19; i++) {
        const baseX = -12 + (248 * i) / 18 + rng.uniform(-5, 5);
        const t = Math.max(0, baseX / 250);
        const spread = (12 + 45 * Math.pow(Math.sin(Math.PI * (0.14 + 0.83 * t)), 0.72)) * rng.uniform(0.61, 1.04);
        const sweep = rng.uniform(0.40, 0.94);
        const fleck = rng.uniform(0.35, 1.0);
        const steps = Math.max(2, Math.round(spread * 0.52));
        for (let j = 0; j < steps; j++) {
          const u = (0.99 * j) / Math.max(1, steps - 1);
          const px = baseX + spread * (sweep * u + 0.30 * u * u);
          const py = 64 + sign * spread * Math.sin(1.48 * u);
          const reach = rng.uniform(4.0, 10.5) * (1.12 - 0.60 * u);
          needles.beginPath();
          needles.moveTo(px - 1, py);
          needles.lineTo(px + reach, py + sign * reach * 0.77);
          needles.moveTo(px - 1, py);
          needles.lineTo(px + reach * 0.71, py - sign * reach * 0.33);
          needles.stroke();
          if (u < fleck && rng.next() < 0.67) {
            const rad = rng.uniform(1.3, 4.0);
            const val = Math.floor(rng.uniform(94, 235));
            frost.fillStyle = "rgb(" + val + "," + val + "," + val + ")";
            frost.beginPath();
            frost.ellipse(px + 0.2 * rad, py, 1.2 * rad, 0.65 * rad, 0, 0, TAU);
            frost.fill();
          }
        }
      }
    }
    const dSnow = frost.getImageData(0, 0, w, h).data;
    const dMask = needles.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      out.set(Array.of(dSnow.at(i * 4), dMask.at(i * 4), 0, 255), i * 4);
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function makeNoiseTexture(rng) {
    const N = 256;
    const base = new Float32Array(N * N * 3);
    for (let i = 0; i < base.length; i++) base.set(Array.of(rng.next()), i);

    function sampleBase(x, y, ch) {
      const xi = ((Math.floor(x) % N) + N) % N;
      const yi = ((Math.floor(y) % N) + N) % N;
      const xf = x - Math.floor(x);
      const yf = y - Math.floor(y);
      const u = xf * xf * (3 - 2 * xf);
      const v = yf * yf * (3 - 2 * yf);
      const x1 = (xi + 1) % N;
      const y1 = (yi + 1) % N;
      const a = base.at((yi * N + xi) * 3 + ch);
      const b = base.at((yi * N + x1) * 3 + ch);
      const c = base.at((y1 * N + xi) * 3 + ch);
      const d = base.at((y1 * N + x1) * 3 + ch);
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    }

    const out = new Uint8Array(N * N * 4);
    const octaves = Array.of(2, 4, 8, 16, 32, 64);
    const weights = Array.of(
      Array.of(0.42, 0.28, 0.16, 0.08, 0.04, 0.02),
      Array.of(0.25, 0.25, 0.22, 0.14, 0.09, 0.05),
      Array.of(0.08, 0.12, 0.18, 0.22, 0.22, 0.18)
    );

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        for (let ch = 0; ch < 3; ch++) {
          let sum = 0;
          for (let o = 0; o < octaves.length; o++) {
            sum += sampleBase((x / N) * octaves.at(o), (y / N) * octaves.at(o), ch) * weights.at(ch).at(o);
          }
          out.set(Array.of(Math.max(0, Math.min(255, Math.round(sum * 255)))), (y * N + x) * 4 + ch);
        }
        out.set(Array.of(255), (y * N + x) * 4 + 3);
      }
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  }

  function spruceMesh(rng, tiers) {
    const verts = Array.of();
    function quad(a, b, c, d) {
      verts.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i * TAU) / 5, b = ((i + 1) * TAU) / 5;
      quad(
        Array.of(0.014 * Math.cos(a), 0, 0.014 * Math.sin(a), -1, 0, 0.17),
        Array.of(0.014 * Math.cos(b), 0, 0.014 * Math.sin(b), -1, 0, 0.17),
        Array.of(0.002 * Math.cos(b), 1, 0.002 * Math.sin(b), -1, 0, 0.17),
        Array.of(0.002 * Math.cos(a), 1, 0.002 * Math.sin(a), -1, 0, 0.17)
      );
    }
    const skirt = rng.uniform(0.045, 0.15);
    for (let tier = 0; tier <= tiers; tier++) {
      const fraction = 1 - Math.pow(1 - tier / (tiers + 0.36), 1.15);
      const y = skirt + (1 - skirt) * fraction;
      const count = Math.round(8 - 3 * fraction);
      for (let k = 0; k < count; k++) {
        const angle = ((k + rng.uniform(-0.15, 0.15)) * TAU) / count + tier * 2.40;
        const dx = Math.cos(angle), dz = Math.sin(angle);
        const length = Math.pow(1 - fraction, 0.78) * rng.uniform(0.20, 0.31);
        const sag = rng.uniform(0.30, 0.58);
        const curve = rng.uniform(-0.15, 0.15);
        const height = y + rng.uniform(-0.019, 0.019);
        const rows = Array.of();
        const sections = Array.of(Array.of(0, 0.13), Array.of(0.35, 0.36), Array.of(0.74, 0.36), Array.of(1, 0.16));
        for (const sec of sections) {
          const t = sec.at(0), spread = sec.at(1);
          const spine = height + length * (-sag * t + 0.35 * t * t * t - 0.085 * Math.sin(Math.PI * t));
          const row = Array.of();
          for (const side of Array.of(-1, 0, 1)) {
            const w = side * length * spread + curve * length * t * t;
            row.push(Array.of(
              dx * length * t - dz * w,
              spine - Math.abs(w) * (0.72 + 0.28 * t),
              dz * length * t + dx * w,
              t,
              (side + 1) * 0.5,
              0.68 + 0.21 * dz - 0.18 * Math.abs(side)
            ));
          }
          rows.push(row);
        }
        for (let r = 0; r < rows.length - 1; r++) {
          for (const i of Array.of(0, 1)) {
            quad(rows.at(r).at(i), rows.at(r + 1).at(i), rows.at(r + 1).at(i + 1), rows.at(r).at(i + 1));
          }
        }
      }
    }
    return new Float32Array(verts);
  }

  class Composition {
    constructor() {
      this.rng = new RNG(251225);
      this.motionRng = new RNG(161225);
      this.points = Array.of();
      this.halos = Array.of();
      this.giftCount = 0;
      this.footprints = Array.of();
    }

    add(position, color, size, alphabet, kind, phase = null, normal = STILL, cue = STILL, anchor = ORIGIN) {
      const char = alphabet.charAt(this.rng.integers(alphabet.length));
      if (phase === null) phase = this.rng.uniform(0, TAU);
      this.points.push(
        ...position, ...color, size, GLYPHS.indexOf(char), kind, phase, ...normal, ...cue, ...anchor
      );
    }

    halo(position, color, size, kind, phase, cue = STILL, anchor = ORIGIN) {
      this.halos.push(
        ...position, ...color, size, 0, kind, phase, 0, 1, 0, ...cue, ...anchor
      );
    }

    fir() {
      const rng = this.rng;
      for (let y = 0.06; y < 5.79; y += 0.045) {
        for (let i = 0; i < 7; i++) {
          const a = (i * TAU) / 7;
          const radius = 0.1 * (1 - y / 6);
          this.add(
            Array.of(radius * Math.cos(a), y, radius * Math.sin(a)),
            Array.of(0.32, 0.20, 0.11), 0.12, "Il1|", TRUNK, null, STILL,
            Array.of(2 + y * 0.53, 0.32, 0)
          );
        }
      }

      for (let tier = 0; tier < 15; tier++) {
        const h = 1 - Math.pow(1 - tier / 14.8, 1.33);
        const y = 1.12 + h * 4.65;
        const count = Math.round(15 - 9 * h);
        for (let branch = 0; branch < count; branch++) {
          const angle = (TAU * (branch + rng.uniform(-0.15, 0.15))) / count + tier * 2.4;
          const outward = Array.of(Math.cos(angle), 0, Math.sin(angle));
          const side = Array.of(-outward.at(2), 0, outward.at(0));
          const length = 1.94 * Math.pow(1 - h, 0.82) * rng.uniform(0.88, 1.10);
          const root = Array.of(0, y + rng.uniform(-0.09, 0.09), 0);
          const bend = rng.uniform(-0.12, 0.12);
          const tint = rng.uniform(0.79, 1.12);
          const pairs = Math.max(4, Math.round(length * 7.5));

          const spine = (t) => Array.of(
            root.at(0) + length * (outward.at(0) * t + side.at(0) * bend * t * t),
            root.at(1) + length * (0.30 * Math.pow(t, 4) - 0.44 * t + 0.10 * Math.sin(t * Math.PI)),
            root.at(2) + length * (outward.at(2) * t + side.at(2) * bend * t * t)
          );

          for (let k = 0; k < pairs; k++) {
            const t = (k + 0.7) / pairs;
            const base = spine(t);
            for (const sign of Array.of(-1, 1)) {
              let span = length * (0.09 + 0.23 * Math.sin(Math.PI * t)) * (1 - 0.65 * t);
              span *= rng.uniform(0.75, 1.18);
              const sprig = Array.of(
                span * (sign * side.at(0) + 0.81 * outward.at(0)),
                0,
                span * (sign * side.at(2) + 0.81 * outward.at(2))
              );
              const steps = Math.max(3, Math.round(span * 20));
              for (let m = 0; m < steps; m++) {
                const u = (m + rng.next() * 0.55) / steps;
                const p = Array.of(
                  base.at(0) + sprig.at(0) * u + rng.normal(0, 0.019),
                  base.at(1) + sprig.at(1) * u + rng.normal(0, 0.019)
                    + span * (0.52 * u * u - 0.64 * Math.sin(u * Math.PI))
                    + 0.066 * Math.sin(u * 2.2) * (1 - t),
                  base.at(2) + sprig.at(2) * u + rng.normal(0, 0.019)
                );
                const fresh = (0.26 * t + 0.65 * u * u) * rng.uniform(0.75, 1.1);
                const color = Array.of(
                  (0.055 + 0.36 * fresh) * tint,
                  (0.34 + 0.49 * fresh) * tint,
                  (0.205 + 0.37 * fresh) * tint
                );
                const norm = Array.of(
                  outward.at(0) * 0.8 + sign * side.at(0) * 0.2,
                  0,
                  outward.at(2) * 0.8 + sign * side.at(2) * 0.2
                );
                this.add(
                  p, color, rng.uniform(0.094, 0.142), "vYrkfj71xil/\\\\|<>", NEEDLE,
                  null, norm,
                  Array.of(2.47 + 2.46 * h + 0.41 * t + 0.10 * u, 0.51 + 0.10 * t, this.motionRng.next()),
                  root
                );
              }
            }
          }
          if ((branch + tier) % 3 === 0 && h < 0.915) {
            const tip = spine(rng.uniform(0.94, 1.06));
            const palette = Array.of(RUBY, GOLD, SILVER);
            this.bauble(
              tip,
              rng.uniform(0.093, 0.145) * (1 - h * 0.42),
              palette.at(rng.choice(Array.of(0.49, 0.32, 0.19)))
            );
          }
        }
      }

      for (let y = 5.43; y < 5.90; y += 0.024) {
        const a = y * 62;
        const r = (5.91 - y) * 0.28;
        this.add(
          Array.of(r * Math.cos(a), y, r * Math.sin(a)), Array.of(0.28, 0.6, 0.38),
          0.1, "v1Y", NEEDLE, null, STILL,
          Array.of(5.23 + (y - 5.43) * 0.45, 0.49, 0.5), Array.of(0, 5.4, 0)
        );
      }
    }

    bauble(tip, radius, tint) {
      const start = 9.0 + this.motionRng.uniform(0, 1.68);
      const duration = this.motionRng.uniform(0.82, 1.21);
      const cue = Array.of(start, duration, this.motionRng.uniform(0, TAU));
      const center = Array.of(tip.at(0), tip.at(1) - (radius + 0.065), tip.at(2));
      for (const d of Array.of(0.01, 0.038, 0.065)) {
        this.add(Array.of(tip.at(0), tip.at(1) - d, tip.at(2)), scaleVec(GOLD, 0.94), 0.048, "|", METAL, null, STILL, cue, tip);
      }
      const count = Math.max(28, Math.round(5100 * radius * radius));
      for (let i = 0; i < count; i++) {
        const y = 1 - (2 * (i + 0.5)) / count;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const n = Array.of(r * Math.cos(i * 2.4), y, r * Math.sin(i * 2.4));
        const engraved = Math.abs(y + 0.1) < 0.13 ? 0.86 : 1.0;
        this.add(
          addVec(center, scaleVec(n, radius)),
          scaleVec(tint, engraved),
          radius * 0.86, "o8@%s03", METAL, null, n, cue, tip
        );
      }
      this.halo(tip, GOLD, 0.44, GLINT, 0.0, cue, tip);
    }

    garland() {
      const bulbs = Array.of(GOLD, Array.of(1.0, 0.87, 0.58), GOLD, Array.of(1.0, 0.53, 0.23));
      for (let i = 0; i < 1450; i++) {
        const t = i / 1449;
        const a = TAU * (4.72 * t + 0.08);
        const y = 0.76 + 4.78 * t;
        const drape = Math.pow(Math.sin(3.5 * a + 0.4), 2);
        const r = 1.87 * Math.pow(1 - t * 0.94, 0.84) * (1 - 0.055 * drape);
        const p = Array.of(r * Math.cos(a), y - (0.07 + 0.15 * (1 - t)) * drape, r * Math.sin(a));
        this.add(p, Array.of(0.55, 0.38, 0.16), 0.054, "o:~", WIRE, null, STILL, Array.of(6.0 + 2.73 * t, 0.22, t));
        if (i % 9 === 0) {
          const color = bulbs.at(Math.floor(i / 9) % bulbs.length);
          const phase = this.rng.uniform(0, TAU);
          this.add(p, color, 0.12, "+*o", LIGHT, phase, STILL, Array.of(6.07 + 2.73 * t, 0.20, t));
          this.halo(p, color, 0.31, LIGHT, phase, Array.of(6.07 + 2.73 * t, 0.20, t));
          this.points.push(
            ...p, ...color, 0.10, GLYPHS.indexOf("*"), TRAIL, phase,
            0, 1, 0, 6.01 + 2.73 * t, 0.23, t, ...ORIGIN
          );
        }
      }
    }

    topper() {
      const center = Array.of(0.0, 6.04, 0.0);
      const rim = Array.of();
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + (i * TAU) / 10;
        const r = i % 2 === 0 ? 0.405 : 0.174;
        rim.push(Array.of(r * Math.cos(a), r * Math.sin(a), 0));
      }
      const peak = Array.of(0, 0, 0.115);
      for (let i = 0; i < rim.length; i++) {
        const left = rim.at(i);
        const right = rim.at((i + 1) % rim.length);
        const color = i % 2 === 0 ? Array.of(1.0, 0.83, 0.47) : Array.of(0.82, 0.48, 0.18);
        for (let row = 1; row < 15; row++) {
          const u = row / 14;
          const steps = Math.max(2, Math.round(row * 0.62));
          for (let s = 0; s < steps; s++) {
            const v = s / (steps - 1);
            const p = Array.of(
              center.at(0) + (1 - u) * peak.at(0) + u * ((1 - v) * left.at(0) + v * right.at(0)),
              center.at(1) + (1 - u) * peak.at(1) + u * ((1 - v) * left.at(1) + v * right.at(1)),
              center.at(2) + (1 - u) * peak.at(2) + u * ((1 - v) * left.at(2) + v * right.at(2))
            );
            const seed = this.motionRng.next();
            const cue = Array.of(14.0 + 0.31 * u + 0.19 * seed, 0.85 + 0.06 * seed, seed);
            this.add(p, color, 0.084, "*+x7/", STAR, i, STILL, cue);
            if ((row === 4 || row === 9 || row === 13) && v === 0) {
              this.halo(p, GOLD, 0.37, STAR, i, cue);
            }
          }
        }
      }
      this.halo(center, GOLD, 1.34, STAR, 0, Array.of(15.0, 0.36, -1));
      this.halo(Array.of(center.at(0), center.at(1) + 0.397, center.at(2)), Array.of(1, 0.88, 0.6), 0.43, STAR, 1, Array.of(15.14, 0.25, -1));
    }

    gift(x, z, width, height, depth, yaw, paper, ribbon) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const start = 15.5;
      this.giftCount++;
      this.footprints.push(x, z, width / 2, depth / 2);
      const anchor = Array.of(x, 0, z);

      const place = (loc) => Array.of(x + c * loc.at(0) + s * loc.at(2), loc.at(1) + 0.018, z - s * loc.at(0) + c * loc.at(2));
      const sizes = Array.of(width, height, depth);
      const faces = Array.of(Array.of(0, -1), Array.of(0, 1), Array.of(1, 1), Array.of(2, -1), Array.of(2, 1));
      const shades = { 0: 0.69, 1: 1.14, 2: 0.92 };

      for (const f of faces) {
        const axis = f.at(0), sign = f.at(1);
        const axes = Array.of(0, 1, 2).filter(v => v !== axis);
        const a = axes.at(0), b = axes.at(1);
        const stepsA = 1 + Math.ceil(sizes.at(a) / 0.032);
        const stepsB = 1 + Math.ceil(sizes.at(b) / 0.038);
        for (let i = 0; i < stepsA; i++) {
          const u = -0.5 + i / Math.max(1, stepsA - 1);
          for (let j = 0; j < stepsB; j++) {
            const v = -0.5 + j / Math.max(1, stepsB - 1);
            const local = Array.of(0, 0, 0);
            local.splice(axis, 1, 0.5 * sign);
            local.splice(a, 1, u);
            local.splice(b, 1, v);
            const band = Math.abs(local.at(0)) < 0.092 || Math.abs(local.at(2)) < 0.092;
            const lid = local.at(1) > 0.32 && local.at(1) < 0.42;
            local.splice(1, 1, local.at(1) + 0.5);
            const shade = shades[axis];
            const boxCue = Array.of(start + 0.37 * local.at(1) + 0.09 * (u + 0.5), 0.38, yaw);
            const scaled = Array.of(local.at(0) * sizes.at(0), local.at(1) * sizes.at(1), local.at(2) * sizes.at(2));
            this.add(
              place(scaled),
              scaleVec(paper, (lid ? 0.6 : 1) * shade),
              0.075,
              band ? "|H=" : ((i + j) % 5 === 0 ? "x" : "#o:"),
              PARCEL, null, STILL, boxCue, anchor
            );
            if (band) {
              const along = Math.abs(local.at(0)) < 0.092 ? local.at(2) : local.at(0);
              const travel = axis === 1 ? (1.5 + along) / 3 : (along < 0 ? local.at(1) : 3 - local.at(1)) / 3;
              const outer = Array.of(scaled.at(0), scaled.at(1), scaled.at(2));
              outer.splice(axis, 1, outer.at(axis) + sign * 0.012);
              const len = this.points.length;
              const glyph = this.points.at(len - 12);
              const phase = this.points.at(len - 10);
              this.points.push(
                ...place(outer), ...scaleVec(ribbon, shade), 0.075, glyph,
                RIBBON, phase, 0, 1, 0, start + 0.79 + 0.55 * travel,
                0.29, yaw, ...anchor
              );
            }
          }
        }
      }
      for (const sign of Array.of(-1, 1)) {
        for (let k = 0; k < 30; k++) {
          const a = (k * TAU) / 29;
          const u = sign * width * 0.12 * (1 - Math.cos(a));
          const v = height + width * (0.09 * (1 - Math.cos(a)) + 0.065 * Math.sin(a));
          this.add(
            place(Array.of(u, v, 0.36 * u)), ribbon, 0.065, "o%&", BOW,
            null, STILL, Array.of(start + 1.66 + (0.20 * a) / TAU, 0.24, yaw), anchor
          );
        }
      }
    }

    winter() {
      this.gift(0.0, 2.15, 1.55, 0.95, 1.25, 0.0, scaleVec(RUBY, 0.83), GOLD);

      for (let i = 0; i < 4400; i++) {
        const x = this.rng.normal(0, 1.77);
        const z = this.rng.normal(0, 1.27);
        const falloff = Math.exp(-0.15 * (x * x + z * z));
        this.add(
          Array.of(x, -0.028 + this.rng.uniform(-0.015, 0.015), z),
          scaleVec(SILVER, this.rng.uniform(0.13, 0.55) * falloff),
          this.rng.uniform(0.043, 0.095), ".,:-`'", GROUND
        );
      }
      for (let i = 0; i < 1450; i++) {
        const p = Array.of(this.rng.uniform(-14, 14), this.rng.uniform(-2, 10), this.rng.uniform(-10, 5));
        this.add(p, scaleVec(SILVER, this.rng.uniform(0.24, 0.87)), this.rng.uniform(0.041, 0.12), ".*+'x", SNOW);
      }
    }

    sparks() {
      for (let i = 0; i < 136; i++) {
        const strand = i % 4;
        const seed = this.motionRng.next();
        const a = (strand * TAU) / 4 + 0.42 * seed;
        const r = 0.98 + 0.85 * seed;
        const p = Array.of(r * Math.cos(a), 0.27 + 0.65 * seed, r * Math.sin(a));
        const color = strand !== 2 ? GOLD : Array.of(0.42, 0.81, 0.53);
        const cue = Array.of(-0.10 + 1.02 * (i / 135), 1.02 + 0.21 * seed, seed);
        this.add(p, color, 0.10 + 0.055 * seed, "+*v1:x", SEED, null, STILL, cue);
        if (i % 8 === 0) this.halo(p, color, 0.31, SEED, 0, cue);
      }
      this.halo(ORIGIN, GOLD, 1.32, SEED, 0, Array.of(0.2, 1.65, -1));
      for (let i = 0; i < 38; i++) {
        const level = this.motionRng.uniform(0.1, 5.8);
        const a = i * 2.4;
        const r = this.motionRng.uniform(0.3, 0.8);
        const radius = 2.0 * (1 - level / 6) + r;
        const p = Array.of(radius * Math.cos(a), level, radius * Math.sin(a));
        this.add(p, GOLD, 0.088, ".*+:", EMBER, null, STILL, Array.of(15.6 + i * 0.025, 0.95, a));
      }
    }
  }

  function addMessageParticles(composition) {
    const W = 1200, H = 420;
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No se pudo crear el lienzo 2D para muestrear el título.');

    ctx.font = '96px PlaylistScript, cursive';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    const lines = Array.of('Feliz Navidad', 'Negristutis');
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines.at(i), W / 2, Math.floor(H * (0.39 + i * 0.22)));
    }

    const pixels = ctx.getImageData(0, 0, W, H).data;
    let minX = W, maxX = -1, minY = H, maxY = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (pixels[(y * W + x) * 4 + 3] <= 120) continue;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    if (maxX < minX || maxY < minY) {
      throw new Error('La fuente PlaylistScript no produjo píxeles para el título.');
    }

    const centerX = (minX + maxX) * 0.5;
    const centerY = (minY + maxY) * 0.5;
    const spanX = Math.max(1.0, maxX - minX);
    const spanY = Math.max(1.0, maxY - minY);
    const glyphs = '@#';
    const tint = Array.of(0.32, 0.72, 1.0);
    const particles = Array.of();

    for (let y = 0; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        let sampleX = x, sampleY = y, coverage = 0;
        for (let dy = 0; dy < 2 && y + dy < H; dy++) {
          for (let dx = 0; dx < 2 && x + dx < W; dx++) {
            const alpha = pixels[((y + dy) * W + x + dx) * 4 + 3];
            if (alpha > coverage) {
              sampleX = x + dx;
              sampleY = y + dy;
              coverage = alpha;
            }
          }
        }
        if (coverage <= 120) continue;
        const delay = composition.motionRng.uniform(0.05, 0.45);
        const seed = composition.motionRng.next();
        const glyph = glyphs.charAt(composition.rng.integers(glyphs.length));
        particles.push({
          nx: (sampleX - centerX) / spanX,
          ny: (sampleY - centerY) / spanY,
          delay,
          duration: 0.95,
          seed,
          glyph,
          color: tint
        });
      }
    }
    console.info('Partículas del título preparadas para banner-canvas:', particles.length);
    return particles;
  }

  const PROJECTION = [
    "uniform vec2 framing;",
    "uniform vec2 viewport;",
    "vec4 projectWorld(vec3 p) {",
    "  vec3 cam = p - vec3(0.0, framing.x, 0.0);",
    "  float depth = 14.0 - dot(cam.zy, vec2(0.9887711, 0.1494381));",
    "  float h = framing.y * max(3.86, 2.26 * viewport.y / viewport.x);",
    "  vec2 xy = vec2(cam.x, dot(cam.yz, vec2(0.9887711, -0.1494381)));",
    "  return vec4(xy * vec2(viewport.y / viewport.x, 1.0) * 14.0 / h,",
    "              depth * (141.0 / 139.0) - 280.0 / 139.0, depth);",
    "}"
  ].join("\n");

  const WOOD_VS = [
    "#version 300 es",
    "precision highp float;",
    PROJECTION,
    "in vec3 branch;",
    "in vec2 needleUV;",
    "in float light;",
    "in vec4 tree;",
    "in vec2 shape;",
    "out vec2 st;",
    "out vec3 surface;",
    "void main() {",
    "  float c = cos(shape.x), s = sin(shape.x);",
    "  vec2 radial = mat2(c, s, -s, c) * branch.xz * shape.y;",
    "  vec3 world = tree.xyz + tree.w * vec3(radial.x, branch.y, radial.y);",
    "  gl_Position = projectWorld(world);",
    "  st = needleUV;",
    "  surface = vec3(light, -world.z / 55.0, max(0.0, world.y) / 18.0);",
    "}"
  ].join("\n");

  const WOOD_FS = [
    "#version 300 es",
    "precision highp float;",
    "uniform sampler2D bough;",
    "in vec2 st;",
    "in vec3 surface;",
    "out vec4 frag;",
    "void main() {",
    "  vec2 spray = texture(bough, st).rg;",
    "  if (st.x >= 0.0 && spray.g < 0.27) discard;",
    "  float frost = st.x < 0.0 ? 0.0 : spray.r;",
    "  frag = vec4(clamp(surface.x * (0.14 + 1.18 * frost), 0.012, 1.0), surface.yz, 1.0);",
    "}"
  ].join("\n");

  const FULLSCREEN_VS = [
    "#version 300 es",
    "precision highp float;",
    "out vec2 uv;",
    "void main() {",
    "  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);",
    "  uv = corner * 2.0 - 1.0;",
    "  gl_Position = vec4(uv, 0.0, 1.0);",
    "}"
  ].join("\n");

  const LANDSCAPE_FS = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 uv;",
    "out vec4 frag;",
    "uniform vec2 viewport, framing;",
    "uniform float time;",
    "uniform bool forest;",
    "uniform sampler2D noiseMap, woodland, treeShade;",
    "uniform vec4 parcels;",
    "float starField(vec2 p) {",
    "  vec2 cell = floor(p);",
    "  vec3 random = textureLod(noiseMap, (cell + 0.5) / 256.0, 0.0).rgb;",
    "  float dist = length(fract(p) - mix(vec2(0.12), vec2(0.88), random.gb));",
    "  float core = 1.0 - smoothstep(0.014, 0.071, dist);",
    "  float twinkle = 0.76 + 0.24 * sin(time * (0.44 + random.b) + random.g * 79.0);",
    "  return core * smoothstep(0.51, 0.75, random.b) * twinkle;",
    "}",
    "float driftHeight(vec2 p) {",
    "  float grain = texture(noiseMap, p * vec2(0.055, 0.091)).r;",
    "  float ridges = sin(p.x * 0.89 + p.y * 0.42 + 4.0 * grain);",
    "  return smoothstep(1.7, 5.5, length(p)) * (0.07 + 0.17 * grain + 0.085 * ridges);",
    "}",
    "void main() {",
    "  float aspect = viewport.x / viewport.y;",
    "  vec2 q = uv * vec2(aspect, 1.0) * framing.y * max(3.86, 2.26 / aspect);",
    "  float opening = smoothstep(0.4, 6.0, time);",
    "  float festive = smoothstep(6.0, 9.0, time);",
    "  float crowned = smoothstep(15.15, 16.0, time);",
    "  float dusk = 0.18 + 0.82 * opening;",
    "  float pulse = smoothstep(15.32, 15.58, time) * (1.0 - smoothstep(15.58, 16.06, time));",
    "  vec3 eye = vec3(0.0, framing.x + 2.09213, 13.8428);",
    "  vec3 ray = vec3(q.x, 0.9887711 * q.y - 2.09213, -0.1494381 * q.y - 13.8428);",
    "  vec2 skyUV = ray.xy / (-ray.z);",
    "  vec2 moon = vec2(-min(0.173, 0.088 * aspect), 0.047);",
    "  vec2 off = skyUV - moon;",
    "  float radius = length(off);",
    "  vec3 noise = texture(noiseMap, skyUV * vec2(1.9, 5.1) + vec2(time * 0.00072, 0.21)).rgb;",
    "  float cloud = smoothstep(0.25, 0.79, noise.r * 0.74 + noise.g * 0.26);",
    "  float horizon = exp(-abs(skyUV.y + 0.022) * 6.8);",
    "  vec3 haze = vec3(0.115, 0.153, 0.219);",
    "  vec3 sky = mix(vec3(0.025, 0.041, 0.094), haze, horizon * 0.84);",
    "  sky += vec3(0.052, 0.029, 0.080) * cloud + vec3(0.010, 0.013, 0.019) * noise.g;",
    "  float halo = exp(-10.8 * radius);",
    "  sky += vec3(0.16, 0.21, 0.26) * halo * (0.69 + 0.31 * cloud);",
    "  float lunar = 1.0 - smoothstep(0.0040, 0.0076, radius);",
    "  float veil = texture(noiseMap, skyUV * vec2(8.0, 21.0) + vec2(0.0, time * 0.0013)).r;",
    "  sky += vec3(0.34, 0.37, 0.40) * lunar * (0.50 + 0.50 * veil);",
    "  sky += vec3(0.38, 0.45, 0.55) * starField(skyUV * 143.0) * (1.0 - 0.78 * cloud) * (1.0 - halo);",
    "  float beam = texture(noiseMap, vec2(off.x / (0.20 + max(0.0, -off.y)) * 1.8, 0.34)).g;",
    "  sky += vec3(0.023, 0.036, 0.052) * beam * halo * smoothstep(0.0, 0.11, -off.y);",
    "  vec3 color = sky;",
    "  float tGround = eye.y / max(0.003, -ray.y);",
    "  vec2 ground = eye.xz + ray.xz * tGround;",
    "  if (ray.y < 0.0 && tGround < 8.5) {",
    "    float elevation = driftHeight(ground);",
    "    tGround = (eye.y - elevation) / (-ray.y);",
    "    ground = eye.xz + ray.xz * tGround;",
    "    float range = length(ground);",
    "    float distant = smoothstep(8.0, 57.0, tGround * 14.0);",
    "    vec3 ice = texture(noiseMap, ground * vec2(0.083, 0.15)).rgb;",
    "    float ribs = sin(ground.x * 0.89 + ground.y * 0.42 + 4.0 * ice.r);",
    "    float wind = texture(noiseMap, ground * vec2(0.37, 1.15)).g;",
    "    float bank = (0.5 + 0.5 * ribs) * smoothstep(1.4, 5.5, range);",
    "    vec3 snow = mix(vec3(0.071, 0.111, 0.162), vec3(0.220, 0.293, 0.365),",
    "                    clamp(0.45 * ice.r + 0.34 * bank + 0.21 * wind, 0.0, 1.0));",
    "    snow += 0.018 * (ice.b - 0.5) * (1.0 - distant);",
    "    float crest = smoothstep(0.18, 0.73, bank) * smoothstep(0.3, 0.75, wind);",
    "    snow += vec3(0.028, 0.036, 0.043) * crest;",
    "    float well = exp(-0.54 * dot(ground, ground));",
    "    snow *= 1.0 - 0.54 * well;",
    "    if (forest) {",
    "      float shelter = texture(treeShade, (ground + vec2(55.0, 56.0)) / vec2(110.0, 64.0)).r;",
    "      snow *= 1.0 - 0.49 * shelter;",
    "    }",
    "    float reflected = exp(-0.25 * dot(ground, ground)) * (0.54 + 0.46 * ice.g);",
    "    float wave = pulse * exp(-1.5 * abs(range - (time - 15.35) * 5.5));",
    "    snow += vec3(0.230, 0.123, 0.043) * (reflected * (festive + 0.28 * crowned) + wave * 0.53);",
    "    if (range < 3.5 && time > 15.5) {",
    "      vec2 d = max(abs(ground - parcels.xy) - parcels.zw, vec2(0.0));",
    "      float contact = exp(-18.0 * dot(d, d));",
    "      snow *= 1.0 - 0.32 * contact * smoothstep(15.5, 16.25, time);",
    "    }",
    "    float mist = texture(noiseMap, ground * vec2(0.037, 0.082) + vec2(time * 0.0021, 0.0)).r;",
    "    snow = mix(snow, haze + 0.046 * mist, distant * 0.94);",
    "    color = mix(snow, sky, smoothstep(4.5, 8.5, tGround));",
    "  }",
    "  float solidZ = ray.y < 0.0 ? ground.y : -120.0;",
    "  if (forest) {",
    "    vec4 fir = texture(woodland, uv * 0.5 + 0.5);",
    "    if (fir.a > 0.005) {",
    "      vec3 data = fir.rgb / max(fir.a, 0.005);",
    "      float distance = data.g * 55.0, height = data.b * 18.0;",
    "      solidZ = mix(solidZ, -distance, fir.a);",
    "      vec2 fogUV = vec2(skyUV.x * (16.0 + distance), height);",
    "      float mist = texture(noiseMap, fogUV * vec2(0.057, 0.15) + vec2(time * 0.0027, distance * 0.023)).r;",
    "      float wisp = texture(noiseMap, fogUV * vec2(0.091, 0.31) - vec2(time * 0.0017, 0.0)).g;",
    "      float low = exp(-height * (0.43 + 0.21 * wisp)) * (0.30 + 0.70 * mist);",
    "      vec3 canopy = vec3(0.020, 0.044, 0.064) + vec3(0.27, 0.34, 0.39) * data.r;",
    "      float fog = clamp(0.025 + distance * 0.012 + low * 0.44, 0.0, 0.87);",
    "      vec3 fogLight = haze + vec3(0.055, 0.075, 0.09) * halo",
    "                    + vec3(0.091, 0.048, 0.017) * (festive * 0.42 + pulse) * exp(-abs(q.x) * 0.4);",
    "      color = mix(color, mix(canopy, fogLight, fog), fir.a);",
    "    }",
    "  }",
    "  if (forest) {",
    "    for (int i = 0; i < 2; i++) {",
    "      float bankZ = -10.0 - 16.0 * float(i);",
    "      float travel = (bankZ - eye.z) / ray.z;",
    "      vec3 hit = eye + ray * travel;",
    "      vec2 drift = vec2(0.0019 * time, 0.23 * float(i));",
    "      float ridges = texture(noiseMap, hit.xy * vec2(0.039, 0.18) + drift).r;",
    "      float altitude = hit.y - (0.81 + 1.20 * ridges);",
    "      float density = exp(-0.99 * altitude * altitude) * ridges * smoothstep(-2.0, 2.0, bankZ - solidZ);",
    "      vec3 mistColor = vec3(0.23, 0.276, 0.33) + halo * vec3(0.06, 0.07, 0.09)",
    "                     + vec3(0.11, 0.055, 0.019) * (0.35 * festive + pulse) * exp(-abs(hit.x) * 0.21);",
    "      color = mix(color, mistColor, 0.30 * density);",
    "    }",
    "  }",
    "  float vignette = 1.0 - 0.58 * smoothstep(0.40, 1.49, length(uv * vec2(0.91, 0.83)));",
    "  float kindle = smoothstep(0.12, 1.88, time) * (1.0 - smoothstep(2.08, 3.54, time));",
    "  vec2 foot = (q - vec2(0.0, -framing.x * 0.984)) * vec2(1.24, 4.63);",
    "  vec3 rootGlow = vec3(0.16, 0.076, 0.019) * kindle * exp(-dot(foot, foot));",
    "  frag = vec4(color * dusk * vignette + rootGlow, 1.0);",
    "}"
  ].join("\n");

  const MOTE_VS = [
    "#version 300 es",
    "precision highp float;",
    PROJECTION,
    "in vec4 mote;",
    "uniform float time;",
    "out float shine;",
    "out float focus;",
    "void main() {",
    "  float seed = mote.w;",
    "  vec3 p = mote.xyz;",
    "  p.x += 0.38 * sin(seed + time * 0.21);",
    "  p.y += 0.25 * sin(seed * 2.3 + time * 0.31);",
    "  gl_Position = projectWorld(p);",
    "  focus = clamp(abs(p.z) / 18.0, 0.0, 1.0);",
    "  gl_PointSize = clamp(viewport.y * (0.004 + 0.016 * focus) * (0.65 + 0.45 * sin(seed)), 2.0, 37.0);",
    "  shine = (0.38 + 0.35 * sin(seed + time * 0.68)) * smoothstep(8.1 + 2.0 * sin(seed), 12.8, time);",
    "}"
  ].join("\n");

  const MOTE_FS = [
    "#version 300 es",
    "precision highp float;",
    "in float shine, focus;",
    "out vec4 frag;",
    "void main() {",
    "  float r = length(gl_PointCoord * 2.0 - 1.0);",
    "  float disc = 1.0 - smoothstep(0.26, 1.0, r);",
    "  float core = exp(-r * r * mix(18.0, 4.0, focus));",
    "  frag = vec4(0.95, 0.66, 0.32, shine * (0.25 * disc + 0.37 * core) * max(0.0, 1.0 - r * r));",
    "}"
  ].join("\n");

  const BLIT_FS = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 uv;",
    "uniform sampler2D image;",
    "out vec4 frag;",
    "void main() { frag = texture(image, uv * 0.5 + 0.5); }"
  ].join("\n");

  const POINT_VS = [
    "#version 300 es",
    "precision highp float;",
    "precision highp int;",
    "uniform vec2 viewport;",
    "uniform vec2 framing;",
    "uniform float time;",
    "uniform float openTime;",
    "uniform int halos;",
    "in vec3 position;",
    "in vec3 pigment;",
    "in float size;",
    "in float glyph;",
    "in float material;",
    "in float phase;",
    "in vec3 normal;",
    "in vec3 cue;",
    "in vec3 anchor;",
    "flat out int letter;",
    "flat out int kind;",
    "out vec3 ink;",
    "out float opacity;",
    "const float pitch = 0.15;",
    "vec3 spin(vec3 p, float a) {",
    "  return vec3(cos(a) * p.x + sin(a) * p.z, p.y, -sin(a) * p.x + cos(a) * p.z);",
    "}",
    "const int GROUND = 0;",
    "const int NEEDLE = 1;",
    "const int METAL = 2;",
    "const int LIGHT = 3;",
    "const int STAR = 4;",
    "const int SNOW = 5;",
    "const int PARCEL = 6;",
    "const int TRUNK = 7;",
    "const int WIRE = 8;",
    "const int RIBBON = 9;",
    "const int BOW = 10;",
    "const int SEED = 11;",
    "const int EMBER = 12;",
    "const int GLINT = 13;",
    "const int TRAIL = 14;",
    "const int MESSAGE = 15;",
    "float smoother(float x) {",
    "  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);",
    "}",
    "vec3 bezier(vec3 a, vec3 b, vec3 c, vec3 d, float u) {",
    "  return mix(mix(mix(a, b, u), mix(b, c, u), u), mix(mix(b, c, u), mix(c, d, u), u), u);",
    "}",
    "void choreograph(inout vec3 p, inout float pointSize, out float accent) {",
    "  float age = time - cue.x;",
    "  float u = clamp(age / cue.y, 0.0, 1.0);",
    "  float e = smoother(u);",
    "  float seed = cue.z;",
    "  accent = 0.0;",
    "  if (kind == SEED) {",
    "    float release = 1.0 - smoothstep(2.0, 2.78, time);",
    "    if (seed < 0.0) {",
    "      opacity = 0.74 * e * release;",
    "    } else {",
    "      p = spin(p, 3.65 * e);",
    "      p.xz *= 1.0 - 0.98 * e;",
    "      p.y = mix(p.y, 0.12, e) + 0.39 * sin(3.14159 * u);",
    "      opacity = smoothstep(0.0, 0.24, u) * release * (1.0 - 0.8 * e);",
    "    }",
    "  } else if (kind == TRUNK && u < 1.0) {",
    "    p.y = mix(max(0.07, p.y - 0.80), p.y, e);",
    "    p.xz = spin(p, 2.1 * (1.0 - e)).xz;",
    "    opacity = smoothstep(0.0, 0.33, u);",
    "    accent = 0.40 * (1.0 - e);",
    "  } else if (kind == NEEDLE && u < 1.0) {",
    "    vec3 limb = p - anchor;",
    "    if (seed < 0.14) {",
    "      float a = phase + 1.9;",
    "      vec3 drift = vec3(cos(a), 0.0, sin(a));",
    "      vec3 source = p + drift * (0.62 + 0.78 * seed / 0.14) + vec3(0.0, 0.60, 0.0);",
    "      p = bezier(source, source + cross(drift, vec3(0.0, 0.52, 0.0)),",
    "                 p + 0.47 * drift - vec3(0.0, 0.22, 0.0), p, e);",
    "    } else {",
    "      float spring = sin(9.0 * u) * exp(-3.2 * u) * (1.0 - u);",
    "      p = anchor + spin(limb, 0.58 * (1.0 - e)) * (0.08 + 0.92 * e);",
    "      p.y += length(limb.xz) * (0.23 * sin(3.14159 * u) + 0.13 * spring);",
    "    }",
    "    pointSize *= mix(0.48, 1.0, e);",
    "    opacity = smoothstep(0.0, 0.28, u);",
    "    accent = 0.14 * (1.0 - e);",
    "  } else if (kind == WIRE || kind == LIGHT || kind == TRAIL) {",
    "    if (age < 0.56) {",
    "      vec3 radial = normalize(vec3(p.x, 0.0, p.z));",
    "      vec3 tangent = vec3(-radial.z, -0.12, radial.x);",
    "      p += (0.61 * tangent + 0.32 * radial) * (1.0 - e);",
    "      opacity = smoothstep(0.0, 0.37, u);",
    "      accent = 0.97 * (1.0 - smoothstep(0.18, 0.56, age));",
    "      if (kind == WIRE) pointSize *= 1.0 + 1.6 * accent;",
    "      if (kind == TRAIL) {",
    "        p += vec3(0.08 * cos(phase), 0.19, 0.08 * sin(phase)) * smoothstep(0.1, 0.55, age);",
    "        opacity *= (1.0 - smoothstep(0.18, 0.55, age));",
    "      }",
    "    }",
    "  } else if (kind == METAL || kind == GLINT) {",
    "    float landed = age - cue.y;",
    "    if (kind == GLINT) {",
    "      opacity = 0.62 * smoothstep(-0.09, 0.02, landed) * (1.0 - smoothstep(0.02, 0.31, landed));",
    "    } else {",
    "      float swing = 0.045 * sin(time * 1.72 + seed);",
    "      if (landed < 2.0) {",
    "        float t = max(0.0, landed);",
    "        swing += 0.27 * sin(10.0 * t) * exp(-3.6 * t);",
    "      }",
    "      vec3 local = p - anchor;",
    "      local.xy = mat2(cos(swing), sin(swing), -sin(swing), cos(swing)) * local.xy;",
    "      p = anchor + local;",
    "      if (u < 1.0) {",
    "        vec3 ray = vec3(cos(seed), 0.0, sin(seed));",
    "        vec3 across = vec3(-ray.z, 0.0, ray.x);",
    "        vec3 start = ray * (1.7 + 0.67 * cos(seed * 2.7)) + vec3(0.0, 0.57 + 0.88 * sin(seed * 2.3), 0.0);",
    "        p = anchor + local * mix(0.40, 1.0, e)",
    "            + bezier(start, start + across * 0.78 + vec3(0.0, 0.70, 0.0),",
    "                     across * (0.30 + 0.50 * sin(seed)) + vec3(0.0, 0.45, 0.0), vec3(0.0), e);",
    "        opacity = smoothstep(0.0, 0.25, u);",
    "      }",
    "    }",
    "  } else if (kind == PARCEL || kind == RIBBON || kind == BOW) {",
    "    vec3 local = p - anchor;",
    "    if (u < 1.0) {",
    "      p = anchor + spin(local, 0.51 * (1.0 - e)) * mix(1.34, 1.0, e);",
    "      p.y += (0.28 + 0.12 * sin(phase)) * (1.0 - e);",
    "      opacity = smoothstep(0.0, 0.40, u);",
    "    } else if (openTime < 0.0) {",
    "      float cycle = mod(time, 1.5);",
    "      float hop = smoothstep(0.0, 0.22, cycle) * (1.0 - smoothstep(0.22, 0.55, cycle));",
    "      float shake = sin(time * 45.0) * 0.065 * hop;",
    "      local.xy = mat2(cos(shake), sin(shake), -sin(shake), cos(shake)) * local.xy;",
    "      p = anchor + local + vec3(0.0, 0.20 * sin(hop * 3.14159), 0.0);",
    "    } else {",
    "      float openU = clamp((time - openTime) / 0.85, 0.0, 1.0);",
    "      float easeOpen = smoother(openU);",
    "      float side = (local.x < 0.0) ? -1.0 : 1.0;",
    "      if (kind == BOW) {",
    "        float untie = side * easeOpen * 1.4;",
    "        vec3 bowRel = local - vec3(0.0, 0.96, 0.0);",
    "        bowRel.xy = mat2(cos(untie), sin(untie), -sin(untie), cos(untie)) * bowRel.xy;",
    "        p = anchor + vec3(0.0, 0.96, 0.0) + bowRel",
    "            + vec3(side * 0.45 * easeOpen, 0.38 * sin(openU * 3.14159) + 0.12 * easeOpen, 0.08 * easeOpen);",
    "        accent = 0.65 * (1.0 - openU);",
    "        opacity *= 1.0 - smoothstep(0.45, 1.0, openU);",
    "      } else if (local.y > 0.76) {",
    "        vec3 hinge = vec3(side * 0.78, 0.78, 0.0);",
    "        vec3 rel = local - hinge;",
    "        float flap = side * easeOpen * 1.95;",
    "        rel.xy = mat2(cos(flap), sin(flap), -sin(flap), cos(flap)) * rel.xy;",
    "        p = anchor + hinge + rel + vec3(side * 0.08 * easeOpen, -0.05 * easeOpen, 0.0);",
    "      }",
    "    }",
    "  } else if (kind == STAR) {",
    "    if (seed < 0.0) {",
    "      opacity = e;",
    "    } else if (u < 1.0) {",
    "      float a = floor(phase / 2.0) * 1.25664 + 6.65 * e + 0.33 * seed;",
    "      float radius = (2.12 + 0.32 * seed) * pow(max(0.0, 1.0 - e), 0.64);",
    "      vec3 path = vec3(radius * cos(a), mix(0.52 + seed * 0.66, 6.04, e), radius * sin(a));",
    "      p = path + (p - vec3(0.0, 6.04, 0.0)) * e;",
    "      pointSize *= mix(1.66, 1.0, e);",
    "      opacity = smoothstep(0.0, 0.18, u) * mix(0.39 + 0.51 * seed, 1.0, e);",
    "      if (halos == 1) opacity *= 0.48 * (1.0 - e);",
    "    }",
    "    accent = 0.68 * exp(-20.0 * abs(time - 15.39));",
    "  } else if (kind == EMBER) {",
    "    float drift = time - 16.0;",
    "    p = spin(p, 0.19 * drift + 0.11 * sin(seed + drift * 0.51));",
    "    p.y += 0.20 * sin(seed + drift * 0.74);",
    "    opacity = e * (0.14 + 0.67 * pow(0.5 + 0.5 * sin(seed + drift * 0.97), 2.0));",
    "  }",
    "}",
    "void main() {",
    "  kind = int(material);",
    "  letter = int(glyph);",
    "  float angle = time * 0.095 - 1.20;",
    "  if (time < cue.x || (kind == SEED && time >= 2.78)",
    "      || (kind == STAR && halos == 1 && cue.z >= 0.0 && time >= cue.x + cue.y)",
    "      || (kind == TRAIL && time >= cue.x + 0.55)",
    "      || (kind == GLINT && (time < cue.x + cue.y - 0.09 || time >= cue.x + cue.y + 0.31))) {",
    "    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);",
    "    gl_PointSize = 1.0;",
    "    return;",
    "  }",
    "  vec3 p = position;",
    "  vec3 n = normalize(spin(normal, angle));",
    "  opacity = 1.0;",
    "  float pointSize = size;",
    "  float accent;",
    "  choreograph(p, pointSize, accent);",
    "  if (kind == SNOW) {",
    "    float speed = 0.24 + 0.16 * fract(phase * 2.71);",
    "    p.y = mod(p.y + 2.0 - time * speed, 12.0) - 2.0;",
    "    p.x += 0.34 * sin(time * 0.34 + phase + p.y * 0.3);",
    "    p.z += 0.19 * cos(time * 0.29 + phase);",
    "    opacity = smoothstep(-1.0, 0.05, p.y) * (1.0 - smoothstep(8.8, 10.0, p.y));",
    "    opacity *= smoothstep(1.48, 3.8, time) * (0.64 + 0.36 * smoothstep(15.32, 16.0, time));",
    "  } else if (kind == GROUND) {",
    "    opacity *= smoothstep(0.4, 3.0, time);",
    "  } else if (kind == STAR) {",
    "    p = spin(p, 0.44 * sin(angle));",
    "  } else if (kind == PARCEL || kind == RIBBON || kind == BOW) {",
    "  } else {",
    "    p = spin(p, angle);",
    "  }",
    "  vec3 camera = p - vec3(0.0, framing.x, 0.0);",
    "  float cs = cos(pitch), sn = sin(pitch);",
    "  float depth = 14.0 - (camera.z * cs + camera.y * sn);",
    "  float halfH = framing.y * max(3.86, 2.26 * viewport.y / viewport.x);",
    "  vec2 scale = vec2(viewport.y / viewport.x, 1.0) * 14.0 / halfH;",
    "  gl_Position = vec4(vec2(camera.x, camera.y * cs - camera.z * sn) * scale,",
    "                     depth * (41.0 / 39.0) - 80.0 / 39.0, depth);",
    "  gl_PointSize = max(1.0, pointSize * viewport.y * 7.0 / (halfH * depth));",
    "  vec3 key = normalize(vec3(-0.65, 0.81, 0.78));",
    "  float diffuse = max(0.0, dot(n, key));",
    "  ink = pigment;",
    "  if (kind == NEEDLE || kind == TRUNK) {",
    "    float rim = max(dot(n, normalize(vec3(0.64, 0.55, -0.65))), 0.0);",
    "    float shade = 0.43 + 0.80 * diffuse + 0.30 * rim;",
    "    float warmth = 0.5 + 0.5 * sin(6.7 * p.y + 2.1 * p.z + time * 0.73);",
    "    ink *= shade * mix(0.78, 1.06, smoothstep(-1.3, 1.0, p.z));",
    "    ink += vec3(0.085, 0.034, 0.004) * pow(warmth, 5.0) * diffuse;",
    "  } else if (kind == METAL) {",
    "    vec3 halfVector = normalize(key + normalize(vec3(0.0, 5.13, 13.84) - p));",
    "    float highlight = pow(max(dot(n, halfVector), 0.0), 22.0);",
    "    ink = pigment * (0.39 + 0.7 * diffuse) + highlight * vec3(1.0, 0.89, 0.71);",
    "  } else if (kind == LIGHT || kind == STAR) {",
    "    float flicker = 0.78 + 0.22 * sin(time * 1.83 + phase);",
    "    ink = pigment * (kind == LIGHT ? flicker : 1.0);",
    "    if (halos == 1) {",
    "      opacity *= flicker * (kind == LIGHT ? 0.19 + 0.78 * smoothstep(-0.2, 0.7, p.z) : 0.80);",
    "    }",
    "  } else if (kind == SNOW) {",
    "    opacity *= (0.40 + 0.59 * smoothstep(-8.0, 5.0, p.z)) * (0.81 + 0.19 * sin(phase + time));",
    "  } else if (kind == PARCEL || kind == RIBBON || kind == BOW || kind == WIRE) {",
    "    ink *= 0.86 + 0.14 * cos(angle - 0.3);",
    "  }",
    "  if (accent > 0.0) ink = mix(ink, vec3(1.0, 0.81, 0.42), accent);",
    "  if (time > 15.37 && time < 16.0 && (kind == NEEDLE || kind == METAL || kind == LIGHT)) {",
    "    float crest = 6.46 - 11.6 * (time - 15.37);",
    "    float wave = 1.0 - smoothstep(0.0, 0.75, abs(position.y - crest));",
    "    ink += vec3(0.36, 0.23, 0.075) * wave;",
    "  }",
    "}"
  ].join("\n");

  const POINT_FS = [
    "#version 300 es",
    "precision highp float;",
    "precision highp int;",
    "uniform sampler2D atlas;",
    "uniform int halos;",
    "flat in int letter;",
    "flat in int kind;",
    "in vec3 ink;",
    "in float opacity;",
    "out vec4 frag;",
    "void main() {",
    "  vec2 uv = gl_PointCoord;",
    "  if (halos == 1) {",
    "    vec2 d = uv * 2.0 - 1.0;",
    "    float r = length(d);",
    "    float a = exp(-3.9 * r) * max(0.0, 1.0 - r);",
    "    if (kind == 4) {",
    "      vec2 crossRay = abs(d);",
    "      a += 0.18 * exp(-38.0 * min(crossRay.x, crossRay.y)) * pow(max(1.0 - r, 0.0), 2.0);",
    "    }",
    "    frag = vec4(ink, a * opacity);",
    "  } else {",
    "    vec2 cell = vec2(float(letter % 16), float(letter / 16));",
    "    float coverage = texture(atlas, (cell + uv) / vec2(16.0, 6.0)).r;",
    "    if (coverage < 0.067 || opacity < 0.01) discard;",
    "    frag = vec4(ink, min(1.0, coverage * 1.27) * opacity);",
    "  }",
    "}"
  ].join("\n");

  class WinterForest {
    constructor(footprints) {
      const rng = new RNG(241219);
      this.spray = makeBoughTexture(rng);
      this.noise = makeNoiseTexture(rng);
      this.woodProg = createProgram(WOOD_VS, WOOD_FS);
      this.layers = Array.of();

      const shadows = new Float32Array(256 * 512);
      const rows = Array.of(
        Array.of(-43, 48, 47, 2.8, 8.3),
        Array.of(-26, 34, 36, 3.1, 7.3),
        Array.of(-14, 23, 28, 2.9, 6.9),
        Array.of(-6.8, 15, 17, 3.5, 6.7),
        Array.of(-2.4, 12, 9, 5.2, 8.8)
      );

      for (let row = 0; row < rows.length; row++) {
        const rInfo = rows.at(row);
        const z = rInfo.at(0), extent = rInfo.at(1), count = rInfo.at(2), low = rInfo.at(3), high = rInfo.at(4);
        const placements = Array.of();
        for (let i = 0; i < count; i++) {
          let x = -extent + (2 * extent * i) / Math.max(1, count - 1);
          x += rng.uniform(-0.54, 0.54);
          if ((row === 3 && Math.abs(x) < 3.15) || (row === 4 && Math.abs(x) < 5.8)) continue;
          let height = rng.uniform(low, high);
          height *= 0.78 + 0.22 * Math.min(1.0, Math.abs(x) / (extent * 0.52));
          const depth = z + rng.uniform(-1.7, 1.7);

          const invR2 = 1.0 / Math.pow(0.28 * height, 2);
          for (let zi = 0; zi < 256; zi++) {
            const wz = ((zi + 0.5) * 64) / 256 - 56;
            const dz2 = (wz - depth - 0.18) ** 2;
            for (let xi = 0; xi < 512; xi++) {
              const wx = ((xi + 0.5) * 110) / 512 - 55;
              const dist2 = ((wx - x - 0.23) ** 2 + dz2) * invR2;
              shadows.set(Array.of(shadows.at(zi * 512 + xi) + Math.exp(-dist2 * 1.6)), zi * 512 + xi);
            }
          }
          placements.push(x, -0.07, depth, height, rng.uniform(0, TAU), rng.uniform(0.71, 1.21));
        }

        const mesh = spruceMesh(rng, 9 + row * 2);
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);

        const geomBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, geomBuf);
        gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);

        const stride = 6 * 4;
        const locBranch = gl.getAttribLocation(this.woodProg, 'branch');
        gl.enableVertexAttribArray(locBranch);
        gl.vertexAttribPointer(locBranch, 3, gl.FLOAT, false, stride, 0);

        const locUV = gl.getAttribLocation(this.woodProg, 'needleUV');
        gl.enableVertexAttribArray(locUV);
        gl.vertexAttribPointer(locUV, 2, gl.FLOAT, false, stride, 3 * 4);

        const locLight = gl.getAttribLocation(this.woodProg, 'light');
        gl.enableVertexAttribArray(locLight);
        gl.vertexAttribPointer(locLight, 1, gl.FLOAT, false, stride, 5 * 4);

        const instBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(placements), gl.STATIC_DRAW);

        const instStride = 6 * 4;
        const locTree = gl.getAttribLocation(this.woodProg, 'tree');
        gl.enableVertexAttribArray(locTree);
        gl.vertexAttribPointer(locTree, 4, gl.FLOAT, false, instStride, 0);
        gl.vertexAttribDivisor(locTree, 1);

        const locShape = gl.getAttribLocation(this.woodProg, 'shape');
        gl.enableVertexAttribArray(locShape);
        gl.vertexAttribPointer(locShape, 2, gl.FLOAT, false, instStride, 4 * 4);
        gl.vertexAttribDivisor(locShape, 1);

        gl.bindVertexArray(null);
        this.layers.push({ vao, vertexCount: mesh.length / 6, instanceCount: placements.length / 6 });
      }

      const shadeBytes = new Uint8Array(512 * 256);
      for (let i = 0; i < shadeBytes.length; i++) {
        shadeBytes.set(Array.of(Math.round(255 * Math.min(1, shadows.at(i)))), i);
      }
      this.shadows = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.shadows);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 512, 256, 0, gl.RED, gl.UNSIGNED_BYTE, shadeBytes);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.landProg = createProgram(FULLSCREEN_VS, LANDSCAPE_FS);
      gl.useProgram(this.landProg);
      gl.uniform1i(gl.getUniformLocation(this.landProg, 'noiseMap'), 0);
      gl.uniform1i(gl.getUniformLocation(this.landProg, 'woodland'), 1);
      gl.uniform1i(gl.getUniformLocation(this.landProg, 'treeShade'), 2);
      gl.uniform4f(
        gl.getUniformLocation(this.landProg, 'parcels'),
        footprints.at(0), footprints.at(1), footprints.at(2), footprints.at(3)
      );

      this.emptyVao = gl.createVertexArray();

      const dust = Array.of();
      for (let i = 0; i < 90; i++) {
        const x = rng.uniform(-16, 16);
        const y = rng.uniform(0.12, 5.6);
        const z = rng.uniform(-26, 1.2);
        if (Math.abs(x) > 1.75 || z < -8) {
          dust.push(x, y, z, rng.uniform(0, TAU));
        }
      }
      this.moteProg = createProgram(MOTE_VS, MOTE_FS);
      this.moteVao = gl.createVertexArray();
      gl.bindVertexArray(this.moteVao);
      const moteBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, moteBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dust), gl.STATIC_DRAW);
      const locMote = gl.getAttribLocation(this.moteProg, 'mote');
      gl.enableVertexAttribArray(locMote);
      gl.vertexAttribPointer(locMote, 4, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      this.moteCount = dust.length / 4;

      this.blitProg = createProgram(FULLSCREEN_VS, BLIT_FS);
      gl.useProgram(this.blitProg);
      gl.uniform1i(gl.getUniformLocation(this.blitProg, 'image'), 0);

      this.size = null;
      this.cachedCamera = '';
      this.groveFbo = null;
      this.sceneFbo = null;
      this.canopyTex = null;
      this.colorTex = null;
      this.depthRb = null;
    }

    resize(w, h) {
      const scale = Math.min(0.75, Math.sqrt(236000 / (w * h)), 1152 / Math.max(w, h));
      const sw = Math.max(1, Math.round(w * scale));
      const sh = Math.max(1, Math.round(h * scale));
      if (this.size && this.size.at(0) === sw && this.size.at(1) === sh) return;

      if (this.groveFbo) gl.deleteFramebuffer(this.groveFbo);
      if (this.sceneFbo) gl.deleteFramebuffer(this.sceneFbo);
      if (this.canopyTex) gl.deleteTexture(this.canopyTex);
      if (this.colorTex) gl.deleteTexture(this.colorTex);
      if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);

      this.size = Array.of(sw, sh);
      this.cachedCamera = '';

      this.canopyTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.colorTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      this.depthRb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, sw, sh);

      this.groveFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.groveFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.canopyTex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);

      this.sceneFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    draw(w, h, time, framing, destViewport) {
      this.resize(w, h);
      const camKey = w + "," + h + "," + framing.at(0) + "," + framing.at(1);
      if (this.cachedCamera !== camKey) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.groveFbo);
        gl.viewport(0, 0, this.size.at(0), this.size.at(1));
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);

        gl.useProgram(this.woodProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.spray);
        gl.uniform1i(gl.getUniformLocation(this.woodProg, 'bough'), 0);
        gl.uniform2f(gl.getUniformLocation(this.woodProg, 'framing'), framing.at(0), framing.at(1));
        gl.uniform2f(gl.getUniformLocation(this.woodProg, 'viewport'), w, h);

        for (const layer of this.layers) {
          gl.bindVertexArray(layer.vao);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, layer.vertexCount, layer.instanceCount);
        }
        this.cachedCamera = camKey;
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.viewport(0, 0, this.size.at(0), this.size.at(1));
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);

      gl.useProgram(this.landProg);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.noise);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.canopyTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shadows);
      gl.uniform2f(gl.getUniformLocation(this.landProg, 'viewport'), w, h);
      gl.uniform2f(gl.getUniformLocation(this.landProg, 'framing'), framing.at(0), framing.at(1));
      gl.uniform1f(gl.getUniformLocation(this.landProg, 'time'), time);
      gl.uniform1i(gl.getUniformLocation(this.landProg, 'forest'), 1);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(this.moteProg);
      gl.uniform2f(gl.getUniformLocation(this.moteProg, 'viewport'), this.size.at(0), this.size.at(1));
      gl.uniform2f(gl.getUniformLocation(this.moteProg, 'framing'), framing.at(0), framing.at(1));
      gl.uniform1f(gl.getUniformLocation(this.moteProg, 'time'), time);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.bindVertexArray(this.moteVao);
      gl.drawArrays(gl.POINTS, 0, this.moteCount);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(...destViewport);
      gl.disable(gl.BLEND);
      gl.useProgram(this.blitProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  const scene = new Composition();
  scene.fir();
  scene.garland();
  scene.topper();
  scene.winter();
  scene.sparks();
  const bannerParticles = addMessageParticles(scene);

  const bannerCanvas = document.getElementById('banner-canvas');
  const bannerCtx = bannerCanvas ? bannerCanvas.getContext('2d') : null;

  const environment = new WinterForest(scene.footprints);
  const atlasTex = makeAtlas();
  const pointProg = createProgram(POINT_VS, POINT_FS);
  gl.useProgram(pointProg);
  gl.uniform1i(gl.getUniformLocation(pointProg, 'atlas'), 0);

  function buildPointCloud(dataArray) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dataArray), gl.STATIC_DRAW);
    const stride = 19 * 4;
    const attribs = Array.of(
      Array.of('position', 3, 0),
      Array.of('pigment', 3, 3),
      Array.of('size', 1, 6),
      Array.of('glyph', 1, 7),
      Array.of('material', 1, 8),
      Array.of('phase', 1, 9),
      Array.of('normal', 3, 10),
      Array.of('cue', 3, 13),
      Array.of('anchor', 3, 16)
    );
    for (const attr of attribs) {
      const loc = gl.getAttribLocation(pointProg, attr.at(0));
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, attr.at(1), gl.FLOAT, false, stride, attr.at(2) * 4);
    }
    gl.bindVertexArray(null);
    return { vao, count: dataArray.length / 19 };
  }

  const clouds = Array.of(buildPointCloud(scene.points), buildPointCloud(scene.halos));
  let paused = false;
  let elapsed = 0.0;
  let openTime = -1.0;
  let scrollTriggered = false;
  let timers = Array.of();
  let previous = performance.now() * 0.001;
  const scrollOverlay = document.getElementById('scroll-overlay');
  const parchment = document.getElementById('parchment');
  const photoModal = document.getElementById('photo-modal');
  const btnPlay = document.getElementById('btn-play');
  const btnRestart = document.getElementById('btn-restart');
  let letterReady = false;

  function clearTimers() {
    for (const id of timers) clearTimeout(id);
    timers = Array.of();
  }

  function triggerGiftOpen() {
    startMusic();
    if (openTime >= 0.0 || elapsed < 15.8) return;
    openTime = elapsed;

    timers.push(setTimeout(() => {
      scrollOverlay.classList.remove('hidden');
      parchment.classList.add('appear');
    }, 1400));

    timers.push(setTimeout(() => {
      parchment.classList.add('untie');
    }, 2200));

    timers.push(setTimeout(() => {
      parchment.classList.add('unrolled');
      scrollOverlay.classList.add('scroll-open');
    }, 2700));

    timers.push(setTimeout(() => {
      letterReady = true;
    }, 4200));
  }

  function restartAll() {
    clearTimers();
    elapsed = 0.0;
    openTime = -1.0;
    scrollTriggered = false;
    letterReady = false;
    paused = false;
    btnPlay.textContent = '⏸ Pausar';
    scrollOverlay.classList.add('hidden');
    scrollOverlay.classList.remove('scroll-open');
    parchment.classList.remove('appear', 'untie', 'unrolled');
    if (bannerCtx && bannerCanvas) {
      bannerCtx.clearRect(0, 0, bannerCanvas.width, bannerCanvas.height);
    }
    previous = performance.now() * 0.001;
  }

  btnPlay.onclick = (e) => {
    e.stopPropagation();
    startMusic();
    const now = performance.now() * 0.001;
    if (!paused) elapsed += now - previous;
    previous = now;
    paused = !paused;
    btnPlay.textContent = paused ? '▶ Reanudar' : '⏸ Pausar';
  };

  btnRestart.onclick = (e) => {
    e.stopPropagation();
    startMusic();
    restartAll();
  };

  window.addEventListener('pointerdown', (e) => {
    startMusic();
    if (e.target.closest('#mini-controls') || e.target.closest('.polaroid') || !photoModal.classList.contains('hidden')) {
      return;
    }
    if (openTime < 0.0) {
      triggerGiftOpen();
    } else if (letterReady) {
      scrollOverlay.classList.toggle('hidden');
    }
  });

  function drawBannerParticles(nowSec) {
    if (!bannerCtx || !bannerCanvas) return;
    const w = bannerCanvas.width;
    const h = bannerCanvas.height;
    bannerCtx.clearRect(0, 0, w, h);

    if (openTime < 0.0 || !bannerParticles.length) return;

    const spanW = w * 0.88;
    const spanH = h * 0.74;
    const cx = w * 0.5;
    const cy = h * 0.52;

    bannerCtx.save();
    bannerCtx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < bannerParticles.length; i++) {
      const pt = bannerParticles.at(i);
      const startAt = openTime + 1.4 + pt.delay;
      if (nowSec < startAt) continue;

      const u = Math.max(0, Math.min(1, (nowSec - startAt) / pt.duration));
      const e = smootherstep(0, 1, u);
      const alpha = smootherstep(0, 0.25, u);
      if (alpha <= 0.01) continue;

      const targetX = cx + pt.nx * spanW;
      const targetY = cy + pt.ny * spanH;

      const swirlX = Math.sin(pt.seed * TAU + u * 4.0) * (1 - e) * 56;
      const swirlY = Math.sin(u * Math.PI) * 28 + (1 - e) * 24;
      const floatY = Math.sin(nowSec * 2.1 + pt.seed * TAU) * 2.2 * e;

      const px = cx + (targetX - cx) * e + swirlX;
      const py = cy + (targetY - cy) * e + swirlY + floatY;

      const r = Math.round(pt.color.at(0) * 255);
      const g = Math.round(pt.color.at(1) * 255);
      const b = Math.round(pt.color.at(2) * 255);

      // Núcleo de partícula (grano nítido tipo el enjambre anterior)
      const rad = 1.6 + (pt.seed % 0.9);
      bannerCtx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.92).toFixed(3)})`;
      bannerCtx.beginPath();
      bannerCtx.arc(px, py, rad, 0, TAU);
      bannerCtx.fill();

      // Halo suave en 1 de cada 4 partículas para no saturar
      if ((i & 3) === 0) {
        bannerCtx.fillStyle = `rgba(140, 215, 255, ${(alpha * 0.22).toFixed(3)})`;
        bannerCtx.beginPath();
        bannerCtx.arc(px, py, rad * 2.6, 0, TAU);
        bannerCtx.fill();
      }
    }

    bannerCtx.restore();
  }

  function render(nowMs) {
    const now = nowMs * 0.001;
    if (!paused) elapsed += now - previous;
    previous = now;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.floor(window.innerWidth * dpr);
    const height = Math.floor(window.innerHeight * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const destViewport = Array.of(0, 0, width, height);
    gl.viewport(...destViewport);
    let pullback = Math.min(1.0, Math.max(0.0, (elapsed - 0.8) / 5.2));
    pullback = pullback ** 3 * (10.0 + pullback * (6.0 * pullback - 15.0));
    const framing = Array.of(1.62 + 1.12 * pullback, 0.79 + 0.21 * pullback);
    environment.draw(width, height, elapsed, framing, destViewport);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(pointProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.uniform2f(gl.getUniformLocation(pointProg, 'framing'), framing.at(0), framing.at(1));
    gl.uniform2f(gl.getUniformLocation(pointProg, 'viewport'), width, height);
    gl.uniform1f(gl.getUniformLocation(pointProg, 'time'), elapsed);
    gl.uniform1f(gl.getUniformLocation(pointProg, 'openTime'), openTime);
    gl.uniform1i(gl.getUniformLocation(pointProg, 'halos'), 0);
    gl.bindVertexArray(clouds.at(0).vao);
    gl.drawArrays(gl.POINTS, 0, clouds.at(0).count);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.uniform1i(gl.getUniformLocation(pointProg, 'halos'), 1);
    gl.bindVertexArray(clouds.at(1).vao);
    gl.drawArrays(gl.POINTS, 0, clouds.at(1).count);
    gl.depthFunc(gl.LESS);
    gl.depthMask(true);

    drawBannerParticles(elapsed);

    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
})();
