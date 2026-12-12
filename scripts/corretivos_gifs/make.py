"""GIFs ilustrativos dos exercícios corretivos: boneco de linha (fundo branco, 280x280), movimento em dourado.
Cada exercício é uma função t(0..1) -> operações de desenho; o quadro final é ida e volta com pausa nas pontas."""
import math, sys
from PIL import Image, ImageDraw

SIZE, SS, VB = 280, 3, 240           # tamanho final, supersampling, caixa de desenho
K = SIZE * SS / VB
WHITE, BODY, GOLD, DIM, FLOOR, WALL = (255, 255, 255), (38, 42, 50), (184, 132, 44), (172, 177, 186), (214, 217, 223), (238, 240, 244)

def lerp(a, b, t): return a + (b - a) * t
def lp(p, q, t): return (lerp(p[0], q[0], t), lerp(p[1], q[1], t))
def ease(t): return t * t * (3 - 2 * t)

class Canvas:
    def __init__(self):
        self.im = Image.new('RGB', (SIZE * SS, SIZE * SS), WHITE); self.d = ImageDraw.Draw(self.im)
    def line(self, pts, c=BODY, w=7):
        P = [(x * K, y * K) for x, y in pts]; W = w * K
        self.d.line(P, fill=c, width=int(W), joint='curve')
        for x, y in P: self.d.ellipse([x - W / 2, y - W / 2, x + W / 2, y + W / 2], fill=c)
    def dashed(self, pts, c=GOLD, w=2.4, dash=5, gap=5):
        for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
            L = math.hypot(x2 - x1, y2 - y1) or 1; n = int(L // (dash + gap)) + 1
            for i in range(n):
                a, b = i * (dash + gap) / L, min(1, (i * (dash + gap) + dash) / L)
                if a < 1: self.line([(lerp(x1, x2, a), lerp(y1, y2, a)), (lerp(x1, x2, b), lerp(y1, y2, b))], c, w)
    def circle(self, x, y, r, fill=WHITE, outline=BODY, w=5):
        self.d.ellipse([(x - r) * K, (y - r) * K, (x + r) * K, (y + r) * K], fill=fill, outline=outline, width=int(w * K))
    def ellipse(self, x, y, rx, ry, fill=WALL, outline=FLOOR, w=2):
        self.d.ellipse([(x - rx) * K, (y - ry) * K, (x + rx) * K, (y + ry) * K], fill=fill, outline=outline, width=int(w * K))
    def dot(self, x, y, r=4.5, c=GOLD): self.circle(x, y, r, fill=c, outline=c, w=0)
    def rect(self, x1, y1, x2, y2, fill=WALL, outline=FLOOR, w=2):
        self.d.rounded_rectangle([x1 * K, y1 * K, x2 * K, y2 * K], radius=6 * K, fill=fill, outline=outline, width=int(w * K))
    def floor(self, y=198, x1=16, x2=224): self.line([(x1, y), (x2, y)], FLOOR, 3)
    def head(self, x, y, r=10): self.circle(x, y, r)
    def out(self): return self.im.resize((SIZE, SIZE), Image.LANCZOS)

# ---------------------------------------------------------------- exercícios
def cat_cow(t):  # EX2080 gato-camelo: coluna sobe (gato) e desce (camelo)
    c = Canvas(); c.floor()
    H, S = (80, 124), (160, 124); amp = lerp(-14, 22, t)
    spine = [(x, 124 - amp * (1 - ((x - 120) / 40) ** 2)) for x in (80, 100, 120, 140, 160)]
    c.line([(160, 124), (160, 196)], DIM); c.line([(80, 124), (80, 192), (48, 196)], DIM)
    c.line(spine, GOLD, 8)
    ang = math.radians(lerp(-38, 55, t)); hx, hy = S[0] + 24 * math.cos(ang), S[1] + 24 * math.sin(ang)
    c.line([S, (hx - 6 * math.cos(ang), hy - 6 * math.sin(ang))], BODY); c.head(hx + 4 * math.cos(ang), hy + 4 * math.sin(ang))
    c.dot(*spine[2])
    return c.out()

def bird_dog(t):  # EX2081 perdigueiro: braço e perna opostos estendem, coluna reta
    c = Canvas(); c.floor()
    S, H = (150, 116), (86, 116)
    c.line([(146, 116), (146, 196)], DIM); c.line([H, (92, 192), (66, 196)], DIM)         # apoios (lado de lá)
    c.line([H, S], BODY, 8)
    arm = lp((150, 196), (208, 112), t); c.line([S, arm], GOLD)
    leg_knee, leg_foot = lp((86, 192), (56, 114), t), lp((60, 196), (26, 112), t)
    c.line([H, leg_knee, leg_foot], GOLD)
    c.line([S, (164, 111)], BODY, 7); c.head(173, 108)
    if t > .6: c.dashed([(26, 116), (208, 116)], GOLD, 2, 4, 5)
    c.dot(*arm); c.dot(*leg_foot)
    return c.out()

def open_book(t):  # EX2082 livro aberto (vista da cabeça): braço de cima abre como um livro e o olhar acompanha
    c = Canvas(); c.floor(196)
    S = (112, 168)
    c.line([(78, 176), (118, 176)], DIM, 22)                                               # tronco de lado
    ang = math.radians(lerp(0, 180, t)); R = 62
    hand = (S[0] + R * math.cos(ang), S[1] - R * math.sin(ang))
    c.line([S, (S[0] + 52, 186)], DIM, 6)                                                  # braço de baixo no chão
    arc = [(S[0] + R * math.cos(math.radians(a)), S[1] - R * math.sin(math.radians(a))) for a in range(0, 181, 12)]
    c.dashed(arc, (222, 196, 140), 2.2, 4, 5)
    c.line([S, hand], GOLD); c.dot(*hand, 6)
    c.circle(S[0] - 4, 142, 12)
    c.line([(130, 168), (152, 150), (174, 168)], DIM, 6)                                   # joelhos dobrados
    return c.out()

def hip_flexor(t):  # EX2084 flexor do quadril ajoelhado: quadril desliza à frente, tronco alto
    c = Canvas(); c.floor()
    dx = 16 * t; hip = (108 + dx, 148 + 2 * t); sh = (hip[0], 98)
    c.line([(88, 193), (54, 190)], BODY)                                                   # pé de trás
    c.line([(150, 196), (156, 148)], BODY); c.line([(150, 196), (172, 196)], BODY)         # perna da frente
    c.line([(156, 148), hip], BODY)
    c.line([hip, (88, 192)], GOLD, 8)                                                      # coxa de trás (a que alonga)
    c.line([hip, sh], BODY, 8); c.head(sh[0] + 2, 80)
    c.line([sh, (sh[0] + 8, 126), (hip[0] + 8, 140)], DIM, 6)                              # mãos no quadril
    c.dot(*hip, 5)
    if t > .5: c.line([(hip[0] - 30, hip[1] - 4), (hip[0] - 14, hip[1] - 4)], GOLD, 2.4)
    return c.out()

def wall_slide(t):  # EX2085 wall slide: de "W" para "Y" encostado na parede
    c = Canvas(); c.rect(38, 14, 202, 206); c.floor(206, 38, 202)
    c.line([(120, 66), (120, 130)], BODY, 8); c.head(120, 44, 11)
    c.line([(98, 68), (142, 68)], BODY, 8); c.line([(108, 130), (132, 130)], BODY, 8)
    c.line([(108, 130), (106, 204)], BODY); c.line([(132, 130), (134, 204)], BODY)
    for sx, e0, e1, h0, h1 in ((98, (72, 90), (84, 42), (66, 60), (70, 16)), (142, (168, 90), (156, 42), (174, 60), (170, 16))):
        c.line([(sx, 68), lp(e0, e1, t), lp(h0, h1, t)], GOLD)
    return c.out()

def dowel_pass(t):  # EX2086 passagem de bastão: braços esticados levam o bastão por cima da cabeça até atrás
    c = Canvas(); c.floor()
    S = (120, 80); a0, a1 = 22, 228; a = math.radians(lerp(a0, a1, t)); R = 58
    c.line([(120, 196), (120, 134)], BODY); c.line([(120, 134), (120, S[1])], BODY, 8)
    c.line([(116, 196), (136, 196)], BODY)
    path = [(S[0] + R * math.sin(math.radians(x)), S[1] + R * math.cos(math.radians(x))) for x in range(a0, a1 + 1, 8)]
    c.dashed(path, (222, 196, 140), 2.2, 4, 5)
    hand = (S[0] + R * math.sin(a), S[1] + R * math.cos(a))
    c.line([S, hand], GOLD)
    c.circle(hand[0], hand[1], 7, fill=WHITE, outline=GOLD, w=3.2)
    c.head(124, 58)
    return c.out()

def pallof(t):  # EX2087 Pallof press (vista de cima): empurra à frente sem deixar o tronco girar
    c = Canvas()
    c.rect(18, 88, 36, 138, fill=FLOOR, outline=DIM)
    c.ellipse(120, 166, 34, 20)                                                             # ombros/tronco vistos de cima
    c.head(120, 168, 10)
    hands = lp((120, 134), (120, 66), t)
    eL, eR = lp((92, 168), (106, 108), t), lp((148, 168), (134, 108), t)
    c.line([(96, 160), eL, hands], BODY); c.line([(144, 160), eR, hands], BODY)
    c.line([(36, 112), hands], GOLD, 3)                                                     # cabo
    c.dot(*hands, 6)
    c.dashed([(120, 150), (120, 40)], (222, 196, 140), 2, 4, 5)                            # linha reta: sem rotação
    return c.out()

def single_leg(t):  # EX2088 equilíbrio em uma perna: joelho sobe, tronco parado
    c = Canvas(); c.floor()
    sway = 2.5 * math.sin(t * math.pi)
    c.line([(120, 196), (120, 136)], GOLD, 8); c.line([(104, 196), (136, 196)], BODY)
    hip = (120, 134); sh = (120 + sway, 76)
    c.line([hip, sh], BODY, 8); c.head(sh[0], 54, 11)
    c.line([(sh[0] - 22, 80), (sh[0] + 22, 80)], BODY, 7)
    c.line([(sh[0] - 22, 80), (86 - 4 * t, lerp(112, 98, t))], BODY); c.line([(sh[0] + 22, 80), (154 + 4 * t, lerp(112, 98, t))], BODY)
    knee = lp((138, 150), (152, 120), t); foot = lp((136, 186), (140, 154), t)
    c.line([hip, knee, foot], BODY)
    c.dashed([(120, 40), (120, 196)], (222, 196, 140), 2, 4, 5)
    return c.out()

def hip_9090(t):  # EX486 90/90 (vista de cima): os joelhos trocam de lado, tronco alto
    c = Canvas()
    L0, L1 = [(108, 150), (66, 116), (108, 84)], [(108, 150), (62, 152), (66, 198)]            # esquerda: na frente -> atrás
    R0, R1 = [(132, 150), (178, 152), (174, 198)], [(132, 150), (174, 116), (132, 84)]         # direita: atrás -> na frente
    for A, B in ((L0, L1), (R0, R1)):
        pts = [lp(a, b, t) for a, b in zip(A, B)]; c.line(pts, GOLD, 8); c.dot(*pts[1], 5, BODY)
    c.ellipse(120, 160, 34, 20); c.head(120, 162, 11)                                       # tronco alto, visto de cima
    return c.out()

def heel_slide(t):  # EX2078 heel slide: calcanhar desliza no chão, lombar parada
    c = Canvas(); c.floor(184)
    c.circle(38, 172, 10); c.line([(50, 176), (112, 176)], BODY, 8)
    c.line([(112, 176), (196, 178)], DIM); c.line([(60, 178), (96, 180)], DIM, 6)
    knee = lp((140, 120), (156, 174), t); ankle = lp((126, 178), (196, 178), t)
    c.line([(112, 176), knee, ankle], GOLD)
    c.dashed([(70, 184), (110, 184)], (222, 196, 140), 2, 4, 4)
    return c.out()

def chin_tuck(t):  # EX2083 retração cervical: queixo para trás sem inclinar a cabeça
    c = Canvas()
    c.line([(70, 210), (150, 210)], FLOOR, 3)
    c.line([(104, 210), (104, 152)], BODY, 10)                                              # tronco
    c.line([(84, 160), (124, 160)], BODY, 8)                                                # ombros
    head = lp((146, 100), (118, 100), t)
    c.dashed([(110, 34), (110, 152)], (222, 196, 140), 2, 4, 5)                             # orelha sobre o ombro
    c.line([(104, 152), (head[0] - 4, head[1] + 14)], GOLD, 9)                              # pescoço
    c.circle(head[0], head[1], 16)
    c.line([(head[0] + 14, head[1] + 2), (head[0] + 22, head[1] + 7)], BODY, 4)             # nariz: mostra pra onde olha
    c.line([(176, 60), (136, 60)], GOLD, 3); c.line([(136, 60), (146, 53)], GOLD, 3); c.line([(136, 60), (146, 67)], GOLD, 3)
    return c.out()

EXERCISES = {
    'EX2080': cat_cow, 'EX2081': bird_dog, 'EX2082': open_book, 'EX2083': chin_tuck, 'EX2084': hip_flexor,
    'EX2085': wall_slide, 'EX2086': dowel_pass, 'EX2087': pallof, 'EX2088': single_leg, 'EX486': hip_9090, 'EX2078': heel_slide,
}

def build(fn, steps=12, hold=700, step=100):
    ts = [ease(i / (steps - 1)) for i in range(steps)]
    seq = ts + ts[-2:0:-1]
    frames = [fn(t).convert('P', palette=Image.ADAPTIVE, colors=32, dither=Image.NONE) for t in seq]
    dur = [step] * len(seq); dur[0] = hold; dur[steps - 1] = hold
    return frames, dur

if __name__ == '__main__':
    only = sys.argv[1:] or list(EXERCISES)
    for ex in only:
        frames, dur = build(EXERCISES[ex])
        frames[0].save(f'{ex}.gif', save_all=True, append_images=frames[1:], duration=dur, loop=0, optimize=True, disposal=2)
        print(ex, len(frames), 'quadros')
