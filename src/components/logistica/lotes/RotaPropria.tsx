// Rota própria (carro da Mágio) para as entregas da Grande SP do lote: período de entrega (início/fim), dias da semana,
// jornada e tempo por parada → rotas por dia, com horário previsto por entrega, mapa e links do Google Maps.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ChevronDown, ChevronRight, Loader2, MapPin, Route as RouteIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Campo, CardKpi, dataBR, inputCls, nf, sb } from "@/components/logistica/ui";
import { geocodificarItemLote, planejarRotasLote } from "@/lib/rota-propria.functions";
import { CONFIG_ROTA_PADRAO, diasDoPeriodo, lerConfigRota, linksGoogleMaps, type ConfigRota } from "@/lib/rota-propria";
import { CORES_ROTA, MapaRotas, type RotaMapa } from "./MapaRotas";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const diaSemana = (d: string) => DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()];
const horas = (min: number | null | undefined) => (min == null ? "—" : `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`);

export function RotaPropria({ lote, itens, onAtualizar }: { lote: any; itens: any[]; onAtualizar: () => Promise<void> | void }) {
  const geo = useServerFn(geocodificarItemLote); const plan = useServerFn(planejarRotasLote);
  const salvo = lerConfigRota(lote?.parametros?.rota ?? {}, hojeSP());
  const [cfg, setCfg] = useState<ConfigRota>(lote?.parametros?.rota ? salvo : CONFIG_ROTA_PADRAO(hojeSP()));
  const [prog, setProg] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const origemQ = useQuery({ queryKey: ["log-origem-fabrica"], queryFn: async () => ((await sb.rpc("log_origem_fabrica")).data ?? null) as any });
  const rotasQ = useQuery({ queryKey: ["log-lote-rotas", lote?.id], enabled: !!lote?.id, queryFn: async () => ((await sb.from("log_lote_rotas").select("*").eq("lote_id", lote.id).order("ordem")).data ?? []) as any[] });
  const rotas = rotasQ.data ?? [];
  const proprias = itens.filter((i) => i.modo === "ROTA_PROPRIA");
  const semMapa = proprias.filter((i) => i.lat == null);
  const porRota = useMemo(() => { const m: Record<string, any[]> = {}; for (const i of proprias) if (i.rota_id) (m[i.rota_id] ??= []).push(i); for (const k in m) m[k].sort((a, b) => a.rota_seq - b.rota_seq); return m; }, [proprias]);
  const origem = origemQ.data?.lat ? { lat: +origemQ.data.lat, lng: +origemQ.data.lng, nome: origemQ.data.nome } : null;
  const diasPeriodo = diasDoPeriodo(cfg);
  const kmTotal = rotas.reduce((s, r) => s + Number(r.km_total ?? 0), 0);
  const semDia = rotas.filter((r) => !r.dia).length; const acima = rotas.filter((r) => r.acima_jornada).length;
  const rotulo = (i: any) => `${i.cliente ? `${i.cliente} · ` : ""}${[i.endereco, i.numero].filter(Boolean).join(", ")}`;
  const mapaRotas: RotaMapa[] = useMemo(() => rotas.map((r) => ({ id: r.id, ordem: r.ordem, geometria: r.geometria, paradas: (porRota[r.id] ?? []).filter((i) => i.lat != null).map((i) => ({ seq: i.rota_seq, lat: +i.lat, lng: +i.lng, rotulo: rotulo(i) })) })), [rotas, porRota]);
  const soltos = useMemo(() => proprias.filter((i) => !i.rota_id && i.lat != null).map((i) => ({ lat: +i.lat, lng: +i.lng, rotulo: rotulo(i) })), [proprias]);

  async function planejar() {
    if (!proprias.length) { toast.error("Nenhuma entrega marcada como rota própria."); return; }
    if (!diasPeriodo.length) { toast.error("O período não tem nenhum dia de entrega marcado."); return; }
    try {
      const falta = proprias.filter((i) => i.lat == null);
      for (let k = 0; k < falta.length; k++) { setProg(`Localizando endereços ${k + 1}/${falta.length}…`); try { await geo({ data: { itemId: falta[k].id } }); } catch { /* segue: fica sem mapa */ } }
      setProg("Montando as rotas…");
      const r = await plan({ data: { loteId: lote.id, config: cfg } });
      await onAtualizar(); await rotasQ.refetch();
      const msg = `${r.rotas} rota(s) em ${r.dias_usados} de ${r.dias_periodo} dia(s) · ${nf(r.km_total, 1)} km`;
      if (r.sem_dia) toast.warning(`${msg}. ${r.sem_dia} rota(s) não couberam no período: aumente o prazo, os carros ou a jornada.`);
      else toast.success(msg + (r.sem_mapa ? ` · ${r.sem_mapa} endereço(s) sem localização ficaram fora` : ""));
    } catch (e: any) { toast.error(e?.message ?? "Não consegui montar as rotas."); }
    finally { setProg(null); }
  }

  const num = (k: keyof ConfigRota, v: string) => setCfg({ ...cfg, [k]: v === "" ? "" : Number(v.replace(",", ".")) } as any);
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8">
      <Campo l="Início das entregas"><input type="date" className={inputCls} value={cfg.inicio} onChange={(e) => setCfg({ ...cfg, inicio: e.target.value })} /></Campo>
      <Campo l="Fim (prazo)"><input type="date" className={inputCls} value={cfg.fim} onChange={(e) => setCfg({ ...cfg, fim: e.target.value })} /></Campo>
      <Campo l="Saída da fábrica"><input type="time" className={inputCls} value={cfg.saida} onChange={(e) => setCfg({ ...cfg, saida: e.target.value })} /></Campo>
      <Campo l="Jornada máx. (h)"><input className={inputCls} inputMode="decimal" value={String(cfg.jornada_h)} onChange={(e) => num("jornada_h", e.target.value)} /></Campo>
      <Campo l="Min. por entrega"><input className={inputCls} inputMode="numeric" value={String(cfg.parada_min)} onChange={(e) => num("parada_min", e.target.value)} /></Campo>
      <Campo l="Carros por dia"><input className={inputCls} inputMode="numeric" value={String(cfg.veiculos)} onChange={(e) => num("veiculos", e.target.value)} /></Campo>
      <Campo l="Máx. entregas/rota (0 = livre)"><input className={inputCls} inputMode="numeric" value={String(cfg.max_paradas)} onChange={(e) => num("max_paradas", e.target.value)} /></Campo>
      <Campo l="Folga de trânsito (%)"><input className={inputCls} inputMode="numeric" value={String(cfg.folga_transito_pct)} onChange={(e) => num("folga_transito_pct", e.target.value)} /></Campo>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <div className="text-[11px] font-semibold text-muted-foreground">Dias de entrega
        <div className="mt-1 flex gap-1">{DIAS.map((d, k) => { const on = cfg.dias_semana.includes(k); return <button key={d} type="button" onClick={() => setCfg({ ...cfg, dias_semana: on ? cfg.dias_semana.filter((x) => x !== k) : [...cfg.dias_semana, k].sort() })} className={`h-8 rounded-md border px-2 text-xs ${on ? "border-slate-900 bg-slate-900 text-white" : "bg-background"}`}>{d}</button>; })}</div></div>
      <Campo l="Distribuição"><select className={inputCls} value={cfg.distribuir} onChange={(e) => setCfg({ ...cfg, distribuir: e.target.value as any })}><option value="cedo">O quanto antes (menos dias e km)</option><option value="equilibrar">Equilibrar no período (menos entregas por dia)</option></select></Campo>
      <Button onClick={() => void planejar()} disabled={!!prog || !lote}>{prog ? <Loader2 className="size-4 animate-spin" /> : <RouteIcon className="size-4" />}{prog ?? (rotas.length ? "Replanejar rotas" : "Planejar rotas")}</Button>
      <span className="text-[11px] text-muted-foreground">{diasPeriodo.length} dia(s) de entrega no período · {proprias.length} entrega(s) de rota própria{semMapa.length ? ` · ${semMapa.length} ainda sem localização (localizo ao planejar)` : ""}</span>
    </div>

    {rotas.length > 0 && <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <CardKpi t="Rotas" v={nf(rotas.length)} sub={`${new Set(rotas.map((r) => r.dia).filter(Boolean)).size} dia(s) usados`} borda="border-l-sky-500" />
        <CardKpi t="Entregas roteirizadas" v={nf(Object.values(porRota).reduce((s, l) => s + l.length, 0))} sub={`de ${proprias.length} de rota própria`} />
        <CardKpi t="Km total (ida e volta)" v={nf(kmTotal, 1)} sub={rotas.length ? `média ${nf(kmTotal / rotas.length, 1)} km/rota` : ""} />
        <CardKpi t="Tempo médio por rota" v={horas(rotas.reduce((s, r) => s + (r.duracao_min ?? 0), 0) / rotas.length)} sub={`saída ${lote?.parametros?.rota?.saida ?? cfg.saida}`} />
        <CardKpi t="Alertas" v={nf(semDia + acima)} sub={semDia || acima ? `${semDia} fora do prazo · ${acima} acima da jornada` : "tudo dentro do prazo"} borda={semDia || acima ? "border-l-amber-500" : "border-l-emerald-500"} />
      </div>
      <MapaRotas origem={origem} rotas={mapaRotas} soltos={soltos} />
      <div className="space-y-2">{rotas.map((r) => {
        const ps = porRota[r.id] ?? []; const cor = CORES_ROTA[(r.ordem - 1) % CORES_ROTA.length]; const open = aberta === r.id;
        const links = origem ? linksGoogleMaps(origem, ps.filter((i) => i.lat != null).map((i) => ({ lat: +i.lat, lng: +i.lng }))) : [];
        return <div key={r.id} className="rounded-lg border">
          <button type="button" onClick={() => setAberta(open ? null : r.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-2.5 text-left text-sm">
            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            <span className="inline-block size-3 rounded-full" style={{ background: cor }} />
            <b>Rota {r.ordem}</b>
            <span className={r.dia ? "" : "font-semibold text-red-700"}>{r.dia ? `${diaSemana(r.dia)} ${dataBR(r.dia)}` : "Não coube no período"}</span>
            {r.veiculo > 1 && <span className="text-muted-foreground">carro {r.veiculo}</span>}
            <span className="text-muted-foreground">{r.paradas} entrega(s) · {nf(r.km_total, 1)} km · {r.saida} → {r.retorno} ({horas(r.duracao_min)})</span>
            {r.acima_jornada && <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertTriangle className="size-3.5" />acima da jornada</span>}
          </button>
          {open && <div className="border-t p-2">
            <div className="mb-2 flex flex-wrap gap-2 text-xs">{links.map((l, k) => <a key={k} href={l} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted"><MapPin className="size-3.5" />Google Maps{links.length > 1 ? ` · trecho ${k + 1}/${links.length}` : ""}</a>)}</div>
            <table className="w-full text-sm"><thead><tr className="text-left text-[10px] uppercase text-muted-foreground"><th className="p-1">#</th><th className="p-1">Previsto</th><th className="p-1">Cliente / endereço</th><th className="p-1">Bairro · cidade</th><th className="p-1">CEP</th></tr></thead>
              <tbody>{ps.map((i) => <tr key={i.id} className="border-t"><td className="p-1 font-semibold">{i.rota_seq}</td><td className="p-1 tabular-nums">{i.rota_eta}</td><td className="p-1">{i.cliente && <b>{i.cliente} · </b>}{[i.endereco, i.numero, i.complemento].filter(Boolean).join(", ")}{i.pedido && <span className="text-xs text-muted-foreground"> · pedido {i.pedido}</span>}</td><td className="p-1 text-xs">{[i.bairro, i.cidade].filter(Boolean).join(" · ")}</td><td className="p-1 font-mono text-xs">{i.cep}</td></tr>)}</tbody></table>
          </div>}
        </div>; })}</div>
    </>}
    {proprias.some((i) => i.geo_erro) && <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"><b>Endereços não localizados no mapa (fora das rotas):</b> {proprias.filter((i) => i.geo_erro).map((i) => `linha ${i.linha} (${[i.endereco, i.numero].filter(Boolean).join(", ")}, ${i.cep})`).join("; ")}. Revise o endereço/CEP ou passe para transportadora.</div>}
  </div>;
}
