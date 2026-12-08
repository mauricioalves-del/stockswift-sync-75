// Pilar Ativação: abastecimento dos eventos de ativação a partir do perfil do evento (P, M, G).
// Regras de negócio puras (testáveis) + carga do catálogo de produtos do estoque nativo.
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";

export const SLA_DIAS = 3;
export const PERFIS = ["P", "M", "G"] as const;
export type Perfil = (typeof PERFIS)[number];
export const ROT_PERFIL: Record<Perfil, string> = { P: "Perfil P · evento pequeno", M: "Perfil M · evento médio", G: "Perfil G · evento grande" };
export const ALMOX_ATIVACAO = [
  { codigo: "Alm_PDV_Ativacao", rot: "Ativação PDV" },
  { codigo: "Alm_PDV_Movel_Nacoes", rot: "Ativação 2" },
] as const;
export const rotAlmox = (c: string | null | undefined) => ALMOX_ATIVACAO.find((a) => a.codigo === c)?.rot ?? c ?? "—";

export const STATUS_EVENTO: Record<string, { rot: string; cls: string }> = {
  PLANEJADO: { rot: "Planejado", cls: "bg-slate-100 text-slate-700" },
  ABASTECIMENTO: { rot: "Em abastecimento", cls: "bg-amber-100 text-amber-800" },
  RECEBIDO: { rot: "Recebido no evento", cls: "bg-sky-100 text-sky-800" },
  ENCERRADO: { rot: "Encerrado", cls: "bg-emerald-100 text-emerald-800" },
  CANCELADO: { rot: "Cancelado", cls: "bg-red-100 text-red-700" },
};
export const STATUS_PEDIDO: Record<string, { rot: string; cls: string; passo: number }> = {
  ABERTO: { rot: "Aberto", cls: "bg-slate-100 text-slate-700", passo: 1 },
  AGUARD_COMERCIAL: { rot: "Aguardando comercial", cls: "bg-violet-100 text-violet-800", passo: 2 },
  APROVADO: { rot: "Aprovado · aguardando separação", cls: "bg-indigo-100 text-indigo-800", passo: 3 },
  EM_SEPARACAO: { rot: "Em separação", cls: "bg-amber-100 text-amber-800", passo: 3 },
  SEPARADO: { rot: "Separado", cls: "bg-sky-100 text-sky-800", passo: 4 },
  ENVIADO: { rot: "Expedido", cls: "bg-cyan-100 text-cyan-800", passo: 5 },
  RECEBIDO: { rot: "Recebido", cls: "bg-emerald-100 text-emerald-800", passo: 6 },
  CANCELADO: { rot: "Cancelado", cls: "bg-red-100 text-red-700", passo: 0 },
};
export const ETAPAS = ["Pedido", "Aprovação comercial", "Separação", "Expedição", "Recebimento conferido", "Pós-evento"] as const;

/** Código do produto sem zeros à esquerda (o estoque nativo guarda o código com zeros). */
export const chaveSku = (s: unknown) => String(s ?? "").trim().replace(/^0+(?=\d)/, "");
const num = (v: unknown) => { const n = Number(String(v ?? "").trim().replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
export const r3 = (n: number) => Math.round(n * 1000) / 1000;

export type Produto = { sku: string; descricao: string; unidade: string | null };

/** Catálogo do estoque nativo (código como no sistema), para resolver SKUs digitados ou importados sem zeros. */
export async function carregarCatalogo(): Promise<Map<string, Produto>> {
  const linhas = await fetchAll<{ id_produto: string; descricao: string | null; unidade: string | null }>((f, t) =>
    (supabase as any).from("estoque_sistemico").select("id, id_produto, descricao, unidade").order("id").range(f, t));
  const m = new Map<string, Produto>();
  for (const l of linhas) {
    const k = chaveSku(l.id_produto); if (!k) continue;
    const o = m.get(k);
    if (!o || (!o.descricao && l.descricao)) m.set(k, { sku: String(l.id_produto).trim(), descricao: (l.descricao ?? o?.descricao ?? "").trim(), unidade: l.unidade ?? o?.unidade ?? null });
  }
  return m;
}

// ---------- importação dos perfis ----------
export type LinhaPerfil = { linha: number; perfil: string; sku: string; descricao: string; unidade: string | null; quantidade: number; erros: string[]; aviso?: string };
const pega = (r: Record<string, unknown>, ...nomes: string[]) => {
  const ks = Object.keys(r);
  for (const n of nomes) { const k = ks.find((x) => x.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "") === n); if (k) return r[k]; }
  return "";
};
/** Prévia da planilha de perfis: colunas Perfil, SKU, Produto, Quantidade, Unidade (nomes flexíveis). */
export function prepararPerfis(rows: Record<string, unknown>[], catalogo: Map<string, Produto>): LinhaPerfil[] {
  const vistos = new Set<string>();
  return rows.map((r, i) => {
    const perfil = String(pega(r, "perfil", "perfil do evento", "porte") ?? "").trim().toUpperCase().slice(0, 1);
    const bruto = String(pega(r, "sku", "sku sistema", "codigo", "id_produto", "produto codigo") ?? "").trim();
    const qtd = num(pega(r, "quantidade", "qtd", "qtde", "quantidade padrao"));
    const prod = catalogo.get(chaveSku(bruto));
    const erros: string[] = [];
    if (!PERFIS.includes(perfil as Perfil)) erros.push("perfil deve ser P, M ou G");
    if (!bruto) erros.push("SKU vazio");
    if (!(qtd > 0)) erros.push("quantidade deve ser maior que zero");
    const chave = `${perfil}|${chaveSku(bruto)}`;
    if (bruto && vistos.has(chave)) erros.push("SKU repetido no mesmo perfil");
    vistos.add(chave);
    const descPlanilha = String(pega(r, "produto", "descricao", "descrição") ?? "").trim();
    return {
      linha: i + 2, perfil, sku: prod?.sku ?? bruto, descricao: prod?.descricao || descPlanilha, unidade: prod?.unidade ?? (String(pega(r, "unidade", "un") ?? "").trim() || null),
      quantidade: Number.isFinite(qtd) ? r3(qtd) : 0, erros, aviso: bruto && !prod ? "SKU fora do estoque do sistema" : undefined,
    };
  });
}

// ---------- pedido ----------
/** Sugestão do perfil: padrão do perfil menos o saldo que já está no almox rotativo (nunca negativa). */
export const sugestaoPerfil = (padrao: number, saldo: number) => r3(Math.max(0, padrao - Math.max(0, saldo)));

/** SLA: entrega até 3 dias depois do pedido; alerta quando o evento começa antes disso ou o prazo venceu sem expedição. */
export function situacaoSla(p: { prazo_entrega: string; status: string; enviado_em?: string | null }, dataInicioEvento: string, hoje: string) {
  const expedido = ["ENVIADO", "RECEBIDO"].includes(p.status);
  if (p.status === "CANCELADO") return { t: "—", cls: "text-muted-foreground" };
  if (expedido) {
    const em = (p.enviado_em ?? "").slice(0, 10);
    return em && em > p.prazo_entrega ? { t: `Expedido fora do SLA (${dmy(em)})`, cls: "text-red-600" } : { t: "Expedido no SLA", cls: "text-emerald-700" };
  }
  if (hoje > p.prazo_entrega) return { t: `Atrasado · prazo ${dmy(p.prazo_entrega)}`, cls: "text-red-600 font-semibold" };
  if (dataInicioEvento < p.prazo_entrega) return { t: `Evento antes do SLA (${dmy(p.prazo_entrega)})`, cls: "text-amber-700 font-semibold" };
  return { t: `Entrega até ${dmy(p.prazo_entrega)}`, cls: "text-muted-foreground" };
}
export const dmy = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
export const somaDias = (dia: string, n: number) => { const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ---------- conferências ----------
export type ItemConf = { sku: string; descricao: string; referencia: number; contada: number | null };
/** Totais de uma conferência: itens contados, divergentes e diferença (contado − referência). */
export function resumoConferencia(itens: ItemConf[]) {
  const contados = itens.filter((i) => i.contada !== null);
  const divergentes = contados.filter((i) => Math.abs((i.contada ?? 0) - i.referencia) > 1e-9);
  return { contados: contados.length, pendentes: itens.length - contados.length, divergentes: divergentes.length, diferenca: r3(contados.reduce((s, i) => s + (i.contada! - i.referencia), 0)) };
}
/** Pós-evento: disponível = saldo antes do pedido + recebido; consumo = disponível − restante. */
export const consumoEvento = (disponivel: number, restante: number) => r3(Math.max(0, disponivel - restante));

// ---------- catálogo dos perfis: portfólio aprovado + incluídos − removidos ----------
export type ClassePortfolioRow = { sku: string; descricao: string; classe: string; vigencia: string; registrado_em: string };
export type AjusteCatalogo = { chave: string; id_produto: string; descricao: string | null; unidade: string | null; acao: "INCLUIDO" | "REMOVIDO"; por_nome: string | null; em: string };
export type ItemPerfilRow = { perfil: Perfil; id_produto: string; descricao: string | null; unidade: string | null; quantidade: number };
export type LinhaCatalogo = { sku: string; descricao: string; unidade: string | null; classe: string | null; origem: "PORTFOLIO" | "INCLUIDO" | "PERFIL"; qtd: Record<Perfil, number | null> };

/** Portfólio em vigor na data: última classificação de cada SKU com vigência até a data (REMOVIDO tira o SKU). */
export function portfolioVigente(rows: readonly ClassePortfolioRow[], data: string): Map<string, ClassePortfolioRow> {
  const out = new Map<string, ClassePortfolioRow>(); const vistos = new Set<string>();
  const ord = rows.filter((r) => r.vigencia <= data).sort((a, b) => b.vigencia.localeCompare(a.vigencia) || b.registrado_em.localeCompare(a.registrado_em));
  for (const r of ord) {
    const k = chaveSku(r.sku); if (!k || vistos.has(k)) continue;
    vistos.add(k);
    if (String(r.classe).toUpperCase() !== "REMOVIDO") out.set(k, r);
  }
  return out;
}

/**
 * Lista única dos perfis P/M/G: portfólio vigente, mais os incluídos à mão e os que já têm quantidade em algum perfil,
 * menos os removidos. Quantidades por perfil vêm de ativ_perfis_itens (null = sem quantidade).
 */
export function montarCatalogoPerfis(p: { portfolio: Map<string, ClassePortfolioRow>; ajustes: readonly AjusteCatalogo[]; itens: readonly ItemPerfilRow[]; catalogo?: Map<string, Produto> }): { linhas: LinhaCatalogo[]; removidos: AjusteCatalogo[] } {
  const aj = new Map(p.ajustes.map((a) => [chaveSku(a.chave || a.id_produto), a]));
  const linhas = new Map<string, LinhaCatalogo>();
  const nova = (sku: string, descricao: string, unidade: string | null, classe: string | null, origem: LinhaCatalogo["origem"]): LinhaCatalogo => ({ sku, descricao, unidade, classe, origem, qtd: { P: null, M: null, G: null } });
  for (const [k, r] of p.portfolio) {
    if (aj.get(k)?.acao === "REMOVIDO") continue;
    const c = p.catalogo?.get(k);
    linhas.set(k, nova(c?.sku ?? r.sku, r.descricao || c?.descricao || "", c?.unidade ?? null, r.classe, "PORTFOLIO"));
  }
  for (const [k, a] of aj) {
    if (a.acao !== "INCLUIDO" || linhas.has(k)) continue;
    const c = p.catalogo?.get(k);
    linhas.set(k, nova(a.id_produto, a.descricao || c?.descricao || "", a.unidade ?? c?.unidade ?? null, null, "INCLUIDO"));
  }
  for (const i of p.itens) {
    const k = chaveSku(i.id_produto);
    if (aj.get(k)?.acao === "REMOVIDO") continue;
    let l = linhas.get(k);
    if (!l) { l = nova(i.id_produto, i.descricao ?? p.catalogo?.get(k)?.descricao ?? "", i.unidade, null, "PERFIL"); linhas.set(k, l); }
    l.qtd[i.perfil] = Number(i.quantidade);
    if (!l.unidade && i.unidade) l.unidade = i.unidade;
    if (!l.descricao && i.descricao) l.descricao = i.descricao;
  }
  return {
    linhas: [...linhas.values()].sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR") || a.sku.localeCompare(b.sku)),
    removidos: p.ajustes.filter((a) => a.acao === "REMOVIDO").sort((a, b) => b.em.localeCompare(a.em)),
  };
}

/** Texto digitado na célula de quantidade → número (vazio = null). NaN quando inválido. */
export function lerQuantidade(s: string): number | null {
  const t = s.trim(); if (!t) return null;
  const n = num(t); return Number.isFinite(n) && n >= 0 ? r3(n) : NaN;
}
