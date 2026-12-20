/*
 * Título de partículas optimizado para Negra-Navidad.
 * Mantiene el procedimiento de christmas_tree.py:
 * fuente manuscrita -> máscara de píxeles -> partículas -> reunión.
 *
 * Mejoras de rendimiento:
 * - Pre-renderiza @ y # en pequeños sprites (evita fillText por partícula).
 * - Limita la cantidad total de partículas.
 * - Dibuja a 24 FPS solo durante la formación.
 * - Deja el título como imagen estática al terminar (cero trabajo continuo).
 * - Cancela correctamente la animación al ocultarse el pergamino.
 * Cargar este archivo después de app.js.
 */
(() => {
  'use strict';

  const banner = document.getElementById('banner-canvas');
  const overlay = document.getElementById('scroll-overlay');
  if (!banner || !overlay) return;

  const ctx = banner.getContext('2d');
  if (!ctx) return;

  const W = banner.width;
  const H = banner.height;
  const source = document.createElement('canvas');
  source.width = W;
  source.height = H;
  const sourceCtx = source.getContext('2d', { willReadFrequently: true });
  if (!sourceCtx) return;

  const TAU = Math.PI * 2;
  const FONT = 'PlaylistScript, cursive';
  const MAX_PARTICLES = 1800;
  const SAMPLE_STEP = 4.0;
  const DURATION = 950;
  const FRAME_INTERVAL = 1000 / 24;
  const PALETTE = [
    '#3288d5',
    '#43a5ed',
    '#5bbaff',
    '#91d5ff'
  ];
  const particles = [];
  const sprites = [];

  let animationFrame = 0;
  let running = false;
  let previousFrame = 0;
  let startedAt = 0;
  let particleScale = 1;
  let runToken = 0;
  let completed = false;
  let visible = !overlay.classList.contains('hidden');
  let seedState = 161225;

  function random() {
    seedState = (seedState + 0x6D2B79F5) >>> 0;
    let t = seedState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Misma curva suave usada por el shader de la versión Python.
  function smoother(x) {
    return x * x * x * (x * (x * 6 - 15) + 10);
  }

  // Los caracteres se dibujan una sola vez y luego se reutilizan como imágenes.
  function createSprites() {
    sprites.length = 0;
    const glyphs = ['@', '#'];
    const size = 16;

    for (const color of PALETTE) {
      for (const glyph of glyphs) {
        const sprite = document.createElement('canvas');
        sprite.width = size;
        sprite.height = size;
        const spriteCtx = sprite.getContext('2d');
        if (!spriteCtx) continue;

        spriteCtx.clearRect(0, 0, size, size);
        spriteCtx.textAlign = 'center';
        spriteCtx.textBaseline = 'middle';
        spriteCtx.font = 'bold 11px Consolas, "DejaVu Sans Mono", monospace';
        spriteCtx.fillStyle = color;
        spriteCtx.shadowColor = color;
        spriteCtx.shadowBlur = 2.2;
        spriteCtx.fillText(glyph, size / 2, size / 2 + 0.2);
        sprites.push(sprite);
      }
    }
  }

  function buildParticles() {
    particles.length = 0;
    sourceCtx.clearRect(0, 0, W, H);
    sourceCtx.textAlign = 'center';
    sourceCtx.textBaseline = 'middle';
    sourceCtx.fillStyle = '#fff';

    const lines = ['Feliz Navidad', 'Negristutis'];
    let fontSize = 96;
    sourceCtx.font = `${fontSize}px ${FONT}`;
    const widest = Math.max(...lines.map(line => sourceCtx.measureText(line).width));
    const desiredWidth = W * 0.91;
    if (widest > 0) fontSize = clamp(fontSize * desiredWidth / widest, 76, 142);
    sourceCtx.font = `${fontSize}px ${FONT}`;

    sourceCtx.fillText(lines[0], W / 2, H * 0.30);
    sourceCtx.fillText(lines[1], W / 2, H * 0.72);

    const pixels = sourceCtx.getImageData(0, 0, W, H).data;
    const sampled = [];

    // Primera pasada ligera: recoge posiciones sin crear objetos todavía.
    for (let y = 0; y < H; y += SAMPLE_STEP) {
      for (let x = 0; x < W; x += SAMPLE_STEP) {
        const pixel = (y * W + x) * 4;
        if (pixels[pixel + 3] > 120) sampled.push([x, y]);
      }
    }

    // Límite adaptativo para que pantallas grandes no creen miles de objetos extra.
    const stride = Math.max(1, Math.ceil(sampled.length / MAX_PARTICLES));
    const selectedCount = Math.ceil(sampled.length / stride);
    const centerX = W / 2;
    const centerY = H * 0.51;
    particleScale = (W * 0.91) / 3.0;

    for (let i = 0; i < sampled.length; i += stride) {
      const [x, y] = sampled[i];
      const angle = random() * TAU;
      const spreadX = 18 + random() * 52;
      const spreadY = 10 + random() * 30;

      particles.push({
        x,
        y,
        startX: centerX + Math.cos(angle) * spreadX,
        startY: centerY + Math.sin(angle) * spreadY,
        delay: 50 + random() * 400,
        seed: random(),
        size: 4.2 + random() * 1.8,
        sprite: Math.floor(random() * sprites.length),
        phase: random() * TAU
      });
    }

    return Math.min(MAX_PARTICLES, selectedCount);
  }

  function drawFrame(now) {
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;

    const elapsed = now - startedAt;
    const shimmer = Math.sin(elapsed * 0.0021);

    for (const particle of particles) {
      const age = elapsed - particle.delay;
      if (age < 0) continue;

      const progress = clamp(age / DURATION, 0, 1);
      const eased = smoother(progress);
      const swirlFade = 1 - eased;
      const swirlX = 0.35 * Math.sin(particle.seed * TAU + progress * 4) * particleScale * swirlFade;
      const arcY = 0.25 * Math.sin(Math.PI * progress) * particleScale;
      const tinyDrift = Math.sin(shimmer + particle.phase) * 0.45 * eased;
      const x = particle.startX + (particle.x - particle.startX) * eased + swirlX + tinyDrift;
      const y = particle.startY + (particle.y - particle.startY) * eased - arcY
        + 0.20 * Math.sin(particle.seed * TAU + progress * 4.5) * particleScale * swirlFade;

      const appear = clamp(progress / 0.25, 0, 1);
      ctx.globalAlpha = appear * (0.91 + 0.09 * Math.sin(elapsed * 0.002 + particle.phase));
      const sprite = sprites[particle.sprite];
      const drawSize = particle.size;
      ctx.drawImage(sprite, x - drawSize / 2, y - drawSize / 2, drawSize, drawSize);
    }

    ctx.globalAlpha = 1;
  }

  function stopReveal(clear = true) {
    runToken++;
    running = false;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
    if (clear) {
      ctx.clearRect(0, 0, W, H);
      completed = false;
    }
  }

  function frame(now, token, finishAt) {
    if (!running || token !== runToken || overlay.classList.contains('hidden')) {
      running = false;
      return;
    }

    if (now - previousFrame >= FRAME_INTERVAL) {
      drawFrame(now);
      previousFrame = now;
    }

    // Dibuja el último fotograma y se detiene: el título queda estático en el canvas.
    if (now - startedAt >= finishAt) {
      drawFrame(startedAt + finishAt);
      running = false;
      completed = true;
      animationFrame = 0;
      return;
    }

    animationFrame = requestAnimationFrame(next => frame(next, token, finishAt));
  }

  async function startReveal() {
    if (running || completed) return;

    const token = ++runToken;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;

    if (document.fonts && document.fonts.load) {
      try {
        await document.fonts.load(`96px ${FONT}`);
      } catch (_) {
        // Se conserva la fuente cursiva de respaldo definida en CSS.
      }
    }

    // Evita que una carga de fuente pendiente reactive una escena que ya se ocultó.
    if (token !== runToken || overlay.classList.contains('hidden')) return;

    createSprites();
    buildParticles();
    startedAt = performance.now();
    previousFrame = 0;
    running = true;

    const maxDelay = 450;
    const finishAt = maxDelay + DURATION + 50;
    animationFrame = requestAnimationFrame(now => frame(now, token, finishAt));
  }

  function onVisibilityChange() {
    if (document.hidden && running) {
      // Pausa la formación si la pestaña deja de estar visible.
      running = false;
      runToken++;
      if (animationFrame) cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    } else if (!document.hidden && !completed && !overlay.classList.contains('hidden')) {
      // Retoma desde el inicio, sin dejar una animación parcialmente congelada.
      startReveal();
    }
  }

  const observer = new MutationObserver(() => {
    const isVisible = !overlay.classList.contains('hidden');
    if (isVisible && !visible) {
      startReveal();
    } else if (!isVisible && visible) {
      stopReveal(true);
    }
    visible = isVisible;
  });

  observer.observe(overlay, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', onVisibilityChange);

  if (visible) startReveal();
})();
