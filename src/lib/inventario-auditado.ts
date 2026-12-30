// Inventário auditado — etapas do fluxo por SKU, trilha de eventos e conciliação contagem × fechamento oficial
// com a justificativa de cada diferença final (base do dossiê para a contabilidade).

export type Etapa = "PENDENTE_CONTAGEM" | "CONFORME" | "AGUARDANDO_RECONTAGEM" | "DIVERGENCIA_CONFIRMADA" | "AGUARDANDO_TERCEIRA" | "RESOLVIDO_TERCEIRA" | "FINAL_FORCADO";
export const ETAPAS: Record<Etapa, { nome: string; curto: string; descricao: string; classe: string; barra: string }> = {
  PENDENTE_CONTAGEM: { nome: "Contando (1ª)", curto: "1ª", descricao: "SKU ainda sem todos os lotes contados na 1ª contagem.", classe: "bg-slate-200 text-slate-700", barra: "bg-slate-300" },
  CONFORME: { nome: "Conforme", curto: "OK", descricao: "1ª contagem dentro da tolerância: aceita como final.", classe: "bg-emerald-100 text-emerald-800", barra: "bg-emerald-500" },
  AGUARDANDO_RECONTAGEM: { nome: "Fila da 2ª", curto: "2ª", descricao: "Divergiu na 1ª contagem: aguardando recontagem independente.", classe: "bg-amber-100 text-amber-800", barra: "bg-amber-400" },
  DIVERGENCIA_CONFIRMADA: { nome: "Divergência real", curto: "1ª=2ª", descricao: "1ª = 2ª contagem: diferença real de estoque, sem necessidade de 3ª contagem.", classe: "bg-red-100 text-red-700", barra: "bg-red-500" },
  AGUARDANDO_TERCEIRA: { nome: "Fila da 3ª", curto: "3ª", descricao: "1ª ≠ 2ª: aguardando a 3ª contagem do responsável do planejamento.", classe: "bg-violet-100 text-violet-800", barra: "bg-violet-400" },
  RESOLVIDO_TERCEIRA: { nome: "Resolvido na 3ª", curto: "3ª ✓", descricao: "1ª ≠ 2ª: a 3ª contagem definiu o final.", classe: "bg-indigo-100 text-indigo-800", barra: "bg-indigo-500" },
  FINAL_FORCADO: { nome: "Final forçado", curto: "forçado", descricao: "Final definido pelo Administrador mediante justificativa: inventário finalizado com pendência ou 2ª contagem encerrada (vale a última contagem de cada lote).", classe: "bg-orange-100 text-orange-800", barra: "bg-orange-500" },
};
export const ETAPAS_RESOLVIDAS: Etapa[] = ["CONFORME", "DIVERGENCIA_CONFIRMADA", "RESOLVIDO_TERCEIRA", "FINAL_FORCADO"];

export const ROTULO_EVENTO: Record<string, string> = {
  LIBERADO_RECONTAGEM: "Divergiu → fila da 2ª", RECONTAGEM_REDISTRIBUIDA: "2ª redistribuída", RECONTAGEM_CANCELADA: "2ª cancelada (1ª corrigida)",
  CONTAGEM_CORRIGIDA: "1ª corrigida", RECONTAGEM: "2ª contagem", RECONTAGEM_CORRIGIDA: "2ª corrigida", DIVERGENCIA_CONFIRMADA: "Divergência confirmada (1ª = 2ª)",
  LIBERADO_TERCEIRA: "1ª ≠ 2ª → fila da 3ª", TERCEIRA: "3ª contagem", TERCEIRA_DESFEITA: "3ª desfeita", TERCEIRA_POR_DECISAO_ADMIN: "3ª aberta pelo Administrador",
  LOTE_MANUAL: "Lote incluído", LOTE_MANUAL_REMOVIDO: "Lote removido", DUPLA_CONCLUIU_CONTAGEM: "Dupla concluiu a 1ª", CONTAGEM_ENCERRADA: "1ª contagem encerrada",
  FINAL_FORCADO: "Final forçado", RECONTAGEM_ENCERRADA: "2ª encerrada pelo Administrador", RECONTAGEM_REABERTA: "2ª reaberta pelo Administrador", SALDO_SISTEMA_ATUALIZADO: "Saldo do sistema atualizado", FINALIZADO: "Inventário finalizado", PADRONIZACAO_HISTORICA: "Padronização histórica",
};

type ItemMin = { codigo_produto: string; etapa_auditoria?: string | null };
/** Quantos SKUs há em cada etapa (o SKU herda a etapa dos seus lotes). */
export function etapasPorSku(itens: readonly ItemMin[]): Partial<Record<Etapa, number>> {
  const por = new Map<string, string>();
  for (const i of itens) { const e = i.etapa_auditoria ?? "PENDENTE_CONTAGEM"; const atual = por.get(i.codigo_produto); if (!atual || atual === "PENDENTE_CONTAGEM") por.set(i.codigo_produto, e); }
  const out: Partial<Record<Etapa, number>> = {};
  for (const e of por.values()) out[e as Etapa] = (out[e as Etapa] ?? 0) + 1;
  return out;
}

export const nkSku = (s: string | null | undefined) => String(s ?? "").trim().replace(/^0+(?=.)/, "");
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export type ItemAud = {
  id: string; inventario_id: string; codigo_produto: string; descricao: string | null; grupo: string | null; unidade: string | null; lote: string;
  qtd_sistema: number; qtd_contagem: number | null; qtd_recontagem: number | null; qtd_terceira?: number | null; qtd_final: number | null; qtd_faturada: number;
  custo_unitario: number | null; divergente: boolean | null; etapa_auditoria?: string | null; origem_c2?: string | null; origem_c3?: string | null; final_forcado?: boolean | null;
};
export type FechItem = { sku: string; qtd_sistema: number | null; qtd_contagem: number | null; custo_unitario_usado?: number | null; divergencia_id?: number | null; observacao_pos_inventario?: string | null };
export type DivAtlas = { id: number; status: string | null; hipotese_confirmada: string | null; solucao_aplicada: string | null; resolvido_em: string | null };
export type InvAud = { id: string; numero: number; titulo: string; almoxarifado: string; tolerancia_pct: number; fluxo_auditado?: boolean; justificativa_finalizacao?: string | null; fechamento_id?: number | null; data_geracao: string; finalizado_em: string | null };

export type LinhaSku = {
  inventario: number; almoxarifado: string; sku: string; descricao: string; grupo: string; unidade: string; lotes: number;
  sistema: number; c1: number; c2: number | null; c3: number | null; faturado: number; final: number | null; diferenca: number | null; custo: number | null; valor: number | null;
  etapa: Etapa; c2Replicado: boolean; c3Replicado: boolean; forcado: boolean; edicoesAdmin: number;
  fechamentoQtd: number | null; fechamentoSistema: number | null; difFechamento: number | null;
  divergenciaStatus: string | null; divergenciaHipotese: string | null; divergenciaSolucao: string | null;
  categoria: string; justificativa: string;
};

/** Uma linha por SKU do inventário, com etapa, conciliação com o fechamento oficial e justificativa da diferença final. */
export function conciliarInventario(inv: InvAud, itens: readonly ItemAud[], fech: readonly FechItem[], divs: ReadonlyMap<number, DivAtlas>, edicoes: ReadonlyMap<string, number>): LinhaSku[] {
  const por = new Map<string, ItemAud[]>();
  for (const i of itens) if (i.inventario_id === inv.id) por.set(i.codigo_produto, [...(por.get(i.codigo_produto) ?? []), i]);
  const fpor = new Map(fech.map((f) => [nkSku(f.sku), f]));
  const out: LinhaSku[] = [];
  for (const [sku, ls] of por) {
    const soma = (f: (i: ItemAud) => number | null | undefined) => ls.some((l) => f(l) != null) ? r4(ls.reduce((s, l) => s + Number(f(l) ?? 0), 0)) : null;
    const sistema = r4(ls.reduce((s, l) => s + Number(l.qtd_sistema || 0), 0));
    const c1 = soma((l) => l.qtd_contagem) ?? 0, c2 = soma((l) => l.qtd_recontagem), c3 = soma((l) => l.qtd_terceira), faturado = r4(ls.reduce((s, l) => s + Number(l.qtd_faturada || 0), 0));
    const final = ls.every((l) => l.qtd_final == null) ? null : r4(ls.reduce((s, l) => s + Number(l.qtd_final ?? 0), 0));
    const etapa = (ls.map((l) => l.etapa_auditoria).find((e) => e && e !== "PENDENTE_CONTAGEM") ?? ls[0].etapa_auditoria ?? (ls.some((l) => l.divergente) ? "AGUARDANDO_RECONTAGEM" : "CONFORME")) as Etapa;
    const custo = ls.find((l) => l.custo_unitario != null)?.custo_unitario ?? null;
    const f = fpor.get(nkSku(sku)); const div = f?.divergencia_id != null ? divs.get(f.divergencia_id) : undefined;
    const diferenca = final == null ? null : r4(final - sistema);
    const nEd = ls.reduce((s, l) => s + (edicoes.get(l.id) ?? 0), 0);
    const linha: LinhaSku = {
      inventario: inv.numero, almoxarifado: inv.almoxarifado, sku, descricao: ls[0].descricao ?? "", grupo: ls[0].grupo ?? "", unidade: ls[0].unidade ?? "", lotes: ls.length,
      sistema, c1, c2, c3, faturado, final, diferenca, custo: custo == null ? (f?.custo_unitario_usado ?? null) : Number(custo),
      valor: null, etapa, c2Replicado: ls.some((l) => l.origem_c2 === "replicado"), c3Replicado: ls.some((l) => l.origem_c3 === "replicado"), forcado: ls.some((l) => !!l.final_forcado), edicoesAdmin: nEd,
      fechamentoQtd: f?.qtd_contagem ?? null, fechamentoSistema: f?.qtd_sistema ?? null, difFechamento: f?.qtd_contagem == null || final == null ? null : r4(Number(f.qtd_contagem) - final),
      divergenciaStatus: div?.status ?? null, divergenciaHipotese: div?.hipotese_confirmada ?? null, divergenciaSolucao: div?.solucao_aplicada ?? null, categoria: "", justificativa: "",
    };
    linha.valor = diferenca == null || linha.custo == null ? null : Math.round(diferenca * linha.custo * 100) / 100;
    [linha.categoria, linha.justificativa] = justificar(linha, inv);
    out.push(linha);
  }
  return out.sort((a, b) => Math.abs(b.valor ?? 0) - Math.abs(a.valor ?? 0) || a.sku.localeCompare(b.sku));
}

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
/** Categoria e texto de justificativa da diferença final do SKU. */
export function justificar(l: LinhaSku, inv: Pick<InvAud, "tolerancia_pct" | "justificativa_finalizacao">): [string, string] {
  const partes: string[] = []; let cat: string;
  const semDif = l.diferenca != null && Math.abs(l.diferenca) < 0.0001;
  switch (l.etapa) {
    case "CONFORME": cat = semDif ? "Sem diferença" : "Dentro da tolerância";
      partes.push(semDif ? "1ª contagem igual ao sistema." : `1ª contagem dentro da tolerância de ${fmt(inv.tolerancia_pct)}% — aceita como final (diferença ${fmt(l.diferenca ?? 0)}).`); break;
    case "DIVERGENCIA_CONFIRMADA": cat = "Divergência real confirmada";
      partes.push(l.c2Replicado ? `Sem recontagem no histórico: 2ª replicada da 1ª (${fmt(l.c1)}); divergência real de ${fmt(l.diferenca ?? 0)}.` : `1ª = 2ª (${fmt(l.c1)}) por equipes independentes: divergência real de estoque de ${fmt(l.diferenca ?? 0)}.`); break;
    case "RESOLVIDO_TERCEIRA": cat = l.c3Replicado ? "1ª ≠ 2ª — decisão histórica" : "Resolvido na 3ª contagem";
      partes.push(l.c3Replicado ? `1ª (${fmt(l.c1)}) ≠ 2ª (${fmt(l.c2 ?? l.c1)}) sem 3ª contagem: final pela regra anterior (contagem mais próxima do sistema), 3ª replicada = ${fmt(l.c3 ?? 0)}.` : `1ª (${fmt(l.c1)}) ≠ 2ª (${fmt(l.c2 ?? 0)}): a 3ª contagem (${fmt(l.c3 ?? 0)}) definiu o final.`); break;
    case "FINAL_FORCADO": cat = "Final forçado (justificado)";
      partes.push(`Finalizado com pendência pelo Administrador${inv.justificativa_finalizacao ? `: “${inv.justificativa_finalizacao}”` : ""}.`); break;
    default: cat = "Pendente"; partes.push("SKU sem resultado auditado.");
  }
  if (l.faturado) partes.push(`Inclui ${fmt(l.faturado)} un. conciliadas com faturamento (vendidas e não baixadas).`);
  if (l.edicoesAdmin) partes.push(`${l.edicoesAdmin} ajuste(s) manual(is) do Administrador no final (ver histórico).`);
  if (l.difFechamento != null && Math.abs(l.difFechamento) >= 0.0001) { partes.push(`Fechamento oficial registra ${fmt(l.fechamentoQtd ?? 0)} (${l.difFechamento > 0 ? "+" : ""}${fmt(l.difFechamento)} vs. inventário) — ajuste posterior à contagem.`); if (cat === "Sem diferença") cat = "Ajuste após contagem"; }
  if (l.fechamentoQtd == null && l.final != null) partes.push("SKU fora do fechamento oficial.");
  if (l.divergenciaStatus) partes.push(`Divergência no Atlas: ${l.divergenciaStatus}${l.divergenciaHipotese ? ` · causa: ${l.divergenciaHipotese}` : ""}${l.divergenciaSolucao ? ` · solução: ${l.divergenciaSolucao}` : ""}.`);
  return [cat, partes.join(" ")];
}

export type ResumoInventario = {
  inv: InvAud; skus: number; conformes: number; semDiferenca: number; confirmadas: number; terceira: number; forcados: number; pendentes: number;
  c2Replicados: number; c3Replicados: number; acuracia: number | null; valorLiquido: number; valorAbsoluto: number; faturados: number; ajustesAdmin: number;
  difFechamento: number; divAbertas: number; divResolvidas: number; porCategoria: Record<string, number>;
};
export function resumir(inv: InvAud, linhas: readonly LinhaSku[]): ResumoInventario {
  const n = (f: (l: LinhaSku) => boolean) => linhas.filter(f).length;
  const porCategoria: Record<string, number> = {}; for (const l of linhas) porCategoria[l.categoria] = (porCategoria[l.categoria] ?? 0) + 1;
  const comFinal = linhas.filter((l) => l.diferenca != null);
  return {
    inv, skus: linhas.length, conformes: n((l) => l.etapa === "CONFORME"), semDiferenca: n((l) => l.diferenca != null && Math.abs(l.diferenca) < 0.0001),
    confirmadas: n((l) => l.etapa === "DIVERGENCIA_CONFIRMADA"), terceira: n((l) => l.etapa === "RESOLVIDO_TERCEIRA"), forcados: n((l) => l.etapa === "FINAL_FORCADO"),
    pendentes: n((l) => !ETAPAS_RESOLVIDAS.includes(l.etapa)), c2Replicados: n((l) => l.c2Replicado), c3Replicados: n((l) => l.c3Replicado),
    acuracia: comFinal.length ? Math.round((comFinal.filter((l) => Math.abs(l.diferenca!) < 0.0001).length / comFinal.length) * 1000) / 10 : null,
    valorLiquido: Math.round(linhas.reduce((s, l) => s + (l.valor ?? 0), 0) * 100) / 100, valorAbsoluto: Math.round(linhas.reduce((s, l) => s + Math.abs(l.valor ?? 0), 0) * 100) / 100,
    faturados: n((l) => l.faturado !== 0), ajustesAdmin: n((l) => l.edicoesAdmin > 0), difFechamento: n((l) => l.difFechamento != null && Math.abs(l.difFechamento) >= 0.0001),
    divAbertas: n((l) => !!l.divergenciaStatus && l.divergenciaStatus !== "Resolvida"), divResolvidas: n((l) => l.divergenciaStatus === "Resolvida"), porCategoria,
  };
}
