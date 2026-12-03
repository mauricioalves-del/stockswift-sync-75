// Pré-inventário — auditoria baseada em dados: transforma o retrato do banco (RPC pre_inventario_auditoria)
// em achados objetivos, com nível, evidência e ação, para zerar antes da contagem.
export type NotaTransito = { almox: string | null; nr_nf: string | null; emissao: string | null; itens: number; qtd: number; valor: number; dias: number | null };
export type DadosAuditoriaPre = {
  bases: Record<string, { em: string; linhas: number }>; estoque_atualizado_em: string | null; fonte_producao: string;
  transito: NotaTransito[];
  estoque: { linhas: number; skus: number; negativos: number; sem_custo: number; sem_lote: number; vencidos: number; valor: number } | null;
  faturamento_pendente: { linhas: number; qtd: number; importado_em: string | null; por_comentario: Record<string, number>; itens: { comentario: string | null; id_pedido: string | null; cliente: string | null; produto: string | null; descricao: string | null; qtd: number | null }[] } | null;
  saldo_erp: { comparado: boolean; diferentes: number; itens: { sku: string; descricao: string | null; erp: number; sistema: number }[] } | null;
  producao: { ops: number; abertas: number; abertas_atrasadas: number; registro_tardio: number; atraso_medio_registro: number | null; desvio_10: number; sobreproducao: number; subproducao: number; previsto_invalido: number;
    lista_abertas: { op: string; produto: string; descricao: string | null; status: string | null; prevista: string | null; prev: number | null; prod: number | null }[];
    lista_desvios: { op: string; produto: string; descricao: string | null; producao: string | null; prev: number; prod: number; pct: number }[] } | null;
  consumo: { linhas: number; desvio_10: number; nao_congeladas: number; impacto_rs: number; por_mes: { ano_mes: string; linhas: number; desvios: number; dif: number }[]; top: { material: string; descricao: string | null; um: string | null; dif: number; ops: number; impacto: number }[] } | null;
  baixas_pendentes: { qtd: number; valor: number } | null;
};
export type Achado = { nivel: "critico" | "atencao" | "ok" | "info"; area: "Entradas" | "Faturamento" | "Estoque" | "Produção" | "Bases"; titulo: string; detalhe: string; acao: string };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dias = (iso: string | null | undefined, hoje: Date) => (iso ? Math.floor((hoje.getTime() - new Date(iso).getTime()) / 86400000) : null);
export const ehProcesso = (almox: string) => /processo/i.test(almox);
export const ehFabrica = (almox: string) => /fabrica|fábrica/i.test(almox) && !ehProcesso(almox);

/** Achados ordenados por gravidade. `transito` já deve vir filtrado para as notas que chegam a este almoxarifado. */
export function achadosPreInventario(d: DadosAuditoriaPre, almox: string, transito: NotaTransito[], hoje = new Date()): Achado[] {
  const out: Achado[] = []; const proc = ehProcesso(almox), fab = ehFabrica(almox);
  const idadeEst = dias(d.estoque_atualizado_em, hoje);
  if (idadeEst == null) out.push({ nivel: "critico", area: "Bases", titulo: "Estoque do sistema sem carga para este almoxarifado", detalhe: "Nenhuma linha em estoque_sistemico.", acao: "Importar o saldo do ERP antes de gerar a lista." });
  else if (idadeEst > 1) out.push({ nivel: "atencao", area: "Bases", titulo: `Saldo do sistema com ${idadeEst} dia(s)`, detalhe: `Última carga em ${new Date(d.estoque_atualizado_em!).toLocaleDateString("pt-BR")}.`, acao: "Reimportar o saldo no dia da contagem (a lista é a fotografia desse saldo)." });
  const grpcp = ["saldo_estoque", "faturamento_pendente", "producao_op"].filter((b) => !d.bases[b]);
  if (grpcp.length) out.push({ nivel: fab || proc ? "atencao" : "info", area: "Bases", titulo: "Bases da GrPCP não importadas no sistema", detalhe: `Faltam: ${grpcp.join(", ")}. Sem elas não há conferência de faturamento pendente, saldo ERP × sistema nem OPs do ERP.`, acao: "Importar a planilha GrPCP (atualizada com as conexões do ERP) em Produção › Importar bases do ERP." });

  if (transito.length) {
    const valor = transito.reduce((s, n) => s + Number(n.valor || 0), 0), velha = Math.max(...transito.map((n) => Number(n.dias ?? 0)));
    out.push({ nivel: velha > 3 ? "critico" : "atencao", area: "Entradas", titulo: `${transito.length} NF(s) de transferência em trânsito para este almoxarifado`, detalhe: `${transito.reduce((s, n) => s + n.itens, 0)} item(ns) · ${brl(valor)} · a mais antiga com ${velha} dia(s).`, acao: "Dar entrada (ou recusar) todas as NFs antes de gerar a lista — produto fisicamente presente sem entrada vira sobra falsa." });
  } else out.push({ nivel: "ok", area: "Entradas", titulo: "Nenhuma NF de transferência pendente de entrada", detalhe: "", acao: "" });

  const fp = d.faturamento_pendente;
  if (fp && fp.linhas > 0) out.push({ nivel: fab ? "critico" : "atencao", area: "Faturamento", titulo: `${fp.linhas} linha(s) de faturamento pendente de confirmação`, detalhe: Object.entries(fp.por_comentario).map(([k, n]) => `${k}: ${n}`).join(" · "), acao: fab ? "Confirmar a entrada/baixa no almoxarifado geral (Fábrica) de cada pedido pendente antes da contagem." : "Conciliar os pedidos pendentes com o estoque do almoxarifado." });
  else if (fab && d.bases["faturamento_pendente"]) out.push({ nivel: "ok", area: "Faturamento", titulo: "Sem faturamento pendente de confirmação", detalhe: "", acao: "" });

  const e = d.estoque;
  if (e) {
    if (e.negativos) out.push({ nivel: "critico", area: "Estoque", titulo: `${e.negativos} saldo(s) negativo(s)`, detalhe: "Saldo negativo indica saída sem entrada (consumo, transferência ou faturamento antes da entrada).", acao: "Regularizar as entradas faltantes antes do inventário." });
    if (e.vencidos) out.push({ nivel: "atencao", area: "Estoque", titulo: `${e.vencidos} lote(s) vencido(s) com saldo`, detalhe: "", acao: "Segregar e baixar (ou registrar descarte) antes da contagem." });
    if (e.sem_custo) out.push({ nivel: "atencao", area: "Estoque", titulo: `${e.sem_custo} linha(s) com saldo e sem custo`, detalhe: "Sem custo, a divergência não tem valor no fechamento.", acao: "Completar o custo no cadastro/ERP." });
    if (e.sem_lote) out.push({ nivel: "info", area: "Estoque", titulo: `${e.sem_lote} linha(s) sem lote`, detalhe: "", acao: "Confirmar se o item é controlado por lote." });
  }
  if (d.saldo_erp?.comparado && d.saldo_erp.diferentes) out.push({ nivel: "atencao", area: "Estoque", titulo: `${d.saldo_erp.diferentes} SKU(s) com saldo ERP ≠ estoque do sistema`, detalhe: d.saldo_erp.itens.slice(0, 3).map((i) => `${i.sku}: ERP ${i.erp} × sistema ${i.sistema}`).join(" · "), acao: "Reimportar o saldo ou investigar a diferença antes de gerar a lista." });
  if (d.baixas_pendentes?.qtd) out.push({ nivel: "atencao", area: "Estoque", titulo: `${d.baixas_pendentes.qtd} baixa(s) operacional(is) aguardando aprovação`, detalhe: brl(Number(d.baixas_pendentes.valor || 0)), acao: "Aprovar ou reprovar antes da contagem." });

  const p = d.producao;
  if (p && (proc || fab)) {
    const fonte = d.fonte_producao === "erp_producao_op" ? "OPs do ERP (últimos 120 dias)" : "OPs do Atlas (base histórica — importe a GrPCP para dados atuais)";
    if (p.abertas) out.push({ nivel: proc ? "critico" : "atencao", area: "Produção", titulo: `${p.abertas} OP(s) abertas (Digitada/Em Produção)${p.abertas_atrasadas ? `, ${p.abertas_atrasadas} atrasada(s)` : ""}`, detalhe: `${fonte}. OP aberta mantém material requisitado no Processo sem apontamento — o físico já virou produto e o sistema ainda mostra insumo.`, acao: "Apontar ou encerrar as OPs antes da contagem do Processo; OPs de teste devem ser canceladas." });
    if (p.registro_tardio) out.push({ nivel: "atencao", area: "Produção", titulo: `${p.registro_tardio} OP(s) apontadas mais de 2 dias após a produção`, detalhe: `Atraso médio de registro: ${p.atraso_medio_registro ?? "—"} dia(s).`, acao: "Apontar a produção no mesmo dia; congelar apontamentos na véspera da contagem." });
    if (p.desvio_10) out.push({ nivel: "atencao", area: "Produção", titulo: `${p.desvio_10} OP(s) produzidas com desvio > 10% do previsto`, detalhe: `${p.sobreproducao} acima e ${p.subproducao} abaixo do previsto.`, acao: "Revisar ficha técnica / rendimento e ajustar o consumo das OPs com maior desvio." });
    if (p.previsto_invalido) out.push({ nivel: "atencao", area: "Produção", titulo: `${p.previsto_invalido} OP(s) com quantidade prevista zero ou negativa`, detalhe: "Previsto inválido distorce consumo e rendimento.", acao: "Corrigir a OP no ERP." });
  }
  const c = d.consumo;
  if (c && c.linhas && (proc || fab)) {
    if (c.desvio_10) out.push({ nivel: "atencao", area: "Produção", titulo: `${c.desvio_10} de ${c.linhas} consumos de OP com desvio > 10% da ficha (3 meses)`, detalhe: c.top.slice(0, 3).map((t) => `${t.descricao ?? t.material}: ${t.dif} ${t.um ?? ""}`).join(" · "), acao: "Os materiais com maior desvio são os primeiros a divergir no Processo: contar com prioridade e corrigir a ficha." });
    if (c.nao_congeladas) out.push({ nivel: "info", area: "Produção", titulo: `${c.nao_congeladas} consumo(s) de OP ainda não congelados`, detalhe: "", acao: "Congelar o consumo do mês antes do inventário." });
  }
  const peso = { critico: 0, atencao: 1, info: 2, ok: 3 } as const;
  return out.sort((a, b) => peso[a.nivel] - peso[b.nivel]);
}
