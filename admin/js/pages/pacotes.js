import * as F from '../../../app/js/lib/finance.js';
import * as C from '../../../app/js/lib/packageCycle.js';
import { waLink, fmtDay, addDays } from '../../../app/js/lib/agenda.js';
import * as D from '../lib/cycleData.js';
import { endPlan } from '../lib/financeData.js';

const MIGRATION_MSG = `<div class="admin-empty">Falta rodar a migração <b>0052</b> (pacotes de aulas) no Supabase (SQL Editor) pra liberar a aba Pacotes.</div>`;
const MODEL_START = '2027-01-01';
const CH_CLS = { pago: 'up', atrasado: 'down', hoje: 'warn', aberto: 'phase', cancelado: 'muted' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => String(Number(n).toFixed(2)).replace('.', ',');

export async function renderPacotes(main) {
  main.closest('.admin-shell')?.classList.add('wide');
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  const ui = { view: 'ativos', clients: [], byId: {}, packs: [], charges: [], slots: [], events: [], plans: [], settings: null, proj: {}, state: {}, succ: {} };
  const nameOf = (id) => ui.byId[id]?.full_name || 'Aluno';
  const today = () => D.todayIso();

  function compute() {
    const t = today();
    ui.proj = {}; ui.state = {}; ui.succ = {};
    for (const p of ui.packs) ui.succ[p.id] = ui.packs.find(x => x.renews_id === p.id && !x.closed) || null;
    for (const p of ui.packs) ui.proj[p.id] = C.projectCycle(p, ui.events, ui.slots, t);
    for (const p of ui.packs) ui.state[p.id] = C.cycleState(p, ui.proj[p.id], t, ui.succ[p.id]);
  }
  async function load() {
    try {
      const [clients, packs, settings, plans] = await Promise.all([D.loadClients(), D.loadCyclePacks(), D.loadSettings(), D.loadPlans()]);
      ui.clients = clients; ui.byId = Object.fromEntries(clients.map(c => [c.id, c])); ui.packs = packs; ui.settings = settings; ui.plans = plans;
      const ids = [...new Set([...clients.filter(c => c.active).map(c => c.id), ...packs.map(p => p.client_id)])];
      const since = packs.map(p => p.purchased_on).sort()[0] || MODEL_START;
      const [charges, slots, events] = await Promise.all([D.loadPackCharges(packs.map(p => p.id)), D.loadSlots(ids), D.loadEvents(packs.map(p => p.client_id), since)]);
      ui.charges = charges; ui.slots = slots; ui.events = events;
      if (await D.syncSuccessors(ui.packs, ui.charges, ui.events, ui.slots, today())) { /* datas dos próximos pacotes acompanharam o fim do anterior */ }
      compute();
      return true;
    } catch (e) {
      console.error(e);
      main.innerHTML = D.isMissingCycle(e) ? MIGRATION_MSG : `<div class="admin-empty">Erro ao carregar os pacotes.</div>`;
      return false;
    }
  }
  const paint = () => { const y = window.scrollY; main.innerHTML = pageHtml(ui, nameOf, today()); window.scrollTo(0, y); };
  const refresh = async () => { if (await load()) paint(); };
  const toast = (t) => { const el = main.querySelector('#pk-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); };
  if (!(await load())) return;
  paint();

  // ---------- modais ----------
  function openModal(html, onReady) {
    const m = document.createElement('div');
    m.className = 'pc-modal';
    m.innerHTML = `<div class="pc-modal-card admin-form ag-modal">${html}</div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); });
    onReady?.(m, close);
    return { m, close };
  }
  const actionsHtml = (label = 'Salvar') => `<div class="admin-msg" id="x-msg"></div><div class="pc-modal-actions"><button class="admin-btn" data-close>Cancelar</button><button class="admin-btn primary" id="x-save">${label}</button></div>`;
  function onSave(m, close, fn) {
    const btn = m.querySelector('#x-save'), msg = m.querySelector('#x-msg');
    const err = (t) => { msg.textContent = t; msg.classList.add('error'); btn.disabled = false; };
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const r = await fn((s) => m.querySelector(s));
        if (r?.error) return err(r.error);
        close(); await refresh(); if (r?.ok) toast(r.ok);
        r?.then?.();
      } catch (e) { console.error(e); err(D.isMissingCycle(e) ? 'Falta rodar a migração 0052 no Supabase.' : 'Erro: ' + (e.message || e)); }
    });
  }
  // mensagem pronta: edita, copia ou abre no WhatsApp do aluno
  function openMessage(title, clientId, text) {
    const client = ui.byId[clientId];
    openModal(`<div class="pc-sum-title">${esc(title)}</div><div class="admin-row-sub">${esc(client?.full_name || '')}${client?.phone ? '' : ' · sem telefone cadastrado'}</div>
      <textarea id="x-text" rows="14" class="pk-text">${esc(text)}</textarea>
      <div class="pc-modal-actions"><button class="admin-btn" data-close>Fechar</button><button class="admin-btn" id="x-copy">Copiar</button><a class="admin-btn primary" id="x-wa" target="_blank" rel="noopener">Abrir no WhatsApp</a></div>`,
    (m) => {
      const q = (s) => m.querySelector(s);
      const sync = () => { q('#x-wa').href = waLink(client?.phone, q('#x-text').value); };
      q('#x-text').addEventListener('input', sync); sync();
      q('#x-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(q('#x-text').value); q('#x-copy').textContent = 'Copiado ✓'; } catch { q('#x-text').select(); } });
    });
  }
  const clientOptions = (selected = '') => `<option value="">— escolha —</option>${ui.clients.filter(c => c.active || c.id === selected).map(c => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.full_name)}</option>`).join('')}`;
  const methodOptions = (sel = 'pix') => Object.entries(F.METHODS).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v}</option>`).join('');
  const slotsOf = (clientId) => ui.slots.filter(s => s.client_id === clientId && s.active !== false && !s.valid_until);
  const planOf = (clientId) => ui.plans.find(p => p.client_id === clientId && !p.end_month);

  // próximo pacote que a gente monta pra um aluno: dados padrão pro modal de renovação
  function nextInfo(pack) {
    const proj = ui.proj[pack.id];
    if (!proj.complete || !proj.end) return null;
    const ns = C.nextStartAfter(proj.end, ui.slots, pack.client_id);
    const ppc = C.nextPrice(pack.price_per_class ?? pack.price / pack.total_classes);
    return { start: ns?.date, time: ns?.time, dueDate: proj.end, classes: pack.total_classes, ppc, amount: Math.round(pack.total_classes * ppc * 100) / 100 };
  }

  function openNew() {
    openModal(`<div class="pc-sum-title">Novo pacote de aulas</div>
      <label>Aluno<select id="x-client">${clientOptions()}</select></label>
      <div class="ag-row3"><label>Aulas por semana<select id="x-week">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n}x</option>`).join('')}</select></label><label>Aulas no pacote<input type="number" id="x-total" min="1" max="60" value="8"></label><label>Valor da aula<input id="x-ppc" inputmode="decimal" value="${money(C.PRICE_TARGET)}"></label></div>
      <div class="ag-row3"><label>Primeira aula<input type="date" id="x-start" value="${MODEL_START}"></label><label>Pagar até<input type="date" id="x-due" value="${MODEL_START}"></label><label>Forma<select id="x-method">${methodOptions('pix')}</select></label></div>
      <label class="pc-radio"><input type="checkbox" id="x-paid"> Já foi pago</label>
      <div class="admin-row-sub" id="x-info"></div>
      <div id="x-planbox"></div>${actionsHtml('Criar pacote')}`,
    (m, close) => {
      const q = (s) => m.querySelector(s);
      let totalTouched = false, ppcTouched = false;
      const fill = () => {
        const cid = q('#x-client').value, slots = slotsOf(cid), plan = planOf(cid);
        if (slots.length && !q('#x-week')._touched) q('#x-week').value = String(Math.min(6, slots.length));
        const w = Number(q('#x-week').value);
        if (!totalTouched) q('#x-total').value = C.classesFor(w);
        if (plan && !ppcTouched) { const cur = plan.amount / (Math.max(1, plan.per_week || w) * 4); q('#x-ppc').value = money(C.nextPrice(cur)); }
        const first = C.nextStartAfter(addDays(q('#x-start').value || MODEL_START, -1), ui.slots, cid);
        const total = Number(q('#x-total').value) || 0, ppc = F.parseMoney(q('#x-ppc').value) || 0;
        const hint = [];
        if (plan) hint.push(`Hoje ele(a) paga ${F.brl(plan.amount)}/mês (${F.brl(plan.amount / (Math.max(1, plan.per_week || w) * 4))} por aula). O valor sugerido já sobe um degrau até a tabela de ${F.brl(C.PRICE_TARGET)}.`);
        if (first && first.date !== q('#x-start').value) hint.push(`Primeira aula do horário fixo a partir dessa data: ${fmtDay(first.date)} às ${first.time}.`);
        hint.push(`Pacote: <b>${F.brl(total * ppc)}</b> · no dinheiro <b>${F.brl(F.cashPrice(total * ppc))}</b>`);
        q('#x-info').innerHTML = hint.join('<br>');
        q('#x-planbox').innerHTML = plan ? `<label class="pc-radio"><input type="checkbox" id="x-endplan" checked> Encerrar a mensalidade "${esc(plan.name)}" (último mês cobrado: ${F.monthLabel(F.monthOf(addDays(q('#x-start').value || MODEL_START, -1)))})</label>` : '';
      };
      q('#x-week').addEventListener('change', () => { q('#x-week')._touched = true; totalTouched = false; fill(); });
      q('#x-total').addEventListener('input', () => { totalTouched = true; fill(); });
      q('#x-ppc').addEventListener('input', () => { ppcTouched = true; fill(); });
      q('#x-client').addEventListener('change', () => { q('#x-week')._touched = false; ppcTouched = false; totalTouched = false; fill(); });
      q('#x-start').addEventListener('change', () => { q('#x-due').value = q('#x-start').value; fill(); });
      fill();
      onSave(m, close, async () => {
        const clientId = q('#x-client').value, perWeek = Number(q('#x-week').value), classes = Number(q('#x-total').value), ppc = F.parseMoney(q('#x-ppc').value), start = q('#x-start').value, due = q('#x-due').value;
        if (!clientId) return { error: 'Escolha o aluno.' };
        if (!Number.isInteger(classes) || classes < 1) return { error: 'Informe quantas aulas tem o pacote.' };
        if (ppc == null || ppc <= 0) return { error: 'Informe o valor da aula.' };
        if (!start || !due) return { error: 'Informe as datas.' };
        if (ui.packs.some(p => p.client_id === clientId && !p.closed && ['ativo', 'acabando', 'hoje', 'aguardando'].includes(ui.state[p.id])) && !confirm(`${nameOf(clientId)} já tem um pacote em andamento. Para continuar o mesmo pacote, use "Renovar". Criar outro mesmo assim?`)) return { error: 'Use "Renovar" no pacote atual.' };
        const paid = q('#x-paid').checked ? { date: today(), method: q('#x-method').value } : null;
        await D.createCyclePack({ clientId, classes, perWeek, pricePerClass: ppc, start, dueDate: due, paid });
        const plan = planOf(clientId);
        if (plan && q('#x-endplan')?.checked) await endPlan(plan, F.monthOf(addDays(start, -1)));
        return { ok: 'Pacote criado.' };
      });
    });
  }

  function openRenew(pack) {
    const info = nextInfo(pack);
    if (!info || !info.start) { alert('Ainda não dá para calcular o fim deste pacote (faltam aulas na agenda ou o horário fixo do aluno).'); return; }
    openModal(`<div class="pc-sum-title">Renovar pacote</div><div class="admin-row-sub">${esc(nameOf(pack.client_id))} · hoje a aula custa ${F.brl(pack.price_per_class ?? pack.price / pack.total_classes)}</div>
      <div class="ag-row3"><label>Aulas<input type="number" id="x-total" min="1" max="60" value="${info.classes}"></label><label>Valor da aula<input id="x-ppc" inputmode="decimal" value="${money(info.ppc)}"></label><label>Pagar até<input type="date" id="x-due" value="${info.dueDate}"></label></div>
      <div class="admin-row-sub" id="x-info"></div>
      <div class="admin-row-sub">A primeira aula do próximo pacote (${fmtDay(info.start)} às ${info.time}) e o vencimento acompanham o fim deste pacote: se houver nova falta, as datas se ajustam sozinhas.</div>${actionsHtml('Criar próximo pacote')}`,
    (m, close) => {
      const q = (s) => m.querySelector(s);
      const upd = () => { const t = Number(q('#x-total').value) || 0, p = F.parseMoney(q('#x-ppc').value) || 0; q('#x-info').innerHTML = `Pacote: <b>${F.brl(t * p)}</b> · no dinheiro <b>${F.brl(F.cashPrice(t * p))}</b>`; };
      q('#x-total').addEventListener('input', upd); q('#x-ppc').addEventListener('input', upd); upd();
      onSave(m, close, async () => {
        const classes = Number(q('#x-total').value), ppc = F.parseMoney(q('#x-ppc').value), due = q('#x-due').value;
        if (!Number.isInteger(classes) || classes < 1) return { error: 'Informe quantas aulas.' };
        if (ppc == null || ppc <= 0) return { error: 'Informe o valor da aula.' };
        if (!due) return { error: 'Informe o vencimento.' };
        await D.createCyclePack({ clientId: pack.client_id, classes, perWeek: pack.per_week, pricePerClass: ppc, start: info.start, dueDate: due, renewsId: pack.id });
        return { ok: 'Próximo pacote criado, com a cobrança em aberto.' };
      });
    });
  }

  function openPay(charge, pack) {
    openModal(`<div class="pc-sum-title">Registrar pagamento</div><div class="admin-row-sub">${esc(nameOf(charge.client_id))} · ${esc(charge.description)}</div>
      <div class="ag-row3"><label>Valor recebido<input id="x-amount" inputmode="decimal" value="${money(charge.amount)}"></label><label>Data<input type="date" id="x-date" value="${today()}"></label><label>Forma<select id="x-method">${methodOptions('pix')}</select></label></div>
      <div class="admin-row-sub">Em dinheiro, o valor sugerido já vem com ${F.CASH_DISCOUNT_PCT}% de desconto. Você pode corrigir.</div>${actionsHtml('Confirmar pagamento')}`,
    (m, close) => {
      const q = (s) => m.querySelector(s);
      q('#x-method').addEventListener('change', () => { q('#x-amount').value = money(q('#x-method').value === 'dinheiro' ? F.cashPrice(charge.amount) : charge.amount); });
      onSave(m, close, async () => {
        const amount = F.parseMoney(q('#x-amount').value);
        if (amount == null || amount <= 0) return { error: 'Informe o valor recebido.' };
        await D.markPaid(charge.id, { paidOn: q('#x-date').value || today(), method: q('#x-method').value, amount });
        return { ok: 'Pagamento registrado.' };
      });
    });
  }

  function openIntro() {
    openModal(`<div class="pc-sum-title">📣 Apresentar o novo modelo</div>
      <div class="admin-row-sub">Proposta com benefícios, regras e o aviso de ${C.RENEW_NOTICE_DAYS} dias para quem não for renovar. Escolha o aluno e ajuste o texto antes de enviar.</div>
      <label>Aluno<select id="x-client">${clientOptions()}</select></label>
      <div class="ag-row3"><label>Início<input id="x-when" value="janeiro de 2027"></label><label>Valor da aula<input id="x-ppc" inputmode="decimal" placeholder="não mostrar"></label><label>Aulas/semana<select id="x-week"><option value="">—</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}">${n}x</option>`).join('')}</select></label></div>
      <label>Valor de transição (opcional)<input id="x-trans" placeholder="Ex.: Nos 2 primeiros pacotes, sua aula fica R$ 70"></label>
      <textarea id="x-text" rows="14" class="pk-text"></textarea>
      <div class="pc-modal-actions"><button class="admin-btn" data-close>Fechar</button><button class="admin-btn" id="x-copy">Copiar</button><a class="admin-btn primary" id="x-wa" target="_blank" rel="noopener">Abrir no WhatsApp</a></div>`,
    (m) => {
      const q = (s) => m.querySelector(s);
      let touched = false;
      const build = () => {
        const cid = q('#x-client').value;
        if (!q('#x-week')._touched && cid) { const n = slotsOf(cid).length; if (n) q('#x-week').value = String(Math.min(5, n)); }
        if (!touched) q('#x-text').value = C.introMessage({ name: cid ? nameOf(cid) : '', startDate: q('#x-when').value.trim(), perClass: F.parseMoney(q('#x-ppc').value) || null, perWeek: Number(q('#x-week').value) || null, transition: q('#x-trans').value.trim() });
        q('#x-wa').href = waLink(ui.byId[cid]?.phone, q('#x-text').value);
      };
      q('#x-text').addEventListener('input', () => { touched = true; build(); });
      q('#x-week').addEventListener('change', () => { q('#x-week')._touched = true; build(); });
      for (const id of ['#x-client', '#x-when', '#x-ppc', '#x-trans']) q(id).addEventListener(id === '#x-client' ? 'change' : 'input', () => { touched = false; build(); });
      q('#x-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(q('#x-text').value); q('#x-copy').textContent = 'Copiado ✓'; } catch { q('#x-text').select(); } });
      build();
    });
  }

  // ---------- cliques ----------
  main.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-pv],[data-pact]');
    if (!t) return;
    if (t.dataset.pv) { ui.view = t.dataset.pv; paint(); return; }
    const act = t.dataset.pact, id = t.dataset.id;
    const pack = ui.packs.find(x => x.id === id);
    const proj = pack && ui.proj[pack.id];
    const settings = ui.settings, name = pack && nameOf(pack.client_id), tdy = today();
    const next = pack && (() => { const i = nextInfo(pack); const s = ui.succ[pack.id]; return i ? { start: s?.purchased_on || i.start, time: i.time, dueDate: i.dueDate, classes: s?.total_classes || i.classes, amount: s?.price ?? i.amount } : null; })();
    try {
      if (act === 'new') openNew();
      else if (act === 'intro') openIntro();
      else if (act === 'renew' && pack) openRenew(pack);
      else if (act === 'report' && pack) openMessage('Relatório do pacote', pack.client_id, C.reportMessage({ name, pack, proj, today: tdy, next, settings }));
      else if (act === 'pre' && pack) openMessage('Aviso de renovação', pack.client_id, C.preMessage({ name, proj, next, settings }));
      else if (act === 'late' && pack) openMessage('Cobrança do próximo pacote', pack.client_id, C.lateMessage({ name, next, settings }));
      else if (act === 'makeup' && pack) {
        const missed = [...proj.rows].reverse().find(r => r.type === 'avisada');
        if (missed) openMessage('Nova data do pacote', pack.client_id, C.makeupMessage({ name, missed: missed.date, proj }));
      }
      else if (act === 'pay') {
        const ch = ui.charges.find(c => c.id === id);
        if (ch) openPay(ch);
      }
      else if (act === 'undo-pay') { if (confirm('Desfazer o pagamento? A cobrança volta a ficar em aberto.')) { await D.reopenCharge(id); await refresh(); toast('Pagamento desfeito.'); } }
      else if (act === 'close' && pack) { if (confirm(`Encerrar o pacote de ${name}? Ele sai da lista de ativos (use quando o aluno não vai continuar).`)) { await D.updatePack(pack.id, { closed: true }); await refresh(); toast('Pacote encerrado.'); } }
      else if (act === 'reopen' && pack) { await D.updatePack(pack.id, { closed: false }); await refresh(); toast('Pacote reativado.'); }
    } catch (err) { console.error(err); alert('Erro: ' + (err.message || err)); }
  });
}

// ---------- HTML ----------
function chargeOf(ui, pack) { return ui.charges.find(c => c.package_id === pack.id && c.status !== 'cancelado') || null; }

function pageHtml(ui, nameOf, today) {
  // o cartão do pacote anterior mostra o próximo dentro dele; o anterior some quando o próximo já começou
  const visible = (p) => {
    const st = ui.state[p.id];
    if (st === 'encerrado') return false;
    if (st === 'concluido') { const s = ui.succ[p.id]; return !!s && s.purchased_on > today; }
    if (st === 'aguardando' && p.renews_id) { const prev = ui.packs.find(x => x.id === p.renews_id && !x.closed); return !(prev && visible(prev)); }
    return true;
  };
  const active = ui.packs.filter(visible).sort((a, b) => (C.URGENCY[ui.state[a.id]] - C.URGENCY[ui.state[b.id]]) || ((ui.proj[a.id].end || '9') .localeCompare(ui.proj[b.id].end || '9')));
  const history = ui.packs.filter(p => !visible(p) && !(ui.state[p.id] === 'aguardando')).sort((a, b) => b.purchased_on.localeCompare(a.purchased_on));
  const count = (...ss) => ui.packs.filter(p => ss.includes(ui.state[p.id])).length;
  const unpaid = ui.charges.filter(c => c.status === 'pendente' && c.due_date <= today).length;
  const below = ui.packs.filter(p => visible(p) && (p.price_per_class ?? 0) < C.PRICE_TARGET).length;
  const stat = (label, value, cls = '', sub = '') => `<div class="fn-stat ${cls}"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const list = ui.view === 'ativos' ? active : history;
  return `
    <div class="admin-header"><div class="admin-title">Pacotes de aulas</div><div class="ag-headbtns"><button class="admin-btn" data-pact="intro">📣 Apresentar o modelo</button><button class="admin-btn primary" data-pact="new">+ Pacote</button></div></div>
    <div class="fn-stats">${stat('Acabando / hoje', count('acabando', 'hoje'), count('acabando', 'hoje') ? 'bad' : '')}${stat('Para renovar', count('vencido'), count('vencido') ? 'bad' : '')}${stat('Pagamentos em aberto', unpaid, unpaid ? 'bad' : 'ok')}${stat('Abaixo da tabela', below, '', `meta ${F.brl(C.PRICE_TARGET)}/aula`)}</div>
    <div class="pc-tabs"><button class="pc-tab ${ui.view === 'ativos' ? 'active' : ''}" data-pv="ativos">Ativos (${active.length})</button><button class="pc-tab ${ui.view === 'historico' ? 'active' : ''}" data-pv="historico">Histórico (${history.length})</button></div>
    ${list.length ? list.map(p => packCard(p, ui, nameOf, today)).join('') : `<div class="admin-empty">${ui.view === 'ativos' ? 'Nenhum pacote ativo ainda. Crie o primeiro em “+ Pacote”.' : 'Sem pacotes no histórico.'}</div>`}
    <div class="pc-toast" id="pk-toast"></div>`;
}

function packCard(p, ui, nameOf, today) {
  const proj = ui.proj[p.id], st = ui.state[p.id], [label, cls] = C.STATE_UI[st];
  const ch = chargeOf(ui, p), succ = ui.succ[p.id], succCh = succ ? chargeOf(ui, succ) : null;
  const ppc = Number(p.price_per_class ?? p.price / p.total_classes);
  const pct = Math.min(100, Math.round(proj.real / Math.max(1, proj.N) * 100));
  const b = (act, text, c = '') => `<button class="ag-btn ${c}" data-pact="${act}" data-id="${p.id}">${text}</button>`;
  const chState = (c) => c ? F.chargeState(c, today) : null;
  const chBadge = (c, who) => { if (!c) return ''; const s = chState(c); return `<span class="pc-badge ${CH_CLS[s]}">${who}: ${c.status === 'pago' ? `pago ${F.shortDate(c.paid_on)}` : s === 'atrasado' ? `atrasado desde ${F.shortDate(c.due_date)}` : `vence ${F.shortDate(c.due_date)}`}</span>`; };
  const actions = [];
  const canMsg = !p.closed;
  if (canMsg) actions.push(b('report', '📋 Relatório'));
  if (canMsg && proj.rows.some(r => r.type === 'avisada')) actions.push(b('makeup', '🔄 Nova data'));
  if (canMsg && ['acabando', 'hoje', 'vencido'].includes(st)) actions.push(b('pre', '⏰ Avisar renovação'));
  if (canMsg && !succ && proj.complete) actions.push(b('renew', '↻ Renovar', 'ok'));
  if (canMsg && (st === 'vencido' || (succCh && chState(succCh) === 'atrasado'))) actions.push(b('late', '💬 Cobrar'));
  if (ch && ch.status === 'pendente') actions.push(`<button class="ag-btn ok" data-pact="pay" data-id="${ch.id}">✓ Recebi</button>`);
  if (ch && ch.status === 'pago') actions.push(`<button class="ag-btn" data-pact="undo-pay" data-id="${ch.id}">Desfazer pagamento</button>`);
  if (succCh && succCh.status === 'pendente') actions.push(`<button class="ag-btn ok" data-pact="pay" data-id="${succCh.id}">✓ Recebi o próximo</button>`);
  actions.push(p.closed ? b('reopen', 'Reativar') : b('close', 'Encerrar'));
  const fim = proj.end ? `${fmtDay(proj.end)}` : '—';
  const marks = proj.pendingMark.length ? `<div class="ag-note">⚠ Falta marcar na Agenda: ${proj.pendingMark.map(r => fmtDay(r.date)).join(', ')} (contei como feita por enquanto).</div>` : '';
  const repo = proj.allowance - proj.creditsLeft;
  const succLine = succ ? `<div class="ag-note">Próximo pacote: início ${fmtDay(succ.purchased_on)} · ${succ.total_classes} aulas · ${F.brl(succ.price)}${succCh ? ` · ${succCh.status === 'pago' ? `pago ${F.shortDate(succCh.paid_on)}` : `vence ${F.shortDate(succCh.due_date)}`}` : ''}</div>` : '';
  return `<div class="admin-card pk-card st-${st}">
    <div class="fn-row"><div><div class="admin-row-name">${esc(nameOf(p.client_id))}</div><div class="admin-row-sub">${p.total_classes} aulas · ${p.per_week || '?'}x/sem · ${F.brl(ppc)}/aula${ppc < C.PRICE_TARGET ? ` → meta ${F.brl(C.PRICE_TARGET)}` : ''}</div></div><div class="fn-value">${proj.real}<small> de ${proj.N}</small></div></div>
    <div class="fn-bar"><i style="width:${pct}%"></i></div>
    <div class="ag-badges"><span class="pc-badge ${cls}">${label}</span><span class="pc-badge muted">${proj.complete ? `termina ${fim}` : 'sem previsão'}</span><span class="pc-badge muted">reposições ${repo}/${proj.allowance}</span>${proj.semAviso + proj.perdidas ? `<span class="pc-badge down">${proj.semAviso + proj.perdidas} contada(s) sem reposição</span>` : ''}${chBadge(ch, 'Pacote')}${chBadge(succCh, 'Próximo')}</div>
    ${marks}${succLine}
    <div class="ag-actions">${actions.join('')}</div></div>`;
}
