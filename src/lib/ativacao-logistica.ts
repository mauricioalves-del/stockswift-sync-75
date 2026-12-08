// Ativação · logística da entrega com o prestador: regras puras (sem rede), usadas pela tela e pelo servidor.
// ---------- logística da entrega (prestador) ----------
/** Km previsto do evento: ida e volta da fábrica, em duas viagens (abastecimento e retirada do equipamento). */
export function kmPrevistoEvento(kmIda: number, kmVolta: number, valorKm: number) {
  const km = Math.round((kmIda + kmVolta) * 2 * 10) / 10;
  return { km, valorKm, valor: Math.round(km * valorKm * 100) / 100 };
}
/** Pendências do cadastro logístico (vazio = pronto para salvar). */
export function pendenciasLogistica(f: { local?: string; entrega_cep?: string; entrega_endereco?: string; entrega_numero?: string; entrega_cidade?: string; entrega_uf?: string; contato_nome?: string; contato_telefone?: string; data_entrega?: string; data_retirada?: string; data_inicio?: string; data_fim?: string }): string[] {
  const p: string[] = []; const vz = (v?: string) => !String(v ?? "").trim();
  if (vz(f.local)) p.push("nome do local");
  if (String(f.entrega_cep ?? "").replace(/\D/g, "").length !== 8) p.push("CEP");
  if (vz(f.entrega_endereco) || vz(f.entrega_numero)) p.push("rua e número");
  if (vz(f.entrega_cidade) || vz(f.entrega_uf)) p.push("cidade/UF");
  if (vz(f.contato_nome)) p.push("contato no local");
  if (String(f.contato_telefone ?? "").replace(/\D/g, "").length < 10) p.push("telefone do contato com DDD");
  if (!f.data_entrega) p.push("data de entrega");
  else if (f.data_inicio && f.data_entrega > f.data_inicio) p.push("entrega até o início do evento");
  if (!f.data_retirada) p.push("data de retirada");
  else if (f.data_fim && f.data_retirada < f.data_fim) p.push("retirada no fim do evento ou depois");
  return p;
}
