"""
Interactive 3D Korean-Wrapped Sunflower & Lily Bouquet in Pure Python + Matplotlib
===================================================================================
- 5 lush, populated 3-tier Focal Sunflowers (Fibonacci discs + 3 overlapping petal rings)
- 5 smaller Secondary Luminous Lilies (6 recurved petals + glowing golden stamens)
- Airy Baby's Breath (Gypsophila) starry white filler clusters
- Arching 3D Botanical Fern Fronds framing the silhouette
- Unified spiral structural binding point (z = 0) with Korean layered parchment
  wrapping paper, gold trim, and a sculpted satin ribbon bow + flowing tails
- Starts as closed buds -> CLICK anywhere for staged bud-opening bloom animation!

Usage:
    python bouquet_matplotlib.py                 # Launch interactive 3D click-to-bloom window
    python bouquet_matplotlib.py --save-preview  # Save bud, mid-bloom & full-bloom PNG previews
    python bouquet_matplotlib.py --export-gif    # Export smooth blooming_bouquet.gif
"""

from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import matplotlib

_PRE_PARSER = argparse.ArgumentParser(add_help=False)
_PRE_PARSER.add_argument("--save-preview", action="store_true")
_PRE_PARSER.add_argument("--export-gif", action="store_true")
_PRE_ARGS, _ = _PRE_PARSER.parse_known_args()
if _PRE_ARGS.save_preview or _PRE_ARGS.export_gif:
    matplotlib.use("Agg")

import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation, PillowWriter
from mpl_toolkits.mplot3d.art3d import Poly3DCollection


# ---------------------------------------------------------------------------
# Math & Easing Helpers
# ---------------------------------------------------------------------------

def ease_out_cubic(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 1.0 - (1.0 - t) ** 3


def ease_in_out_quint(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return 16 * t**5 if t < 0.5 else 1.0 - (-2 * t + 2) ** 5 / 2.0


def phase_window(t: float, start: float, end: float) -> float:
    return float(np.clip((t - start) / max(1e-6, end - start), 0.0, 1.0))


def ease_out_back_soft(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    c1 = 0.72
    c3 = c1 + 1.0
    return 1.0 + c3 * ((t - 1.0) ** 3) + c1 * ((t - 1.0) ** 2)


def orthonormal_frame(direction: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    fwd = np.asarray(direction, dtype=float)
    fwd = fwd / (np.linalg.norm(fwd) + 1e-12)
    ref = np.array([0.0, 0.0, 1.0]) if abs(fwd[2]) < 0.92 else np.array([0.0, 1.0, 0.0])
    right = np.cross(ref, fwd)
    right = right / (np.linalg.norm(right) + 1e-12)
    up = np.cross(fwd, right)
    return right, up, fwd


def transform_points(
    pts: np.ndarray,
    origin: np.ndarray,
    right: np.ndarray,
    up: np.ndarray,
    fwd: np.ndarray,
    scale: float = 1.0,
) -> np.ndarray:
    basis = np.stack([right, up, fwd], axis=0)
    return origin + (pts * scale) @ basis


def surface_to_quads(X: np.ndarray, Y: np.ndarray, Z: np.ndarray) -> list[np.ndarray]:
    nu, nv = X.shape
    quads = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            quads.append(
                np.array(
                    [
                        [X[i, j], Y[i, j], Z[i, j]],
                        [X[i + 1, j], Y[i + 1, j], Z[i + 1, j]],
                        [X[i + 1, j + 1], Y[i + 1, j + 1], Z[i + 1, j + 1]],
                        [X[i, j + 1], Y[i, j + 1], Z[i, j + 1]],
                    ]
                )
            )
    return quads


def cubic_bezier(p0: np.ndarray, p1: np.ndarray, p2: np.ndarray, p3: np.ndarray, n: int = 22) -> np.ndarray:
    t = np.linspace(0.0, 1.0, n)[:, None]
    omt = 1.0 - t
    return (omt**3) * p0 + 3 * (omt**2) * t * p1 + 3 * omt * (t**2) * p2 + (t**3) * p3


# ---------------------------------------------------------------------------
# 1. Focal Flowers: Lush 3-Tier Populated Sunflowers
# ---------------------------------------------------------------------------

def build_sunflower_mesh(
    origin: np.ndarray,
    direction: np.ndarray,
    scale: float,
    bloom: float,
    rng_seed: int = 0,
):
    lift_b = ease_in_out_quint(phase_window(bloom, 0.02, 0.40))
    calyx_b = ease_out_cubic(phase_window(bloom, 0.10, 0.48))
    outer_raw = phase_window(bloom, 0.22, 0.68)
    outer_b = ease_out_back_soft(outer_raw) if outer_raw > 0 else 0.0
    mid_raw = phase_window(bloom, 0.32, 0.78)
    mid_b = ease_out_back_soft(mid_raw) if mid_raw > 0 else 0.0
    inner_raw = phase_window(bloom, 0.42, 0.88)
    inner_b = ease_out_back_soft(inner_raw) if inner_raw > 0 else 0.0
    disc_b = ease_out_cubic(phase_window(bloom, 0.30, 0.90))

    nod_dir = np.asarray(direction, dtype=float) + np.array([0.0, -0.32 * (1.0 - lift_b), -0.38 * (1.0 - lift_b)])
    right, up, fwd = orthonormal_frame(nod_dir)

    rng = np.random.default_rng(rng_seed)
    petal_quads: list[np.ndarray] = []
    petal_colors: list[tuple[float, float, float, float]] = []
    calyx_quads: list[np.ndarray] = []

    disc_r = 0.29 * (0.56 + 0.44 * disc_b)

    nu, nv = 6, 4
    u = np.linspace(0.0, 1.0, nu)[:, None]
    v = np.linspace(-1.0, 1.0, nv)[None, :]

    # 3 lush overlapping rings (60 petals per sunflower!)
    ring_specs = [
        (18, 0.47, 0.112, 0.0,         27.0,  0.042, (0.78, 0.28, 0.01), (1.00, 0.90, 0.22), inner_b),
        (20, 0.60, 0.130, np.pi / 20,  13.0,  0.015, (0.75, 0.26, 0.01), (1.00, 0.84, 0.14), mid_b),
        (22, 0.70, 0.140, np.pi / 40,  -1.0, -0.014, (0.68, 0.22, 0.01), (1.00, 0.76, 0.08), outer_b),
    ]

    for count, p_len, p_wid, phase, open_deg, z_off, c_base, c_tip, rb in ring_specs:
        rb_c = float(np.clip(rb, 0.0, 1.05))
        eff_len = p_len * (0.50 + 0.50 * rb_c)
        bud_angle = np.deg2rad(86.0)
        open_angle = np.deg2rad(open_deg)

        for k in range(count):
            phi = phase + (2.0 * np.pi * k) / count + rng.uniform(-0.04, 0.04)
            jitter = rng.uniform(-0.05, 0.05)

            base_ang = bud_angle * (1.0 - rb_c) + open_angle * rb_c + jitter
            curl = (0.85 * (1.0 - rb_c) - 0.40 * rb_c) * (u**1.58)
            theta = base_ang + curl

            ds = eff_len / (nu - 1)
            r_spine = disc_r * 0.88 + np.cumsum(np.cos(theta) * ds, axis=0) - np.cos(theta[0:1]) * ds
            z_spine = z_off + np.cumsum(np.sin(theta) * ds, axis=0) - np.sin(theta[0:1]) * ds

            half_w = p_wid * (np.sin(np.pi * (u**0.74)) ** 0.78) * (0.64 + 0.36 * rb_c)
            cup = 0.032 * (1.0 - v**2) * (0.35 + 0.65 * rb_c)

            radial = np.array([np.cos(phi), np.sin(phi), 0.0])
            tang = np.array([-np.sin(phi), np.cos(phi), 0.0])
            z_axis = np.array([0.0, 0.0, 1.0])

            local_pts = (
                r_spine[..., None] * radial
                + (v * half_w)[..., None] * tang
                + (z_spine + cup)[..., None] * z_axis
            )
            world_pts = transform_points(local_pts, origin, right, up, fwd, scale)
            petal_quads.extend(surface_to_quads(world_pts[..., 0], world_pts[..., 1], world_pts[..., 2]))

            for i in range(nu - 1):
                t_u = (i + 0.5) / (nu - 1)
                col = tuple(c_base[c] * (1.0 - t_u) + c_tip[c] * t_u for c in range(3)) + (0.94,)
                petal_colors.extend([col] * (nv - 1))

    # Calyx green sepals (peel open FIRST!)
    cu, cv = 5, 3
    uc = np.linspace(0.0, 1.0, cu)[:, None]
    vc = np.linspace(-1.0, 1.0, cv)[None, :]
    for k in range(10):
        phi = (2.0 * np.pi * k) / 10.0
        ang = np.deg2rad(86.0 * (1.0 - calyx_b) - 32.0 * calyx_b) + (0.66 * (1.0 - calyx_b) - 0.28 * calyx_b) * (uc**1.35)
        c_len = 0.48 * (1.08 - 0.16 * calyx_b)
        ds = c_len / (cu - 1)
        r_s = disc_r * 0.82 + np.cumsum(np.cos(ang) * ds, axis=0) - np.cos(ang[0:1]) * ds
        z_s = -0.08 + np.cumsum(np.sin(ang) * ds, axis=0) - np.sin(ang[0:1]) * ds
        hw = 0.095 * np.sin(np.pi * (uc**0.72))

        radial = np.array([np.cos(phi), np.sin(phi), 0.0])
        tang = np.array([-np.sin(phi), np.cos(phi), 0.0])
        z_axis = np.array([0.0, 0.0, 1.0])
        lpts = r_s[..., None] * radial + (vc * hw)[..., None] * tang + z_s[..., None] * z_axis
        wpts = transform_points(lpts, origin, right, up, fwd, scale)
        calyx_quads.extend(surface_to_quads(wpts[..., 0], wpts[..., 1], wpts[..., 2]))

    # Fibonacci seed dome with amber pollen rim
    n_seeds = 155
    idx = np.arange(n_seeds)
    golden_angle = np.pi * (3.0 - np.sqrt(5.0))
    rr = disc_r * 0.95 * np.sqrt((idx + 0.5) / n_seeds)
    th = idx * golden_angle
    dome_z = 0.095 * (1.0 - (rr / (disc_r + 1e-6)) ** 2) + 0.02
    seed_local = np.stack([rr * np.cos(th), rr * np.sin(th), dome_z], axis=-1)
    seed_world = transform_points(seed_local, origin, right, up, fwd, scale)

    rn = rr / (disc_r * 0.95 + 1e-6)
    seed_colors = np.zeros((n_seeds, 4))
    seed_colors[:, 0] = 0.12 + 0.86 * (rn**2.3) * (0.40 + 0.60 * disc_b)
    seed_colors[:, 1] = 0.05 + 0.56 * (rn**2.6) * (0.40 + 0.60 * disc_b)
    seed_colors[:, 2] = 0.02 + 0.06 * rn
    seed_colors[:, 3] = 0.98

    return petal_quads, petal_colors, calyx_quads, seed_world, seed_colors


# ---------------------------------------------------------------------------
# 2. Secondary Flowers: Smaller Luminous Lilies
# ---------------------------------------------------------------------------

def build_lily_mesh(origin: np.ndarray, direction: np.ndarray, scale: float, bloom: float):
    lift_b = ease_in_out_quint(phase_window(bloom, 0.02, 0.42))
    outer_raw = phase_window(bloom, 0.18, 0.72)
    outer_b = ease_out_back_soft(outer_raw) if outer_raw > 0 else 0.0
    inner_raw = phase_window(bloom, 0.32, 0.84)
    inner_b = ease_out_back_soft(inner_raw) if inner_raw > 0 else 0.0
    stamen_b = ease_out_cubic(phase_window(bloom, 0.46, 0.96))

    nod_dir = np.asarray(direction, dtype=float) + np.array([0.0, -0.22 * (1.0 - lift_b), -0.26 * (1.0 - lift_b)])
    right, up, fwd = orthonormal_frame(nod_dir)

    nu, nv = 8, 5
    u = np.linspace(0.0, 1.0, nu)[:, None]
    v = np.linspace(-1.0, 1.0, nv)[None, :]

    petal_quads: list[np.ndarray] = []
    petal_colors: list[tuple[float, float, float, float]] = []

    for k in range(6):
        is_inner = (k % 2) == 1
        pb = float(np.clip(inner_b if is_inner else outer_b, 0.0, 1.05))
        p_len = 0.94 * (0.64 + 0.36 * pb)
        phi = (2.0 * np.pi * k) / 6.0
        r0 = 0.045 if is_inner else 0.055
        max_w = 0.210 if is_inner else 0.178

        bud_theta = 0.34 * np.sin(np.pi * u) - 0.18 * (u**1.8)
        open_theta = 0.20 + 1.54 * (u**1.30) + (0.09 if not is_inner else -0.05) * u
        theta = bud_theta * (1.0 - pb) + open_theta * pb

        ds = p_len / (nu - 1)
        r_spine = r0 + np.cumsum(np.sin(theta) * ds, axis=0) - np.sin(theta[0:1]) * ds
        z_spine = np.cumsum(np.cos(theta) * ds, axis=0) - np.cos(theta[0:1]) * ds

        half_w = max_w * (np.sin(np.pi * (u**0.72)) ** 0.90) * (0.50 + 0.50 * pb)
        midrib_cup = 0.050 * (1.0 - np.abs(v)) * np.sin(np.pi * u) * (0.35 + 0.65 * pb)

        radial = np.array([np.cos(phi), np.sin(phi), 0.0])
        tang = np.array([-np.sin(phi), np.cos(phi), 0.0])
        z_axis = np.array([0.0, 0.0, 1.0])

        local_pts = (
            (r_spine - midrib_cup)[..., None] * radial
            + (v * half_w)[..., None] * tang
            + z_spine[..., None] * z_axis
        )
        world_pts = transform_points(local_pts, origin, right, up, fwd, scale)
        petal_quads.extend(surface_to_quads(world_pts[..., 0], world_pts[..., 1], world_pts[..., 2]))

        for i in range(nu - 1):
            t_u = (i + 0.5) / (nu - 1)
            r_col = 0.84 - 0.12 * np.sin(np.pi * t_u) + 0.16 * t_u
            g_col = 0.58 - 0.24 * np.sin(np.pi * t_u) + 0.30 * (t_u**2)
            b_col = 0.98
            alpha = 0.46 + 0.36 * pb
            petal_colors.extend([(np.clip(r_col, 0, 1), np.clip(g_col, 0, 1), b_col, alpha)] * (nv - 1))

    stamen_lines: list[np.ndarray] = []
    anther_pts: list[np.ndarray] = []
    stamen_len = 0.76 * (0.35 + 0.65 * stamen_b)
    ts = np.linspace(0.0, 1.0, 7)
    for k in range(6):
        phi = (2.0 * np.pi * k) / 6.0 + np.pi / 6.0
        spread = (0.03 + 0.29 * stamen_b) * (ts**1.35)
        sz = stamen_len * (ts - 0.10 * (ts**2.2) * stamen_b)
        pts_l = np.stack([spread * np.cos(phi), spread * np.sin(phi), sz], axis=-1)
        pts_w = transform_points(pts_l, origin, right, up, fwd, scale)
        stamen_lines.append(pts_w)
        anther_pts.append(pts_w[-1])

    return petal_quads, petal_colors, stamen_lines, np.array(anther_pts)


# ---------------------------------------------------------------------------
# 3. Foliage: 3D Arching Botanical Fern Fronds
# ---------------------------------------------------------------------------

def build_fern_frond(tip: np.ndarray, arch_lift: float, stem_angle: float, pairs: int, length_scale: float, bloom: float):
    """Build a 3D fern frond (rachis through binding point z=0 + paired pinnae leaflets)."""
    waist = np.array([np.cos(stem_angle) * 0.085, np.sin(stem_angle) * 0.085, 0.0])
    bottom = np.array([-tip[0] * 0.10, -tip[1] * 0.10, -1.38])
    c1 = np.array([waist[0] + tip[0] * 0.45, waist[1] + tip[1] * 0.45, tip[2] * 0.56 + arch_lift])
    c2 = np.array([waist[0] + tip[0] * 0.80, waist[1] + tip[1] * 0.80, tip[2] * 0.92 + arch_lift * 0.5])

    upper = cubic_bezier(waist, c1, c2, tip, n=26)
    lower = cubic_bezier(bottom, (bottom + waist) * 0.5, waist - np.array([0, 0, 0.25]), waist, n=8)
    rachis = np.vstack([lower, upper[1:]])

    pinnae_quads: list[np.ndarray] = []
    f_open = 0.72 + 0.28 * ease_out_cubic(bloom)

    for i in range(pairs):
        frac = i / max(1, pairs - 1)
        idx = int(round((0.36 + frac * 0.60) * (len(upper) - 1)))
        pt = upper[idx]
        nxt = upper[min(len(upper) - 1, idx + 1)]
        prv = upper[max(0, idx - 1)]
        tan = nxt - prv
        tan = tan / (np.linalg.norm(tan) + 1e-9)

        side = np.cross(tan, np.array([0.0, 0.0, 1.0]))
        if np.linalg.norm(side) < 0.05:
            side = np.array([1.0, 0.0, 0.0])
        side = side / (np.linalg.norm(side) + 1e-9)
        norm = np.cross(side, tan)

        p_len = length_scale * (0.28 + 0.72 * np.sin(np.pi * (frac**0.76))) * (1.0 - 0.52 * frac) * f_open
        p_wid = p_len * 0.23

        for sgn in (-1.0, 1.0):
            ldir = sgn * 0.86 * side + 0.46 * tan + 0.08 * norm
            ldir = ldir / (np.linalg.norm(ldir) + 1e-9)
            wdir = np.cross(ldir, norm)
            wdir = wdir / (np.linalg.norm(wdir) + 1e-9)

            p0 = pt
            p1 = pt + ldir * (p_len * 0.46) + wdir * p_wid
            p2 = pt + ldir * p_len - np.array([0, 0, 0.05 * p_len])
            p3 = pt + ldir * (p_len * 0.46) - wdir * p_wid
            pinnae_quads.append(np.array([p0, p1, p2, p3]))

    return rachis, pinnae_quads


# ---------------------------------------------------------------------------
# 4. Korean Florist Layered Wrapping Paper + Satin Ribbon Bow (at z = 0)
# ---------------------------------------------------------------------------

def build_korean_wrapper_sheet(
    x_spread: float,
    tilt_back: float,
    top_w: float,
    waist_w: float,
    top_z: float,
    bot_z: float,
    y_offset: float,
    pleat_amp: float,
    pleat_freq: float,
    c_inner: tuple[float, float, float],
    c_outer: tuple[float, float, float],
    alpha: float = 0.92,
):
    nu, nv = 10, 10
    us = np.linspace(0.0, 1.0, nu)
    vs = np.linspace(-1.0, 1.0, nv)

    X = np.zeros((nu, nv))
    Y = np.zeros((nu, nv))
    Z = np.zeros((nu, nv))

    for i, u in enumerate(us):
        z = bot_z + u * (top_z - bot_z)
        above = max(0.0, z / max(0.1, top_z))
        below = max(0.0, -z / max(0.1, -bot_z))
        half_w = waist_w * 0.5 + (top_w * 0.5 - waist_w * 0.5) * (above**0.86) + (waist_w * 0.72) * (below**1.15)
        lat_shift = x_spread * (above**0.92)
        for j, v in enumerate(vs):
            z_peak = z + 0.24 * (1.0 - abs(v) * 0.72) * (above**1.4)
            # In Matplotlib: -Y faces viewer, +Y is behind bouquet!
            y_cradle = (
                y_offset
                + 0.22 * (1.0 - v * v) * (above**0.85)
                + 0.08 * (1.0 - v * v) * below
                + np.sin(v * np.pi * pleat_freq) * pleat_amp * (0.25 + 0.75 * above)
                + tilt_back * above
            )
            X[i, j] = lat_shift + v * half_w
            Y[i, j] = y_cradle
            Z[i, j] = z_peak

    quads = surface_to_quads(X, Y, Z)
    cols = []
    for i in range(nu - 1):
        u_m = (i + 0.5) / (nu - 1)
        for j in range(nv - 1):
            v_m = abs(((j + 0.5) / (nv - 1)) * 2.0 - 1.0)
            mix = min(1.0, v_m * 0.75 + (1.0 - u_m) * 0.25)
            col = tuple(c_inner[c] * (1.0 - mix) + c_outer[c] * mix for c in range(3)) + (alpha,)
            cols.append(col)

    # Gold border edge coordinates (left -> top -> right)
    border = np.vstack(
        [
            np.stack([X[:, 0], Y[:, 0], Z[:, 0]], axis=-1),
            np.stack([X[-1, :], Y[-1, :], Z[-1, :]], axis=-1),
            np.stack([X[::-1, -1], Y[::-1, -1], Z[::-1, -1]], axis=-1),
        ]
    )
    return quads, cols, border


# ---------------------------------------------------------------------------
# Bouquet Layout (5 Hero Sunflowers + 5 Smaller Lilies + Ferns + Baby's Breath)
# ---------------------------------------------------------------------------

SUNFLOWER_SPECS = [
    # (head_pos (x, y, z) where -y faces viewer, aim_dir, scale, delay, seed)
    (np.array([ 0.00, -0.64, 2.42]), np.array([ 0.00, -0.96, 0.28]), 1.12, 0.00, 11),  # 1. Center Hero
    (np.array([ 0.05,  0.16, 3.68]), np.array([ 0.04, -0.90, 0.44]), 1.04, 0.08, 22),  # 2. Upper Crown (fully clear!)
    (np.array([-1.46, -0.26, 1.98]), np.array([-0.40, -0.89, 0.22]), 1.04, 0.12, 33),  # 3. Left Main
    (np.array([-0.50, -0.88, 1.06]), np.array([-0.16, -0.97, 0.16]), 0.88, 0.18, 44),  # 4. Lower-Left Front
    (np.array([ 1.44, -0.26, 1.92]), np.array([ 0.40, -0.89, 0.22]), 1.06, 0.15, 55),  # 5. Right Main
]

LILY_SPECS = [
    # Smaller supporting secondary lilies in clean open pockets!
    (np.array([-1.26, -0.04, 3.34]), np.array([-0.38, -0.73, 0.56]), 0.62, 0.11),
    (np.array([ 1.28, -0.04, 3.28]), np.array([ 0.40, -0.72, 0.56]), 0.62, 0.15),
    (np.array([-2.18,  0.02, 2.58]), np.array([-0.62, -0.70, 0.36]), 0.58, 0.22),
    (np.array([ 2.16,  0.02, 2.52]), np.array([ 0.62, -0.70, 0.35]), 0.58, 0.25),
    (np.array([ 0.76, -0.82, 0.98]), np.array([ 0.26, -0.94, 0.22]), 0.56, 0.26),
]

FERN_SPECS = [
    # Strictly behind the flowers (+Y is behind in Matplotlib) & wide arching silhouette!
    (np.array([-2.05,  0.58, 4.18]), 0.44, 2.35, 14, 1.02),
    (np.array([ 2.05,  0.56, 4.14]), 0.44, 0.78, 14, 1.02),
    (np.array([-0.78,  0.66, 4.52]), 0.38, 1.85, 13, 0.96),
    (np.array([ 0.82,  0.64, 4.48]), 0.38, 1.25, 13, 0.96),
    (np.array([-2.92,  0.46, 2.75]), 0.38, 2.85, 13, 0.98),
    (np.array([ 2.92,  0.46, 2.70]), 0.38, 0.32, 13, 0.98),
    (np.array([-2.58,  0.34, 1.32]), 0.22, 3.55, 11, 0.88),
    (np.array([ 2.58,  0.34, 1.28]), 0.22, 5.85, 11, 0.88),
    (np.array([-1.52, -0.10, 0.72]), 0.14, 4.10, 10, 0.74),
    (np.array([ 1.58, -0.10, 0.70]), 0.14, 5.30, 10, 0.74),
]

GYPSO_SPRIG_POSITIONS = [
    np.array([-0.76, -0.18, 3.22]),
    np.array([ 0.80, -0.18, 3.18]),
    np.array([-0.84, -0.38, 2.52]),
    np.array([ 0.86, -0.38, 2.48]),
    np.array([-1.82, -0.04, 2.98]),
    np.array([ 1.84, -0.04, 2.94]),
    np.array([-1.26, -0.56, 1.22]),
    np.array([ 0.20, -0.76, 1.50]),
    np.array([ 1.24, -0.52, 1.22]),
    np.array([-0.04,  0.05, 4.18]),
    np.array([-2.12, -0.12, 1.82]),
    np.array([ 2.12, -0.12, 1.78]),
]


class BouquetRenderer:
    def __init__(self, fig: plt.Figure, ax):
        self.fig = fig
        self.ax = ax
        self.bloom = 0.0
        self.target_bloom = 0.0
        self._press_xy = None

        rng = np.random.default_rng(2026)
        # Precompute baby's breath starry floret offsets around each sprig
        self.gypso_twigs: list[tuple[np.ndarray, np.ndarray]] = []
        self.gypso_blooms: list[np.ndarray] = []
        for idx, base in enumerate(GYPSO_SPRIG_POSITIONS):
            for b in range(6):
                ang = (b / 6.0) * 2.0 * np.pi + (idx * 0.45)
                rad = rng.uniform(0.16, 0.34)
                lift = rng.uniform(0.10, 0.32)
                tip = base + np.array([np.cos(ang) * rad, np.sin(ang) * rad * 0.75, lift])
                self.gypso_twigs.append((base, tip))
                for f in range(3):
                    fa = ang + f * 2.1
                    fr = 0.0 if f == 0 else 0.07
                    self.gypso_blooms.append(tip + np.array([np.cos(fa) * fr, np.sin(fa) * fr, 0.02 if f == 0 else -0.01]))
        self.gypso_blooms_arr = np.array(self.gypso_blooms)

        # Stardust mound at base
        n_mound = 560
        mr = 2.8 * np.sqrt(rng.random(n_mound))
        mth = rng.uniform(0, 2 * np.pi, n_mound)
        mz = -1.62 + 0.32 * np.exp(-(mr**2) / 2.3) + rng.normal(0, 0.04, n_mound)
        self.mound_pts = np.stack([mr * np.cos(mth), mr * np.sin(mth), mz], axis=-1)
        self.mound_sizes = rng.uniform(1.5, 8.0, n_mound)

        # Floating bokeh particles
        n_stars = 150
        sr = rng.uniform(0.8, 3.2, n_stars)
        sth = rng.uniform(0, 2 * np.pi, n_stars)
        sz = rng.uniform(-0.8, 4.3, n_stars)
        self.star_base = np.stack([sr * np.cos(sth), sr * np.sin(sth), sz], axis=-1)
        self.star_sizes = rng.uniform(3.0, 20.0, n_stars)
        self.star_is_gold = rng.random(n_stars) < 0.58

        # Sacred-geometry rosette rings behind bouquet
        t_ring = np.linspace(0, 2 * np.pi, 100)
        self.rings = []
        ring_center = np.array([0.0, 1.05, 2.25])
        self.rings.append(np.stack([2.65 * np.cos(t_ring), np.zeros_like(t_ring), 2.65 * np.sin(t_ring)], axis=-1) + ring_center)
        for k in range(6):
            a = (k / 6.0) * 2.0 * np.pi
            cx, cz = np.cos(a) * 1.25, np.sin(a) * 1.25
            self.rings.append(
                np.stack([cx + 1.25 * np.cos(t_ring), np.zeros_like(t_ring), cz + 1.25 * np.sin(t_ring)], axis=-1) + ring_center
            )

        self.status_text = self.fig.text(
            0.5, 0.048,
            "Bud state  •  Click anywhere to bloom  •  Drag to orbit 3D",
            ha="center", va="center", color="#e7d9ff", fontsize=10.5, fontfamily="sans-serif", alpha=0.88,
        )
        self.fig.text(
            0.5, 0.952,
            "SUNFLOWERS, LILIES & BABY'S BREATH  —  3D WRAPPED BOUQUET",
            ha="center", va="center", color="#ffd97d", fontsize=11.5, fontweight="bold", fontfamily="sans-serif", alpha=0.92,
        )

    def _setup_axes(self):
        ax = self.ax
        ax.set_facecolor("#05030c")
        ax.computed_zorder = False  # Strict front-to-back material layering!
        ax.set_xlim(-3.25, 3.25)
        ax.set_ylim(-2.55, 2.55)
        ax.set_zlim(-1.75, 4.85)
        ax.set_box_aspect((6.5, 5.1, 6.6))
        ax.axis("off")

    def draw(self, bloom: float, elev: float | None = None, azim: float | None = None):
        ax = self.ax
        cur_elev = ax.elev if elev is None else elev
        cur_azim = ax.azim if azim is None else azim
        ax.cla()
        self._setup_axes()
        ax.view_init(elev=cur_elev, azim=cur_azim)

        b_global = float(np.clip(bloom, 0.0, 1.0))
        b_eased = ease_in_out_quint(b_global)

        # Layer 1: Sacred-geometry rings & stardust mound
        ring_alpha = 0.18 + 0.26 * b_eased
        for idx_r, ring in enumerate(self.rings):
            col = "#cbb0ff" if idx_r % 2 == 0 else "#ffe08a"
            ax.plot(ring[:, 0], ring[:, 1], ring[:, 2], linestyle=(0, (1, 3.8)), linewidth=0.95, color=col, alpha=ring_alpha, zorder=1)

        ax.scatter(
            self.mound_pts[:, 0], self.mound_pts[:, 1], self.mound_pts[:, 2],
            s=self.mound_sizes, color="#d8c8ff", alpha=0.45 + 0.25 * b_eased, edgecolors="none", zorder=1,
        )

        # Layer 2: BACK Dark Matte Korean Wrapper Sheets (strictly behind ferns, stems & buds!)
        back_quads: list[np.ndarray] = []
        back_cols: list[tuple[float, float, float, float]] = []
        back_borders: list[np.ndarray] = []
        back_specs = [
            # Wide back tall fan
            ( 0.00, 0.92, 4.85, 0.34, 4.62, -1.14, 0.44, 0.10, 2.5, (0.16, 0.13, 0.20), (0.08, 0.06, 0.11), 0.96),
            # Wide flanking left & right wings (xSpread fans outward without swinging over stems!)
            (-1.18, 0.56, 2.95, 0.30, 3.92, -1.10, 0.32, 0.11, 2.5, (0.18, 0.15, 0.23), (0.09, 0.07, 0.13), 0.95),
            ( 1.18, 0.56, 2.95, 0.30, 3.92, -1.10, 0.32, 0.11, 2.5, (0.18, 0.15, 0.23), (0.09, 0.07, 0.13), 0.95),
        ]
        for sp in back_specs:
            q, c, bdr = build_korean_wrapper_sheet(*sp)
            back_quads.extend(q)
            back_cols.extend(c)
            back_borders.append(bdr)

        back_poly = Poly3DCollection(back_quads, facecolors=back_cols, edgecolors=(0.42, 0.35, 0.50, 0.22), linewidths=0.35)
        back_poly.set_zorder(2)
        ax.add_collection3d(back_poly)
        for bdr in back_borders:
            ax.plot(bdr[:, 0], bdr[:, 1], bdr[:, 2], color="#d9aa5b", linewidth=1.25, alpha=0.72, zorder=2.2)

        # Layer 3: Arching Botanical Fern Fronds (in front of back paper, strictly behind stems & flowers!)
        fern_quads: list[np.ndarray] = []
        for tip, lift, sang, pairs, lsc in FERN_SPECS:
            rachis, p_quads = build_fern_frond(tip, lift, sang, pairs, lsc, b_global)
            ax.plot(rachis[:, 0], rachis[:, 1], rachis[:, 2], color="#17a67a", linewidth=1.4, alpha=0.88, zorder=3)
            fern_quads.extend(p_quads)

        fern_poly = Poly3DCollection(
            fern_quads,
            facecolors=(0.07, 0.48, 0.34, 0.88),
            edgecolors=(0.30, 0.98, 0.80, 0.52),
            linewidths=0.42,
        )
        fern_poly.set_zorder(3.2)
        ax.add_collection3d(fern_poly)

        # Layer 4: ALL Flower & Baby's Breath Stems (100% visible in bud state from binding waist to every bud!)
        all_heads = [(pos, True, i * 1.25) for i, (pos, *_) in enumerate(SUNFLOWER_SPECS)] + [
            (pos, False, i * 1.25 + 0.62) for i, (pos, *_) in enumerate(LILY_SPECS)
        ]
        for head_pos, is_sun, ang in all_heads:
            p3 = np.array([head_pos[0], head_pos[1], head_pos[2] - 0.03 * (1.0 - b_eased)])
            waist = np.array([np.cos(ang) * 0.075, np.sin(ang) * 0.075, 0.0])
            bottom = np.array([-head_pos[0] * 0.14 + np.cos(ang + np.pi) * 0.16, -head_pos[1] * 0.12 + np.sin(ang + np.pi) * 0.15, -1.38])
            mid_high = np.array([waist[0] * 0.4 + p3[0] * 0.56, waist[1] * 0.4 + p3[1] * 0.56, p3[2] * 0.48])

            upper = cubic_bezier(waist, waist + np.array([0, 0, 0.35]), mid_high, p3, n=16)
            lower = cubic_bezier(bottom, (bottom + waist) * 0.5, waist - np.array([0, 0, 0.25]), waist, n=8)
            stem = np.vstack([lower, upper[1:]])
            ax.plot(stem[:, 0], stem[:, 1], stem[:, 2], color="#1fd19a", linewidth=3.4 if is_sun else 2.2, alpha=0.95, zorder=4)
            ax.plot(stem[:, 0], stem[:, 1], stem[:, 2], color="#a8ffea", linewidth=0.85, alpha=0.55, zorder=4.1)

        # Baby's breath main slender stems through binding point
        for idx_g, gpos in enumerate(GYPSO_SPRIG_POSITIONS):
            ang = (idx_g / len(GYPSO_SPRIG_POSITIONS)) * 2.0 * np.pi + 0.4
            waist = np.array([np.cos(ang) * 0.06, np.sin(ang) * 0.06, 0.0])
            mid_g = np.array([waist[0] * 0.4 + gpos[0] * 0.56, waist[1] * 0.4 + gpos[1] * 0.56, gpos[2] * 0.48])
            gstem = cubic_bezier(waist, waist + np.array([0, 0, 0.3]), mid_g, gpos, n=12)
            ax.plot(gstem[:, 0], gstem[:, 1], gstem[:, 2], color="#42c496", linewidth=1.0, alpha=0.68, zorder=4)

        # Layer 5 & 6: Five Lush Populated Hero Sunflowers (anchored right on their stem tips!)
        all_sun_quads: list[np.ndarray] = []
        all_sun_cols: list[tuple[float, float, float, float]] = []
        all_calyx_quads: list[np.ndarray] = []
        all_seed_pts: list[np.ndarray] = []
        all_seed_cols: list[np.ndarray] = []

        for head_pos, aim_dir, sc, delay, seed in SUNFLOWER_SPECS:
            pos = np.array([head_pos[0], head_pos[1], head_pos[2] - 0.03 * (1.0 - b_eased)])
            local_b = float(np.clip((b_global - delay * 0.45) / (1.0 - delay * 0.45), 0.0, 1.0))
            p_q, p_c, c_q, s_pts, s_cols = build_sunflower_mesh(pos, aim_dir, sc, local_b, rng_seed=seed)
            all_sun_quads.extend(p_q)
            all_sun_cols.extend(p_c)
            all_calyx_quads.extend(c_q)
            all_seed_pts.append(s_pts)
            all_seed_cols.append(s_cols)

        calyx_poly = Poly3DCollection(
            all_calyx_quads,
            facecolors=(0.08, 0.46, 0.26, 0.96),
            edgecolors=(0.28, 0.92, 0.58, 0.55),
            linewidths=0.40,
        )
        # In bud state green sepals wrap OVER the inner petals; as they peel open they sit behind petals
        calyx_poly.set_zorder(6.4 if b_global < 0.25 else 5.2)
        ax.add_collection3d(calyx_poly)

        sun_poly = Poly3DCollection(
            all_sun_quads,
            facecolors=all_sun_cols,
            edgecolors=(1.0, 0.90, 0.35, 0.30 + 0.16 * b_eased),
            linewidths=0.35,
        )
        sun_poly.set_zorder(6.0)
        ax.add_collection3d(sun_poly)

        if b_global > 0.12:
            seeds_xyz = np.vstack(all_seed_pts)
            seeds_rgba = np.vstack(all_seed_cols)
            seeds_rgba[:, 3] *= float(np.clip((b_global - 0.12) / 0.25, 0.0, 1.0))
            ax.scatter(seeds_xyz[:, 0], seeds_xyz[:, 1], seeds_xyz[:, 2], s=11.5, c=seeds_rgba, depthshade=False, edgecolors="none", zorder=6.5)

        # Layer 6.5: Five Smaller Supporting Luminous Lilies
        all_lily_quads: list[np.ndarray] = []
        all_lily_cols: list[tuple[float, float, float, float]] = []
        all_anthers: list[np.ndarray] = []

        for head_pos, aim_dir, sc, delay in LILY_SPECS:
            pos = np.array([head_pos[0], head_pos[1], head_pos[2] - 0.03 * (1.0 - b_eased)])
            local_b = float(np.clip((b_global - delay * 0.45) / (1.0 - delay * 0.45), 0.0, 1.0))
            l_q, l_c, s_lines, anthers = build_lily_mesh(pos, aim_dir, sc, local_b)
            all_lily_quads.extend(l_q)
            all_lily_cols.extend(l_c)
            all_anthers.append(anthers)
            for sl in s_lines:
                ax.plot(sl[:, 0], sl[:, 1], sl[:, 2], color="#e8dcff", linewidth=0.85, alpha=0.55 + 0.4 * local_b, zorder=6.6)

        lily_poly = Poly3DCollection(
            all_lily_quads,
            facecolors=all_lily_cols,
            edgecolors=(0.95, 0.82, 1.0, 0.65 + 0.25 * b_eased),
            linewidths=0.50,
        )
        lily_poly.set_zorder(6.4)
        ax.add_collection3d(lily_poly)

        anthers_xyz = np.vstack(all_anthers)
        ax.scatter(
            anthers_xyz[:, 0], anthers_xyz[:, 1], anthers_xyz[:, 2],
            s=80 * (0.4 + 0.7 * b_eased), color="#ffaa2b", alpha=0.38 + 0.40 * b_eased, depthshade=False, edgecolors="none", zorder=6.8,
        )
        ax.scatter(
            anthers_xyz[:, 0], anthers_xyz[:, 1], anthers_xyz[:, 2],
            s=18 * (0.5 + 0.6 * b_eased), color="#fff7c4", alpha=0.98, depthshade=False, edgecolors="none", zorder=6.9,
        )

        # Layer 7: Baby's Breath (Gypsophila) Airy Snowy Starry Filler Clusters
        g_pop = ease_out_cubic(phase_window(b_global, 0.22, 0.82))
        for b_pt, t_pt in self.gypso_twigs:
            ax.plot([b_pt[0], t_pt[0]], [b_pt[1], t_pt[1]], [b_pt[2], t_pt[2]], color="#5cd6a9", linewidth=0.65, alpha=0.62, zorder=7)
        ax.scatter(
            self.gypso_blooms_arr[:, 0], self.gypso_blooms_arr[:, 1], self.gypso_blooms_arr[:, 2],
            s=28 * (0.25 + 0.85 * g_pop), color="#fff8eb", alpha=0.35 + 0.45 * g_pop, depthshade=False, edgecolors="none", zorder=7.1,
        )
        ax.scatter(
            self.gypso_blooms_arr[:, 0], self.gypso_blooms_arr[:, 1], self.gypso_blooms_arr[:, 2],
            s=10 * (0.30 + 0.80 * g_pop), color="#ffffff", alpha=0.94, depthshade=False, edgecolors="none", zorder=7.2,
        )

        # Layer 4.8: FRONT Low Smoked-Organza Collar Ruffles & Compact Handle Apron
        # Placed cleanly in front of lower stems (zorder=4) and gracefully behind the front lower blooms (zorder=6)!
        front_quads: list[np.ndarray] = []
        front_cols: list[tuple[float, float, float, float]] = []
        front_borders: list[np.ndarray] = []
        front_specs = [
            (-0.42, -0.18, 1.75, 0.30, 0.86, -1.04, -0.24, 0.075, 3.0, (0.23, 0.20, 0.28), (0.12, 0.10, 0.17), 0.56),
            ( 0.42, -0.18, 1.75, 0.30, 0.86, -1.04, -0.24, 0.075, 3.0, (0.23, 0.20, 0.28), (0.12, 0.10, 0.17), 0.56),
            ( 0.00, -0.14, 1.32, 0.32, 0.64, -1.08, -0.27, 0.045, 2.0, (0.15, 0.12, 0.19), (0.07, 0.06, 0.10), 0.94),
        ]
        for sp in front_specs:
            q, c, bdr = build_korean_wrapper_sheet(*sp)
            front_quads.extend(q)
            front_cols.extend(c)
            front_borders.append(bdr)

        front_poly = Poly3DCollection(front_quads, facecolors=front_cols, edgecolors=(0.45, 0.38, 0.52, 0.22), linewidths=0.35)
        front_poly.set_zorder(4.8)
        ax.add_collection3d(front_poly)
        for bdr in front_borders:
            ax.plot(bdr[:, 0], bdr[:, 1], bdr[:, 2], color="#d9aa5b", linewidth=1.15, alpha=0.68, zorder=4.9)

        # Layer 9: Champagne-Gold Satin Ribbon Collar + Sculpted Boutique Bow cleanly ON TOP of front wrapper!
        rt = np.linspace(0, 10 * np.pi, 160)
        rz = np.linspace(-0.14, 0.14, 160)
        ax.plot(0.32 * np.cos(rt), 0.32 * np.sin(rt), rz, color="#d99b43", linewidth=3.8, alpha=0.98, zorder=9)
        ax.plot(0.33 * np.cos(rt), 0.33 * np.sin(rt), rz, color="#ffe2a3", linewidth=1.0, alpha=0.72, zorder=9.1)

        for sgn in (-1.0, 1.0):
            loop = cubic_bezier(
                np.array([0.0, -0.42, 0.02]),
                np.array([sgn * 0.42, -0.52, 0.34]),
                np.array([sgn * 0.54, -0.48, -0.24]),
                np.array([0.0, -0.42, -0.02]),
                n=24,
            )
            ax.plot(loop[:, 0], loop[:, 1], loop[:, 2], color="#d99b43", linewidth=6.6, alpha=0.98, zorder=9.2)
            ax.plot(loop[:, 0], loop[:, 1], loop[:, 2], color="#ffe5ab", linewidth=1.8, alpha=0.82, zorder=9.3)

            tail = cubic_bezier(
                np.array([sgn * 0.03, -0.43, -0.02]),
                np.array([sgn * 0.20, -0.50, -0.38]),
                np.array([sgn * 0.30, -0.48, -0.84]),
                np.array([sgn * 0.40, -0.44, -1.26]),
                n=20,
            )
            ax.plot(tail[:, 0], tail[:, 1], tail[:, 2], color="#d99b43", linewidth=5.2, alpha=0.98, zorder=9.2)
            ax.plot(tail[:, 0], tail[:, 1], tail[:, 2], color="#ffe5ab", linewidth=1.4, alpha=0.72, zorder=9.3)

        ax.scatter([0.0], [-0.44], [0.0], s=150, color="#e6ad55", edgecolors="#fff0c4", linewidths=1.1, depthshade=False, zorder=9.5)

        # Layer 10: Floating Starlight Bokeh
        stars = self.star_base.copy()
        stars[:, 2] += 0.48 * b_eased
        gold = stars[self.star_is_gold]
        lilac = stars[~self.star_is_gold]
        ax.scatter(
            gold[:, 0], gold[:, 1], gold[:, 2],
            s=self.star_sizes[self.star_is_gold] * (0.5 + 0.9 * b_eased),
            color="#ffd966", alpha=0.22 + 0.45 * b_eased, edgecolors="none", zorder=10,
        )
        ax.scatter(
            lilac[:, 0], lilac[:, 1], lilac[:, 2],
            s=self.star_sizes[~self.star_is_gold] * (0.5 + 0.7 * b_eased),
            color="#d8b8ff", alpha=0.20 + 0.38 * b_eased, edgecolors="none", zorder=10,
        )

        if b_global < 0.05:
            self.status_text.set_text("Bud state  •  Click anywhere to bloom  •  Drag to orbit 3D")
        elif b_global > 0.95:
            self.status_text.set_text("Full bloom!  •  Click to fold back to bud  •  Drag to orbit 3D")
        else:
            self.status_text.set_text(f"Blooming... {int(round(b_global * 100))}%")

    def on_press(self, event):
        if event.inaxes == self.ax and event.button == 1:
            self._press_xy = (event.x, event.y)

    def on_release(self, event):
        if self._press_xy is None or event.button != 1:
            return
        dx = (event.x or 0) - self._press_xy[0]
        dy = (event.y or 0) - self._press_xy[1]
        self._press_xy = None
        if (dx * dx + dy * dy) < 49.0:
            self.target_bloom = 0.0 if self.target_bloom > 0.5 else 1.0

    def step_animation(self, _frame):
        diff = self.target_bloom - self.bloom
        if abs(diff) > 0.004:
            step = np.clip(diff, -0.04, 0.04)
            self.bloom = float(np.clip(self.bloom + step, 0.0, 1.0))
            self.draw(self.bloom)
        return []


def create_figure() -> tuple[plt.Figure, BouquetRenderer]:
    fig = plt.figure(figsize=(8.6, 9.5), facecolor="#05030c")
    ax = fig.add_subplot(111, projection="3d", facecolor="#05030c")
    fig.subplots_adjust(left=0.0, right=1.0, bottom=0.04, top=0.95)
    renderer = BouquetRenderer(fig, ax)
    renderer.draw(bloom=0.0, elev=14, azim=-88)
    return fig, renderer


def main():
    parser = argparse.ArgumentParser(description="Interactive 3D Wrapped Sunflower & Lily Bouquet in Matplotlib")
    parser.add_argument("--save-preview", action="store_true", help="Render bud, mid-bloom & full-bloom PNG previews")
    parser.add_argument("--export-gif", action="store_true", help="Export blooming_bouquet.gif animation")
    args = parser.parse_args()

    out_dir = Path(__file__).resolve().parent
    fig, renderer = create_figure()

    if args.save_preview:
        bud_path = out_dir / "bud_preview.png"
        mid_path = out_dir / "mid_bloom_preview.png"
        bloom_path = out_dir / "bloom_preview.png"

        renderer.draw(bloom=0.0, elev=14, azim=-88)
        fig.savefig(bud_path, dpi=160, facecolor="#05030c")

        renderer.draw(bloom=0.48, elev=14, azim=-88)
        fig.savefig(mid_path, dpi=160, facecolor="#05030c")

        renderer.draw(bloom=1.0, elev=14, azim=-88)
        fig.savefig(bloom_path, dpi=160, facecolor="#05030c")
        print(f"Saved previews:\n  - {bud_path}\n  - {mid_path}\n  - {bloom_path}")
        plt.close(fig)
        return

    if args.export_gif:
        gif_path = out_dir / "blooming_bouquet.gif"
        n_frames = 44

        def update_gif(i):
            if i < 6:
                b = 0.0
            elif i < 30:
                b = (i - 6) / 23.0
            else:
                b = 1.0
            renderer.draw(bloom=b, elev=14, azim=-93 + i * 0.75)
            return []

        anim = FuncAnimation(fig, update_gif, frames=n_frames, interval=75, blit=False)
        anim.save(gif_path, writer=PillowWriter(fps=14), dpi=110)
        print(f"Saved GIF: {gif_path}")
        plt.close(fig)
        return

    fig.canvas.mpl_connect("button_press_event", renderer.on_press)
    fig.canvas.mpl_connect("button_release_event", renderer.on_release)
    _anim = FuncAnimation(fig, renderer.step_animation, interval=45, blit=False, cache_frame_data=False)
    plt.show()


if __name__ == "__main__":
    main()
