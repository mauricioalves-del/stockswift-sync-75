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
