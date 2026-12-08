# Heltebilde til forsiden og delingsbildet: rytteren på fjordveien i blåtimen.
# Kjøres etter bygg_modeller.py (bruker de samme objektene, med pose_legs(radians(65))). Gjengir til blender/render/hero.png.
# Etterbehandling i PhotoCraft (se README): oppskarping, S-kurve og livlighet, så hero.webp og og.jpg.
import bpy, math, os, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else bpy.path.abspath('//')
OUT = os.path.join(HERE, 'render', 'hero.png')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
random.seed(11)
scene = bpy.context.scene
PREV = bpy.data.collections['Forhandsvisning']

# fjern den enkle forhåndsvisningen
for ob in list(PREV.objects):
    if ob.name.startswith('Vis_') or ob.name in ('Bakke', 'Vei'):
        bpy.data.objects.remove(ob, do_unlink=True)

col = bpy.data.materials['Farge']


def flat_mat(name, hexcol, rough=0.9, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    h = hexcol.lstrip('#')
    c = tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = c
        b.inputs['Emission Strength'].default_value = emit
    return m


def plane(name, size, loc, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (size[0], size[1], 1)
    ob.data.materials.append(mat)
    for c in ob.users_collection:
        c.objects.unlink(ob)
    PREV.objects.link(ob)
    return ob


road_m = flat_mat('Asfalt', '#2a2e33', 0.95)
line_m = flat_mat('Linje', '#d9dde2', 0.6)
grass_m = flat_mat('Gress', '#2c3a2c', 1.0)
water_m = flat_mat('Fjord', '#1b3550', 0.12, 0.2)
mount_m = flat_mat('Fjell', '#3a4656', 0.95)

# vei langs Y, rytteren i høyre felt (x = 1.75 når veien er sentrert i 0)
ROAD_X = -1.75
plane('Vei', (7, 400), (ROAD_X, 120, 0), road_m)
for y in range(-40, 320, 12):
    plane(f'Stripe{y}', (0.15, 3), (ROAD_X, y, 0.004), line_m)
for ex in (ROAD_X - 3.25, ROAD_X + 3.25):
    plane(f'Kant{ex}', (0.12, 400), (ex, 120, 0.004), line_m)
plane('Bakke', (300, 420), (ROAD_X + 150 + 3.5, 120, -0.03), grass_m)
plane('Skulder', (12, 420), (ROAD_X - 9.5, 120, -0.03), grass_m)
plane('Fjord', (400, 420), (ROAD_X - 215, 120, -1.0), water_m)

# fjell: fjellrekker bak veien og på andre siden av fjorden (bmesh, flate fasetter)
import bmesh
nt = mount_m.node_tree
bsdf = nt.nodes['Principled BSDF']
geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 35; mr.inputs['From Max'].default_value = 85
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = (0.055, 0.075, 0.105, 1)
ramp.color_ramp.elements[1].color = (0.42, 0.48, 0.58, 1); ramp.color_ramp.elements[1].position = 0.75
nt.links.new(geo.outputs['Position'], sep.inputs['Vector']); nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
nt.links.new(mr.outputs['Result'], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])


def ridge_mesh(name, x0, x1, y0, y1, nx, ny, hfn, seed):
    rnd = random.Random(seed)
    bm = bmesh.new()
    grid = []
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * j / ny
        grid.append([bm.verts.new((x0 + (x1 - x0) * i / nx, y, max(0.0, hfn(x0 + (x1 - x0) * i / nx, y)) + rnd.uniform(-1, 1))) for i in range(nx + 1)])
    for j in range(ny):
        for i in range(nx):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for pl in me.polygons:
        pl.use_smooth = False
    me.materials.append(mount_m)
    ob = bpy.data.objects.new(name, me); PREV.objects.link(ob)
    return ob


def peaks(x, ph):
    return 0.55 * (math.sin(x * 0.011 + ph[0]) * 0.5 + 0.5) + 0.3 * (math.sin(x * 0.031 + ph[1]) * 0.5 + 0.5) + 0.15 * (math.sin(x * 0.083 + ph[2]) * 0.5 + 0.5)


def back_range(x, y, yc, half, h, ph):
    return h * peaks(x, ph) * max(0.0, 1 - abs(y - yc) / half) ** 0.6


ridge_mesh('FjellBak', -900, 700, 440, 680, 110, 16, lambda x, y: back_range(x, y, 560, 120, 160, [0.4, 2.1, 4.0]), 3)
ridge_mesh('FjellBak2', -1200, 900, 700, 1000, 110, 16, lambda x, y: back_range(x, y, 850, 150, 260, [1.7, 3.3, 0.9]), 4)
ridge_mesh('FjellVenstre', -380, -140, -100, 500, 24, 60, lambda x, y: 140 * (0.5 + 0.5 * math.sin(y * 0.018 + 1.3)) * max(0.0, 1 - abs(x + 260) / 120) ** 0.7 + 30 * max(0.0, 1 - abs(x + 260) / 120), 5)

# skog, stolper og et naust med lys i vinduet
def scatter(kind, n, xr, yr, sr):
    src = bpy.data.objects[kind]
    for i in range(n):
        o = bpy.data.objects.new(f'H_{kind}_{i}', src.data)
        o.location = (random.uniform(*xr), random.uniform(*yr), 0)
        s = random.uniform(*sr)
        o.scale = (s, s, s)
        o.rotation_euler.z = random.uniform(0, 6.28)
        PREV.objects.link(o)


scatter('Gran', 70, (ROAD_X + 6, ROAD_X + 45), (-10, 220), (0.8, 1.7))
scatter('Bjork', 25, (ROAD_X + 5, ROAD_X + 22), (-5, 160), (0.8, 1.3))
scatter('Gran', 18, (ROAD_X - 13, ROAD_X - 6), (8, 200), (0.7, 1.3))
scatter('Bjork', 10, (ROAD_X - 12, ROAD_X - 6), (5, 120), (0.8, 1.2))
scatter('Stein', 14, (ROAD_X + 5, ROAD_X + 25), (0, 120), (0.5, 1.4))
for y in range(-5, 220, 25):
    for x in (ROAD_X - 4.1, ROAD_X + 4.1):
        o = bpy.data.objects.new(f'H_Stolpe_{x}_{y}', bpy.data.objects['Stolpe'].data)
        o.location = (x, y + (12 if x > ROAD_X else 0), 0)
        PREV.objects.link(o)
for i in range(60):
    o = bpy.data.objects.new(f'H_Autovern_{i}', bpy.data.objects['Autovern'].data)
    o.location = (ROAD_X - 4.6, i * 4 - 10, 0)
    PREV.objects.link(o)
for kind in ('Naust',):
    o = bpy.data.objects.new('H_Naust', bpy.data.objects[kind].data)
    o.location = (ROAD_X - 16, 46, 0); o.rotation_euler.z = math.radians(86); PREV.objects.link(o)
hus = bpy.data.objects.new('H_Hus', bpy.data.objects['Hus'].data); hus.location = (ROAD_X + 22, 70, 0); hus.rotation_euler.z = math.radians(-80); PREV.objects.link(hus)
lys = bpy.data.objects.new('H_HusLys', bpy.data.objects['HusLys'].data); lys.location = hus.location; lys.rotation_euler = hus.rotation_euler; PREV.objects.link(lys)

# skjul eksport-originalene som står på rad ved siden av (ikke rytteren)
for ob in bpy.data.collections['Eksport'].objects:
    if ob.parent is None and ob.name != 'Rytter':
        ob.hide_render = True
        ob.hide_viewport = True

# lys: blåtimehimmel (sola 3° under horisonten), kald sol og kantlys, varme vinduer
world = scene.world
wn = world.node_tree
bg = wn.nodes['Background']
sky = wn.nodes.new('ShaderNodeTexSky')
sky.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in [i.identifier for i in sky.bl_rna.properties['sky_type'].enum_items] else sky.sky_type
for attr, val in (('sun_elevation', math.radians(-3.0)), ('sun_rotation', math.radians(200)), ('altitude', 200.0), ('air_density', 1.2), ('dust_density', 2.0), ('ozone_density', 1.4), ('sun_disc', False)):
    try:
        setattr(sky, attr, val)
    except Exception:
        pass
wn.links.new(sky.outputs['Color'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = 0.55
sun = bpy.data.objects['Sol']; sun.data.energy = 2.2; sun.data.color = (0.82, 0.88, 1.0)
sun.rotation_euler = (math.radians(68), 0, math.radians(-150))
kant = bpy.data.objects['Kant']; kant.data.energy = 2.4; kant.data.color = (0.6, 0.72, 0.9)
kant.rotation_euler = (math.radians(78), 0, math.radians(190))

# rytteren i høyre felt, midt i et tråkk
rider = bpy.data.objects['Rytter']
rider.location = (0, 0, 0)
cam = bpy.data.objects['Kamera']
cam.data.lens = 42
cam.data.clip_end = 3000
cam.location = (-2.45, -3.7, 1.0)
cam.rotation_euler = (math.radians(88), 0, math.radians(-19))
cam.data.dof.use_dof = True
cam.data.dof.focus_object = bpy.data.objects['Kropp']
cam.data.dof.aperture_fstop = 2.8
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.resolution_percentage = 100
ee = scene.eevee
for attr, val in (('taa_render_samples', 96), ('use_shadows', True), ('use_volumetric_shadows', True), ('volumetric_tile_size', '4')):
    if hasattr(ee, attr):
        try:
            setattr(ee, attr, val)
        except Exception:
            pass
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception:
    pass
scene.render.filepath = OUT
scene.render.image_settings.file_format = 'PNG'
