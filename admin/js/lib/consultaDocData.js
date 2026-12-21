// Monta a fotografia do documento da consulta a partir do que já está
// registrado. Tudo puro (sem DOM, sem Supabase). Anotações privadas, triagem
// e respostas sobre a relação com a comida nunca entram aqui.

import { LAB_GROUPS, LABS, statusOf, refText, computeDerived, latestByCode } from '../../../app/js/lib/labs.js';
import { calcBodyFat, sumSkinfolds } from '../../../app/js/lib/skinfold.js';

const num = (v) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : null; };
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const day = (iso) => String(iso).slice(0, 10);

// Uma coluna por data, juntando bioimpedância, dobras, evolução e as medidas
// digitadas na consulta (nesta ordem de prioridade dentro do mesmo dia).
export function bodyHistory({ bio = [], skin = [], entries = [], consulta, idade, sexo }, max = 4) {
  const by = new Map();
  const put = (data, fonte, values) => {
    const k = day(data);
    const cur = by.get(k) || { data: k, fontes: [] };
    let used = false;
    Object.entries(values).forEach(([key, v]) => { if (v != null && cur[key] == null) { cur[key] = v; used = true; } });
    if (used && !cur.fontes.includes(fonte)) cur.fontes.push(fonte);
    if (used) by.set(k, cur);
  };
  bio.forEach(b => put(b.recorded_at, 'Bioimpedância', {
    peso: num(b.peso), gordura: num(b.percentual_gordura), musculo: num(b.massa_muscular_esqueletica),
    massaGorda: num(b.massa_gordura), visceral: num(b.gordura_visceral),
  }));
  skin.forEach(s => {
    const r = calcBodyFat({ sexo: s.sexo || (String(sexo || '').toUpperCase().startsWith('F') ? 'F' : 'M'), age: idade, sum: sumSkinfolds(s) });
    if (r?.bodyFatPct > 0) put(s.recorded_at, 'Dobras cutâneas (7 pontos)', { gordura: r1(r.bodyFatPct) });
  });
  entries.forEach(e => put(e.recorded_at, 'Medidas registradas', {
    peso: num(e.weight_kg), gordura: num(e.body_fat_pct), cintura: num(e.measurements?.cintura), quadril: num(e.measurements?.quadril),
  }));
  const m = consulta?.medidas;
  if (m) put(consulta.data, 'Medidas da consulta', { peso: num(m.peso), gordura: num(m.gordura), cintura: num(m.cintura), quadril: num(m.quadril) });

  return [...by.values()].sort((a, b) => a.data.localeCompare(b.data)).slice(-max).map(c => {
    if (c.peso != null && c.gordura != null) {
      if (c.massaGorda == null) c.massaGorda = r1(c.peso * c.gordura / 100);
      c.massaMagra = r1(c.peso - c.massaGorda);
    }
    return c;
  });
}

const ROTINA = [
  [1, 'Horário que acorda', 'Acorda'], [1, 'Horário que dorme', 'Dorme'], [1, 'Horário do treino', 'Treino'], [1, 'Trabalho', 'Trabalho'],
  [1, 'Quem prepara suas refeições', 'Quem prepara as refeições'], [1, 'Refeições fora de casa por semana', 'Refeições fora de casa por semana'],
  [1, 'Alimentos que você adora', 'O que você gosta'], [1, 'Alimentos que não come de jeito nenhum', 'O que ficou de fora'],
  [1, 'Restrição por escolha', 'Restrição'], [2, 'Alergias ou intolerâncias', 'Alergias ou intolerâncias'],
  [2, 'Água por dia', 'Água que bebe hoje'], [2, 'Horas de sono por noite', 'Horas de sono'],
  [2, 'Frequência do intestino', 'Intestino'], [2, 'Horário de mais fome', 'Horário de mais fome'],
];
export function routineRows(etapa1, etapa2) {
  const src = { 1: etapa1?.respostas || {}, 2: etapa2?.respostas || {} };
  return ROTINA.map(([e, key, label]) => [label, String(src[e][key] ?? '').trim()])
    .filter(([, v]) => v && !/^(nenhuma?|não|nao|-)$/i.test(v));
}

export function labSection(rows, ctx) {
  if (!rows?.length) return null;
  const latest = latestByCode(rows);
  const grupos = LAB_GROUPS.map(([g, nome]) => ({
    nome,
    itens: LABS.filter(l => l.grupo === g && latest[l.code]).map(l => {
      const row = latest[l.code];
      const st = statusOf(row);
      const prev = rows.find(r => r.analito === l.code && r.data < row.data);
      return {
        nome: l.nome, valor: Number(row.valor), unidade: row.unidade || l.unidade, ref: refText(row),
        nivel: st.nivel, texto: st.texto, data: row.data, anterior: prev ? { valor: Number(prev.valor), data: prev.data } : null,
      };
    }),
  })).filter(g => g.itens.length);
  if (!grupos.length) return null;
  const derivados = computeDerived(latest, ctx).filter(d => d.valor != null)
    .map(d => ({ nome: d.nome, valor: d.valor, unidade: d.unidade || '', nota: d.nota }));
  return { grupos, derivados };
}

// include = { avaliacao, rotina, exames, compras }
export function buildDocumento({ profile, idade, consulta, etapa1, etapa2, labs, bio, skin, entries, include = {} }) {
  const inc = { avaliacao: true, rotina: true, exames: true, compras: true, ...include };
  const datas = inc.avaliacao ? bodyHistory({ bio, skin, entries, consulta, idade, sexo: profile?.sexo }) : [];
  return {
    versao: 1,
    data: consulta.data,
    paciente: { nome: profile?.full_name || '', idade: idade ?? null },
    motivo: consulta.queixa?.trim() || '',
    objetivo: consulta.objetivo?.trim() || '',
    avaliacao: datas.length ? { datas } : null,
    rotina: inc.rotina ? routineRows(etapa1, etapa2) : [],
    exames: inc.exames ? labSection(labs, { idade, sexo: profile?.sexo }) : null,
    combinados: (consulta.acoes || []).map(a => a.texto?.trim()).filter(Boolean),
    orientacoes: String(consulta.orientacoes || '').split('\n').map(x => x.trim()).filter(Boolean),
    evidencias: (consulta.citacoes || []).filter(c => c.frase?.trim()).map(c => ({ frase: c.frase.trim(), ref: c.ref || '' })),
    retorno: consulta.retorno || null,
    compras: inc.compras,
  };
}
