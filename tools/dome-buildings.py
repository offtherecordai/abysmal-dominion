#!/usr/bin/env python3
"""
Draws the Dome's vector buildings: public/sprites/buildings/*.svg.

The painted isometric sprites cover twelve buildings; these eight have no painting, so they are drawn here from
simple isometric solids (boxes, cylinders, domes) on a 512x512 canvas that matches the painted sprites (the same
viewpoint, the base of the structure near the bottom middle). Each carries its own small CSS animation (a plasma
column, steam, blinking windows, a turning fan, waving pennants...), which keeps running when the SVG is shown
through an <img>. "Reduce motion" stops them.

Run:  python3 tools/dome-buildings.py
"""
import math
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sprites', 'buildings')
OX, OY = 256, 360
C30, S30 = 0.8660254, 0.5


def P(x, y, z=0.0):
    return (OX + (x - y) * C30, OY + (x + y) * S30 - z)


def pts(*ps):
    return ' '.join(f'{p[0]:.1f},{p[1]:.1f}' for p in ps)


def poly(ps, fill, extra=''):
    return f'<polygon points="{pts(*ps)}" fill="{fill}" {extra}/>'


def box(x0, y0, x1, y1, z0, z1, c, edge='#0a111c', extra=''):
    top, left, right = c
    s = edge and f'stroke="{edge}" stroke-width="1.2" stroke-linejoin="round"'
    return (poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], left, f'{s} {extra}')
            + poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], right, f'{s} {extra}')
            + poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], top, f'{s} {extra}'))


def ell(cx, cy, z, r):
    sx, sy = P(cx, cy, z)
    return sx, sy, r * 1.2247, r * 0.7071


def cyl(cx, cy, r, z0, z1, side, top, edge='#0a111c', extra=''):
    sx, sy0, rx, ry = ell(cx, cy, z0, r)
    _, sy1, _, _ = ell(cx, cy, z1, r)
    s = edge and f'stroke="{edge}" stroke-width="1.2"'
    side_p = (f'<path d="M{sx - rx:.1f},{sy1:.1f} L{sx - rx:.1f},{sy0:.1f} A{rx:.1f},{ry:.1f} 0 0 0 {sx + rx:.1f},{sy0:.1f} '
              f'L{sx + rx:.1f},{sy1:.1f} A{rx:.1f},{ry:.1f} 0 0 1 {sx - rx:.1f},{sy1:.1f} Z" fill="{side}" {s} {extra}/>')
    top_p = f'<ellipse cx="{sx:.1f}" cy="{sy1:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{top}" {s} {extra}/>' if top else ''
    return side_p + top_p


def dome(cx, cy, r, z, h, fill, edge='#0a111c', extra=''):
    sx, sy, rx, ry = ell(cx, cy, z, r)
    s = edge and f'stroke="{edge}" stroke-width="1.2"'
    return (f'<path d="M{sx - rx:.1f},{sy:.1f} A{rx:.1f},{h:.1f} 0 0 1 {sx + rx:.1f},{sy:.1f} '
            f'A{rx:.1f},{ry:.1f} 0 0 1 {sx - rx:.1f},{sy:.1f} Z" fill="{fill}" {s} {extra}/>')


def ring(cx, cy, z, r, stroke, w=3, extra=''):
    sx, sy, rx, ry = ell(cx, cy, z, r)
    return f'<ellipse cx="{sx:.1f}" cy="{sy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="none" stroke="{stroke}" stroke-width="{w}" {extra}/>'


def face_l(x0, x1, y, z0, z1, fill, extra=''):
    """A panel on a face that looks towards +y (the lower-left face of a box)."""
    return poly([P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], fill, extra)


def face_r(y0, y1, x, z0, z1, fill, extra=''):
    """A panel on a face that looks towards +x (the lower-right face of a box)."""
    return poly([P(x, y0, z0), P(x, y1, z0), P(x, y1, z1), P(x, y0, z1)], fill, extra)


def flat(x0, y0, x1, y1, z, fill, extra=''):
    return poly([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], fill, extra)


STEEL = ('#3a4f6b', '#24344a', '#172334')
DARK = ('#2b3a50', '#1a2638', '#111a28')

BASE_CSS = """
.pulse{animation:pulse 2.4s ease-in-out infinite alternate}
.blink{animation:blink 3s steps(1) infinite}
.spin{transform-box:fill-box;transform-origin:center;animation:spin 6s linear infinite}
.rise{animation:rise 3.2s ease-in infinite}
.steam{transform-box:fill-box;transform-origin:center;animation:steam 4s ease-out infinite}
.wave{transform-box:fill-box;transform-origin:0 50%;animation:wave 1.8s ease-in-out infinite alternate}
.ripple{transform-box:fill-box;transform-origin:center;animation:ripple 3s ease-out infinite}
@keyframes pulse{from{opacity:.45}to{opacity:1}}
@keyframes blink{0%,100%{opacity:1}45%{opacity:.25}55%{opacity:1}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes rise{0%{transform:translateY(0);opacity:0}15%{opacity:1}100%{transform:translateY(-120px);opacity:0}}
@keyframes steam{0%{transform:translateY(0) scale(.5);opacity:0}20%{opacity:.7}100%{transform:translateY(-70px) scale(1.8);opacity:0}}
@keyframes wave{from{transform:skewY(-6deg) scaleX(.94)}to{transform:skewY(6deg) scaleX(1.04)}}
@keyframes ripple{0%{transform:scale(.3);opacity:.9}100%{transform:scale(1.4);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
"""


def doc(body, defs='', css=''):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
            f'<defs><filter id="g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>'
            f'<filter id="g2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter>'
            f'<linearGradient id="cs" x1="0" x2="1"><stop offset="0" stop-color="#1a2638"/><stop offset=".45" stop-color="#4a6585"/><stop offset="1" stop-color="#121c2a"/></linearGradient>'
            f'{defs}</defs><style>{BASE_CSS}{css}</style>{body}</svg>')


def plinth(accent, r=130):
    """The deck pad every vector building stands on, with its accent light along the two near edges."""
    a, b = P(-r, r, 16), P(r, r, 16)
    c = P(r, -r, 16)
    return (box(-r, -r, r, r, 0, 16, ('#2a3b52', '#1a283a', '#121d2c'))
            + flat(-r + 14, -r + 14, r - 14, r - 14, 16.5, 'none', 'stroke="#41597a" stroke-width="1.5" stroke-dasharray="10 8"')
            + f'<polyline points="{pts(a, b, c)}" fill="none" stroke="{accent}" stroke-width="7" opacity=".55" filter="url(#g2)"/>'
            + f'<polyline points="{pts(a, b, c)}" fill="none" stroke="{accent}" stroke-width="2.4"/>')


def glow(cx, cy, z, r, color, op=.5):
    sx, sy, rx, ry = ell(cx, cy, z, r)
    return f'<ellipse cx="{sx:.1f}" cy="{sy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="{color}" opacity="{op}" filter="url(#g)"/>'


# ---------------------------------------------------------------- Magma Core
def magma_core():
    cyan, violet = '#22d3ee', '#a78bfa'
    defs = ('<linearGradient id="col" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#7c3aed"/><stop offset=".5" stop-color="#22d3ee"/><stop offset="1" stop-color="#e0f2fe"/></linearGradient>'
            '<linearGradient id="col2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#22d3ee"/><stop offset=".55" stop-color="#a78bfa"/><stop offset="1" stop-color="#f5d0fe"/></linearGradient>'
            '<linearGradient id="glass" x1="0" x2="1"><stop offset="0" stop-color="#0e2a44" stop-opacity=".9"/><stop offset=".5" stop-color="#1e4a6e" stop-opacity=".35"/><stop offset="1" stop-color="#0b1d33" stop-opacity=".9"/></linearGradient>'
            '<linearGradient id="beam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#c4b5fd" stop-opacity=".85"/><stop offset="1" stop-color="#22d3ee" stop-opacity="0"/></linearGradient>')
    css = ('.xfade{animation:xf 3.4s ease-in-out infinite alternate}@keyframes xf{from{opacity:0}to{opacity:1}}'
           '.r1{animation-delay:-.6s}.r2{animation-delay:-1.2s}.r3{animation-delay:-1.8s}')
    o = [glow(0, 0, 40, 150, cyan, .35), plinth(cyan, 140)]
    o.append(cyl(0, 0, 120, 16, 34, 'url(#cs)', '#22324a'))
    o.append(ring(0, 0, 34, 104, cyan, 3, 'class="pulse"'))
    o.append(cyl(0, 0, 86, 34, 52, 'url(#cs)', '#1c2a3e'))
    # pylons, back to front around the column
    pyl = lambda x, y: (box(x - 13, y - 13, x + 13, y + 13, 52, 200, STEEL)
                        + face_l(x - 9, x + 9, y + 13, 170, 190, cyan, 'class="pulse"')
                        + face_r(y - 9, y + 9, x + 13, 170, 190, violet, 'class="pulse r2"'))
    o.append(pyl(-78, -78)); o.append(pyl(78, -78)); o.append(pyl(-78, 78))
    # the column: glass, the energy inside, rising plasma, rings
    sx, sy0, rx, _ = ell(0, 0, 52, 46)
    sy1 = P(0, 0, 300)[1]
    o.append(cyl(0, 0, 46, 52, 300, 'url(#glass)', None, '#0a111c'))
    o.append(f'<rect x="{sx - 22:.1f}" y="{sy1:.1f}" width="44" height="{sy0 - sy1:.1f}" rx="20" fill="url(#col)" opacity=".9"/>')
    o.append(f'<rect class="xfade" x="{sx - 22:.1f}" y="{sy1:.1f}" width="44" height="{sy0 - sy1:.1f}" rx="20" fill="url(#col2)"/>')
    o.append(f'<rect x="{sx - 30:.1f}" y="{sy1:.1f}" width="60" height="{sy0 - sy1:.1f}" rx="26" fill="{cyan}" opacity=".35" filter="url(#g)" class="pulse"/>')
    o.append(f'<rect x="{sx - 4:.1f}" y="{sy1:.1f}" width="8" height="{sy0 - sy1:.1f}" rx="4" fill="#f0fdff" class="pulse r1"/>')
    for i, d in enumerate([0, -0.8, -1.6, -2.4]):
        o.append(f'<circle class="rise" style="animation-delay:{d}s" cx="{sx + (-10, 8, -4, 12)[i]:.1f}" cy="{sy0 - 10:.1f}" r="{(6, 4, 5, 3)[i]}" fill="#f5f3ff"/>')
    for i, z in enumerate((100, 160, 220, 280)):
        o.append(cyl(0, 0, 50, z - 5, z + 5, 'url(#cs)', None))
        o.append(ring(0, 0, z + 5, 52, (cyan, violet)[i % 2], 3, f'class="pulse r{i % 4}"'))
    o.append(pyl(78, 78))
    # cap and beam
    o.append(cyl(0, 0, 60, 300, 316, 'url(#cs)', '#2c3e58'))
    o.append(ring(0, 0, 316, 40, violet, 4, 'class="pulse"'))
    cx, cy = P(0, 0, 316)
    o.append(f'<polygon class="pulse" points="{cx - 30:.1f},{cy:.1f} {cx + 30:.1f},{cy:.1f} {cx + 52:.1f},0 {cx - 52:.1f},0" fill="url(#beam)"/>')
    o.append(f'<ellipse cx="{cx:.1f}" cy="{cy:.1f}" rx="34" ry="14" fill="{violet}" filter="url(#g)" class="pulse"/>')
    return doc(''.join(o), defs, css)


# ---------------------------------------------------------------- Mess Hall
def mess_hall():
    amber = '#fbbf24'
    o = [glow(0, 0, 16, 120, amber, .22), plinth(amber)]
    o.append(cyl(-55, -25, 13, 16, 175, 'url(#cs)', '#33465f'))
    o.append(cyl(30, -35, 11, 16, 160, 'url(#cs)', '#33465f'))
    for i, (cx, cy, z) in enumerate(((-55, -25, 175), (-55, -25, 175), (30, -35, 160), (30, -35, 160))):
        sx, sy = P(cx, cy, z)
        o.append(f'<circle class="steam" style="animation-delay:{-i * 1.0:.1f}s" cx="{sx:.1f}" cy="{sy - 6:.1f}" r="12" fill="#cbd5e1" opacity=".6"/>')
    o.append(box(-105, -65, 105, 65, 16, 92, ('#4a5f7c', '#2f4260', '#1f2d42')))
    # pitched roof
    o.append(poly([P(-105, -65, 92), P(105, -65, 92), P(105, 0, 135), P(-105, 0, 135)], '#3c516c', 'stroke="#0a111c" stroke-width="1.2"'))
    o.append(poly([P(-105, 65, 92), P(105, 65, 92), P(105, 0, 135), P(-105, 0, 135)], '#5a6f8c', 'stroke="#0a111c" stroke-width="1.2"'))
    o.append(poly([P(105, -65, 92), P(105, 65, 92), P(105, 0, 135)], '#26364d', 'stroke="#0a111c" stroke-width="1.2"'))
    for x in range(-95, 100, 22):
        o.append(f'<line x1="{P(x, 65, 92)[0]:.1f}" y1="{P(x, 65, 92)[1]:.1f}" x2="{P(x, 0, 135)[0]:.1f}" y2="{P(x, 0, 135)[1]:.1f}" stroke="#2c3d55" stroke-width="2"/>')
    # galley window band and its light
    o.append(face_l(-92, 92, 65, 42, 70, amber, 'opacity=".35" filter="url(#g2)" class="pulse"'))
    o.append(face_l(-92, 92, 65, 44, 68, '#ffd36b', 'class="pulse"'))
    for x in range(-92, 93, 23):
        o.append(f'<line x1="{P(x, 65, 44)[0]:.1f}" y1="{P(x, 65, 44)[1]:.1f}" x2="{P(x, 65, 68)[0]:.1f}" y2="{P(x, 65, 68)[1]:.1f}" stroke="#3b2a12" stroke-width="2.5"/>')
    o.append(face_r(-50, -10, 105, 40, 70, '#ffd36b', 'class="pulse"'))
    o.append(face_r(10, 45, 105, 16, 64, '#120c05'))
    o.append(face_r(14, 41, 105, 18, 60, amber, 'opacity=".55" class="blink"'))
    # round galley pod at the front corner
    o.append(cyl(92, 92, 36, 16, 58, 'url(#cs)', None))
    o.append(dome(92, 92, 36, 58, 34, '#f59e0b', '#0a111c', 'opacity=".9" class="pulse"'))
    o.append(ring(92, 92, 58, 36, '#fde68a', 2.5))
    return doc(''.join(o))


# ---------------------------------------------------------------- Crew Quarters
def crew_quarters():
    teal = '#5eead4'
    o = [glow(0, 0, 16, 120, teal, .22), plinth(teal)]
    # connecting tubes first, behind the pods
    for (a, b) in (((-55, -45), (55, -30)), ((-55, -45), (-10, 60)), ((55, -30), (-10, 60))):
        pa, pb = P(*a, 60), P(*b, 60)
        o.append(f'<line x1="{pa[0]:.1f}" y1="{pa[1]:.1f}" x2="{pb[0]:.1f}" y2="{pb[1]:.1f}" stroke="#2a3b52" stroke-width="16" stroke-linecap="round"/>')
        o.append(f'<line x1="{pa[0]:.1f}" y1="{pa[1] - 4:.1f}" x2="{pb[0]:.1f}" y2="{pb[1] - 4:.1f}" stroke="#4f6a8c" stroke-width="3"/>')
    k = 0
    for (cx, cy, r, h) in ((-55, -45, 44, 150), (55, -30, 38, 112), (-10, 60, 46, 92)):
        o.append(cyl(cx, cy, r, 16, h, 'url(#cs)', None))
        for z in range(36, h - 8, 22):
            for th in range(-10, 111, 24):
                t = math.radians(th)
                wx, wy = P(cx + r * math.cos(t), cy + r * math.sin(t), z)
                k += 1
                cls = f' class="blink" style="animation-delay:{-(k * 0.37) % 3:.2f}s"' if k % 3 == 0 else ''
                o.append(f'<rect x="{wx - 3:.1f}" y="{wy - 5:.1f}" width="6" height="9" rx="1.5" fill="{teal}"{cls}/>')
        o.append(dome(cx, cy, r, h, r * 0.75, '#1f6f78', '#0a111c', 'opacity=".95"'))
        o.append(ring(cx, cy, h, r, teal, 2.5, 'class="pulse"'))
    ax, ay = P(-55, -45, 150 + 33)
    o.append(f'<line x1="{ax:.1f}" y1="{ay:.1f}" x2="{ax:.1f}" y2="{ay - 50:.1f}" stroke="#8aa2c0" stroke-width="3"/>')
    o.append(f'<circle class="blink" cx="{ax:.1f}" cy="{ay - 52:.1f}" r="5" fill="#f0fdfa"/><circle cx="{ax:.1f}" cy="{ay - 52:.1f}" r="10" fill="{teal}" opacity=".5" filter="url(#g2)" class="blink"/>')
    return doc(''.join(o))


# ---------------------------------------------------------------- Sickbay
def sickbay():
    rose = '#fb7185'
    pale = ('#d7e3ef', '#a9bccf', '#8095ab')
    o = [glow(0, 0, 16, 120, rose, .2), plinth(rose)]
    o.append(box(-100, -75, 55, 75, 16, 82, pale))
    o.append(box(-70, -55, 25, 45, 82, 118, pale))
    for x in range(-90, 45, 26):
        o.append(face_l(x, x + 16, 75, 40, 62, '#7dd3fc', 'opacity=".9"'))
    o.append(face_r(-60, -20, 55, 30, 62, '#7dd3fc', 'opacity=".9"'))
    o.append(face_r(10, 50, 55, 16, 60, '#2b3a50'))
    o.append(face_r(14, 46, 55, 56, 60, rose, 'class="blink"'))
    # glowing cross on the roof
    cx, cy, a, w = -22, -5, 30, 10
    cross = [P(cx - w, cy - a, 118.5), P(cx + w, cy - a, 118.5), P(cx + w, cy - w, 118.5), P(cx + a, cy - w, 118.5), P(cx + a, cy + w, 118.5), P(cx + w, cy + w, 118.5),
             P(cx + w, cy + a, 118.5), P(cx - w, cy + a, 118.5), P(cx - w, cy + w, 118.5), P(cx - a, cy + w, 118.5), P(cx - a, cy - w, 118.5), P(cx - w, cy - w, 118.5)]
    o.append(poly(cross, rose, 'filter="url(#g)" opacity=".8" class="pulse"'))
    o.append(poly(cross, '#ffe4e6'))
    # the decompression chamber
    o.append(cyl(92, 40, 30, 16, 92, 'url(#cs)', None))
    for z in (36, 62):
        o.append(ring(92, 40, z, 31, '#8aa2c0', 3))
    o.append(dome(92, 40, 30, 92, 26, rose, '#0a111c', 'opacity=".75" class="pulse"'))
    wx, wy = P(92 + 30 * math.cos(math.radians(45)), 40 + 30 * math.sin(math.radians(45)), 50)
    o.append(f'<circle cx="{wx:.1f}" cy="{wy:.1f}" r="8" fill="#7dd3fc" stroke="#475569" stroke-width="2.5"/>')
    return doc(''.join(o))


# ---------------------------------------------------------------- Hullguard Bay
def hullguard_bay():
    blue = '#60a5fa'
    gun = ('#4a5b72', '#2c394c', '#1d2735')
    o = [glow(0, 0, 16, 125, blue, .22), plinth(blue)]
    o.append(box(-80, -95, -50, -65, 16, 140, gun))
    o.append(cyl(-65, -80, 10, 140, 146, '#2c394c', '#4a5b72'))
    sx, sy = P(-65, -80, 152)
    o.append(f'<circle class="blink" cx="{sx:.1f}" cy="{sy:.1f}" r="5" fill="{blue}"/>')
    o.append(box(-108, -85, 108, 85, 16, 72, gun))
    o.append(box(-82, -60, 82, 60, 72, 124, ('#56687f', '#33435a', '#222e3f')))
    # sloped armour skirt on the near faces
    o.append(poly([P(-82, 60, 124), P(82, 60, 124), P(108, 85, 72), P(-108, 85, 72)], '#3e5068', 'stroke="#0a111c" stroke-width="1.2"'))
    o.append(poly([P(82, -60, 124), P(82, 60, 124), P(108, 85, 72), P(108, -85, 72)], '#2a374a', 'stroke="#0a111c" stroke-width="1.2"'))
    for x in range(-96, 100, 24):
        p = P(x, 85, 68)
        o.append(f'<circle cx="{p[0]:.1f}" cy="{p[1]:.1f}" r="2" fill="#8aa2c0"/>')
    # the gate and its shield crest
    o.append(face_l(-30, 30, 85, 16, 60, '#0b121d'))
    o.append(face_l(-26, 26, 85, 52, 56, blue, 'class="pulse"'))
    gx, gy = P(-70, 85, 44)
    o.append(f'<path d="M{gx:.1f},{gy - 22:.1f} l15,6 v12 c0,10 -8,16 -15,20 c-7,-4 -15,-10 -15,-20 v-12 z" fill="{blue}" filter="url(#g2)" opacity=".8" class="pulse"/>')
    o.append(f'<path d="M{gx:.1f},{gy - 22:.1f} l15,6 v12 c0,10 -8,16 -15,20 c-7,-4 -15,-10 -15,-20 v-12 z" fill="#0f1b2d" stroke="#bfdbfe" stroke-width="2"/>')
    # roof fan
    fx, fy, rx, ry = ell(10, -5, 124.5, 30)
    o.append(f'<ellipse cx="{fx:.1f}" cy="{fy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="#121b28" stroke="#6b7f99" stroke-width="2"/>')
    o.append(f'<g transform="translate({fx:.1f} {fy:.1f}) scale(1 {ry / rx:.3f})"><g class="spin"><path d="M0,0 L-6,-34 L6,-34 Z M0,0 L-6,34 L6,34 Z M0,0 L-34,-6 L-34,6 Z M0,0 L34,-6 L34,6 Z" fill="#7b8fa9"/><circle r="7" fill="{blue}"/></g></g>')
    return doc(''.join(o))


# ---------------------------------------------------------------- Spearhead & Diver Bay
def spearhead_bay():
    lime, cyan = '#a3e635', '#22d3ee'
    defs = '<linearGradient id="pool" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0e7490"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>'
    o = [glow(0, 0, 16, 125, lime, .2), plinth(lime)]
    o.append(box(-115, -100, 5, 95, 16, 80, ('#4b5d73', '#2f3d50', '#1f2a39')))
    o.append(box(5, -100, 112, -25, 16, 62, ('#45576c', '#2b394b', '#1c2635')))
    # diver pool in the deck
    o.append(flat(18, -12, 115, 112, 16.5, '#0b2a3a'))
    o.append(flat(24, -6, 109, 106, 17, 'url(#pool)', 'opacity=".9"'))
    for i in range(3):
        sx, sy, rx, ry = ell(66, 50, 17, 30)
        o.append(f'<ellipse class="ripple" style="animation-delay:{-i:.0f}s" cx="{sx:.1f}" cy="{sy:.1f}" rx="{rx:.1f}" ry="{ry:.1f}" fill="none" stroke="#cffafe" stroke-width="2"/>')
    for i, (x, y) in enumerate(((50, 30), (80, 70), (65, 90))):
        sx, sy = P(x, y, 18)
        o.append(f'<circle class="rise" style="animation-delay:{-i * 1.1:.1f}s;animation-duration:2.6s" cx="{sx:.1f}" cy="{sy:.1f}" r="3" fill="#ecfeff"/>')
    # launch rail from the bay into the pool
    a, b = P(5, 40, 40), P(60, 40, 17)
    o.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#94a3b8" stroke-width="5"/>')
    # chevron crest and windows
    o.append(face_l(-105, -5, 95, 50, 56, lime, 'class="pulse"'))
    cx, cy = P(-55, 95, 32)
    o.append(f'<path d="M{cx - 18:.1f},{cy + 4:.1f} l18,-12 l18,12 l-6,4 l-12,-8 l-12,8 z" fill="{lime}" filter="url(#g2)" class="pulse"/><path d="M{cx - 18:.1f},{cy + 4:.1f} l18,-12 l18,12 l-6,4 l-12,-8 l-12,8 z" fill="#ecfccb"/>')
    o.append(face_r(-90, -40, 5, 30, 60, cyan, 'opacity=".7"'))
    # lance rack and mast on the roof
    for x in (-95, -80, -65):
        a, b = P(x, -80, 80), P(x + 10, -80, 128)
        o.append(f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" stroke="#cbd5e1" stroke-width="3"/>')
    mx, my = P(-20, -20, 80)
    o.append(f'<line x1="{mx:.1f}" y1="{my:.1f}" x2="{mx:.1f}" y2="{my - 70:.1f}" stroke="#94a3b8" stroke-width="3"/><circle class="blink" cx="{mx:.1f}" cy="{my - 72:.1f}" r="5" fill="{lime}"/>')
    return doc(''.join(o), defs)


# ---------------------------------------------------------------- Perimeter Bulkhead
def perimeter_bulkhead():
    red, amber = '#f87171', '#fbbf24'
    wall = ('#5b6676', '#3a4453', '#262e3a')
    o = [glow(0, 0, 16, 125, red, .2), plinth(red)]
    o.append(cyl(-112, -10, 30, 16, 138, 'url(#cs)', None))
    o.append(dome(-112, -10, 30, 138, 22, '#475569'))
    o.append(box(-118, -28, 118, 22, 16, 112, wall))
    for x in (-70, 0, 70):
        o.append(box(x - 12, 22, x + 12, 44, 16, 92, ('#677284', '#465062', '#2d3542')))
    # hazard band
    for i, x in enumerate(range(-118, 118, 16)):
        o.append(face_l(x, min(x + 16, 118), 22, 96, 108, amber if i % 2 == 0 else '#1f2937'))
    # blast door
    o.append(face_l(-28, 28, 22, 16, 80, '#1b222d', 'stroke="#0a111c" stroke-width="1.2"'))
    a, b, c = P(-28, 22, 16), P(0, 22, 46), P(28, 22, 16)
    o.append(f'<polyline points="{pts(a, b, c)}" fill="none" stroke="{amber}" stroke-width="3"/>')
    # warning lights along the top
    for i, x in enumerate(range(-100, 101, 40)):
        sx, sy = P(x, -3, 112)
        o.append(f'<circle class="blink" style="animation-delay:{-i * 0.5:.1f}s" cx="{sx:.1f}" cy="{sy - 4:.1f}" r="5" fill="{red}"/><circle class="blink" style="animation-delay:{-i * 0.5:.1f}s" cx="{sx:.1f}" cy="{sy - 4:.1f}" r="11" fill="{red}" opacity=".45" filter="url(#g2)"/>')
    o.append(cyl(112, -5, 30, 16, 138, 'url(#cs)', None))
    o.append(dome(112, -5, 30, 138, 22, '#475569'))
    for cx, cy in ((-112, -10), (112, -5)):
        sx, sy = P(cx, cy, 138 + 22)
        o.append(f'<circle class="pulse" cx="{sx:.1f}" cy="{sy:.1f}" r="6" fill="{red}"/>')
    return doc(''.join(o))


# ---------------------------------------------------------------- Covenant Hall
def covenant_hall():
    gold, violet = '#fcd34d', '#c084fc'
    stone = ('#7c8aa0', '#56647a', '#3d4758')
    defs = ('<radialGradient id="dm" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fde68a"/><stop offset=".45" stop-color="#b7791f"/><stop offset="1" stop-color="#5b3b0e"/></radialGradient>')
    o = [glow(0, 0, 16, 125, violet, .25), plinth(gold)]
    o.append(box(-112, -112, 112, 112, 16, 28, stone))
    o.append(box(-96, -96, 96, 96, 28, 40, ('#8592a6', '#5d6a7f', '#434d5e')))
    cols = [(75 * math.cos(math.radians(a)), 75 * math.sin(math.radians(a))) for a in range(0, 360, 45)]
    back = [c for c in cols if c[0] + c[1] < 0]
    front = [c for c in cols if c[0] + c[1] >= 0]
    for (x, y) in sorted(back, key=lambda c: c[0] + c[1]):
        o.append(cyl(x, y, 8, 40, 122, 'url(#cs)', '#9aa7ba'))
    o.append(cyl(0, 0, 60, 40, 122, 'url(#cs)', None))
    o.append(poly([P(-10, 60, 40), P(10, 60, 40), P(10, 60, 92), P(-10, 60, 92)], violet, 'opacity=".9" class="pulse"'))
    for (x, y) in sorted(front, key=lambda c: c[0] + c[1]):
        o.append(cyl(x, y, 8, 40, 122, 'url(#cs)', '#9aa7ba'))
    o.append(cyl(0, 0, 88, 122, 136, '#7a6630', '#b89a4a'))
    o.append(ring(0, 0, 136, 88, gold, 2.5, 'class="pulse"'))
    o.append(dome(0, 0, 80, 136, 84, 'url(#dm)'))
    sx, sy = P(0, 0, 136)
    for dx in (-60, -30, 0, 30, 60):
        o.append(f'<path d="M{sx:.1f},{sy - 84:.1f} Q{sx + dx * 1.15:.1f},{sy - 60:.1f} {sx + dx * 1.6:.1f},{sy:.1f}" fill="none" stroke="{violet}" stroke-width="2" opacity=".6"/>')
    o.append(f'<line x1="{sx:.1f}" y1="{sy - 84:.1f}" x2="{sx:.1f}" y2="{sy - 120:.1f}" stroke="{gold}" stroke-width="4"/>')
    o.append(f'<path class="pulse" d="M{sx:.1f},{sy - 142:.1f} l12,14 l-12,14 l-12,-14 z" fill="{violet}" filter="url(#g2)"/><path d="M{sx:.1f},{sy - 140:.1f} l9,12 l-9,12 l-9,-12 z" fill="#f5d0fe"/>')
    for (x, y) in ((-100, 100), (100, 100)):
        bx, by = P(x, y, 28)
        o.append(f'<line x1="{bx:.1f}" y1="{by:.1f}" x2="{bx:.1f}" y2="{by - 110:.1f}" stroke="#cbd5e1" stroke-width="3"/>')
        o.append(f'<path class="wave" d="M{bx:.1f},{by - 108:.1f} h34 l-8,12 l8,12 h-34 z" fill="{violet}"/>')
    return doc(''.join(o), defs)


ART = {
    'magma_core': magma_core, 'mess_hall': mess_hall, 'crew_quarters': crew_quarters, 'sickbay': sickbay,
    'hullguard_bay': hullguard_bay, 'spearhead_bay': spearhead_bay, 'perimeter_bulkhead': perimeter_bulkhead,
    'covenant_hall': covenant_hall,
}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in ART.items():
        svg = fn()
        with open(os.path.join(OUT, f'{name}.svg'), 'w') as f:
            f.write(svg)
        print(f'{name}.svg  {len(svg):,} bytes')
