// Rota própria (carro da Mágio) para as entregas da Grande SP do lote: período de entrega (início/fim), dias da semana,
// jornada e tempo por parada → rotas por dia, com horário previsto por entrega, mapa e links do Google Maps.
// Quem faz: Nelson (R$/km) ou motorista terceiro (combustível + desgaste + motorista), com comparação contra os Correios.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, Download, MapPinned, ChevronDown, ChevronRight, Loader2, MapPin, Route as RouteIcon, Scale, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Campo, CardKpi, brl, dataBR, inputCls, nf, sb } from "@/components/logistica/ui";
import { estadoSP, grandeSP } from "@/lib/cotacao-lote";
import { compararCorreios } from "@/lib/terceiros";
import { MotoristasDialog } from "./Motoristas";
import { PedagiosDialog } from "./Pedagios";
import { ROT_STATUS_END, type StatusEndereco } from "@/lib/endereco";
import { freteFechado, motoristaDaVez, operadorDoLote, rotuloMotorista, useCustoOperador } from "./useOperador";
import { calcularPedagiosLote, confirmarEnderecosLote, tirarDaRotaParaCorreios, geocodificarItemLote, planejarRotasLote } from "@/lib/rota-propria.functions";
import { ROT_REGIAO, rotuloSetor, agruparParadas, chaveLocal, CONFIG_ROTA_PADRAO, diasDoPeriodo, lerConfigRota, linksGoogleMaps, type ConfigRota } from "@/lib/rota-propria";
import { CORES_ROTA, MapaRotas, type RotaMapa } from "./MapaRotas";
import { AcompanhamentoRotas } from "./AcompanhamentoRotas";
import { ROT_RATEIO, ratearRota, type Componente, type MetodoRateio, type RateioItem } from "@/lib/rateio-rota";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const diaSemana = (d: string) => DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()];
const horas = (min: number | null | undefined) => (min == null ? "—" : `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`);

export function RotaPropria({ lote, itens, onAtualizar, onCotarReferencia, cotando }: { lote: any; itens: any[]; onAtualizar: () => Promise<void> | void; onCotarReferencia?: (ids: string[]) => Promise<void>; cotando?: boolean }) {
  const geo = useServerFn(geocodificarItemLote); const plan = useServerFn(planejarRotasLote); const calcPed = useServerFn(calcularPedagiosLote); const confirmar = useServerFn(confirmarEnderecosLote); const paraCorreios = useServerFn(tirarDaRotaParaCorreios);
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
  // entrega tirada da rota pela gestão (ex.: fora de mão → Correios) não volta sozinha no replanejamento
  const foraDaRota = itens.filter((i) => i.modo !== "ROTA_PROPRIA" && estadoSP(i) && !i.fora_rota_motivo);
  const tiradas = itens.filter((i) => i.modo !== "ROTA_PROPRIA" && i.fora_rota_motivo);
  const entram = foraDaRota.filter((i) => !pedidoAtivo(i)); const comPedido = foraDaRota.filter(pedidoAtivo);
  const porRota = useMemo(() => { const m: Record<string, any[]> = {}; for (const i of proprias) if (i.rota_id) (m[i.rota_id] ??= []).push(i); for (const k in m) m[k].sort((a, b) => a.rota_seq - b.rota_seq); return m; }, [proprias]);
  const origem = origemQ.data?.lat ? { lat: +origemQ.data.lat, lng: +origemQ.data.lng, nome: origemQ.data.nome } : null;
  const diasPeriodo = diasDoPeriodo(cfg);
  const kmTotal = rotas.reduce((s, r) => s + Number(r.km_total ?? 0), 0);
  const semDia = rotas.filter((r) => !r.dia).length; const acima = rotas.filter((r) => r.acima_jornada).length;
  const rotulo = (i: any) => `${i.cliente ? `${i.cliente} · ` : ""}${[i.endereco, i.numero].filter(Boolean).join(", ")}`;
  const mapaRotas: RotaMapa[] = useMemo(() => rotas.map((r) => ({ id: r.id, ordem: r.ordem, geometria: r.geometria, paradas: (porRota[r.id] ?? []).filter((i) => i.lat != null).map((i) => ({ seq: i.rota_seq, lat: +i.lat, lng: +i.lng, rotulo: rotulo(i) })) })), [rotas, porRota]);
  const soltos = useMemo(() => proprias.filter((i) => !i.rota_id && i.lat != null).map((i) => ({ lat: +i.lat, lng: +i.lng, rotulo: rotulo(i) })), [proprias]);

  // terceiros: o carro leva todas as caixas das entregas da rota (sem limite de cubagem por viagem)
  const equipeTerc = oc.equipe.filter((m): m is NonNullable<typeof m> => !!m);
  const nomeDe = (id: string) => (id === "NELSON" ? "Nelson" : oc.motoristas.find((m) => m.id === id)?.nome ?? "motorista removido");
  const veiculosPlanejados = Number(lote?.parametros?.rota?.veiculos ?? 1);
  // Correios (referência) por rota: soma da cotação escolhida das entregas da rota
  const refRota = (rid: string) => { const ps = porRota[rid] ?? []; const q = ps.filter((i) => i.escolha_preco != null); return { soma: q.reduce((s, i) => s + Number(i.escolha_preco), 0), cotadas: q.length, total: ps.length }; };
  const semRef = proprias.filter((i) => i.escolha_preco == null);
  // rateio do custo de cada rota pelas entregas (componente a componente; soma das entregas = custo da rota)
  const [metodo, setMetodo] = useState<MetodoRateio>(() => { try { return (localStorage.getItem("rota-rateio") as MetodoRateio) || "DISTANCIA"; } catch { return "DISTANCIA"; } });
  const escolherMetodo = (m: MetodoRateio) => { setMetodo(m); try { localStorage.setItem("rota-rateio", m); } catch { /* sem storage */ } };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  const componentesDe = (rid: string): Componente[] => { const c = oc.porRota[rid]; if (!c) return []; const d = c.detalhe;
    const aj: Componente[] = c.ajuste ? [{ chave: "ajuste", rotulo: "Ajuste ao frete fechado", valor: c.ajuste }] : [];
    return [...(d ? [{ chave: "combustivel", rotulo: "Combustível", valor: d.combustivel }, { chave: "desgaste", rotulo: "Desgaste", valor: d.desgaste }, { chave: "motorista", rotulo: "Motorista", valor: d.motorista },
      { chave: "pedagio", rotulo: "Pedágio", valor: d.pedagio }, { chave: "extras", rotulo: "Extras", valor: d.extras }]
      : [{ chave: "nelson", rotulo: "Nelson (km × tarifa)", valor: r2(c.estimado - c.pedagio) }, { chave: "pedagio", rotulo: "Pedágio", valor: c.pedagio }]), ...aj]; };
  const rateio = new Map<string, RateioItem>();
  for (const r of rotas) for (const x of ratearRota(porRota[r.id] ?? [], origem, componentesDe(r.id), metodo)) rateio.set(x.id, x);
  const regiaoDe = (r: any) => (r.setor && r.setor !== "INTERIOR" ? `Grande SP · ${rotuloSetor(r.setor)}` : ROT_REGIAO[(r.regiao ?? "GRANDE_SP") as "GRANDE_SP"]);
  const [exportando, setExportando] = useState(false);
  async function exportarRateio() {
    setExportando(true);
    try {
      const { montarExcelRateio } = await import("@/lib/rateio-excel");
      const linhas = rotas.map((r) => { const c = oc.porRota[r.id]; const d = c?.detalhe; const ps = porRota[r.id] ?? []; const rf = refRota(r.id);
        return { id: r.id, l: { ordem: r.ordem, dia: r.dia ?? null, motorista: c?.nome ?? "", regiao: regiaoDe(r), entregas: ps.length, paradas: agruparParadas(ps.filter((i) => i.lat != null)).length,
          km: Number(r.km_total ?? 0), kmVolta: r.km_volta != null ? Number(r.km_volta) : null, horas: r2(Number(r.duracao_min ?? 0) / 60),
          combustivel: d?.combustivel ?? 0, desgaste: d?.desgaste ?? 0, maoDeObra: d?.motorista ?? 0, pedagio: c?.pedagio ?? 0, extras: d?.extras ?? 0, nelson: d ? 0 : r2((c?.estimado ?? 0) - (c?.pedagio ?? 0)), ajuste: c?.ajuste ?? 0,
          total: c?.total ?? 0, correios: rf.cotadas ? r2(rf.soma) : null, cotadas: rf.cotadas } }; });
      const linhaDe = Object.fromEntries(linhas.map((x) => [x.id, x.l]));
      const entregas = rotas.flatMap((r) => (porRota[r.id] ?? []).map((i) => ({ rota: linhaDe[r.id], item: i, r: rateio.get(i.id)! })).filter((x) => x.r));
      const pedagios = rotas.flatMap((r) => (oc.porRota[r.id]?.pracas ?? []).map((p, k) => ({ rota: r.ordem, n: k + 1, nome: p.nome, operador: p.operador, volta: !!p.volta, valor: p.valor })));
      const buf = await montarExcelRateio({ lote: lote?.nome ?? lote?.arquivo ?? "Cotação em lote", metodo, rotas: linhas.map((x) => x.l), entregas, pedagios, geradoEm: new Date() });
      const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a"); a.href = url; a.download = `rateio-rota-propria-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast.success(`Excel gerado: ${entregas.length} entregas em ${rotas.length} rota(s).`);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui gerar o Excel."); } finally { setExportando(false); }
  }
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
  /** Frete fechado da rota própria (todas as rotas do lote); vazio volta ao calculado. */
  const fechadoSalvo = freteFechado(lote);
  async function salvarFechado(txt: string) {
    const t = txt.trim().replace(/[R$\s]/g, ""); const v = t === "" ? null : Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
    if (v != null && !(Number.isFinite(v) && v > 0)) { toast.error("Informe o frete fechado em reais (ex.: 2500)."); return; }
    if ((v ?? null) === fechadoSalvo) return;
    const par = { ...(lote.parametros ?? {}) }; if (v == null) delete par.rota_fechado; else par.rota_fechado = Math.round(v * 100) / 100;
    const r = await sb.from("log_lotes_cotacao").update({ parametros: par }).eq("id", lote.id);
    if (r.error) { toast.error(r.error.message); return; }
    toast.success(v == null ? "Frete fechado removido: vale o custo calculado." : `Frete fechado em ${brl(v)}: diferença distribuída entre as rotas.`);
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
  // tira entregas da rota e manda para o Melhor Envio com SEDEX; a rota é recalculada (km, horários, pedágios)
  async function enviarPeloCorreio(lista: any[]) {
    if (!lista.length) return;
    const nomes = lista.map((i) => `${[i.endereco, i.numero].filter(Boolean).join(", ")}${i.cidade ? ` (${i.cidade})` : ""}`).join("\n• ");
    if (!window.confirm(`Tirar da rota própria e enviar pelos Correios (SEDEX, Melhor Envio)?\n\n• ${nomes}\n\nA rota é recalculada sem ${lista.length > 1 ? "essas paradas" : "essa parada"}. Nenhum pedido é gerado no Melhor Envio agora.`)) return;
    setProg(`Tirando ${lista.length} entrega(s) da rota…`);
    try {
      const r = await paraCorreios({ data: { loteId: lote.id, ids: lista.map((i) => i.id) } });
      await onAtualizar(); await rotasQ.refetch();
      toast.success(`${r.movidos} entrega(s) saíram da rota e foram para o Melhor Envio${r.sedex ? ` · ${r.sedex} com SEDEX` : ""}${r.sem_sedex ? ` · ${r.sem_sedex} sem cotação SEDEX (recote a entrega)` : ""}. Recalculando a rota…`);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui tirar da rota."); } finally { setProg(null); }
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
    if (rotas.some((r) => r.iniciada_em) && !window.confirm("Há rota em andamento com motorista. Replanejar troca os links dos motoristas (as entregas já com baixa de entregue ficam fora do novo plano). Continuar?")) return;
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
      {equipeTerc.length > 0 && <div className="mt-2 space-y-0.5 text-xs">
        {equipeTerc.map((m) => <div key={m.id}>
          <b>{m.nome}</b> · {m.veiculo_modelo ?? "veículo"} {m.motor} · {nf(m.consumo_km_l, 1)} km/l {m.combustivel.toLowerCase()} · {brl(m.valor_hora)}/h (mín. {brl(m.diaria_minima)}/rota) · desgaste {brl(m.custo_km_desgaste)}/km · leva todas as caixas das entregas da rota</div>)}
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
    {tiradas.length > 0 && <div className="rounded-md border p-2 text-xs text-muted-foreground"><b className="text-foreground">{tiradas.length} entrega(s) tiradas da rota pela gestão</b> vão pelo Melhor Envio e não voltam no replanejamento: {tiradas.slice(0, 8).map((i) => `linha ${i.linha}${i.cidade ? ` (${i.cidade})` : ""}${i.escolha_servico ? ` · ${String(i.escolha_servico).replace(/^Correios · /, "")} ${brl(Number(i.escolha_preco ?? 0))}` : ""}`).join(", ")}{tiradas.length > 8 ? "…" : ""}. Para voltar uma delas, marque-a como rota própria na lista do lote.</div>}
    {comPedido.length > 0 && <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"><b>{comPedido.length} entrega(s) do estado de SP já têm pedido no Melhor Envio</b> e ficam fora da rota própria para não sair em dobro: {comPedido.slice(0, 8).map((i) => `linha ${i.linha}${i.cidade ? ` (${i.cidade})` : ""}`).join(", ")}{comPedido.length > 8 ? "…" : ""}. Para levar com os terceiros, cancele o pedido no Melhor Envio e replaneje.</div>}
    {rotas.length > 0 && <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <CardKpi t="Rotas" v={nf(rotas.length)} sub={`${new Set(rotas.map((r) => r.dia).filter(Boolean)).size} dia(s) usados`} borda="border-l-sky-500" />
        <CardKpi t="Entregas roteirizadas" v={nf(Object.values(porRota).reduce((s, l) => s + l.length, 0))} sub={`de ${proprias.length} de rota própria`} />
        <CardKpi t="Km total (ida e volta)" v={nf(kmTotal, 1)} sub={rotas.length ? `média ${nf(kmTotal / rotas.length, 1)} km/rota` : ""} />
        <CardKpi t="Tempo médio por rota" v={horas(rotas.reduce((s, r) => s + (r.duracao_min ?? 0), 0) / rotas.length)} sub={`saída ${lote?.parametros?.rota?.saida ?? cfg.saida}`} />
        <CardKpi t="Alertas" v={nf(semDia + acima)} sub={semDia || acima ? `${semDia} fora do prazo · ${acima} acima da jornada` : "tudo dentro do prazo"} borda={semDia || acima ? "border-l-amber-500" : "border-l-emerald-500"} />
      </div>
      <div className={`grid grid-cols-2 gap-2 ${op.equipe.includes("NELSON") ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        <div><CardKpi t={`Custo rota própria · ${oc.rotulo}${oc.fechado != null ? " · frete fechado" : ""}`} v={brl(oc.total)} sub={rotas.length ? `${oc.fechado != null ? `calculado ${brl(oc.estimado)} · diferença ${brl(oc.fechado - oc.estimado)} distribuída entre as rotas · ` : ""}${brl(oc.total / Math.max(1, comp.entregas))} por entrega · ${brl(kmTotal ? oc.total / kmTotal : 0)}/km${oc.pedagioTotal ? ` · ${oc.fechado != null ? "calculado com" : "inclui"} ${brl(oc.pedagioTotal)} de pedágio` : ""}` : ""} borda="border-l-sky-500" />
          <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">Frete fechado (R$)
            <input key={String(lote?.parametros?.rota_fechado ?? "")} className="h-7 w-24 rounded-md border bg-background px-1 text-xs text-foreground" inputMode="decimal" placeholder="calculado" defaultValue={fechadoSalvo != null ? String(fechadoSalvo).replace(".", ",") : ""}
              onBlur={(e) => void salvarFechado(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} title="Valor combinado com os motoristas para todas as rotas; a diferença para o calculado é distribuída entre as rotas na proporção do custo de cada uma. Deixe em branco para usar o calculado." /></div></div>
        <CardKpi t="Se fosse por Correios (Melhor Envio)" v={comp.cobertas ? brl(comp.correios) : "—"} sub={comp.cobertas ? `${comp.cobertas < comp.entregas ? `projetado de ${comp.cobertas} de ${comp.entregas} cotadas` : `${comp.entregas} entregas cotadas`} · ${brl(comp.correios / comp.entregas)} por entrega` : "cote a referência para comparar"} />
        {comp.cobertas > 0 && (() => { const custoCob = comp.custo; const d = comp.correios - custoCob; return <CardKpi t={d >= 0 ? "Rota própria sai mais barato" : "Correios sai mais barato"} v={brl(Math.abs(d))} sub={`${nf(Math.abs(d) / Math.max(1, comp.correios) * 100, 0)}% ${d >= 0 ? "de economia" : "a mais na rota própria"}`} borda={d >= 0 ? "border-l-emerald-500" : "border-l-red-500"} tom={d >= 0 ? "text-emerald-700" : "text-red-700"} />; })()}
        {op.equipe.includes("NELSON") && <CardKpi t="Nelson (referência)" v={brl(Math.round((kmTotal * oc.tarifaNelson + oc.pedagioTotal) * 100) / 100)} sub={`${nf(kmTotal, 1)} km × ${brl(oc.tarifaNelson)}${oc.pedagioTotal ? ` + pedágio ${brl(oc.pedagioTotal)}` : ""}`}  />}
      </div>
      {porRegiao.length > 1 && <div className="grid gap-2 md:grid-cols-2">{porRegiao.map((x) => <div key={x.g} className={`rounded-lg border-l-4 border p-2 text-xs ${x.g === "INTERIOR" ? "border-l-sky-500" : "border-l-emerald-500"}`}>
        <b className="text-sm">{ROT_REGIAO[x.g]}</b> · {x.rotas} rota(s) · {x.entregas} entrega(s) · {nf(x.km, 1)} km{x.pedagio ? ` · pedágio ${brl(x.pedagio)}` : ""} · <b>{brl(x.custo)}</b> ({brl(x.custo / Math.max(1, x.entregas))}/entrega)</div>)}</div>}
      {oc.porMotorista.length > 0 && <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm">
        <thead className="bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Motorista</th><th className="p-2 text-right">Rotas</th><th className="p-2 text-right">Dias</th><th className="p-2 text-right">Entregas</th><th className="p-2 text-right">Km</th><th className="p-2 text-right">Horas</th><th className="p-2 text-right">Pedágio</th><th className="p-2 text-right">Custo</th><th className="p-2 text-right">Por entrega</th></tr></thead>
        <tbody>{oc.porMotorista.map((x) => <tr key={x.id} className="border-t"><td className="p-2 font-semibold">{x.nome}</td><td className="p-2 text-right tabular-nums">{x.rotas}</td><td className="p-2 text-right tabular-nums">{x.dias}</td><td className="p-2 text-right tabular-nums">{x.entregas}</td><td className="p-2 text-right tabular-nums">{nf(x.km, 1)}</td><td className="p-2 text-right tabular-nums">{nf(x.horas, 1)}</td><td className="p-2 text-right tabular-nums">{x.pedagio ? brl(x.pedagio) : "—"}</td><td className="p-2 text-right font-semibold tabular-nums">{brl(x.custo)}</td><td className="p-2 text-right tabular-nums">{brl(x.custo / Math.max(1, x.entregas))}</td></tr>)}</tbody>
      </table></div>}
      <MapaRotas origem={origem} rotas={mapaRotas} soltos={soltos} />
      <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2 text-xs">
        <Scale className="size-4" /><b>Custo por entrega (rateio)</b>
        <select value={metodo} onChange={(e) => escolherMetodo(e.target.value as MetodoRateio)} className="h-8 rounded-md border bg-background px-2 text-xs">
          {(Object.keys(ROT_RATEIO) as MetodoRateio[]).map((m) => <option key={m} value={m}>{ROT_RATEIO[m]}</option>)}</select>
        <span className="text-muted-foreground">{metodo === "DISTANCIA" ? "cada parada paga pela distância de ida e volta da fábrica; pedidos no mesmo endereço dividem a parada" : "todas as entregas da rota pagam o mesmo"} · a soma das entregas = custo da rota</span>
        <Button size="sm" variant="outline" className="ml-auto" disabled={exportando || !rotas.length} onClick={() => void exportarRateio()}>{exportando ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}Exportar rateio (Excel)</Button>
      </div>
      <AcompanhamentoRotas lote={lote} origem={origem} nomeDaRota={(r) => nomeDe(motoristaDaVez(r, op.equipe))} />
      <div className="space-y-2">{rotas.map((r) => {
        const ps = porRota[r.id] ?? []; const cor = CORES_ROTA[(r.ordem - 1) % CORES_ROTA.length]; const open = aberta === r.id;
        // pedidos no mesmo endereço = uma parada (o Maps e o motorista veem o endereço uma vez só)
        const grupos = agruparParadas(ps.filter((i) => i.lat != null)); const nParada = new Map<string, { n: number; qtd: number }>(grupos.map((g, k) => [chaveLocal(g), { n: k + 1, qtd: g.itens.length }]));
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
            <span className="text-muted-foreground">{ps.length} entrega(s){grupos.length && grupos.length < ps.length ? ` em ${grupos.length} parada(s)` : ""} · {nf(r.km_total, 1)} km{r.km_volta != null ? ` (com ${nf(r.km_volta, 1)} de volta)` : ""} · {r.saida} → {r.retorno} ({horas(r.duracao_min)})</span>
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
              {(() => { const d = oc.porRota[r.id]?.detalhe; return d ? <span className="pb-2">Combustível {brl(d.combustivel)} ({nf(d.litros, 1)} L) + desgaste {brl(d.desgaste)} + motorista {brl(d.motorista)} ({nf(d.horas, 1)} h){d.pedagio ? ` + pedágio ${brl(d.pedagio)}` : ""}{d.extras ? ` + extras ${brl(d.extras)}` : ""} = {(() => { const aj = oc.porRota[r.id]?.ajuste ?? 0; return aj ? <>{brl(d.total)} {aj > 0 ? "+" : "−"} ajuste ao frete fechado {brl(Math.abs(aj))} = </> : null; })()}<b>{brl(oc.porRota[r.id]?.total ?? d.total)}</b> · {brl((oc.porRota[r.id]?.total ?? d.total) / Math.max(1, Number(r.km_total) || 1))}/km · {brl((oc.porRota[r.id]?.total ?? d.total) / Math.max(1, ps.length))}/entrega</span>
                : <span className="pb-2">Nelson: {nf(r.km_total, 1)} km × {brl(oc.tarifaNelson)}{oc.porRota[r.id]?.pedagio ? ` + pedágio ${brl(oc.porRota[r.id].pedagio)}` : ""}{oc.porRota[r.id]?.ajuste ? ` ${oc.porRota[r.id].ajuste > 0 ? "+" : "−"} ajuste ao frete fechado ${brl(Math.abs(oc.porRota[r.id].ajuste))}` : ""} = <b>{brl(oc.porRota[r.id]?.total ?? 0)}</b></span>; })()}
            </div>
            {oc.porRota[r.id]?.volta && (() => { const v = oc.porRota[r.id].volta!; return <div className="mb-2 rounded-md bg-muted/40 p-1.5 text-xs"><b>Volta à fábrica</b> (última entrega → {origemQ.data?.endereco ?? origem?.nome ?? "fábrica"}), já incluída no custo: {nf(v.km, 1)} km · {oc.porRota[r.id].tipo === "TERCEIRO" ? `combustível ${brl(v.combustivel)} + desgaste ${brl(v.desgaste)}` : `${brl(v.combustivel)} (km × tarifa)`}{v.pedagio ? ` + pedágio ${brl(v.pedagio)}` : " · sem pedágio"} = <b>{brl(v.total)}</b></div>; })()}
            {(oc.porRota[r.id]?.pracas.length ?? 0) > 0 && <div className="mb-2 text-xs"><b>Pedágios no caminho:</b> {oc.porRota[r.id].pracas.map((p, k) => <span key={k} className="mr-2">{k + 1}. {p.nome}{p.volta ? " (volta)" : ""} {p.valor == null ? <span className="text-amber-700">(sem valor)</span> : brl(p.valor)}</span>)}</div>}
            <div className="mb-2 flex flex-wrap gap-2 text-xs">{links.map((l, k) => <a key={k} href={l} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted"><MapPin className="size-3.5" />Google Maps{links.length > 1 ? ` · trecho ${k + 1}/${links.length}` : ""}</a>)}</div>
            <table className="w-full text-sm"><thead><tr className="text-left text-[10px] uppercase text-muted-foreground"><th className="p-1">Parada</th><th className="p-1">Previsto</th><th className="p-1">Cliente / endereço</th><th className="p-1">Bairro · cidade</th><th className="p-1">CEP</th><th className="p-1 text-right">Custo da entrega</th><th className="p-1 text-right">Correios (ref.)</th><th className="p-1 text-right">Economia</th><th className="p-1" /></tr></thead>
              <tbody>{ps.map((i) => { const pa = i.lat != null ? nParada.get(chaveLocal(i)) : null; return <tr key={i.id} className="border-t"><td className="p-1 font-semibold">{pa?.n ?? "—"}{pa && pa.qtd > 1 ? <div className="text-[10px] font-normal text-sky-700">{pa.qtd} pedidos no endereço</div> : null}</td><td className="p-1 tabular-nums">{i.rota_eta}</td><td className="p-1">{i.cliente && <b>{i.cliente} · </b>}{[i.endereco, i.numero, i.complemento].filter(Boolean).join(", ")}{i.pedido && <span className="text-xs text-muted-foreground"> · pedido {i.pedido}</span>}</td><td className="p-1 text-xs">{[i.bairro, i.cidade].filter(Boolean).join(" · ")}</td><td className="p-1 font-mono text-xs">{i.cep}</td><td className="p-1 text-right tabular-nums">{(() => { const x = rateio.get(i.id); return x ? <><b>{brl(x.total)}</b><div className="text-[10px] text-muted-foreground">{nf(x.peso * 100, 1)}% da rota{x.kmIdaVolta != null && metodo === "DISTANCIA" ? ` · ${nf(x.kmIdaVolta, 0)} km` : ""}</div></> : "—"; })()}</td><td className="p-1 text-right text-xs tabular-nums">{i.escolha_preco != null ? `${brl(Number(i.escolha_preco))}${i.escolha_servico ? ` · ${i.escolha_servico}` : ""}` : "—"}</td>
                <td className="p-1 text-right text-xs tabular-nums">{(() => { const x = rateio.get(i.id); if (!x || i.escolha_preco == null) return "—"; const d = Number(i.escolha_preco) - x.total; return <span className={d >= 0 ? "text-emerald-700" : "text-red-700"}>{d >= 0 ? "" : "−"}{brl(Math.abs(d))}</span>; })()}</td>
                <td className="p-1 text-right"><button type="button" disabled={!!prog} onClick={() => void enviarPeloCorreio(pa && pa.qtd > 1 ? ps.filter((x) => x.lat != null && chaveLocal(x) === chaveLocal(i)) : [i])} title="Tirar da rota e enviar pelos Correios (SEDEX, Melhor Envio)" className="whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-50">→ Correios</button></td></tr>; })}</tbody></table>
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
