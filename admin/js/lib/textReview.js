// Revisor de texto: aponta o que soa escrito (ou de IA) e mede o tempo de fala.
// Tudo roda no aparelho, nada é enviado.

export const MODES = [
  ['roteiro', 'Roteiro'],
  ['legenda', 'Legenda'],
  ['mensagem', 'WhatsApp'],
];

export const WORDS_PER_MIN = 150; // o teleprompter dele grava 1 minuto
const LONG_SENTENCE = 20;

// \b do JavaScript não entende letra acentuada: os limites de palavra são feitos com \p{L}
const rx = src => new RegExp(src.replace(/</g, '(?<![\\p{L}\\p{N}])').replace(/>/g, '(?![\\p{L}\\p{N}])'), 'giu');

const AI = [
  ['<n[ãa]o (?:é|e|se trata de|s[ãa]o) (?:só|apenas|somente|sobre)>[^.!?\\n]{2,60}?[,.;:] ?(?:é|e sim|mas|s[ãa]o|se trata)>', 'Fórmula "não é só X, é Y". Diga direto o que é.'],
  ['<n[ãa]o (?:apenas|só)>[^.!?\\n]{2,60}?<mas (?:também|sim)>', 'Fórmula "não só X, mas também Y". Divida em duas frases.'],
  ['<mais do que (?:um|uma|apenas|só)>', '"Mais do que um…" é frase de IA. Diga o que é.'],
  ['<(?:vale|é importante|importante) (?:ressaltar|destacar|lembrar|mencionar|salientar)(?: que)?>', 'Encheção. Corte e diga a informação.'],
  ['<(?:no mundo de hoje|nos dias de hoje|em um mundo|no cenário atual)>', 'Abertura genérica. Comece pela dúvida da pessoa.'],
  ['<voc[êe] já (?:parou|se perguntou)>[^.!?\\n]*', 'Abertura batida. Vá direto na dúvida.'],
  ['<(?:além disso|ademais|outrossim|em suma|em resumo|em conclusão|portanto|sendo assim|dessa forma|desse modo)>', 'Conectivo de texto escrito. Na fala: "e", "então", "ou seja".'],
  ['<(?:jornada|mergulh\\p{L}+|desvend\\p{L}+|desbloque\\p{L}+|potencializ\\p{L}+|revolucion\\p{L}+|crucial|transformar? (?:a )?sua vida|próximo nível|game changer)>', 'Palavra inflada. Troque pelo concreto.'],
  [' [—–] ', 'Travessão no meio da frase. Use ponto ou vírgula.'],
  ['!{2,}', 'Várias exclamações seguidas. Uma basta, ou nenhuma.'],
].map(([src, why]) => [rx(src), why]);

const FORMAL = {
  otimizar: 'melhorar', utilizar: 'usar', utilize: 'use', utiliza: 'usa', 'utilização': 'uso', realizar: 'fazer', realize: 'faça', efetuar: 'fazer',
  possuir: 'ter', possui: 'tem', adequado: 'certo', adequada: 'certa', entretanto: 'mas', contudo: 'mas', todavia: 'mas', porém: 'mas',
  posteriormente: 'depois', inicialmente: 'primeiro', 'indivíduo': 'pessoa', 'indivíduos': 'pessoas', proporcionar: 'dar', proporciona: 'dá',
  visando: 'pra', mediante: 'com', consequentemente: 'aí', primordial: 'principal', 'necessário': 'preciso', auxiliar: 'ajudar', auxilia: 'ajuda',
};

const words = s => (s.match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) || []).length;

// linhas que não são faladas: marcador [GANCHO — 0 a 5 s] e a alternativa "↳ troca:"
const spokenLine = l => !/^\s*(↳|\[[^\]]*\]\s*$)/.test(l);

export function reviewText(text, mode = 'roteiro') {
  const issues = []; // { from, to, kind: 'ia' | 'formal' | 'longa', why }
  const add = (from, to, kind, why) => {
    if (!issues.some(i => from < i.to && to > i.from && i.kind === kind)) issues.push({ from, to, kind, why });
  };

  let offset = 0;
  const spoken = [];
  for (const line of text.split('\n')) {
    if (spokenLine(line)) {
      spoken.push(line);
      for (const [re, why] of AI) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(line))) add(offset + m.index, offset + m.index + m[0].length, 'ia', why);
      }
      const re = /[\p{L}]+/gu;
      let m;
      while ((m = re.exec(line))) {
        const swap = FORMAL[m[0].toLowerCase()];
        if (swap) add(offset + m.index, offset + m.index + m[0].length, 'formal', `"${m[0]}" → "${swap}"`);
      }
      if (mode !== 'legenda') {
        const sent = /[^.!?…]+[.!?…]*/g;
        while ((m = sent.exec(line))) {
          const n = words(m[0]);
          const lead = m[0].length - m[0].trimStart().length;
          if (n > LONG_SENTENCE) add(offset + m.index + lead, offset + m.index + m[0].trimEnd().length, 'longa', `Frase com ${n} palavras. Quebre em duas.`);
        }
      }
    }
    offset += line.length + 1;
  }

  const total = words(spoken.join('\n'));
  const seconds = Math.round(total / WORDS_PER_MIN * 60);
  const stats = [];
  if (mode === 'roteiro') {
    stats.push({ label: 'palavras faladas', value: total, warn: total > WORDS_PER_MIN });
    stats.push({ label: 'no teleprompter', value: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, warn: seconds > 60 });
  } else if (mode === 'legenda') {
    const chars = [...text].length;
    const tags = (text.match(/#[\p{L}\p{N}_]+/gu) || []).length;
    stats.push({ label: 'caracteres (máx. 2.200)', value: chars, warn: chars > 2200 });
    stats.push({ label: 'hashtags (máx. 30)', value: tags, warn: tags > 30 });
  } else {
    stats.push({ label: 'palavras', value: total, warn: total > 120 });
    stats.push({ label: 'leitura', value: `${Math.max(5, Math.round(total / 3.5))} s`, warn: false });
  }
  issues.sort((a, b) => a.from - b.from || b.to - a.to);
  return { issues, stats };
}

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// texto com os trechos marcados; um pedaço pode estar em mais de um aviso (frase longa + palavra)
export function markedHtml(text, issues) {
  const cuts = [...new Set([0, text.length, ...issues.flatMap(i => [i.from, i.to])])].sort((a, b) => a - b);
  return cuts.slice(0, -1).map((from, n) => {
    const to = cuts[n + 1];
    const kinds = [...new Set(issues.filter(i => i.from <= from && i.to >= to).map(i => `tx-${i.kind}`))];
    const chunk = esc(text.slice(from, to));
    return kinds.length ? `<mark class="${kinds.join(' ')}">${chunk}</mark>` : chunk;
  }).join('');
}
