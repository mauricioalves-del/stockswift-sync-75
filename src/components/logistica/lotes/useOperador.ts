// Quem faz a rota própria e quanto custa: Nelson (R$/km da tabela) ou motorista terceiro (combustível + desgaste +
// motorista + extras). O lote define o padrão (parametros.rota_operador) e cada rota pode ter o seu motorista.
import { useQuery } from "@tanstack/react-query";
import { sb } from "@/components/logistica/ui";
import { PRECOS_PADRAO, custoRota, lerMotorista, type CustoRota, type Motorista, type PrecosCombustivel } from "@/lib/terceiros";

export type Operador = { tipo: "NELSON" | "TERCEIRO"; motorista_id?: string | null };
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
  const o = lote?.parametros?.rota_operador;
  return o?.tipo === "TERCEIRO" ? { tipo: "TERCEIRO", motorista_id: o.motorista_id ?? null } : { tipo: "NELSON" };
};
export const rotuloMotorista = (m: Motorista) => `${m.nome}${m.veiculo_modelo ? ` · ${m.veiculo_modelo}` : ""} ${m.motor}${m.combustivel === "ETANOL" ? " etanol" : m.combustivel === "DIESEL" ? " diesel" : ""}`.trim();

/** Custo de cada rota e total, conforme quem faz (padrão do lote ou motorista da rota). */
export function useCustoOperador(lote: any, rotas: any[]) {
  const mot = useMotoristas(); const precos = usePrecosCombustivel(); const tarifa = useTarifaNelson();
  const op = operadorDoLote(lote);
  const p = precos.data ?? PRECOS_PADRAO; const t = tarifa.data ?? 1; const ms = mot.data ?? [];
  const porRota: Record<string, CustoDaRota> = {};
  let total = 0;
  for (const r of rotas) {
    const mid = r.motorista_id ?? (op.tipo === "TERCEIRO" ? op.motorista_id : null);
    const m = mid ? ms.find((x) => x.id === mid) ?? null : null;
    if (m) { const d = custoRota({ km: r.km_total, duracao_min: r.duracao_min }, m, p); porRota[r.id] = { tipo: "TERCEIRO", nome: m.nome, total: d.total, detalhe: d, motorista: m }; }
    else { const v = Math.round(Number(r.km_total ?? 0) * t * 100) / 100; porRota[r.id] = { tipo: "NELSON", nome: "Nelson", total: v, detalhe: null, motorista: null }; }
    total += porRota[r.id].total;
  }
  const nomes = [...new Set(Object.values(porRota).map((c) => c.nome))];
  const mPadrao = op.tipo === "TERCEIRO" && op.motorista_id ? ms.find((x) => x.id === op.motorista_id) ?? null : null;
  const rotulo = nomes.length > 1 ? "Rota própria (vários)" : nomes.length === 1 ? (nomes[0] === "Nelson" ? "Nelson" : `Terceiro · ${nomes[0]}`) : op.tipo === "TERCEIRO" ? `Terceiro${mPadrao ? ` · ${mPadrao.nome}` : ""}` : "Nelson";
  const terceiro = rotas.length ? Object.values(porRota).some((c) => c.tipo === "TERCEIRO") : op.tipo === "TERCEIRO";
  return { op, porRota, total: Math.round(total * 100) / 100, rotulo, terceiro, motoristas: ms, precos: p, tarifaNelson: t, mPadrao, carregando: mot.isLoading };
}
