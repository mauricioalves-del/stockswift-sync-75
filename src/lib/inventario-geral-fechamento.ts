// Contagem de Inventário → fechamento oficial do Atlas. Monta, a partir da contagem final (recontagem quando houve),
// a mesma estrutura da planilha "Conciliação Contábil x Físico" e usa o importador oficial: custo contábil na data,
// recorrência, divergências com investigação do motor, histórico, ações de pós-inventário e assinaturas.
import { supabase } from "@/integrations/supabase/client";
import { ABA_FECHAMENTO, importarFechamento, type ResultadoFechamento } from "./atlas-fechamento";
import { carregarContexto, type Planilha } from "./atlas-importar";

const sb = supabase as any;
const CAB = ["Grupo", "Produto", "Descrição", "Almoxarifado", "Unid.", "Qtd.", "Contagem 1", "Status", "Resumo", "Obs", "Data"];

export type ItemInvFech = { codigo_produto: string; descricao: string | null; grupo: string | null; unidade: string | null; lote: string; qtd_sistema: number; qtd_contagem: number | null; qtd_final: number | null; divergente: boolean | null; qtd_recontagem: number | null; identificado_recontagem: boolean | null; origem_item: string; observacao: string | null; dupla_recontagem: string | null };

/** Uma linha por SKU (soma dos lotes): sistema × contagem final oficial. */
export function linhasDoInventario(itens: ItemInvFech[], almoxarifado: string, data: Date): unknown[][] {
  const por = new Map<string, ItemInvFech[]>();
  for (const i of itens) por.set(i.codigo_produto, [...(por.get(i.codigo_produto) ?? []), i]);
  const linhas: unknown[][] = [CAB];
  for (const [sku, ls] of por) {
    const sis = Math.round(ls.reduce((s, l) => s + Number(l.qtd_sistema || 0), 0) * 10000) / 10000;
    const cont = Math.round(ls.reduce((s, l) => s + Number(l.qtd_final ?? l.qtd_contagem ?? 0), 0) * 10000) / 10000;
    const recont = ls.filter((l) => l.qtd_recontagem != null);
    const resumo = [
      recont.length ? `Recontado${recont[0].dupla_recontagem ? ` pela ${recont[0].dupla_recontagem}` : ""} · identificado na 2ª contagem: ${recont.some((l) => l.identificado_recontagem) ? "Sim" : "Não"}` : null,
      ls.some((l) => l.origem_item === "manual") ? "Incluído manualmente na contagem" : null,
      ls.length > 1 ? `${ls.length} lotes` : null,
    ].filter(Boolean).join(" · ") || null;
    const obs = [...new Set(ls.map((l) => l.observacao).filter(Boolean))].join(" | ") || null;
    linhas.push([ls[0].grupo, sku, ls[0].descricao, almoxarifado, ls[0].unidade, sis, cont, Math.abs(cont - sis) < 0.0001 ? "Sem divergência" : "Divergência", resumo, obs, data]);
  }
  return linhas;
}

/** Gera o fechamento oficial de um inventário finalizado (uma única vez). */
export async function gerarFechamentoOficial(invId: string, progresso?: (t: string) => void): Promise<ResultadoFechamento> {
  const { data: inv, error } = await sb.from("inv_inventarios").select("*").eq("id", invId).single();
  if (error) throw error;
  if (inv.so_grupos_duplas) throw new Error("Contagem cíclica de grupo não gera fechamento oficial: é uma lista de conferência.");
  if (inv.status !== "finalizado") throw new Error("Finalize o inventário antes de gerar o fechamento oficial.");
  if (inv.fechamento_id) throw new Error(`Este inventário já gerou o fechamento #${inv.fechamento_id}.`);
  const adm = await sb.rpc("inv_sou_admin");
  if (adm.data !== true) throw new Error("Somente o Administrador gera o fechamento oficial do inventário.");
  progresso?.("lendo a contagem final…");
  const itens: any[] = [];
  for (let de = 0; ; de += 1000) {
    const r = await sb.from("inv_itens").select("codigo_produto, descricao, grupo, unidade, lote, qtd_sistema, qtd_contagem, qtd_final, divergente, qtd_recontagem, identificado_recontagem, origem_item, observacao, dupla_recontagem_id, custo_unitario").eq("inventario_id", invId).order("codigo_produto").range(de, de + 999);
    if (r.error) throw r.error; itens.push(...(r.data ?? [])); if (!r.data || r.data.length < 1000) break;
  }
  if (!itens.length) throw new Error("O inventário não tem itens.");
  const { data: duplas } = await sb.from("inv_duplas").select("id, nome").eq("inventario_id", invId);
  const nome = new Map(((duplas ?? []) as any[]).map((d) => [d.id, d.nome]));
  const d = new Date(inv.data_geracao); const dataInv = new Date(d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) + "T12:00:00");
  const linhas = linhasDoInventario(itens.map((i) => ({ ...i, dupla_recontagem: nome.get(i.dupla_recontagem_id) ?? null })), inv.almoxarifado, dataInv);
  const planilha: Planilha = { abas: [ABA_FECHAMENTO], ler: () => linhas };
  const ctx = await carregarContexto();
  // sem custo contábil nem de cadastro: usa o custo da lista do inventário (origem INVENTARIO), em vez de zerar o valor
  const reserva = new Map<string, number>();
  for (const i of itens) { const k = String(i.codigo_produto ?? "").trim().replace(/^0+/, ""); const c = Number(i.custo_unitario); if (c > 0 && !reserva.has(k)) reserva.set(k, c); }
  const res = await importarFechamento(planilha, `Contagem de Inventário #${inv.numero} · ${inv.titulo}`, ABA_FECHAMENTO, ctx, progresso, reserva);
  const vinc = await sb.from("inv_inventarios").update({ fechamento_id: res.fechamentoId, fechamento_gerado_em: new Date().toISOString() }).eq("id", invId);
  if (vinc.error) throw vinc.error;
  return res;
}

/** Reflete no fechamento oficial já gerado a contagem final atual (ex.: conciliação de faturamento aplicada depois). */
export async function sincronizarFechamentoOficial(invId: string, numero: number): Promise<number> {
  const { data: fs } = await sb.from("atlas_fechamentos_inventario").select("id").like("arquivo_origem", `Contagem de Inventário #${numero} ·%`).order("id", { ascending: false }).limit(1);
  const fid = fs?.[0]?.id; if (!fid) return 0;
  const itens: any[] = [];
  for (let de = 0; ; de += 1000) {
    const r = await sb.from("inv_itens").select("codigo_produto, qtd_contagem, qtd_final").eq("inventario_id", invId).order("id").range(de, de + 999);
    if (r.error) throw r.error; itens.push(...(r.data ?? [])); if (!r.data || r.data.length < 1000) break;
  }
  const cont = new Map<string, number>();
  for (const i of itens) cont.set(i.codigo_produto, (cont.get(i.codigo_produto) ?? 0) + Number(i.qtd_final ?? i.qtd_contagem ?? 0));
  const { data: linhas, error } = await sb.from("atlas_itens_fechamento").select("id, sku, qtd_sistema, qtd_contagem, custo_unitario_usado, divergencia_id").eq("fechamento_id", fid);
  if (error) throw error;
  let mudou = 0;
  for (const l of linhas ?? []) {
    const c = cont.get(l.sku); if (c == null) continue;
    const novo = Math.round(c * 10000) / 10000; if (Math.abs(novo - Number(l.qtd_contagem)) < 0.0001) continue;
    const sis = Number(l.qtd_sistema) || 0; const div = Math.round((novo - sis) * 10000) / 10000; const divergente = Math.abs(div) >= 0.0001;
    const valor = divergente ? Math.round(Math.abs(div) * (Number(l.custo_unitario_usado) || 0) * 100) / 100 : 0;
    await sb.from("atlas_itens_fechamento").update({ qtd_contagem: novo, divergencia_qtd: div, valor_estimado: valor, divergente, percentual_acuracia: sis ? Math.min(novo, sis) / sis : divergente ? null : 1 }).eq("id", l.id);
    if (l.divergencia_id) await sb.from("atlas_divergencias").update({ saldo_fisico: novo, divergencia_qtd: div, valor_estimado: valor, status: divergente ? "Aberta" : "Resolvida" }).eq("id", l.divergencia_id);
    mudou++;
  }
  if (mudou) {
    const { data: t } = await sb.from("atlas_itens_fechamento").select("valor_estimado").eq("fechamento_id", fid).eq("divergente", true);
    await sb.from("atlas_fechamentos_inventario").update({ total_divergentes: (t ?? []).length, valor_total_divergente: Math.round((t ?? []).reduce((s: number, x: any) => s + Math.abs(Number(x.valor_estimado) || 0), 0) * 100) / 100 }).eq("id", fid);
  }
  return mudou;
}
