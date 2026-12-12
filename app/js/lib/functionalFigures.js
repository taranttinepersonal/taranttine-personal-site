// Ilustrações próprias dos 7 padrões do teste funcional: boneco de linha, mostrando o movimento CORRETO (nota 3).
// SVG com cores fixas (sem CSS variables), para sair igual na tela e na captura do PDF (html2canvas).
// Cada figura tem painel escuro próprio, então funciona no relatório claro e no escuro.

const W = 240, H = 150, FLOOR = 128;
const C = { panel: '#14151a', edge: '#2c2e36', body: '#dfe2e8', dim: '#6c7079', gold: '#c8a864', floor: '#3a3c44' };

const line = (pts, o = {}) => `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${o.c || C.body}" stroke-width="${o.w || 3.6}" stroke-linecap="round" stroke-linejoin="round"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}${o.op ? ` opacity="${o.op}"` : ''}/>`;
const dot = (x, y, r = 3.2, c = C.gold) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const head = (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="${C.panel}" stroke="${C.body}" stroke-width="3.2"/>`; // preenchido: esconde a linha que passa atrás
const floor = (x1 = 14, x2 = 226, y = FLOOR + 2) => `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${C.floor}" stroke-width="2" stroke-linecap="round"/>`;
const prop = (pts, w = 3) => line(pts, { c: C.gold, w });
const guide = (pts) => line(pts, { c: C.gold, w: 1.6, dash: '4 4', op: 0.9 });

const frame = (inner, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}" class="ft-fig">
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="${C.panel}" stroke="${C.edge}" stroke-width="2"/>${inner}</svg>`;

export const FIGURES = {
  // vista lateral, de frente para a direita
  agachamento: frame(`${floor()}
    ${line([[94, 124], [124, 127]])}
    ${line([[94, 124], [134, 90], [84, 106]])}
    ${line([[84, 106], [96, 62]])}
    ${line([[96, 62], [116, 22]])}
    ${prop([[76, 22], [156, 22]])}
    ${head(108, 46)}
    ${guide([[116, 24], [116, 128]])}
    ${dot(134, 90)} ${dot(94, 124)}`, 'Agachamento profundo: bastão sobre a cabeça, coxa abaixo da horizontal, joelhos sobre os pés'),

  barreira: frame(`${floor()}
    ${prop([[168, FLOOR], [168, 98]], 3.4)} ${dot(168, 98, 3.6)}
    ${line([[96, 126], [96, 92], [96, 62]])} ${line([[96, 126], [110, 127]])}
    ${line([[96, 62], [96, 34]])}
    ${head(96, 22)}
    ${prop([[82, 36], [110, 36]])}
    ${line([[96, 62], [134, 64], [156, 80]])} ${line([[156, 80], [164, 76]])}
    ${guide([[96, 62], [96, 126]])}
    ${dot(134, 64)} ${dot(96, 92)}`, 'Passo sobre a barreira: quadril, joelho e tornozelo alinhados, bastão nivelado'),

  avanco: frame(`${floor()}
    ${prop([[100, 34], [100, 110]], 3.4)}
    ${line([[134, 124], [148, 128]])} ${line([[134, 124], [142, 92], [108, 100]])}
    ${line([[108, 100], [108, 126], [74, 127]])}
    ${line([[108, 100], [108, 54]])}
    ${head(108, 40)}
    ${line([[108, 56], [101, 76]])}
    ${dot(108, 126)} ${dot(142, 92)}`, 'Avanço em linha: bastão em contato com cabeça, coluna e sacro, tronco parado'),

  // vista de costas
  ombro: frame(`${floor()}
    ${head(120, 24)}
    ${line([[98, 48], [142, 48]])} ${line([[120, 48], [120, 98]])}
    ${line([[106, 98], [134, 98]])} ${line([[110, 98], [108, 126]])} ${line([[130, 98], [132, 126]])}
    ${line([[142, 48], [160, 30], [150, 44], [124, 70]])}
    ${line([[98, 48], [82, 76], [112, 74]])}
    <circle cx="123" cy="71" r="6" fill="${C.panel}" stroke="${C.gold}" stroke-width="3"/><circle cx="113" cy="74" r="6" fill="${C.panel}" stroke="${C.gold}" stroke-width="3"/>
    ${line([[113, 88], [123, 88]], { c: C.gold, w: 1.6 })}`, 'Mobilidade de ombro: punhos fechados a até uma mão de distância, nas costas'),

  // vista lateral, deitado, cabeça à esquerda
  slr: frame(`${floor(14, 226, 118)}
    ${head(28, 106)}
    ${line([[40, 110], [100, 110]])} ${line([[100, 110], [196, 110]], { op: 0.55 })}
    ${line([[40, 110], [70, 112], [88, 112]], { op: 0.55 })}
    ${line([[100, 110], [150, 36]])} ${line([[150, 36], [160, 36]])}
    ${prop([[146, 112], [146, 28]], 2.6)}
    ${guide([[100, 110], [100, 118]])}
    ${dot(150, 36)}`, 'Elevação da perna esticada: tornozelo passa do meio da coxa da outra perna, que fica no chão'),

  // prancha/flexão, vista lateral, de frente para a direita
  flexao: frame(`${floor()}
    ${line([[34, 120], [88, 98], [142, 76]])}
    ${line([[34, 120], [28, 126]])}
    ${head(160, 66)}
    ${line([[142, 76], [146, 124]])}
    ${guide([[24, 124], [170, 64]])}
    ${dot(88, 98)} ${dot(146, 124)}`, 'Estabilidade do tronco: o corpo sobe em bloco, sem a lombar ceder'),

  // quatro apoios, vista lateral, braço e perna do mesmo lado estendidos
  rotacional: frame(`${floor()}
    ${prop([[30, 127], [190, 127]], 2.4)}
    ${line([[142, 76], [142, 124]], { op: 0.45, w: 3.2 })} ${line([[82, 76], [82, 124], [64, 125]], { op: 0.45, w: 3.2 })}
    ${line([[82, 76], [142, 76]], { w: 4.4 })}
    ${head(158, 70)}
    ${line([[142, 76], [194, 74]])} ${line([[82, 76], [22, 80]])}
    ${guide([[16, 76], [202, 76]])}
    ${dot(194, 74)} ${dot(22, 80)}`, 'Estabilidade rotacional: braço e perna do mesmo lado estendidos, coluna paralela ao chão'),
};

export function figureSvg(key) { return FIGURES[key] || ''; }
