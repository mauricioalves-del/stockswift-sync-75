// Quem faz a rota própria e quanto custa: Nelson (R$/km da tabela + pedágios) ou motorista terceiro (combustível +
// desgaste + motorista + pedágios + extras). O lote define o padrão (parametros.rota_operador) e cada rota pode ter o seu motorista.
import { useQuery } from "@tanstack/react-query";
import { sb } from "@/components/logistica/ui";
import { PRECOS_PADRAO, precoLitro, custoRota, lerMotorista, type CustoRota, type Motorista, type PrecosCombustivel } from "@/lib/terceiros";
import { valorPedagios, type Praca, type PracaNaRota } from "@/lib/pedagios";
import { grupoEntrega, regiaoDasRotas, type GrupoExec } from "@/lib/cotacao-lote";
import { dividirCentavos } from "@/lib/rateio-rota";

/** Frete da rota própria fechado com o(s) motorista(s) (parametros.rota_fechado), ou null quando vale o calculado. */
export function freteFechado(lote: any): number | null { const n = Number(String(lote?.parametros?.rota_fechado ?? "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; }

// equipe: ids dos motoristas na ordem dos carros (carro 1, carro 2…); "NELSON" = Nelson (R$/km)
export type Operador = { tipo: "NELSON" | "TERCEIRO"; equipe: string[] };
export type CustoDaRota = { tipo: "NELSON" | "TERCEIRO"; nome: string; total: number; detalhe: CustoRota | null; motorista: Motorista | null;
  pedagio: number; pracas: (PracaNaRota & { valor: number | null })[]; semValor: number;
  /** Parte da volta à fábrica (última entrega → origem), já incluída no total. */
  volta: { km: number; combustivel: number; desgaste: number; pedagio: number; total: number } | null;
  /** Custo calculado da rota (antes do frete fechado) e a parte da diferença para o frete fechado que coube a ela. */
  estimado: number; ajuste: number };

/** Praças de pedágio (tabela editável) usadas pelas rotas informadas. */
export function usePedagios(rotas: any[]) {
  const ids = [...new Set(rotas.flatMap((r) => ((r.pedagios ?? []) as PracaNaRota[]).map((p) => p.osm_id)).filter(Boolean))].sort() as string[];
  return useQuery({ queryKey: ["log-pedagios", ids.join(",")], enabled: ids.length > 0, staleTime: 60_000, queryFn: async () => {
    const { data } = await sb.from("log_pedagios").select("*").in("osm_id", ids);
    return ((data ?? []) as any[]).map((p) => ({ ...p, lat: +p.lat, lng: +p.lng, valor_carro: p.valor_carro == null ? null : +p.valor_carro, valor_moto: p.valor_moto == null ? null : +p.valor_moto })) as (Praca & { id: string })[];
  } });
}

export function useMotoristas() {
  return useQuery({ queryKey: ["log-motoristas"], staleTime: 60_000, queryFn: async () => {
    const { data, error } = await sb.from("log_motoristas").select("*").order("nome");
    if (error) throw error;
    return ((data ?? []) as any[]).map((m) => lerMotorista(m));
  } });
}
export function usePrecosCombustivel() {
  return useQuery({ queryKey: ["log-combustivel"], staleTime: 300_000, queryFn: async () => {
    const { data } = await sb.from("app_config").select("valor").eq("chave", "log_combustivel").maybeSingle();
    const v: any = (data as any)?.valor ?? {};
    const n = (x: unknown, d: number) => (Number(x) > 0 ? Number(x) : d);
    return { gasolina: n(v.gasolina, PRECOS_PADRAO.gasolina), etanol: n(v.etanol, PRECOS_PADRAO.etanol), diesel: n(v.diesel, PRECOS_PADRAO.diesel), fonte: String(v.fonte ?? PRECOS_PADRAO.fonte) } as PrecosCombustivel;
  } });
}
export function useTarifaNelson() {
  return useQuery({ queryKey: ["log-tarifa-nelson-km"], staleTime: 300_000, queryFn: async () => {
    const { data } = await sb.from("log_tabelas_frete").select("valor_km, observacao").ilike("observacao", "R$ 1/km%").limit(1);
    return Number((data as any)?.[0]?.valor_km) || 1;
  } });
}

export const operadorDoLote = (lote: any): Operador => {
  const o = lote?.parametros?.rota_operador ?? {};
  const eq: string[] = Array.isArray(o.equipe) && o.equipe.length ? o.equipe.map(String) : o.tipo === "TERCEIRO" && o.motorista_id ? [String(o.motorista_id)] : ["NELSON"];
  return { tipo: eq.some((x) => x !== "NELSON") ? "TERCEIRO" : "NELSON", equipe: eq };
};
/** Quem faz a rota: o motorista escolhido na própria rota ou o da equipe pelo número do carro (carro 1 → 1º da equipe…). */
export const motoristaDaVez = (r: { motorista_id?: string | null; veiculo?: number | null; regiao?: string | null }, equipe: string[]) => {
  if (r.motorista_id) return r.motorista_id;
  // Interior é feito pelos motoristas terceiros da equipe (o Nelson fica só na Grande SP)
  const eq = r.regiao === "INTERIOR" && equipe.some((x) => x !== "NELSON") ? equipe.filter((x) => x !== "NELSON") : equipe;
  return eq[(Math.max(1, Number(r.veiculo ?? 1)) - 1) % Math.max(1, eq.length)] ?? "NELSON";
};
export const rotuloMotorista = (m: Motorista) => `${m.nome}${m.veiculo_modelo ? ` · ${m.veiculo_modelo}` : ""} ${m.motor}${m.combustivel === "ETANOL" ? " etanol" : m.combustivel === "DIESEL" ? " diesel" : ""}`.trim();

export type ResumoMotorista = { id: string; nome: string; rotas: number; dias: number; entregas: number; km: number; horas: number; pedagio: number; custo: number };
/** Custo de cada rota e total, conforme quem faz (motorista da rota ou equipe do lote), e resumo por motorista. */
export function useCustoOperador(lote: any, rotas: any[]) {
  const mot = useMotoristas(); const precos = usePrecosCombustivel(); const tarifa = useTarifaNelson(); const ped = usePedagios(rotas);
  const op = operadorDoLote(lote);
  const p = precos.data ?? PRECOS_PADRAO; const t = tarifa.data ?? 1; const ms = mot.data ?? []; const tabPed = ped.data ?? [];
  const porRota: Record<string, CustoDaRota> = {};
  const porMot: Record<string, ResumoMotorista & { _dias: Set<string> }> = {};
  let total = 0;
  for (const r of rotas) {
    const mid = motoristaDaVez(r, op.equipe);
    const m = mid !== "NELSON" ? ms.find((x) => x.id === mid) ?? null : null;
    const vp = valorPedagios((r.pedagios ?? []) as PracaNaRota[], tabPed, m ? m.tipo_veiculo : "NELSON");
    const kmV = r.km_volta != null ? Number(r.km_volta) : null;
    const pedV = Math.round(vp.itens.filter((x) => x.volta).reduce((s, x) => s + (x.valor ?? 0), 0) * 100) / 100;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const volta = kmV == null ? null : m
      ? (() => { const comb = r2((m.consumo_km_l > 0 ? kmV / m.consumo_km_l : 0) * precoLitro(p, m.combustivel)); const desg = r2(kmV * m.custo_km_desgaste); return { km: kmV, combustivel: comb, desgaste: desg, pedagio: pedV, total: r2(comb + desg + pedV) }; })()
      : { km: kmV, combustivel: r2(kmV * t), desgaste: 0, pedagio: pedV, total: r2(kmV * t + pedV) };
    const pedx = { pedagio: vp.total, pracas: vp.itens, semValor: vp.semValor, volta };
    if (m) { const d = custoRota({ km: r.km_total, duracao_min: r.duracao_min, pedagio: vp.total }, m, p); porRota[r.id] = { tipo: "TERCEIRO", nome: m.nome, total: d.total, detalhe: d, motorista: m, ...pedx, estimado: d.total, ajuste: 0 }; }
    else { const v = Math.round((Number(r.km_total ?? 0) * t + vp.total) * 100) / 100; porRota[r.id] = { tipo: "NELSON", nome: "Nelson", total: v, detalhe: null, motorista: null, ...pedx, estimado: v, ajuste: 0 }; }
    total += porRota[r.id].total;
  }
  // frete fechado: a diferença para o calculado é distribuída entre as rotas na proporção do custo calculado de cada uma
  const estimado = Math.round(total * 100) / 100; const fechado = rotas.length ? freteFechado(lote) : null;
  if (fechado != null && estimado > 0) {
    const ids = rotas.map((r) => r.id); const dif = Math.round((fechado - estimado) * 100) / 100, sinal = dif < 0 ? -1 : 1;
    const partes = dividirCentavos(Math.abs(dif), ids.map((id) => porRota[id].estimado)).map((v) => v * sinal);
    ids.forEach((id, k) => { const c = porRota[id]; c.ajuste = partes[k]; c.total = Math.round((c.estimado + partes[k]) * 100) / 100; });
    total = fechado;
  }
  for (const r of rotas) {
    const mid = motoristaDaVez(r, op.equipe);
    const m = mid !== "NELSON" ? ms.find((x) => x.id === mid) ?? null : null;
    const k = m?.id ?? "NELSON";
    const x = (porMot[k] ??= { id: k, nome: m?.nome ?? "Nelson", rotas: 0, dias: 0, entregas: 0, km: 0, horas: 0, pedagio: 0, custo: 0, _dias: new Set() });
    x.rotas++; x.entregas += Number(r.paradas ?? 0); x.km += Number(r.km_total ?? 0); x.horas += Number(r.duracao_min ?? 0) / 60; x.custo += porRota[r.id].total; x.pedagio += porRota[r.id].pedagio; if (r.dia) x._dias.add(r.dia);
  }
  const porMotorista: ResumoMotorista[] = Object.values(porMot).map(({ _dias, ...x }) => ({ ...x, dias: _dias.size, custo: Math.round(x.custo * 100) / 100 }));
  const equipe = op.equipe.map((id) => (id === "NELSON" ? null : ms.find((x) => x.id === id) ?? null));
  const mPadrao = equipe.find((m) => m) ?? null;
  const nomes = porMotorista.map((x) => x.nome);
  const rotulo = nomes.length > 1 ? `${nomes.length} motoristas` : nomes.length === 1 ? (nomes[0] === "Nelson" ? "Nelson" : `Terceiro · ${nomes[0]}`)
    : op.equipe.length > 1 ? `${op.equipe.length} motoristas` : op.tipo === "TERCEIRO" ? `Terceiro${mPadrao ? ` · ${mPadrao.nome}` : ""}` : "Nelson";
  const terceiro = rotas.length ? Object.values(porRota).some((c) => c.tipo === "TERCEIRO") : op.tipo === "TERCEIRO";
  const pedagioTotal = Math.round(Object.values(porRota).reduce((a, c) => a + c.pedagio, 0) * 100) / 100;
  const pedSemValor = Object.values(porRota).reduce((a, c) => a + c.semValor, 0);
  return { op, porRota, porMotorista, estimado, fechado: fechado != null && estimado > 0 ? fechado : null, pedagioTotal, pedSemValor, pracasTabela: tabPed, total: Math.round(total * 100) / 100, rotulo, terceiro, motoristas: ms, precos: p, tarifaNelson: t, equipe, mPadrao, carregando: mot.isLoading };
}

/** Custo da rota própria por grupo (Grande SP / interior): cada rota conta inteira no grupo da sua região. */
export type CustoGrupo = { custo: number; km: number; pedagio: number; rotas: number };
export function custoPorGrupo(rotas: any[], porRota: Record<string, { total: number; pedagio: number }>, itens: any[]) {
  const out: Record<GrupoExec, CustoGrupo> = { FORA_SP: { custo: 0, km: 0, pedagio: 0, rotas: 0 }, INTERIOR_SP: { custo: 0, km: 0, pedagio: 0, rotas: 0 }, GRANDE_SP: { custo: 0, km: 0, pedagio: 0, rotas: 0 } };
  for (const r of rotas) {
    const ps = itens.filter((i) => i.rota_id === r.id); if (!ps.length) continue;
    const reg = regiaoDasRotas(rotas);
    const n: Partial<Record<GrupoExec, number>> = {}; for (const i of ps) { const g = grupoEntrega(i, reg); n[g] = (n[g] ?? 0) + 1; }
    for (const [g, k] of Object.entries(n) as [GrupoExec, number][]) {
      const f = k / ps.length; const o = out[g];
      o.custo += (porRota[r.id]?.total ?? 0) * f; o.pedagio += (porRota[r.id]?.pedagio ?? 0) * f; o.km += Number(r.km_total ?? 0) * f; o.rotas++;
    }
  }
  for (const o of Object.values(out)) { o.custo = Math.round(o.custo * 100) / 100; o.pedagio = Math.round(o.pedagio * 100) / 100; o.km = Math.round(o.km * 10) / 10; }
  return out;
}
