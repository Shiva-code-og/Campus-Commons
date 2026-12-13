#!/usr/bin/env python3
"""GitCraft block texture pack: original 16 px pixel art, painted in code.

    python make_atlas.py                 writes atlas.png, atlas-height.png and atlas.json next to this file
    python make_atlas.py --preview DIR   also writes preview sheets (tiles x8, tiling, mock scenes) into DIR

Every tile is built from deliberate shapes (brick courses, boards, stones, tufts) on a 16x16 grid.
Each pixel stores a shade ramp, an index into that ramp, an alpha and a height (0 = seam, 255 = raised).
Light comes from the top-left: top/left edges of raised shapes step one shade up, bottom/right edges
one shade down. Ramps are hue-shifted (shadows cooler and purpler, highlights warmer).
Patterns wrap on a torus, so every tile repeats without seams.

Requires Pillow. No third-party art is used; everything here is original.
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

S = 16
HERE = os.path.dirname(os.path.abspath(__file__))


def ramp(*hexes):
    return tuple(tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in hexes)


# Shade ramps, dark to light. Comments give the anchor colour each ramp is built around.
STONE = ramp('#24262F', '#333743', '#444A56', '#56616B', '#68727A', '#7E8787', '#9A9C94')    # stone grey #56616B
GUN = ramp('#0B0D13', '#12161D', '#191F28', '#202833', '#2B3542', '#3B4755', '#53606D', '#717D88')  # gunmetal #202833
LAB = ramp('#33262B', '#4A3734', '#644A3F', '#7D5E4B', '#967358', '#AD8A68', '#C3A27D')      # warm tan-brown brick
LAB_R = ramp('#35252A', '#4D3532', '#68463B', '#825847', '#9A6C54', '#B18364', '#C69B78')    # redder brick variant
LAB_Y = ramp('#342A2D', '#4C3D38', '#665243', '#806852', '#997E62', '#B09574', '#C6AC8A')    # dustier brick variant
LABD = ramp('#1A1418', '#261C21', '#33272A', '#433231', '#553F39', '#6A5045', '#806453')     # dark pillar brick
FLOOR = ramp('#262632', '#353544', '#454556', '#575768', '#6A6979', '#817E8A', '#9D98A0')    # polished slate
FLOOR_B = ramp('#232430', '#31323F', '#40414F', '#505160', '#626271', '#787683', '#938E97')  # checker partner
OAK = ramp('#3A2320', '#55332A', '#714630', '#8D5C37', '#A87442', '#C18E50', '#D8AB67')
DARK = ramp('#160F18', '#22171D', '#302220', '#412F26', '#543E2E', '#6A5037', '#816543')
BARK = ramp('#1C1519', '#2B201F', '#3B2D25', '#4E3D2E', '#635039', '#7A6446', '#917A56')
RING = ramp('#5C3D2B', '#795334', '#956A3F', '#AF844D', '#C69D5E', '#D9B574', '#E8C98B')
GRASS = ramp('#143331', '#1C4A35', '#27643A', '#387E3F', '#4F9844', '#6CB04B', '#93C756')
LEAF = ramp('#0B2125', '#12342D', '#1B4932', '#276236', '#377B3B', '#4F9442', '#70AE4D')
DIRT = ramp('#2D1F29', '#43302E', '#5C4033', '#76543D', '#8F6849', '#A87F58', '#BF986B')
SAND = ramp('#8A7357', '#A48A66', '#BBA073', '#CFB582', '#DCC492', '#E8D4A6', '#F3E4BF')
SNOW = ramp('#8B98B4', '#A7B4CC', '#C1CCDF', '#D5DFEC', '#E5ECF5', '#F2F6FA', '#FFFFFF')
WATER = ramp('#0D244E', '#13356D', '#1A488A', '#205DA4', '#2A73BB', '#4090CE', '#69AEE0', '#97CEF0')
ROOF = ramp('#1F0F17', '#32161C', '#481E20', '#5F2825', '#77342B', '#8F4433', '#A7593F')
ROOF_B = ramp('#21121A', '#36191D', '#4C2422', '#633027', '#7B3E2E', '#934F37', '#AA6544')    # browner shakes
ORANGE = ramp('#5A2312', '#8E3815', '#C9561A', '#FF8A1A', '#FFAA33', '#FFC966', '#FFE7A6', '#FFF8E0')  # Git orange
BLUE = ramp('#082A55', '#0A5590', '#008FD0', '#00C8FF', '#6FE3FF', '#C2F4FF')                  # energy blue
SUCCESS = ramp('#0F5A34', '#1F9E52', '#39E875', '#9CF5B8')                                       # success green
GLASS = ramp('#5E8796', '#86AEBC', '#A9D3E0', '#CBE6EE', '#E9F6FA', '#FFFFFF')

PALETTE = {
    'stone': STONE, 'gunmetal': GUN, 'lab_brick': LAB, 'lab_brick_red': LAB_R, 'lab_brick_dusty': LAB_Y,
    'lab_brick_dark': LABD, 'floor': FLOOR, 'floor_b': FLOOR_B, 'oak': OAK, 'dark_wood': DARK, 'bark': BARK,
    'rings': RING, 'grass': GRASS, 'leaves': LEAF, 'dirt': DIRT, 'sand': SAND, 'snow': SNOW, 'water': WATER,
    'roof': ROOF, 'roof_b': ROOF_B, 'git_orange': ORANGE, 'energy_blue': BLUE, 'success_green': SUCCESS, 'glass': GLASS,
}


def h01(x, y, seed):
    """Deterministic hash in [0, 1) for jitter, so the pack is identical on every run."""
    n = ((x * 73856093) ^ (y * 19349663) ^ (seed * 83492791)) & 0xFFFFFFFF
    n = (((n >> 16) ^ n) * 0x45D9F3B) & 0xFFFFFFFF
    n = (((n >> 16) ^ n) * 0x45D9F3B) & 0xFFFFFFFF
    return (((n >> 16) ^ n) & 0xFFFFFF) / 0x1000000


class Tile:
    def __init__(self, ramp_=None, i=0, h=128):
        self.r = [[ramp_] * S for _ in range(S)]
        self.i = [[i] * S for _ in range(S)]
        self.a = [[255 if ramp_ else 0] * S for _ in range(S)]
        self.h = [[h if ramp_ else 0] * S for _ in range(S)]

    def set(self, x, y, ramp_, i, h=None, a=255):
        x %= S; y %= S
        self.r[y][x] = ramp_
        self.i[y][x] = max(0, min(len(ramp_) - 1, i))
        self.a[y][x] = a
        if h is not None:
            self.h[y][x] = h

    def shade(self, x, y, d, h=None):
        x %= S; y %= S
        if self.r[y][x] is None:
            return
        self.i[y][x] = max(0, min(len(self.r[y][x]) - 1, self.i[y][x] + d))
        if h is not None:
            self.h[y][x] = h

    def clear(self, x, y):
        x %= S; y %= S
        self.r[y][x] = None; self.a[y][x] = 0; self.h[y][x] = 0

    def idx(self, x, y):
        return self.i[y % S][x % S]

    def copy(self):
        t = Tile()
        t.r = [row[:] for row in self.r]; t.i = [row[:] for row in self.i]
        t.a = [row[:] for row in self.a]; t.h = [row[:] for row in self.h]
        return t

    def image(self):
        img = Image.new('RGBA', (S, S))
        img.putdata([(0, 0, 0, 0) if self.r[y][x] is None or self.a[y][x] == 0
                     else self.r[y][x][self.i[y][x]] + (self.a[y][x],)
                     for y in range(S) for x in range(S)])
        return img

    def height_image(self):
        img = Image.new('L', (S, S))
        img.putdata([max(0, min(255, int(self.h[y][x]))) for y in range(S) for x in range(S)])
        return img


def wrap(cells):
    return {(x % S, y % S) for x, y in cells}


def bevel(t, cells, ramp_, base, h=190, light=1, dark=1, peak=0):
    """Paint cells as one raised shape lit from the top-left."""
    cells = wrap(cells)
    for x, y in cells:
        score = ((x, (y - 1) % S) not in cells) + (((x - 1) % S, y) not in cells) \
            - ((x, (y + 1) % S) not in cells) - (((x + 1) % S, y) not in cells)
        i = base + (light + (peak if score == 2 else 0) if score > 0 else -dark if score < 0 else 0)
        t.set(x, y, ramp_, i, h)
    return cells


def cast_shadow(t, cells, d=-1, skip=()):
    """Darken the pixels just below and right of a shape (only where nothing else was drawn)."""
    cells = wrap(cells)
    done = set()
    for x, y in cells:
        for p in (((x + 1) % S, y), (x, (y + 1) % S), ((x + 1) % S, (y + 1) % S)):
            if p not in cells and p not in done and p not in skip:
                done.add(p)
                t.shade(p[0], p[1], d)


def toroidal_labels(seeds, sx=1.0, sy=1.0):
    labels = [[0] * S for _ in range(S)]
    for y in range(S):
        for x in range(S):
            best, bid = 1e9, 0
            for k, (px, py) in enumerate(seeds):
                dx = abs(x - px); dx = min(dx, S - dx)
                dy = abs(y - py); dy = min(dy, S - dy)
                d = (dx * sx) ** 2 + (dy * sy) ** 2
                if d < best:
                    best, bid = d, k
            labels[y][x] = bid
    return labels


def stones(t, seeds, materials, gap, gap_i, round_corners=True, h_stone=200, sx=1.0, sy=1.0):
    """Packed stones (Voronoi on a torus) with 1 px gaps, top-left bevel and rounded corners."""
    L = toroidal_labels(seeds, sx, sy)
    lab = lambda x, y: L[y % S][x % S]
    is_gap = [[lab(x, y) != lab(x + 1, y) or lab(x, y) != lab(x, y + 1) for x in range(S)] for y in range(S)]
    g = lambda x, y: is_gap[y % S][x % S]
    for y in range(S):
        for x in range(S):
            if g(x, y):
                t.set(x, y, gap, gap_i, 30)
                continue
            r, base = materials[lab(x, y) % len(materials)]
            up, lf, dn, rt = g(x, y - 1), g(x - 1, y), g(x, y + 1), g(x + 1, y)
            if round_corners and ((up and lf) or (dn and rt)):
                t.set(x, y, gap, gap_i + 1, 70)
                continue
            score = up + lf - dn - rt
            i = base + (1 if score > 0 else -1 if score < 0 else 0)
            t.set(x, y, r, i, h_stone - 40 * (score < 0) + 20 * (score > 0))
    return L


# --------------------------------------------------------------------------------------------- tiles

def dirt():
    t = Tile(DIRT, 3, 120)
    # Even scatter of small darker crumbs and lighter grains on a staggered lattice.
    for gy in range(4):
        for gx in range(4):
            x = gx * 4 + gy + int(h01(gx, gy, 1) * 2)       # lattice (4i + j, 4j): even coverage, wraps
            y = gy * 4 + int(h01(gx, gy, 2) * 3)
            t.set(x, y, DIRT, 2, 90)
            if h01(gx, gy, 3) > .5:
                t.set(x + 1, y, DIRT, 2, 90)
            t.set(x - 1, y - 1, DIRT, 4, 140)
            if h01(gx, gy, 4) > .6:
                t.set(x + 2, y + 2, DIRT, 4, 140)
    # A few pebbles with a lit top-left and a soft shadow.
    for cells in ([(2, 2), (3, 2), (2, 3), (3, 3)], [(11, 5), (12, 5)], [(6, 9), (7, 9), (6, 10)],
                  [(13, 11), (14, 11), (13, 12), (14, 12)], [(1, 13), (2, 13)], [(9, 14)]):
        bevel(t, cells, DIRT, 4, 175, light=1, dark=1)
        cast_shadow(t, cells, -1)
    return t


def grass_top():
    t = Tile(GRASS, 3, 128)
    # Tufts on a staggered lattice: lit blade, brighter tip, shadow at the root.
    for gy in range(4):
        for gx in range(4):
            x = gx * 4 + (2 if gy % 2 else 0) + int(h01(gx, gy, 11) * 2)
            y = gy * 4 + gx + int(h01(gx, gy, 12) * 2)      # slanted lattice: no calm row at the tile edge
            t.set(x, y + 1, GRASS, 2, 90)
            t.set(x, y, GRASS, 4, 160)
            t.set(x + 1, y - 1, GRASS, 5 if h01(gx, gy, 13) > .6 else 4, 180)
            if h01(gx, gy, 14) > .5:
                t.set(x - 1, y, GRASS, 4, 150)
                t.set(x - 1, y + 1, GRASS, 2, 90)
    # Two soft, darker clumps so the field is not perfectly even.
    for cells in ([(5, 6), (6, 6), (6, 7)], [(12, 13), (12, 14), (11, 14)]):
        for x, y in cells:
            if t.idx(x, y) == 3:
                t.set(x, y, GRASS, 2, 100)
    return t


def grass_side():
    t = dirt()
    depth = [4, 3, 3, 4, 5, 6, 4, 3, 3, 3, 4, 5, 7, 5, 3, 3]
    for x in range(S):
        d = depth[x]
        for y in range(d):
            i = 5 if y == 0 else 4 if y == 1 else 3
            if y == d - 1 and d >= 4:
                i = 2
            t.set(x, y, GRASS, i, 175 - y * 5)
        t.set(x, d, DIRT, 1, 60)
    for x, y in ((2, 0), (9, 0), (14, 0)):
        t.set(x, y, GRASS, 4)
    for x, y in ((1, 1), (7, 1), (12, 2)):
        t.set(x, y, GRASS, 5)
    return t


def stone():
    t = Tile(STONE, 3, 140)
    # Broad, slightly raised lumps: flat lit top, one-pixel shadow along the bottom/right.
    lumps = [
        [(x, 1) for x in range(2, 7)] + [(x, 2) for x in range(1, 8)],
        [(x, 4) for x in range(10, 14)] + [(x, 5) for x in range(9, 15)] + [(x, 6) for x in range(10, 13)],
        [(x, 8) for x in range(3, 6)] + [(x, 9) for x in range(2, 8)],
        [(x, 11) for x in range(11, 16)] + [(x, 12) for x in range(10, 17)],
        [(x, 14) for x in range(4, 9)],
    ]
    for cells in lumps:
        bevel(t, cells, STONE, 4, 175, light=0, dark=1)
        cast_shadow(t, cells, -1)
    # Fine cracks and pits with a lit lower-right rim.
    for x, y in ((9, 1), (3, 12), (14, 8), (7, 6)):
        t.set(x, y, STONE, 1, 60)
        t.shade(x + 1, y, +1); t.shade(x, y + 1, +1)
    for x, y in ((12, 15), (13, 0), (13, 1)):
        t.set(x, y, STONE, 2, 90)
    return t


def cobble():
    t = Tile(STONE, 3)
    seeds = [(3, 3), (9, 1), (14, 4), (6, 8), (12, 10), (1, 11), (8, 14), (15, 15)]
    mats = [(STONE, 3), (STONE, 4), (STONE, 3), (STONE, 4), (STONE, 3), (STONE, 4), (STONE, 4), (STONE, 3)]
    stones(t, seeds, mats, STONE, 1, sx=1.0, sy=1.15)
    for x, y in ((3, 4), (10, 2), (6, 9), (12, 11)):
        if t.idx(x, y) in (3, 4):
            t.shade(x, y, -1)
    return t


def brick_wall(t, course_h, brick_w, offset, pick, mortar, mortar_i, chips=()):
    """Brick courses: 1 px mortar on the bottom and right of every brick, bevelled faces."""
    for row in range(S // course_h):
        y0 = row * course_h
        off = offset if row % 2 else 0
        for b in range(S // brick_w):
            x0 = b * brick_w + off
            r, base = pick(row, b)
            for dy in range(course_h):
                for dx in range(brick_w):
                    x, y = x0 + dx, y0 + dy
                    if dy == course_h - 1 or dx == brick_w - 1:
                        t.set(x, y, mortar, mortar_i, 30)
                        continue
                    score = (dy == 0) + (dx == 0) - (dy == course_h - 2) - (dx == brick_w - 2)
                    i = base + (1 if score > 0 else -1 if score < 0 else 0)
                    t.set(x, y, r, i, 210 + 25 * (score > 0) - 25 * (score < 0))
    for x, y, d in chips:
        t.shade(x, y, d, 120 if d < 0 else None)


def stone_brick():
    t = Tile(STONE, 3)
    brick_wall(t, 8, 16, 8, lambda row, b: (STONE, 3), STONE, 1,
               chips=[(10, 2, -1), (11, 3, -1), (11, 4, -1),            # hairline crack, top brick
                      (3, 4, 1), (4, 4, 1), (2, 12, -1), (3, 12, -1),   # worn patch / scuff
                      (13, 10, -1), (6, 11, 1)])
    return t


def lab_brick():
    t = Tile(LAB, 3)
    variants = [LAB, LAB_R, LAB, LAB_Y, LAB_R, LAB, LAB_Y, LAB]
    brick_wall(t, 4, 8, 4, lambda row, b: (variants[(row * 2 + b) % 8], 3), LAB, 1,
               chips=[(2, 1, -1), (12, 5, -1), (5, 9, -1), (10, 13, 1), (14, 9, 1)])
    return t


def lab_brick_dark():
    t = Tile(LABD, 3)
    brick_wall(t, 4, 8, 4, lambda row, b: (LABD, 3 + (1 if (row + b) % 3 == 0 else 0)), LABD, 0,
               chips=[(3, 2, -1), (11, 6, -1), (6, 13, 1)])
    return t


def lab_floor():
    t = Tile(FLOOR, 3)
    for ty in range(2):
        for tx in range(2):
            r = FLOOR if (tx + ty) % 2 == 0 else FLOOR_B
            for dy in range(8):
                for dx in range(8):
                    x, y = tx * 8 + dx, ty * 8 + dy
                    if dx == 7 or dy == 7:
                        t.set(x, y, FLOOR, 1, 40)
                        continue
                    score = (dy == 0) + (dx == 0) - (dy == 6) - (dx == 6)
                    i = 3 + (1 if score > 0 else -1 if score < 0 else 0)
                    t.set(x, y, r, i, 200)
            # Polished sheen: a short diagonal glint near the lit corner.
            for dx, dy in ((4, 1), (3, 2), (2, 3), (5, 1) if (tx + ty) % 2 else (1, 4)):
                t.shade(tx * 8 + dx, ty * 8 + dy, +1)
    return t


def planks(r, seams, grain_seed):
    t = Tile(r, 3, 190)
    for b in range(4):
        y0 = b * 4
        for x in range(S):
            t.set(x, y0, r, 4, 205)
            t.set(x, y0 + 3, r, 1, 40)
        sx = seams[b]
        for dy in range(3):
            t.set(sx, y0 + dy, r, 1, 50)
            t.set(sx - 1, y0 + dy, r, 2 if dy else 3, 180)
            t.set(sx + 1, y0 + dy, r, 4, 200)
        t.set(sx - 2, y0 + 1, r, 0, 150)   # nails either side of the board joint
        t.set(sx + 3, y0 + 1, r, 0, 150)
        # Grain: one or two thin darker streaks per board, kept away from the joint.
        for k in range(2):
            n = 3 + int(h01(b, k, grain_seed) * 3)
            start = sx + 5 + int(h01(b, k, grain_seed + 1) * 4) + k * 5
            row = y0 + 1 + (k + b) % 2
            for j in range(n):
                x = start + j
                if (x - sx) % S in (0, 1, S - 1, S - 2, 3):
                    break
                t.set(x, row, r, 2, 170)
    return t


def oak_planks():
    return planks(OAK, [11, 4, 14, 7], 21)


def dark_planks():
    return planks(DARK, [6, 13, 2, 10], 31)


def log_side():
    t = Tile(BARK, 3, 170)
    furrows = [
        (0, [0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]),
        (4, [0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0]),
        (8, [1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1]),
        (12, [0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 0]),
    ]
    for fx, wob in furrows:
        for y in range(S):
            x = fx + wob[y]
            t.set(x, y, BARK, 1, 40)
            t.set(x + 1, y, BARK, 4, 200)
            t.set(x - 1, y, BARK, 2, 150)
    for x, y in ((2, 6), (6, 13), (10, 3), (14, 10)):
        t.set(x, y, BARK, 1, 80); t.set(x, y + 1, BARK, 4, 190)
    return t


def log_top():
    t = Tile(RING, 4, 180)
    for y in range(S):
        for x in range(S):
            dx, dy = x - 7.5, y - 7.5
            d = max(abs(dx), abs(dy)) * .3 + math.hypot(dx, dy) * .7
            if x in (0, 15) or y in (0, 15):
                i = 4 if (x == 0 or y == 0) else 2
                t.set(x, y, BARK, i, 150)
            elif d >= 6.4:
                t.set(x, y, RING, 2, 165)
            elif 4.6 <= d < 5.4 or 2.4 <= d < 3.2:
                t.set(x, y, RING, 3, 170)
            elif d < 1.0:
                t.set(x, y, RING, 2, 160)
            else:
                t.set(x, y, RING, 5 if (dx < 0 and dy < 0 and d < 4.6) else 4, 185)
    for x, y in ((9, 6), (10, 5), (11, 4), (12, 3)):
        t.set(x, y, RING, 1, 100)
    return t


def leaves():
    t = Tile(LEAF, 1, 90)
    # Rounded leaf clumps on a staggered lattice; dark canopy shows in the gaps.
    shapes = [
        [(1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (3, 1), (1, 2), (2, 2)],
        [(1, 0), (0, 1), (1, 1), (2, 1), (0, 2), (1, 2), (2, 2), (1, 3)],
        [(0, 0), (1, 0), (0, 1), (1, 1), (2, 1), (1, 2), (2, 2)],
        [(1, 0), (2, 0), (0, 1), (1, 1), (2, 1), (1, 2), (2, 2), (2, 3)],
    ]
    painted = set()
    # Lattice (4i, i + 4j) wraps cleanly on 16 px and avoids horizontal banding.
    for gy in range(4):
        for gx in range(4):
            x0 = gx * 4 + int(h01(gx, gy, 41) * 2)
            y0 = gy * 4 + gx + int(h01(gx, gy, 42) * 2)
            cells = [(x0 + cx, y0 + cy) for cx, cy in shapes[int(h01(gx, gy, 43) * 4)]]
            cells = [c for c in cells if (c[0] % S, c[1] % S) not in painted]
            tone = 4 if h01(gx, gy, 44) > .35 else 3
            painted |= bevel(t, cells, LEAF, tone, 190, light=1, dark=1, peak=0)
    # Holes: gap pixels well away from each other become fully transparent (alpha 0).
    gaps = sorted(((x, y) for y in range(S) for x in range(S) if (x, y) not in painted),
                  key=lambda p: h01(p[0], p[1], 49))
    picked = []
    for x, y in gaps:
        far = all(min(abs(x - px), S - abs(x - px)) + min(abs(y - py), S - abs(y - py)) >= 6 for px, py in picked)
        if far and len(picked) < 6:
            picked.append((x, y))
    for n, (x, y) in enumerate(picked):
        t.clear(x, y)
        nb = ((x + 1) % S, y) if n % 2 else (x, (y + 1) % S)
        if n % 3 == 0 and nb not in painted:
            t.clear(*nb)
    return t


def glass():
    t = Tile()
    for y in range(S):
        for x in range(S):
            t.set(x, y, GLASS, 2, 90, a=46)
    for k in range(S):
        t.set(k, 0, GLASS, 4, 200); t.set(0, k, GLASS, 4, 200)
        t.set(k, 15, GLASS, 1, 190); t.set(15, k, GLASS, 1, 190)
    t.set(15, 0, GLASS, 3, 200); t.set(0, 15, GLASS, 3, 200)
    for k in range(S - 2):
        t.set(1 + k, 1, GLASS, 3, 120, a=90)
        t.set(1, 1 + k, GLASS, 3, 120, a=90)
    for x, y, a in ((3, 7, 170), (4, 6, 190), (5, 5, 200), (6, 4, 190), (7, 3, 170),
                    (3, 10, 120), (4, 9, 140), (5, 8, 120),
                    (11, 13, 110), (12, 12, 130), (13, 11, 110)):
        t.set(x, y, GLASS, 5, 110, a=a)
    return t


def sand():
    t = Tile(SAND, 3, 128)
    for y0, ph in ((2, 0), (7, 6), (12, 11)):
        for x in range(S):
            y = y0 + (1 if (x + ph) % 16 in range(5, 11) else 0)
            t.set(x, y, SAND, 4, 150)
            if (x + ph) % 4 != 1:
                t.set(x, y + 1, SAND, 2, 110)
    for gy in range(4):
        for gx in range(4):
            x = gx * 4 + int(h01(gx, gy, 51) * 4)
            y = gy * 4 + int(h01(gx, gy, 52) * 4)
            if t.idx(x, y) == 3:
                t.set(x, y, SAND, 5 if h01(gx, gy, 53) > .5 else 2, 130)
    return t


def snow():
    t = Tile(SNOW, 4, 140)
    for x0, y0, n in ((2, 3, 6), (10, 7, 5), (0, 12, 4), (8, 14, 6), (13, 1, 4)):
        for k in range(n):
            t.set(x0 + k, y0, SNOW, 3, 120)
            if 0 < k < n - 1:
                t.set(x0 + k + 1, y0 - 1, SNOW, 5, 150)
    for gy in range(4):
        for gx in range(4):
            x = gx * 4 + (2 if gy % 2 else 0) + int(h01(gx, gy, 61) * 2)
            y = gy * 4 + 1 + int(h01(gx, gy, 62) * 2)
            if t.idx(x, y) == 4:
                t.set(x, y, SNOW, 6 if h01(gx, gy, 63) > .45 else 3, 150)
    return t


def water():
    t = Tile(WATER, 3, 128)
    # Deeper, darker swells: soft lens shapes, two rows thick.
    for x0, y0, n in ((2, 4, 7), (11, 9, 6), (4, 13, 6), (12, 0, 5)):
        for k in range(n):
            t.set(x0 + k, y0, WATER, 2, 110)
            if 0 < k < n - 1:
                t.set(x0 + k, y0 + 1, WATER, 2, 110)
    # Wave crests: little arcs with a bright top and a darker trough beneath.
    for x0, y0 in ((1, 2), (9, 3), (5, 8), (13, 7), (0, 12), (9, 14)):
        t.set(x0, y0 + 1, WATER, 4, 140)
        t.set(x0 + 1, y0, WATER, 5, 160); t.set(x0 + 2, y0, WATER, 5, 160)
        t.set(x0 + 3, y0 + 1, WATER, 4, 140)
        t.set(x0 + 1, y0 + 1, WATER, 3); t.set(x0 + 2, y0 + 1, WATER, 3)
    return t


def gravel_path():
    t = Tile(DIRT, 2)
    seeds = [(1, 1), (6, 0), (11, 2), (14, 6), (3, 5), (8, 5), (12, 10), (1, 10), (6, 9), (9, 13),
             (4, 14), (15, 14), (10, 8)]
    mats = [(STONE, 4), (SAND, 1), (DIRT, 4), (STONE, 3), (SAND, 2), (DIRT, 5), (STONE, 4)]
    stones(t, seeds, mats, DIRT, 2, h_stone=180)
    return t


def metal_panel():
    t = Tile(GUN, 4, 170)
    for k in range(S):
        t.set(k, 0, GUN, 6, 200); t.set(0, k, GUN, 6, 200)
        t.set(k, 15, GUN, 1, 30); t.set(15, k, GUN, 1, 30)
        if 0 < k < 15:
            t.set(k, 1, GUN, 5, 190); t.set(1, k, GUN, 5, 190)
            t.set(k, 14, GUN, 3, 150); t.set(14, k, GUN, 3, 150)
    t.set(15, 0, GUN, 3); t.set(0, 15, GUN, 3)
    # Recessed centre plate: inverted bevel (dark top-left, lit bottom-right).
    for k in range(5, 11):
        t.set(k, 4, GUN, 2, 120); t.set(4, k, GUN, 2, 120)
        t.set(k, 11, GUN, 5, 140); t.set(11, k, GUN, 5, 140)
    t.set(4, 4, GUN, 2); t.set(11, 11, GUN, 5)
    t.set(11, 4, GUN, 4); t.set(4, 11, GUN, 4)
    for x in range(5, 11):
        for y in range(5, 11):
            t.set(x, y, GUN, 3, 130)
    for x, y in ((9, 6), (8, 7), (7, 8)):       # faint brushed glint on the plate
        t.set(x, y, GUN, 4, 130)
    for x, y in ((2, 2), (12, 2), (2, 12), (12, 12)):
        t.set(x, y, GUN, 7, 230); t.set(x + 1, y, GUN, 5, 220)
        t.set(x, y + 1, GUN, 5, 220); t.set(x + 1, y + 1, GUN, 2, 200)
    return t


def roof_shingles():
    # Two courses of tall wooden shakes (4 px wide, 8 px tall), the second course offset by 2.
    # Each shake: deep shadow under the course above, lit left edge, gap on the right,
    # a rounded lit lip at the bottom and one grain line.
    t = Tile(ROOF, 3, 180)
    for row in range(2):
        y0 = row * 8
        off = 2 if row % 2 else 0
        for b in range(4):
            x0 = b * 4 + off
            r = ROOF_B if (b + row) % 3 == 1 else ROOF
            base = 3 + (1 if (b * 2 + row) % 4 == 0 else 0)
            for dy in range(8):
                for dx in range(4):
                    x, y = x0 + dx, y0 + dy
                    if dx == 3:
                        i, h = base - 2, 50                  # gap between shakes
                    elif dy == 0:
                        i, h = base - 2, 70                  # shadow cast by the course above
                    elif dy == 1:
                        i, h = base - 1, 120
                    elif dy == 7:
                        i, h = (base + 1, 220) if dx == 1 else (base, 200) if dx == 0 else (base - 1, 170)  # rounded lip
                    elif dy == 6 and dx == 2:
                        i, h = base - 1, 175
                    elif dx == 0:
                        i, h = base + 1, 190
                    else:
                        i, h = base, 160 + dy * 8
                    t.set(x, y, r, i, h)
            gx = x0 + 1 + (b + row) % 2                       # grain line
            for dy in (3, 4) if b % 2 else (4, 5, 6):
                t.shade(gx, y0 + dy, -1)
    return t


def lamp():
    t = Tile(GUN, 3, 200)
    cx = cy = 7.5
    for y in range(S):
        for x in range(S):
            if x in (0, 15) or y in (0, 15):
                t.set(x, y, GUN, 1, 160)
            elif x == 1 or y == 1:
                t.set(x, y, GUN, 5, 220)
            elif x == 14 or y == 14:
                t.set(x, y, GUN, 2, 200)
            elif x in (7, 8) or y in (7, 8):
                t.set(x, y, GUN, 4 if (x == 7 or y == 7) else 3, 200)
            else:
                d = math.hypot(x - cx, y - cy)
                i = 7 if d < 2.6 else 6 if d < 3.8 else 5 if d < 5.0 else 4 if d < 6.0 else 3
                t.set(x, y, ORANGE, i, 90)
    for x, y in ((2, 2), (13, 2), (2, 13), (13, 13)):
        t.shade(x, y, -1)
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        t.set(x, y, GUN, 6, 230)
    return t


def flower():
    t = Tile()
    # Stem and two leaves.
    for y in range(8, 16):
        t.set(7 if y < 12 else 8, y, GRASS, 3 if y % 3 else 4, 160)
    for x, y, i in ((5, 11, 4), (6, 11, 3), (6, 12, 2), (9, 9, 4), (10, 9, 5), (9, 10, 3), (10, 8, 4)):
        t.set(x, y, GRASS, i, 170)
    # Head: a round orange bloom with a cream centre, lit from the top-left.
    head = [(6, 1), (7, 1), (8, 1),
            (5, 2), (6, 2), (7, 2), (8, 2), (9, 2),
            (4, 3), (5, 3), (6, 3), (7, 3), (8, 3), (9, 3), (10, 3),
            (4, 4), (5, 4), (6, 4), (7, 4), (8, 4), (9, 4), (10, 4),
            (4, 5), (5, 5), (6, 5), (7, 5), (8, 5), (9, 5), (10, 5),
            (5, 6), (6, 6), (7, 6), (8, 6), (9, 6),
            (6, 7), (7, 7), (8, 7)]
    bevel(t, head, ORANGE, 4, 200, light=1, dark=1, peak=1)
    for x, y in ((7, 2), (4, 4), (10, 4), (7, 6)):
        t.shade(x, y, -1)            # notches between petals
    t.set(7, 4, ORANGE, 7, 220); t.set(6, 4, ORANGE, 6, 215); t.set(7, 3, ORANGE, 6, 215)
    t.set(8, 4, ORANGE, 5, 210); t.set(7, 5, ORANGE, 5, 210)
    # A small blue bud on its own stem.
    for y in range(11, 16):
        t.set(12, y, GRASS, 3, 150)
    t.set(12, 9, BLUE, 4, 190); t.set(13, 9, BLUE, 3, 190); t.set(12, 10, BLUE, 2, 185); t.set(13, 10, BLUE, 2, 185)
    t.set(11, 13, GRASS, 4, 160)
    return t


def block_frame():
    t = Tile()
    for y in range(S):
        for x in range(S):
            ring = min(x, y, 15 - x, 15 - y)
            if ring == 0:
                t.set(x, y, GUN, 0, 120)
            elif ring == 1:
                lit = (x == 1 or y == 1) and not (x == 14 or y == 14)
                t.set(x, y, GUN, 5 if lit else 3, 220)
            elif ring == 2:
                t.set(x, y, GUN, 1, 140)
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        t.set(x, y, GUN, 7 if (x, y) == (1, 1) else 6, 240)
    return t


TILES = [
    ('grass_top', grass_top), ('grass_side', grass_side), ('dirt', dirt), ('stone', stone),
    ('cobble', cobble), ('stone_brick', stone_brick), ('lab_brick', lab_brick), ('lab_brick_dark', lab_brick_dark),
    ('lab_floor', lab_floor), ('oak_planks', oak_planks), ('dark_planks', dark_planks), ('log_side', log_side),
    ('log_top', log_top), ('leaves', leaves), ('glass', glass), ('sand', sand),
    ('snow', snow), ('water', water), ('gravel_path', gravel_path), ('metal_panel', metal_panel),
    ('roof_shingles', roof_shingles), ('lamp', lamp), ('flower', flower), ('block_frame', block_frame),
]
COLUMNS, ROWS = 8, 3


def build():
    atlas = Image.new('RGBA', (COLUMNS * S, ROWS * S), (0, 0, 0, 0))
    height = Image.new('L', (COLUMNS * S, ROWS * S), 0)
    index = {}
    for n, (name, paint) in enumerate(TILES):
        t = paint()
        pos = ((n % COLUMNS) * S, (n // COLUMNS) * S)
        atlas.paste(t.image(), pos)
        height.paste(t.height_image(), pos)
        index[name] = n
    meta = {'tileSize': S, 'columns': COLUMNS, 'rows': ROWS, 'tiles': index}
    return atlas, height, meta


def tile_of(atlas, meta, name):
    n = meta['tiles'][name]
    x, y = (n % meta['columns']) * S, (n // meta['columns']) * S
    return atlas.crop((x, y, x + S, y + S))


# ------------------------------------------------------------------------------------------ previews

def font(size):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def checker(w, h, a='#3A3F4A', b='#2E323B', cell=8):
    img = Image.new('RGBA', (w, h), a)
    d = ImageDraw.Draw(img)
    for y in range(0, h, cell):
        for x in range(0, w, cell):
            if (x // cell + y // cell) % 2:
                d.rectangle((x, y, x + cell - 1, y + cell - 1), fill=b)
    return img


def sheet_tiles(atlas, meta, out):
    z, pad, lab = 8, 12, 18
    cell_w, cell_h = S * z + pad, S * z + pad + lab
    img = Image.new('RGBA', (COLUMNS * cell_w + pad, ROWS * cell_h + pad), '#15181E')
    d = ImageDraw.Draw(img)
    f = font(13)
    for name, n in meta['tiles'].items():
        cx, cy = pad + (n % COLUMNS) * cell_w, pad + (n // COLUMNS) * cell_h
        img.alpha_composite(checker(S * z, S * z), (cx, cy))
        img.alpha_composite(tile_of(atlas, meta, name).resize((S * z, S * z), Image.NEAREST), (cx, cy))
        d.text((cx, cy + S * z + 2), name, fill='#E8E8E8', font=f)
    img.save(out)


def sheet_tiling(atlas, meta, names, out, cols=4):
    z, tx, ty, pad, lab = 4, 6, 4, 10, 16
    w, h = S * z * tx, S * z * ty
    rows = (len(names) + cols - 1) // cols
    img = Image.new('RGBA', (cols * (w + pad) + pad, rows * (h + pad + lab) + pad), '#15181E')
    d = ImageDraw.Draw(img)
    f = font(13)
    for k, name in enumerate(names):
        cx, cy = pad + (k % cols) * (w + pad), pad + (k // cols) * (h + pad + lab)
        img.alpha_composite(Image.new('RGBA', (w, h), '#7FA9C9' if name in ('leaves', 'glass', 'flower') else '#2E323B'), (cx, cy))
        t = tile_of(atlas, meta, name).resize((S * z, S * z), Image.NEAREST)
        for j in range(ty):
            for i in range(tx):
                img.alpha_composite(t, (cx + i * S * z, cy + j * S * z))
        d.text((cx, cy + h + 1), name, fill='#E8E8E8', font=f)
    img.save(out)


def shaded(img, f):
    r, g, b, a = img.split()
    return Image.merge('RGBA', [c.point(lambda v: int(v * f)) for c in (r, g, b)] + [a])


def draw_face(canvas, tex, O, U, V, f):
    pts = [O, (O[0] + S * U[0], O[1] + S * U[1]), (O[0] + S * V[0], O[1] + S * V[1]),
           (O[0] + S * (U[0] + V[0]), O[1] + S * (U[1] + V[1]))]
    minx, miny = math.floor(min(p[0] for p in pts)), math.floor(min(p[1] for p in pts))
    maxx, maxy = math.ceil(max(p[0] for p in pts)), math.ceil(max(p[1] for p in pts))
    det = U[0] * V[1] - U[1] * V[0]
    a, b = V[1] / det, -V[0] / det
    c = (V[1] * (minx - O[0]) - V[0] * (miny - O[1])) / det
    d_, e = -U[1] / det, U[0] / det
    f_ = (U[0] * (miny - O[1]) - U[1] * (minx - O[0])) / det
    face = tex.transform((maxx - minx, maxy - miny), Image.AFFINE, (a, b, c, d_, e, f_),
                         resample=Image.NEAREST, fillcolor=(0, 0, 0, 0))
    canvas.alpha_composite(shaded(face, f), (minx, miny))


def iso_scene(atlas, meta, blocks, sprites, k, nx, nz, ny, bg='#8DBBDD'):
    m = 8 * k
    W = (nx + nz) * S * k + 2 * m
    H = (nx + nz) * S * k // 2 + ny * S * k + 2 * m
    ox, oy = nz * S * k + m, ny * S * k + m
    P = lambda X, Y, Z: (ox + (X - Z) * S * k, oy + (X + Z) * S * k / 2 - Y * S * k)
    canvas = Image.new('RGBA', (W, H), bg)
    tex = {}
    T = lambda n: tex.setdefault(n, tile_of(atlas, meta, n))
    items = [(x + y + z, 0, (x, y, z, top, side)) for x, y, z, top, side in blocks]
    items += [(x + y + z + .5, 1, (x, y, z, name, None)) for x, y, z, name in sprites]
    for _, kind, (x, y, z, top, side) in sorted(items, key=lambda it: (it[0], it[1])):
        if kind == 1:
            spr = T(top).resize((S * k, S * k), Image.NEAREST)
            bx, by = P(x + .5, y, z + .5)
            canvas.alpha_composite(spr, (int(bx - S * k / 2), int(by - S * k)))
            continue
        draw_face(canvas, T(top), P(x, y + 1, z), (k, k / 2), (-k, k / 2), 1.0)
        draw_face(canvas, T(side), P(x, y + 1, z + 1), (k, k / 2), (0, k), .80)
        draw_face(canvas, T(side), P(x + 1, y + 1, z + 1), (k, -k / 2), (0, k), .62)
    return canvas


def diorama():
    blocks, sprites = [], []
    nx, nz = 9, 7
    for x in range(nx):
        for z in range(nz):
            if x <= 4 and z <= 3:
                blocks.append((x, 0, z, 'lab_floor', 'stone_brick'))
            elif x == 2 and z >= 4:
                blocks.append((x, 0, z, 'gravel_path', 'dirt'))
            elif x >= 7 and z >= 5:
                blocks.append((x, 0, z, 'water', 'water'))
            elif x >= 6 and z >= 4:
                blocks.append((x, 0, z, 'sand', 'sand'))
            else:
                blocks.append((x, 0, z, 'grass_top', 'grass_side'))
    for y in range(1, 4):
        for x in range(0, 5):
            name = 'lab_brick_dark' if x in (0, 4) else 'lab_brick'
            if (x, y) == (2, 2):
                name = 'glass'
            if (x, y) == (1, 2):
                name = 'lamp'
            blocks.append((x, y, 0, name, name))
        for z in range(1, 4):
            name = 'lab_brick_dark' if z == 3 else 'lab_brick'
            if (z, y) == (1, 2):
                name = 'block_frame'
            blocks.append((0, y, z, name, name))
    for x in range(0, 5):
        blocks.append((x, 4, 0, 'oak_planks', 'oak_planks'))
        blocks.append((x, 5, 0, 'roof_shingles', 'roof_shingles'))
    for z in range(1, 4):
        blocks.append((0, 4, z, 'dark_planks', 'dark_planks'))
    blocks += [(3, 1, 2, 'metal_panel', 'metal_panel'), (1, 1, 2, 'cobble', 'cobble'),
               (8, 1, 0, 'stone', 'stone'), (8, 2, 0, 'snow', 'snow'), (7, 1, 0, 'stone', 'stone'),
               (8, 1, 1, 'cobble', 'cobble')]
    for y in range(1, 4):
        blocks.append((6, y, 2, 'log_top', 'log_side'))
    for x, y, z in ((5, 3, 2), (7, 3, 2), (6, 3, 1), (6, 3, 3), (5, 4, 2), (7, 4, 2), (6, 4, 1), (6, 4, 3),
                    (6, 4, 2), (5, 4, 1), (7, 4, 3), (6, 5, 2), (7, 3, 3)):
        blocks.append((x, y, z, 'leaves', 'leaves'))
    sprites += [(5, 1, 5, 'flower'), (4, 1, 6, 'flower'), (8, 1, 3, 'flower'), (1, 1, 5, 'flower')]
    return blocks, sprites, nx, nz, 7


def elevation(atlas, meta, z=3):
    cols, rows = 12, 8
    img = Image.new('RGBA', (cols * S * z, rows * S * z), '#8DBBDD')
    grid = {}
    for c in range(cols):
        grid[(c, 7)] = 'dirt'
        grid[(c, 6)] = 'grass_side' if c <= 4 else 'stone_brick'
    for r in range(1, 6):
        for c in range(5, 12):
            grid[(c, r)] = 'lab_brick_dark' if c in (5, 11) else 'lab_brick'
    for c in range(5, 12):
        grid[(c, 1)] = 'oak_planks'
        grid[(c, 0)] = 'roof_shingles'
    for c, r in ((7, 3), (8, 3), (7, 4), (8, 4)):
        grid[(c, r)] = 'glass'
    grid[(10, 4)] = 'lamp'
    grid[(9, 3)] = 'block_frame'
    for r in (3, 4, 5):
        grid[(2, r)] = 'log_side'
    for c, r in ((1, 1), (2, 1), (3, 1), (1, 2), (2, 2), (3, 2), (2, 0), (0, 2), (4, 2)):
        grid[(c, r)] = 'leaves'
    grid[(0, 5)] = 'flower'; grid[(4, 5)] = 'flower'
    d = ImageDraw.Draw(img)
    for (c, r), name in grid.items():
        x, y = c * S * z, r * S * z
        if name == 'glass':
            d.rectangle((x, y, x + S * z - 1, y + S * z - 1), fill='#3A3040')
        if name == 'block_frame':
            d.rectangle((x, y, x + S * z - 1, y + S * z - 1), fill='#1A2029')
        img.alpha_composite(tile_of(atlas, meta, name).resize((S * z, S * z), Image.NEAREST), (x, y))
        if name == 'block_frame':
            d.text((x + 12, y + 16), 'git', fill='#FFAA33', font=font(14))
    return img


def seam_report(atlas, meta):
    """Mean colour step across the wrap edge vs. inside the tile (about 1.0 = no visible seam)."""
    lines = []
    for name in meta['tiles']:
        px = tile_of(atlas, meta, name).load()
        diff = lambda p, q: sum(abs(a - b) for a, b in zip(px[p], px[q]))
        inner = [diff((x, y), (x + 1, y)) for y in range(S) for x in range(S - 1)] + \
                [diff((x, y), (x, y + 1)) for y in range(S - 1) for x in range(S)]
        edge = [diff((S - 1, y), (0, y)) for y in range(S)] + [diff((x, S - 1), (x, 0)) for x in range(S)]
        a, b = sum(inner) / len(inner), sum(edge) / len(edge)
        lines.append('%-15s inner %6.1f  edge %6.1f  ratio %.2f' % (name, a, b, b / a if a else 0))
    return '\n'.join(lines)


def previews(atlas, meta, out):
    os.makedirs(out, exist_ok=True)
    print(seam_report(atlas, meta))
    names = list(meta['tiles'])
    sheet_tiles(atlas, meta, os.path.join(out, 'tiles_x8.png'))
    sheet_tiling(atlas, meta, names[:12], os.path.join(out, 'tiling_a.png'))
    sheet_tiling(atlas, meta, names[12:], os.path.join(out, 'tiling_b.png'))
    blocks, sprites, nx, nz, ny = diorama()
    iso_scene(atlas, meta, blocks, sprites, 3, nx, nz, ny).save(os.path.join(out, 'scene_iso_near.png'))
    far = iso_scene(atlas, meta, blocks, sprites, 1, nx, nz, ny)
    far.resize((far.width * 2, far.height * 2), Image.NEAREST).save(os.path.join(out, 'scene_iso_far.png'))
    elevation(atlas, meta).save(os.path.join(out, 'scene_wall.png'))


def main(argv):
    atlas, height, meta = build()
    atlas.save(os.path.join(HERE, 'atlas.png'))
    height.save(os.path.join(HERE, 'atlas-height.png'))
    with open(os.path.join(HERE, 'atlas.json'), 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=2)
        fh.write('\n')
    if '--preview' in argv:
        previews(atlas, meta, argv[argv.index('--preview') + 1])
    print('wrote atlas.png, atlas-height.png, atlas.json (%d tiles)' % len(meta['tiles']))


if __name__ == '__main__':
    main(sys.argv[1:])
