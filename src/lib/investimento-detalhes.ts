export type FiltrosDetalhesBaixas = {
  motivo: string;
  almoxarifado: string;
  busca: string;
};

type BaixaDetalhavel = {
  codigo_produto?: string | null;
  descricao?: string | null;
  id_local?: string | null;
  motivoNome?: string | null;
};

function textoNormalizado(valor: unknown) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

/** Filtra somente a janela de detalhes; não altera os dados nem os cálculos do dashboard. */
export function filtrarDetalhesBaixas<T extends BaixaDetalhavel>(
  linhas: T[],
  filtros: FiltrosDetalhesBaixas,
): T[] {
  const busca = textoNormalizado(filtros.busca);
  return linhas.filter((linha) => {
    if (filtros.motivo !== "TODOS" && linha.motivoNome !== filtros.motivo) return false;
    if (filtros.almoxarifado !== "TODOS" && (linha.id_local || "Não informado") !== filtros.almoxarifado) return false;
    if (!busca) return true;
    return [linha.codigo_produto, linha.descricao]
      .some((valor) => textoNormalizado(valor).includes(busca));
  });
}
