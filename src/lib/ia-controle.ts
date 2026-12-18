// IA de Controle: regras puras (testáveis) do chat analista.
// A IA só lê dados por ferramentas fixas, numa lista fechada de tabelas, com a sessão do próprio administrador (RLS).
// Toda conta (somas, médias, séries e tendências) é feita aqui, não pela IA.

export const TABELAS_IA: Record<string, string> = {
  estoque_sistemico: "Estoque do sistema por produto, lote e almoxarifado (origem), com validade e custos",
  premium_prioridades: "SKUs premium monitorados (faixa, DOI)",
  solicitacoes_baixa: "Solicitações de baixa (status, solicitante, data)",
  baixa_operacional: "Itens de baixa operacional (produto, lote, quantidade, custo, motivo, aprovações)",
  motivo_baixa: "Cadastro de motivos de baixa",
  atlas_divergencias: "Divergências de inventário (status, almoxarifado, valor estimado, hipóteses)",
  missoes: "Missões de contagem cíclica (status, data de execução)",
  inv_inventarios: "Inventários auditados (status, datas)",
  tarefas_operacionais: "Tarefas e planos de ação (responsável, prazo, status, prioridade)",
  notas_pendentes_recebimento: "Notas fiscais sem entrada (dias em aberto)",
  abast_disponibilidade_diaria: "Disponibilidade/ruptura diária por loja e SKU (meta de ruptura ≤ 3%)",
  abast_pedidos: "Pedidos de abastecimento das lojas (status)",
  requisicoes: "Requisições de materiais (status)",
  ordens_producao: "Ordens de produção",
  classificacao_abc: "Classificação ABC dos produtos",
  atlas_movimentacoes_historico: "Histórico de movimentações de estoque",
  v_kpis_executivo: "KPIs executivos de produção/consumo (perdas, furos de OP)",
  v_matriz_criticidade: "Matriz de criticidade de materiais por mês",
  v_risco_obsoletos: "Risco de obsoletos",
  v_tendencia_mensal: "Tendência mensal consolidada",
  ia_controle_radar: "Pontos do Radar de Atenção calculados pelos detectores",
};

export const OPS = ["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "in", "is_null", "not_null"] as const;
export type Filtro = { coluna: string; op: (typeof OPS)[number]; valor?: string | number | boolean | (string | number)[] | null };

const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;
export function validarTabela(t: string): string {
  if (!Object.prototype.hasOwnProperty.call(TABELAS_IA, t)) throw new Error(`Tabela não permitida: ${t}`);
  return t;
}
export function validarColuna(c: string): string {
  if (!IDENT.test(c)) throw new Error(`Coluna inválida: ${c}`);
  return c;
}

/** Aplica filtros validados numa consulta do supabase-js. */
export function aplicarFiltros<Q extends Record<string, any>>(q: Q, filtros: Filtro[] = []): Q {
  let r: any = q;
  for (const f of filtros.slice(0, 12)) {
    const c = validarColuna(f.coluna);
    switch (f.op) {
      case "eq": r = r.eq(c, f.valor); break;
      case "neq": r = r.neq(c, f.valor); break;
      case "gt": r = r.gt(c, f.valor); break;
      case "gte": r = r.gte(c, f.valor); break;
      case "lt": r = r.lt(c, f.valor); break;
      case "lte": r = r.lte(c, f.valor); break;
      case "ilike": r = r.ilike(c, `%${String(f.valor ?? "").replace(/[%_]/g, "")}%`); break;
      case "in": r = r.in(c, Array.isArray(f.valor) ? f.valor.slice(0, 200) : [f.valor]); break;
      case "is_null": r = r.is(c, null); break;
      case "not_null": r = r.not(c, "is", null); break;
      default: throw new Error(`Operador inválido: ${String((f as Filtro).op)}`);
    }
  }
  return r as Q;
}

export type Medida = { op: "count" | "sum" | "avg" | "min" | "max"; coluna?: string; multiplicar_por?: string };
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Agrupa linhas e calcula a medida (sum pode ser de coluna × outra, ex.: quantidade × custo_unitario). */
export function agregar(linhas: Record<string, unknown>[], agruparPor: string[], medida: Medida, top = 50) {
  const grupos = new Map<string, { grupo: Record<string, unknown>; n: number; soma: number; min: number; max: number }>();
  for (const l of linhas) {
    const chave = agruparPor.map((g) => String(l[g] ?? "—")).join(" | ");
    const v = medida.coluna ? num(l[medida.coluna]) * (medida.multiplicar_por ? num(l[medida.multiplicar_por]) : 1) : 1;
    const g = grupos.get(chave) ?? { grupo: Object.fromEntries(agruparPor.map((c) => [c, l[c] ?? null])), n: 0, soma: 0, min: Infinity, max: -Infinity };
    g.n++; g.soma += v; g.min = Math.min(g.min, v); g.max = Math.max(g.max, v);
    grupos.set(chave, g);
  }
  const valor = (g: { n: number; soma: number; min: number; max: number }) =>
    medida.op === "count" ? g.n : medida.op === "sum" ? g.soma : medida.op === "avg" ? (g.n ? g.soma / g.n : 0) : medida.op === "min" ? g.min : g.max;
  const todos = [...grupos.values()].map((g) => ({ ...g.grupo, valor: r2(valor(g)), linhas: g.n })).sort((a, b) => b.valor - a.valor);
  const total = medida.op === "count" ? linhas.length : medida.op === "sum" ? r2(todos.reduce((s, x) => s + x.valor, 0)) : null;
  return { grupos: todos.slice(0, top), total_grupos: todos.length, total, linhas_lidas: linhas.length };
}

/** Série diária + tendência linear (mínimos quadrados) projetada N dias à frente, limitada a ≥ 0. */
export function serieComTendencia(linhas: Record<string, unknown>[], colunaData: string, medida: Medida, projetarDias = 7) {
  const porDia = new Map<string, number[]>();
  for (const l of linhas) {
    const d = String(l[colunaData] ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const v = medida.coluna ? num(l[medida.coluna]) * (medida.multiplicar_por ? num(l[medida.multiplicar_por]) : 1) : 1;
    porDia.set(d, [...(porDia.get(d) ?? []), v]);
  }
  const dias = [...porDia.keys()].sort();
  const val = (xs: number[]) => medida.op === "count" ? xs.length : medida.op === "avg" ? xs.reduce((s, x) => s + x, 0) / xs.length : medida.op === "min" ? Math.min(...xs) : medida.op === "max" ? Math.max(...xs) : xs.reduce((s, x) => s + x, 0);
  const serie = dias.map((d) => ({ dia: d, valor: r2(val(porDia.get(d)!)) }));
  if (serie.length < 5) return { serie, tendencia: null, aviso: "Histórico insuficiente para tendência (mínimo 5 dias)." };
  const x0 = Date.parse(serie[0].dia);
  const pts = serie.map((p) => ({ x: (Date.parse(p.dia) - x0) / 86400000, y: p.valor }));
  const n = pts.length, sx = pts.reduce((s, p) => s + p.x, 0), sy = pts.reduce((s, p) => s + p.y, 0);
  const sxx = pts.reduce((s, p) => s + p.x * p.x, 0), sxy = pts.reduce((s, p) => s + p.x * p.y, 0);
  const den = n * sxx - sx * sx;
  if (den === 0) return { serie, tendencia: null, aviso: "Sem variação suficiente para tendência." };
  const b = (n * sxy - sx * sy) / den, a = (sy - b * sx) / n;
  const ultimoX = pts[pts.length - 1].x;
  const projecao = Array.from({ length: projetarDias }, (_, i) => {
    const x = ultimoX + i + 1;
    return { dia: new Date(x0 + x * 86400000).toISOString().slice(0, 10), valor: r2(Math.max(0, a + b * x)) };
  });
  return { serie: serie.slice(-60), tendencia: { inclinacao_por_dia: r2(b), direcao: b > 0 ? "subindo" : b < 0 ? "caindo" : "estável" }, projecao };
}

export function instrucoesIA(hoje: string, licoes: string[], resumoRadar: string | null): string {
  return `Você é a Especialista em Controle da Mágio Chocolates (fábrica e lojas de chocolate): controle de estoque, inventário, shelf life, baixas, abastecimento das lojas, recebimento e produção. Fala com administradores do sistema Stock Savvy. Hoje é ${hoje.split("-").reverse().join("/")}.

Como trabalhar:
- Responda em português do Brasil, direto e profissional, em markdown simples (parágrafos curtos, listas e tabelas pequenas quando ajudar).
- NUNCA invente números. Todo número precisa vir de uma ferramenta nesta conversa. Se não conseguir obter, diga o que faltou.
- Para contas, use a ferramenta "agregar" (somas, contagens, médias) ou "tendencia" (séries e projeções); não some de cabeça.
- Antes de filtrar uma tabela que você não conhece, use "descrever_tabela" para ver as colunas.
- Valor de estoque = quantidade × custo_contabil (se vazio ou 0, custo_unitario).
- Sempre que apontar um problema, proponha a solução: o que fazer, quem deveria fazer (área) e em quanto tempo, e qual indicador mostra que resolveu.
- Diferencie fato (dado consultado), inferência (sua interpretação) e recomendação.
- Indique a tela do sistema onde a pessoa acompanha (ex.: /shelf-life/risco, /baixas, /atlas/divergencias, /missoes, /abastecimento/dashboard, /gestao/planejamento).
${licoes.length ? `\nOrientações aprendidas com os administradores (têm prioridade sobre o padrão acima):\n${licoes.map((l) => `- ${l}`).join("\n")}\n` : ""}${resumoRadar ? `\nResumo do Radar de Atenção mais recente:\n${resumoRadar}\n` : ""}`;
}
