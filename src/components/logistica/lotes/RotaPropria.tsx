// Rota própria (carro da Mágio) para as entregas da Grande SP do lote: período de entrega (início/fim), dias da semana,
// jornada e tempo por parada → rotas por dia, com horário previsto por entrega, mapa e links do Google Maps.
// Quem faz: Nelson (R$/km) ou motorista terceiro (combustível + desgaste + motorista), com comparação contra os Correios.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, MapPinned, ChevronDown, ChevronRight, Loader2, MapPin, Route as RouteIcon, Scale, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Campo, CardKpi, brl, dataBR, inputCls, nf, sb } from "@/components/logistica/ui";
import { cargaEntrega, catalogoDoLote, estadoSP, grandeSP, lerTermico } from "@/lib/cotacao-lote";
import { cargaLitros, compararCorreios, entregasPorViagem } from "@/lib/terceiros";
import { MotoristasDialog } from "./Motoristas";
import { PedagiosDialog } from "./Pedagios";
import { ROT_STATUS_END, type StatusEndereco } from "@/lib/endereco";
import { motoristaDaVez, operadorDoLote, rotuloMotorista, useCustoOperador } from "./useOperador";
import { calcularPedagiosLote, confirmarEnderecosLote, geocodificarItemLote, planejarRotasLote } from "@/lib/rota-propria.functions";
import { ROT_REGIAO, rotuloSetor, CONFIG_ROTA_PADRAO, diasDoPeriodo, lerConfigRota, linksGoogleMaps, type ConfigRota } from "@/lib/rota-propria";
import { CORES_ROTA, MapaRotas, type RotaMapa } from "./MapaRotas";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const diaSemana = (d: string) => DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()];
const horas = (min: number | null | undefined) => (min == null ? "—" : `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`);

export function RotaPropria({ lote, itens, onAtualizar, onCotarReferencia, cotando }: { lote: any; itens: any[]; onAtualizar: () => Promise<void> | void; onCotarReferencia?: (ids: string[]) => Promise<void>; cotando?: boolean }) {
  const geo = useServerFn(geocodificarItemLote); const plan = useServerFn(planejarRotasLote); const calcPed = useServerFn(calcularPedagiosLote); const confirmar = useServerFn(confirmarEnderecosLote);
  const [calcPedag, setCalcPedag] = useState(false); const tentouPed = useRef<string>("");
  const salvo = lerConfigRota(lote?.parametros?.rota ?? {}, hojeSP());
  // "produtividade" é o padrão (Grande SP num dia, uma rota por motorista; Interior no dia seguinte), salvo escolha explícita
  const [cfg, setCfg] = useState<ConfigRota>(lote?.parametros?.rota ? { ...salvo, distribuir: lote?.parametros?.rota?.distribuir_escolhido ? salvo.distribuir : "produtividade" } : CONFIG_ROTA_PADRAO(hojeSP()));
  const [prog, setProg] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [dlgMot, setDlgMot] = useState(false); const [dlgPed, setDlgPed] = useState(false);
  const origemQ = useQuery({ queryKey: ["log-origem-fabrica"], queryFn: async () => ((await sb.rpc("log_origem_fabrica")).data ?? null) as any });
  const rotasQ = useQuery({ queryKey: ["log-lote-rotas", lote?.id], enabled: !!lote?.id, queryFn: async () => ((await sb.from("log_lote_rotas").select("*").eq("lote_id", lote.id).order("ordem")).data ?? []) as any[] });
  const rotas = rotasQ.data ?? [];
  const oc = useCustoOperador(lote, rotas); const op = operadorDoLote(lote);
  const ativos = oc.motoristas.filter((m) => m.ativo);
  // pedágios automáticos: rota sem cálculo (planejada antes, ou recém-trocada) é calculada sozinha ao abrir
  const pendPed = rotas.filter((r) => !r.pedagios_em || r.km_total == null || r.km_volta == null).map((r) => r.id).join(",");
  useEffect(() => {
    if (!pendPed || calcPedag || tentouPed.current === pendPed || !lote?.id) return;
    tentouPed.current = pendPed; setCalcPedag(true);
    calcPed({ data: { loteId: lote.id } }).then(async () => { await rotasQ.refetch(); await onAtualizar(); }).catch(() => { /* tenta de novo na próxima abertura */ }).finally(() => setCalcPedag(false));
  }, [pendPed]);
  async function recalcularPedagios() {
    setCalcPedag(true);
    try { const r = await calcPed({ data: { loteId: lote.id, todas: true } }); await rotasQ.refetch(); toast.success(`Pedágios recalculados: ${r.pracas} passagem(ns) em ${r.rotas} rota(s).`); }
    catch (e: any) { toast.error(e?.message ?? "Não consegui calcular os pedágios."); } finally { setCalcPedag(false); }
  }
  const porRegiao = (["GRANDE_SP", "INTERIOR"] as const).map((g) => { const rs = rotas.filter((r) => (r.regiao ?? "GRANDE_SP") === g);
    return { g, rotas: rs.length, entregas: rs.reduce((s, r) => s + Number(r.paradas ?? 0), 0), km: rs.reduce((s, r) => s + Number(r.km_total ?? 0), 0), custo: rs.reduce((s, r) => s + (oc.porRota[r.id]?.total ?? 0), 0), pedagio: rs.reduce((s, r) => s + (oc.porRota[r.id]?.pedagio ?? 0), 0) }; }).filter((x) => x.rotas);
  const proprias = itens.filter((i) => i.modo === "ROTA_PROPRIA");
  const semMapa = proprias.filter((i) => i.lat == null);
  // regra: estado de SP é rota própria (Grande SP e Interior); Melhor Envio só fora do estado. Entrega do estado que
  // ainda está como transportadora entra no próximo planejamento — exceto se já tem pedido ativo no Melhor Envio.
  const pedidoAtivo = (i: any) => !!i.me_status && i.me_status !== "CANCELADA";
  const foraDaRota = itens.filter((i) => i.modo !== "ROTA_PROPRIA" && estadoSP(i));
  const entram = foraDaRota.filter((i) => !pedidoAtivo(i)); const comPedido = foraDaRota.filter(pedidoAtivo);
  const porRota = useMemo(() => { const m: Record<string, any[]> = {}; for (const i of proprias) if (i.rota_id) (m[i.rota_id] ??= []).push(i); for (const k in m) m[k].sort((a, b) => a.rota_seq - b.rota_seq); return m; }, [proprias]);
  const origem = origemQ.data?.lat ? { lat: +origemQ.data.lat, lng: +origemQ.data.lng, nome: origemQ.data.nome } : null;
  const diasPeriodo = diasDoPeriodo(cfg);
  const kmTotal = rotas.reduce((s, r) => s + Number(r.km_total ?? 0), 0);
  const semDia = rotas.filter((r) => !r.dia).length; const acima = rotas.filter((r) => r.acima_jornada).length;
  const rotulo = (i: any) => `${i.cliente ? `${i.cliente} · ` : ""}${[i.endereco, i.numero].filter(Boolean).join(", ")}`;
  const mapaRotas: RotaMapa[] = useMemo(() => rotas.map((r) => ({ id: r.id, ordem: r.ordem, geometria: r.geometria, paradas: (porRota[r.id] ?? []).filter((i) => i.lat != null).map((i) => ({ seq: i.rota_seq, lat: +i.lat, lng: +i.lng, rotulo: rotulo(i) })) })), [rotas, porRota]);
  const soltos = useMemo(() => proprias.filter((i) => !i.rota_id && i.lat != null).map((i) => ({ lat: +i.lat, lng: +i.lng, rotulo: rotulo(i) })), [proprias]);

  // carga média por entrega (peso e volume das caixas) → quantas cabem no veículo do terceiro
  const cargaMedia = useMemo(() => {
    const cat = catalogoDoLote(lote?.parametros); const term = lerTermico(lote?.parametros?.termico);
    if (!proprias.length) return null;
    let kg = 0, l = 0; for (const i of proprias) { const c = cargaEntrega(i, cat, term); kg += c.peso; l += cargaLitros(c.altura, c.largura, c.comprimento, c.volumes); }
    return { kg: kg / proprias.length, litros: l / proprias.length };
  }, [proprias, lote]);
  // capacidade: cada terceiro da equipe; o máximo por rota tem de servir para o menor veículo
  const capEquipe = cargaMedia ? oc.equipe.filter((m): m is NonNullable<typeof m> => !!m).map((m) => ({ m, ...entregasPorViagem(m, cargaMedia) })) : [];
  const cap = capEquipe.length ? capEquipe.reduce((a, b) => (b.n < a.n ? b : a)) : null;
  const nomeDe = (id: string) => (id === "NELSON" ? "Nelson" : oc.motoristas.find((m) => m.id === id)?.nome ?? "motorista removido");
  const veiculosPlanejados = Number(lote?.parametros?.rota?.veiculos ?? 1);
  // Correios (referência) por rota: soma da cotação escolhida das entregas da rota
  const refRota = (rid: string) => { const ps = porRota[rid] ?? []; const q = ps.filter((i) => i.escolha_preco != null); return { soma: q.reduce((s, i) => s + Number(i.escolha_preco), 0), cotadas: q.length, total: ps.length }; };
  const semRef = proprias.filter((i) => i.escolha_preco == null);
  const comp = (() => {
    let custo = 0, correios = 0, cobertas = 0, entregas = 0;
    for (const r of rotas) { const rf = refRota(r.id); const c = compararCorreios(oc.porRota[r.id]?.total ?? 0, rf.cotadas ? rf.soma : null, rf.cotadas, rf.total); custo += oc.porRota[r.id]?.total ?? 0; entregas += rf.total; if (c.veredito !== "SEM_REFERENCIA") { correios += c.correiosRota ?? 0; cobertas += rf.total; } }
    return { custo, correios, cobertas, entregas };
  })();

  async function salvarEquipe(eq: string[]) {
    if (!eq.length) { toast.error("Deixe pelo menos um motorista na equipe."); return; }
    const novo = { tipo: eq.some((x) => x !== "NELSON") ? "TERCEIRO" : "NELSON", equipe: eq };
    setCfg((c) => ({ ...c, veiculos: eq.length })); // um carro por motorista por dia
    const r = await sb.from("log_lotes_cotacao").update({ parametros: { ...(lote.parametros ?? {}), rota_operador: novo } }).eq("id", lote.id);
    if (r.error) { toast.error(r.error.message); return; }
    await onAtualizar();
  }
  async function motoristaDaRota(rid: string, v: string) {
    const r = await sb.from("log_lote_rotas").update({ motorista_id: v || null }).eq("id", rid);
    if (r.error) toast.error(r.error.message); else await rotasQ.refetch();
  }
  // auditoria de endereço: rua da planilha × CEP; localiza pelo nome oficial do CEP
  const doEstado = itens.filter((i) => i.modo === "ROTA_PROPRIA" || estadoSP(i));
  const auditados = doEstado.filter((i) => i.geo_status);
  const problemas = doEstado.filter((i) => (i.geo_status && i.geo_status !== "OK") || i.geo_fonte === "CEP" || i.geo_erro);
  const aConferir = problemas.filter((i) => !i.geo_confirmado_em);
  const [verAud, setVerAud] = useState(false);
  async function auditarEnderecos(ids?: string[]) {
    const lista = ids ? doEstado.filter((i) => ids.includes(i.id)) : doEstado;
    let k = 0;
    try {
      for (const i of lista) { k++; setProg(`Conferindo endereço × CEP ${k}/${lista.length}…`); try { await geo({ data: { itemId: i.id, forcar: true } }); } catch { /* segue */ } }
      await onAtualizar(); setVerAud(true);
      if (!ids) toast.success(`Auditoria concluída: ${lista.length} endereço(s) conferidos com o CEP. ${rotas.length ? "Replaneje as rotas para usar as posições corrigidas." : ""}`);
    } finally { setProg(null); }
  }
  // confirma os dados (a gestão aceita o endereço como está): a entrega entra no planejamento / na rota mais próxima
  async function confirmarDados(lista: any[]) {
    if (!lista.length) return;
    setProg(`Confirmando ${lista.length} endereço(s)…`);
    try {
      const r = await confirmar({ data: { loteId: lote.id, ids: lista.map((i) => i.id) } });
      await onAtualizar(); await rotasQ.refetch();
      toast.success(`${r.confirmados} endereço(s) confirmado(s)${r.incluidos ? ` · ${r.incluidos} encaixado(s) na rota mais próxima (km, horários e pedágios recalculados)` : rotas.length ? "" : " · entram ao planejar as rotas"}${r.sem_mapa ? ` · ${r.sem_mapa} sem posição no mapa nem pelo CEP` : ""}.`);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui confirmar os endereços."); } finally { setProg(null); }
  }
  async function usarRuaDoCep(i: any) {
    const r = await sb.from("log_lote_itens").update({ endereco: i.cep_logradouro, bairro: i.cep_bairro ?? i.bairro, cidade: i.cep_cidade ?? i.cidade }).eq("id", i.id);
    if (r.error) { toast.error(r.error.message); return; }
    await auditarEnderecos([i.id]); toast.success(`Linha ${i.linha}: endereço ajustado para ${i.cep_logradouro}.`);
  }

  async function cotarReferencia() {
    if (!onCotarReferencia || !semRef.length) return;
    await onCotarReferencia(semRef.map((i) => i.id)); await onAtualizar();
    toast.success(`Referência dos Correios cotada para ${semRef.length} entrega(s).`);
  }

  async function planejar() {
    if (!proprias.length && !entram.length) { toast.error("Nenhuma entrega marcada como rota própria."); return; }
    if (!diasPeriodo.length) { toast.error("O período não tem nenhum dia de entrega marcado."); return; }
    try {
      if (entram.length) {
        setProg(`Incluindo ${entram.length} entrega(s) do estado de SP na rota própria…`);
        for (let k = 0; k < entram.length; k += 200) {
          const r = await sb.from("log_lote_itens").update({ modo: "ROTA_PROPRIA" }).in("id", entram.slice(k, k + 200).map((i) => i.id));
          if (r.error) throw r.error;
        }
      }
      // entrega sem posição ou ainda não conferida com o CEP é auditada e relocalizada antes de montar as rotas
      const falta = [...proprias, ...entram].filter((i) => i.lat == null || !i.geo_status);
      for (let k = 0; k < falta.length; k++) { setProg(`Conferindo endereço × CEP e localizando ${k + 1}/${falta.length}…`); try { await geo({ data: { itemId: falta[k].id } }); } catch { /* segue: fica sem mapa */ } }
      setProg("Montando as rotas…");
      const r = await plan({ data: { loteId: lote.id, config: cfg } });
      await onAtualizar(); await rotasQ.refetch();
      const msg = `${r.rotas} rota(s) em ${r.dias_usados} de ${r.dias_periodo} dia(s) · ${nf(r.km_total, 1)} km · ${r.pracas ?? 0} passagem(ns) por pedágio`;
      if (r.sem_dia) toast.warning(`${msg}. ${r.sem_dia} rota(s) não couberam no período: aumente o prazo, os carros ou a jornada.`);
      else toast.success(msg + (r.sem_mapa ? ` · ${r.sem_mapa} endereço(s) sem localização ficaram fora` : ""));
    } catch (e: any) { toast.error(e?.message ?? "Não consegui montar as rotas."); }
    finally { setProg(null); }
  }

  const num = (k: keyof ConfigRota, v: string) => setCfg({ ...cfg, [k]: v === "" ? "" : Number(v.replace(",", ".")) } as any);
  return <div className="space-y-3">
    <div className="rounded-lg border bg-muted/20 p-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="text-[11px] font-semibold text-muted-foreground">Equipe de entrega (um carro por motorista por dia · a ordem define carro 1, 2…)
          <div className="mt-1 flex flex-wrap gap-1">{[{ id: "NELSON", txt: `Nelson · ${brl(oc.tarifaNelson)}/km · só Grande SP` }, ...ativos.map((m) => ({ id: m.id!, txt: rotuloMotorista(m) }))].map(({ id, txt }) => {
            const k = op.equipe.indexOf(id); const on = k >= 0;
            return <button key={id} type="button" onClick={() => void salvarEquipe(on ? op.equipe.filter((x) => x !== id) : [...op.equipe, id])}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-normal ${on ? "border-slate-900 bg-slate-900 text-white" : "bg-background text-foreground"}`}>
              {on ? <><Check className="size-3.5" /><b>carro {k + 1}</b> · </> : null}{txt}</button>; })}</div></div>
        <Button size="sm" variant="outline" onClick={() => setDlgMot(true)}><Users className="size-4" />Motoristas e veículos</Button>
        {rotas.length > 0 && <Button size="sm" variant="outline" onClick={() => setDlgPed(true)}>{calcPedag ? <><Loader2 className="size-4 animate-spin" />Calculando pedágios…</> : <>Pedágios {brl(oc.pedagioTotal)}{oc.pedSemValor ? ` · ${oc.pedSemValor} sem valor` : ""}</>}</Button>}
        {rotas.length > 0 && !calcPedag && <Button size="sm" variant="ghost" onClick={() => void recalcularPedagios()} title="Refaz o traçado de cada rota e as praças de pedágio">Recalcular pedágios</Button>}
        <Button size="sm" variant="outline" disabled={!!prog} onClick={() => void auditarEnderecos()} title="Confere a rua de cada entrega com o CEP dos Correios e relocaliza no mapa"><MapPinned className="size-4" />Auditar endereços × CEP{auditados.length ? ` (${aConferir.length} a conferir)` : ""}</Button>
        {onCotarReferencia && semRef.length > 0 && <Button size="sm" variant="outline" disabled={cotando} onClick={() => void cotarReferencia()}>{cotando ? <Loader2 className="size-4 animate-spin" /> : <Scale className="size-4" />}Cotar referência Correios ({semRef.length} sem cotação)</Button>}
        {!ativos.length && !oc.carregando && <span className="text-xs text-muted-foreground">Cadastre um motorista terceiro para calcular combustível, desgaste e remuneração por rota.</span>}
      </div>
      {capEquipe.length > 0 && cargaMedia && <div className="mt-2 space-y-0.5 text-xs">
        {capEquipe.map(({ m, n, limitante }) => <div key={m.id} className={n < 1 ? "font-semibold text-red-700" : ""}>
          <b>{m.nome}</b> · {m.veiculo_modelo ?? "veículo"} {m.motor} · {nf(m.consumo_km_l, 1)} km/l {m.combustivel.toLowerCase()} · {brl(m.valor_hora)}/h (mín. {brl(m.diaria_minima)}/rota) · desgaste {brl(m.custo_km_desgaste)}/km · cabem <b>{nf(n)}</b> entregas por viagem (limite: {limitante}; {nf(m.capacidade_kg)} kg / {nf(m.capacidade_litros)} L)</div>)}
        <div className="text-muted-foreground">Carga por entrega: {nf(cargaMedia.kg, 1)} kg e {nf(cargaMedia.litros, 0)} L.
          {cap && cap.n > 0 && cfg.max_paradas !== cap.n && <button type="button" className="ml-2 font-semibold text-foreground underline" onClick={() => setCfg({ ...cfg, max_paradas: cap.n })}>usar {cap.n} como máx. por rota{capEquipe.length > 1 ? ` (cabe no carro de ${cap.m.nome})` : ""}</button>}</div>
      </div>}
      {rotas.length > 0 && veiculosPlanejados !== op.equipe.length && <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-1.5 text-xs text-amber-900">As rotas atuais foram planejadas para {veiculosPlanejados} carro(s) por dia e a equipe tem {op.equipe.length} motorista(s). Clique em <b>Replanejar rotas</b> para dividir as entregas entre a equipe.</div>}
    </div>
    <MotoristasDialog aberto={dlgMot} onClose={() => setDlgMot(false)} />
    <PedagiosDialog aberto={dlgPed} onClose={() => setDlgPed(false)} pracas={oc.pracasTabela as any}
      uso={Object.entries(rotas.flatMap((r) => (r.pedagios ?? []) as any[]).reduce((m: Record<string, number>, p: any) => { if (p.osm_id) m[p.osm_id] = (m[p.osm_id] ?? 0) + 1; return m; }, {})).map(([osm_id, passagens]) => ({ osm_id, passagens }))} />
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
      <Campo l="Como montar as rotas"><select className={inputCls} value={cfg.distribuir} onChange={(e) => setCfg({ ...cfg, distribuir: e.target.value as any, distribuir_escolhido: true } as any)}><option value="produtividade">Produtividade: Grande SP no 1º dia (1 rota por motorista, por zonas) + Interior no 2º dia (carro 1)</option><option value="regioes">Por região: Norte, Leste, Sul, Oeste + Interior (1 rota cada)</option><option value="cedo">Pela jornada: o quanto antes (menos dias e km)</option><option value="equilibrar">Pela jornada: equilibrar no período</option></select></Campo>
      <Button onClick={() => void planejar()} disabled={!!prog || !lote}>{prog ? <Loader2 className="size-4 animate-spin" /> : <RouteIcon className="size-4" />}{prog ?? (rotas.length ? "Replanejar rotas" : "Planejar rotas")}</Button>
      <span className="text-[11px] text-muted-foreground">{diasPeriodo.length} dia(s) de entrega no período · {proprias.length + entram.length} entrega(s) de rota própria ({[...proprias, ...entram].filter((i) => grandeSP(i.cep)).length} Grande SP · {[...proprias, ...entram].filter((i) => !grandeSP(i.cep)).length} Interior){semMapa.length ? ` · ${semMapa.length} ainda sem localização (localizo ao planejar)` : ""}</span>
    </div>

    {cfg.distribuir === "produtividade" && <div className="text-[11px] text-muted-foreground">Produtividade: no <b>{diasPeriodo[0] ? `${diaSemana(diasPeriodo[0])} ${dataBR(diasPeriodo[0])}` : "1º dia"}</b> toda a Grande SP em {Math.max(1, Number(cfg.veiculos) || 1)} rota(s), uma por motorista ({op.equipe.map((id, k) => `carro ${k + 1} → ${nomeDe(id)}`).join(", ")}), com zonas vizinhas inteiras pelo CEP; no <b>{diasPeriodo[1] ? `${diaSemana(diasPeriodo[1])} ${dataBR(diasPeriodo[1])}` : "2º dia (marque mais um dia no período)"}</b> o Interior com o carro 1 ({nomeDe(motoristaDaVez({ veiculo: 1, regiao: "INTERIOR" }, op.equipe))}). Cada rota sai da fábrica e volta a ela depois da última entrega: combustível, desgaste, horas do motorista e pedágios do trajeto inteiro entram no custo.</div>}
    {entram.length > 0 && <div className="rounded-md border border-sky-300 bg-sky-50 p-2 text-xs text-sky-900"><b>{entram.length} entrega(s) do estado de SP ainda estão fora da rota própria</b> ({entram.filter((i) => !grandeSP(i.cep)).length} do interior: {[...new Set(entram.filter((i) => !grandeSP(i.cep)).map((i) => i.cidade).filter(Boolean))].slice(0, 6).join(", ")}). Ao clicar em <b>{rotas.length ? "Replanejar rotas" : "Planejar rotas"}</b> elas entram no planejamento — o interior vira rota Interior, feita pelos motoristas terceiros.</div>}
    {comPedido.length > 0 && <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"><b>{comPedido.length} entrega(s) do estado de SP já têm pedido no Melhor Envio</b> e ficam fora da rota própria para não sair em dobro: {comPedido.slice(0, 8).map((i) => `linha ${i.linha}${i.cidade ? ` (${i.cidade})` : ""}`).join(", ")}{comPedido.length > 8 ? "…" : ""}. Para levar com os terceiros, cancele o pedido no Melhor Envio e replaneje.</div>}
    {rotas.length > 0 && <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <CardKpi t="Rotas" v={nf(rotas.length)} sub={`${new Set(rotas.map((r) => r.dia).filter(Boolean)).size} dia(s) usados`} borda="border-l-sky-500" />
        <CardKpi t="Entregas roteirizadas" v={nf(Object.values(porRota).reduce((s, l) => s + l.length, 0))} sub={`de ${proprias.length} de rota própria`} />
        <CardKpi t="Km total (ida e volta)" v={nf(kmTotal, 1)} sub={rotas.length ? `média ${nf(kmTotal / rotas.length, 1)} km/rota` : ""} />
        <CardKpi t="Tempo médio por rota" v={horas(rotas.reduce((s, r) => s + (r.duracao_min ?? 0), 0) / rotas.length)} sub={`saída ${lote?.parametros?.rota?.saida ?? cfg.saida}`} />
        <CardKpi t="Alertas" v={nf(semDia + acima)} sub={semDia || acima ? `${semDia} fora do prazo · ${acima} acima da jornada` : "tudo dentro do prazo"} borda={semDia || acima ? "border-l-amber-500" : "border-l-emerald-500"} />
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <CardKpi t={`Custo rota própria · ${oc.rotulo}`} v={brl(oc.total)} sub={rotas.length ? `${brl(oc.total / Math.max(1, comp.entregas))} por entrega · ${brl(kmTotal ? oc.total / kmTotal : 0)}/km${oc.pedagioTotal ? ` · inclui ${brl(oc.pedagioTotal)} de pedágio` : ""}` : ""} borda="border-l-sky-500" />
        <CardKpi t="Se fosse por Correios (Melhor Envio)" v={comp.cobertas ? brl(comp.correios) : "—"} sub={comp.cobertas ? `${comp.cobertas < comp.entregas ? `projetado de ${comp.cobertas} de ${comp.entregas} cotadas` : `${comp.entregas} entregas cotadas`} · ${brl(comp.correios / comp.entregas)} por entrega` : "cote a referência para comparar"} />
        {comp.cobertas > 0 && (() => { const custoCob = comp.custo; const d = comp.correios - custoCob; return <CardKpi t={d >= 0 ? "Rota própria sai mais barato" : "Correios sai mais barato"} v={brl(Math.abs(d))} sub={`${nf(Math.abs(d) / Math.max(1, comp.correios) * 100, 0)}% ${d >= 0 ? "de economia" : "a mais na rota própria"}`} borda={d >= 0 ? "border-l-emerald-500" : "border-l-red-500"} tom={d >= 0 ? "text-emerald-700" : "text-red-700"} />; })()}
        <CardKpi t="Nelson (referência)" v={brl(Math.round((kmTotal * oc.tarifaNelson + oc.pedagioTotal) * 100) / 100)} sub={`${nf(kmTotal, 1)} km × ${brl(oc.tarifaNelson)}${oc.pedagioTotal ? ` + pedágio ${brl(oc.pedagioTotal)}` : ""}`} />
      </div>
      {porRegiao.length > 1 && <div className="grid gap-2 md:grid-cols-2">{porRegiao.map((x) => <div key={x.g} className={`rounded-lg border-l-4 border p-2 text-xs ${x.g === "INTERIOR" ? "border-l-sky-500" : "border-l-emerald-500"}`}>
        <b className="text-sm">{ROT_REGIAO[x.g]}</b> · {x.rotas} rota(s) · {x.entregas} entrega(s) · {nf(x.km, 1)} km{x.pedagio ? ` · pedágio ${brl(x.pedagio)}` : ""} · <b>{brl(x.custo)}</b> ({brl(x.custo / Math.max(1, x.entregas))}/entrega)</div>)}</div>}
      {oc.porMotorista.length > 0 && <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm">
        <thead className="bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Motorista</th><th className="p-2 text-right">Rotas</th><th className="p-2 text-right">Dias</th><th className="p-2 text-right">Entregas</th><th className="p-2 text-right">Km</th><th className="p-2 text-right">Horas</th><th className="p-2 text-right">Pedágio</th><th className="p-2 text-right">Custo</th><th className="p-2 text-right">Por entrega</th></tr></thead>
        <tbody>{oc.porMotorista.map((x) => <tr key={x.id} className="border-t"><td className="p-2 font-semibold">{x.nome}</td><td className="p-2 text-right tabular-nums">{x.rotas}</td><td className="p-2 text-right tabular-nums">{x.dias}</td><td className="p-2 text-right tabular-nums">{x.entregas}</td><td className="p-2 text-right tabular-nums">{nf(x.km, 1)}</td><td className="p-2 text-right tabular-nums">{nf(x.horas, 1)}</td><td className="p-2 text-right tabular-nums">{x.pedagio ? brl(x.pedagio) : "—"}</td><td className="p-2 text-right font-semibold tabular-nums">{brl(x.custo)}</td><td className="p-2 text-right tabular-nums">{brl(x.custo / Math.max(1, x.entregas))}</td></tr>)}</tbody>
      </table></div>}
      <MapaRotas origem={origem} rotas={mapaRotas} soltos={soltos} />
      <div className="space-y-2">{rotas.map((r) => {
        const ps = porRota[r.id] ?? []; const cor = CORES_ROTA[(r.ordem - 1) % CORES_ROTA.length]; const open = aberta === r.id;
        const links = origem ? linksGoogleMaps(origem, ps.filter((i) => i.lat != null).map((i) => ({ lat: +i.lat, lng: +i.lng }))) : [];
        return <div key={r.id} className="rounded-lg border">
          <button type="button" onClick={() => setAberta(open ? null : r.id)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-2.5 text-left text-sm">
            {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            <span className="inline-block size-3 rounded-full" style={{ background: cor }} />
            <b>Rota {r.ordem}</b>
            <span className={`rounded px-1.5 text-[11px] font-semibold ${r.regiao === "INTERIOR" ? "bg-sky-100 text-sky-800" : "bg-emerald-100 text-emerald-800"}`}>{r.setor && r.setor !== "INTERIOR" ? `Grande SP · ${rotuloSetor(r.setor)}` : ROT_REGIAO[(r.regiao ?? "GRANDE_SP") as "GRANDE_SP"]}</span>
            {r.setor && r.setor !== "INTERIOR" && ps.some((i) => !grandeSP(i.cep)) && <span className="rounded bg-sky-50 px-1.5 text-[11px] text-sky-800">+ {ps.filter((i) => !grandeSP(i.cep)).length} do interior no caminho</span>}
            <span className={r.dia ? "" : "font-semibold text-red-700"}>{r.dia ? `${diaSemana(r.dia)} ${dataBR(r.dia)}` : "Não coube no período"}</span>
            <span className="rounded bg-muted px-1.5 text-xs">carro {r.veiculo} · {nomeDe(motoristaDaVez(r, op.equipe))}{r.motorista_id ? " (trocado)" : ""}</span>
            <span className="text-muted-foreground">{r.paradas} entrega(s) · {nf(r.km_total, 1)} km{r.km_volta != null ? ` (com ${nf(r.km_volta, 1)} de volta)` : ""} · {r.saida} → {r.retorno} ({horas(r.duracao_min)})</span>
            {r.acima_jornada && <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700"><AlertTriangle className="size-3.5" />acima da jornada</span>}
            {(() => { const c = oc.porRota[r.id]; const rf = refRota(r.id); if (!c) return null; const v = compararCorreios(c.total, rf.cotadas ? rf.soma : null, rf.cotadas, rf.total);
              return <span className="ml-auto flex items-center gap-2 text-xs"><span>{c.nome} <b className="tabular-nums">{brl(c.total)}</b>{c.pracas.length ? <span className="text-muted-foreground"> · {c.pracas.length} pedágio(s) {brl(c.pedagio)}</span> : null}</span>
                {v.veredito !== "SEM_REFERENCIA" && <span className={`rounded-full px-2 py-0.5 font-semibold ${v.veredito === "TERCEIRO" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>Correios {brl(v.correiosRota ?? 0)} · {v.veredito === "TERCEIRO" ? `economia ${brl(v.diferenca ?? 0)}` : `Correios ${brl(-(v.diferenca ?? 0))} mais barato`}</span>}</span>; })()}
          </button>
          {open && <div className="border-t p-2">
            <div className="mb-2 flex flex-wrap items-end gap-3 text-xs">
              <Campo l="Motorista desta rota"><select className={`${inputCls} min-w-60`} value={r.motorista_id ?? ""} onChange={(e) => void motoristaDaRota(r.id, e.target.value)}>
                <option value="">Pela equipe (carro {r.veiculo} → {nomeDe(motoristaDaVez({ ...r, motorista_id: null }, op.equipe))})</option>
                {ativos.map((m) => <option key={m.id} value={m.id}>{rotuloMotorista(m)}</option>)}
              </select></Campo>
              {(() => { const d = oc.porRota[r.id]?.detalhe; return d ? <span className="pb-2">Combustível {brl(d.combustivel)} ({nf(d.litros, 1)} L) + desgaste {brl(d.desgaste)} + motorista {brl(d.motorista)} ({nf(d.horas, 1)} h){d.pedagio ? ` + pedágio ${brl(d.pedagio)}` : ""}{d.extras ? ` + extras ${brl(d.extras)}` : ""} = <b>{brl(d.total)}</b> · {brl(d.porKm)}/km · {brl(d.total / Math.max(1, ps.length))}/entrega</span>
                : <span className="pb-2">Nelson: {nf(r.km_total, 1)} km × {brl(oc.tarifaNelson)}{oc.porRota[r.id]?.pedagio ? ` + pedágio ${brl(oc.porRota[r.id].pedagio)}` : ""} = <b>{brl(oc.porRota[r.id]?.total ?? 0)}</b></span>; })()}
            </div>
            {oc.porRota[r.id]?.volta && (() => { const v = oc.porRota[r.id].volta!; return <div className="mb-2 rounded-md bg-muted/40 p-1.5 text-xs"><b>Volta à fábrica</b> (última entrega → {origemQ.data?.endereco ?? origem?.nome ?? "fábrica"}), já incluída no custo: {nf(v.km, 1)} km · {oc.porRota[r.id].tipo === "TERCEIRO" ? `combustível ${brl(v.combustivel)} + desgaste ${brl(v.desgaste)}` : `${brl(v.combustivel)} (km × tarifa)`}{v.pedagio ? ` + pedágio ${brl(v.pedagio)}` : " · sem pedágio"} = <b>{brl(v.total)}</b></div>; })()}
            {(oc.porRota[r.id]?.pracas.length ?? 0) > 0 && <div className="mb-2 text-xs"><b>Pedágios no caminho:</b> {oc.porRota[r.id].pracas.map((p, k) => <span key={k} className="mr-2">{k + 1}. {p.nome}{p.volta ? " (volta)" : ""} {p.valor == null ? <span className="text-amber-700">(sem valor)</span> : brl(p.valor)}</span>)}</div>}
            <div className="mb-2 flex flex-wrap gap-2 text-xs">{links.map((l, k) => <a key={k} href={l} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted"><MapPin className="size-3.5" />Google Maps{links.length > 1 ? ` · trecho ${k + 1}/${links.length}` : ""}</a>)}</div>
            <table className="w-full text-sm"><thead><tr className="text-left text-[10px] uppercase text-muted-foreground"><th className="p-1">#</th><th className="p-1">Previsto</th><th className="p-1">Cliente / endereço</th><th className="p-1">Bairro · cidade</th><th className="p-1">CEP</th><th className="p-1 text-right">Correios (ref.)</th></tr></thead>
              <tbody>{ps.map((i) => <tr key={i.id} className="border-t"><td className="p-1 font-semibold">{i.rota_seq}</td><td className="p-1 tabular-nums">{i.rota_eta}</td><td className="p-1">{i.cliente && <b>{i.cliente} · </b>}{[i.endereco, i.numero, i.complemento].filter(Boolean).join(", ")}{i.pedido && <span className="text-xs text-muted-foreground"> · pedido {i.pedido}</span>}</td><td className="p-1 text-xs">{[i.bairro, i.cidade].filter(Boolean).join(" · ")}</td><td className="p-1 font-mono text-xs">{i.cep}</td><td className="p-1 text-right text-xs tabular-nums">{i.escolha_preco != null ? `${brl(Number(i.escolha_preco))}${i.escolha_servico ? ` · ${i.escolha_servico}` : ""}` : "—"}</td></tr>)}</tbody></table>
          </div>}
        </div>; })}</div>
    </>}
    {auditados.length > 0 && <div className="rounded-md border p-2 text-xs">
      <button type="button" className="flex w-full flex-wrap items-center gap-x-3 text-left" onClick={() => setVerAud(!verAud)}>
        {verAud ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<b>Auditoria de endereço × CEP</b>
        <span>{auditados.filter((i) => i.geo_status === "OK" && i.geo_fonte !== "CEP").length} conferem</span>
        {(["DIVERGENTE", "CIDADE_DIVERGENTE", "CEP_INVALIDO", "CEP_GERAL"] as StatusEndereco[]).map((st) => { const n = auditados.filter((i) => i.geo_status === st).length; return n ? <span key={st} className="text-amber-800">{n} {ROT_STATUS_END[st].toLowerCase()}</span> : null; })}
        {auditados.some((i) => i.geo_fonte === "CEP") && <span className="text-amber-800">{auditados.filter((i) => i.geo_fonte === "CEP").length} no ponto do CEP (rua não achada no mapa)</span>}
        {problemas.length > aConferir.length && <span className="text-emerald-700">{problemas.length - aConferir.length} confirmado(s) pela gestão</span>}
        {doEstado.length > auditados.length && <span className="text-muted-foreground">{doEstado.length - auditados.length} ainda não auditadas</span>}
      </button>
      {verAud && aConferir.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-amber-50 p-1.5 text-amber-900"><span>Confira cada endereço abaixo. Se os dados estiverem certos, confirme: a entrega fica como conferida e entra no planejamento{rotas.length ? " (encaixada na rota mais próxima da mesma região)" : ""}.</span>
        <Button size="sm" variant="outline" className="ml-auto" disabled={!!prog} onClick={() => void confirmarDados(aConferir)}><Check className="size-4" />Confirmar todos ({aConferir.length})</Button></div>}
      {verAud && problemas.length > 0 && <table className="mt-2 w-full"><thead><tr className="text-left text-[10px] uppercase text-muted-foreground"><th className="p-1">Linha</th><th className="p-1">Na planilha</th><th className="p-1">No CEP (Correios)</th><th className="p-1">Situação</th><th className="p-1" /></tr></thead>
        <tbody>{problemas.map((i) => <tr key={i.id} className="border-t align-top">
          <td className="p-1 font-semibold">{i.linha}{i.cliente ? <div className="font-normal text-muted-foreground">{i.cliente}</div> : null}</td>
          <td className="p-1">{[i.endereco, i.numero].filter(Boolean).join(", ")}<div className="text-muted-foreground">{[i.bairro, i.cidade].filter(Boolean).join(" · ")} · <span className="font-mono">{i.cep}</span></div></td>
          <td className="p-1">{i.cep_logradouro ?? (i.geo_status === "CEP_INVALIDO" ? "—" : "(CEP geral)")}<div className="text-muted-foreground">{[i.cep_bairro, i.cep_cidade].filter(Boolean).join(" · ")}</div></td>
          <td className="p-1"><span className="font-semibold text-amber-800">{i.geo_status ? ROT_STATUS_END[i.geo_status as StatusEndereco] : "—"}</span>{i.geo_fonte ? <div className="text-muted-foreground">no mapa: {i.geo_fonte === "CEP" ? "ponto aproximado do CEP" : `pela ${i.geo_fonte}`}</div> : i.geo_erro ? <div className="text-red-700">não localizado</div> : null}</td>
          <td className="p-1 text-right"><div className="flex flex-wrap justify-end gap-1">
            {i.cep_logradouro && i.geo_status !== "OK" && !i.geo_confirmado_em && <Button size="sm" variant="outline" disabled={!!prog} onClick={() => void usarRuaDoCep(i)}>Usar rua do CEP</Button>}
            {i.geo_confirmado_em ? <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><Check className="size-3.5" />Confirmado{i.rota_id ? " · na rota" : ""}</span>
              : <Button size="sm" disabled={!!prog} onClick={() => void confirmarDados([i])}><Check className="size-4" />Confirmar dados</Button>}</div></td>
        </tr>)}</tbody></table>}
      {verAud && !problemas.length && <p className="mt-1 text-muted-foreground">Todos os endereços conferem com o CEP e foram localizados pela rua.</p>}
    </div>}
    {proprias.some((i) => i.geo_erro) && <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"><b>Endereços não localizados no mapa (fora das rotas):</b> {proprias.filter((i) => i.geo_erro).map((i) => `linha ${i.linha} (${[i.endereco, i.numero].filter(Boolean).join(", ")}, ${i.cep})`).join("; ")}. Revise o endereço/CEP ou passe para transportadora.</div>}
  </div>;
}
