// Carga das bases do Farol de Movimentados (movimento × conciliação × conferências) para uma janela de datas.
// Usada pelo farol semanal e pela tela de conferência de um almoxarifado/dia.
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { ALMOX_FAROL, movimentoPelaConciliacao, type AlmoxFarol, type ConcLinha, type Conferencia, type MovLinha } from "@/lib/farol-movimentados";

const sb = supabase as any;

export async function carregarMovimentados(ini: string, fim: string) {
  const ATLAS = ALMOX_FAROL.map((a) => a.atlas as string);

  const lerFaixa = <T,>(tab: string, cols: string, campoData: string, almox?: string) => fetchAll<T>((f, t) => {
    let x = sb.from(tab).select(cols).gte(campoData, ini).lte(campoData, `${fim}T23:59:59`);
    if (almox) x = x.in(almox, ATLAS);
    return x.order(campoData).range(f, t);
  });
  const [erp, erpPlanilha, brutas, porLote, hist, divs, lotes, conf, frescor] = await Promise.all([
    lerFaixa<any>("movimentacoes_diarias", "data, desc_almox, id_produto, descricao, qtd, id_lote, desc_movimento", "data"),
    // Planilha do ERP importada aqui no farol (qualquer período). Antes da migration 0057 a tabela não existe: vazio.
    fetchAll<any>((f, t) => sb.from("movimentacoes_erp").select("data, desc_almox, id_produto, descricao, qtd, id_lote, desc_movimento")
      .gte("data", ini).lte("data", fim).not("almox", "is", null).order("data").range(f, t)).catch(() => []),
    lerFaixa<any>("atlas_movimentacoes_brutas", "data, almoxarifado, sku, descricao, operacao, qtd_ent, qtd_sai, saldo", "data", "almoxarifado"),
    lerFaixa<any>("atlas_movimentacoes_lote_diaria", "data, almoxarifado_raw, sku, descricao_produto, quantidade, lote_movimentado", "data"),
    lerFaixa<any>("atlas_movimentacoes_historico", "data_movimento, almoxarifado, sku, origem, lote_importacao_id, entrada, saida, saldo_sistema", "data_movimento", "almoxarifado"),
    lerFaixa<any>("atlas_divergencias", "data_deteccao, almoxarifado, sku, origem, criado_em", "data_deteccao", "almoxarifado"),
    sb.from("atlas_lotes_importacao").select("id, criado_em").gte("criado_em", ini).then((r: any) => (r.data ?? []) as { id: number; criado_em: string }[]),
    sb.from("conferencias_movimentados").select("*").gte("data_movimento", ini).lte("data_movimento", fim).then((r: any) => (r.data ?? []) as Conferencia[]),
    // Última data de cada base por almox, para avisar quando uma base está desatualizada.
    Promise.all(ALMOX_FAROL.flatMap((a) => [
      sb.from("atlas_movimentacoes_brutas").select("data").eq("almoxarifado", a.atlas).order("data", { ascending: false }).limit(1).then((r: any) => ["Livro-caixa", a.id, r.data?.[0]?.data ?? null]),
      sb.from("atlas_movimentacoes_historico").select("data_movimento").eq("almoxarifado", a.atlas).order("data_movimento", { ascending: false }).limit(1).then((r: any) => ["Conciliação Atlas", a.id, r.data?.[0]?.data_movimento ?? null]),
    ])),
  ]);
  const loteEm = new Map<number, string>((lotes as { id: number; criado_em: string }[]).map((l) => [l.id, l.criado_em]));
  // Converte o horário "sem fuso" do Atlas (gravado em horário de Brasília) para ISO.
  const isoSP = (s: string | null | undefined) => (s ? `${String(s).replace(" ", "T").slice(0, 19)}-03:00` : null);
  const mov: MovLinha[] = [
    ...erp,
    ...erpPlanilha,
    ...brutas.filter((b: any) => !String(b.operacao ?? "").toLowerCase().includes("inventario"))
      .map((b: any) => ({ data: b.data, desc_almox: b.almoxarifado, id_produto: b.sku, descricao: b.descricao, qtd: (Number(b.qtd_ent) || 0) + (Number(b.qtd_sai) || 0), desc_movimento: b.operacao, saldo: b.saldo })),
    ...porLote.map((l: any) => ({ data: l.data, desc_almox: l.almoxarifado_raw, id_produto: l.sku, descricao: l.descricao_produto, qtd: Number(l.quantidade) || 0, id_lote: l.lote_movimentado })),
  ];
  const conc: ConcLinha[] = [
    ...hist.filter((h: any) => h.origem !== "fechamento_inventario").map((h: any) => ({ almoxarifado: h.almoxarifado, data: h.data_movimento, sku: h.sku, divergente: false, em: isoSP(loteEm.get(h.lote_importacao_id)), qtd: Math.abs(Number(h.entrada) || 0) + Math.abs(Number(h.saida) || 0), saldo: h.saldo_sistema == null ? null : Number(h.saldo_sistema) })),
    ...divs.filter((d: any) => d.origem !== "fechamento_inventario").map((d: any) => ({ almoxarifado: d.almoxarifado, data: d.data_deteccao, sku: d.sku, divergente: true, em: isoSP(d.criado_em) })),
  ];
  // Dias sem nenhuma base de movimento (ex.: antes da importação diária do ERP): o movimento vem da própria conciliação do Atlas.
  const movAtlas = movimentoPelaConciliacao(mov, conc);
  mov.push(...movAtlas);
  return { mov, conc, conf, frescor: frescor as [string, AlmoxFarol, string | null][], bases: { erp: erp.length + erpPlanilha.length, brutas: brutas.length, lote: porLote.length, atlas: movAtlas.length } };
}
