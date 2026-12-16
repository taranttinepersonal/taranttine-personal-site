import { signOut } from '../auth.js';
import { fetchMyPackage } from '../lib/packageFetch.js';
import { buildPackageView } from '../lib/packageClient.js';
import { dayLabel, STATE_UI, NOTICE_HOURS, TRIP_MAX_DAYS, TRIP_MAX_PER_YEAR, RENEW_NOTICE_DAYS, WEEKS } from '../lib/packageCycle.js';
import { brl, cashPrice, CASH_DISCOUNT_PCT, shortDate } from '../lib/finance.js';
import { toIso, fmtDayLong } from '../lib/agenda.js';

const TRAINER_WHATSAPP = '5567992567211';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function rowText(r) {
  const rep = r.kind === 'reposicao' || r.reposicao;
  switch (r.type) {
    case 'feita': return ['✅', rep ? 'reposição feita' : 'feita'];
    case 'agendada': case 'projetada': return ['🗓', rep ? 'reposição agendada' : 'agendada'];
    case 'sem-check': return ['🗓', 'a confirmar'];
    case 'avisada': return ['🔄', `falta avisada${r.repostaEm ? ` → reposição em ${shortDate(r.repostaEm)}` : ''}`];
    case 'sem-aviso': return ['⚠️', 'falta sem aviso — aula contada'];
    case 'perdida': return ['⚠️', 'falta avisada acima do limite de reposições — aula contada'];
    case 'cancelada': return ['🛠', 'cancelada pelo Taranttine — não conta no pacote'];
    case 'viagem': return ['✈️', 'pausa de viagem'];
    default: return ['•', ''];
  }
}

export async function renderMyPackage(session) {
  const root = document.getElementById('app-root');
  root.innerHTML = `<div class="loading-state">Carregando seu pacote...</div>`;
  const view = buildPackageView(await fetchMyPackage(), toIso(new Date()));
  const today = toIso(new Date());

  const top = `
    <div class="hero">
      <div class="brand-name font-display">Taranttine</div>
      <div class="brand-sub">Personal</div>
      <h1 class="font-display" style="font-size:22px;text-transform:uppercase;color:var(--white);margin-top:10px;">📦 Meu pacote</h1>
    </div>
    <div class="top-bar">
      <button class="logout-link" id="nav-treino">🏋 Treino</button>
      <button class="logout-link" id="logout-btn" style="margin-left:12px;">Sair</button>
    </div>`;
  const wire = () => {
    document.getElementById('logout-btn').addEventListener('click', () => signOut());
    document.getElementById('nav-treino').addEventListener('click', () => { window.location.hash = '/treino'; });
    const copy = document.getElementById('copy-pix');
    if (copy) copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(copy.dataset.key); copy.textContent = 'Chave copiada ✓'; } catch { copy.textContent = copy.dataset.key; } });
  };
  if (!view) {
    root.innerHTML = `${top}<div class="main"><div class="loading-state">Você ainda não tem um pacote de aulas ativo. Qualquer dúvida, fale com o Taranttine.</div></div>`;
    wire();
    return;
  }

  const { pack, proj, state, ownCharge, next, pix } = view;
  const pct = Math.min(100, Math.round(proj.real / Math.max(1, proj.N) * 100));
  const [stateLabel] = STATE_UI[state] || ['', ''];
  const left = proj.remaining;
  const msgByState = {
    hoje: `Hoje é a sua <b>última aula</b> do pacote. Renove para manter o seu horário fixo.`,
    vencido: `Seu pacote <b>terminou</b>. Renove para manter o seu horário fixo.`,
    acabando: `Faltam só <b>${left} ${left === 1 ? 'aula' : 'aulas'}</b>. Renove até a última aula (${proj.end ? shortDate(proj.end) : 'em breve'}) para manter o seu horário fixo.`,
  };
  const status = msgByState[state] ? `<div class="note-box" style="margin:12px 0;">${msgByState[state]}</div>` : '';

  // próximo pacote (se o treinador já gerou) e como pagar
  let nextHtml = '';
  if (next) {
    const ch = next.charge, amount = Number(next.pack.price);
    const paid = ch?.status === 'pago';
    nextHtml = `
      <div class="ex-card" style="margin-top:14px;">
        <div class="ex-head"><div class="ex-name">Próximo pacote</div><span class="ex-group">${paid ? '✅ Pago' : '⏳ A pagar'}</span></div>
        <div style="font-size:13px;color:var(--text);line-height:1.6;margin-top:8px;">
          ${next.pack.total_classes} aulas · começa em ${fmtDayLong(next.pack.purchased_on)}<br>
          💰 ${brl(amount)} · 💵 ${brl(cashPrice(amount))} em dinheiro (${CASH_DISCOUNT_PCT}% de desconto)
          ${!paid && ch ? `<br>📆 Pagar até ${shortDate(ch.due_date)} (última aula do pacote atual)` : ''}
        </div>
        ${!paid && pix?.key ? `<div style="font-size:12px;color:var(--muted);margin-top:10px;">🔑 Chave Pix${pix.name ? ` (${esc(pix.name)})` : ''}: <b style="color:var(--white);">${esc(pix.key)}</b></div>
          <button class="send-btn" id="copy-pix" data-key="${esc(pix.key)}" style="margin-top:10px;">Copiar chave Pix</button>
          <div style="font-size:11px;color:var(--faint);margin-top:8px;">Depois de pagar, envie o comprovante pelo WhatsApp.</div>` : ''}
      </div>`;
  } else if (ownCharge && ownCharge.status === 'pendente') {
    nextHtml = `<div class="note-box" style="margin-top:14px;">Pacote atual a pagar até ${shortDate(ownCharge.due_date)}: ${brl(ownCharge.amount)}.${pix?.key ? ` Chave Pix: <b>${esc(pix.key)}</b>` : ''}</div>`;
  }

  const nextClass = proj.rows.find(r => ['agendada', 'projetada'].includes(r.type));
  const absentMsg = `Oi, Taranttine! Preciso desmarcar minha aula${nextClass ? ` de ${dayLabel(nextClass.date)} às ${nextClass.time}` : ''}. Estou avisando com mais de ${NOTICE_HOURS}h de antecedência 🙏`;
  const waUrl = `https://wa.me/${TRAINER_WHATSAPP}?text=${encodeURIComponent(absentMsg)}`;
  const rows = proj.rows.map(r => {
    const [icon, text] = rowText(r);
    return `<div class="ex-card" style="padding:10px 14px;margin-bottom:8px;display:flex;gap:10px;align-items:center;"><span>${icon}</span><div style="flex:1;"><div style="font-size:13px;color:var(--white);">${esc(dayLabel(r.date))} · ${esc(r.time)}</div><div style="font-size:12px;color:var(--muted);">${esc(text)}</div></div></div>`;
  }).join('');
  const used = proj.allowance - proj.creditsLeft;

  root.innerHTML = `${top}
    <div class="main">
      <div class="ex-card" style="text-align:center;">
        <div class="ex-group" style="font-size:11px;">AULAS DO PACOTE</div>
        <div class="font-display" style="font-size:44px;color:var(--green);margin:6px 0 2px;">${proj.real}<span style="font-size:22px;color:var(--muted);"> de ${proj.N}</span></div>
        <div style="height:8px;border-radius:99px;background:var(--black3);overflow:hidden;margin:8px 0 12px;"><div style="width:${pct}%;height:100%;background:var(--green);border-radius:99px;"></div></div>
        ${proj.complete && proj.end ? `<div style="font-size:14px;color:var(--white);">O pacote termina em <b>${esc(fmtDayLong(proj.end))}</b></div><div style="font-size:11px;color:var(--faint);margin-top:4px;">Essa data se ajusta quando você repõe aulas.</div>` : ''}
        <div style="font-size:12px;color:var(--muted);margin-top:8px;">Reposições usadas: ${used} de ${proj.allowance} · ${esc(stateLabel)}</div>
      </div>
      ${status}
      ${nextHtml}
      <a class="send-btn" href="${waUrl}" target="_blank" rel="noopener" style="display:block;text-decoration:none;text-align:center;margin-top:14px;">📲 Avisar que não vou (${NOTICE_HOURS}h antes)</a>
      <div class="note-box" style="margin-top:24px;"><b>Suas aulas</b></div>
      ${rows || '<div class="loading-state">Nenhuma aula neste pacote ainda.</div>'}
      <details class="ex-card" style="margin-top:16px;">
        <summary style="cursor:pointer;color:var(--white);font-size:14px;">Como funciona o pacote</summary>
        <div style="font-size:13px;color:var(--text);line-height:1.7;margin-top:10px;">
          📦 Pacote pago adiantado: ${WEEKS} semanas de aulas. Sem faltas, você renova a cada ${WEEKS} semanas.<br>
          🔄 A <b>semana extra só existe se houver faltas avisadas</b>: ela serve para repor essas aulas no seu horário.<br>
          ⏰ Avise com <b>${NOTICE_HOURS}h</b> de antecedência para poder repor.<br>
          ⚠️ Sem aviso, ou além da semana extra, a aula é contada.<br>
          🛠 Aula cancelada por mim (ou feriado): reposição garantida, sem custo.<br>
          ✈️ Viagem: o pacote pausa por até ${TRIP_MAX_DAYS} dias, ${TRIP_MAX_PER_YEAR}x por ano.<br>
          💳 Renovando até a última aula, seu horário fixo é garantido.<br>
          📣 Se não for continuar, avise com ${RENEW_NOTICE_DAYS} dias de antecedência.
        </div>
      </details>
    </div>`;
  wire();
}
