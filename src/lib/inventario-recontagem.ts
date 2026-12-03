// Planejamento da recontagem no inventário auditado: a recontagem é independente da 1ª contagem.
// recontadaPor vazio = automático (a dupla livre com menos fila assume); a própria dupla só pode recontar
// no modo "dividir dupla" (um integrante conta, o outro reconta — independência por pessoa).
export type ModoRecontagem = "outra_dupla" | "dividir_dupla";
type DuplaRecontagem = { key: string; conta: boolean; reconta: boolean; recontadaPor: string; membro2?: string };

/** Dupla escolhida no planejamento para recontar (ou "" = automático). */
export function destinoRecontagem(dupla: DuplaRecontagem): string {
  return dupla.recontadaPor || "";
}

export function recontagemValida(dupla: DuplaRecontagem, duplas: readonly DuplaRecontagem[], modo: ModoRecontagem = "outra_dupla"): boolean {
  const destino = destinoRecontagem(dupla);
  if (!destino) return modo === "dividir_dupla" ? !!dupla.membro2 || duplas.some((d) => d.key !== dupla.key) : duplas.some((d) => d.key !== dupla.key);
  if (destino === dupla.key) return modo === "dividir_dupla" && !!dupla.membro2;
  return duplas.some((d) => d.key === destino);
}

export function participaRecontagem(dupla: DuplaRecontagem, duplas: readonly DuplaRecontagem[]): boolean {
  return dupla.reconta || duplas.some((d) => d.conta && destinoRecontagem(d) === dupla.key);
}

/** Mensagem de erro do planejamento (ou null quando ok). */
export function validarPlanejamentoAuditado(duplas: readonly (DuplaRecontagem & { nome: string })[], modo: ModoRecontagem, terceira: string): string | null {
  const contam = duplas.filter((d) => d.conta);
  if (modo === "outra_dupla" && duplas.length < 2) return "Recontagem por outra dupla exige ao menos 2 duplas — ou use o modo \"dividir a dupla\" com 2 integrantes.";
  for (const d of contam) if (!recontagemValida(d, duplas, modo)) return `Recontagem da ${d.nome}: escolha outra dupla (a mesma dupla só no modo "dividir a dupla", com 2 integrantes).`;
  if (terceira && !duplas.some((d) => d.key === terceira)) return "Responsável pela 3ª contagem inválido.";
  return null;
}
