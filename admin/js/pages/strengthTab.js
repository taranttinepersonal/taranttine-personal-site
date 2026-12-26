// Aba "Força" da avaliação: sem aparelho (carga, repetições ou segundos) ou com dinamômetro (digitado ou lido do sensor).
// Contas em app/js/lib/strength.js; conexão em admin/js/lib/forceSensor.js; aqui só tela e gravação.
import * as ST from '../../../app/js/lib/strength.js';
import * as D from '../lib/strengthData.js';
import * as FS from '../lib/forceSensor.js';
import { openMeasure } from '../lib/strengthMeasure.js';
import { buildTrendChart } from '../../../app/js/lib/chart.js';

const MIGRATION_MSG = `<div class="admin-empty">Falta rodar a migração <b>0060</b> (teste de força) no Supabase (SQL Editor) pra liberar esta aba.</div>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const { fmt } = ST;
const signed = (n) => `${n > 0 ? '+' : ''}${fmt(n, 0)}%`;
const num = (v) => { const n = Number(String(v ?? '').trim().replace(',', '.')); return v !== '' && Number.isFinite(n) && n >= 0 ? n : null; };

export async function mountStrengthTab(root, { clientId, clientName, age, sexo, weightKg }) {
  root.innerHTML = `<div class="admin-empty">Carregando...</div>`;
  let history = [];
  try { history = await D.loadHistory(clientId); }
  catch (e) { console.error(e); root.innerHTML = D.isMissingStrength(e) ? MIGRATION_MSG : `<div class="admin-empty">Erro ao carregar o teste de força.</div>`; return; }

  // tests: {key: {name?, l, r, b, angle, arm, pain, curve}}. sim: algum valor veio do sensor simulado (não pode ser salvo)
  const state = { mode: 'livre', tests: {}, sim: false, device: null };
  let clock = null; // cronômetro em uso: {key, side, start, limit, timer}
  const env = FS.environment();
  const q = (s) => root.querySelector(s);
  const weight = () => num(q('#st-weight').value);
  const dateNow = () => q('#st-date').value || today();
  const msg = (t, err = false) => { const m = q('#st-msg'); m.textContent = t; m.className = 'admin-msg' + (err ? ' error' : ''); };

  root.innerHTML = `
    <div class="admin-card admin-form">
      <div class="st-modes" role="radiogroup" aria-label="Como vai medir">
        <label class="st-mode"><input type="radio" name="st-mode" value="livre" checked><span><b>Sem aparelho</b><small>máquina, halter, corpo, cronômetro</small></span></label>
        <label class="st-mode"><input type="radio" name="st-mode" value="dina"><span><b>Dinamômetro</b><small>digitado ou por Bluetooth</small></span></label>
      </div>
      <div class="admin-row-sub" data-only="livre">Compare os dois lados com o que a academia já tem. Serve para <b>comparar o aluno com ele mesmo</b>. Não prevê lesão e não é diagnóstico.</div>
      <div class="admin-row-sub" data-only="dina">Força máxima com o membro parado (isométrica), em kgf. Vale a melhor de até 3 tentativas. Serve para <b>comparar o aluno com ele mesmo</b>. Não prevê lesão e não é diagnóstico.</div>
      <details class="ft-how" data-only="livre"><summary>Antes de testar: 6 cuidados</summary>
        <ul class="ft-crit">
          <li>Dor que desce pela perna, dor em repouso ou cirurgia recente: só teste com liberação médica.</li>
          <li>Aqueça e faça uma série leve de cada lado antes de valer.</li>
          <li>Use a mesma carga nos dois lados. Escolha uma que dê de 6 a ${ST.GOOD_REPS} repetições.</li>
          <li>Não precisa chegar ao limite: pare com 2 repetições sobrando e marque isso no teste.</li>
          <li>Pare quando a técnica falhar ou aparecer dor. Repetição torta não conta.</li>
          <li>Descanse 2 minutos entre os lados e repita a mesma máquina, regulagem e ritmo no próximo teste.</li>
        </ul></details>
      <details class="ft-how" data-only="dina"><summary>Antes de testar: 6 cuidados</summary>
        <ul class="ft-crit">
          <li>Dor que desce pela perna, dor em repouso, cirurgia recente ou pressão descontrolada: não faça força máxima sem liberação médica.</li>
          <li>Aqueça e faça 2 tentativas leves antes de valer.</li>
          <li>Peça 3 a 5 segundos de força, subindo rápido e sem tranco. Descanse 1 minuto entre as tentativas.</li>
          <li>A fita e o sensor ficam em linha reta com o movimento. Torto, o número sai menor.</li>
          <li>Anote o ângulo e a distância da fita. Sem repetir a mesma montagem, a comparação não vale.</li>
          <li>Confira o ponto de fixação e a carga máxima do sensor antes de cada aluno.</li>
        </ul></details>
      <div class="field-row"><div><label>Data da avaliação</label><input type="date" id="st-date" value="${today()}"></div><div><label>Peso no dia (kg)</label><input id="st-weight" inputmode="decimal" value="${weightKg ?? ''}" placeholder="Ex.: 72,5"></div></div>
    </div>
    <div class="admin-card" id="st-sensor" data-only="dina"></div>
    <div class="admin-card">
      <div class="admin-row-name">O que vai testar</div>
      <div id="st-picker"></div>
      <div class="st-custom"><input id="st-custom" maxlength="40" placeholder="Outro teste" aria-label="Nome de outro teste"><select id="st-custom-unit" data-only="livre" aria-label="Como medir"><option value="load">carga</option><option value="reps">repetições</option><option value="sec">segundos</option></select><button class="ag-btn" id="st-add-custom">+ Adicionar</button></div>
    </div>
    <div id="st-tests"></div>
    <div id="st-summary"></div>
    <div class="admin-card admin-form">
      <label>Contexto da avaliação</label><input id="st-ctx" placeholder="Ex.: dormiu 5h, treinou perna ontem">
      <label>Observação geral</label><textarea id="st-note" rows="2" placeholder="Montagem, dor, queixa do aluno..."></textarea>
    </div>
    <div class="ag-actions ft-actions"><button class="admin-btn primary" id="st-save">Salvar avaliação</button></div>
    <div class="admin-msg" id="st-msg"></div>
    <div class="admin-section-title">Evolução</div><div id="st-evo"></div>
    <div class="admin-section-title">Histórico</div><div id="st-history"></div>`;

  // ---- sensor ----
  function renderSensor() {
    const s = FS.getSensor(), box = q('#st-sensor');
    if (!box) return;
    if (s) {
      s.onChange = () => { if (root.isConnected) { renderSensor(); syncMeasureButtons(); } };
      box.innerHTML = `<div class="ft-head"><div><div class="admin-row-name">${s.simulated ? '🧪' : '🟢'} ${esc(s.name)} conectado</div><div class="admin-row-sub">${s.simulated ? 'Números inventados, só para treinar o uso da tela. Não dá para salvar.' : `Toque em "Medir" em cada lado.${s.battery ? ` Bateria: ${fmt(s.battery)} V.` : ''}${s.lowBattery ? ' <b>Bateria fraca: carregue antes de continuar.</b>' : ''}`}</div></div><button class="ag-btn" data-sensor="off">Desconectar</button></div>`;
      return;
    }
    const help = env.supported
      ? 'Ligue o sensor no botão dele e toque em Conectar. Compatível com Tindeq Progressor.'
      : env.ios
        ? 'O Safari do iPhone e do iPad não conecta em sensor Bluetooth. Abra este painel no navegador gratuito <b>Bluefy</b>, ou meça no app do fabricante e digite o valor aqui.'
        : 'Este navegador não conecta em sensor Bluetooth. Abra o painel no <b>Chrome</b> ou no <b>Edge</b>, ou digite os valores.';
    box.innerHTML = `<div class="admin-row-name">Sensor de força <span class="pc-badge muted">opcional</span></div><div class="admin-row-sub">${help}</div>
      <div class="ag-actions">${env.supported ? '<button class="ag-btn ok" data-sensor="on">Conectar sensor</button>' : ''}${!env.supported && env.ios ? `<a class="ag-btn" href="${FS.BLUEFY_URL}" target="_blank" rel="noopener">Baixar o Bluefy</a>` : ''}${env.supported ? '' : '<button class="ag-btn" data-sensor="copy">Copiar endereço desta tela</button>'}<button class="ag-btn" data-sensor="sim">Testar com sensor simulado</button></div><div class="admin-msg" id="st-sensor-msg"></div>`;
  }
  const sensorMsg = (t, err) => { const m = q('#st-sensor-msg'); if (m) { m.textContent = t; m.className = 'admin-msg' + (err ? ' error' : ''); } };
  q('#st-sensor').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sensor]'); if (!b) return;
    const act = b.dataset.sensor;
    if (act === 'on') {
      b.disabled = true; sensorMsg('Procurando o sensor...');
      try { await FS.connectSensor(); renderSensor(); } catch (err) { console.error(err); sensorMsg(FS.connectError(err), true); b.disabled = false; }
    } else if (act === 'sim') { FS.connectSimulated(); renderSensor(); }
    else if (act === 'off') { FS.disconnectSensor(); renderSensor(); }
    else if (act === 'copy') { try { await navigator.clipboard.writeText(location.href); sensorMsg('✅ Endereço copiado. Cole no outro navegador e entre com o seu e-mail.'); } catch { sensorMsg(location.href); } }
    syncMeasureButtons();
  });

  // ---- escolha dos testes ----
  function renderPicker() {
    const chip = (t) => `<label class="ft-chk"><input type="checkbox" data-pick="${t.key}" ${state.tests[t.key] ? 'checked' : ''}><span>${esc(t.label)}</span></label>`;
    const free = state.mode === 'livre', list = free ? ST.FREE_TESTS : ST.TESTS;
    root.querySelectorAll('[data-only]').forEach(el => { el.hidden = el.dataset.only !== state.mode; });
    q('#st-picker').innerHTML = Object.entries(free ? ST.FREE_GROUPS : ST.GROUPS).map(([g, name]) => `<div class="ft-side" style="margin-top:8px;">${name}</div><div class="ft-chks">${list.filter(t => t.group === g).map(chip).join('')}</div>`).join('');
  }
  // começa com a montagem usada da última vez, para a comparação valer
  function addTest(key, name) {
    if (state.tests[key]) return;
    const last = history.find(h => h.results?.tests?.[key])?.results.tests[key], info = ST.testInfo(key, { name });
    state.tests[key] = { ...(name ? { name } : {}), pain: false, ...(info.unit === 'kgf' ? { angle: last?.angle ?? info.angle ?? null, arm: last?.arm ?? null } : { setup: last?.setup || '' }), ...(info.unit === 'load' ? { rir: 2, sets: {} } : {}) };
    for (const s of ST.sidesOf(info)) state.tests[key][s] = [];
  }
  const hasValues = (r) => ['l', 'r', 'b'].some(s => r[s]?.some(v => v));
  function removeTest(key) {
    if (hasValues(state.tests[key]) && !confirm('Tirar este teste e os valores digitados?')) return false;
    delete state.tests[key]; return true;
  }
  q('#st-picker').addEventListener('change', (e) => {
    const key = e.target.dataset.pick; if (!key) return;
    if (e.target.checked) addTest(key); else if (!removeTest(key)) { e.target.checked = true; return; }
    renderTests();
  });
  root.querySelector('.st-modes').addEventListener('change', (e) => { state.mode = e.target.value; renderPicker(); });
  function addCustom() {
    const input = q('#st-custom'), name = input.value.trim(), key = ST.customKey(name, state.mode === 'livre' ? q('#st-custom-unit').value : 'kgf');
    if (!key) { input.focus(); return; }
    addTest(key, name); input.value = ''; renderTests();
  }
  q('#st-add-custom').addEventListener('click', addCustom);
  q('#st-custom').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } });

  // ---- cartões ----
  function freeSide(key, info, r, s) {
    const at = `data-key="${esc(key)}" data-side="${s}"`, say = `${esc(info.label)}, ${ST.SIDE_LABEL[s].toLowerCase()}`;
    const box = (part, value, label, unit) => `<label class="st-num"><input class="st-try" inputmode="${part === 'kg' ? 'decimal' : 'numeric'}" ${at} data-part="${part}" value="${value ? fmt(value) : ''}" aria-label="${say}, ${label}"><small>${unit}</small></label>`;
    const fields = info.unit === 'load' ? box('kg', r.sets?.[s]?.kg, 'carga em kg', 'kg') + box('reps', r.sets?.[s]?.reps, 'repetições', 'reps') : box('val', r[s]?.[0], info.unit === 'sec' ? 'segundos' : 'repetições', ST.UNITS[info.unit].short);
    return `<div class="st-side"><div class="ft-side">${info.bilateral ? ST.SIDE_LABEL[s] : 'Resultado'}</div><div class="st-free">${fields}</div>${info.unit === 'sec' || info.timer ? `<button class="ag-btn ok st-clock" data-clock ${at}>${clockLabel(info)}</button>` : ''}</div>`;
  }
  const clockLabel = (info) => (info.timer ? `▶ Contar ${info.timer} s` : '▶ Cronometrar');
  function sideBox(key, info, r, s) {
    return `<div class="st-side"><div class="ft-side">${ST.SIDE_LABEL[s]}</div>
      <div class="st-tries">${Array.from({ length: ST.MAX_ATTEMPTS }, (_, i) => `<input class="st-try" inputmode="decimal" data-key="${esc(key)}" data-side="${s}" data-i="${i}" value="${r[s]?.[i] ? fmt(r[s][i]) : ''}" placeholder="${i + 1}ª" aria-label="${esc(info.label)}, ${ST.SIDE_LABEL[s].toLowerCase()}, tentativa ${i + 1}, em kgf">`).join('')}</div>
      <button class="ag-btn ok st-measure" data-measure="${esc(key)}" data-side="${s}">● Medir</button></div>`;
  }
  function testCard(key) {
    const r = state.tests[key], info = ST.testInfo(key, r), free = info.unit !== 'kgf';
    return `<div class="admin-card ft-test" data-test="${esc(key)}">
      <div class="ft-head"><div class="admin-row-name">${esc(info.label)}</div><button class="ag-btn" data-remove="${esc(key)}" aria-label="Tirar ${esc(info.label)}">✕</button></div>
      <details class="ft-how"><summary>Como montar</summary><div class="admin-row-sub">${esc(info.setup)}</div></details>
      ${info.care ? `<div class="ft-alert dor">⚠️ ${esc(info.care)}</div>` : ''}
      <div class="${info.bilateral ? 'ft-sides' : ''}">${ST.sidesOf(info).map(s => (free ? freeSide : sideBox)(key, info, r, s)).join('')}</div>
      ${free ? `<div class="st-setup ${info.unit === 'load' ? '' : 'one'}">${info.unit === 'load' ? `<label>Quantas ainda faria?<select data-field="rir" data-key="${esc(key)}">${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${Number(r.rir) === n ? 'selected' : ''}>${n === 0 ? 'nenhuma' : n}</option>`).join('')}</select></label>` : ''}<label>${info.unit === 'load' ? 'Máquina e regulagem' : 'Variação usada'}<input maxlength="80" data-field="setup" data-key="${esc(key)}" value="${esc(r.setup)}" placeholder="opcional"></label></div>` : `<div class="st-setup"><label>Ângulo (°)<input inputmode="numeric" data-field="angle" data-key="${esc(key)}" value="${r.angle ?? ''}"></label><label>Da articulação até a fita (cm)<input inputmode="decimal" data-field="arm" data-key="${esc(key)}" value="${r.arm != null ? fmt(r.arm) : ''}" placeholder="opcional"></label></div>`}
      <label class="pc-radio ft-pain"><input type="checkbox" data-painkey="${esc(key)}" ${r.pain ? 'checked' : ''}> Teve dor <small>(pare o teste: o valor não entra na comparação)</small></label>
      <div class="st-read" data-read="${esc(key)}"></div>
    </div>`;
  }
  function readHtml(key) {
    const r = state.tests[key], w = weight(), t = ST.summarizeTest(key, r, w);
    if (t.pain) return `<div class="ft-alert dor">⚠️ Teve dor: não insista neste teste e encaminhe se for dor nova ou que piora.</div>`;
    if (!t.done) return '';
    const prev = ST.previousOf(history, key, dateNow()), cmp = prev ? ST.compareTest(key, r, prev.result) : null;
    const u = t.info.unit, tooLight = u === 'load' && Object.values(t.sides).some(x => x.set?.reps > ST.GOOD_REPS), kgs = ['l', 'r'].map(s => t.sides[s]?.set).filter(x => x?.kg && x?.reps).map(x => x.kg);
    const line = Object.entries(t.sides).filter(([, x]) => x.best).map(([s, x]) => `<div><span class="st-dot" style="background:${ST.COLORS[s]}"></span>${s === 'b' && u !== 'kgf' ? 'Resultado' : ST.SIDE_LABEL[s]}: ${u === 'load' ? `${ST.setText(x.set)} → máxima estimada <b>${fmt(x.best)} kg</b>` : `<b>${ST.valueText(u, x.best)}</b>`}${x.perKg ? ` · ${fmt(x.perKg, 2)}× o peso` : ''}${x.torque ? ` · ${fmt(x.torque, 0)} N·m` : ''}${cmp?.sides[s] ? ` · <span class="${cmp.sides[s].real ? (cmp.sides[s].pct > 0 ? 'st-up' : 'st-down') : 'st-same'}">${signed(cmp.sides[s].pct)}</span>` : ''}</div>`).join('');
    const unsure = Object.entries(t.sides).filter(([, x]) => x.spread > ST.REPEAT_LIMIT).map(([s]) => ST.SIDE_LABEL[s].toLowerCase());
    return `${line}
      ${t.asym ? `<div class="ag-badges"><span class="pc-badge ${t.level.cls}">${fmt(t.asym.pct)}% entre os lados · ${t.level.label}</span>${t.asym.weak && t.asym.pct >= 1 ? `<span class="pc-badge muted">${t.asym.weak} ${ST.weakText(u)}</span>` : ''}</div>` : ''}
      ${tooLight ? `<div class="ft-alert">Mais de ${ST.GOOD_REPS} repetições: a carga máxima estimada fica menos precisa. No próximo teste, use uma carga maior.</div>` : ''}
      ${kgs.length === 2 && kgs[0] !== kgs[1] ? '<div class="ft-alert">Cargas diferentes em cada lado. Para comparar melhor, repita com a mesma carga.</div>' : ''}
      ${unsure.length ? `<div class="ft-alert">As duas melhores tentativas (${unsure.join(' e ')}) têm mais de ${ST.REPEAT_LIMIT}% de diferença. Descanse 1 minuto e faça mais uma.</div>` : ''}
      ${cmp ? `<div class="admin-row-sub">Comparado com ${fmtDate(prev.date)}.${Object.values(cmp.sides).some(x => !x.real) ? ` ${ST.noiseText(u)}` : ''}${cmp.sameSetup ? '' : ' <b>Montagem diferente daquele dia: compare com cuidado.</b>'}</div>` : ''}
      ${r.curve ? `<div class="st-curve">${ST.curveSvg(r.curve)}</div>` : ''}`;
  }
  function refresh(key) {
    if (key) { const box = root.querySelector(`[data-read="${CSS.escape(key)}"]`); if (box) box.innerHTML = readHtml(key); }
    else for (const k of Object.keys(state.tests)) refresh(k);
    renderSummary();
  }
  function renderSummary() {
    const results = { tests: state.tests }, s = ST.summarize(results, weight()), grip = ST.gripAlert({ results, age, sexo });
    const bigger = s.list.filter(t => t.asym && t.level.cls !== 'up').sort((a, b) => b.asym.pct - a.asym.pct);
    const parts = [];
    if (bigger.length) parts.push(`<div class="admin-row-sub">Maiores diferenças entre os lados: ${bigger.map(t => `<b>${esc(t.info.label)}</b> (${t.asym.weak} ${fmt(t.asym.pct, 0)}% ${ST.weakText(t.info.unit)})`).join(', ')}. Comece os unilaterais por esse lado e reteste em 4 a 6 semanas.</div>`);
    if (s.ratios) parts.push(`<div class="admin-row-sub">Posterior de coxa em relação ao quadríceps: ${['l', 'r'].filter(x => s.ratios[x]).map(x => `${ST.SIDE_LABEL[x].toLowerCase()} <b>${fmt(s.ratios[x], 0)}%</b>`).join(' · ')}. Use para comparar com o próximo teste.</div>`);
    if (grip) parts.push(`<div class="ft-alert">${esc(grip)}</div>`);
    if (state.sim) parts.push(`<div class="ft-alert dor">🧪 Há valores do sensor simulado: não dá para salvar. <button class="ag-btn" data-clear>Limpar tudo</button></div>`);
    q('#st-summary').innerHTML = parts.length ? `<div class="admin-card"><div class="admin-row-name">Leitura</div>${parts.join('')}</div>` : '';
    q('#st-save').disabled = state.sim;
  }
  function syncMeasureButtons() { const on = !!FS.getSensor(); root.querySelectorAll('.st-measure').forEach(b => { b.hidden = !on || b.dataset.measure === 'preensao'; }); }
  function renderTests() {
    stopClock();
    q('#st-tests').innerHTML = ST.orderKeys(state.tests).map(testCard).join('') || '<div class="admin-empty">Escolha acima pelo menos um teste.</div>';
    root.querySelectorAll('[data-pick]').forEach(i => { i.checked = !!state.tests[i.dataset.pick]; });
    syncMeasureButtons(); refresh();
  }
  q('#st-tests').addEventListener('input', (e) => {
    const d = e.target.dataset, r = state.tests[d.key]; if (!r) return;
    if (d.part) setFree(e.target);
    else if (d.field === 'setup') r.setup = e.target.value.trim();
    else if (d.field === 'rir') { r.rir = Number(e.target.value); for (const s of ['l', 'r', 'b']) if (r.sets[s]) r[s] = [ST.estimatedMax(r.sets[s], r.rir)].filter(Boolean); }
    else if (d.side) {
      const v = ST.parseKgf(e.target.value); e.target.classList.toggle('bad', !!e.target.value.trim() && v == null);
      r[d.side][Number(d.i)] = v;
      if (r.curve?.[d.side]) { delete r.curve[d.side]; if (!Object.keys(r.curve).length) delete r.curve; } // a curva era de outra tentativa
    } else if (d.field) r[d.field] = num(e.target.value);
    refresh(d.key);
  });
  function setFree(input) {
    const { key, side, part } = input.dataset, r = state.tests[key], info = ST.testInfo(key, r), raw = input.value.trim();
    const v = part === 'val' ? ST.parseValue(raw, info.unit) : part === 'kg' ? ST.parseValue(raw, 'load') : ST.parseValue(raw, 'reps', ST.MAX_LOAD_REPS);
    input.classList.toggle('bad', !!raw && v == null);
    if (part === 'val') { r[side] = v ? [v] : []; return; }
    r.sets[side] = { ...(r.sets[side] || {}), [part]: v };
    r[side] = [ST.estimatedMax(r.sets[side], r.rir)].filter(Boolean);
  }
  // a mesma carga vale para o outro lado, se ele ainda estiver vazio
  function copyLoad(input) {
    const { key, side, part } = input.dataset; if (part !== 'kg' || input.classList.contains('bad') || !input.value.trim()) return;
    const other = root.querySelector(`.st-try[data-key="${CSS.escape(key)}"][data-side="${side === 'l' ? 'r' : 'l'}"][data-part="kg"]`);
    if (other && !other.value.trim()) { other.value = input.value; setFree(other); refresh(key); }
  }
  // ---- cronômetro ----
  function stopClock(save = false) {
    if (!clock) return; const c = clock; clock = null; clearInterval(c.timer);
    c.btn.textContent = clockLabel(c.info); c.btn.classList.remove('on');
    if (!save) return;
    const input = c.btn.closest('.st-side').querySelector('.st-try');
    if (c.info.timer) { input.focus(); return; }
    input.value = String(Math.max(1, Math.round((performance.now() - c.start) / 1000))); setFree(input); refresh(c.key);
  }
  function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.5); o.onended = () => a.close(); } catch { /* sem som */ } }
  function toggleClock(btn) {
    if (clock) { const same = clock.btn === btn; stopClock(same && !clock.info.timer); if (same) return; }
    const { key } = btn.dataset, info = ST.testInfo(key, state.tests[key]);
    clock = { key, info, btn, start: performance.now(), timer: 0 }; btn.classList.add('on');
    const tick = () => {
      if (!root.isConnected) { clearInterval(clock?.timer); clock = null; return; }
      const t = (performance.now() - clock.start) / 1000;
      if (info.timer && t >= info.timer) { beep(); stopClock(true); msg('Acabou o tempo. Anote as repetições.'); return; }
      btn.textContent = info.timer ? `■ Cancelar · ${Math.ceil(info.timer - t)} s` : `■ Parar · ${Math.floor(t)} s`;
    };
    clock.timer = setInterval(tick, 200); tick();
  }
  q('#st-tests').addEventListener('change', (e) => copyLoad(e.target));
  q('#st-tests').addEventListener('change', (e) => { const k = e.target.dataset.painkey; if (k) { state.tests[k].pain = e.target.checked; refresh(k); } });
  q('#st-tests').addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-remove]'), me = e.target.closest('[data-measure]');
    const ck = e.target.closest('[data-clock]'); if (ck) { toggleClock(ck); return; }
    if (rm) { if (removeTest(rm.dataset.remove)) renderTests(); return; }
    if (!me) return;
    const sensor = FS.getSensor(); if (!sensor) { renderSensor(); syncMeasureButtons(); return; }
    const key = me.dataset.measure, side = me.dataset.side, r = state.tests[key], info = ST.testInfo(key, r);
    const res = await openMeasure({ sensor, title: `${info.label} · ${ST.SIDE_LABEL[side].toLowerCase()}`, best: ST.best(r[side]) });
    if (!res || state.tests[key] !== r) return;
    const list = r[side], before = ST.best(list);
    let i = 0; while (i < ST.MAX_ATTEMPTS && list[i]) i++;
    if (i === ST.MAX_ATTEMPTS) i = list.indexOf(Math.min(...list)); // já tem 3: troca a pior
    if (list[i] && list[i] >= res.kgf) { msg('As 3 tentativas guardadas são melhores que esta. Mantive as três.'); return; }
    list[i] = res.kgf; state.device = sensor.name; if (sensor.simulated) state.sim = true;
    if (!before || res.kgf >= before) r.curve = { ...(r.curve || {}), [side]: res.curve };
    const input = root.querySelector(`.st-try[data-key="${CSS.escape(key)}"][data-side="${side}"][data-i="${i}"]`); if (input) { input.value = fmt(res.kgf); input.classList.remove('bad'); }
    refresh(key);
  });
  q('#st-summary').addEventListener('click', (e) => { if (e.target.closest('[data-clear]')) reset(); });
  function reset() { state.tests = {}; state.sim = false; state.device = null; q('#st-ctx').value = ''; q('#st-note').value = ''; renderTests(); }
  q('#st-weight').addEventListener('input', () => refresh());
  q('#st-date').addEventListener('change', () => refresh());

  // ---- salvar ----
  q('#st-save').addEventListener('click', async () => {
    if (state.sim) return;
    stopClock();
    if (root.querySelector('.st-try.bad')) { msg('Há um valor que não entendi (em vermelho). Use só números. Repetições sem vírgula, e até 30 nos testes com carga.', true); return; }
    const w = weight();
    if (w != null && (w < 20 || w > 350)) { msg('Confira o peso do dia.', true); return; }
    const noLoad = Object.entries(state.tests).find(([, r]) => r.sets && Object.values(r.sets).some(x => x.reps && !x.kg));
    if (noLoad) { msg(`Falta a carga em "${ST.testInfo(noLoad[0], noLoad[1]).label}".`, true); return; }
    const tests = {};
    for (const [k, r] of Object.entries(state.tests)) {
      if (!hasValues(r) && !r.pain) continue;
      const c = { ...r }; for (const s of ['l', 'r', 'b']) if (c[s]) c[s] = c[s].filter(v => v);
      if (c.sets) c.sets = Object.fromEntries(Object.entries(c.sets).filter(([, x]) => x.kg && x.reps));
      tests[k] = c;
    }
    if (!Object.keys(tests).length) { msg('Preencha pelo menos um valor.', true); return; }
    const btn = q('#st-save'), ctx = q('#st-ctx').value.trim(); btn.disabled = true;
    try {
      await D.saveAssessment({ clientId, recordedAt: dateNow(), weightKg: w, results: { tests, ...(state.device ? { device: state.device } : {}), ...(ctx ? { contexto: ctx } : {}) }, note: q('#st-note').value.trim() });
      history = await D.loadHistory(clientId);
      reset(); renderHistory(); msg(`✅ Avaliação de ${clientName || 'força'} salva. Ela já entra no relatório.`);
    } catch (e) { console.error(e); msg('Erro ao salvar: ' + (e.message || e), true); }
    btn.disabled = state.sim;
  });

  // ---- evolução e histórico ----
  function renderHistory() {
    const keys = ST.orderKeys(Object.assign({}, ...history.map(h => h.results?.tests || {})));
    const charts = keys.map(k => {
      const s = ST.seriesOf(history, k), chart = buildTrendChart(['l', 'r', 'b'].map(x => ({ label: ST.SIDE_LABEL[x], color: ST.COLORS[x], points: s[x] })));
      if (!chart) return '';
      const info = ST.testInfo(k, history.find(h => h.results?.tests?.[k]).results.tests[k]), name = info.label + (info.unit === 'load' ? ' · carga máxima estimada' : '');
      const ends = ['l', 'r', 'b'].filter(x => s[x].length >= 2).map(x => `<span><span class="st-dot" style="background:${ST.COLORS[x]}"></span>${x === 'b' && info.unit !== 'kgf' ? 'Resultado' : ST.SIDE_LABEL[x]}: ${fmt(s[x][0].value)} → <b>${ST.valueText(info.unit, s[x].at(-1).value)}</b></span>`).join('');
      return `<div class="admin-card"><div class="admin-row-name">${esc(name)}</div>${chart.svg}<div class="st-ends">${ends}</div><div class="admin-row-sub">${fmtDate(chart.firstDate)} a ${fmtDate(chart.lastDate)}</div></div>`;
    }).join('');
    q('#st-evo').innerHTML = charts || '<div class="admin-empty">O gráfico aparece a partir do segundo teste do mesmo movimento.</div>';
    q('#st-history').innerHTML = history.length ? `<div class="admin-card">${history.map(h => {
      const s = ST.summarize(h.results, Number(h.weight_kg) || null);
      return `<details class="ft-hist"><summary><span><b>${fmtDate(h.recorded_at)}</b> · ${s.done} teste${s.done === 1 ? '' : 's'}</span></summary>
        ${s.list.map(t => `<div class="admin-row-sub"><b>${esc(t.info.label)}</b>: ${t.pain ? 'teve dor' : Object.entries(t.sides).filter(([, x]) => x.best).map(([sd, x]) => `${sd === 'b' ? '' : `${ST.SIDE_LABEL[sd].toLowerCase()} `}${x.set ? ST.setText(x.set) : ST.valueText(t.info.unit, x.best)}`).join(' · ')}${t.asym ? ` (${fmt(t.asym.pct)}% entre os lados)` : ''}</div>`).join('')}
        ${h.weight_kg ? `<div class="admin-row-sub">Peso: ${fmt(h.weight_kg)} kg</div>` : ''}${h.results?.device ? `<div class="admin-row-sub">Sensor: ${esc(h.results.device)}</div>` : ''}
        ${h.results?.contexto ? `<div class="admin-row-sub">🕒 Contexto: ${esc(h.results.contexto)}</div>` : ''}${h.general_note ? `<div class="admin-row-sub">💬 ${esc(h.general_note)}</div>` : ''}
        <div class="ag-actions"><button class="ag-btn" data-del="${h.id}">Excluir</button></div></details>`;
    }).join('')}</div>` : '<div class="admin-empty">Nenhum teste de força registrado ainda.</div>';
  }
  q('#st-history').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (!del || !confirm('Excluir esta avaliação? Não dá pra desfazer.')) return;
    try { await D.deleteAssessment(del.dataset.del); history = history.filter(x => x.id !== del.dataset.del); renderHistory(); refresh(); msg('Avaliação excluída.'); }
    catch (err) { console.error(err); msg('Erro ao excluir: ' + (err.message || err), true); }
  });

  renderSensor(); renderPicker(); renderTests(); renderHistory();
}
