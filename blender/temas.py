# Gera as texturas dos temas (chão e paredes, emendáveis) e as bolinhas vistas de cima.
# Rodar:  flatpak run org.blender.Blender -b --python blender/temas.py [-- nome1 nome2 ...]
# Saída:  temas/<tema>/chao.jpg, temas/<tema>/parede.jpg, bolas/<bola>.png
import bpy, math, os, sys
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_T = os.path.join(ROOT, "temas")
OUT_B = os.path.join(ROOT, "bolas")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OPT = dict(a.split("=", 1) for a in ARGS if "=" in a)   # hdri=arquivo.exr  out=pasta (testes)
ONLY = [a for a in ARGS if "=" not in a]
if "out" in OPT:
    OUT_T = OUT_B = OPT["out"]
TAU = 2 * math.pi
LIGHT_DIR = Vector((1, -1, -1.6)).normalized()   # luz vindo de cima à esquerda (igual à sombra do jogo)


def lin(h):
    """#rrggbb (sRGB) -> RGBA linear"""
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    f = lambda x: x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (*map(f, c), 1.0)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    return sc


class G:
    """Atalhos para montar nós de material."""

    def __init__(s, mat):
        mat.use_nodes = True
        s.nt = mat.node_tree
        s.nt.nodes.clear()

    def set(s, node, key, val):
        sock = node.inputs[key]
        if isinstance(val, bpy.types.NodeSocket):
            s.nt.links.new(val, sock)
        else:
            sock.default_value = val

    def n(s, typ, props=None, ins=None):
        node = s.nt.nodes.new(typ)
        for k, v in (props or {}).items():
            setattr(node, k, v)
        for k, v in (ins or {}).items():
            s.set(node, k, v)
        return node

    def m(s, op, a, b=None, c=None, clamp=False):
        node = s.n("ShaderNodeMath", {"operation": op, "use_clamp": clamp})
        for i, v in enumerate((a, b, c)):
            if v is not None:
                s.set(node, i, v)
        return node.outputs[0]

    def smooth(s, x, a, b, lo=0.0, hi=1.0):
        node = s.n("ShaderNodeMapRange", {"interpolation_type": "SMOOTHSTEP"},
                   {"Value": x, "From Min": a, "From Max": b, "To Min": lo, "To Max": hi})
        return node.outputs[0]

    def ramp(s, fac, stops):
        node = s.n("ShaderNodeValToRGB")
        cr = node.color_ramp
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for el, (p, col) in zip(cr.elements, stops):
            el.position = p
            el.color = lin(col) if isinstance(col, str) else col
        s.set(node, "Fac", fac)
        return node.outputs["Color"]

    def mix(s, fac, a, b, blend="MIX"):
        node = s.n("ShaderNodeMix", {"data_type": "RGBA", "blend_type": blend})
        s.set(node, 0, fac)
        s.set(node, 6, a)
        s.set(node, 7, b)
        return node.outputs[2]

    # coordenadas num toro 4D: qualquer ruído calculado nelas emenda nas bordas da imagem
    def torus(s, rx, ry, off=0.0):
        tc = s.n("ShaderNodeTexCoord")
        sep = s.n("ShaderNodeSeparateXYZ", ins={"Vector": tc.outputs["UV"]})
        a = s.m("MULTIPLY", sep.outputs["X"], TAU)
        b = s.m("MULTIPLY", sep.outputs["Y"], TAU)
        vec = s.n("ShaderNodeCombineXYZ", ins={
            "X": s.m("ADD", s.m("MULTIPLY", s.m("COSINE", a), rx), off),
            "Y": s.m("ADD", s.m("MULTIPLY", s.m("SINE", a), rx), off * 1.7),
            "Z": s.m("ADD", s.m("MULTIPLY", s.m("COSINE", b), ry), off * 2.3)})
        w = s.m("ADD", s.m("MULTIPLY", s.m("SINE", b), ry), off * 3.1)
        return vec.outputs[0], w

    def noise(s, rx, ry, detail=2.0, rough=0.5, off=0.0, distort=0.0):
        v, w = s.torus(rx, ry, off)
        return s.n("ShaderNodeTexNoise", {"noise_dimensions": "4D"},
                   {"Vector": v, "W": w, "Scale": 1.0, "Detail": detail, "Roughness": rough, "Distortion": distort})

    def voronoi(s, rx, ry, feature="F1", off=0.0, rand=1.0):
        v, w = s.torus(rx, ry, off)
        return s.n("ShaderNodeTexVoronoi", {"voronoi_dimensions": "4D", "feature": feature},
                   {"Vector": v, "W": w, "Scale": 1.0, "Randomness": rand})

    def bsdf(s, color, rough=0.5, height=None, strength=0.3, dist=0.02, metal=0.0, coat=0.0):
        ins = {"Base Color": color, "Roughness": rough, "Metallic": metal, "Coat Weight": coat}
        p = s.n("ShaderNodeBsdfPrincipled", ins=ins)
        if height is not None:
            bump = s.n("ShaderNodeBump", ins={"Height": height, "Strength": strength, "Distance": dist})
            s.set(p, "Normal", bump.outputs["Normal"])
        return p.outputs[0]


def add_sun(strength):
    ld = bpy.data.lights.new("sol", "SUN")
    ld.energy = strength
    ld.angle = math.radians(8)
    ob = bpy.data.objects.new("sol", ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.rotation_euler = LIGHT_DIR.to_track_quat("-Z", "Y").to_euler()


def add_camera(scale):
    cd = bpy.data.cameras.new("cam")
    cd.type = "ORTHO"
    cd.ortho_scale = scale
    ob = bpy.data.objects.new("cam", cd)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = (0, 0, 5)
    bpy.context.scene.camera = ob


def world_color(strength):
    w = bpy.data.worlds.new("mundo")
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1, 1, 1, 1)
    bg.inputs["Strength"].default_value = strength


def world_hdri(name, strength, rot_z=0.0):
    w = bpy.data.worlds.new("mundo")
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(os.path.join(bpy.utils.system_resource("DATAFILES"), "studiolights", "world", name))
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0, 0, rot_z)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    nt.links.new(mp.outputs[0], env.inputs["Vector"])
    bg = nt.nodes["Background"]
    bg.inputs["Strength"].default_value = strength
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])


def render_tex(path, build, res=1024):
    sc = reset()
    bpy.ops.mesh.primitive_plane_add(size=2)   # UV de 0 a 1 cobrindo a imagem inteira
    ob = bpy.context.object
    mat = bpy.data.materials.new("mat")
    ob.data.materials.append(mat)
    g = G(mat)
    g.set(g.n("ShaderNodeOutputMaterial"), "Surface", build(g))
    add_camera(2.0)
    add_sun(2.6)
    world_color(0.3)
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.cycles.samples = 24
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 84
    sc.render.filepath = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print("ok", path)


def render_ball(path, build, res=256, glass=False):
    sc = reset()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=128, ring_count=64)
    ob = bpy.context.object
    bpy.ops.object.shade_smooth()
    mat = bpy.data.materials.new("mat")
    ob.data.materials.append(mat)
    g = G(mat)
    g.set(g.n("ShaderNodeOutputMaterial"), "Surface", build(g))
    add_camera(2.0)
    add_sun(2.2)
    world_hdri(OPT.get("hdri", "interior.exr"), float(OPT.get("hdri_k", 0.9)), rot_z=math.radians(135))
    sc.render.film_transparent = True
    sc.cycles.film_transparent_glass = glass
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.cycles.samples = 128
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.filepath = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print("ok", path)


def render_equirect(path, build, w=512, h=256):
    """pinta a superfície da bolinha aberta como mapa-múndi: u = longitude (0..1), v = latitude (baixo..cima);
    direção = (cos lat cos lon, cos lat sen lon, sen lat) nas coordenadas do objeto"""
    sc = reset()
    bpy.ops.mesh.primitive_plane_add(size=2)
    ob = bpy.context.object
    ob.scale = (2, 1, 1)
    mat = bpy.data.materials.new("mat")
    ob.data.materials.append(mat)
    g = G(mat)
    tc = g.n("ShaderNodeTexCoord")
    sep = g.n("ShaderNodeSeparateXYZ", ins={"Vector": tc.outputs["UV"]})
    lon = g.m("MULTIPLY", sep.outputs["X"], TAU)
    lat = g.m("MULTIPLY", g.m("SUBTRACT", sep.outputs["Y"], 0.5), math.pi)
    cl = g.m("COSINE", lat)
    vec = g.n("ShaderNodeCombineXYZ", ins={"X": g.m("MULTIPLY", cl, g.m("COSINE", lon)),
                                            "Y": g.m("MULTIPLY", cl, g.m("SINE", lon)),
                                            "Z": g.m("SINE", lat)}).outputs[0]
    g.set(g.n("ShaderNodeOutputMaterial"), "Surface", build(g, vec))
    add_camera(4.0)
    world_color(0.0)
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.cycles.samples = 4
    sc.cycles.use_denoising = False
    sc.cycles.filter_width = 0.5
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 88
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("ok", path)


# ---------------- temas ----------------

def wood(g, light, dark, streak=(0.5, 9.0), off=0.0):
    """madeira clara com veios na horizontal"""
    big = g.noise(streak[0], streak[1], detail=3, rough=0.55, off=off, distort=0.4)
    fine = g.noise(streak[0] * 4, streak[1] * 6, detail=1, rough=0.5, off=off + 5)
    fac = g.m("ADD", g.m("MULTIPLY", big.outputs["Fac"], 0.75), g.m("MULTIPLY", fine.outputs["Fac"], 0.35))
    col = g.ramp(fac, [(0.35, light), (0.62, dark)])
    return col, fine.outputs["Fac"]


def bordo_chao(g):
    col, h = wood(g, "#e2cda6", "#c9ae82")
    return g.bsdf(col, 0.55, h, 0.08)


def bordo_parede(g):
    col, h = wood(g, "#f2e2c2", "#dcc398", streak=(0.4, 6.0), off=11)
    return g.bsdf(col, 0.5, h, 0.06)


def papelao_chao(g):
    blot = g.noise(1.2, 1.2, detail=4, rough=0.6, off=3)
    fiber = g.noise(14, 14, detail=2, rough=0.7, off=8)
    base = g.ramp(blot.outputs["Fac"], [(0.35, "#c79c63"), (0.7, "#b5884f")])
    col = g.mix(g.m("MULTIPLY", fiber.outputs["Fac"], 0.25), base, (0.25, 0.15, 0.06, 1), "MULTIPLY")
    return g.bsdf(col, 0.85, fiber.outputs["Fac"], 0.05)


def papelao_parede(g):
    # ondulado: listras na horizontal, número inteiro de ondas para emendar
    tc = g.n("ShaderNodeTexCoord")
    sep = g.n("ShaderNodeSeparateXYZ", ins={"Vector": tc.outputs["UV"]})
    wave = g.m("MULTIPLY", g.m("ADD", g.m("SINE", g.m("MULTIPLY", sep.outputs["Y"], TAU * 24)), 1.0), 0.5)
    fiber = g.noise(10, 10, detail=2, rough=0.7, off=21)
    col = g.ramp(g.m("ADD", g.m("MULTIPLY", wave, 0.5), g.m("MULTIPLY", fiber.outputs["Fac"], 0.5)),
                 [(0.3, "#b98a51"), (0.75, "#d9b27c")])
    return g.bsdf(col, 0.85, wave, 0.25)


def jardim_chao(g):
    cells = g.voronoi(4.2, 4.2, "F1", off=2)
    edge = g.voronoi(4.2, 4.2, "DISTANCE_TO_EDGE", off=2)
    grain = g.noise(30, 30, detail=1, rough=0.5, off=4)
    tone = g.n("ShaderNodeSeparateColor", ins={"Color": cells.outputs["Color"]}).outputs[0]
    col = g.ramp(tone, [(0.0, "#3a3430"), (0.4, "#5b524b"), (0.75, "#7a6e62"), (1.0, "#9c8f80")])
    gap = g.smooth(edge.outputs["Distance"], 0.0, 0.16)   # pedrinhas arredondadas
    col = g.mix(g.m("SUBTRACT", 1.0, gap), col, (0.05, 0.04, 0.035, 1))
    col = g.mix(g.m("MULTIPLY", grain.outputs["Fac"], 0.3), col, (0.3, 0.27, 0.24, 1), "MULTIPLY")
    h = g.m("ADD", gap, g.m("MULTIPLY", grain.outputs["Fac"], 0.15))
    return g.bsdf(col, 0.8, h, 0.5)


def jardim_parede(g):
    leaves = g.voronoi(9, 9, "F1", off=6)
    clump = g.noise(2.5, 2.5, detail=5, rough=0.6, off=9)
    t = g.m("ADD", g.m("MULTIPLY", clump.outputs["Fac"], 0.8), g.m("MULTIPLY", leaves.outputs["Distance"], 0.4))
    col = g.ramp(t, [(0.3, "#2f3d14"), (0.5, "#5f7224"), (0.66, "#9aab45"), (0.8, "#c9d27a")])
    h = g.m("ADD", clump.outputs["Fac"], g.m("MULTIPLY", g.m("SUBTRACT", 1.0, leaves.outputs["Distance"]), 0.5))
    return g.bsdf(col, 0.7, h, 0.7)


def pedra_chao(g):
    cells = g.voronoi(1.8, 1.8, "F1", off=1, rand=0.85)
    edge = g.voronoi(1.8, 1.8, "DISTANCE_TO_EDGE", off=1, rand=0.85)
    grit = g.noise(18, 18, detail=3, rough=0.6, off=7)
    tone = g.n("ShaderNodeSeparateColor", ins={"Color": cells.outputs["Color"]}).outputs[0]
    col = g.ramp(tone, [(0.0, "#5a5652"), (0.5, "#6f6a64"), (1.0, "#88827a")])
    col = g.mix(g.m("MULTIPLY", grit.outputs["Fac"], 0.35), col, (0.35, 0.33, 0.31, 1), "MULTIPLY")
    rim = g.smooth(edge.outputs["Distance"], 0.02, 0.16)
    col = g.mix(g.m("SUBTRACT", 1.0, g.smooth(edge.outputs["Distance"], 0.0, 0.035)), col, (0.06, 0.055, 0.05, 1))
    h = g.m("ADD", rim, g.m("MULTIPLY", grit.outputs["Fac"], 0.12))
    return g.bsdf(col, 0.75, h, 0.6)


def pedra_parede(g):
    big = g.noise(1.0, 1.0, detail=3, rough=0.5, off=13)
    crack = g.voronoi(0.55, 0.55, "DISTANCE_TO_EDGE", off=17)
    col = g.ramp(big.outputs["Fac"], [(0.35, "#a9b4b3"), (0.65, "#c5cfcc")])
    line = g.m("SUBTRACT", 1.0, g.smooth(crack.outputs["Distance"], 0.0, 0.01))
    col = g.mix(g.m("MULTIPLY", line, 0.45), col, (0.3, 0.33, 0.33, 1))
    h = g.m("ADD", g.m("MULTIPLY", big.outputs["Fac"], 0.3), g.m("MULTIPLY", line, -0.4))
    return g.bsdf(col, 0.6, h, 0.25)


TEMAS = {
    "bordo": (bordo_chao, bordo_parede),
    "papelao": (papelao_chao, papelao_parede),
    "jardim": (jardim_chao, jardim_parede),
    "pedra": (pedra_chao, pedra_parede),
}


# ---------------- bolinhas ----------------

def bola_cromo(g):
    return g.bsdf((0.92, 0.93, 0.95, 1), 0.04, metal=1.0)


def bola_grafite(g):
    return g.bsdf(lin("#4a4e55"), 0.12, metal=1.0, coat=0.6)


def obj(g, vec):
    return vec if vec is not None else g.n("ShaderNodeTexCoord").outputs["Object"]


def prata_dents(g, vec=None):
    """amassados da prata martelada (altura)"""
    v = obj(g, vec)
    vor = g.n("ShaderNodeTexVoronoi", {"feature": "SMOOTH_F1"}, {"Vector": v, "Scale": 14.0})
    fine = g.n("ShaderNodeTexNoise", ins={"Vector": v, "Scale": 60.0, "Detail": 2.0})
    return g.m("ADD", vor.outputs["Distance"], g.m("MULTIPLY", fine.outputs["Fac"], 0.2))


def bola_prata(g):
    return g.bsdf((0.86, 0.86, 0.87, 1), 0.16, prata_dents(g), 0.35, dist=0.05, metal=1.0)


def prata_liso(g):
    return g.bsdf((0.86, 0.86, 0.87, 1), 0.16, metal=1.0)


def prata_tex(g, vec):
    """mapa dos amassados para girar no jogo (claro = alto)"""
    h = g.m("MULTIPLY", prata_dents(g, vec), 0.9)
    return g.n("ShaderNodeEmission", ins={"Color": g.ramp(h, [(0.0, "#000000"), (1.0, "#ffffff")])}).outputs[0]


def madeira_cor(g, vec=None):
    wave = g.n("ShaderNodeTexWave", {"wave_type": "RINGS", "rings_direction": "X"},
               {"Vector": obj(g, vec), "Scale": 1.1, "Distortion": 2.5, "Detail": 2.0, "Detail Scale": 1.2})
    return g.ramp(wave.outputs["Fac"], [(0.0, "#4f220c"), (0.55, "#7e3914"), (1.0, "#99501f")]), wave.outputs["Fac"]


def bola_madeira(g):
    col, fac = madeira_cor(g)
    return g.bsdf(col, 0.55, fac, 0.03, coat=0.15)


def madeira_tex(g, vec):
    col, _ = madeira_cor(g, vec)
    return g.n("ShaderNodeEmission", ins={"Color": col}).outputs[0]


def madeira_luz(g):
    """só a luz difusa (bolinha cinza 50% fosca, sem brilho: o jogo multiplica por 2 para não estourar)"""
    p = g.n("ShaderNodeBsdfPrincipled", ins={"Base Color": (0.5, 0.5, 0.5, 1), "Roughness": 1.0, "Specular IOR Level": 0.0})
    return p.outputs[0]


def madeira_brilho(g):
    """só o brilho (base preta com verniz)"""
    return g.bsdf((0, 0, 0, 1), 0.55, coat=0.15)


def bola_cristal(g):
    p = g.n("ShaderNodeBsdfPrincipled", ins={"Base Color": (1, 1, 1, 1), "Roughness": 0.0,
                                             "Transmission Weight": 1.0, "IOR": 1.5})
    return p.outputs[0]


BOLAS = {
    "cromo": (bola_cromo, False),
    "grafite": (bola_grafite, False),
    "prata": (bola_prata, False),
    "madeira": (bola_madeira, False),
    "cristal": (bola_cristal, True),
}

for nome, (chao, parede) in TEMAS.items():
    if ONLY and nome not in ONLY:
        continue
    render_tex(os.path.join(OUT_T, nome, "chao.jpg"), chao)
    render_tex(os.path.join(OUT_T, nome, "parede.jpg"), parede, res=512)
for nome, (build, glass) in BOLAS.items():
    if ONLY and nome not in ONLY:
        continue
    render_ball(os.path.join(OUT_B, nome + OPT.get("sufixo", "") + ".png"), build, glass=glass)

# bolinhas que giram no jogo: textura aberta (gira) + camadas de luz (ficam paradas)
GIRAM = {
    "madeira": [("madeira-tex.jpg", madeira_tex), ("madeira-luz.png", madeira_luz), ("madeira-brilho.png", madeira_brilho)],
    "prata": [("prata-tex.jpg", prata_tex), ("prata-liso.png", prata_liso)],
}
for nome, partes in GIRAM.items():
    if ONLY and nome not in ONLY:
        continue
    for arq, build in partes:
        dest = os.path.join(OUT_B, arq)
        (render_equirect if arq.endswith(".jpg") else render_ball)(dest, build)
