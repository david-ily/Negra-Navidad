/*
 * Título de partículas para Negra-Navidad.
 * Reproduce el procedimiento de christmas_tree.py:
 * fuente manuscrita -> máscara de píxeles -> partículas -> animación de reunión.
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

  const TAU = Math.PI * 2;
  const FONT = 'PlaylistScript, cursive';
  const BLUE = [82, 184, 255]; // RGB equivalente al color del título Python.
  const SAMPLE_STEP = 2.55;
  const DURATION = 950;
  const particles = [];

  let animationFrame = 0;
  let running = false;
  let previousFrame = 0;
  let visible = !overlay.classList.contains('hidden');
  let seedState = 161225;

  function random() {
    // Generador determinista para que el patrón no cambie en cada fotograma.
    seedState = (seedState + 0x6D2B79F5) >>> 0;
    let t = seedState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Misma curva suave usada en el shader de Python.
  function smoother(x) {
    return x * x * x * (x * (x * 6 - 15) + 10);
  }

  function buildParticles() {
    particles.length = 0;
    sourceCtx.clearRect(0, 0, W, H);
    sourceCtx.textAlign = 'center';
    sourceCtx.textBaseline = 'middle';
    sourceCtx.fillStyle = '#fff';

    // Ajusta la fuente al ancho disponible, manteniendo la tipografía del proyecto.
    let fontSize = 96;
    sourceCtx.font = `${fontSize}px ${FONT}`;
    const lines = ['Feliz Navidad', 'Negristutis'];
    const widest = Math.max(...lines.map(line => sourceCtx.measureText(line).width));
    const desiredWidth = W * 0.91;
    if (widest > 0) {
      fontSize = clamp(fontSize * desiredWidth / widest, 76, 142);
    }
    sourceCtx.font = `${fontSize}px ${FONT}`;

    // La composición conserva las dos líneas y su separación del banner web.
    sourceCtx.fillText(lines[0], W / 2, H * 0.30);
    sourceCtx.fillText(lines[1], W / 2, H * 0.72);

    // Igual que np.where(arr > 120): solo se toman píxeles pertenecientes al trazo.
    const pixels = sourceCtx.getImageData(0, 0, W, H).data;
    const centerX = W / 2;
    const centerY = H * 0.51;
    const scale = desiredWidth / 3.0; // Aproxima las 3 unidades de ancho usadas en la composición Python.

    for (let y = 0; y < H; y += SAMPLE_STEP) {
      for (let x = 0; x < W; x += SAMPLE_STEP) {
        const pixel = (Math.floor(y) * W + Math.floor(x)) * 4;
        const alpha = pixels[pixel + 3];
        if (alpha <= 120) continue;

        const angle = random() * TAU;
        const spreadX = 18 + random() * 52;
        const spreadY = 10 + random() * 30;
        const brightness = 0.76 + random() * 0.24;

        particles.push({
          x,
          y,
          startX: centerX + Math.cos(angle) * spreadX,
          startY: centerY + Math.sin(angle) * spreadY,
          delay: 50 + random() * 400,
          seed: random(),
          size: 4.2 + random() * 1.8,
          glyph: random() < 0.5 ? '@' : '#',
          brightness,
          phase: random() * TAU,
          // Variación leve alrededor del azul original de Python.
          color: `rgb(${Math.round(BLUE[0] * brightness)}, ${Math.round(BLUE[1] * brightness)}, ${Math.round(BLUE[2] * brightness)})`
        });
      }
    }

    return scale;
  }

  function drawFrame(now, scale) {
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Agrupa por tamaño para reducir cambios de estado del Canvas.
    ctx.font = '5px Consolas, "DejaVu Sans Mono", monospace';

    const elapsed = now - startedAt;
    for (const particle of particles) {
      const age = elapsed - particle.delay;
      if (age < 0) continue;

      const progress = clamp(age / DURATION, 0, 1);
      const eased = smoother(progress);
      const swirlFade = 1 - eased;

      // En Python las partículas parten de un ancla común y se acomodan en su píxel.
      const swirlX = 0.35 * Math.sin(particle.seed * TAU + progress * 4) * scale * swirlFade;
      const arcY = 0.25 * Math.sin(Math.PI * progress) * scale;
      const tinyDrift = Math.sin(elapsed * 0.0021 + particle.phase) * 0.65;
      const x = particle.startX + (particle.x - particle.startX) * eased + swirlX + tinyDrift;
      const y = particle.startY + (particle.y - particle.startY) * eased - arcY
        + 0.20 * Math.sin(particle.seed * TAU + progress * 4.5) * scale * swirlFade;

      const appear = clamp(progress / 0.25, 0, 1);
      const twinkle = 0.86 + 0.14 * Math.sin(elapsed * 0.002 + particle.phase);
      ctx.globalAlpha = appear * twinkle;
      ctx.fillStyle = particle.color;
      ctx.font = `${particle.size}px Consolas, "DejaVu Sans Mono", monospace`;
      ctx.fillText(particle.glyph, x, y);
    }

    ctx.globalAlpha = 1;
  }

  let startedAt = 0;
  let particleScale = 1;

  function frame(now) {
    if (!running || overlay.classList.contains('hidden')) {
      running = false;
      return;
    }

    // Limita el trabajo a unos 30 FPS; mantiene fluidez sin exigir demasiado al móvil.
    if (now - previousFrame >= 30) {
      drawFrame(now, particleScale);
      previousFrame = now;
    }
    animationFrame = requestAnimationFrame(frame);
  }

  async function startReveal() {
    if (running) cancelAnimationFrame(animationFrame);

    // Asegura que PlaylistScript esté lista antes de rasterizar el texto.
    if (document.fonts && document.fonts.load) {
      try {
        await document.fonts.load(`96px ${FONT}`);
      } catch (_) {
        // Si la fuente no carga, el CSS conserva su fuente cursiva de respaldo.
      }
    }

    if (overlay.classList.contains('hidden')) return;

    particleScale = buildParticles();
    startedAt = performance.now();
    previousFrame = 0;
    running = true;
    cancelAnimationFrame(animationFrame);
    animationFrame = requestAnimationFrame(frame);
  }

  function stopReveal() {
    running = false;
    cancelAnimationFrame(animationFrame);
    ctx.clearRect(0, 0, W, H);
  }

  // El título se forma cuando la escena final muestra el pergamino.
  const observer = new MutationObserver(() => {
    const isVisible = !overlay.classList.contains('hidden');
    if (isVisible && !visible) {
      startReveal();
    } else if (!isVisible && visible) {
      stopReveal();
    }
    visible = isVisible;
  });

  observer.observe(overlay, { attributes: true, attributeFilter: ['class'] });

  // También funciona si el overlay ya estuviera visible al cargar el archivo.
  if (visible) startReveal();
})();
