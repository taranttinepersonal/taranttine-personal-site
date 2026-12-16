// "Meu pacote" (app do aluno): monta o que a tela mostra a partir dos dados da função my_cycle_package().
// Funções puras (sem Supabase) pra testar sozinhas; a conta é a de packageCycle.js.
import { projectCycle, cycleState } from './packageCycle.js';

// data = retorno de my_cycle_package() · today = "2027-01-12"
export function buildPackageView(data, today) {
  if (!data || !Array.isArray(data.packs) || !data.packs.length) return null;
  const packs = [...data.packs].sort((a, b) => a.purchased_on.localeCompare(b.purchased_on));
  const slots = data.slots || [], events = data.events || [], charges = data.charges || [];
  const succOf = (p) => packs.find(x => x.renews_id === p.id) || null;
  const items = packs.map(p => {
    const proj = projectCycle(p, events, slots, today);
    return { pack: p, proj, succ: succOf(p), state: cycleState(p, proj, today, succOf(p)) };
  });
  const current = items.find(i => !['concluido', 'encerrado'].includes(i.state) && !(i.state === 'aguardando' && i.pack.renews_id)) || items[items.length - 1];
  const succ = current.succ;
  const chargeOf = (p) => (p ? charges.find(c => c.package_id === p.id) || null : null);
  return { ...current, ownCharge: chargeOf(current.pack), next: succ ? { pack: succ, charge: chargeOf(succ) } : null, pix: data.pix || null };
}
