# Tråkk – 3D-modeller til landskapsvisningen (Blender 5.x).
# Bygger rytter og sykkel med egne ledd (lår, legg, krank, pedaler, hjul) og landskapselementer
# (gran, bjørk, naust, hus, stein, refleksstolpe, autovern), og eksporterer dem til app/modeller/fjord.glb.
#
# Kjør i Blender (Scripting) eller: blender --background --python bygg_modeller.py -- [--render bilde.png]
# Alle deler har ett materiale og farge per flate (fargeattributt «Col»), slik at navnene beholdes i glTF.
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else bpy.path.abspath('//')
OUT_GLB = os.path.normpath(os.path.join(HERE, '..', 'app', 'modeller', 'fjord.glb'))
random.seed(7)

# ---------- rydd scenen ----------
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for coll in list(bpy.data.collections):
    bpy.data.collections.remove(coll)
for me in list(bpy.data.meshes):
    bpy.data.meshes.remove(me)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
scene = bpy.context.scene
EXPORT = bpy.data.collections.new('Eksport'); scene.collection.children.link(EXPORT)
PREVIEW = bpy.data.collections.new('Forhandsvisning'); scene.collection.children.link(PREVIEW)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def col(h):
    h = h.lstrip('#')
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def make_material(name, rough=0.85, emissive=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    if emissive:
        nt.links.new(vc.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = 2.0
    return m


MAT = make_material('Farge')
MAT_GLOW = make_material('Lys', rough=0.6, emissive=True)


class Part:
    """Samler geometri i én bmesh med farge per flate."""

    def __init__(self):
        self.bm = bmesh.new()
        self.cols = {}

    def _tag(self, verts, c):
        for v in verts:
            for f in v.link_faces:
                if f not in self.cols:
                    self.cols[f] = col(c)

    def box(self, size, center, c, rot=None):
        vs = bmesh.ops.create_cube(self.bm, size=1.0)['verts']
        bmesh.ops.scale(self.bm, vec=Vector(size), verts=vs)
        if rot is not None:
            bmesh.ops.rotate(self.bm, cent=Vector(), matrix=rot, verts=vs)
        bmesh.ops.translate(self.bm, vec=Vector(center), verts=vs)
        self._tag(vs, c)
        return vs

    def cyl(self, a, b, r1, c, r2=None, seg=8):
        a, b = Vector(a), Vector(b)
        d = b - a
        vs = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1,
                                   radius2=(r1 if r2 is None else r2), depth=max(d.length, 1e-4))['verts']
        q = Vector((0, 0, 1)).rotation_difference(d.normalized())
        bmesh.ops.rotate(self.bm, cent=Vector(), matrix=q.to_matrix(), verts=vs)
        bmesh.ops.translate(self.bm, vec=(a + b) / 2, verts=vs)
        self._tag(vs, c)
        return vs

    def ico(self, r, center, c, sub=1, scale=(1, 1, 1), cut_below=None, jitter=0.0):
        vs = bmesh.ops.create_icosphere(self.bm, subdivisions=sub, radius=r)['verts']
        for v in vs:
            if jitter:
                v.co += Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1))) * jitter * r
        bmesh.ops.scale(self.bm, vec=Vector(scale), verts=vs)
        if cut_below is not None:
            for v in vs:
                v.co.z = max(v.co.z, cut_below)
        bmesh.ops.translate(self.bm, vec=Vector(center), verts=vs)
        self._tag(vs, c)
        return vs

    def cone(self, r1, r2, h, base, c, seg=7, twist=0.0):
        vs = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=True, segments=seg, radius1=r1, radius2=r2, depth=h)['verts']
        if twist:
            bmesh.ops.rotate(self.bm, cent=Vector(), matrix=Matrix.Rotation(twist, 3, 'Z'), verts=vs)
        bmesh.ops.translate(self.bm, vec=Vector(base) + Vector((0, 0, h / 2)), verts=vs)
        self._tag(vs, c)
        return vs

    def prism_roof(self, w, l, h, base, c, overhang=0.25):
        # saltak: trekantprisme langs Y
        x, y, z = base
        hw, hl = w / 2 + overhang, l / 2 + overhang
        bm = self.bm
        v = [bm.verts.new(p) for p in [
            (x - hw, y - hl, z), (x + hw, y - hl, z), (x, y - hl, z + h),
            (x - hw, y + hl, z), (x + hw, y + hl, z), (x, y + hl, z + h)]]
        faces = [bm.faces.new(f) for f in [(v[0], v[2], v[1]), (v[3], v[4], v[5]), (v[0], v[3], v[5], v[2]),
                                           (v[1], v[2], v[5], v[4]), (v[0], v[1], v[4], v[3])]]
        for f in faces:
            self.cols[f] = col(c)

    def torus(self, R, r, center, c, seg=28, rseg=6):
        # torus i YZ-planet: hjul som ruller langs Y
        rings = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ring = []
            for j in range(rseg):
                b = 2 * math.pi * j / rseg
                rr = R + r * math.cos(b)
                ring.append(self.bm.verts.new(Vector((r * math.sin(b), rr * math.cos(a), rr * math.sin(a))) + Vector(center)))
            rings.append(ring)
        for i in range(seg):
            for j in range(rseg):
                f = self.bm.faces.new((rings[i][j], rings[(i + 1) % seg][j], rings[(i + 1) % seg][(j + 1) % rseg], rings[i][(j + 1) % rseg]))
                self.cols[f] = col(c)

    def loft(self, rings, colfn, n=16, cap=True):
        """rings: [(senter, u, v, rx, ry)], colfn(ring, seg, vinkel) -> farge for flaten mellom ring og ring+1."""
        vr = []
        for (cen, u, v, rx, ry) in rings:
            ring = []
            for i in range(n):
                t = 2 * math.pi * i / n
                ring.append(self.bm.verts.new(Vector(cen) + Vector(u) * rx * math.cos(t) + Vector(v) * ry * math.sin(t)))
            vr.append(ring)
        for k in range(len(vr) - 1):
            for i in range(n):
                f = self.bm.faces.new((vr[k][i], vr[k][(i + 1) % n], vr[k + 1][(i + 1) % n], vr[k + 1][i]))
                self.cols[f] = col(colfn(k, i, 2 * math.pi * (i + 0.5) / n))
        if cap:
            f0 = self.bm.faces.new(list(reversed(vr[0]))); self.cols[f0] = col(colfn(0, 0, 0))
            f1 = self.bm.faces.new(vr[-1]); self.cols[f1] = col(colfn(len(vr) - 2, 0, 0))

    def build(self, name, loc=(0, 0, 0), parent=None, coll=EXPORT, mat=None, glow_faces=None):
        me = bpy.data.meshes.new(name)
        self.bm.normal_update()
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        faces = list(self.bm.faces)
        self.bm.to_mesh(me)
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        for poly in me.polygons:
            c = self.cols.get(faces[poly.index], (1, 1, 1, 1))
            for li in poly.loop_indices:
                ca.data[li].color = c
            poly.use_smooth = False
        me.materials.append(mat or MAT)
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        ob.location = loc
        if parent is not None:
            ob.parent = parent
        self.bm.free()
        return ob


# ---------- farger ----------
INK = '#e9eef3'; DARK = '#1b2128'; GRAPH = '#2c333c'; TYRE = '#111316'; RIM = '#8e98a3'
SKIN = '#c4907a'; SHOE = '#14171b'; SOCK = '#e9eef3'
ZONES = ['#6f757b', '#46afec', '#5dd786', '#f4d340', '#fd8537', '#d73240', '#d05fc8']

# =====================================================================
# Rytter og sykkel. Blender: X høyre, Y fram, Z opp (glTF: Y opp, -Z fram)
# =====================================================================
root = bpy.data.objects.new('Rytter', None)
EXPORT.objects.link(root)

R = 0.34
REAR = Vector((0, -0.50, R)); FRONT = Vector((0, 0.50, R))
BB = Vector((0, -0.07, 0.28)); SEAT = Vector((0, -0.22, 0.78)); SADDLE = Vector((0, -0.27, 0.93))
HT_TOP = Vector((0, 0.39, 0.82)); HT_BOT = Vector((0, 0.43, 0.66))

p = Part()
T = 0.022
p.cyl(BB, SEAT, T, GRAPH)
p.cyl(SEAT, HT_TOP, T, GRAPH)
p.cyl(BB, HT_BOT, 0.027, GRAPH)
p.cyl(HT_BOT, HT_TOP, 0.029, GRAPH)
for sx in (-0.055, 0.055):
    p.cyl(BB + Vector((sx * 0.4, 0, 0)), REAR + Vector((sx, 0, 0)), 0.012, GRAPH)
    p.cyl(SEAT + Vector((sx * 0.3, 0, 0)), REAR + Vector((sx, 0, 0)), 0.011, GRAPH)
    p.cyl(HT_BOT + Vector((sx * 0.4, 0, 0)), FRONT + Vector((sx * 0.8, 0, 0)), 0.013, GRAPH)
p.cyl(SEAT, SADDLE + Vector((0, 0.02, -0.02)), 0.014, RIM)
p.box((0.12, 0.27, 0.035), SADDLE, DARK)
p.cyl(HT_TOP + Vector((0, 0, 0.02)), Vector((0, 0.49, 0.86)), 0.016, DARK)
p.cyl(Vector((-0.21, 0.49, 0.86)), Vector((0.21, 0.49, 0.86)), 0.013, DARK)
for sx in (-0.2, 0.2):
    p.cyl(Vector((sx, 0.49, 0.86)), Vector((sx, 0.55, 0.84)), 0.017, DARK)
    p.cyl(Vector((sx, 0.55, 0.84)), Vector((sx, 0.56, 0.74)), 0.013, DARK)
# signatur: sonestripe på overrøret
a, b = SEAT + Vector((0, 0.07, 0.01)), HT_TOP - Vector((0, 0.07, 0))
for i, c in enumerate(ZONES):
    p.cyl(a.lerp(b, i / 7), a.lerp(b, (i + 0.86) / 7), T + 0.003, c)
bottle_a = BB.lerp(HT_BOT, 0.30) + Vector((0, 0, 0.045)); bottle_b = BB.lerp(HT_BOT, 0.62) + Vector((0, 0, 0.045))
p.cyl(bottle_a, bottle_b, 0.036, INK, seg=10)
p.cyl(bottle_b, bottle_b + (bottle_b - bottle_a).normalized() * 0.03, 0.018, DARK, seg=8)
p.build('Ramme', parent=root)


def wheel(name, center):
    w = Part()
    w.torus(R - 0.013, 0.017, (0, 0, 0), TYRE)
    w.torus(R - 0.045, 0.012, (0, 0, 0), RIM, rseg=4)
    w.cyl((-0.045, 0, 0), (0.045, 0, 0), 0.024, RIM)
    for k in range(8):
        ang = k * math.pi / 4
        end = Vector((0, (R - 0.05) * math.cos(ang), (R - 0.05) * math.sin(ang)))
        w.cyl((0.025 if k % 2 else -0.025, 0, 0), end, 0.004, RIM, seg=4)
    return w.build(name, loc=center, parent=root)


wheel('HjulBak', REAR)
wheel('HjulFram', FRONT)

k = Part()
k.cyl((-0.075, 0, 0), (0.075, 0, 0), 0.02, RIM)
k.cyl((0.065, 0, 0), (0.065, 0, -0.17), 0.012, RIM)   # høyre arm peker ned ved vinkel 0
k.cyl((-0.065, 0, 0), (-0.065, 0, 0.17), 0.012, RIM)  # venstre arm peker opp
k.torus(0.10, 0.007, (0.05, 0, 0), RIM, seg=20, rseg=4)
k.build('Krank', loc=BB, parent=root)
for name in ('PedalV', 'PedalH'):
    pp = Part()
    pp.box((0.09, 0.075, 0.02), (0, 0, 0), DARK)
    pp.build(name, loc=BB, parent=root)

HIP_Y, HIP_Z = -0.24, 0.98
lean = math.radians(50)
TORSO = 0.60
SPINE = Vector((0, math.sin(lean), math.cos(lean)))
BACKN = Vector((0, -math.cos(lean), math.sin(lean)))      # rygg-normal (bakover/opp)
XA = Vector((1, 0, 0))
HIP = Vector((0, HIP_Y, HIP_Z))
SH = HIP + SPINE * TORSO
body = Part()
N = 18
# overkropp som loft: hofte (shorts) -> midje -> bryst -> skuldre, med sonestripe tvers over ryggen
prof = [(-0.04, 0.150, 0.115), (0.10, 0.158, 0.118), (0.32, 0.142, 0.104), (0.58, 0.178, 0.118), (0.80, 0.196, 0.112), (0.95, 0.165, 0.095), (1.0, 0.09, 0.07)]
rings = [(HIP + SPINE * (t * TORSO), XA, BACKN, rx, ry) for (t, rx, ry) in prof]
back_idx = sorted([i for i in range(N) if math.sin(2 * math.pi * (i + 0.5) / N) > 0.05], key=lambda i: math.cos(2 * math.pi * (i + 0.5) / N))
mid0 = (len(back_idx) - 7) // 2
zone_of = {fi: ZONES[j - mid0] for j, fi in enumerate(back_idx) if 0 <= j - mid0 < 7}
def torso_col(k, i, ang):
    if k == 0:
        return DARK
    if k == 3 and i in zone_of:
        return zone_of[i]
    return INK
body.loft(rings, torso_col, n=N)
# rumpe/shorts mot sadelen
body.ico(0.13, HIP + Vector((0, -0.03, -0.03)), DARK, sub=2, scale=(1.15, 1.0, 0.75))
# skuldre
for sx in (-1, 1):
    body.ico(0.075, SH + XA * 0.165 * sx - SPINE * 0.03, INK, sub=1)
# hals og hode
neck_top = SH + SPINE * 0.04 + Vector((0, 0.06, 0.07))
body.cyl(SH - SPINE * 0.02, neck_top, 0.048, SKIN, r2=0.045, seg=8)
head = neck_top + Vector((0, 0.075, 0.075))
body.ico(0.112, head, SKIN, sub=2, scale=(0.86, 1.02, 0.98))
# aerohjelm, hvit med mørk kant og ventiler
hv = body.ico(0.142, head + Vector((0, -0.03, 0.04)), INK, sub=2, scale=(0.92, 1.32, 0.74), cut_below=-0.035)
for v in hv:
    if v.co.z < head.z + 0.012:
        for f in v.link_faces:
            body.cols[f] = col(DARK)
for vx in (-0.045, 0.0, 0.045):
    body.box((0.022, 0.2, 0.02), head + Vector((vx, -0.03, 0.142)), DARK)
body.box((0.19, 0.05, 0.035), head + Vector((0, 0.105, 0.005)), DARK)   # brille
# armer: skulder -> albue (bøyd) -> hender på hoods
for sx in (-1, 1):
    s0 = SH + XA * 0.175 * sx - SPINE * 0.05
    hand = Vector((0.2 * sx, 0.55, 0.865))
    elbow = s0.lerp(hand, 0.5) + Vector((0.06 * sx, -0.04, -0.05))
    body.cyl(s0, elbow, 0.05, INK, r2=0.043, seg=8)
    body.cyl(elbow, elbow.lerp(hand, 0.85), 0.04, SKIN, r2=0.032, seg=8)
    body.ico(0.038, hand, DARK, sub=1, scale=(1.0, 1.3, 0.9))
body.build('Kropp', parent=root)

# ---------- O Korshaug-logoen på ryggen (årringer + ordmerke i Geist SemiBold, som i logo.svg) ----------
def build_logo(width=0.235, t_center=0.43, lift=0.0045, ink='#14130f'):
    bm = bmesh.new()
    # årringene fra logo-merke.svg: (cx, cy, r), strek 2.4 (SVG-enheter, y nedover)
    for cx, cy, r in ((32, 32, 28), (33.5, 30.5, 20.5), (35, 29, 13), (36, 28, 6)):
        n = 64
        inner, outer = [], []
        for i in range(n):
            a = 2 * math.pi * i / n
            inner.append(bm.verts.new((cx + (r - 1.2) * math.cos(a), -(cy + (r - 1.2) * math.sin(a)), 0)))
            outer.append(bm.verts.new((cx + (r + 1.2) * math.cos(a), -(cy + (r + 1.2) * math.sin(a)), 0)))
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((inner[i], outer[i], outer[j], inner[j]))
    # ordmerket «O Korshaug», grunnlinje x=80, y=42.5, størrelse 30
    fc = bpy.data.curves.new('LogoTekst', 'FONT')
    fc.body = 'O Korshaug'
    fc.font = bpy.data.fonts.load(os.path.join(HERE, 'geist-logo.ttf'), check_existing=True)
    fc.size = 30
    fc.space_character = 0.97        # letter-spacing -0.6 i SVG-en
    fc.resolution_u = 3
    tob = bpy.data.objects.new('LogoTekstTmp', fc)
    scene.collection.objects.link(tob)
    dg = bpy.context.evaluated_depsgraph_get()
    tme = bpy.data.meshes.new_from_object(tob.evaluated_get(dg))
    tme.transform(Matrix.Translation((80, -42.5, 0)))
    bm.from_mesh(tme)
    bpy.data.objects.remove(tob, do_unlink=True)
    bpy.data.meshes.remove(tme)
    bpy.data.curves.remove(fc)
    bm.normal_update()
    flip = [f for f in bm.faces if f.normal.z < 0]
    if flip:
        bmesh.ops.reverse_faces(bm, faces=flip)
    xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    sc = width / (maxx - minx)
    cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
    def rxry(t):
        for (t0, a0, b0), (t1, a1, b1) in zip(prof, prof[1:]):
            if t0 <= t <= t1:
                k = (t - t0) / (t1 - t0)
                return a0 + (a1 - a0) * k, b0 + (b1 - b0) * k
        return prof[-1][1], prof[-1][2]
    for v in bm.verts:
        u = (v.co.x - cx) * sc
        h = (v.co.y - cy) * sc
        t = t_center + h / TORSO
        rx, ry = rxry(t)
        q = max(0.0, 1 - (u / rx) ** 2)
        v.co = HIP + SPINE * (t * TORSO) + XA * u + BACKN * (ry * math.sqrt(q) + lift)
    me = bpy.data.meshes.new('Logo')
    bm.to_mesh(me); bm.free()
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    c = col(ink)
    for li in range(len(me.loops)):
        ca.data[li].color = c
    for pl in me.polygons:
        pl.use_smooth = False
    me.materials.append(MAT)
    ob = bpy.data.objects.new('Logo', me)
    EXPORT.objects.link(ob)
    ob.parent = root
    return ob


build_logo()

L1, L2 = 0.44, 0.46
for side, sx in (('V', -0.095), ('H', 0.095)):
    th = Part()
    th.cyl((0, 0, 0.02), (0, 0, -L1 * 0.6), 0.085, DARK, r2=0.072, seg=10)
    th.cyl((0, 0, -L1 * 0.6), (0, 0, -L1), 0.068, SKIN, r2=0.052, seg=10)
    th.ico(0.055, (0, 0.005, -L1), SKIN, sub=1)
    th.build('Laar' + side, loc=(sx, HIP_Y, HIP_Z), parent=root)
    sh = Part()
    sh.cyl((0, 0, 0), (0, -0.012, -L2 * 0.32), 0.05, SKIN, r2=0.06, seg=10)
    sh.cyl((0, -0.012, -L2 * 0.32), (0, 0, -L2 * 0.68), 0.06, SKIN, r2=0.036, seg=10)
    sh.cyl((0, 0, -L2 * 0.68), (0, 0, -L2 * 0.88), 0.037, SOCK, seg=10)
    sh.box((0.085, 0.25, 0.065), (0, 0.055, -L2 + 0.025), SHOE)
    sh.box((0.07, 0.08, 0.02), (0, -0.04, -L2 + 0.07), INK)
    sh.build('Legg' + side, loc=(sx, HIP_Y, HIP_Z - L1), parent=root)

# =====================================================================
# Landskapselementer (origo midt i bunnen; plasseres med instansiering i appen)
# =====================================================================
ASSET_X = [6]


def asset_loc():
    ASSET_X[0] += 9
    return (ASSET_X[0], 0, 0)


GREENS = ['#1f4532', '#244f39', '#2a5940', '#2f6347']
g = Part()
g.cyl((0, 0, 0), (0, 0, 1.4), 0.2, '#4a3a2e', r2=0.15, seg=6)
for i, (r1, h, z) in enumerate([(1.75, 2.4, 0.9), (1.4, 2.1, 2.2), (1.05, 1.9, 3.3), (0.7, 1.7, 4.3), (0.38, 1.4, 5.2)]):
    g.cone(r1, 0.05, h, (0, 0, z), GREENS[min(i, 3)], seg=7, twist=i * 0.45)
g.build('Gran', loc=asset_loc())

bj = Part()
bj.cyl((0, 0, 0), (0, 0, 3.4), 0.13, '#dde2e5', r2=0.09, seg=6)
for zz in (0.7, 1.4, 2.0, 2.7):
    bj.box((0.2, 0.06, 0.05), (0.06, 0.09, zz), '#2a2c2e', rot=Matrix.Rotation(random.uniform(-0.6, 0.6), 3, 'Z'))
for c, off, rr in (('#5f8f45', (0, 0, 3.6), 1.25), ('#6c9c4c', (0.6, 0.3, 3.0), 0.95), ('#78a855', (-0.5, -0.2, 3.1), 0.9), ('#6a9a4b', (0.1, 0.4, 4.3), 0.8)):
    bj.ico(rr, off, c, sub=1, scale=(1, 1, 0.9), jitter=0.12)
bj.build('Bjork', loc=asset_loc())

n = Part()
n.box((4.2, 6.0, 2.6), (0, 0, 1.3), '#7f3428')
n.prism_roof(4.2, 6.0, 1.8, (0, 0, 2.6), '#2a2e33', overhang=0.3)
n.box((2.2, 0.06, 2.1), (0, -3.02, 1.05), '#5c251d')
n.box((0.12, 0.08, 2.4), (-2.12, -3.02, 1.3), '#e5e2dc'); n.box((0.12, 0.08, 2.4), (2.12, -3.02, 1.3), '#e5e2dc')
n.build('Naust', loc=asset_loc())

hs = Part()
hs.box((6.0, 8.5, 3.0), (0, 0, 1.5), '#e4e0d8')
hs.prism_roof(6.0, 8.5, 2.3, (0, 0, 3.0), '#2e3338', overhang=0.35)
hs.box((0.7, 0.7, 2.2), (2.0, 2.4, 4.1), '#3a3f45')  # pipe
hs.box((1.0, 0.06, 2.0), (0, -4.27, 1.0), '#3a3f45')  # dør
hs.build('Hus', loc=asset_loc())
win = Part()   # vinduer som lyser i blåtimen
for x in (-1.9, 1.9):
    win.box((1.0, 0.05, 1.0), (x, -4.27, 1.7), '#f2c46b')
for y in (-2.4, 0.0, 2.4):
    win.box((0.05, 1.0, 1.0), (3.02, y, 1.7), '#f2c46b')
    win.box((0.05, 1.0, 1.0), (-3.02, y, 1.7), '#f2c46b')
win.build('HusLys', loc=bpy.data.objects['Hus'].location, mat=MAT_GLOW)

st = Part()
st.ico(1.0, (0, 0, 0.35), '#58606a', sub=1, scale=(1.4, 1.1, 0.75), cut_below=-0.35, jitter=0.18)
st.build('Stein', loc=asset_loc())

sp = Part()
sp.cyl((0, 0, 0), (0, 0, 1.0), 0.055, '#e9eef3', seg=6)
sp.cyl((0, 0, 0.78), (0, 0, 0.9), 0.058, '#14171b', seg=6)
sp.build('Stolpe', loc=asset_loc())

av = Part()
for yy in (-1.9, 0.0, 1.9):
    av.box((0.1, 0.1, 0.75), (0, yy, 0.37), '#8e98a3')
av.box((0.06, 4.0, 0.3), (-0.08, 0, 0.62), '#a9b2bb')
av.build('Autovern', loc=asset_loc())

# =====================================================================
# Forhåndsvisning (ikke eksportert): bakke, vei, lys og kamera
# =====================================================================
ground = Part(); ground.box((80, 120, 0.1), (0, 20, -0.05), '#2c3a2c')
ground.build('Bakke', coll=PREVIEW)
road = Part(); road.box((7, 120, 0.02), (-1.6, 20, 0.0), '#2a2e33')
for yy in range(-30, 70, 12):
    road.box((0.15, 3, 0.03), (-1.6, yy, 0.005), '#d9dde2')
road.build('Vei', coll=PREVIEW)
for i, (x, y, s, kind) in enumerate([(-7, 12, 1.0, 'Gran'), (-9, 22, 1.3, 'Gran'), (5, 9, 1.1, 'Bjork'), (8, 18, 1.4, 'Gran'),
                                     (6.5, 30, 1.0, 'Bjork'), (-6, 35, 1.2, 'Gran'), (11, 40, 1.5, 'Gran'), (-14, 45, 1.0, 'Naust'),
                                     (4.6, 4, 1, 'Stolpe'), (4.6, 24, 1, 'Stolpe'), (-14, 28, 1, 'Stein')]):
    src = bpy.data.objects[kind]
    inst = bpy.data.objects.new(f'Vis_{kind}_{i}', src.data)
    inst.location = (x, y, 0); inst.scale = (s, s, s); inst.rotation_euler.z = random.uniform(0, 6.28)
    PREVIEW.objects.link(inst)

world = bpy.data.worlds.new('Blaatime'); scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value = col('#2c4058'); bg.inputs['Strength'].default_value = 0.9
sun = bpy.data.lights.new('Sol', 'SUN'); sun.energy = 2.2; sun.color = (0.88, 0.92, 1.0)
sun_ob = bpy.data.objects.new('Sol', sun); sun_ob.rotation_euler = (math.radians(55), 0, math.radians(-140)); PREVIEW.objects.link(sun_ob)
rim = bpy.data.lights.new('Kant', 'SUN'); rim.energy = 1.2; rim.color = (0.62, 0.72, 0.86)
rim_ob = bpy.data.objects.new('Kant', rim); rim_ob.rotation_euler = (math.radians(70), 0, math.radians(20)); PREVIEW.objects.link(rim_ob)
cam = bpy.data.cameras.new('Kamera'); cam.lens = 40
cam_ob = bpy.data.objects.new('Kamera', cam); PREVIEW.objects.link(cam_ob)
cam_ob.location = (2.6, -3.6, 1.55)
cam_ob.rotation_euler = (math.radians(82), 0, math.radians(32))
scene.camera = cam_ob
scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'


def pose_legs(angle):
    """Sett pedaler og bein for en krankvinkel (radianer) – samme regning som i appen."""
    crank = bpy.data.objects['Krank']; crank.rotation_euler.x = angle
    for side, sign, sx in (('H', 1, 0.095), ('V', -1, -0.095)):
        a = angle + (0 if side == 'H' else math.pi)
        # høyre arm peker ned ved vinkel 0 (-Z), roterer om X
        ped = BB + Vector((sx * 0.9, 0.17 * math.sin(a), -0.17 * math.cos(a)))
        bpy.data.objects['Pedal' + side].location = ped
        hip = Vector((sx, HIP_Y, HIP_Z))
        d = ped - hip
        dist = min(d.length, L1 + L2 - 1e-3)
        base = math.atan2(d.y, -d.z)  # vinkel fra loddrett ned mot framover
        cos_a = (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)
        a1 = math.acos(max(-1, min(1, cos_a)))
        thigh_ang = base + a1   # kneet peker framover
        knee = hip + Vector((0, L1 * math.sin(thigh_ang), -L1 * math.cos(thigh_ang)))
        kd = ped - knee
        shin_ang = math.atan2(kd.y, -kd.z)
        bpy.data.objects['Laar' + side].rotation_euler.x = thigh_ang
        lg = bpy.data.objects['Legg' + side]
        lg.location = knee
        lg.rotation_euler.x = shin_ang


pose_legs(math.radians(40))


def export():
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    pose_legs(0.0)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in EXPORT.objects:
        ob.select_set(True)
    kw = dict(filepath=OUT_GLB, export_format='GLB', use_selection=True, export_apply=True,
              export_yup=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
              export_animations=False)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=True)
    pose_legs(math.radians(40))
    return os.path.getsize(OUT_GLB)


if __name__ == '__main__' and '--' in sys.argv:
    args = sys.argv[sys.argv.index('--') + 1:]
    size = export()
    print('GLB', OUT_GLB, size)
    if '--render' in args:
        scene.render.filepath = args[args.index('--render') + 1]
        bpy.ops.render.render(write_still=True)
