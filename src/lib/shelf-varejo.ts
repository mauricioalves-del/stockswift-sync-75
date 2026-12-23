// Controle Shelf Varejo — quais produtos acabados atendem a parceria de varejo (shelf mínimo, padrão 150 dias)
// e quais não têm estoque apto suficiente, pela mesma lógica da reposição:
//   demanda/dia  = volume mensal previsto do parceiro ÷ 30
//   mínimo/ideal/máximo = demanda × dias (+ segurança no ideal e no máximo); o mínimo é o ponto de pedido
//   estoque apto = lotes do CD com dias até a validade ≥ shelf mínimo, menos o saldo já reservado por pedidos de loja (FEFO:
//                  a reserva consome primeiro os lotes mais curtos, que é como a separação sai)
//   cobertura efetiva = dias de demanda que o estoque apto cobre CONSIDERANDO que cada lote deixa de ser aceito pelo parceiro
//                  quando chega ao shelf mínimo (validade − shelf mínimo). O que não dá tempo de vender vira "perde elegibilidade".
//   necessidade  = só quando a cobertura efetiva cai abaixo do mínimo: repõe até o ideal, arredondando para cima na caixa fechada.

export const MS_DIA = 86400000;
export const nkV = (s: unknown): string => String(s ?? "").trim().replace(/^0+/, "");

export type ParamVarejo = { shelfMin: number; diasMin: number; diasIdeal: number; diasMax: number; diasSeguranca: number };
export const PARAM_VAREJO_PADRAO: ParamVarejo = { shelfMin: 150, diasMin: 15, diasIdeal: 30, diasMax: 45, diasSeguranca: 0 };

export type StatusVarejo = "atende" | "atencao" | "insuficiente" | "sem_apto" | "sem_demanda" | "sem_estoque";
export const STATUS_VAREJO: Record<StatusVarejo, { rotulo: string; ordem: number; cor: string; classe: string; dica: string }> = {
  sem_apto: { rotulo: "Não atende", ordem: 0, cor: "#B42318", classe: "bg-destructive/10 text-destructive border-destructive/30", dica: "Há demanda prevista e nenhum lote do CD elegível (shelf acima do mínimo)" },
  insuficiente: { rotulo: "Insuficiente", ordem: 1, cor: "#F1704B", classe: "bg-orange-500/10 text-orange-700 border-orange-500/30", dica: "O estoque elegível cobre menos que o mínimo (ponto de pedido): precisa repor" },
  atencao: { rotulo: "Atenção", ordem: 2, cor: "#F2C14E", classe: "bg-warning/10 text-warning border-warning/30", dica: "Acima do mínimo, mas abaixo do ideal" },
  atende: { rotulo: "Atende", ordem: 3, cor: "#2CA58D", classe: "bg-success/10 text-success border-success/30", dica: "O estoque elegível cobre o ideal" },
  sem_demanda: { rotulo: "Sem previsão", ordem: 4, cor: "#8A94A6", classe: "bg-muted text-muted-foreground border-border", dica: "Sem volume previsto do parceiro: aparece só o estoque elegível" },
  sem_estoque: { rotulo: "Sem estoque", ordem: 5, cor: "#C7CDD6", classe: "bg-muted text-muted-foreground border-border", dica: "Sem previsão e sem saldo no CD" },
};

export type LoteVarejo = { lote: string; validade: string | null; quantidade: number; diasRestantes: number | null; apto: boolean; aptoAte: string | null; reservado: number; livre: number; usado: number; perde: number };

export type ItemVarejo = {
  sku: string; descricao: string; familia: string; caixa: number; custo: number;
  volumeMes: number; demandaDia: number;
  saldoCD: number; reservado: number; semValidade: number; apto: number; naoApto: number;
  pctApto: number | null; coberturaEfetiva: number | null; coberturaSimples: number | null;
  minQ: number; idealQ: number; maxQ: number; seguranca: number;
  perdeElegibilidade: number; perde30: number; proximoAptoAte: string | null; diasAteProximo: number | null;
  necessidade: number; necessidadeCaixas: number; valorApto: number; valorNecessidade: number;
  status: StatusVarejo; lotes: LoteVarejo[];
};

const msDe = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const isoDe = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export type EntradaVarejo = {
  sku: string; descricao: string; familia: string; caixa: number; custo: number; volumeMes: number; reservado: number;
  lotes: { lote: string; validade: string | null; quantidade: number }[];
};

export function calcularVarejo(e: EntradaVarejo, p: ParamVarejo, hojeIso: string): ItemVarejo {
  const hoje = msDe(hojeIso);
  const demandaDia = Math.max(0, e.volumeMes) / 30;
  // FEFO: os lotes mais curtos primeiro (sem validade por último)
  const lotes: LoteVarejo[] = e.lotes
    .filter((l) => l.quantidade > 0)
    .map((l) => {
      const v = l.validade ? l.validade.slice(0, 10) : null;
      const d = v ? Math.round((msDe(v) - hoje) / MS_DIA) : null;
      return { lote: l.lote, validade: v, quantidade: l.quantidade, diasRestantes: d, apto: d !== null && d >= p.shelfMin, aptoAte: v ? isoDe(msDe(v) - p.shelfMin * MS_DIA) : null, reservado: 0, livre: l.quantidade, usado: 0, perde: 0 };
    })
    .sort((a, b) => (a.validade ?? "9999") < (b.validade ?? "9999") ? -1 : (a.validade ?? "9999") > (b.validade ?? "9999") ? 1 : 0);
  // Reserva de pedidos de loja em aberto: sai dos lotes mais curtos (FEFO)
  let res = Math.max(0, e.reservado);
  for (const l of lotes) { if (res <= 0) break; const r = Math.min(l.livre, res); l.reservado = r; l.livre -= r; res -= r; }
  const saldoCD = lotes.reduce((s, l) => s + l.quantidade, 0);
  const semValidade = lotes.filter((l) => l.validade === null).reduce((s, l) => s + l.livre, 0);
  const aptos = lotes.filter((l) => l.apto && l.livre > 0);
  const apto = aptos.reduce((s, l) => s + l.livre, 0);
  const naoApto = lotes.filter((l) => !l.apto).reduce((s, l) => s + l.livre, 0);

  // Cobertura efetiva: consome os lotes aptos em FEFO, cada um só até o dia em que deixa de ser aceito.
  let t = 0; let perde = 0; let perde30 = 0;
  for (const l of aptos) {
    const janela = (l.diasRestantes as number) - p.shelfMin; // dias em que o lote ainda é aceito
    if (demandaDia > 0) {
      const cabe = Math.max(0, demandaDia * (janela - t));
      l.usado = Math.min(l.livre, cabe);
      l.perde = l.livre - l.usado;
      t += l.usado / demandaDia;
    } else { l.usado = 0; l.perde = 0; }
    perde += l.perde;
    if (janela <= 30) perde30 += demandaDia > 0 ? l.perde : l.livre;
  }
  const coberturaEfetiva = demandaDia > 0 ? t : null;
  const coberturaSimples = demandaDia > 0 ? apto / demandaDia : null;
  const seguranca = demandaDia * p.diasSeguranca;
  const minQ = Math.ceil(demandaDia * p.diasMin);
  const idealQ = Math.ceil(demandaDia * p.diasIdeal + seguranca);
  const maxQ = Math.ceil(demandaDia * p.diasMax + seguranca);
  const aptoEfetivo = apto - perde;
  const caixa = e.caixa > 1 ? Math.ceil(e.caixa) : 1;
  let necessidade = 0;
  if (demandaDia > 0 && (coberturaEfetiva as number) < p.diasMin) { const falta = Math.max(0, idealQ - aptoEfetivo); necessidade = falta > 0 ? Math.ceil(falta / caixa) * caixa : 0; }

  let status: StatusVarejo;
  if (demandaDia <= 0) status = saldoCD > 0 ? "sem_demanda" : "sem_estoque";
  else if (apto <= 0) status = "sem_apto";
  else if ((coberturaEfetiva as number) < p.diasMin) status = "insuficiente";
  else if ((coberturaEfetiva as number) < p.diasIdeal) status = "atencao";
  else status = "atende";

  const prox = aptos[0] ?? null;
  return {
    sku: e.sku, descricao: e.descricao, familia: e.familia, caixa, custo: e.custo,
    volumeMes: e.volumeMes, demandaDia, saldoCD, reservado: Math.min(e.reservado, saldoCD), semValidade, apto, naoApto,
    pctApto: saldoCD > 0 ? apto / saldoCD : null, coberturaEfetiva, coberturaSimples,
    minQ, idealQ, maxQ, seguranca, perdeElegibilidade: perde, perde30,
    proximoAptoAte: prox?.aptoAte ?? null, diasAteProximo: prox ? (prox.diasRestantes as number) - p.shelfMin : null,
    necessidade, necessidadeCaixas: necessidade / caixa, valorApto: apto * e.custo, valorNecessidade: necessidade * e.custo,
    status, lotes,
  };
}
