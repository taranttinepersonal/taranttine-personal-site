import { supabase } from '../supabaseClient.js';

// Dados do "Meu pacote" do aluno logado (função my_cycle_package). null = não tem pacote do novo modelo,
// ou a migração 0053 ainda não rodou (nesse caso o app simplesmente não mostra o botão).
export async function fetchMyPackage() {
  try {
    const { data, error } = await supabase.rpc('my_cycle_package');
    if (error) return null;
    return data || null;
  } catch { return null; }
}
