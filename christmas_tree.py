"""Christmas Inside Code — a rotating fir drawn with printable ASCII glyphs."""

import math
import sys
from pathlib import Path
from time import perf_counter

import glfw
import moderngl as gl
import numpy as np
from PIL import Image, ImageDraw, ImageFont


if __package__:
    from ._winter_forest import WinterForest
else:
    from _winter_forest import WinterForest


BLACK, FOREST, MINIMAL = range(3)
TAU = math.tau
(GROUND, NEEDLE, METAL, LIGHT, STAR, SNOW, PARCEL, TRUNK, WIRE, RIBBON, BOW,
 SEED, EMBER, GLINT, TRAIL, MESSAGE, SCROLL, SCROLL_TIE) = range(18)
FINALE = 16.0
STILL = (0, 1, 0)
ORIGIN = (0, 0, 0)
GLYPHS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/\\|:;.,*+@#%&=-'^`<>~"
CELL = 64
GOLD = np.array([1.0, 0.72, 0.31])
RUBY = np.array([0.85, 0.16, 0.23])
SILVER = np.array([0.74, 0.86, 0.91])


def make_atlas(ctx):
    face = Path(__file__).resolve().parents[1] / "assets" / "DejaVuSansMono.ttf"
    if not face.exists():
        face = "C:/Windows/Fonts/consolab.ttf"
    font = ImageFont.truetype(face, 54)
    sheet = Image.new("L", (16 * CELL, 6 * CELL))
    pen = ImageDraw.Draw(sheet)
    for i, char in enumerate(GLYPHS):
        x, y = (i % 16 + 0.5) * CELL, (i // 16 + 0.5) * CELL
        pen.text((x, y), char, font=font, anchor="mm", fill=255, stroke_width=1)
    atlas = ctx.texture(sheet.size, 1, sheet.tobytes())
    atlas.build_mipmaps()
    atlas.filter = (gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR)
    return atlas


class Composition:
    """Static point clouds. Sizes and coordinates are in world units."""

    def __init__(self):
        self.rng = np.random.default_rng(251225)
        self.points = []
        self.halos = []
        # Keep choreography independent of the original geometry's random sequence.
        self.motion_rng = np.random.default_rng(161225)
        self.gift_count = 0
        self.footprints = []

    def add(self, position, color, size, alphabet, kind, phase=None, normal=(0, 1, 0),
            cue=STILL, anchor=ORIGIN):
        char = alphabet[self.rng.integers(len(alphabet))]
        if phase is None:
            phase = self.rng.uniform(0, TAU)
        self.points.append((*position, *color, size, GLYPHS.index(char), kind, phase, *normal, *cue, *anchor))

    def halo(self, position, color, size, kind, phase, cue=STILL, anchor=ORIGIN):
        self.halos.append((*position, *color, size, 0, kind, phase, 0, 1, 0, *cue, *anchor))

    def fir(self):
        rng = self.rng
        for y in np.arange(0.06, 5.79, 0.045):
            for a in np.arange(7) * TAU / 7:
                radius = 0.1 * (1 - y / 6)
                self.add((radius * math.cos(a), y, radius * math.sin(a)),
                         (0.32, 0.20, 0.11), 0.12, "Il1|", TRUNK, cue=(2 + y * 0.53, 0.32, 0))

        for tier in range(15):
            h = 1 - (1 - tier / 14.8) ** 1.33
            y = 1.12 + h * 4.65
            count = round(15 - 9 * h)
            for branch in range(count):
                angle = TAU * (branch + rng.uniform(-0.15, 0.15)) / count + tier * 2.4
                outward = np.array([math.cos(angle), 0, math.sin(angle)])
                side = np.array([-outward[2], 0, outward[0]])
                length = 1.94 * (1 - h) ** 0.82 * rng.uniform(0.88, 1.10)
                root = np.array([0, y + rng.uniform(-0.09, 0.09), 0])
                bend = rng.uniform(-0.12, 0.12)
                tint = rng.uniform(0.79, 1.12)
                pairs = max(4, round(length * 7.5))

                def spine(t):
                    p = root + length * (outward * t + side * bend * t * t)
                    p[1] += length * (0.30 * t**4 - 0.44 * t + 0.10 * math.sin(t * math.pi))
                    return p

                for k in range(pairs):
                    t = (k + 0.7) / pairs
                    base = spine(t)
                    for sign in (-1, 1):
                        span = length * (0.09 + 0.23 * math.sin(math.pi * t)) * (1 - 0.65 * t)
                        span *= rng.uniform(0.75, 1.18)
                        sprig = span * (sign * side + 0.81 * outward)
                        steps = max(3, round(span * 20))
                        for m in range(steps):
                            u = (m + rng.random() * 0.55) / steps
                            p = base + sprig * u + rng.normal(0, 0.019, 3)
                            p[1] += span * (0.52 * u**2 - 0.64 * math.sin(u * math.pi))
                            p[1] += 0.066 * math.sin(u * 2.2) * (1 - t)
                            # Fresh tips catch the light above the dark woody spine.
                            fresh = (0.26 * t + 0.65 * u**2) * rng.uniform(0.75, 1.1)
                            color = np.array([0.055 + 0.36 * fresh, 0.34 + 0.49 * fresh,
                                              0.205 + 0.37 * fresh]) * tint
                            self.add(p, color, rng.uniform(0.094, 0.142),
                                     "vYrkfj71xil/\\|<>", NEEDLE,
                                     normal=outward * 0.8 + sign * side * 0.2,
                                     cue=(2.47 + 2.46*h + 0.41*t + 0.10*u,
                                          0.51 + 0.10*t, self.motion_rng.random()),
                                     anchor=root)
                if (branch + tier) % 3 == 0 and h < 0.915:
                    tip = spine(rng.uniform(0.94, 1.06))
                    self.bauble(tip, rng.uniform(0.093, 0.145) * (1 - h * 0.42),
                                (RUBY, GOLD, SILVER)[rng.choice(3, p=[0.49, 0.32, 0.19])])
        for y in np.arange(5.43, 5.90, 0.024):
            a = y * 62
            r = (5.91 - y) * 0.28
            self.add((r * math.cos(a), y, r * math.sin(a)), (0.28, 0.6, 0.38),
                     0.1, "v1Y", NEEDLE, cue=(5.23 + (y-5.43)*0.45, 0.49, 0.5),
                     anchor=(0, 5.4, 0))

    def bauble(self, tip, radius, tint):
        start = 9.0 + self.motion_rng.uniform(0, 1.68)
        duration = self.motion_rng.uniform(0.82, 1.21)
        cue = (start, duration, self.motion_rng.uniform(0, TAU))
        center = tip.copy()
        center[1] -= radius + 0.065
        for d in (0.01, 0.038, 0.065):
            self.add(tip - [0, d, 0], GOLD * 0.94, 0.048, "|", METAL, cue=cue, anchor=tip)
        count = max(28, round(5100 * radius**2))
        for i in range(count):
            y = 1 - 2 * (i + 0.5) / count
            r = math.sqrt(1 - y * y)
            n = np.array([r * math.cos(i * 2.4), y, r * math.sin(i * 2.4)])
            engraved = 0.86 if abs(y + 0.1) < 0.13 else 1.0
            self.add(center + radius * n, tint * engraved, radius * 0.86, "o8@%s03",
                     METAL, normal=n, cue=cue, anchor=tip)
        self.halo(tip, GOLD, 0.44, GLINT, 0.0, cue, tip)

    def garland(self):
        for i in range(1450):
            t = i / 1449
            a = TAU * (4.72 * t + 0.08)
            y = 0.76 + 4.78 * t
            drape = math.sin(3.5 * a + 0.4) ** 2
            r = (1.87 * (1 - t * 0.94) ** 0.84) * (1 - 0.055 * drape)
            p = (r * math.cos(a), y - (0.07 + 0.15 * (1 - t)) * drape, r * math.sin(a))
            self.add(p, (0.55, 0.38, 0.16), 0.054, "o:~", WIRE,
                     cue=(6.0 + 2.73*t, 0.22, t))
            if i % 9 == 0:
                bulbs = (GOLD, (1.0, 0.87, 0.58), GOLD, (1.0, 0.53, 0.23))
                color = bulbs[(i // 9) % len(bulbs)]
                phase = self.rng.uniform(0, TAU)
                self.add(p, color, 0.12, "+*o", LIGHT, phase, cue=(6.07 + 2.73*t, 0.20, t))
                self.halo(p, color, 0.31, LIGHT, phase, cue=(6.07 + 2.73*t, 0.20, t))
                spark = self.points[-1]
                self.points.append((*spark[:6], 0.10, GLYPHS.index("*"), TRAIL, phase,
                                    *spark[10:13], 6.01 + 2.73*t, 0.23, t, *ORIGIN))

    def topper(self):
        center = np.array([0.0, 6.04, 0.0])
        rim = []
        for i in range(10):
            a = math.pi / 2 + i * TAU / 10
            r = 0.405 if i % 2 == 0 else 0.174
            rim.append(np.array([r * math.cos(a), r * math.sin(a), 0]))
        peak = np.array([0, 0, 0.115])
        for i, left in enumerate(rim):
            right = rim[(i + 1) % len(rim)]
            color = np.array([1.0, 0.83, 0.47]) if i % 2 == 0 else np.array([0.82, 0.48, 0.18])
            for row in range(1, 15):
                u = row / 14
                for v in np.linspace(0, 1, max(2, round(row * 0.62))):
                    p = center + (1 - u) * peak + u * ((1 - v) * left + v * right)
                    # Five short streams carry the facets up to the crown.
                    seed = self.motion_rng.random()
                    cue = (14.0 + 0.31*u + 0.19*seed, 0.85 + 0.06*seed, seed)
                    self.add(p, color, 0.084, "*+x7/", STAR, i, cue=cue)
                    if row in (4, 9, 13) and v == 0:
                        self.halo(p, GOLD, 0.37, STAR, i, cue)
        self.halo(center, GOLD, 1.34, STAR, 0, cue=(15.0, 0.36, -1))
        self.halo(center + [0, 0.397, 0], (1, 0.88, 0.6), 0.43, STAR, 1, cue=(15.14, 0.25, -1))

    def gift(self, x, z, width, height, depth, yaw, paper, ribbon):
        c, s = math.cos(yaw), math.sin(yaw)
    # Dentro de gift(...), cambia la línea de start por:
        start = 15.5 + self.gift_count * 0.18
        self.gift_count += 1
        self.footprints.append((x, z, width/2, depth/2))
        anchor = (x, 0, z)

        def place(local):
            u, v, w = local
            return (x + c * u + s * w, v + 0.018, z - s * u + c * w)

        sizes = np.array([width, height, depth])
        for axis, sign in ((0, -1), (0, 1), (1, 1), (2, -1), (2, 1)):
            a, b = [v for v in range(3) if v != axis]
            for i, u in enumerate(np.linspace(-0.5, 0.5, 1 + math.ceil(sizes[a] / 0.032))):
                for j, v in enumerate(np.linspace(-0.5, 0.5, 1 + math.ceil(sizes[b] / 0.038))):
                    local = np.zeros(3)
                    local[axis], local[a], local[b] = 0.5 * sign, u, v
                    band = abs(local[0]) < 0.092 or abs(local[2]) < 0.092
                    lid = 0.32 < local[1] < 0.42
                    local[1] += 0.5
                    shade = {0: 0.69, 1: 1.14, 2: 0.92}[axis]
                    box_cue = (start + 0.37*local[1] + 0.09*(u+0.5), 0.38, yaw)
                    self.add(place(local * sizes), paper * (0.6 if lid else 1) * shade, 0.075,
                             "|H=" if band else ("x" if (i + j) % 5 == 0 else "#o:"),
                             PARCEL, cue=box_cue, anchor=anchor)
                    if band:
                        # Both strips run up one wall, across the lid and down the other.
                        along = local[2] if abs(local[0]) < 0.092 else local[0]
                        if axis == 1:
                            travel = (1.5 + along) / 3
                        else:
                            travel = (local[1] if along < 0 else 3 - local[1]) / 3
                        outer = local * sizes
                        outer[axis] += sign * 0.012
                        # Duplicate the existing glyph without consuming geometry RNG.
                        base = self.points[-1]
                        self.points.append((*place(outer), *(ribbon * shade), *base[6:8],
                                            RIBBON, *base[9:13], start + 0.79 + 0.55*travel,
                                            0.29, yaw, *anchor))
        for sign in (-1, 1):
            for a in np.linspace(0, TAU, 30):
                u = sign * width * 0.12 * (1 - math.cos(a))
                v = height + width * (0.09 * (1 - math.cos(a)) + 0.065 * math.sin(a))
                self.add(place((u, v, 0.36 * u)), ribbon, 0.065, "o%&", BOW,
                         cue=(start + 1.66 + 0.20*a/TAU, 0.24, yaw),
                         anchor=anchor)

    # En winter(self), deja solo el regalo grande al centro:
    def winter(self):
        self.gift(0.0, 2.15, 1.55, 0.95, 1.25, 0.0, RUBY * 0.83, GOLD)
        for _ in range(4400):
            x, z = self.rng.normal(0, [1.77, 1.27])
            falloff = math.exp(-0.15 * (x * x + z * z))
            self.add((x, -0.028 + self.rng.uniform(-0.015, 0.015), z),
                     SILVER * self.rng.uniform(0.13, 0.55) * falloff,
                     self.rng.uniform(0.043, 0.095), ".,:-`'", GROUND)
        for _ in range(1450):
            p = self.rng.uniform([-14, -2, -10], [14, 10, 5])
            self.add(p, SILVER * self.rng.uniform(0.24, 0.87), self.rng.uniform(0.041, 0.12),
                     ".*+'x", SNOW)


    def sparks(self):
        for i in range(136):
            strand = i % 4
            seed = self.motion_rng.random()
            a = strand * TAU / 4 + 0.42*seed
            r = 0.98 + 0.85*seed
            p = (r*math.cos(a), 0.27 + 0.65*seed, r*math.sin(a))
            color = GOLD if strand != 2 else (0.42, 0.81, 0.53)
            cue = (-0.10 + 1.02*(i/135), 1.02 + 0.21*seed, seed)
            self.add(p, color, 0.10 + 0.055*seed, "+*v1:x", SEED, cue=cue)
            if i % 8 == 0:
                self.halo(p, color, 0.31, SEED, 0, cue)
        self.halo((0, 0.12, 0), GOLD, 1.32, SEED, 0, (0.2, 1.65, -1))
        for i in range(38):
            level, a, r = self.motion_rng.uniform(0.1, 5.8), i*2.4, self.motion_rng.uniform(0.3, 0.8)
            radius = 2.0*(1-level/6) + r
            p = (radius*math.cos(a), level, radius*math.sin(a))
            self.add(p, GOLD, 0.088, ".*+:", EMBER, cue=(15.6 + i*0.025, 0.95, a))

    def message(self, lines=("Feliz", "Navidad")):
        assets_dir = Path(__file__).resolve().parents[1] / "assets"
        script_font = assets_dir / "Playlist-Script.otf"
        if not script_font.exists():
            script_font = assets_dir / "Playlist-Script.ttf"
        if not script_font.exists():
            script_font = assets_dir / "DejaVuSansMono.ttf"

        W, H = 1200, 420
        font = ImageFont.truetype(script_font, 96)
        canvas = Image.new("L", (W, H), 0)
        draw = ImageDraw.Draw(canvas)

        for idx, line in enumerate(lines):
            y_pos = int(H * (0.39 + idx * 0.22)) if len(lines) > 1 else H // 2
            draw.text((W // 2, y_pos), line, font=font, anchor="mm", fill=255)

        arr = np.asarray(canvas)
        ys, xs = np.where(arr > 120)
        if len(xs) == 0:
            return

        # Auto-escala: ajusta el tamaño automáticamente según el ancho real de la fuente
        cx, cy = (xs.min() + xs.max()) / 2.0, (ys.min() + ys.max()) / 2.0
        text_width = max(1.0, float(xs.max() - xs.min()))
        target_world_width = 3.0  # Ancho deseado en pantalla (sube a 5.2 si lo quieres más grande, baja a 3.8 si más chico)
        scale = target_world_width / text_width

        # Ajusta el grosor del punto automáticamente según la escala
        glyph_size = np.clip(scale * 3.1, 0.022, 0.036)

        for x, y in zip(xs, ys):
            wx = (x - cx) * scale
            wy = 5.10 - (y - cy) * scale
            wz = 3.25
            delay = self.motion_rng.uniform(0.05, 0.45)
            seed = self.motion_rng.random()
            tint = np.array([0.32, 0.72, 1.0])
            self.add((wx, wy, wz), tint, glyph_size, "@#", MESSAGE,
                     cue=(delay, 0.95, seed), anchor=(0.0, 0.45, 2.15))

    def parchment(self):
        lines = (
            "En esta Navidad, solo quiero desearte que la",
            "pases súper bien y tengas miles de motivos",
            "para sonreír. Te deseo todo lo bueno en este",
            "mundo y ojalá todos tus deseos se hagan",
            "realidad, porque te has esforzado",
            "muchísimo y te mereces lo mejor. Gracias",
            "por ser la mejor amiga de mi vida. Te quiero",
            "negrita 🫰🏽",
        )

        cx, cy, cz = 0.0, 3.15, 4.30
        width = 3.15
        max_h = 1.25
        cream = np.array([0.74, 0.65, 0.48])

        # 1. Cuerpo del pergamino sólido con textura de fibras y grabado ASCII
        cols = 125
        rows = 80
        for r in range(rows):
            v = -1.0 + 2.0 * (r / (rows - 1))
            wy = cy + v * max_h
            for c in range(cols):
                u = -1.0 + 2.0 * (c / (cols - 1))
                wx = cx + u * (width * 0.5)
                fiber = 0.045 * math.sin(u * 14.0 + math.sin(v * 7.0)) * math.cos(v * 11.0)
                grain = self.rng.uniform(-0.04, 0.04)
                border_dist = max(abs(u), abs(v))
                edge = 1.0 - 0.26 * max(0.0, (border_dist - 0.72) / 0.28) ** 1.6
                shade = np.clip((1.0 + fiber + grain) * edge, 0.55, 1.12)
                self.add((wx, wy, cz), cream * shade, 0.052, "#o:+.", SCROLL,
                         cue=(2.2, 0.6, abs(v)), anchor=(cx, cy, cz))

        # 2. Dos rodillos redondeados (superior e inferior)
        for sign in (-1, 1):
            roll_y = cy + sign * max_h
            for c in range(150):
                u = -1.0 + 2.0 * (c / 149.0)
                wx = cx + u * (width * 0.51)
                cap = math.sqrt(max(0.0, 1.0 - max(0.0, (abs(u) - 0.92) / 0.08) ** 2))
                radius = 0.095 * cap
                for k in range(8):
                    ang = (k / 7.0) * math.pi
                    wy = roll_y + radius * math.cos(ang)
                    wz = cz + 0.03 + radius * math.sin(ang)
                    shade = 0.80 + 0.25 * math.sin(ang)
                    self.add((wx, wy, wz), cream * shade, 0.045, "@#", SCROLL,
                             cue=(2.2, 0.6, sign), anchor=(cx, cy, cz))

        # 3. Lazo rojo atado en el centro
        for dx in (-0.025, 0.0, 0.025):
            for k in range(22):
                v = -1.0 + 2.0 * (k / 21.0)
                self.add((cx + dx, cy + v * 0.13, cz + 0.14), RUBY * 1.2, 0.045, "@#", SCROLL_TIE,
                         cue=(2.2, 0.6, 0.0), anchor=(cx, cy, cz))
        for side in (-1, 1):
            for a in np.linspace(0, TAU, 48):
                bx = cx + side * 0.25 * (1.0 - math.cos(a))
                by = cy + 0.11 * math.sin(a)
                self.add((bx, by, cz + 0.15), RUBY * 1.3, 0.044, "@#", SCROLL_TIE,
                         cue=(2.2, 0.6, side), anchor=(cx, cy, cz))

        # 4. Texto fino y delicado con IndieFlower-Regular.ttf + emoji dibujado limpio
        assets_dir = Path(__file__).resolve().parents[1] / "assets"
        letter_font = assets_dir / "Duddy-Regular.otf"
        if not letter_font.exists():
            letter_font = assets_dir / "Playlist Script.otf"

        W, H = 1500, 860
        font = ImageFont.truetype(letter_font, 56)
        canvas = Image.new("L", (W, H), 0)
        draw = ImageDraw.Draw(canvas)

        for idx, line in enumerate(lines):
            y_pos = int(H * (0.11 + idx * 0.111))
            if "🫰" in line:
                text_part = line.replace("🫰🏽", "").replace("🫰", "").rstrip()
                tw = draw.textlength(text_part + " ", font=font)
                start_x = (W - (tw + 46)) / 2.0
                draw.text((start_x, y_pos), text_part, font=font, anchor="lm", fill=255)
                # Dibujamos la manito haciendo chasquido / corazón en trazo fino para evitar el cuadro vacío
                ex, ey = start_x + tw + 22, y_pos + 2
                draw.ellipse((ex - 11, ey - 4, ex + 11, ey + 16), outline=255, width=3)  # palma
                draw.line((ex - 4, ey - 4, ex - 10, ey - 18), fill=255, width=3)       # índice
                draw.line((ex + 2, ey - 4, ex + 8, ey - 15), fill=255, width=3)        # pulgar cruzado
                draw.line((ex + 7, ey - 2, ex + 10, ey + 7), fill=255, width=3)        # dedos doblados
                # Chispita encima de los dedos
                draw.line((ex - 2, ey - 25, ex - 2, ey - 32), fill=255, width=2)
                draw.line((ex + 6, ey - 22, ex + 11, ey - 27), fill=255, width=2)
                draw.line((ex - 9, ey - 22, ex - 14, ey - 27), fill=255, width=2)
            else:
                draw.text((W // 2, y_pos), line, font=font, anchor="mm", fill=255)

        arr = np.asarray(canvas)
        # Umbral 135 y sin stroke_width para conservar el trazo fino original
        ys, xs = np.where(arr > 135)
        if len(xs) > 0:
            tcx, tcy = (xs.min() + xs.max()) / 2.0, (ys.min() + ys.max()) / 2.0
            scale = (width * 0.88) / max(1.0, float(xs.max() - xs.min()))
            ink_color = np.array([0.03, 0.03, 0.03])
            for x, y in zip(xs, ys):
                wx = cx + (x - tcx) * scale
                wy = cy - (y - tcy) * scale
                # Punto fino (0.0105) para que la letra se vea delgada y elegante
                self.add((wx, wy, cz + 0.08), ink_color, 0.0105, "@", MESSAGE,
                         cue=(3.5, 0.9, 2.0), anchor=(cx, cy, cz))

POINT_VERTEX = """
#version 330
uniform vec2 viewport;
uniform vec2 framing;  // camera target height and framing scale
uniform float time;
uniform float openTime;
uniform int halos;
in vec3 position;
in vec3 pigment;
in float size;
in float glyph;
in float material;
in float phase;
in vec3 normal;
in vec3 cue;
in vec3 anchor;
flat out int letter;
flat out int kind;
out vec3 ink;
out float opacity;
const float pitch = 0.15;
vec3 spin(vec3 p, float a) {
    return vec3(cos(a)*p.x + sin(a)*p.z, p.y, -sin(a)*p.x + cos(a)*p.z);
}
const int GROUND = 0;
const int NEEDLE = 1;
const int METAL = 2;
const int LIGHT = 3;
const int STAR = 4;
const int SNOW = 5;
const int PARCEL = 6;
const int TRUNK = 7;
const int WIRE = 8;
const int RIBBON = 9;
const int BOW = 10;
const int SEED = 11;
const int EMBER = 12;
const int GLINT = 13;
const int TRAIL = 14;
const int MESSAGE = 15;
const int SCROLL = 16;
const int SCROLL_TIE = 17;
float smoother(float x) {
    return x*x*x*(x*(x*6.0-15.0)+10.0);
}
vec3 bezier(vec3 a, vec3 b, vec3 c, vec3 d, float u) {
    return mix(mix(mix(a,b,u), mix(b,c,u),u), mix(mix(b,c,u), mix(c,d,u),u),u);
}

// cue = start time, duration, path variation. All displacements are in tree space.
void choreograph(inout vec3 p, inout float pointSize, out float accent) {
    float age = time - cue.x;
    float u = clamp(age/cue.y, 0.0, 1.0);
    float e = smoother(u);
    float seed = cue.z;
    accent = 0.0;
    if (kind == SEED) {
        float release = 1.0-smoothstep(2.0, 2.78, time);
        if (seed < 0.0) {
            opacity = 0.74*e*release;
        } else {
            p = spin(p, 3.65*e);
            p.xz *= 1.0 - 0.98*e;
            p.y = mix(p.y, 0.12, e) + 0.39*sin(3.14159*u);
            opacity = smoothstep(0.0,0.24,u)*release*(1.0-0.8*e);
        }
    } else if (kind == TRUNK && u < 1.0) {
        p.y = mix(max(0.07,p.y-0.80),p.y,e);
        p.xz = spin(p, 2.1*(1.0-e)).xz;
        opacity = smoothstep(0.0,0.33,u);
        accent = 0.40*(1.0-e);
    } else if (kind == NEEDLE && u < 1.0) {
        vec3 limb = p - anchor;
        if (seed < 0.14) {
            float a = phase + 1.9;
            vec3 drift = vec3(cos(a),0,sin(a));
            vec3 source = p + drift*(0.62+0.78*seed/0.14) + vec3(0,0.60,0);
            p = bezier(source, source + cross(drift,vec3(0,0.52,0)),
                       p + 0.47*drift - vec3(0,0.22,0), p, e);
        } else {
            float spring = sin(9.0*u)*exp(-3.2*u)*(1.0-u);
            p = anchor + spin(limb, 0.58*(1.0-e)) * (0.08 + 0.92*e);
            p.y += length(limb.xz)*(0.23*sin(3.14159*u) + 0.13*spring);
        }
        pointSize *= mix(0.48,1.0,e);
        opacity = smoothstep(0.0,0.28,u);
        accent = 0.14*(1.0-e);
    } else if (kind == WIRE || kind == LIGHT || kind == TRAIL) {
        if (age < 0.56) {
            vec3 radial = normalize(vec3(p.x,0.0,p.z));
            vec3 tangent = vec3(-radial.z,-0.12,radial.x);
            p += (0.61*tangent + 0.32*radial)*(1.0-e);
            opacity = smoothstep(0.0,0.37,u);
            accent = 0.97*(1.0-smoothstep(0.18,0.56,age));
            if (kind == WIRE) pointSize *= 1.0+1.6*accent;
            if (kind == TRAIL) {
                p += vec3(0.08*cos(phase), 0.19, 0.08*sin(phase))*smoothstep(0.1,0.55,age);
                opacity *= (1.0-smoothstep(0.18,0.55,age));
            }
        }
    } else if (kind == METAL || kind == GLINT) {
        float landed = age - cue.y;
        if (kind == GLINT) {
            opacity = 0.62*smoothstep(-0.09,0.02,landed)*(1.0-smoothstep(0.02,0.31,landed));
        } else {
            float swing = 0.045*sin(time*1.72 + seed);
            if (landed < 2.0) {
                float t = max(0.0,landed);
                swing += 0.27*sin(10.0*t)*exp(-3.6*t);
            }
            vec3 local = p-anchor;
            local.xy = mat2(cos(swing),sin(swing),-sin(swing),cos(swing))*local.xy;
            p = anchor + local;
            if (u < 1.0) {
                vec3 ray = vec3(cos(seed),0,sin(seed));
                vec3 across = vec3(-ray.z,0,ray.x);
                vec3 start = ray*(1.7 + 0.67*cos(seed*2.7)) + vec3(0,0.57+0.88*sin(seed*2.3),0);
                p = anchor + local*mix(0.40,1.0,e)
                    + bezier(start, start + across*0.78 + vec3(0,0.70,0),
                             across*(0.30+0.50*sin(seed)) + vec3(0,0.45,0), vec3(0), e);
                opacity = smoothstep(0.0,0.25,u);
            }
        }
    } else if (kind == PARCEL || kind == RIBBON || kind == BOW) {
        vec3 local = p - anchor;
        if (u < 1.0) {
            p = anchor + spin(local, 0.51*(1.0-e))*mix(1.34, 1.0, e);
            p.y += (0.28+0.12*sin(phase))*(1.0-e);
            opacity = smoothstep(0.0, 0.40, u);
        } else if (openTime < 0.0) {
            float cycle = mod(time, 1.5);
            float hop = smoothstep(0.0, 0.22, cycle) * (1.0 - smoothstep(0.22, 0.55, cycle));
            float shake = sin(time * 45.0) * 0.065 * hop;
            local.xy = mat2(cos(shake), sin(shake), -sin(shake), cos(shake)) * local.xy;
            p = anchor + local + vec3(0.0, 0.20 * sin(hop * 3.14159), 0.0);
        } else {
            float openU = clamp((time - openTime) / 0.85, 0.0, 1.0);
            float easeOpen = smoother(openU);
            float side = (local.x < 0.0) ? -1.0 : 1.0;

            if (kind == BOW) {
                // El lazo se desata: cada oreja sale en arco hacia arriba y afuera y se desvanece
                float untie = side * easeOpen * 1.4;
                vec3 bowRel = local - vec3(0.0, 0.96, 0.0);
                bowRel.xy = mat2(cos(untie), sin(untie), -sin(untie), cos(untie)) * bowRel.xy;
                p = anchor + vec3(0.0, 0.96, 0.0) + bowRel
                    + vec3(side * 0.45 * easeOpen, 0.38 * sin(openU * 3.14159) + 0.12 * easeOpen, 0.08 * easeOpen);
                accent = 0.65 * (1.0 - openU);
                opacity *= 1.0 - smoothstep(0.45, 1.0, openU);
            } else if (local.y > 0.76) {
                // Las dos mitades de la tapa caen hacia abajo a los costados (como te gustó)
                vec3 hinge = vec3(side * 0.78, 0.78, 0.0);
                vec3 rel = local - hinge;
                float flap = side * easeOpen * 1.95;
                rel.xy = mat2(cos(flap), sin(flap), -sin(flap), cos(flap)) * rel.xy;
                p = anchor + hinge + rel + vec3(side * 0.08 * easeOpen, -0.05 * easeOpen, 0.0);
            }
        }
    } else if (kind == STAR) {
        if (seed < 0.0) {
            opacity = e;
        } else if (u < 1.0) {
            float a = floor(phase/2.0)*1.25664 + 6.65*e + 0.33*seed;
            float radius = (2.12 + 0.32*seed)*pow(max(0.0,1.0-e),0.64);
            vec3 path = vec3(radius*cos(a),mix(0.52 + seed*0.66,6.04,e),radius*sin(a));
            p = path + (p-vec3(0,6.04,0))*e;
            pointSize *= mix(1.66,1.0,e);
            opacity = smoothstep(0.0,0.18,u)*mix(0.39+0.51*seed,1.0,e);
            if (halos == 1) opacity *= 0.48*(1.0-e);
        }
        accent = 0.68*exp(-20.0*abs(time-15.39));
    } else if (kind == EMBER) {
        float drift = time-16.0;
        p = spin(p,0.19*drift + 0.11*sin(seed+drift*0.51));
        p.y += 0.20*sin(seed + drift*0.74);
        opacity = e*(0.14+0.67*pow(0.5+0.5*sin(seed+drift*0.97),2.0));
    } else if (kind == MESSAGE) {
        if (openTime < 0.0) {
            opacity = 0.0;
        } else if (cue.z > 1.5) {
            // Texto interior de la carta (en negro con Indie Flower)
            float lAge = (time - openTime) - cue.x;
            float lu = clamp(lAge / cue.y, 0.0, 1.0);
            opacity = smoother(lu);
        } else {
            // "Feliz Navidad / Negristutis" se queda en su lugar original sin subir
            float mAge = (time - openTime) - cue.x;
            float mu = clamp(mAge / cue.y, 0.0, 1.0);
            float me = smoother(mu);
            vec3 swirl = vec3(0.35 * sin(seed * 6.28 + mu * 4.0) * (1.0 - me),
                              0.25 * sin(mu * 3.14159),
                              0.20 * (1.0 - me));
            p = mix(anchor, position, me) + swirl;
            p.y += 0.03 * sin(time * 2.1 + seed * 6.28) * me;
            opacity = smoothstep(0.0, 0.25, mu);
            accent = 0.75 * (1.0 - me);
        }
    } else if (kind == SCROLL) {
        if (openTime < 0.0) {
            opacity = 0.0;
        } else {
            float sAge = time - openTime;
            float appear = smoother(clamp((sAge - 2.2) / 0.55, 0.0, 1.0));
            float unroll = smoother(clamp((sAge - 3.3) / 1.15, 0.0, 1.0));
            vec3 rel = p - anchor;
            // Cerrado: cilindro compacto (0.11); Abierto: despliega toda la altura (1.0)
            rel.y *= mix(0.11, 1.0, unroll);
            rel.x *= mix(0.35, 1.0, appear);
            p = anchor + rel;
            opacity = appear;
        }
    } else if (kind == SCROLL_TIE) {
        if (openTime < 0.0) {
            opacity = 0.0;
        } else {
            float sAge = time - openTime;
            float appear = smoother(clamp((sAge - 2.2) / 0.55, 0.0, 1.0));
            float untie = smoother(clamp((sAge - 2.85) / 0.65, 0.0, 1.0));
            vec3 rel = p - anchor;
            float side = (cue.z == 0.0) ? 0.0 : cue.z;
            rel.x *= mix(0.25, 1.0, appear);
            rel.x += side * untie * 0.65;
            rel.y += untie * 0.22 * sin(untie * 3.14159);
            p = anchor + rel;
            accent = 0.6 * untie;
            opacity = appear * (1.0 - untie);
        }
    }
}

void main() {
    kind = int(material);
    letter = int(glyph);
    // Continue turning from the staged reveal into the indefinite final scene.
    float angle = time*0.095 - 1.20;
    if (time < cue.x || (kind == SEED && time >= 2.78)
        || (kind == STAR && halos == 1 && cue.z >= 0.0 && time >= cue.x+cue.y)
        || (kind == TRAIL && time >= cue.x+0.55)
        || (kind == GLINT && (time < cue.x+cue.y-0.09 || time >= cue.x+cue.y+0.31))) {
        gl_Position = vec4(2,2,2,1);
        gl_PointSize = 1.0;
        return;
    }
    vec3 p = position;
    vec3 n = normalize(spin(normal, angle));
    opacity = 1.0;
    float pointSize = size;
    float accent;
    choreograph(p,pointSize,accent);
    if (kind == SNOW) {
        float speed = 0.24 + 0.16 * fract(phase * 2.71);
        p.y = mod(p.y + 2.0 - time * speed, 12.0) - 2.0;
        p.x += 0.34*sin(time*0.34 + phase + p.y*0.3);
        p.z += 0.19*cos(time*0.29 + phase);
        opacity = smoothstep(-1.0, 0.05, p.y) * (1.0 - smoothstep(8.8, 10.0, p.y));
        opacity *= smoothstep(1.48,3.8,time) * (0.64+0.36*smoothstep(15.32,16.0,time));
    } else if (kind == GROUND) {
        opacity *= smoothstep(0.4,3.0,time);
    } else if (kind == STAR) {
        p = spin(p, 0.44*sin(angle));
    } else if (kind == PARCEL || kind == RIBBON || kind == BOW || kind == MESSAGE || kind == SCROLL || kind == SCROLL_TIE) {
        // Quieto al centro mirando de frente
    } else {
        p = spin(p, angle);
    }
    vec3 camera = p - vec3(0, framing.x, 0);
    float cs = cos(pitch), sn = sin(pitch);
    float depth = 14.0 - (camera.z*cs + camera.y*sn);
    float halfH = framing.y * max(3.86, 2.26*viewport.y/viewport.x);
    vec2 scale = vec2(viewport.y / viewport.x, 1) * 14.0 / halfH;
    gl_Position = vec4(vec2(camera.x, camera.y*cs-camera.z*sn)*scale,
                       depth*(41.0/39.0)-80.0/39.0, depth);
    gl_PointSize = max(1.0, pointSize * viewport.y * 7.0 / (halfH*depth));
    vec3 key = normalize(vec3(-0.65, 0.81, 0.78));
    float diffuse = max(0.0, dot(n, key));
    ink = pigment;
    if (kind == NEEDLE || kind == TRUNK) {
        float rim = max(dot(n, normalize(vec3(0.64, 0.55, -0.65))), 0.0);
        float shade = 0.43 + 0.80*diffuse + 0.30*rim;
        float warmth = 0.5 + 0.5*sin(6.7*p.y + 2.1*p.z + time*0.73);
        ink *= shade * mix(0.78, 1.06, smoothstep(-1.3, 1.0, p.z));
        ink += vec3(0.085, 0.034, 0.004) * pow(warmth, 5.0) * diffuse;
    } else if (kind == METAL) {
        vec3 halfVector = normalize(key + normalize(vec3(0, 5.13, 13.84)-p));
        float highlight = pow(max(dot(n, halfVector), 0.0), 22.0);
        ink = pigment*(0.39 + 0.7*diffuse) + highlight*vec3(1.0, 0.89, 0.71);
    } else if (kind == LIGHT || kind == STAR) {
        float flicker = 0.78 + 0.22*sin(time*1.83 + phase);
        ink = pigment * (kind == LIGHT ? flicker : 1.0);
        if (halos == 1) {
            opacity *= flicker * (kind == LIGHT ? 0.19 + 0.78*smoothstep(-0.2,0.7,p.z) : 0.80);
        }
    } else if (kind == SNOW) {
        opacity *= (0.40 + 0.59*smoothstep(-8.0, 5.0, p.z)) * (0.81+0.19*sin(phase+time));
    } else if (kind == PARCEL || kind == RIBBON || kind == BOW || kind == WIRE) {
        ink *= 0.86 + 0.14*cos(angle - 0.3);
    }
    if (accent > 0.0) ink = mix(ink,vec3(1.0,0.81,0.42),accent);
    if (time > 15.37 && time < 16.0 && (kind == NEEDLE || kind == METAL || kind == LIGHT)) {
        float crest = 6.46 - 11.6*(time-15.37);
        float wave = 1.0 - smoothstep(0.0,0.75,abs(position.y-crest));
        ink += vec3(0.36,0.23,0.075)*wave;
    }
        if (openTime >= 0.0 && kind != MESSAGE && kind != PARCEL && kind != RIBBON && kind != SCROLL && kind != SCROLL_TIE) {
        float dim = smoothstep(0.0, 0.8, time - openTime);
        ink *= 1.0 - 0.55 * dim;
        if (halos == 1) opacity *= 1.0 - 0.70 * dim;
    }

}
"""

POINT_FRAGMENT = """
#version 330
uniform sampler2D atlas;
uniform int halos;
flat in int letter;
flat in int kind;
in vec3 ink;
in float opacity;
out vec4 frag;
void main() {
    vec2 uv = gl_PointCoord;
    if (halos == 1) {
        vec2 d = uv*2.0-1.0;
        float r = length(d);
        float a = exp(-3.9*r)*max(0.0, 1.0-r);
        if (kind == 4) {
            vec2 crossRay = abs(d);
            a += 0.18 * exp(-38.0*min(crossRay.x,crossRay.y)) * pow(max(1.0-r,0.0),2.0);
        }
        frag = vec4(ink, a*opacity);
    } else if (kind == 16) {
        if (opacity < 0.01) discard;
        // Fondo sólido crema (tapa el árbol) + grabado sutil de glifos ASCII encima
        vec2 cell = vec2(float(letter % 16), float(letter / 16));
        float glyphMark = texture(atlas, (cell + uv) / vec2(16, 6)).r;
        vec3 texturedPaper = mix(ink * 0.92, ink * 1.14, glyphMark * 0.65);
        frag = vec4(texturedPaper, opacity);
    } else if (kind == 15 && ink.r < 0.05) {
        if (opacity < 0.01) discard;
        frag = vec4(ink, opacity);
    } else {
        vec2 cell = vec2(letter % 16, letter / 16);
        float coverage = texture(atlas, (cell + uv) / vec2(16, 6)).r;
        if (coverage < 0.067 || opacity < 0.01) discard;
        frag = vec4(ink, min(1.0, coverage*1.27)*opacity);
    }
}
"""

BACK_VERTEX = """
#version 330
out vec2 uv;
void main() {
    vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    uv = corner*2.0 - 1.0;
    gl_Position = vec4(uv, 0, 1);
}
"""

BACK_FRAGMENT = """
#version 330
in vec2 uv;
uniform vec2 viewport;
uniform vec2 framing;
uniform float time;
out vec4 frag;
void main() {
    vec2 q = uv * vec2(viewport.x/viewport.y, 1.0) * framing.y * max(3.86, 2.26*viewport.y/viewport.x);
    vec2 ground = (q - vec2(0,-framing.x*0.984)) / vec2(2.42, 0.27);
    float pool = exp(-dot(ground,ground)*1.5);
    float shadow = exp(-dot(ground*vec2(1.65,2.4),ground*vec2(1.65,2.4)));
    float air = exp(-dot(q*vec2(0.62,0.32),q*vec2(0.62,0.32)));
    float kindle = smoothstep(0.12,1.88,time)*(1.0-smoothstep(2.08,3.54,time));
    vec2 foot = ground * vec2(3.0,1.25);
    vec3 reflection = vec3(0.16,0.076,0.019)*kindle*exp(-dot(foot,foot));
    frag = vec4(reflection + smoothstep(-0.12,2.4,time)*(vec3(0.001,0.002,0.004) + air*vec3(0.008,0.021,0.021)
                + pool*(1.0-0.77*shadow)*vec3(0.085,0.12,0.135)), 1.0);
}
"""


class Renderer:
    def __init__(self):
        self.ctx = gl.create_context(require=330)
        scene = Composition()
        scene.fir()
        scene.garland()
        scene.topper()
        scene.winter()
        scene.sparks()
        scene.message(("Feliz Navidad", "Negristutis"))
        scene.parchment()
        self.environment = WinterForest(self.ctx, scene.footprints)
        self.background = FOREST
        self.atlas = make_atlas(self.ctx)
        self.program = self.ctx.program(vertex_shader=POINT_VERTEX, fragment_shader=POINT_FRAGMENT)
        self.program["atlas"] = 0
        self.back = self.ctx.program(vertex_shader=BACK_VERTEX, fragment_shader=BACK_FRAGMENT)
        self.sky = self.ctx.vertex_array(self.back, [])
        self.clouds = []
        for cloud in (scene.points, scene.halos):
            buf = self.ctx.buffer(np.asarray(cloud, dtype="f4").tobytes())
            self.clouds.append(self.ctx.vertex_array(self.program, [
                (buf, "3f 3f f f f f 3f 3f 3f", "position", "pigment", "size",
                 "glyph", "material", "phase", "normal", "cue", "anchor")
            ]))

    def draw(self, width, height, time, portrait_matte=False, open_time=None):
        ctx = self.ctx
        ctx.screen.depth_mask = True
        ctx.clear(0, 0, 0, 1)
        w, h = width, height
        if portrait_matte:
            unit = min(width // 9, height // 16)
            if unit:
                w, h = 9 * unit, 16 * unit
        ctx.viewport = ((width - w) // 2, (height - h) // 2, w, h)
        ctx.enable_only(gl.PROGRAM_POINT_SIZE)
        pullback = min(1.0, max(0.0, (time - 0.8) / 5.2))
        pullback = pullback**3 * (10.0 + pullback * (6.0*pullback - 15.0))
        framing = (1.62 + 1.12*pullback, 0.79 + 0.21*pullback)
        self.program["framing"].value = framing
        if self.background == BLACK:
            self.back["time"].value = time
            self.back["framing"].value = framing
            self.back["viewport"].value = (w, h)
            self.sky.render(gl.TRIANGLES, vertices=3)
        else:
            self.environment.draw(w, h, time, framing, self.background == FOREST)
        ctx.enable(gl.DEPTH_TEST | gl.BLEND)
        ctx.blend_func = gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA
        self.atlas.use(0)
        self.program["viewport"].value = (w, h)
        self.program["time"].value = time
        self.program["openTime"].value = -1.0 if open_time is None else float(open_time)
        self.program["halos"].value = 0
        self.clouds[0].render(gl.POINTS)
        ctx.screen.depth_mask = False
        ctx.depth_func = "<="
        ctx.blend_func = gl.SRC_ALPHA, gl.ONE
        self.program["halos"].value = 1
        self.clouds[1].render(gl.POINTS)
        ctx.depth_func = "<"


def play():
    if not glfw.init():
        raise SystemExit("Could not initialize GLFW. Open the animation in a desktop session.")
    try:
        monitor = glfw.get_primary_monitor()
        if not monitor:
            raise SystemExit("No display is available.")
        mode = glfw.get_video_mode(monitor)
        if not mode:
            raise SystemExit("Could not determine the display mode.")
        mx, my, mw, mh = glfw.get_monitor_workarea(monitor)
        wide = max(1, min(80, (mw - 48) // 16, (mh - 96) // 9))
        tall = max(1, min(90, (mh - 96) // 16, (mw - 48) // 9))
        formats = [(16 * wide, 9 * wide), (9 * tall, 16 * tall)]
        macos = sys.platform == "darwin"
        major, minor = (4, 1) if macos else (3, 3)
        glfw.window_hint(glfw.CONTEXT_VERSION_MAJOR, major)
        glfw.window_hint(glfw.CONTEXT_VERSION_MINOR, minor)
        glfw.window_hint(glfw.OPENGL_PROFILE, glfw.OPENGL_CORE_PROFILE)
        if macos:
            glfw.window_hint(glfw.OPENGL_FORWARD_COMPAT, glfw.TRUE)
            glfw.window_hint(glfw.COCOA_RETINA_FRAMEBUFFER, glfw.TRUE)
        glfw.window_hint(glfw.DEPTH_BITS, 24)
        window = glfw.create_window(*formats[0], "Christmas Inside Code", None, None)
        if not window:
            raise SystemExit(f"Could not create an OpenGL {major}.{minor} core window.")
        glfw.make_context_current(window)
        glfw.swap_interval(1)
        can_position = not hasattr(glfw, "get_platform") or glfw.get_platform() != glfw.PLATFORM_WAYLAND
        saved_pos = (mx + (mw - formats[0][0]) // 2, my + (mh - formats[0][1]) // 2)
        if can_position:
            glfw.set_window_pos(window, *saved_pos)
        renderer = Renderer()
        portrait = fullscreen = paused = False
        open_time = None
        previous = perf_counter()
        elapsed = 0.0

        def open_gift():
            nonlocal open_time
            if open_time is None and elapsed >= 15.8:
                open_time = elapsed

        def on_mouse(win, button, action, mods):
            if button == glfw.MOUSE_BUTTON_LEFT and action == glfw.PRESS:
                open_gift()

        def on_key(win, key, scancode, action, mods):
            nonlocal portrait, fullscreen, paused, previous, elapsed, saved_pos, open_time
            if action != glfw.PRESS:
                return
            if key == glfw.KEY_ESCAPE:
                glfw.set_window_should_close(win, True)
            elif key == glfw.KEY_ENTER:
                open_gift()
            elif key == glfw.KEY_SPACE:
                now = perf_counter()
                if not paused:
                    elapsed += now - previous
                previous = now
                paused = not paused
            elif key in (glfw.KEY_R, glfw.KEY_HOME):
                elapsed = 0.0
                open_time = None
                previous = perf_counter()
            elif key == glfw.KEY_END:
                elapsed = FINALE
                previous = perf_counter()
            elif key == glfw.KEY_RIGHT:
                elapsed += 1.0
            elif key == glfw.KEY_LEFT:
                elapsed = max(0.0, elapsed - 1.0)
            elif key == glfw.KEY_B:
                renderer.background = (renderer.background + 1) % 3
            elif key == glfw.KEY_V:
                portrait = not portrait
            elif key in (glfw.KEY_F, glfw.KEY_F11):
                fullscreen = not fullscreen
                if fullscreen:
                    saved_pos = glfw.get_window_pos(win)
                    glfw.set_window_monitor(win, monitor, 0, 0, mode.size.width, mode.size.height, mode.refresh_rate)
                else:
                    glfw.set_window_monitor(win, None, *saved_pos, *formats[0], 0)

        glfw.set_mouse_button_callback(window, on_mouse)
        glfw.set_key_callback(window, on_key)

        while not glfw.window_should_close(window):
            now = perf_counter()
            if not paused:
                elapsed += now - previous
            previous = now
            w, h = glfw.get_framebuffer_size(window)
            renderer.draw(w, h, elapsed, portrait, open_time)
            glfw.swap_buffers(window)
            glfw.poll_events()
    finally:
        glfw.terminate()


if __name__ == "__main__":
    play()
