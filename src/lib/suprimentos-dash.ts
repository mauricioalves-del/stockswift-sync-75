// Dashboard Suprimentos — consolida os módulos do pilar (Posição de Estoque, Controle FEFO, Requisições,
// Confirmação de Recebimento, Farol de Recebimento Pendente e Endereçamento WMS) com as mesmas regras de cada tela.
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { diasUteisEntre } from "@/lib/recebimento-transferencias";

const sb = supabase as any;

export type Periodo = "mes_atual" | "30d" | "60d" | "90d" | "tudo";
export const PERIODOS: [Periodo, string][] = [["mes_atual", "Mês atual"], ["30d", "Últimos 30 dias"], ["60d", "Últimos 60 dias"], ["90d", "Últimos 90 dias"], ["tudo", "Todo o histórico"]];

export type LinhaEstoque = { origem: string; id_produto: string; quantidade: number; custo_unitario: number; data_validade: string | null };
export type Requisicao = { numero: string; created_at: string; status: string; valor_total: number; origem_solicitante: string; origem_fornecedora: string; solicitante: string };
export type ChecagemFefo = { data: string; destino: string; status: string; quebra: boolean; id_produto: string; grupo: string };
export type NotaPendente = { nr_nf: string; dt_emissao: string; empresa: string; almox: string; vt_total_item: number | null };
export type Transferencia = { numero_requisicao: string; data: string };
export type Confirmacao = { numero_requisicao: string; data: string; inconforme: boolean };
export type WmsEndereco = { id: string; almoxarifado: string; ativo: boolean };
export type WmsSaldo = { endereco_id: string; codigo_produto: string; quantidade: number };
export type DadosSuprimentos = {
  estoque: LinhaEstoque[]; reqs: Requisicao[]; fefo: ChecagemFefo[]; nfs: NotaPendente[];
  transf: Transferencia[]; confs: Confirmacao[]; wmsEnd: WmsEndereco[]; wmsSaldos: WmsSaldo[]; origens: Map<string, string>;
};

/** Status de requisição ainda em andamento (mesmo conjunto "separável" da tela de Requisições). */
export const REQ_ABERTA = new Set(["ENVIADA", "APROVADA", "AGUARDANDO_SEPARACAO", "EM_SEPARACAO", "SEPARADA_PARCIAL", "SEPARADA_TOTAL"]);
const REQ_ENCERRADA_SEM_ATENDER = new Set(["CANCELADA", "REJEITADA"]);
export const ROT_STATUS: Record<string, string> = {
  ENVIADA: "Enviada", APROVADA: "Aprovada", AGUARDANDO_SEPARACAO: "Aguardando separação", EM_SEPARACAO: "Em separação",
  SEPARADA_TOTAL: "Separada", SEPARADA_PARCIAL: "Separada parcial", NAO_ATENDIDA: "Não atendida", ATENDIDA: "Atendida", CANCELADA: "Cancelada", REJEITADA: "Rejeitada",
};
// Mesmas regras do Controle FEFO: só transferências auditadas e, por padrão, sem embalagens.
const AUDITADO = (s: string) => s !== "Destino (não auditado)";
const EH_EMBALAGEM = (g: string) => g.toLowerCase().startsWith("embalagem");
export const FAIXAS_VALIDADE = ["Vencido", "Até 30 dias", "31 a 60 dias", "61 a 90 dias", "91 a 180 dias", "Acima de 180 dias", "Sem validade"] as const;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const somaDias = (dia: string, n: number) => { const d = new Date(`${dia}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const entreDias = (a: string, b: string) => Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86400000);
const segunda = (dia: string) => { const d = new Date(`${dia}T12:00:00`); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return iso(d); };
const r1 = (n: number) => Math.round(n * 10) / 10;

export function corte(periodo: Periodo, hoje: string): string | null {
  if (periodo === "mes_atual") return `${hoje.slice(0, 7)}-01`;
  const dias = { "30d": 30, "60d": 60, "90d": 90 }[periodo as "30d"];
  return dias ? somaDias(hoje, -dias) : null;
}

export function faixaValidade(validade: string | null, hoje: string): (typeof FAIXAS_VALIDADE)[number] {
  if (!validade) return "Sem validade";
  const d = entreDias(hoje, validade.slice(0, 10));
  if (d < 0) return "Vencido";
  if (d <= 30) return "Até 30 dias";
  if (d <= 60) return "31 a 60 dias";
  if (d <= 90) return "61 a 90 dias";
  if (d <= 180) return "91 a 180 dias";
  return "Acima de 180 dias";
}

export function montarSuprimentos(D: DadosSuprimentos, periodo: Periodo, hoje: string) {
  const c = corte(periodo, hoje);
  const noPeriodo = (dia: string | null | undefined) => !!dia && (!c || dia.slice(0, 10) >= c) && dia.slice(0, 10) <= hoje;
  const nomeOrigem = (cod: string) => D.origens.get(cod) ?? cod;

  // ---------- Posição de Estoque (foto atual) ----------
  const est = D.estoque.filter((e) => e.origem && Number(e.quantidade) > 0);
  const valorLinha = (e: LinhaEstoque) => Number(e.quantidade) * Number(e.custo_unitario || 0);
  const porAlmox = new Map<string, { valor: number; skus: Set<string> }>();
  const porFaixa = new Map<string, { valor: number; lotes: number }>();
  for (const e of est) {
    const a = porAlmox.get(e.origem) ?? { valor: 0, skus: new Set<string>() };
    a.valor += valorLinha(e); a.skus.add(e.id_produto); porAlmox.set(e.origem, a);
    const f = faixaValidade(e.data_validade, hoje);
    const v = porFaixa.get(f) ?? { valor: 0, lotes: 0 }; v.valor += valorLinha(e); v.lotes++; porFaixa.set(f, v);
  }
  const estoqueAlmox = [...porAlmox].map(([almox, v]) => ({ almox, valor: Math.round(v.valor), skus: v.skus.size })).sort((a, b) => b.valor - a.valor);
  const validade = FAIXAS_VALIDADE.map((faixa) => ({ faixa, valor: Math.round(porFaixa.get(faixa)?.valor ?? 0), lotes: porFaixa.get(faixa)?.lotes ?? 0 }));
  const valorEstoque = est.reduce((s, e) => s + valorLinha(e), 0);
  const skusEstoque = new Set(est.map((e) => e.id_produto)).size;
  const vencer30 = validade.find((v) => v.faixa === "Até 30 dias")!;
  const vencido = validade.find((v) => v.faixa === "Vencido")!;

  // ---------- Requisições ----------
  const abertas = D.reqs.filter((r) => REQ_ABERTA.has(r.status))
    .map((r) => ({ ...r, dias: Math.max(0, entreDias(r.created_at.slice(0, 10), hoje)), de: nomeOrigem(r.origem_solicitante), para: nomeOrigem(r.origem_fornecedora) }))
    .sort((a, b) => b.dias - a.dias);
  const reqPer = D.reqs.filter((r) => noPeriodo(r.created_at));
  const atendidas = reqPer.filter((r) => r.status === "ATENDIDA").length;
  const validas = reqPer.filter((r) => !REQ_ENCERRADA_SEM_ATENDER.has(r.status)).length;
  const porSemanaReq = new Map<string, { atendidas: number; abertas: number; canceladas: number; valor: number }>();
  const bucket = (dia: string) => (periodo === "tudo" ? `${dia.slice(0, 7)}-01` : segunda(dia));
  for (const r of reqPer) {
    const k = bucket(r.created_at.slice(0, 10));
    const v = porSemanaReq.get(k) ?? { atendidas: 0, abertas: 0, canceladas: 0, valor: 0 };
    if (r.status === "ATENDIDA") v.atendidas++; else if (REQ_ENCERRADA_SEM_ATENDER.has(r.status) || r.status === "NAO_ATENDIDA") v.canceladas++; else v.abertas++;
    v.valor += Number(r.valor_total) || 0; porSemanaReq.set(k, v);
  }
  const rotBucket = (k: string) => (periodo === "tudo" ? `${k.slice(5, 7)}/${k.slice(2, 4)}` : `${k.slice(8, 10)}/${k.slice(5, 7)}`);
  const reqSerie = [...porSemanaReq].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => ({ rotulo: rotBucket(k), ...v, valor: Math.round(v.valor) }));

  // ---------- Controle FEFO ----------
  const fefoPer = D.fefo.filter((f) => AUDITADO(f.status) && !EH_EMBALAGEM(f.grupo) && noPeriodo(f.data));
  const quebras = fefoPer.filter((f) => f.quebra).length;
  const porSemanaFefo = new Map<string, { auditadas: number; quebras: number }>();
  const porDestino = new Map<string, { auditadas: number; quebras: number }>();
  for (const f of fefoPer) {
    const k = bucket(f.data);
    const s = porSemanaFefo.get(k) ?? { auditadas: 0, quebras: 0 }; s.auditadas++; if (f.quebra) s.quebras++; porSemanaFefo.set(k, s);
    const d = porDestino.get(f.destino || "—") ?? { auditadas: 0, quebras: 0 }; d.auditadas++; if (f.quebra) d.quebras++; porDestino.set(f.destino || "—", d);
  }
  const fefoSerie = [...porSemanaFefo].sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => ({ rotulo: rotBucket(k), ...v, taxa: v.auditadas ? r1((v.quebras / v.auditadas) * 100) : null }));
  const fefoDestino = [...porDestino].map(([destino, v]) => ({ destino, ...v, taxa: v.auditadas ? r1((v.quebras / v.auditadas) * 100) : 0 })).sort((a, b) => b.quebras - a.quebras || b.taxa - a.taxa);

  // ---------- Farol de Recebimento Pendente (foto atual) ----------
  const porNf = new Map<string, { nr_nf: string; dt_emissao: string; empresa: string; almox: string; itens: number; valor: number }>();
  for (const n of D.nfs) {
    const cur = porNf.get(n.nr_nf) ?? { nr_nf: n.nr_nf, dt_emissao: n.dt_emissao, empresa: n.empresa, almox: n.almox, itens: 0, valor: 0 };
    cur.itens++; cur.valor += Number(n.vt_total_item) || 0; if (n.dt_emissao < cur.dt_emissao) cur.dt_emissao = n.dt_emissao; porNf.set(n.nr_nf, cur);
  }
  const nfs = [...porNf.values()].map((n) => ({ ...n, diasUteis: diasUteisEntre(n.dt_emissao, hoje) })).sort((a, b) => b.diasUteis - a.diasUteis);
  const maiorAtraso = nfs.length ? nfs[0].diasUteis : 0;

  // ---------- Confirmação de Recebimento ----------
  const dataReq = new Map<string, string>();
  for (const t of D.transf) if (t.numero_requisicao && t.data) { const cur = dataReq.get(t.numero_requisicao); if (!cur || t.data < cur) dataReq.set(t.numero_requisicao, t.data); }
  const confirmadas = new Map(D.confs.map((c) => [c.numero_requisicao, c]));
  const semConfirmacao = [...dataReq].filter(([n]) => !confirmadas.has(n)).map(([numero, data]) => ({ numero, data, dias: Math.max(0, entreDias(data.slice(0, 10), hoje)) })).sort((a, b) => b.dias - a.dias);
  const transfPer = [...dataReq].filter(([, d]) => noPeriodo(d));
  const confPer = transfPer.map(([n]) => confirmadas.get(n)).filter(Boolean) as Confirmacao[];
  const inconformes = confPer.filter((c) => c.inconforme).length;

  // ---------- Endereçamento WMS (foto atual) ----------
  const endPorId = new Map(D.wmsEnd.map((e) => [e.id, e]));
  const wms = new Map<string, { ativos: number; ocupados: Set<string>; skus: Set<string> }>();
  for (const e of D.wmsEnd) if (e.ativo) { const w = wms.get(e.almoxarifado) ?? { ativos: 0, ocupados: new Set<string>(), skus: new Set<string>() }; w.ativos++; wms.set(e.almoxarifado, w); }
  for (const s of D.wmsSaldos) {
    const e = endPorId.get(s.endereco_id); if (!e || !e.ativo || !(Number(s.quantidade) > 0)) continue;
    const w = wms.get(e.almoxarifado)!; w.ocupados.add(e.id); w.skus.add(s.codigo_produto);
  }
  const wmsAlmox = [...wms].map(([almox, w]) => ({ almox, ativos: w.ativos, ocupados: w.ocupados.size, pct: w.ativos ? r1((w.ocupados.size / w.ativos) * 100) : 0, skus: w.skus.size })).sort((a, b) => a.almox.localeCompare(b.almox));
  const wmsAtivos = wmsAlmox.reduce((s, w) => s + w.ativos, 0), wmsOcup = wmsAlmox.reduce((s, w) => s + w.ocupados, 0);
  const wmsSkus = new Set(D.wmsSaldos.filter((s) => Number(s.quantidade) > 0 && endPorId.get(s.endereco_id)?.ativo).map((s) => s.codigo_produto)).size;

  return {
    kpi: {
      valorEstoque, skusEstoque, almoxEstoque: estoqueAlmox.length,
      vencer30: vencer30.valor, lotesVencer30: vencer30.lotes, vencido: vencido.valor, lotesVencidos: vencido.lotes,
      reqAbertas: abertas.length, valorAbertas: abertas.reduce((s, r) => s + (Number(r.valor_total) || 0), 0), maisAntiga: abertas[0]?.dias ?? null,
      atendimento: validas ? r1((atendidas / validas) * 100) : null, atendidas, validas, reqPeriodo: reqPer.length,
      fefoTaxa: fefoPer.length ? r1((quebras / fefoPer.length) * 100) : null, fefoQuebras: quebras, fefoAuditadas: fefoPer.length,
      nfsPendentes: nfs.length, valorNfs: nfs.reduce((s, n) => s + n.valor, 0), maiorAtraso,
      semConfirmacao: semConfirmacao.length, transfPeriodo: transfPer.length, confPeriodo: confPer.length, inconformes,
      wmsPct: wmsAtivos ? r1((wmsOcup / wmsAtivos) * 100) : null, wmsAtivos, wmsOcup, wmsSkus,
    },
    estoqueAlmox, validade, abertas, reqSerie, fefoSerie, fefoDestino, nfs, semConfirmacao, wmsAlmox,
  };
}
export type ResumoSuprimentos = ReturnType<typeof montarSuprimentos>;

// ---------- carga ----------
const normCod = (v: string) => { const s = String(v ?? "").trim().toUpperCase(); return /^\d+$/.test(s) ? s.padStart(8, "0") : s; };
const chaveJust = (r: { data: string; id_produto: string; doc?: string; lote_movimentado?: string; destino?: string }) => [r.data, r.id_produto, r.doc ?? "", r.lote_movimentado ?? "", r.destino ?? ""].join("|");

export async function carregarSuprimentos(): Promise<DadosSuprimentos> {
  const [estoque, reqs, fefo, justs, grupos, nfs, transf, confs, wmsEnd, wmsSaldos, origens] = await Promise.all([
    fetchAll<any>((f, t) => sb.from("estoque_sistemico").select("id, origem, id_produto, quantidade, custo_unitario, data_validade").order("id").range(f, t)),
    fetchAll<any>((f, t) => sb.from("requisicoes").select("id, numero, created_at, status, valor_total, origem_solicitante, origem_fornecedora, solicitante").order("created_at", { ascending: false }).range(f, t)),
    fetchAll<any>((f, t) => sb.from("checagens_fefo").select("id, data, destino, status, quebra, id_produto, doc, lote_movimentado").order("id").range(f, t)),
    fetchAll<any>((f, t) => sb.from("checagens_fefo_justificativas").select("data, id_produto, doc, lote_movimentado, destino").range(f, t)).catch(() => []),
    fetchAll<any>((f, t) => sb.from("grupo_produtos").select("codigo_produto, grupo").range(f, t)).catch(() => []),
    fetchAll<any>((f, t) => sb.from("notas_transferencia_recebimento").select("id, nr_nf, dt_emissao, empresa, almox, vt_total_item").eq("recebimento", "Pendente").or("nota_cancelada.is.null,nota_cancelada.neq.S").order("id").range(f, t)),
    fetchAll<any>((f, t) => sb.from("v_transferencias_fabrica_loja").select("numero_requisicao, data").order("numero_requisicao").range(f, t)),
    fetchAll<any>((f, t) => sb.from("confirmacoes_recebimento").select("id, numero_requisicao, data, confirmacoes_recebimento_itens(tem_inconformidade)").order("id").range(f, t)),
    fetchAll<any>((f, t) => sb.from("wms_enderecos").select("id, almoxarifado, ativo").order("id").range(f, t)).catch(() => []),
    fetchAll<any>((f, t) => sb.from("wms_saldos").select("id, endereco_id, codigo_produto, quantidade").order("id").range(f, t)).catch(() => []),
    sb.from("origens").select("codigo_origem, descricao").then((r: any) => r.data ?? []).catch(() => []),
  ]);
  // grupo do produto: igual ao Controle FEFO (código exato ou prefixo de 8 dígitos, grupo mais frequente)
  const exato = new Map<string, string>(), cont = new Map<string, Map<string, number>>();
  for (const g of grupos) { const nome = String(g.grupo ?? "").trim(); if (!nome) continue; const cod = normCod(g.codigo_produto); exato.set(cod, nome); const m = cont.get(cod.slice(0, 8)) ?? new Map(); m.set(nome, (m.get(nome) ?? 0) + 1); cont.set(cod.slice(0, 8), m); }
  const prefixo = new Map<string, string>(); for (const [p, m] of cont) prefixo.set(p, [...m].sort((a, b) => b[1] - a[1])[0][0]);
  const grupo = (cod: string) => { const c = normCod(cod); return exato.get(c) ?? prefixo.get(c.slice(0, 8)) ?? "Sem grupo"; };
  const justificadas = new Set(justs.map(chaveJust));
  return {
    estoque: estoque.map((e: any) => ({ origem: e.origem ?? "", id_produto: e.id_produto, quantidade: Number(e.quantidade) || 0, custo_unitario: Number(e.custo_unitario) || 0, data_validade: e.data_validade })),
    reqs: reqs.map((r: any) => ({ ...r, valor_total: Number(r.valor_total) || 0 })),
    fefo: fefo.map((f: any) => ({ data: String(f.data).slice(0, 10), destino: f.destino ?? "", status: f.status ?? "", quebra: !!f.quebra && !justificadas.has(chaveJust(f)), id_produto: f.id_produto, grupo: grupo(f.id_produto) })),
    nfs: nfs.map((n: any) => ({ ...n, dt_emissao: String(n.dt_emissao).slice(0, 10) })),
    transf: transf.filter((t: any) => t.numero_requisicao && t.data).map((t: any) => ({ numero_requisicao: t.numero_requisicao, data: String(t.data).slice(0, 10) })),
    confs: confs.map((c: any) => ({ numero_requisicao: c.numero_requisicao, data: String(c.data).slice(0, 10), inconforme: (c.confirmacoes_recebimento_itens ?? []).some((i: any) => i.tem_inconformidade) })),
    wmsEnd, wmsSaldos: wmsSaldos.map((s: any) => ({ ...s, quantidade: Number(s.quantidade) || 0 })),
    origens: new Map((origens as any[]).map((o) => [o.codigo_origem, o.descricao])),
  };
}
