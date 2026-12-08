// Tela de conferência de movimentados de um almoxarifado/dia (substitui o pop-up do Farol de Movimentados).
// Contagem por SKU; quando diverge do sistema (ou a pedido do conferente) a linha abre a sublista de lotes da composição
// do produto (sistema × WMS) para contar lote a lote, com endereço — e cadastro do local se estiver fora do WMS.
// Acesso direto pelo link do e-mail diário da lista de movimentados.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, FileSpreadsheet, ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, CloudUpload, Layers, Loader2, MapPin, MapPinPlus, Plus, Save, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { carregarMovimentados } from "@/lib/farol-movimentados-carga";
import {
  ALMOX_FAROL, ORIGEM_SALDO, chaveSku, conciliacaoPorDia, diaSP, diferencaConciliacao, movimentosPorDia, saldoECustoPorSku, situacaoDia, statusConciliacao,
  type AlmoxFarol, type Conferencia, type StatusConc,
} from "@/lib/farol-movimentados";
import { CAB_MODELO, lotesParaCorrecao } from "@/lib/inventario-correcao-lotes";
import { enderecoNovo, itensCorrecaoLote, lotesDivergentes, lotesDoSku, lotesPendentes, normalizarLotes, totalLotes, type LoteConf } from "@/lib/conferencia-movimentados-lotes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/conferencia-movimentados/$almox/$dia")({
  component: ConferenciaMovimentadosPage,
  head: () => ({ meta: [{ title: "Conferência de Movimentados" }] }),
});

const sb = supabase as any;
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const nf = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 4 }));
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const corDif = (v: number | null) => (v === null || Math.abs(v) < 1e-9 ? "text-muted-foreground" : v < 0 ? "text-destructive" : "text-emerald-600");
const fmtDif = (v: number | null) => (v === null ? "—" : `${v > 0 ? "+" : ""}${nf(v)}`);
const num = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

type Linha = {
  sku: string; descricao: string; qtd: number; lotesMov: string[]; saldo: number | null;
  ja_conciliado: boolean; conc_status: StatusConc | null;
  qtd_contada: number | null; obs: string; aberto: boolean; lotes: LoteConf[] | null;
};
type Rascunho = Record<string, { qtd_contada: number | null; obs: string; aberto: boolean; lotes: LoteConf[] | null }>;

function ConferenciaMovimentadosPage() {
  const { almox: almoxParam, dia } = Route.useParams();
  const almox = String(almoxParam).toUpperCase() as AlmoxFarol;
  const info = ALMOX_FAROL.find((a) => a.id === almox);
  const origem = info ? ORIGEM_SALDO[almox] : null;
  const hoje = diaSP(new Date());
  const qc = useQueryClient();
  const chaveRascunho = `conf-mov:${almox}:${dia}`;

  const movQ = useQuery({ queryKey: ["conf-mov", "mov", almox, dia], enabled: !!info, queryFn: () => carregarMovimentados(dia, dia) });
  const estoqueQ = useQuery({
    queryKey: ["conf-mov", "estoque", origem], enabled: !!origem,
    queryFn: () => fetchAll<any>((f, t) => sb.from("estoque_sistemico").select("id_produto, lote, quantidade, data_validade, custo_contabil, custo_unitario").eq("origem", origem).order("id").range(f, t)),
  });
  const wmsQ = useQuery({
    queryKey: ["conf-mov", "wms", origem], enabled: !!origem, staleTime: 60_000,
    queryFn: async () => {
      const [pos, ends] = await Promise.all([
        sb.rpc("wms_posicoes", { p_almox: origem, p_codigos: null }),
        sb.from("wms_enderecos").select("codigo, tipo, descricao").eq("almoxarifado", origem).eq("ativo", true).order("codigo"),
      ]);
      return { posicoes: (pos.data ?? []) as { codigo_produto: string; lote: string; endereco: string; quantidade: number }[], enderecos: (ends.data ?? []) as { codigo: string; tipo: string; descricao: string | null }[] };
    },
  });

  const itens = useMemo(() => (movQ.data ? movimentosPorDia(movQ.data.mov).get(`${almox}|${dia}`) ?? [] : []), [movQ.data, almox, dia]);
  const conc = useMemo(() => (movQ.data ? conciliacaoPorDia(movQ.data.conc).get(`${almox}|${dia}`) : undefined), [movQ.data, almox, dia]);
  const conf = useMemo(() => ((movQ.data?.conf ?? []) as Conferencia[]).find((c) => c.almox === almox && String(c.data_movimento).slice(0, 10) === dia) ?? null, [movQ.data, almox, dia]);
  const saldoCusto = useMemo(() => (estoqueQ.data ? saldoECustoPorSku(estoqueQ.data) : null), [estoqueQ.data]);
  const conhecidos = useMemo(() => new Set((wmsQ.data?.enderecos ?? []).map((e) => e.codigo.toUpperCase())), [wmsQ.data]);

  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [obs, setObs] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<"todos" | "pendentes" | "divergentes">("todos");
  const [salvando, setSalvando] = useState(false);
  // Salvamento automático: grava no servidor ~1,5 s depois da última informação digitada.
  const [auto, setAuto] = useState<{ estado: "ok" | "pendente" | "salvando" | "erro"; em: Date | null; erro?: string }>({ estado: "ok", em: null });
  const ultimaChave = useRef<string | null>(null);
  const wmsEnviado = useRef(new Map<string, string>());
  const erroAvisado = useRef<string | null>(null);
  const wmsAvisado = useRef<string | null>(null);
  const chaveSujo = `${chaveRascunho}:pendente`; // marca de alteração ainda não gravada no servidor
  const [rascunhoSujo] = useState(() => { try { return localStorage.getItem(`conf-mov:${String(almoxParam).toUpperCase()}:${dia}:pendente`) === "1"; } catch { return false; } });
  const marcarSujo = (v: boolean) => { try { if (v) localStorage.setItem(chaveSujo, "1"); else localStorage.removeItem(chaveSujo); } catch { /* ok */ } };
  const [cadastro, setCadastro] = useState<{ codigo: string; onOk: (c: string) => void } | null>(null);

  // Monta as linhas uma vez (conferência anterior + rascunho local deste aparelho).
  useEffect(() => {
    if (linhas || !movQ.data) return;
    const anterior = new Map(((conf?.itens ?? []) as any[]).map((i) => [chaveSku(i.sku), i]));
    let rasc: Rascunho = {};
    try { rasc = JSON.parse(localStorage.getItem(chaveRascunho) || "{}"); } catch { /* sem rascunho */ }
    setLinhas(itens.map((i) => {
      const c = conc?.get(chaveSku(i.sku)); const a = anterior.get(chaveSku(i.sku)); const r = rasc[chaveSku(i.sku)];
      const externo = !!c && !(a && !a.ja_conciliado);
      return {
        sku: i.sku, descricao: i.descricao, qtd: i.qtd, lotesMov: i.lotes ?? [], saldo: a?.saldo_sistema ?? i.saldo ?? null,
        ja_conciliado: externo, conc_status: externo ? (c!.divergente ? "DIVERGENTE" : "OK") : null,
        qtd_contada: externo ? null : r?.qtd_contada ?? a?.qtd_contada ?? null, obs: r?.obs ?? a?.obs ?? "",
        aberto: r?.aberto ?? false, lotes: normalizarLotes(r?.lotes) ?? normalizarLotes(a?.lotes),
      };
    }));
    setObs(conf?.observacao ?? "");
  }, [movQ.data, itens, conc, conf, linhas, chaveRascunho]);

  // Rascunho local: não perde a contagem se a página fechar ou a rede cair.
  useEffect(() => {
    if (!linhas) return;
    const r: Rascunho = {};
    for (const l of linhas) if (!l.ja_conciliado || l.lotes || l.obs) r[chaveSku(l.sku)] = { qtd_contada: l.qtd_contada, obs: l.obs, aberto: l.aberto, lotes: l.lotes };
    try { localStorage.setItem(chaveRascunho, JSON.stringify(r)); } catch { /* armazenamento indisponível */ }
  }, [linhas, chaveRascunho]);

  if (!info) return <div className="p-6 text-sm">Almoxarifado inválido. <Link to={"/gestao/farol-movimentados" as any} className="underline">Voltar ao farol</Link></div>;

  const sistemaDe = (l: Linha) => l.saldo ?? saldoCusto?.get(chaveSku(l.sku))?.saldo ?? null;
  const custoDe = (l: Linha) => saldoCusto?.get(chaveSku(l.sku))?.custo ?? null;
  const contadaDe = (l: Linha) => (l.lotes && totalLotes(l.lotes) !== null ? totalLotes(l.lotes) : l.qtd_contada);
  const statusDe = (l: Linha): StatusConc => (l.ja_conciliado ? l.conc_status! : statusConciliacao(sistemaDe(l), contadaDe(l)));
  const set = (sku: string, p: Partial<Linha> | ((l: Linha) => Partial<Linha>)) =>
    setLinhas((ls) => ls!.map((l) => (l.sku === sku ? { ...l, ...(typeof p === "function" ? p(l) : p) } : l)));
  const abrirLotes = (l: Linha) => set(l.sku, (x) => ({ aberto: true, lotes: x.lotes ?? lotesDoSku(x.sku, estoqueQ.data ?? [], wmsQ.data?.posicoes ?? []) }));
  const setLote = (sku: string, chave: string, p: Partial<LoteConf>) => set(sku, (x) => ({ lotes: (x.lotes ?? []).map((lo) => (lo.chave === chave ? { ...lo, ...p } : lo)) }));

  const ls = linhas ?? [];
  const calc = ls.map((l) => { const sistema = sistemaDe(l); const contada = contadaDe(l); return { l, sistema, contada, status: statusDe(l), dif: l.ja_conciliado ? { qtd: null, custo: null } : diferencaConciliacao(sistema, contada, custoDe(l)) }; });
  const conferidos = calc.filter((c) => c.status !== "NAO_CONFERIDO").length;
  const divergentes = calc.filter((c) => c.status === "DIVERGENTE").length;
  const novos = calc.filter((c) => (!c.l.ja_conciliado && c.status !== "NAO_CONFERIDO") || (c.l.ja_conciliado && (totalLotes(c.l.lotes ?? []) !== null || !!c.l.obs))).length;
  const totalCusto = calc.reduce((s, c) => s + (c.dif.custo ?? 0), 0);
  const sit = situacaoDia(itens, conc, dia, hoje);
  const prazo = "prazo" in sit ? sit.prazo : null;
  const q = busca.trim().toLowerCase();
  const visiveis = calc.filter((c) => (!q || c.l.sku.toLowerCase().includes(q) || c.l.descricao.toLowerCase().includes(q) || (c.l.lotes ?? []).some((lo) => lo.lote.toLowerCase().includes(q)))
    && (filtro === "todos" || (filtro === "pendentes" ? c.status === "NAO_CONFERIDO" : c.status === "DIVERGENTE")));

  const montarItens = () => calc.map(({ l, sistema, contada, status }) => ({
    sku: l.sku, descricao: l.descricao, qtd: l.qtd, lotes_mov: l.lotesMov, movimentos: 0, saldo: l.saldo,
    ja_conciliado: l.ja_conciliado, status, saldo_sistema: sistema, qtd_contada: l.ja_conciliado ? null : contada, obs: l.obs || null,
    lotes: l.lotes?.map((lo) => ({ lote: lo.lote, validade: lo.validade, endereco: lo.endereco, sistema: lo.sistema, contagem: lo.contagem, novo: lo.novo })) ?? null,
    lotes_divergentes: l.lotes ? lotesDivergentes(l.lotes) : [],
  }));
  const chaveAtual = linhas && novos ? JSON.stringify([montarItens(), obs]) : null;

  /** Grava a conferência. No automático só leva ao WMS lotes com endereço já cadastrado e que mudaram desde a última gravação. */
  async function registrar(automatico = false) {
    const chave = JSON.stringify([montarItens(), obs]);
    setSalvando(true); setAuto((a) => ({ ...a, estado: "salvando" }));
    try {
      const p_itens = montarItens();
      const { data, error } = await sb.rpc("registrar_conferencia_movimentados", { p_almox: almox, p_data: dia, p_itens, p_observacao: obs });
      if (error) throw error;
      // WMS: posição contada de cada lote (código × lote × almox), criando o endereço quando for novo.
      let wmsOk = 0; const wmsErros: string[] = [];
      for (const { l } of calc) for (const lo of l.lotes ?? []) {
        if (lo.contagem === null || !lo.endereco.trim()) continue;
        if (automatico && !conhecidos.has(lo.endereco.trim().toUpperCase())) continue; // endereço novo: só depois de cadastrado (evita criar local com o código pela metade)
        const kw = `${l.sku}|${lo.lote}`; const vw = `${lo.endereco.trim().toUpperCase()}|${lo.contagem}`;
        if (wmsEnviado.current.get(kw) === vw) continue;
        const r = await sb.rpc("wms_registrar_contagem", { p_almox: origem, p_codigo: l.sku, p_lote: lo.lote, p_endereco: lo.endereco.trim(), p_qtd: lo.contagem, p_descricao: l.descricao, p_referencia: `Conferência movimentados ${info!.nome} ${dm(dia)}` });
        if (r.error) wmsErros.push(`${l.sku}/${lo.lote || "s/ lote"}: ${r.error.message}`); else { wmsOk++; wmsEnviado.current.set(kw, vw); }
      }
      ultimaChave.current = chave; erroAvisado.current = null;
      if (JSON.stringify([montarItens(), obs]) === chave) marcarSujo(false);
      setAuto({ estado: "ok", em: new Date() });
      if (wmsErros.length && (!automatico || wmsAvisado.current !== wmsErros[0])) { wmsAvisado.current = wmsErros[0]; toast.warning(`WMS não atualizado em ${wmsErros.length} lote(s)`, { description: wmsErros.slice(0, 3).join(" · ") }); }
      await qc.invalidateQueries({ queryKey: ["farol-movimentados"] });
      await qc.invalidateQueries({ queryKey: ["conf-mov", "mov", almox, dia] });
      if (wmsOk) await qc.invalidateQueries({ queryKey: ["conf-mov", "wms", origem] });
      if (automatico) return;
      toast.success(`Conferência de ${info!.nome} · ${dm(dia)} registrada`, { description: `${data?.itens_conferidos ?? novos} item(ns) conferido(s), ${data?.divergentes ?? divergentes} divergente(s)${wmsOk ? ` · ${wmsOk} posição(ões) de lote no WMS` : ""}.` });
    } catch (e: any) {
      const msg = e?.message ?? "Não foi possível salvar a conferência";
      setAuto((a) => ({ ...a, estado: "erro", erro: msg }));
      if (!automatico || erroAvisado.current !== msg) { erroAvisado.current = msg; toast.error(msg, { description: automatico ? "A contagem continua guardada neste aparelho; o sistema tenta salvar de novo sozinho." : undefined }); }
    } finally { setSalvando(false); }
  }

  const STATUS: Record<StatusConc, { t: string; c: string }> = {
    OK: { t: "OK", c: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" },
    DIVERGENTE: { t: "Divergente", c: "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-200" },
    NAO_CONFERIDO: { t: "Pendente", c: "bg-muted text-muted-foreground" },
  };
  const carregando = movQ.isLoading || !linhas;
  async function baixarCorrecaoLote() {
    const cor = lotesParaCorrecao(itensCorrecaoLote(ls));
    const divs = calc.filter((c) => c.status === "DIVERGENTE");
    if (!cor.length && !divs.length) { toast.info("Nenhuma divergência nem lote com diferença para exportar."); return; }
    const tratativa = new Map(ls.map((l) => [chaveSku(l.sku), l.obs.trim()]));
    const tr = (sku: string) => tratativa.get(chaveSku(sku)) || "";
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    if (cor.length) {
      // Modelo_Inventário segue o layout padrão de importação (sem colunas extras).
      const ws = XLSX.utils.aoa_to_sheet([CAB_MODELO, ...cor.map((l) => [l.sku, origem ?? "", l.lote, null, l.contado])]);
      ws["!cols"] = [{ wch: 14 }, { wch: 18 }, { wch: 24 }, { wch: 10 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(wb, ws, "Modelo_Inventário");
      const det = XLSX.utils.aoa_to_sheet([["SKU", "Produto", "Lote", "Sistema", "Contado", "Diferença", "Tipo", "Tratativa"], ...cor.map((l) => [l.sku, l.descricao, l.lote, l.sistema, l.contado, l.diferenca, l.tipo === "DIVERGENTE" ? "Divergente" : "Correção de lote", tr(l.sku)])]);
      det["!cols"] = [{ wch: 14 }, { wch: 36 }, { wch: 24 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 16 }, { wch: 50 }];
      XLSX.utils.book_append_sheet(wb, det, "Detalhe");
    }
    if (divs.length) {
      const dv = XLSX.utils.aoa_to_sheet([["SKU", "Produto", "Sistema", "Contagem", "Diferença", "Impacto (custo contábil)", "Contado por lote", "Lotes com diferença", "Tratativa"],
        ...divs.map(({ l, sistema, contada, dif }) => [l.sku, l.descricao, l.ja_conciliado ? null : sistema, l.ja_conciliado ? null : contada, dif.qtd, dif.custo, l.lotes && totalLotes(l.lotes) !== null ? "Sim" : "Não",
          l.lotes ? lotesDivergentes(l.lotes).map((x) => `${x.lote || "s/ lote"} (${x.diferenca > 0 ? "+" : ""}${x.diferenca})`).join("; ") : "", l.obs.trim() || "(sem tratativa)"])]);
      dv["!cols"] = [{ wch: 14 }, { wch: 36 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 10 }, { wch: 40 }, { wch: 50 }];
      XLSX.utils.book_append_sheet(wb, dv, "Divergências");
    }
    XLSX.writeFile(wb, `correcao-lotes-movimentados-${almox}-${dia}.xlsx`);
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 pb-28">
      <datalist id="wms-enderecos">{(wmsQ.data?.enderecos ?? []).map((e) => <option key={e.codigo} value={e.codigo}>{e.descricao ?? e.tipo}</option>)}</datalist>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to={"/gestao/farol-movimentados" as any} className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ArrowLeft className="size-3" />Farol de movimentados</Link>
          <h1 className="text-2xl font-bold">Conferência de movimentados · {info.nome} · {dm(dia)}</h1>
          <p className="text-sm text-muted-foreground">
            {itens.length} item(ns) movimentado(s){prazo ? ` · prazo ${dm(prazo)}${hoje > prazo ? " (vencido)" : ""}` : ""}. Conte cada item; se a contagem não bater com o sistema, a linha abre os lotes do produto para contar lote a lote com o endereço do WMS.
            {conf && ` Última conferência: ${conf.conferente_nome ?? "—"} em ${new Date(conf.conferido_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Conferidos", `${conferidos}/${ls.length}`, ""], ["Divergentes", String(divergentes), divergentes ? "text-destructive" : "text-emerald-600"], ["Pendentes", String(ls.length - conferidos), ls.length - conferidos ? "text-amber-600" : "text-emerald-600"], ["Impacto (custo contábil)", brl(totalCusto), corDif(totalCusto)]].map(([t, v, c]) => (
          <Card key={t}><CardContent className="p-3"><p className="text-[11px] text-muted-foreground">{t}</p><p className={`text-xl font-bold tabular-nums ${c}`}>{v}</p></CardContent></Card>))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar SKU, produto ou lote" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        {(["todos", "pendentes", "divergentes"] as const).map((f) => <Button key={f} size="sm" variant={filtro === f ? "default" : "outline"} onClick={() => setFiltro(f)}>{f === "todos" ? "Todos" : f === "pendentes" ? "Pendentes" : "Divergentes"}</Button>)}
        <Button size="sm" variant="outline" onClick={() => setLinhas((x) => x!.map((l) => { const s = sistemaDe(l); return !l.ja_conciliado && contadaDe(l) === null && s !== null ? { ...l, qtd_contada: s } : l; }))}>Marcar pendentes como OK</Button>
        <Button size="sm" variant="outline" className="gap-1" onClick={() => void baixarCorrecaoLote()}><FileSpreadsheet className="size-4 text-emerald-700" />Excel correção de lote</Button>
      </div>
      {(estoqueQ.isLoading || wmsQ.isLoading) && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" />Lendo saldo por lote e endereços do WMS…</p>}

      {carregando ? <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Carregando a movimentação do dia…</p>
        : !ls.length ? <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">Nenhum item movimentado nas bases neste dia.</CardContent></Card>
        : <div className="space-y-2">{visiveis.map(({ l, sistema, contada, status, dif }) => {
          const temLotes = !!l.lotes; const lotesAtivos = l.aberto && temLotes;
          const precisaLotes = status === "DIVERGENTE";
          const podeLotes = !l.ja_conciliado || l.conc_status === "DIVERGENTE";
          return (
            <Card key={l.sku} className={l.ja_conciliado ? "bg-muted/40" : status === "DIVERGENTE" ? "border-red-300 dark:border-red-900" : ""}>
              <CardContent className="space-y-2 p-3">
                <div className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[minmax(0,2.6fr)_repeat(4,minmax(0,1fr))_auto]">
                  <div className="col-span-2 min-w-0 sm:col-span-1">
                    <span className="font-mono text-[11px] text-muted-foreground">{l.sku}</span>
                    <p className="text-sm font-medium leading-tight">{l.descricao}</p>
                    {(() => { const ends = [...new Set((wmsQ.data?.posicoes ?? []).filter((p) => chaveSku(p.codigo_produto) === chaveSku(l.sku)).map((p) => p.endereco))]; return ends.length ? <span className="mt-0.5 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"><MapPin className="size-3" />{ends.join(" · ")}</span> : <span className="text-[10px] text-muted-foreground">sem endereço no WMS</span>; })()}
                  </div>
                  <div><p className="text-[10px] text-muted-foreground">Mov.</p><p className="text-sm tabular-nums">{nf(l.qtd)}</p></div>
                  <div><p className="text-[10px] text-muted-foreground">Sistema</p><p className="text-sm font-semibold tabular-nums">{l.ja_conciliado ? "—" : nf(sistema)}</p></div>
                  <div><p className="text-[10px] text-muted-foreground">Contagem{temLotes && totalLotes(l.lotes!) !== null ? " (soma dos lotes)" : ""}</p>
                    {l.ja_conciliado ? <p className="text-sm text-muted-foreground">—</p>
                      : temLotes && totalLotes(l.lotes!) !== null ? <p className="text-sm font-semibold tabular-nums">{nf(contada)}</p>
                      : <Input type="number" inputMode="decimal" min={0} className="h-9 text-right" placeholder="qtd" value={l.qtd_contada ?? ""} onChange={(e) => set(l.sku, { qtd_contada: num(e.target.value) })}
                          onBlur={() => { if (!l.aberto && !l.lotes && statusConciliacao(sistemaDe(l), l.qtd_contada) === "DIVERGENTE") abrirLotes(l); }} aria-label={`Contagem ${l.sku}`} />}
                  </div>
                  <div><p className="text-[10px] text-muted-foreground">Dif. / custo</p><p className={`text-sm font-semibold tabular-nums ${corDif(dif.qtd)}`}>{fmtDif(dif.qtd)}</p><p className={`text-[11px] tabular-nums ${corDif(dif.custo)}`}>{dif.qtd === null ? "" : dif.custo === null ? "sem custo" : brl(dif.custo)}</p></div>
                  <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1">
                    {l.ja_conciliado ? <span className={`text-[11px] font-semibold ${status === "DIVERGENTE" ? "text-destructive" : "text-emerald-600"}`}>Atlas · {status === "DIVERGENTE" ? "divergente" : "OK"}</span>
                      : <span className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-semibold ${STATUS[status].c}`}>{STATUS[status].t}</span>}
                    {podeLotes && <Button size="sm" variant={precisaLotes && !lotesAtivos ? "default" : "outline"} className="h-8 gap-1" onClick={() => (lotesAtivos ? set(l.sku, { aberto: false }) : abrirLotes(l))}>
                      {lotesAtivos ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<Layers className="size-4" />Lotes{l.lotes ? ` (${l.lotes.length})` : ""}</Button>}
                  </div>
                </div>
                {precisaLotes && !lotesAtivos && podeLotes && <p className="rounded bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950/30 dark:text-red-200">{l.ja_conciliado ? "Divergência apontada na conciliação do Atlas" : "Divergência"}: confira lote a lote para identificar a tratativa. <button type="button" className="font-semibold underline" onClick={() => abrirLotes(l)}>Abrir lotes</button></p>}
                {lotesAtivos && <SublistaLotes l={l} conhecidos={conhecidos} onLote={(ch, p) => setLote(l.sku, ch, p)}
                  onAdd={() => set(l.sku, (x) => ({ lotes: [...(x.lotes ?? []), { chave: `novo:${Date.now()}`, lote: "", validade: null, sistema: 0, endereco: "", enderecosWms: [], contagem: null, novo: true }] }))}
                  onRemove={(ch) => set(l.sku, (x) => ({ lotes: (x.lotes ?? []).filter((lo) => lo.chave !== ch) }))}
                  onCadastrar={(codigo, ok) => setCadastro({ codigo, onOk: ok })} />}
                {(status === "DIVERGENTE" || l.obs) && <Input className="h-8 text-xs" placeholder="Tratativa / observação do item" value={l.obs} maxLength={300} onChange={(e) => set(l.sku, { obs: e.target.value })} />}
              </CardContent>
            </Card>);
        })}
          {!visiveis.length && <p className="p-4 text-center text-sm text-muted-foreground">Nenhum item no filtro.</p>}
        </div>}

      <Textarea placeholder="Observação geral (opcional): o que foi encontrado, tratativa das divergências…" value={obs} maxLength={1000} onChange={(e) => setObs(e.target.value)} className="min-h-16" />

      <AutoSalvar chave={chaveAtual} ultima={ultimaChave} ocupado={salvando} pronto={!!linhas && !estoqueQ.isLoading && !wmsQ.isLoading} sujo={rascunhoSujo} erro={auto.estado === "erro"} onPendente={() => { marcarSujo(true); setAuto((a) => (a.estado === "pendente" ? a : { ...a, estado: "pendente" })); }} onSalvar={() => void registrar(true)} />

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-x-2 text-sm">{conferidos}/{ls.length} conferido(s) · <b className={divergentes ? "text-destructive" : ""}>{divergentes} divergente(s)</b> ·
            {auto.estado === "salvando" ? <span className="inline-flex items-center gap-1 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />Salvando…</span>
              : auto.estado === "pendente" ? <span className="inline-flex items-center gap-1 text-amber-700"><CloudUpload className="size-3.5" />Salvando em instantes…</span>
              : auto.estado === "erro" ? <span className="inline-flex items-center gap-1 text-destructive" title={auto.erro}><AlertTriangle className="size-3.5" />Não salvou — guardado neste aparelho</span>
              : auto.em ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-3.5" />Salvo automaticamente às {auto.em.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
              : <span className="text-muted-foreground">Salvamento automático ativo</span>}
          </span>
          <Button variant="outline" onClick={() => void registrar()} disabled={salvando || !novos} title="O salvamento é automático; use para gravar já, inclusive endereços novos no WMS">{salvando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar agora ({novos})</Button>
        </div>
      </div>

      {cadastro && <CadastroEndereco origem={origem!} codigo={cadastro.codigo} onClose={() => setCadastro(null)}
        onOk={async (c) => { cadastro.onOk(c); setCadastro(null); await qc.invalidateQueries({ queryKey: ["conf-mov", "wms", origem] }); }} />}
    </div>
  );
}

function SublistaLotes({ l, conhecidos, onLote, onAdd, onRemove, onCadastrar }: {
  l: Linha; conhecidos: ReadonlySet<string>; onLote: (chave: string, p: Partial<LoteConf>) => void; onAdd: () => void; onRemove: (chave: string) => void; onCadastrar: (codigo: string, ok: (c: string) => void) => void;
}) {
  const lotes = l.lotes ?? [];
  const soma = totalLotes(lotes); const sis = lotes.reduce((s, x) => s + x.sistema, 0); const pend = lotesPendentes(lotes);
  return (
    <div className="rounded-lg border bg-muted/30 p-2">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs"><b className="flex items-center gap-1"><Layers className="size-3.5" />Lotes da composição · conte cada lote no endereço</b>
        <span className="text-muted-foreground">Lote não encontrado: 0 · {pend ? `${pend} lote(s) sem contagem` : <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-3" />todos contados</span>}</span></div>
      <div className="space-y-1.5">
        <div className="hidden grid-cols-[1.1fr_1.4fr_0.9fr_0.7fr_0.9fr_0.7fr_auto] gap-2 px-1 text-[10px] font-semibold uppercase text-muted-foreground sm:grid"><span>Endereço WMS</span><span>Lote</span><span>Validade</span><span className="text-right">Sistema</span><span className="text-right">Contagem</span><span className="text-right">Dif.</span><span /></div>
        {lotes.map((lo) => {
          const d = lo.contagem === null ? null : Math.round((lo.contagem - lo.sistema) * 10000) / 10000;
          const novoEnd = enderecoNovo(lo.endereco, conhecidos);
          return (
            <div key={lo.chave} className="grid grid-cols-2 items-center gap-2 rounded bg-background p-1.5 sm:grid-cols-[1.1fr_1.4fr_0.9fr_0.7fr_0.9fr_0.7fr_auto]">
              <div className="flex items-center gap-1">
                <div className="relative flex-1"><MapPin className="absolute left-2 top-2 size-3.5 text-amber-600" /><Input list="wms-enderecos" className="h-8 pl-7 font-mono text-xs uppercase" placeholder="Endereço" value={lo.endereco} onChange={(e) => onLote(lo.chave, { endereco: e.target.value.toUpperCase() })} /></div>
                {novoEnd && <Button type="button" size="icon" variant="outline" className="size-8 shrink-0" title="Endereço fora do WMS: cadastrar local" onClick={() => onCadastrar(lo.endereco, (c) => onLote(lo.chave, { endereco: c }))}><MapPinPlus className="size-4 text-amber-700" /></Button>}
              </div>
              {lo.novo ? <Input className="h-8 font-mono text-xs" placeholder="Lote fora do sistema" value={lo.lote} onChange={(e) => onLote(lo.chave, { lote: e.target.value.trim() })} />
                : <span className="truncate font-mono text-xs" title={lo.lote}>{lo.lote || "(sem lote)"}{(lo.enderecosWms?.length ?? 0) > 1 && <span className="ml-1 text-[10px] text-muted-foreground">também em {lo.enderecosWms.slice(1).join(", ")}</span>}</span>}
              {lo.novo ? <Input type="date" className="h-8 text-xs" value={lo.validade ?? ""} onChange={(e) => onLote(lo.chave, { validade: e.target.value || null })} />
                : <span className="text-xs tabular-nums">{lo.validade ? new Date(lo.validade + "T12:00:00").toLocaleDateString("pt-BR") : "—"}</span>}
              <span className="text-right text-xs font-semibold tabular-nums">{nf(lo.sistema)}</span>
              <Input type="number" inputMode="decimal" min={0} className="h-8 text-right text-xs" placeholder="qtd" value={lo.contagem ?? ""} onChange={(e) => onLote(lo.chave, { contagem: num(e.target.value) })} aria-label={`Contagem lote ${lo.lote}`} />
              <span className={`text-right text-xs font-semibold tabular-nums ${corDif(d)}`}>{fmtDif(d)}</span>
              <div className="flex justify-end">{lo.novo && <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => onRemove(lo.chave)} aria-label="Remover lote"><Trash2 className="size-4" /></Button>}</div>
              {novoEnd && <p className="col-span-full text-[10px] text-amber-700">Endereço "{lo.endereco}" não está no mapeamento do WMS deste almoxarifado — cadastre o local (ícone) ou ele será criado ao registrar, se o código for válido.</p>}
            </div>);
        })}
        {!lotes.length && <p className="px-1 text-xs text-muted-foreground">O sistema não tem lote com saldo para este produto. Inclua o lote encontrado.</p>}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <Button type="button" size="sm" variant="outline" className="h-8 gap-1" onClick={onAdd}><Plus className="size-4" />Lote fora do sistema</Button>
        <span>Sistema {nf(sis)} · Contado {nf(soma)} · <b className={corDif(soma === null ? null : soma - sis)}>Dif. {fmtDif(soma === null ? null : Math.round((soma - sis) * 10000) / 10000)}</b></span>
      </div>
    </div>
  );
}

function CadastroEndereco({ origem, codigo, onClose, onOk }: { origem: string; codigo: string; onClose: () => void; onOk: (c: string) => void }) {
  const [cod, setCod] = useState(codigo.toUpperCase()); const [tipo, setTipo] = useState(""); const [desc, setDesc] = useState(""); const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    const r = await sb.rpc("wms_cadastrar_endereco", { p_almox: origem, p_codigo: cod, p_tipo: tipo || null, p_descricao: desc || null });
    setSalvando(false);
    if (r.error) return toast.error(r.error.message);
    toast.success(`Endereço ${r.data?.codigo ?? cod} cadastrado no WMS`); onOk(r.data?.codigo ?? cod);
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><MapPinPlus className="size-5" />Cadastrar local no WMS</DialogTitle><DialogDescription>O item está num local fora do mapeamento do almoxarifado {origem}. O local passa a valer para contagem, separação e inventário.</DialogDescription></DialogHeader>
        <div className="space-y-2 text-sm">
          <label className="block text-xs font-semibold">Código do endereço<Input className="mt-1 font-mono uppercase" value={cod} onChange={(e) => setCod(e.target.value.toUpperCase())} placeholder="Ex.: K4, PP-03, CAMARA 1" /></label>
          <label className="block text-xs font-semibold">Tipo<select className="mt-1 h-9 w-full rounded-md border bg-background px-2" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {[["", "Automático (pelo código)"], ["estante", "Estante"], ["porta_palete", "Porta-palete"], ["camara_fria", "Câmara fria"], ["area", "Área / chão"], ["recebimento", "Recebimento"], ["expedicao", "Expedição"], ["quarentena", "Quarentena"], ["outro", "Outro"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
          <label className="block text-xs font-semibold">Descrição (opcional)<Input className="mt-1" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Ex.: prateleira ao lado da câmara" /></label>
        </div>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando || !cod.trim()}>{salvando && <Loader2 className="size-4 animate-spin" />}Cadastrar</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dispara o salvamento 1,5 s depois da última alteração (sem gravar de novo o que já está salvo; após falha, nova tentativa a cada 20 s). */
function AutoSalvar({ chave, ultima, ocupado, pronto, sujo, erro, onPendente, onSalvar }: { chave: string | null; ultima: { current: string | null }; ocupado: boolean; pronto: boolean; sujo: boolean; erro: boolean; onPendente: () => void; onSalvar: () => void }) {
  const base = useRef(false);
  const cb = useRef(onSalvar); cb.current = onSalvar;
  useEffect(() => {
    // Abrir a tela não grava nada — salvo se o rascunho deste aparelho tinha alteração que não chegou ao servidor.
    if (!base.current) { if (!pronto) return; base.current = true; if (!sujo) { ultima.current = chave; return; } }
    if (!chave || chave === ultima.current || ocupado) return;
    if (!erro) onPendente();
    const t = setTimeout(() => cb.current(), erro ? 20000 : 1500); // depois de uma falha, tenta de novo a cada 20 s
    return () => clearTimeout(t);
  }, [chave, ocupado, pronto]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
