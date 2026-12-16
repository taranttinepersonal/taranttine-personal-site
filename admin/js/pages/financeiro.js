import * as F from '../../../app/js/lib/finance.js';
import { waLink, hm, fmtDay } from '../../../app/js/lib/agenda.js';
import * as D from '../lib/financeData.js';

const MIGRATION_MSG = `<div class="admin-empty">Falta rodar a migração <b>0047</b> (financeiro) no Supabase (SQL Editor) pra liberar o Financeiro.</div>`;
const STATE_CLS = { pago: 'up', atrasado: 'down', hoje: 'warn', aberto: 'phase', cancelado: 'muted' };
const PACK_STATE = { ativo: ['Ativo', 'up'], acabando: ['Acabando', 'warn'], acabou: ['Aulas usadas', 'down'], vencido: ['Vencido', 'down'], encerrado: ['Encerrado', 'muted'] };

export async function renderFinanceiro(main) {
  main.closest('.admin-shell')?.classList.add('wide');
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  const ui = { view: 'mes', month: F.monthOf(D.todayIso()), filter: 'todos', clients: [], byId: {}, charges: [], plans: [], plansById: {}, packages: [], adjusts: [], events: [], usage: {}, settings: null };
  const nameOf = (id) => ui.byId[id]?.full_name || 'Aluno';

  async function load() {
    try {
      await D.generateMonth(ui.month);
      const [clients, charges, plans, packages, adjusts, settings] = await Promise.all([
        D.loadClients(), D.loadCharges(), D.loadPlans(), D.loadPackages(), D.loadAdjusts(), D.loadSettings(),
      ]);
      ui.clients = clients; ui.byId = Object.fromEntries(clients.map(c => [c.id, c]));
      ui.charges = charges; ui.plans = plans; ui.plansById = Object.fromEntries(plans.map(p => [p.id, p]));
      // pacotes do novo modelo (semana extra) ficam na aba Pacotes; aqui só os avulsos
      ui.packages = packages.filter(p => !p.cycle); ui.adjusts = adjusts; ui.settings = settings;
      ui.events = await D.loadPackageEvents(ui.packages);
      ui.usage = F.packageUsage(ui.packages, ui.events, adjusts);
      return true;
    } catch (e) {
      console.error(e);
      main.innerHTML = D.isMissingFinance(e) ? MIGRATION_MSG : `<div class="admin-empty">Erro ao carregar o financeiro.</div>`;
      return false;
    }
  }
  const paint = () => { const y = window.scrollY; main.innerHTML = pageHtml(ui, nameOf, D.todayIso()); window.scrollTo(0, y); };
  const refresh = async () => { if (await load()) paint(); };
  const toast = (t) => { const el = main.querySelector('#fn-toast'); if (!el) return; el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); };

  if (!(await load())) return;
  paint();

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
  // liga o botão salvar: fn devolve texto de erro (não fecha) ou a mensagem de sucesso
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
      } catch (e) { console.error(e); err('Erro: ' + (e.message || e)); }
    });
  }
  const clientOptions = (selected) => `<option value="">— escolha —</option>${ui.clients.filter(c => c.active || c.id === selected).map(c => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(c.full_name)}</option>`).join('')}`;
  const methodOptions = (selected = 'pix') => Object.entries(F.METHODS).map(([k, v]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${v}</option>`).join('');
  const monthOptions = (selected, back = 3, fwd = 3) => {
    const base = F.monthOf(D.todayIso());
    const list = Array.from({ length: back + fwd + 1 }, (_, i) => F.addMonths(base, i - back));
    if (!list.includes(selected)) list.unshift(selected);
    return list.map(m => `<option value="${m}" ${m === selected ? 'selected' : ''}>${F.monthLabel(m)}</option>`).join('');
  };

  // ---------- cobranças ----------
  function openPay(c) {
    openModal(`<div class="pc-sum-title">Registrar pagamento</div>
      <div class="admin-row-sub">${esc(nameOf(c.client_id))} · ${esc(c.description)}</div>
      <div class="ag-row3"><label>Valor recebido<input id="x-amount" inputmode="decimal" value="${String(Number(c.amount).toFixed(2)).replace('.', ',')}"></label><label>Data<input type="date" id="x-date" value="${D.todayIso()}"></label><label>Forma<select id="x-method">${methodOptions('pix')}</select></label></div>
      <div class="admin-row-sub">Em dinheiro, o valor sugerido já vem com ${F.CASH_DISCOUNT_PCT}% de desconto. Você pode corrigir.</div>
      ${actionsHtml('Confirmar pagamento')}`,
    (m, close) => {
      // trocar a forma sugere o valor (com desconto no dinheiro), a não ser que o valor tenha sido digitado
      let amountTouched = false;
      const fmt = (n) => String(Number(n).toFixed(2)).replace('.', ',');
      m.querySelector('#x-amount').addEventListener('input', () => { amountTouched = true; });
      m.querySelector('#x-method').addEventListener('change', () => {
        if (!amountTouched) m.querySelector('#x-amount').value = fmt(m.querySelector('#x-method').value === 'dinheiro' ? F.cashPrice(c.amount) : c.amount);
      });
      onSave(m, close, async (q) => {
      const amount = F.parseMoney(q('#x-amount').value);
      if (amount == null || amount <= 0) return { error: 'Informe o valor recebido.' };
      if (!q('#x-date').value) return { error: 'Informe a data.' };
      await D.markPaid(c.id, { paidOn: q('#x-date').value, method: q('#x-method').value, amount });
      return { ok: `Pagamento de ${nameOf(c.client_id).split(' ')[0]} registrado.` };
      });
    });
  }
  function openEditCharge(c) {
    openModal(`<div class="pc-sum-title">Editar cobrança</div><div class="admin-row-sub">${esc(nameOf(c.client_id))} · só esta cobrança muda</div>
      <label>Descrição<input id="x-desc" value="${esc(c.description)}"></label>
      <div class="ag-row3"><label>Valor<input id="x-amount" inputmode="decimal" value="${String(Number(c.amount).toFixed(2)).replace('.', ',')}"></label><label>Vencimento<input type="date" id="x-due" value="${c.due_date}"></label></div>
      <label>Observação<input id="x-note" value="${esc(c.note || '')}"></label>${actionsHtml()}`,
    (m, close) => onSave(m, close, async (q) => {
      const amount = F.parseMoney(q('#x-amount').value);
      if (amount == null) return { error: 'Valor inválido.' };
      if (!q('#x-due').value || !q('#x-desc').value.trim()) return { error: 'Preencha descrição e vencimento.' };
      await D.updateCharge(c.id, { description: q('#x-desc').value.trim(), amount, due_date: q('#x-due').value, note: q('#x-note').value.trim() || null, notified_at: null });
      return { ok: 'Cobrança atualizada.' };
    }));
  }
  function openNewCharge() {
    openModal(`<div class="pc-sum-title">Nova cobrança avulsa</div>
      <label>Aluno<select id="x-client">${clientOptions('')}</select></label>
      <label>Descrição<input id="x-desc" placeholder="Ex.: Aula avulsa, Avaliação física"></label>
      <div class="ag-row3"><label>Valor<input id="x-amount" inputmode="decimal" placeholder="0,00"></label><label>Vencimento<input type="date" id="x-due" value="${D.todayIso()}"></label></div>${actionsHtml('Criar cobrança')}`,
    (m, close) => onSave(m, close, async (q) => {
      const amount = F.parseMoney(q('#x-amount').value), due = q('#x-due').value;
      if (!q('#x-client').value) return { error: 'Escolha o aluno.' };
      if (!q('#x-desc').value.trim()) return { error: 'Escreva a descrição.' };
      if (amount == null || amount <= 0) return { error: 'Informe o valor.' };
      if (!due) return { error: 'Informe o vencimento.' };
      await D.createCharge({ client_id: q('#x-client').value, kind: 'avulso', description: q('#x-desc').value.trim(), competence: F.monthOf(due), due_date: due, amount });
      ui.month = F.monthOf(due);
      return { ok: 'Cobrança criada.' };
    }));
  }

  // ---------- planos ----------
  function openPlan(plan = null) {
    const cur = F.monthOf(D.todayIso());
    openModal(`<div class="pc-sum-title">${plan ? 'Editar plano' : 'Novo plano'}</div>
      <label>Aluno<select id="x-client" ${plan ? 'disabled' : ''}>${clientOptions(plan?.client_id || '')}</select></label>
      <div class="ag-row3"><label>Tipo<select id="x-tier">${Object.entries(F.TIERS).map(([k, v]) => `<option value="${k}" ${k === (plan?.tier || 'padrao') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Vezes por semana<select id="x-week">${[1, 2, 3, 4, 5].map(n => `<option ${n === (plan?.per_week || 2) ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <label>Nome do plano (aparece na cobrança)<input id="x-name" value="${esc(plan?.name || F.suggestName('padrao', 2))}"></label>
      <div class="ag-row3"><label>Mensalidade<input id="x-amount" inputmode="decimal" value="${String((plan ? Number(plan.amount) : F.suggestAmount('padrao', 2)).toFixed(2)).replace('.', ',')}"></label>
        <label>Vence todo dia<input type="number" id="x-day" min="1" max="31" value="${plan?.due_day || 5}"></label>
        <label>${plan ? 'Vale a partir de' : '1ª mensalidade'}<select id="x-month">${plan ? monthOptions(cur, 0, 3) : monthOptions(cur, 3, 3)}</select></label></div>
      <div class="admin-row-sub">${plan ? 'As mensalidades em aberto a partir desse mês são atualizadas. As já pagas não mudam.' : 'Sugestão: valor por aula × vezes na semana × 4. Pode editar.'}</div>
      ${actionsHtml(plan ? 'Salvar' : 'Criar plano')}`,
    (m, close) => {
      const q = (s) => m.querySelector(s);
      let nameTouched = !!plan, amountTouched = !!plan;
      q('#x-name').addEventListener('input', () => { nameTouched = true; });
      q('#x-amount').addEventListener('input', () => { amountTouched = true; });
      const suggest = () => {
        const tier = q('#x-tier').value, week = Number(q('#x-week').value);
        if (!nameTouched) q('#x-name').value = F.suggestName(tier, week);
        if (!amountTouched) { const v = F.suggestAmount(tier, week); q('#x-amount').value = v == null ? '' : v.toFixed(2).replace('.', ','); }
      };
      // ao trocar o tipo, volta a sugerir valor e nome
      q('#x-tier').addEventListener('change', () => { nameTouched = false; amountTouched = false; suggest(); });
      q('#x-week').addEventListener('change', suggest);
      onSave(m, close, async () => {
        const clientId = plan?.client_id || q('#x-client').value, amount = F.parseMoney(q('#x-amount').value), day = Number(q('#x-day').value), month = q('#x-month').value;
        if (!clientId) return { error: 'Escolha o aluno.' };
        if (!q('#x-name').value.trim()) return { error: 'Dê um nome ao plano.' };
        if (amount == null || amount <= 0) return { error: 'Informe a mensalidade.' };
        if (!(day >= 1 && day <= 31)) return { error: 'O dia do vencimento vai de 1 a 31.' };
        const fields = { name: q('#x-name').value.trim(), tier: q('#x-tier').value, per_week: Number(q('#x-week').value), amount, due_day: day };
        if (plan) {
          const n = await D.updatePlan(plan, fields, month, F.dueDate);
          return { ok: `Plano atualizado${n ? ` (${n} cobrança(s) em aberto ajustada(s))` : ''}.` };
        }
        if (ui.plans.some(p => p.client_id === clientId && !p.end_month) && !confirm(`${nameOf(clientId)} já tem um plano em vigor. Criar outro mesmo assim?`)) return { error: 'Edite ou encerre o plano atual.' };
        await D.createPlan({ client_id: clientId, ...fields, start_month: month });
        ui.month = month > F.addMonths(cur, 1) ? cur : month; ui.view = 'mes';
        return { ok: 'Plano criado. A cobrança do mês já aparece aqui.' };
      });
    });
  }
  function openEndPlan(plan) {
    const cur = F.monthOf(D.todayIso());
    openModal(`<div class="pc-sum-title">Encerrar plano</div><div class="admin-row-sub">${esc(nameOf(plan.client_id))} · ${esc(plan.name)}</div>
      <label>Último mês cobrado<select id="x-month">${monthOptions(cur, 3, 2)}</select></label>
      <div class="admin-row-sub">Cobranças em aberto depois desse mês são canceladas. Histórico e pagamentos ficam.</div>${actionsHtml('Encerrar')}`,
    (m, close) => onSave(m, close, async (q) => { const n = await D.endPlan(plan, q('#x-month').value); return { ok: `Plano encerrado${n ? ` (${n} cobrança(s) futura(s) cancelada(s))` : ''}.` }; }));
  }

  // ---------- pacotes ----------
  function openPackage() {
    openModal(`<div class="pc-sum-title">Novo pacote de aulas</div>
      <label>Aluno<select id="x-client">${clientOptions('')}</select></label>
      <div class="ag-row3"><label>Aulas<input type="number" id="x-total" min="1" max="500" value="10"></label><label>Valor do pacote<input id="x-amount" inputmode="decimal" placeholder="0,00"></label><label>Conta a partir de<input type="date" id="x-from" value="${D.todayIso()}"></label></div>
      <label>Nome do pacote<input id="x-name" value="Pacote 10 aulas"></label>
      <label>Validade (opcional)<input type="date" id="x-exp"></label>
      <label>O que desconta do pacote<select id="x-scope"><option value="todas">Todas as aulas do aluno</option><option value="avulsas">Só treinos avulsos (aluno que também tem plano)</option></select></label>
      <label class="pc-radio"><input type="checkbox" id="x-paid"> Já foi pago</label>
      <div class="ag-row3"><label><span id="x-ldate">Vencimento</span><input type="date" id="x-due" value="${D.todayIso()}"></label><label id="x-wmethod" style="display:none">Forma<select id="x-method">${methodOptions('pix')}</select></label></div>
      <div class="admin-row-sub">Desconta sozinho pela agenda quando você marca "Veio" ou "Faltou" (sem gerar reposição). Quem avisou não perde a aula.</div>${actionsHtml('Criar pacote')}`,
    (m, close) => {
      const q = (s) => m.querySelector(s);
      let nameTouched = false, scopeTouched = false;
      q('#x-name').addEventListener('input', () => { nameTouched = true; });
      q('#x-scope').addEventListener('change', () => { scopeTouched = true; });
      q('#x-total').addEventListener('input', () => { if (!nameTouched) q('#x-name').value = `Pacote ${q('#x-total').value} aulas`; });
      q('#x-client').addEventListener('change', () => { if (!scopeTouched) q('#x-scope').value = ui.plans.some(p => p.client_id === q('#x-client').value && !p.end_month) ? 'avulsas' : 'todas'; });
      q('#x-paid').addEventListener('change', () => { const on = q('#x-paid').checked; q('#x-wmethod').style.display = on ? '' : 'none'; q('#x-ldate').textContent = on ? 'Data do pagamento' : 'Vencimento'; });
      onSave(m, close, async () => {
        const clientId = q('#x-client').value, total = Number(q('#x-total').value), price = F.parseMoney(q('#x-amount').value), from = q('#x-from').value, due = q('#x-due').value, exp = q('#x-exp').value || null;
        if (!clientId) return { error: 'Escolha o aluno.' };
        if (!Number.isInteger(total) || total < 1 || total > 500) return { error: 'Informe quantas aulas tem o pacote.' };
        if (price == null) return { error: 'Informe o valor (use 0 se for cortesia).' };
        if (!from || !due) return { error: 'Informe as datas.' };
        if (exp && exp < from) return { error: 'A validade é anterior ao início.' };
        const name = q('#x-name').value.trim() || `Pacote ${total} aulas`;
        const paid = q('#x-paid').checked;
        const charge = price > 0 ? { kind: 'pacote', description: name, competence: F.monthOf(due), due_date: due, amount: price, ...(paid ? { status: 'pago', paid_on: due, paid_amount: price, method: q('#x-method').value } : {}) } : null;
        await D.createPackage({ client_id: clientId, name, total_classes: total, price, purchased_on: from, expires_on: exp, scope: q('#x-scope').value }, charge);
        return { ok: 'Pacote criado.' };
      });
    });
  }
  function openAdjust(p) {
    openModal(`<div class="pc-sum-title">Ajustar saldo</div><div class="admin-row-sub">${esc(nameOf(p.client_id))} · ${esc(p.name)}</div>
      <label>Ajuste<select id="x-delta"><option value="1">Descontar 1 aula (usou)</option><option value="-1">Devolver 1 aula</option></select></label>
      <div class="ag-row3"><label>Data<input type="date" id="x-date" value="${D.todayIso()}"></label></div>
      <label>Motivo<input id="x-note" placeholder="Ex.: aula dada fora da agenda"></label>${actionsHtml()}`,
    (m, close) => onSave(m, close, async (q) => {
      await D.addAdjust({ package_id: p.id, delta: Number(q('#x-delta').value), on_date: q('#x-date').value || D.todayIso(), note: q('#x-note').value.trim() || null });
      return { ok: 'Saldo ajustado.' };
    }));
  }
  function openUses(p) {
    const u = ui.usage[p.id];
    openModal(`<div class="pc-sum-title">Aulas do pacote</div><div class="admin-row-sub">${esc(nameOf(p.client_id))} · ${esc(p.name)}</div>
      <div class="fn-uses">${u.events.map(e => `<div class="ag-slot"><span>${fmtDay(e.on_date)} ${hm(e.start_time)}</span><span class="pc-badge ${e.status === 'feito' ? 'up' : 'down'}">${e.status === 'feito' ? 'Veio' : 'Faltou'}</span></div>`).join('') || '<div class="admin-row-sub">Nenhuma aula descontada pela agenda ainda.</div>'}
      ${u.adjusts.map(a => `<div class="ag-slot"><span>${fmtDay(a.on_date)} · ajuste ${a.delta > 0 ? '(descontou)' : '(devolveu)'}${a.note ? ` · ${esc(a.note)}` : ''}</span><button class="ag-btn" data-deladj="${a.id}">Remover</button></div>`).join('')}</div>
      <div class="pc-modal-actions"><button class="admin-btn" data-close>Fechar</button></div>`,
    (m, close) => m.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-deladj]'); if (!b) return;
      if (!confirm('Remover este ajuste?')) return;
      try { await D.removeAdjust(b.dataset.deladj); close(); await refresh(); toast('Ajuste removido.'); } catch (err) { console.error(err); alert('Erro: ' + (err.message || err)); }
    }));
  }

  // ---------- cliques ----------
  main.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-fv],[data-fnav],[data-ffilter],[data-fact]');
    if (!t) return;
    if (t.dataset.fv) { ui.view = t.dataset.fv; paint(); return; }
    if (t.dataset.fnav) { ui.month = t.dataset.fnav === 'today' ? F.monthOf(D.todayIso()) : F.addMonths(ui.month, Number(t.dataset.fnav)); await refresh(); return; }
    if (t.dataset.ffilter) { ui.filter = t.dataset.ffilter; paint(); return; }
    const act = t.dataset.fact, id = t.dataset.id;
    const c = ui.charges.find(x => x.id === id), plan = ui.plans.find(x => x.id === id), pack = ui.packages.find(x => x.id === id);
    try {
      if (act === 'new-charge') openNewCharge();
      else if (act === 'new-plan') openPlan();
      else if (act === 'new-pack') openPackage();
      else if (act === 'pay' && c) openPay(c);
      else if (act === 'edit' && c) openEditCharge(c);
      else if (act === 'reopen' && c) { if (confirm('Desfazer o pagamento? A cobrança volta a ficar em aberto.')) { await D.reopenCharge(c.id); await refresh(); toast('Pagamento desfeito.'); } }
      else if (act === 'cancel' && c) { if (confirm('Cancelar esta cobrança? Ela não é gerada de novo.')) { await D.updateCharge(c.id, { status: 'cancelado' }); await refresh(); toast('Cobrança cancelada.'); } }
      else if (act === 'restore' && c) { await D.reopenCharge(c.id); await refresh(); toast('Cobrança reativada.'); }
      else if (act === 'edit-plan' && plan) openPlan(plan);
      else if (act === 'end-plan' && plan) openEndPlan(plan);
      else if (act === 'adjust' && pack) openAdjust(pack);
      else if (act === 'uses' && pack) openUses(pack);
      else if (act === 'close-pack' && pack) { if (confirm('Encerrar este pacote? As aulas de hoje em diante deixam de ser descontadas dele.')) { await D.updatePackage(pack.id, { closed: true, expires_on: pack.expires_on && pack.expires_on < D.todayIso() ? pack.expires_on : D.todayIso() }); await refresh(); toast('Pacote encerrado.'); } }
      else if (act === 'save-pix') { await D.saveSettings({ pix_key: main.querySelector('#fn-pix').value.trim() || null, pix_name: main.querySelector('#fn-pixname').value.trim() || null }); await refresh(); toast('Chave Pix salva.'); }
    } catch (err) { console.error(err); alert('Erro: ' + (err.message || err)); }
  });
}

// ---------- HTML ----------

function pageHtml(ui, nameOf, today) {
  const tabs = [['mes', 'Mês'], ['planos', 'Planos'], ['pacotes', 'Pacotes'], ['relatorio', 'Relatório'], ['ajustes', 'Pix']];
  const views = { mes: monthHtml, planos: plansHtml, pacotes: packsHtml, relatorio: reportHtml, ajustes: settingsHtml };
  return `
    <div class="admin-header"><div class="admin-title">Financeiro</div><div class="ag-headbtns"><button class="admin-btn" data-fact="new-charge">+ Cobrança</button><button class="admin-btn" data-fact="new-pack">+ Pacote</button><button class="admin-btn primary" data-fact="new-plan">+ Plano</button></div></div>
    <div class="pc-tabs">${tabs.map(([k, l]) => `<button class="pc-tab ${ui.view === k ? 'active' : ''}" data-fv="${k}">${l}</button>`).join('')}</div>
    ${views[ui.view](ui, nameOf, today)}
    <div class="pc-toast" id="fn-toast"></div>`;
}
const navHtml = (ui) => `<div class="ag-nav"><button class="admin-btn" data-fnav="-1" aria-label="Mês anterior">‹</button><button class="admin-btn" data-fnav="today">Este mês</button><button class="admin-btn" data-fnav="1" aria-label="Próximo mês">›</button><div class="ag-nav-label">${F.monthLabel(ui.month)}</div></div>`;
const stat = (label, value, cls = '', sub = '') => `<div class="fn-stat ${cls}"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;

function chargeCard(c, ui, nameOf, today) {
  const st = F.chargeState(c, today);
  const b = (act, label, cls = '') => `<button class="ag-btn ${cls}" data-fact="${act}" data-id="${c.id}">${label}</button>`;
  const actions = [];
  if (c.status === 'pendente') {
    const client = ui.byId[c.client_id];
    actions.push(b('pay', '✓ Recebi', 'ok'), `<a class="ag-btn" target="_blank" rel="noopener" href="${waLink(client?.phone, F.waChargeMessage(c, client?.full_name || '', ui.settings, today))}">WhatsApp</a>`, b('edit', 'Editar'), b('cancel', 'Cancelar'));
  } else if (c.status === 'pago') actions.push(b('reopen', 'Desfazer pagamento'));
  else actions.push(b('restore', 'Reativar'));
  return `<div class="admin-card fn-charge st-${st}">
    <div class="fn-row"><div><div class="admin-row-name">${esc(nameOf(c.client_id))}</div><div class="admin-row-sub">${esc(c.description)}</div></div><div class="fn-value">${F.brl(c.status === 'pago' ? c.paid_amount ?? c.amount : c.amount)}</div></div>
    <div class="ag-badges"><span class="pc-badge ${STATE_CLS[st]}">${F.STATE_LABEL[st]}</span><span class="pc-badge muted">${c.status === 'pago' ? `pago em ${F.shortDate(c.paid_on)}${c.method ? ` · ${F.METHODS[c.method]}` : ''}` : `vence ${F.shortDate(c.due_date)}`}</span>${c.kind !== 'mensalidade' ? `<span class="pc-badge phase">${F.KIND_LABEL[c.kind]}</span>` : ''}</div>
    ${c.note ? `<div class="ag-note">${esc(c.note)}</div>` : ''}
    <div class="ag-actions">${actions.join('')}</div></div>`;
}

function monthHtml(ui, nameOf, today) {
  const s = F.monthSummary(ui.charges, ui.month, today);
  const inMonth = ui.charges.filter(c => c.competence === ui.month);
  const late = ui.charges.filter(c => c.competence !== ui.month && F.chargeState(c, today) === 'atrasado');
  const match = { todos: (c) => c.status !== 'cancelado', aberto: (c) => ['aberto', 'hoje'].includes(F.chargeState(c, today)), atrasado: (c) => F.chargeState(c, today) === 'atrasado', pago: (c) => c.status === 'pago', cancelado: (c) => c.status === 'cancelado' };
  const rank = { atrasado: 0, hoje: 1, aberto: 2, pago: 3, cancelado: 4 };
  const list = inMonth.filter(match[ui.filter]).sort((a, b) => rank[F.chargeState(a, today)] - rank[F.chargeState(b, today)] || a.due_date.localeCompare(b.due_date) || nameOf(a.client_id).localeCompare(nameOf(b.client_id)));
  const chips = [['todos', 'Todos'], ['aberto', 'A vencer'], ['atrasado', 'Atrasados'], ['pago', 'Pagos'], ['cancelado', 'Cancelados']];
  return `${navHtml(ui)}
    <div class="fn-stats">${stat('Previsto no mês', F.brl(s.expected), '', `${s.count} cobrança(s)`)}${stat('Recebido', F.brl(s.received), 'ok', `${s.paidCount} paga(s)`)}${stat('Em aberto', F.brl(s.open))}${stat('Atrasado (todos os meses)', F.brl(s.overdue), s.overdueCount ? 'bad' : '', `${s.overdueCount} cobrança(s)`)}</div>
    ${!ui.settings?.pix_key ? `<div class="pc-note warn">Cadastre sua <button class="pc-link" data-fv="ajustes">chave Pix</button> pra ela entrar nas mensagens de cobrança.</div>` : ''}
    ${late.length ? `<div class="fn-sub bad">Atrasados de outros meses</div><div class="ag-list">${late.map(c => chargeCard(c, ui, nameOf, today)).join('')}</div><div class="fn-sub">${F.monthLabel(ui.month)}</div>` : ''}
    <div class="fn-chips">${chips.map(([k, l]) => `<button class="fn-chip ${ui.filter === k ? 'active' : ''}" data-ffilter="${k}">${l}</button>`).join('')}</div>
    <div class="ag-list">${list.map(c => chargeCard(c, ui, nameOf, today)).join('') || `<div class="admin-empty">${inMonth.length ? 'Nada neste filtro.' : 'Nenhuma cobrança neste mês.<br>Cadastre os planos em <b>+ Plano</b> e as mensalidades aparecem sozinhas.'}</div>`}</div>`;
}

function plansHtml(ui, nameOf, today) {
  const cur = F.monthOf(today);
  const live = ui.plans.filter(p => !p.end_month || p.end_month >= cur).sort((a, b) => nameOf(a.client_id).localeCompare(nameOf(b.client_id)));
  const ended = ui.plans.filter(p => !live.includes(p));
  const total = live.filter(p => ui.byId[p.client_id]?.active !== false && p.start_month <= cur).reduce((t, p) => t + Number(p.amount), 0);
  const noPlan = ui.clients.filter(c => c.active && c.modalidade === 'presencial' && !live.some(p => p.client_id === c.id));
  return `<div class="fn-stats">${stat('Planos em vigor', String(live.length))}${stat('Mensalidades por mês', F.brl(total), 'ok')}</div>
    <div class="ag-list">${live.map(p => `<div class="admin-card fn-charge">
      <div class="fn-row"><div><div class="admin-row-name">${esc(nameOf(p.client_id))}</div><div class="admin-row-sub">${esc(p.name)}</div></div><div class="fn-value">${F.brl(p.amount)}</div></div>
      <div class="ag-badges"><span class="pc-badge ${p.tier === 'premium' ? 'warn' : 'phase'}">${F.TIERS[p.tier]}</span><span class="pc-badge muted">vence dia ${p.due_day}</span><span class="pc-badge muted">desde ${F.monthLabel(p.start_month)}</span>${p.end_month ? `<span class="pc-badge down">até ${F.monthLabel(p.end_month)}</span>` : ''}${ui.byId[p.client_id]?.active === false ? '<span class="pc-badge down">aluno inativo: não gera cobrança</span>' : ''}</div>
      <div class="ag-actions"><button class="ag-btn" data-fact="edit-plan" data-id="${p.id}">Editar</button>${p.end_month ? '' : `<button class="ag-btn" data-fact="end-plan" data-id="${p.id}">Encerrar</button>`}</div></div>`).join('') || '<div class="admin-empty">Nenhum plano ainda. Toque em <b>+ Plano</b>.</div>'}</div>
    ${noPlan.length ? `<details class="admin-card"><summary>Presenciais ativos sem plano (${noPlan.length})</summary><div class="admin-row-sub">${noPlan.map(c => esc(c.full_name)).join(' · ')}</div></details>` : ''}
    ${ended.length ? `<details class="admin-card"><summary>Planos encerrados (${ended.length})</summary>${ended.map(p => `<div class="admin-row-sub">${esc(nameOf(p.client_id))} · ${esc(p.name)} · ${F.brl(p.amount)} · até ${F.monthLabel(p.end_month)}</div>`).join('')}</details>` : ''}`;
}

function packsHtml(ui, nameOf, today) {
  const items = ui.packages.map(p => ({ p, s: F.packageState(p, ui.usage[p.id], today) }));
  const live = items.filter(x => ['ativo', 'acabando'].includes(x.s.status));
  const done = items.filter(x => !live.includes(x));
  const card = ({ p, s }) => {
    const [label, cls] = PACK_STATE[s.status];
    const charge = ui.charges.find(c => c.package_id === p.id && c.status !== 'cancelado');
    const st = charge ? F.chargeState(charge, today) : null;
    return `<div class="admin-card fn-charge">
      <div class="fn-row"><div><div class="admin-row-name">${esc(nameOf(p.client_id))}</div><div class="admin-row-sub">${esc(p.name)} · ${F.brl(p.price)}</div></div><div class="fn-value">${s.remaining}<small> restam</small></div></div>
      <div class="fn-bar" role="progressbar" aria-valuenow="${s.used}" aria-valuemin="0" aria-valuemax="${p.total_classes}"><i style="width:${Math.min(100, (s.used / p.total_classes) * 100)}%"></i></div>
      <div class="ag-badges"><span class="pc-badge ${cls}">${label}</span><span class="pc-badge muted">${s.used} de ${p.total_classes} usadas</span><span class="pc-badge muted">desde ${F.shortDate(p.purchased_on)}${p.expires_on ? ` · vale até ${F.shortDate(p.expires_on)}` : ''}</span>${st ? `<span class="pc-badge ${STATE_CLS[st]}">pagamento: ${F.STATE_LABEL[st]}</span>` : ''}${p.scope === 'avulsas' ? '<span class="pc-badge phase">só avulsas</span>' : ''}</div>
      <div class="ag-actions"><button class="ag-btn" data-fact="uses" data-id="${p.id}">Ver aulas</button><button class="ag-btn" data-fact="adjust" data-id="${p.id}">Ajustar saldo</button>${p.closed ? '' : `<button class="ag-btn" data-fact="close-pack" data-id="${p.id}">Encerrar</button>`}</div></div>`;
  };
  return `<div class="admin-row-sub">Descontam sozinhos pela agenda: <b>veio</b> ou <b>faltou sem reposição</b>.</div>
    <div class="ag-list">${live.map(card).join('') || '<div class="admin-empty">Nenhum pacote ativo. Toque em <b>+ Pacote</b>.</div>'}</div>
    ${done.length ? `<details class="admin-card"><summary>Finalizados (${done.length})</summary><div class="ag-list">${done.map(card).join('')}</div></details>` : ''}`;
}

function reportHtml(ui, nameOf, today) {
  const r = F.cashReport(ui.charges, ui.month, ui.plansById);
  const series = F.cashSeries(ui.charges, ui.month, 6);
  const max = Math.max(1, ...series.map(x => x.value));
  const s = F.monthSummary(ui.charges, ui.month, today);
  const late = ui.charges.filter(c => F.chargeState(c, today) === 'atrasado');
  const rows = (list) => list.map(x => `<div class="ag-slot"><span>${esc(x.label)}</span><b>${F.brl(x.value)}</b></div>`).join('') || '<div class="admin-row-sub">Nada recebido neste mês.</div>';
  return `${navHtml(ui)}
    <div class="fn-stats">${stat('Entrou no mês', F.brl(r.total), 'ok', `${r.count} pagamento(s)`)}${stat('Em aberto do mês', F.brl(s.open))}${stat('Atrasado (total)', F.brl(s.overdue), s.overdueCount ? 'bad' : '')}</div>
    <div class="admin-card"><div class="admin-row-name">Últimos 6 meses</div><div class="fn-series">${series.map(x => `<div class="fn-serie"><span>${F.monthLabel(x.month).slice(0, 3)}</span><div class="fn-bar"><i style="width:${(x.value / max) * 100}%"></i></div><b>${F.brl(x.value)}</b></div>`).join('')}</div></div>
    <div class="admin-card"><div class="admin-row-name">Por forma de pagamento</div>${rows(r.byMethod)}</div>
    <div class="admin-card"><div class="admin-row-name">Por tipo</div>${rows(r.byType)}</div>
    ${late.length ? `<div class="admin-card"><div class="admin-row-name">Em atraso</div>${late.map(c => `<div class="ag-slot"><span>${esc(nameOf(c.client_id))} · venceu ${F.shortDate(c.due_date)}</span><b>${F.brl(c.amount)}</b></div>`).join('')}</div>` : ''}
    <div class="admin-row-sub">"Entrou no mês" usa a data em que o pagamento foi feito.</div>`;
}

function settingsHtml(ui) {
  return `<div class="admin-card admin-form"><div class="admin-row-name">Chave Pix das cobranças</div>
    <label>Chave Pix<input id="fn-pix" value="${esc(ui.settings?.pix_key || '')}" placeholder="CPF, celular, e-mail ou chave aleatória"></label>
    <label>Nome que aparece no Pix (opcional)<input id="fn-pixname" value="${esc(ui.settings?.pix_name || '')}"></label>
    <button class="admin-btn primary" data-fact="save-pix">Salvar</button>
    <div class="admin-row-sub">Entra sozinha nas mensagens de cobrança do WhatsApp. O aviso de vencimento no celular chega por volta das 8h (ative o 🔔 do menu).</div></div>`;
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
