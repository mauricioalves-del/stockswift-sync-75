// Detectores do Radar de Atenção da IA de Controle (puro, sem APIs do Deno; testado com bun).
// Cada detector lê linhas já carregadas e devolve pontos de atenção com números calculados aqui —
// a IA nunca calcula nem inventa: ela só explica e prioriza o que estes detectores encontraram.
// Três famílias: regra (limite de negócio), anomalia (desvio robusto do histórico) e previsão (tendência).

export type Ponto = {
  chave: string;            // identifica o detector (base do aprendizado por feedback)
  pilar: string;
  titulo: string;
  descricao: string;
  severidade: 1 | 2 | 3;    // 1 acompanhar · 2 atenção · 3 crítico
  origem: "regra" | "anomalia" | "previsao";
  metrica: Record<string, unknown>;
  link: string;
};

const MS_DIA = 86400000;
const ms = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const diasEntre = (de: string, ate: string) => Math.round((ms(ate) - ms(de)) / MS_DIA);
export const addDias = (iso: string, n: number) => new Date(ms(iso) + n * MS_DIA).toISOString().slice(0, 10);
const brl = (v: number) => "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (v: unknown) => Number(v) || 0;
const pct = (v: number, casas = 1) => (v * 100).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }) + "%";

// ---------------- estatística ----------------
export function mediana(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Escore robusto (mediana e MAD): resiste a dias atípicos no próprio histórico. */
export function escoreRobusto(x: number, hist: number[]): number {
  const med = mediana(hist);
  const mad = mediana(hist.map((h) => Math.abs(h - med)));
  if (mad === 0) return x === med ? 0 : (x > med ? Infinity : -Infinity);
  return (0.6745 * (x - med)) / mad;
}
/** Regressão linear por mínimos quadrados sobre (dia, valor). */
export function regressao(pts: { x: number; y: number }[]): { a: number; b: number } | null {
  if (pts.length < 5) return null;
  const n = pts.length, sx = pts.reduce((s, p) => s + p.x, 0), sy = pts.reduce((s, p) => s + p.y, 0);
  const sxx = pts.reduce((s, p) => s + p.x * p.x, 0), sxy = pts.reduce((s, p) => s + p.x * p.y, 0);
  const den = n * sxx - sx * sx;
  if (den === 0) return null;
  const b = (n * sxy - sx * sy) / den;
  return { a: (sy - b * sx) / n, b };
}

// ---------------- Shelf: vencidos e a vencer ----------------
export type Estoque = { id_produto: string; descricao: string; origem: string; lote: string; quantidade: number; custo_unitario: number; custo_contabil: number | null; data_validade: string | null };
const valorLinha = (e: Estoque) => n0(e.quantidade) * (n0(e.custo_contabil) || n0(e.custo_unitario));

export function detectarShelf(estoque: Estoque[], hoje: string): Ponto[] {
  const out: Ponto[] = [];
  const comSaldo = estoque.filter((e) => n0(e.quantidade) > 0 && e.data_validade);
  const vencidos = comSaldo.filter((e) => String(e.data_validade).slice(0, 10) < hoje);
  if (vencidos.length) {
    const valor = vencidos.reduce((s, e) => s + valorLinha(e), 0);
    const porAlmox = topGrupos(vencidos, (e) => e.origem, valorLinha, 3);
    out.push({
      chave: "shelf.vencidos", pilar: "Shelf Life", origem: "regra", severidade: valor >= 1000 ? 3 : 2,
      titulo: `${vencidos.length} lote(s) vencido(s) com saldo · ${brl(valor)}`,
      descricao: `Produto vencido ainda consta no estoque do sistema. Maiores valores: ${porAlmox.map((g) => `${g.chave} (${brl(g.valor)})`).join(", ")}. Precisa de baixa ou correção de validade.`,
      metrica: { lotes: vencidos.length, valor: round2(valor), por_almoxarifado: porAlmox }, link: "/shelf-life/risco",
    });
  }
  const em30 = comSaldo.filter((e) => { const d = diasEntre(hoje, String(e.data_validade).slice(0, 10)); return d >= 0 && d <= 30; });
  if (em30.length) {
    const valor = em30.reduce((s, e) => s + valorLinha(e), 0);
    const top = topGrupos(em30, (e) => e.descricao, valorLinha, 3);
    out.push({
      chave: "shelf.vencendo30", pilar: "Shelf Life", origem: "regra", severidade: valor >= 5000 ? 3 : 2,
      titulo: `${em30.length} lote(s) vencem em até 30 dias · ${brl(valor)}`,
      descricao: `Valor em risco de perda se não houver giro, ação comercial ou transferência. Maiores: ${top.map((g) => `${g.chave} (${brl(g.valor)})`).join("; ")}.`,
      metrica: { lotes: em30.length, valor: round2(valor), maiores: top }, link: "/shelf-life/risco",
    });
  }
  return out;
}

// ---------------- Baixas: aprovação parada e anomalia de valor ----------------
export type Solicitacao = { id: number; status: string; data_solicitacao: string; solicitante_nome: string | null };
export const STATUS_BAIXA_PENDENTE = ["PENDENTE", "AGUARDANDO_ADMIN", "AGUARDANDO_APROVACAO"];

export function detectarBaixasParadas(sols: Solicitacao[], hoje: string, limiteDias = 3): Ponto[] {
  const paradas = sols.filter((s) => STATUS_BAIXA_PENDENTE.includes(s.status) && diasEntre(String(s.data_solicitacao).slice(0, 10), hoje) > limiteDias);
  if (!paradas.length) return [];
  const maisAntiga = Math.max(...paradas.map((s) => diasEntre(String(s.data_solicitacao).slice(0, 10), hoje)));
  return [{
    chave: "baixas.aprovacao_parada", pilar: "Baixas", origem: "regra", severidade: maisAntiga > 10 ? 3 : 2,
    titulo: `${paradas.length} solicitação(ões) de baixa aguardando aprovação há mais de ${limiteDias} dias`,
    descricao: `A mais antiga está parada há ${maisAntiga} dias. Baixa não aprovada mantém o estoque do sistema diferente do físico.`,
    metrica: { quantidade: paradas.length, mais_antiga_dias: maisAntiga, ids: paradas.slice(0, 20).map((s) => s.id) }, link: "/baixas",
  }];
}

export type BaixaItem = { data_solicitacao: string; quantidade: number; custo_unitario: number };
/** Valor diário de baixas: compara o último dia útil com os 60 dias anteriores (escore robusto > 3,5). */
export function detectarAnomaliaBaixas(itens: BaixaItem[], hoje: string): Ponto[] {
  const porDia = new Map<string, number>();
  for (const i of itens) {
    const d = String(i.data_solicitacao).slice(0, 10);
    porDia.set(d, (porDia.get(d) ?? 0) + n0(i.quantidade) * n0(i.custo_unitario));
  }
  const ontem = addDias(hoje, -1);
  const dias = [...porDia.keys()].filter((d) => d <= ontem).sort();
  if (!dias.length) return [];
  const ultimo = dias[dias.length - 1];
  if (diasEntre(ultimo, hoje) > 4) return []; // sem movimento recente
  const hist: number[] = [];
  for (let k = 1; k <= 60; k++) { const d = addDias(ultimo, -k); hist.push(porDia.get(d) ?? 0); }
  if (hist.filter((v) => v > 0).length < 10) return []; // histórico insuficiente: não inventa alerta
  const valor = porDia.get(ultimo) ?? 0;
  const z = escoreRobusto(valor, hist);
  if (!(z > 3.5)) return [];
  const med = mediana(hist);
  return [{
    chave: "baixas.anomalia_valor", pilar: "Baixas", origem: "anomalia", severidade: z > 8 ? 3 : 2,
    titulo: `Baixas de ${ultimo.split("-").reverse().join("/")} fora do padrão: ${brl(valor)}`,
    descricao: `Valor ${med > 0 ? `${(valor / med).toFixed(1)}× a mediana` : "muito acima"} dos últimos 60 dias (mediana ${brl(med)}). Vale conferir motivos e lotes desse dia.`,
    metrica: { dia: ultimo, valor: round2(valor), mediana_60d: round2(med), escore: Number.isFinite(z) ? round2(z) : "alto" }, link: "/baixas",
  }];
}

// ---------------- Divergências de inventário em aberto ----------------
export type Divergencia = { id: number; status: string | null; data_deteccao: string | null; valor_estimado?: number | null; divergencia_qtd: number | null; almoxarifado: string | null };
export function detectarDivergencias(divs: Divergencia[], hoje: string): Ponto[] {
  const abertas = divs.filter((d) => d.status === "Aberta" || d.status === "Em_Investigacao");
  if (!abertas.length) return [];
  const velhas = abertas.filter((d) => d.data_deteccao && diasEntre(String(d.data_deteccao).slice(0, 10), hoje) > 15);
  const valor = abertas.reduce((s, d) => s + Math.abs(n0(d.valor_estimado)), 0);
  const porAlmox = topGrupos(abertas, (d) => d.almoxarifado ?? "—", (d) => Math.abs(n0(d.valor_estimado)), 3);
  return [{
    chave: "inventario.divergencias_abertas", pilar: "Inventário", origem: "regra", severidade: velhas.length >= 10 || valor >= 10000 ? 3 : 2,
    titulo: `${abertas.length} divergência(s) em aberto${valor ? ` · ${brl(valor)}` : ""}`,
    descricao: `${velhas.length} com mais de 15 dias sem solução. Concentração: ${porAlmox.map((g) => `${g.chave} (${g.qtd})`).join(", ")}. Importante antes da auditoria de inventário.`,
    metrica: { abertas: abertas.length, mais_de_15_dias: velhas.length, valor: round2(valor), por_almoxarifado: porAlmox }, link: "/atlas/divergencias",
  }];
}

// ---------------- Contagens cíclicas (missões) atrasadas ----------------
export type Missao = { id: string; titulo: string; status: string; data_execucao: string | null };
export function detectarMissoesAtrasadas(missoes: Missao[], hoje: string): Ponto[] {
  const atrasadas = missoes.filter((m) => m.status === "PLANEJADA" && m.data_execucao && diasEntre(String(m.data_execucao).slice(0, 10), hoje) >= 1);
  if (!atrasadas.length) return [];
  return [{
    chave: "inventario.missoes_atrasadas", pilar: "Inventário", origem: "regra", severidade: atrasadas.length >= 5 ? 3 : 2,
    titulo: `${atrasadas.length} contagem(ns) cíclica(s) atrasada(s)`,
    descricao: `Missões planejadas que passaram da data sem contagem: ${atrasadas.slice(0, 4).map((m) => m.titulo).join("; ")}${atrasadas.length > 4 ? "…" : ""}. Afeta a aderência do indicador de inventário.`,
    metrica: { atrasadas: atrasadas.length, ids: atrasadas.slice(0, 20).map((m) => m.id) }, link: "/missoes",
  }];
}

// ---------------- Tarefas operacionais vencidas ----------------
export type Tarefa = { id: string; titulo: string; status: string; data_prevista: string | null; prioridade: string; responsavel_label: string | null };
export const STATUS_TAREFA_ABERTA = ["Pendente", "Em_Andamento", "EmAndamento", "Atrasada"];
export function detectarTarefasVencidas(tarefas: Tarefa[], hoje: string): Ponto[] {
  const vencidas = tarefas.filter((t) => STATUS_TAREFA_ABERTA.includes(t.status) && t.data_prevista && String(t.data_prevista).slice(0, 10) < hoje);
  if (!vencidas.length) return [];
  const altas = vencidas.filter((t) => t.prioridade === "Alta").length;
  const porResp = topGrupos(vencidas, (t) => t.responsavel_label ?? "Sem responsável", () => 1, 3);
  return [{
    chave: "gestao.tarefas_vencidas", pilar: "Gestão", origem: "regra", severidade: altas >= 3 ? 3 : 2,
    titulo: `${vencidas.length} tarefa(s) operacional(is) vencida(s)${altas ? ` · ${altas} de prioridade alta` : ""}`,
    descricao: `Mais pendências com: ${porResp.map((g) => `${g.chave} (${g.qtd})`).join(", ")}.`,
    metrica: { vencidas: vencidas.length, prioridade_alta: altas, por_responsavel: porResp }, link: "/gestao/planejamento",
  }];
}

// ---------------- Notas de recebimento em aberto ----------------
export type Nota = { id: number; nr_nf: string; rsocial: string | null; dias_em_aberto: number | null; resolvida_em: string | null };
export function detectarNotasPendentes(notas: Nota[]): Ponto[] {
  const abertas = notas.filter((n) => !n.resolvida_em && n0(n.dias_em_aberto) > 7);
  if (!abertas.length) return [];
  const max = Math.max(...abertas.map((n) => n0(n.dias_em_aberto)));
  return [{
    chave: "recebimento.notas_pendentes", pilar: "Suprimentos", origem: "regra", severidade: max > 30 ? 3 : 2,
    titulo: `${abertas.length} nota(s) fiscal(is) sem entrada há mais de 7 dias`,
    descricao: `A mais antiga está há ${max} dias em aberto. Mercadoria sem entrada gera diferença entre físico e sistema.`,
    metrica: { notas: abertas.length, mais_antiga_dias: max }, link: "/suprimentos/notas-pendentes",
  }];
}

// ---------------- Abastecimento: ruptura (meta ≤ 3%) e previsão ----------------
export type Disponibilidade = { data: string; elegivel: boolean; em_ruptura: boolean; venda_perdida_rs: number | null; loja: string };
export function detectarRuptura(linhas: Disponibilidade[], hoje: string, meta = 0.03): Ponto[] {
  const porDia = new Map<string, { eleg: number; rup: number; perdida: number }>();
  for (const l of linhas) {
    if (!l.elegivel) continue;
    const d = String(l.data).slice(0, 10);
    const g = porDia.get(d) ?? { eleg: 0, rup: 0, perdida: 0 };
    g.eleg++; if (l.em_ruptura) { g.rup++; g.perdida += n0(l.venda_perdida_rs); }
    porDia.set(d, g);
  }
  const dias = [...porDia.keys()].sort();
  if (!dias.length) return [];
  const out: Ponto[] = [];
  const ult = dias[dias.length - 1], g = porDia.get(ult)!;
  const taxa = g.eleg ? g.rup / g.eleg : 0;
  if (taxa > meta) {
    const porLoja = topGrupos(linhas.filter((l) => String(l.data).slice(0, 10) === ult && l.elegivel && l.em_ruptura), (l) => l.loja, () => 1, 3);
    out.push({
      chave: "abastecimento.ruptura_acima_meta", pilar: "Abastecimento", origem: "regra", severidade: taxa > meta * 2 ? 3 : 2,
      titulo: `Ruptura de ${pct(taxa)} em ${ult.split("-").reverse().join("/")} (meta ≤ ${pct(meta, 0)})`,
      descricao: `${g.rup} de ${g.eleg} SKUs elegíveis em ruptura, venda perdida estimada de ${brl(g.perdida)}. Lojas mais afetadas: ${porLoja.map((x) => `${x.chave} (${x.qtd})`).join(", ")}.`,
      metrica: { dia: ult, taxa: round4(taxa), em_ruptura: g.rup, elegiveis: g.eleg, venda_perdida: round2(g.perdida), lojas: porLoja }, link: "/abastecimento/dashboard",
    });
  }
  // Previsão: tendência dos últimos 14 dias projetada 5 dias à frente.
  const recentes = dias.filter((d) => diasEntre(d, ult) <= 13);
  const reg = regressao(recentes.map((d) => ({ x: diasEntre(recentes[0], d), y: porDia.get(d)!.eleg ? porDia.get(d)!.rup / porDia.get(d)!.eleg : 0 })));
  if (reg && taxa <= meta) {
    const xFut = diasEntre(recentes[0], addDias(ult, 5));
    const proj = Math.min(1, Math.max(0, reg.a + reg.b * xFut));
    if (proj > meta && reg.b > 0) {
      out.push({
        chave: "abastecimento.previsao_ruptura", pilar: "Abastecimento", origem: "previsao", severidade: 1,
        titulo: `Tendência de ruptura subindo: projeção de ${pct(proj)} em 5 dias`,
        descricao: `Hoje está em ${pct(taxa)}, dentro da meta, mas a tendência dos últimos ${recentes.length} dias aponta estouro da meta de ${pct(meta, 0)}. Antecipe o próximo abastecimento.`,
        metrica: { taxa_atual: round4(taxa), projecao_5d: round4(proj), inclinacao_dia: round4(reg.b), dias_base: recentes.length }, link: "/abastecimento/dashboard",
      });
    }
  }
  return out;
}

// ---------------- aprendizado: peso por detector a partir do feedback ----------------
export type Feedback = { chave: string; nota: number };
/** Peso de 0,3 a 2: cada 👍 soma 0,15 e cada 👎 tira 0,15 (com amortecimento pelo volume). */
export function pesosAprendidos(fb: Feedback[]): Map<string, number> {
  const acc = new Map<string, { pos: number; neg: number }>();
  for (const f of fb) {
    const a = acc.get(f.chave) ?? { pos: 0, neg: 0 };
    if (f.nota > 0) a.pos++; else if (f.nota < 0) a.neg++;
    acc.set(f.chave, a);
  }
  const out = new Map<string, number>();
  for (const [k, a] of acc) out.set(k, Math.min(2, Math.max(0.3, 1 + 0.15 * (a.pos - a.neg) / Math.sqrt(Math.max(1, (a.pos + a.neg) / 4)))));
  return out;
}
/** Prioridade final = severidade × peso aprendido; ordena o radar. */
export function priorizar(pontos: Ponto[], pesos: Map<string, number>) {
  return pontos
    .map((p) => ({ ...p, peso: pesos.get(p.chave) ?? 1, prioridade: round2(p.severidade * (pesos.get(p.chave) ?? 1)) }))
    .sort((a, b) => b.prioridade - a.prioridade || b.severidade - a.severidade);
}

// ---------------- util ----------------
function topGrupos<T>(xs: T[], chave: (x: T) => string, valor: (x: T) => number, n: number) {
  const m = new Map<string, { chave: string; valor: number; qtd: number }>();
  for (const x of xs) { const k = chave(x) || "—"; const g = m.get(k) ?? { chave: k, valor: 0, qtd: 0 }; g.valor += valor(x); g.qtd++; m.set(k, g); }
  return [...m.values()].sort((a, b) => b.valor - a.valor || b.qtd - a.qtd).slice(0, n).map((g) => ({ ...g, valor: round2(g.valor) }));
}
const round2 = (v: number) => Math.round(v * 100) / 100;
const round4 = (v: number) => Math.round(v * 10000) / 10000;
