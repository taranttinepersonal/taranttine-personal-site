import * as F from '../../../app/js/lib/finance.js';
import * as X from '../../../app/js/lib/expenses.js';
import * as D from '../lib/expenseData.js';
import { loadCharges } from '../lib/financeData.js';

const MIGRATION_MSG = `<div class="admin-empty">Falta rodar a migração <b>0048</b> (despesas) no Supabase (SQL Editor) pra liberar as Despesas.</div>`;
const STATE_CLS = { pago: 'up', atrasado: 'down', hoje: 'warn', aberto: 'phase', cancelado: 'muted' };

export async function renderDespesas(main) {
  main.closest('.admin-shell')?.classList.add('wide');
  main.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  const ui = { view: 'mes', month: F.monthOf(D.todayIso()), scope: 'todos', filter: 'todos', items: [], recurring: [], charges: [] };

  async function load() {
    try {
      await D.generateMonth(ui.month);
      const [items, recurring] = await Promise.all([D.loadItems(), D.loadRecurring()]);
      ui.items = items; ui.recurring = recurring;
      // as receitas vêm do Financeiro; se ele ainda não existir, o resumo mostra só as despesas
      try { ui.charges = await loadCharges(); } catch (e) { console.error(e); ui.charges = []; }
      return true;
    } catch (e) {
      console.error(e);
      main.innerHTML = D.isMissingExpenses(e) ? MIGRATION_MSG : `<div class="admin-empty">Erro ao carregar as despesas.</div>`;
      return false;
    }
  }
  const paint = () => { const y = window.scrollY; main.innerHTML = pageHtml(ui, D.todayIso()); window.scrollTo(0, y); };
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
      } catch (e) { console.error(e); err('Erro: ' + (e.message || e)); }
    });
  }
  const money = (n) => String(Number(n).toFixed(2)).replace('.', ',');
  const methodOptions = (selected = 'pix') => Object.entries(F.METHODS).map(([k, v]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${v}</option>`).join('');
  const scopeOptions = (selected) => Object.entries(X.SCOPES).map(([k, v]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${v}</option>`).join('');
  const catOptions = (scope, selected) => X.CATS[scope].map(c => `<option ${c === selected ? 'selected' : ''}>${esc(c)}</option>`).join('');
  const monthOptions = (selected, back = 2, fwd = 3) => {
    const base = F.monthOf(D.todayIso());
    const list = Array.from({ length: back + fwd + 1 }, (_, i) => F.addMonths(base, i - back));
    if (!list.includes(selected)) list.unshift(selected);
    return list.map(m => `<option value="${m}" ${m === selected ? 'selected' : ''}>${F.monthLabel(m)}</option>`).join('');
  };
  const hints = `<datalist id="x-hints">${X.NAME_HINTS.map(h => `<option value="${esc(h)}">`).join('')}</datalist>`;
  // o campo de categoria acompanha o tipo (negócio/pessoal)
  const bindScope = (m, selectedCat) => {
    const q = (s) => m.querySelector(s);
    q('#x-scope').addEventListener('change', () => { q('#x-cat').innerHTML = catOptions(q('#x-scope').value, ''); });
    if (selectedCat && !X.CATS[q('#x-scope').value].includes(selectedCat)) q('#x-cat').insertAdjacentHTML('afterbegin', `<option selected>${esc(selectedCat)}</option>`);
  };
  const usdValue = (q) => { const v = q('#x-usd').value.trim(); return v ? F.parseMoney(v) : null; };

  // ---------- lançamentos ----------
  function openNew() {
    openModal(`<div class="pc-sum-title">Nova despesa</div>
      <label>O que foi<input id="x-name" list="x-hints" placeholder="Ex.: Supabase, Mercado, Tênis"></label>${hints}
      <div class="ag-row3"><label>Tipo<select id="x-scope">${scopeOptions('negocio')}</select></label><label>Categoria<select id="x-cat">${catOptions('negocio', '')}</select></label></div>
      <div class="ag-row3"><label>Valor (R$)<input id="x-amount" inputmode="decimal" placeholder="0,00"></label><label>Em dólar (opcional)<input id="x-usd" inputmode="decimal" placeholder="US$"></label><label><span id="x-ldate">Data do pagamento</span><input type="date" id="x-date" value="${D.todayIso()}"></label></div>
      <label class="pc-radio"><input type="checkbox" id="x-paid" checked> Já paguei</label>
      <div class="ag-row3"><label id="x-wmethod">Forma<select id="x-method">${methodOptions('cartao')}</select></label></div>
      <label>Observação (opcional)<input id="x-note"></label>${actionsHtml('Lançar despesa')}`,
    (m, close) => {
      const q = (s) => m.querySelector(s);
      bindScope(m);
      q('#x-paid').addEventListener('change', () => { const on = q('#x-paid').checked; q('#x-wmethod').style.display = on ? '' : 'none'; q('#x-ldate').textContent = on ? 'Data do pagamento' : 'Vencimento'; });
      onSave(m, close, async () => {
        const amount = F.parseMoney(q('#x-amount').value), usd = usdValue(q), date = q('#x-date').value, paid = q('#x-paid').checked;
        if (!q('#x-name').value.trim()) return { error: 'Escreva o que foi o gasto.' };
        if (amount == null || amount <= 0) return { error: 'Informe o valor em reais.' };
        if (q('#x-usd').value.trim() && usd == null) return { error: 'Valor em dólar inválido.' };
        if (!date) return { error: 'Informe a data.' };
        await D.createItem({
          name: q('#x-name').value.trim(), category: q('#x-cat').value, scope: q('#x-scope').value, amount, amount_usd: usd,
          competence: F.monthOf(date), due_date: date, note: q('#x-note').value.trim() || null,
          ...(paid ? { status: 'pago', paid_on: date, paid_amount: amount, method: q('#x-method').value } : {}),
        });
        ui.month = F.monthOf(date); ui.view = 'mes';
        return { ok: 'Despesa lançada.' };
      });
    });
  }
  function openPay(e) {
    openModal(`<div class="pc-sum-title">Registrar pagamento</div><div class="admin-row-sub">${esc(e.name)}</div>
      <div class="ag-row3"><label>Valor pago<input id="x-amount" inputmode="decimal" value="${money(e.amount)}"></label><label>Data<input type="date" id="x-date" value="${D.todayIso()}"></label><label>Forma<select id="x-method">${methodOptions('cartao')}</select></label></div>
      ${actionsHtml('Confirmar pagamento')}`,
    (m, close) => onSave(m, close, async (q) => {
      const amount = F.parseMoney(q('#x-amount').value);
      if (amount == null || amount <= 0) return { error: 'Informe o valor pago.' };
      if (!q('#x-date').value) return { error: 'Informe a data.' };
      await D.markPaid(e.id, { paidOn: q('#x-date').value, method: q('#x-method').value, amount });
      return { ok: `${e.name}: pagamento registrado.` };
    }));
  }
  function openEdit(e) {
    openModal(`<div class="pc-sum-title">Editar despesa</div><div class="admin-row-sub">${e.recurring_id ? 'Só este mês muda. Pra mudar as próximas, edite em Contas fixas.' : 'Lançamento avulso.'}</div>
      <label>O que foi<input id="x-name" list="x-hints" value="${esc(e.name)}"></label>${hints}
      <div class="ag-row3"><label>Tipo<select id="x-scope">${scopeOptions(e.scope)}</select></label><label>Categoria<select id="x-cat">${catOptions(e.scope, e.category)}</select></label></div>
      <div class="ag-row3"><label>Valor (R$)<input id="x-amount" inputmode="decimal" value="${money(e.amount)}"></label><label>Em dólar (opcional)<input id="x-usd" inputmode="decimal" value="${e.amount_usd != null ? money(e.amount_usd) : ''}"></label><label>Vencimento<input type="date" id="x-due" value="${e.due_date}"></label></div>
      <label>Observação<input id="x-note" value="${esc(e.note || '')}"></label>${actionsHtml()}`,
    (m, close) => {
      bindScope(m, e.category);
      onSave(m, close, async (q) => {
        const amount = F.parseMoney(q('#x-amount').value), usd = usdValue(q);
        if (!q('#x-name').value.trim()) return { error: 'Escreva o nome.' };
        if (amount == null) return { error: 'Valor inválido.' };
        if (q('#x-usd').value.trim() && usd == null) return { error: 'Valor em dólar inválido.' };
        if (!q('#x-due').value) return { error: 'Informe o vencimento.' };
        await D.updateItem(e.id, { name: q('#x-name').value.trim(), category: q('#x-cat').value, scope: q('#x-scope').value, amount, amount_usd: usd, due_date: q('#x-due').value, note: q('#x-note').value.trim() || null, notified_at: null });
        return { ok: 'Despesa atualizada.' };
      });
    });
  }

  // ---------- contas fixas ----------
  function openRecurring(rec = null) {
    const cur = F.monthOf(D.todayIso());
    openModal(`<div class="pc-sum-title">${rec ? 'Editar conta fixa' : 'Nova conta fixa'}</div>
      <label>Nome<input id="x-name" list="x-hints" value="${esc(rec?.name || '')}" placeholder="Ex.: Supabase, Internet, Aluguel do estúdio"></label>${hints}
      <div class="ag-row3"><label>Tipo<select id="x-scope">${scopeOptions(rec?.scope || 'negocio')}</select></label><label>Categoria<select id="x-cat">${catOptions(rec?.scope || 'negocio', rec?.category)}</select></label></div>
      <div class="ag-row3"><label>Valor por mês (R$)<input id="x-amount" inputmode="decimal" value="${rec ? money(rec.amount) : ''}" placeholder="0,00"></label><label>Em dólar (opcional)<input id="x-usd" inputmode="decimal" value="${rec?.amount_usd != null ? money(rec.amount_usd) : ''}" placeholder="US$"></label>
        <label>Vence todo dia<input type="number" id="x-day" min="1" max="31" value="${rec?.due_day || 5}"></label></div>
      <label>${rec ? 'Vale a partir de' : '1ª cobrança'}<select id="x-month">${rec ? monthOptions(cur, 0, 3) : monthOptions(cur, 2, 3)}</select></label>
      <div class="admin-row-sub">${rec ? 'Os lançamentos a pagar a partir desse mês são atualizados. Os já pagos não mudam.' : 'O lançamento de cada mês aparece sozinho. Se o valor mudar num mês (dólar, por exemplo), edite só aquele lançamento.'}</div>
      ${actionsHtml(rec ? 'Salvar' : 'Criar conta fixa')}`,
    (m, close) => {
      const q = (s) => m.querySelector(s);
      bindScope(m, rec?.category);
      onSave(m, close, async () => {
        const amount = F.parseMoney(q('#x-amount').value), usd = usdValue(q), day = Number(q('#x-day').value), month = q('#x-month').value;
        if (!q('#x-name').value.trim()) return { error: 'Dê um nome à conta.' };
        if (amount == null || amount <= 0) return { error: 'Informe o valor mensal.' };
        if (q('#x-usd').value.trim() && usd == null) return { error: 'Valor em dólar inválido.' };
        if (!(day >= 1 && day <= 31)) return { error: 'O dia do vencimento vai de 1 a 31.' };
        const fields = { name: q('#x-name').value.trim(), category: q('#x-cat').value, scope: q('#x-scope').value, amount, amount_usd: usd, due_day: day };
        if (rec) {
          const n = await D.updateRecurring(rec, fields, month, F.dueDate);
          return { ok: `Conta atualizada${n ? ` (${n} lançamento(s) a pagar ajustado(s))` : ''}.` };
        }
        await D.createRecurring({ ...fields, start_month: month });
        // gera desde o mês escolhido até o mês atual (os próximos meses são gerados quando chegam)
        for (let mm = month; mm <= cur; mm = F.addMonths(mm, 1)) await D.generateMonth(mm);
        ui.month = month > cur ? cur : month; ui.view = 'mes';
        return { ok: 'Conta fixa criada. O lançamento do mês já aparece aqui.' };
      });
    });
  }
  function openEnd(rec) {
    const cur = F.monthOf(D.todayIso());
    openModal(`<div class="pc-sum-title">Encerrar conta fixa</div><div class="admin-row-sub">${esc(rec.name)}</div>
      <label>Último mês cobrado<select id="x-month">${monthOptions(cur, 3, 2)}</select></label>
      <div class="admin-row-sub">Lançamentos a pagar depois desse mês são cancelados. Histórico e pagamentos ficam.</div>${actionsHtml('Encerrar')}`,
    (m, close) => onSave(m, close, async (q) => { const n = await D.endRecurring(rec, q('#x-month').value); return { ok: `Conta encerrada${n ? ` (${n} lançamento(s) futuro(s) cancelado(s))` : ''}.` }; }));
  }

  // ---------- cliques ----------
  main.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-xv],[data-xnav],[data-xfilter],[data-xscope],[data-xact]');
    if (!t) return;
    if (t.dataset.xv) { ui.view = t.dataset.xv; paint(); return; }
    if (t.dataset.xnav) { ui.month = t.dataset.xnav === 'today' ? F.monthOf(D.todayIso()) : F.addMonths(ui.month, Number(t.dataset.xnav)); await refresh(); return; }
    if (t.dataset.xfilter) { ui.filter = t.dataset.xfilter; paint(); return; }
    if (t.dataset.xscope) { ui.scope = t.dataset.xscope; paint(); return; }
    const act = t.dataset.xact, id = t.dataset.id;
    const e = ui.items.find(x => x.id === id), rec = ui.recurring.find(x => x.id === id);
    try {
      if (act === 'new') openNew();
      else if (act === 'new-rec') openRecurring();
      else if (act === 'pay' && e) openPay(e);
      else if (act === 'edit' && e) openEdit(e);
      else if (act === 'reopen' && e) { if (confirm('Desfazer o pagamento? A despesa volta a ficar a pagar.')) { await D.reopenItem(e.id); await refresh(); toast('Pagamento desfeito.'); } }
      else if (act === 'skip' && e) { if (confirm('Pular esta conta neste mês? Ela não é gerada de novo.')) { await D.updateItem(e.id, { status: 'cancelado' }); await refresh(); toast('Conta pulada neste mês.'); } }
      else if (act === 'restore' && e) { await D.reopenItem(e.id); await refresh(); toast('Conta reativada.'); }
      else if (act === 'delete' && e) { if (confirm(`Excluir "${e.name}"? Não dá pra desfazer.`)) { await D.deleteItem(e.id); await refresh(); toast('Despesa excluída.'); } }
      else if (act === 'edit-rec' && rec) openRecurring(rec);
      else if (act === 'end-rec' && rec) openEnd(rec);
    } catch (err) { console.error(err); alert('Erro: ' + (err.message || err)); }
  });
}

// ---------- HTML ----------

function pageHtml(ui, today) {
  const tabs = [['mes', 'Mês'], ['fixas', 'Contas fixas'], ['resumo', 'Resumo']];
  const views = { mes: monthHtml, fixas: fixedHtml, resumo: resumoHtml };
  return `
    <div class="admin-header"><div class="admin-title">Despesas</div><div class="ag-headbtns"><button class="admin-btn" data-xact="new-rec">+ Conta fixa</button><button class="admin-btn primary" data-xact="new">+ Despesa</button></div></div>
    <div class="pc-tabs">${tabs.map(([k, l]) => `<button class="pc-tab ${ui.view === k ? 'active' : ''}" data-xv="${k}">${l}</button>`).join('')}</div>
    ${views[ui.view](ui, today)}
    <div class="pc-toast" id="fn-toast"></div>`;
}
const navHtml = (ui) => `<div class="ag-nav"><button class="admin-btn" data-xnav="-1" aria-label="Mês anterior">‹</button><button class="admin-btn" data-xnav="today">Este mês</button><button class="admin-btn" data-xnav="1" aria-label="Próximo mês">›</button><div class="ag-nav-label">${F.monthLabel(ui.month)}</div></div>`;
const stat = (label, value, cls = '', sub = '') => `<div class="fn-stat ${cls}"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
const usd = (n) => `US$ ${Number(n).toFixed(2).replace('.', ',')}`;
const scopeChips = (ui) => `<div class="fn-chips">${[['todos', 'Tudo'], ['negocio', 'Negócio'], ['pessoal', 'Pessoal']].map(([k, l]) => `<button class="fn-chip ${ui.scope === k ? 'active' : ''}" data-xscope="${k}">${l}</button>`).join('')}</div>`;

function itemCard(e, today) {
  const st = X.expState(e, today);
  const b = (act, label, cls = '') => `<button class="ag-btn ${cls}" data-xact="${act}" data-id="${e.id}">${label}</button>`;
  const actions = [];
  if (e.status === 'pendente') actions.push(b('pay', '✓ Paguei', 'ok'), b('edit', 'Editar'), e.recurring_id ? b('skip', 'Pular mês') : b('delete', 'Excluir'));
  else if (e.status === 'pago') actions.push(b('reopen', 'Desfazer pagamento'), ...(e.recurring_id ? [] : [b('delete', 'Excluir')]));
  else actions.push(b('restore', 'Reativar'));
  const val = e.status === 'pago' ? e.paid_amount ?? e.amount : e.amount;
  return `<div class="admin-card fn-charge st-${st}">
    <div class="fn-row"><div><div class="admin-row-name">${esc(e.name)}</div><div class="admin-row-sub">${esc(e.category)}</div></div><div class="fn-value">${F.brl(val)}${e.amount_usd != null ? `<br><small>${usd(e.amount_usd)}</small>` : ''}</div></div>
    <div class="ag-badges"><span class="pc-badge ${STATE_CLS[st]}">${X.EXP_STATE_LABEL[st]}</span><span class="pc-badge muted">${e.status === 'pago' ? `pago em ${F.shortDate(e.paid_on)}${e.method ? ` · ${F.METHODS[e.method]}` : ''}` : `vence ${F.shortDate(e.due_date)}`}</span><span class="pc-badge ${e.scope === 'negocio' ? 'phase' : 'warn'}">${X.SCOPES[e.scope]}</span>${e.recurring_id ? '<span class="pc-badge muted">conta fixa</span>' : ''}</div>
    ${e.note ? `<div class="ag-note">${esc(e.note)}</div>` : ''}
    <div class="ag-actions">${actions.join('')}</div></div>`;
}

function monthHtml(ui, today) {
  const s = X.monthExpenses(ui.items, ui.month, today, ui.scope);
  const inMonth = ui.items.filter(e => e.competence === ui.month && (ui.scope === 'todos' || e.scope === ui.scope));
  const late = ui.items.filter(e => e.competence !== ui.month && (ui.scope === 'todos' || e.scope === ui.scope) && X.expState(e, today) === 'atrasado');
  const match = { todos: (e) => e.status !== 'cancelado', aberto: (e) => ['aberto', 'hoje'].includes(X.expState(e, today)), atrasado: (e) => X.expState(e, today) === 'atrasado', pago: (e) => e.status === 'pago', cancelado: (e) => e.status === 'cancelado' };
  const rank = { atrasado: 0, hoje: 1, aberto: 2, pago: 3, cancelado: 4 };
  const list = inMonth.filter(match[ui.filter]).sort((a, b) => rank[X.expState(a, today)] - rank[X.expState(b, today)] || a.due_date.localeCompare(b.due_date) || a.name.localeCompare(b.name));
  const chips = [['todos', 'Todas'], ['aberto', 'A pagar'], ['atrasado', 'Atrasadas'], ['pago', 'Pagas'], ['cancelado', 'Puladas']];
  return `${navHtml(ui)}
    <div class="fn-stats">${stat('Total do mês', F.brl(s.total), '', s.usd ? `${s.count} gasto(s) · inclui ${usd(s.usd)}` : `${s.count} gasto(s)`)}${stat('Pago', F.brl(s.paid), 'ok', `${s.paidCount} paga(s)`)}${stat('A pagar', F.brl(s.open), '', `${s.openCount} conta(s)`)}${stat('Atrasado (todos os meses)', F.brl(s.overdue), s.overdueCount ? 'bad' : '', `${s.overdueCount} conta(s)`)}</div>
    ${scopeChips(ui)}
    ${late.length ? `<div class="fn-sub bad">Atrasadas de outros meses</div><div class="ag-list">${late.map(e => itemCard(e, today)).join('')}</div><div class="fn-sub">${F.monthLabel(ui.month)}</div>` : ''}
    <div class="fn-chips">${chips.map(([k, l]) => `<button class="fn-chip ${ui.filter === k ? 'active' : ''}" data-xfilter="${k}">${l}</button>`).join('')}</div>
    <div class="ag-list">${list.map(e => itemCard(e, today)).join('') || `<div class="admin-empty">${inMonth.length ? 'Nada neste filtro.' : 'Nenhuma despesa neste mês.<br>Cadastre o que se repete em <b>+ Conta fixa</b> e o que for avulso em <b>+ Despesa</b>.'}</div>`}</div>`;
}

function fixedHtml(ui, today) {
  const cur = F.monthOf(today);
  const live = ui.recurring.filter(r => !r.end_month || r.end_month >= cur).sort((a, b) => a.scope.localeCompare(b.scope) || a.name.localeCompare(b.name));
  const ended = ui.recurring.filter(r => !live.includes(r));
  const total = (scope) => live.filter(r => r.scope === scope && r.start_month <= cur).reduce((t, r) => t + Number(r.amount), 0);
  return `<div class="fn-stats">${stat('Contas fixas', String(live.length))}${stat('Fixo do negócio', F.brl(total('negocio')), '', 'por mês')}${stat('Fixo pessoal', F.brl(total('pessoal')), '', 'por mês')}</div>
    <div class="ag-list">${live.map(r => `<div class="admin-card fn-charge">
      <div class="fn-row"><div><div class="admin-row-name">${esc(r.name)}</div><div class="admin-row-sub">${esc(r.category)}</div></div><div class="fn-value">${F.brl(r.amount)}${r.amount_usd != null ? `<br><small>${usd(r.amount_usd)}</small>` : ''}</div></div>
      <div class="ag-badges"><span class="pc-badge ${r.scope === 'negocio' ? 'phase' : 'warn'}">${X.SCOPES[r.scope]}</span><span class="pc-badge muted">vence dia ${r.due_day}</span><span class="pc-badge muted">desde ${F.monthLabel(r.start_month)}</span>${r.end_month ? `<span class="pc-badge down">até ${F.monthLabel(r.end_month)}</span>` : ''}</div>
      <div class="ag-actions"><button class="ag-btn" data-xact="edit-rec" data-id="${r.id}">Editar</button>${r.end_month ? '' : `<button class="ag-btn" data-xact="end-rec" data-id="${r.id}">Encerrar</button>`}</div></div>`).join('') || '<div class="admin-empty">Nenhuma conta fixa ainda. Toque em <b>+ Conta fixa</b>.</div>'}</div>
    ${ended.length ? `<details class="admin-card"><summary>Contas encerradas (${ended.length})</summary>${ended.map(r => `<div class="admin-row-sub">${esc(r.name)} · ${F.brl(r.amount)} · até ${F.monthLabel(r.end_month)}</div>`).join('')}</details>` : ''}`;
}

function resumoHtml(ui, today) {
  const r = X.monthResult(ui.charges, ui.items, ui.month, today);
  const series = X.resultSeries(ui.charges, ui.items, ui.month, today, 6);
  const max = Math.max(1, ...series.flatMap(x => [x.entrou, x.negocio + x.pessoal]));
  const cats = X.byCategory(ui.items, ui.month, ui.scope);
  const catMax = Math.max(1, ...cats.map(c => c.value));
  // subtração mostra o valor positivo em vermelho (o sinal já está no rótulo); resultado negativo também fica vermelho
  const line = (label, v, { strong = false, minus = false } = {}) => `<div class="ag-slot"><span>${strong ? `<b>${label}</b>` : label}</span><b class="${minus || v < 0 ? 'fn-neg' : ''}">${F.brl(v)}</b></div>`;
  return `${navHtml(ui)}
    <div class="fn-stats">${stat('Entrou', F.brl(r.entrou), 'ok', 'recebido no Financeiro')}${stat('Despesas do negócio', F.brl(r.negocio))}${stat('Lucro do negócio', F.brl(r.lucro), r.lucro < 0 ? 'bad' : 'ok')}${stat('Sobra do mês', F.brl(r.sobra), r.sobra < 0 ? 'bad' : '', 'depois dos gastos pessoais')}</div>
    <div class="admin-card"><div class="admin-row-name">Conta do mês</div>
      ${line('Entrou (alunos)', r.entrou)}${line('− Despesas do negócio', r.negocio, { minus: true })}${line('= Lucro do negócio', r.lucro, { strong: true })}${line('− Despesas pessoais', r.pessoal, { minus: true })}${line('= Sobra do mês', r.sobra, { strong: true })}
      <div class="admin-row-sub">Despesas do mês = pagas (${F.brl(r.pago)}) + a pagar (${F.brl(r.aPagar)}), então a conta já considera o que ainda vai sair. "Entrou" usa a data em que o aluno pagou.</div></div>
    <div class="admin-card"><div class="admin-row-name">Gastos por categoria</div>${scopeChips(ui)}
      <div class="fn-series">${cats.map(c => `<div class="fn-cat"><span>${esc(c.label)}</span><div class="fn-bar"><i style="width:${(c.value / catMax) * 100}%"></i></div><b>${F.brl(c.value)}</b></div>`).join('') || '<div class="admin-row-sub">Nenhum gasto neste mês.</div>'}</div></div>
    <div class="admin-card"><div class="admin-row-name">Últimos 6 meses</div>
      <div class="fn-legend"><span class="in">Entrou</span><span class="out">Despesas</span></div>
      <div class="fn-series">${series.map(x => { const out = x.negocio + x.pessoal; return `<div class="fn-serie2"><span>${F.monthLabel(x.month).slice(0, 3)}</span><div class="fn-pair"><div class="fn-bar"><i style="width:${(x.entrou / max) * 100}%"></i></div><div class="fn-bar neg"><i style="width:${(out / max) * 100}%"></i></div></div><b class="${x.sobra < 0 ? 'fn-neg' : ''}">${F.brl(x.sobra)}</b></div>`; }).join('')}</div>
      <div class="admin-row-sub">O número da direita é a sobra do mês (entrou − todas as despesas).</div></div>`;
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
