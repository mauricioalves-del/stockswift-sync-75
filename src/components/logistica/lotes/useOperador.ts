// Quem faz a rota própria e quanto custa: Nelson (R$/km da tabela) ou motorista terceiro (combustível + desgaste +
// motorista + extras). O lote define o padrão (parametros.rota_operador) e cada rota pode ter o seu motorista.
import { useQuery } from "@tanstack/react-query";
import { sb } from "@/components/logistica/ui";
import { PRECOS_PADRAO, custoRota, lerMotorista, type CustoRota, type Motorista, type PrecosCombustivel } from "@/lib/terceiros";

// equipe: ids dos motoristas na ordem dos carros (carro 1, carro 2…); "NELSON" = Nelson (R$/km)
export type Operador = { tipo: "NELSON" | "TERCEIRO"; equipe: string[] };
export type CustoDaRota = { tipo: "NELSON" | "TERCEIRO"; nome: string; total: number; detalhe: CustoRota | null; motorista: Motorista | null };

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
export const motoristaDaVez = (r: { motorista_id?: string | null; veiculo?: number | null }, equipe: string[]) =>
  r.motorista_id ?? equipe[(Math.max(1, Number(r.veiculo ?? 1)) - 1) % Math.max(1, equipe.length)] ?? "NELSON";
export const rotuloMotorista = (m: Motorista) => `${m.nome}${m.veiculo_modelo ? ` · ${m.veiculo_modelo}` : ""} ${m.motor}${m.combustivel === "ETANOL" ? " etanol" : m.combustivel === "DIESEL" ? " diesel" : ""}`.trim();

export type ResumoMotorista = { id: string; nome: string; rotas: number; dias: number; entregas: number; km: number; horas: number; custo: number };
/** Custo de cada rota e total, conforme quem faz (motorista da rota ou equipe do lote), e resumo por motorista. */
export function useCustoOperador(lote: any, rotas: any[]) {
  const mot = useMotoristas(); const precos = usePrecosCombustivel(); const tarifa = useTarifaNelson();
  const op = operadorDoLote(lote);
  const p = precos.data ?? PRECOS_PADRAO; const t = tarifa.data ?? 1; const ms = mot.data ?? [];
  const porRota: Record<string, CustoDaRota> = {};
  const porMot: Record<string, ResumoMotorista & { _dias: Set<string> }> = {};
  let total = 0;
  for (const r of rotas) {
    const mid = motoristaDaVez(r, op.equipe);
    const m = mid !== "NELSON" ? ms.find((x) => x.id === mid) ?? null : null;
    if (m) { const d = custoRota({ km: r.km_total, duracao_min: r.duracao_min }, m, p); porRota[r.id] = { tipo: "TERCEIRO", nome: m.nome, total: d.total, detalhe: d, motorista: m }; }
    else { const v = Math.round(Number(r.km_total ?? 0) * t * 100) / 100; porRota[r.id] = { tipo: "NELSON", nome: "Nelson", total: v, detalhe: null, motorista: null }; }
    total += porRota[r.id].total;
    const k = m?.id ?? "NELSON";
    const x = (porMot[k] ??= { id: k, nome: m?.nome ?? "Nelson", rotas: 0, dias: 0, entregas: 0, km: 0, horas: 0, custo: 0, _dias: new Set() });
    x.rotas++; x.entregas += Number(r.paradas ?? 0); x.km += Number(r.km_total ?? 0); x.horas += Number(r.duracao_min ?? 0) / 60; x.custo += porRota[r.id].total; if (r.dia) x._dias.add(r.dia);
  }
  const porMotorista: ResumoMotorista[] = Object.values(porMot).map(({ _dias, ...x }) => ({ ...x, dias: _dias.size, custo: Math.round(x.custo * 100) / 100 }));
  const equipe = op.equipe.map((id) => (id === "NELSON" ? null : ms.find((x) => x.id === id) ?? null));
  const mPadrao = equipe.find((m) => m) ?? null;
  const nomes = porMotorista.map((x) => x.nome);
  const rotulo = nomes.length > 1 ? `${nomes.length} motoristas` : nomes.length === 1 ? (nomes[0] === "Nelson" ? "Nelson" : `Terceiro · ${nomes[0]}`)
    : op.equipe.length > 1 ? `${op.equipe.length} motoristas` : op.tipo === "TERCEIRO" ? `Terceiro${mPadrao ? ` · ${mPadrao.nome}` : ""}` : "Nelson";
  const terceiro = rotas.length ? Object.values(porRota).some((c) => c.tipo === "TERCEIRO") : op.tipo === "TERCEIRO";
  return { op, porRota, porMotorista, total: Math.round(total * 100) / 100, rotulo, terceiro, motoristas: ms, precos: p, tarifaNelson: t, equipe, mPadrao, carregando: mot.isLoading };
}
