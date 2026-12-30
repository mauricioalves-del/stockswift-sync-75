// Conferência do inventário: Contagem (lista cega da minha dupla), Recontagem (aba separada, vira contagem final)
// e Painel da gestão (progresso por dupla, divergências, resultado final e exportação).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Calculator, Check, Pencil, Download, FileSpreadsheet, MapPin, PackagePlus, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { sounds } from "@/lib/audio";
import { gerarFechamentoOficial } from "@/lib/inventario-geral-fechamento";
import { AcoesPosInventario } from "@/components/inventario-geral/AcoesPosInventario";
import { TerceiraContagem } from "@/components/inventario-geral/TerceiraContagem";
import { EncerrarRecontagemDialog, EtapaBadge, FinalizarDialog, FluxoAuditado } from "@/components/inventario-geral/FluxoAuditado";
import { RelatorioAuditoriaButton } from "@/components/inventario-geral/RelatorioAuditoria";
import { TrendSlackBotao } from "@/components/inventario-geral/TrendSlack";
import { somarTransitoMissao, type NotaTransitoMissao, type TransitoMissao } from "@/lib/missao-transito";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchAll } from "@/lib/fetch-all";
import { acuracidadePorItem } from "@/lib/inventario-acuracidade";
import { sinalLote, validarSinalLote } from "@/lib/inventario-sinalizacao-lotes";
import { tomUnidade, unidadeDosLotes } from "@/lib/inventario-unidade";
import { acessoConferencia } from "@/lib/inventario-acesso-conferencia";
import { useRole } from "@/hooks/useRole";
import { aplicarPendentes, chaveManual, chaveRegistrar, ehFalhaDeRede, enfileirar, enviarFila, gravarFila, lerFila, type OpOffline } from "@/lib/inventario-offline";
import { ConciliacaoFaturamento } from "@/components/inventario-geral/ConciliacaoFaturamento";
import { CalculadoraFlutuante } from "@/components/inventario-geral/Calculadora";
import { CorrecaoLotesDialog } from "@/components/inventario-geral/CorrecaoLotesDialog";
import { baixarPlanilhaCega, ImportarContagemDialog } from "@/components/inventario-geral/PlanilhaContagem";
import { dataHora, nomeUsuario, num, sb, StatusInv, type Usuario } from "@/components/inventario-geral/comum";

export const Route = createFileRoute("/_authenticated/inventario-geral/$id")({ component: Pagina, head: () => ({ meta: [{ title: "Contagem de Inventário · Inventário" }, { name: "description", content: "Contagem, recontagem e acuracidade por item do inventário." }, { property: "og:title", content: "Contagem de Inventário · Inventário" }, { property: "og:description", content: "Acompanhe os itens conferidos, acurados e divergentes do inventário." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }) });

function Pagina() {
  const { id } = Route.useParams(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ["inv", id], queryFn: async () => {
    const [inv, du, g, me] = await Promise.all([sb.from("inv_inventarios").select("*").eq("id", id).single(), sb.from("inv_duplas").select("*").eq("inventario_id", id).order("nome"), sb.rpc("inv_sou_gestor"), sb.auth.getUser()]);
    return { inv: inv.data as any, duplas: (du.data ?? []) as any[], gestor: g.data === true, uid: me.data.user?.id as string };
  } });
  const { isAdmin } = useRole();
  const [tentou, setTentou] = useState(false); const [gerando, setGerando] = useState(false); const [finalizando, setFinalizando] = useState(false); const [encerrando2, setEncerrando2] = useState(false);
  useEffect(() => { // gera a lista sozinho quando chega a data/hora planejada
    const v = q.data?.inv; if (!v || tentou || v.status !== "planejado" || Date.parse(v.data_geracao) > Date.now()) return;
    setTentou(true); sb.rpc("inv_gerar_lista", { p_inv: id }).then((r: any) => { if (!r.error) { toast.success(`Lista gerada: ${r.data} item(ns).`); qc.invalidateQueries({ queryKey: ["inv", id] }); } });
  }, [q.data, tentou, id, qc]);
  if (!q.data?.inv) return <p className="py-10 text-center text-muted-foreground">{q.isLoading ? "Carregando…" : "Inventário não encontrado."}</p>;
  const { inv, duplas, gestor, uid } = q.data;
  const minhas = duplas.filter((d) => [d.membro1, d.membro2].includes(uid));
  const acessoContagem = acessoConferencia(isAdmin, minhas.some((d) => d.conta));
  const ciclica = !!inv.so_grupos_duplas;
  const auditado = inv.fluxo_auditado !== false; const aberto = ["lista_gerada", "em_contagem", "em_recontagem"].includes(inv.status);
  // Fluxo auditado: qualquer dupla pode receber recontagem (a fila é por SKU, nunca de quem contou) e a 3ª contagem do planejamento
  const acessoRecontagem = acessoConferencia(isAdmin, auditado ? minhas.length > 0 : minhas.some((d) => d.reconta));
  const fazTerceira = auditado && !isAdmin && minhas.some((d) => d.id === inv.terceira_dupla_id);
  const r = () => qc.invalidateQueries({ queryKey: ["inv", id] });
  async function gerarFechamento() {
    setGerando(true); const t = toast.loading("Gerando o fechamento oficial…");
    try { const res = await gerarFechamentoOficial(id, (m) => toast.loading(`Fechamento oficial: ${m}`, { id: t }));
      toast.success(`Fechamento oficial #${res.fechamentoId} gerado: ${res.total} SKU(s), ${res.divergentes} divergência(s). Segue para as assinaturas no Atlas.`, { id: t, duration: 8000 }); r();
    } catch (e: any) { toast.error(e?.message ?? String(e), { id: t }); } finally { setGerando(false); }
  }
  async function acao(fn: string, args: any, ok: string) { const res = await sb.rpc(fn, args); if (res.error) { toast.error(res.error.message); return null; } toast.success(ok); r(); qc.invalidateQueries({ queryKey: ["inv-tarefas", id] }); qc.invalidateQueries({ queryKey: ["inv-painel", id] }); return res; }
  const abaPadrao = fazTerceira && inv.status === "em_recontagem" ? "terceira" : inv.status === "em_recontagem" && (auditado ? minhas.length > 0 : minhas.some((d) => d.reconta)) ? "recontagem" : minhas.length ? "contagem" : "painel";
  return (
    <div className="space-y-4">
      <Link to="/inventario-geral" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ArrowLeft className="size-3" />Contagem de Inventário</Link>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-xl bg-slate-900 px-4 py-4 text-white sm:px-5 md:flex md:flex-wrap md:items-end md:justify-between">
        <div className="min-w-0"><h1 className="break-words text-lg font-bold sm:text-xl">#{inv.numero} · {inv.titulo}</h1><p className="mt-1 break-words text-xs leading-5 text-slate-300">{inv.almoxarifado} · lista {inv.gerada_em ? `gerada em ${dataHora(inv.gerada_em)}` : `programada para ${dataHora(inv.data_geracao)}`}{inv.criterio_abc ? ` · classe ${inv.criterio_abc}` : ""}{ciclica ? " · contagem cíclica (lista de conferência, sem fechamento oficial)" : ""}{minhas.length ? ` · você: ${minhas.map((d) => d.nome).join(", ")}` : ""}</p></div>
        <div className="flex flex-wrap items-center gap-2"><StatusInv s={inv.status} />
          {inv.fechamento_id ? <Link to="/atlas/assinatura-fechamento/$id" params={{ id: String(inv.fechamento_id) }}><Button size="sm" variant="secondary">Fechamento oficial #{inv.fechamento_id}</Button></Link>
            : isAdmin && inv.status === "finalizado" && !ciclica && <Button size="sm" variant="secondary" disabled={gerando} onClick={gerarFechamento}>{gerando ? "Gerando…" : "Gerar fechamento oficial"}</Button>}
          {gestor && inv.status !== "planejado" && <RelatorioAuditoriaButton inv={inv} />}
          {gestor && !["planejado", "lista_gerada", "cancelado"].includes(inv.status) && <TrendSlackBotao inv={inv} />}
          {gestor && inv.status === "planejado" && <Button size="sm" variant="secondary" onClick={() => acao("inv_gerar_lista", { p_inv: id }, "Lista gerada.")}>Gerar lista agora</Button>}
          {gestor && ["lista_gerada", "em_contagem", "em_recontagem"].includes(inv.status) && <Button size="sm" variant="outline" title="Preenche o local de cada item sem local com o endereço do WMS (código × lote × almox)" onClick={async () => { const res = await sb.rpc("wms_preencher_inventario", { p_inv: id }); if (res.error) return toast.error(res.error.message); toast.success(`${res.data ?? 0} item(ns) com endereço do WMS.`); qc.invalidateQueries({ queryKey: ["inv-locais", id] }); }}><MapPin className="mr-1 size-4" />Endereços do WMS</Button>}
          {gestor && ["lista_gerada", "em_contagem"].includes(inv.status) && <Button size="sm" variant="secondary" onClick={() => confirm(auditado ? "Encerrar a 1ª contagem? Lotes não contados contam como zero e o SKU vai para a recontagem independente. A finalização continua com o Administrador." : "Encerrar a 1ª contagem e apurar as divergências? Itens não contados contam como divergência.") && acao("inv_apurar", { p_inv: id }, "1ª contagem encerrada; divergências na fila de recontagem.")}>Encerrar 1ª contagem</Button>}
          {isAdmin && aberto && auditado && inv.status !== "lista_gerada" && <Button size="sm" variant="secondary" title="Encerra a recontagem dos SKUs que não serão recontados (vale a última contagem de cada lote)" onClick={() => setEncerrando2(true)}>Encerrar 2ª contagem</Button>}
          {isAdmin && aberto && <Button size="sm" variant="secondary" onClick={() => setFinalizando(true)}>{ciclica ? "Finalizar contagem cíclica" : "Finalizar inventário"}</Button>}
        </div>
      </div>
      {ciclica && <ObservacaoCiclica inv={inv} podeEditar={gestor} onSalvo={r} />}
      <Tabs defaultValue={abaPadrao}>
        <TabsList className="h-auto w-full justify-start overflow-x-auto">{acessoContagem.visivel && <TabsTrigger className="shrink-0" value="contagem">Contagem</TabsTrigger>}{acessoRecontagem.visivel && <TabsTrigger className="shrink-0" value="recontagem">Recontagem</TabsTrigger>}{gestor && <TabsTrigger className="shrink-0" value="painel">Painel da gestão</TabsTrigger>}{((isAdmin && (auditado ? inv.status !== "planejado" : ["em_recontagem", "finalizado"].includes(inv.status))) || fazTerceira) && <TabsTrigger className="shrink-0" value="terceira">3ª contagem</TabsTrigger>}{gestor && <TabsTrigger className="shrink-0" value="faturamento">Conciliação de faturamento</TabsTrigger>}{isAdmin && inv.status === "finalizado" && <TabsTrigger className="shrink-0" value="acoes">Ações pós-inventário</TabsTrigger>}</TabsList>
        {acessoContagem.visivel && <TabsContent value="contagem"><Conferencia inv={inv} fase="contagem" aberta={acessoContagem.podeLancar && ["lista_gerada", "em_contagem"].includes(inv.status)} visaoAdministrativa={acessoContagem.visaoAdministrativa} uid={uid} /></TabsContent>}
        {acessoRecontagem.visivel && <TabsContent value="recontagem"><Conferencia inv={inv} fase="recontagem" aberta={acessoRecontagem.podeLancar && (auditado ? aberto : inv.status === "em_recontagem")} visaoAdministrativa={acessoRecontagem.visaoAdministrativa} uid={uid} /></TabsContent>}
        {fazTerceira && <TabsContent value="terceira"><Conferencia inv={inv} fase="terceira" aberta={aberto} visaoAdministrativa={false} uid={uid} /></TabsContent>}
        {gestor && <TabsContent value="painel"><Painel inv={inv} duplas={duplas} /></TabsContent>}
        {isAdmin && (auditado ? inv.status !== "planejado" : ["em_recontagem", "finalizado"].includes(inv.status)) && <TabsContent value="terceira"><TerceiraContagem inv={inv} /></TabsContent>}
        {gestor && <TabsContent value="faturamento"><ConciliacaoFaturamento inv={inv} /></TabsContent>}
        {isAdmin && inv.status === "finalizado" && <TabsContent value="acoes"><AcoesPosInventario inv={inv} /></TabsContent>}
      </Tabs>
      {!minhas.length && !gestor && <p className="text-sm text-muted-foreground">Você não está escalado neste inventário.</p>}
      {isAdmin && auditado && <EncerrarRecontagemDialog inv={inv} aberto={encerrando2} onFechar={() => setEncerrando2(false)} onOk={r} />}
      {isAdmin && <FinalizarDialog inv={inv} aberto={finalizando} onFechar={() => setFinalizando(false)} onFinalizado={() => { setFinalizando(false); r(); qc.invalidateQueries({ queryKey: ["inv-painel", id] }); if (!ciclica) gerarFechamento(); }} />}
    </div>
  );
}

/** Contagem cíclica de grupo: observação com a justificativa da contagem e dos ajustes realizados (sem fechamento oficial). */
function ObservacaoCiclica({ inv, podeEditar, onSalvo }: { inv: any; podeEditar: boolean; onSalvo: () => void }) {
  const [txt, setTxt] = useState<string>(inv.observacao ?? ""); const [estado, setEstado] = useState<"" | "salvando" | "ok">("");
  useEffect(() => { setTxt(inv.observacao ?? ""); }, [inv.observacao]);
  async function salvar() {
    if ((inv.observacao ?? "") === txt.trim()) return;
    setEstado("salvando"); const r = await sb.from("inv_inventarios").update({ observacao: txt.trim() || null }).eq("id", inv.id);
    if (r.error) { setEstado(""); return toast.error(r.error.message); }
    setEstado("ok"); onSalvo();
  }
  return (
    <Card><CardContent className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">Observação da contagem cíclica</b><span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Lista de conferência · não gera fechamento oficial</span></div>
      <p className="text-xs text-muted-foreground">Justificativa da contagem e dos ajustes realizados. É obrigatória para finalizar e sai no Dossiê de auditoria.</p>
      <Textarea disabled={!podeEditar} rows={3} value={txt} onChange={(e) => { setTxt(e.target.value); setEstado(""); }} onBlur={salvar} placeholder="Ex.: conferência cíclica de Produto Acabado pedida pela controladoria; lote X ajustado por erro de apontamento na produção…" />
      <div className="h-4 text-[11px]">{estado === "salvando" ? <span className="text-muted-foreground">salvando…</span> : estado === "ok" ? <span className="font-semibold text-emerald-700">✓ salvo</span> : null}</div>
    </CardContent></Card>
  );
}

type Linha = { id: string; codigo_produto: string; descricao: string; lote: string; grupo: string | null; unidade: string | null; origem_item: string; qtd: number | null; identificado: boolean | null; registrado_em: string | null; sistema: number | null; observacao: string | null; criado_por_mim: boolean };
const TOL_PADRAO = 5;
const LIMITE_TENTATIVAS = 5;
const validadeOk = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T12:00:00`).getTime()) && Number(d.slice(0, 4)) >= 2000 && Number(d.slice(0, 4)) <= 2100;
const dataValidade = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("pt-BR");
function classe(cont: number, sis: number, tol: number) { if (!sis) return cont === 0 ? "OK" : "POS"; const d = ((cont - sis) / sis) * 100; return Math.abs(d) <= tol ? "OK" : d > 0 ? "POS" : "NEG"; }
const ROT_CLASSE = {
  OK: ["QUANTIDADE CORRETA", "bg-success text-success-foreground", "border-success bg-success/10"],
  POS: ["DIVERGÊNCIA (+)", "bg-count-surplus text-count-surplus-foreground", "border-count-surplus bg-count-surplus/10"],
  NEG: ["DIVERGÊNCIA (−)", "bg-destructive text-destructive-foreground", "border-destructive bg-destructive/10"],
} as const;

/** Sinal sonoro + vibração (celular) como na Contagem Cíclica. */
function feedback(tipo: "ok" | "divergente" | "erro" | "salvo") {
  try { if (tipo === "ok") sounds.success(); else if (tipo === "divergente") sounds.divergente(); else if (tipo === "erro") sounds.error(); else sounds.scan(); } catch { /* sem áudio */ }
  try { navigator.vibrate?.(tipo === "ok" ? 80 : tipo === "divergente" ? [200, 100, 200, 100, 350] : tipo === "erro" ? [400] : 40); } catch { /* sem vibração */ }
}

/** Lista de contagem no modelo da Contagem Cíclica: um SKU por linha, contagem por lote, trânsito, baixas em aprovação e status. */
function Conferencia({ inv, fase, aberta, visaoAdministrativa, uid }: { inv: any; uid: string; fase: "contagem" | "recontagem" | "terceira"; aberta: boolean; visaoAdministrativa: boolean }) {
  const qc = useQueryClient(); const tol = Number(inv.tolerancia_pct ?? TOL_PADRAO);
  const cacheKey = `inv-tarefas-cache:${uid}:${inv.id}:${fase}${visaoAdministrativa ? ":admin" : ""}`; // por usuário: aparelho compartilhado não mostra a lista de outra dupla
  const q = useQuery({ queryKey: ["inv-tarefas", inv.id, fase, visaoAdministrativa, uid], retry: (n) => navigator.onLine && n < 2, refetchInterval: fase !== "contagem" && aberta ? 20_000 : visaoAdministrativa && ["lista_gerada", "em_contagem", "em_recontagem"].includes(inv.status) ? 10_000 : false, queryFn: async () => {
    if (visaoAdministrativa) {
      const itens = await fetchAll<any>((a, z) => {
        const consulta = sb.from("inv_itens").select("*").eq("inventario_id", inv.id);
        return (fase === "recontagem" ? (inv.fluxo_auditado !== false ? consulta.not("recontagem_liberada_em", "is", null) : consulta.eq("divergente", true)) : consulta).order("grupo").order("codigo_produto").order("lote").order("id").range(a, z);
      });
      return itens.map((i): Linha => ({ id: i.id, codigo_produto: i.codigo_produto, descricao: i.descricao, lote: i.lote, grupo: i.grupo, unidade: i.unidade, origem_item: i.origem_item, qtd: fase === "recontagem" ? i.qtd_recontagem : i.qtd_contagem, identificado: fase === "recontagem" ? i.identificado_recontagem : null, registrado_em: fase === "recontagem" ? i.recontado_em : i.contado_em, sistema: i.qtd_sistema, observacao: i.observacao, criado_por_mim: false }));
    }
    const r = await sb.rpc("inv_minhas_tarefas", { p_inv: inv.id, p_fase: fase }); if (r.error) throw r.error; const d = (r.data ?? []) as Linha[]; try { localStorage.setItem(cacheKey, JSON.stringify(d)); } catch { /* cheio */ } return d;
  } });
  const [fila, setFila] = useState<OpOffline[]>([]); const [online, setOnline] = useState(true); const [cache, setCache] = useState<Linha[] | null>(null);
  useEffect(() => {
    try { for (const k of Object.keys(localStorage)) if (/^inv-tarefas-cache:[^:]+:(contagem|recontagem|terceira)/.test(k)) localStorage.removeItem(k); } catch { /* sem acesso */ }
    try { const c = localStorage.getItem(cacheKey); if (c) setCache(JSON.parse(c)); } catch { /* sem cache */ }
    const atualizar = () => setFila(lerFila().filter((o) => o.inv === inv.id));
    const enviar = async () => { if (!navigator.onLine || !lerFila().length) return; const n = await enviarFila(sb, (m) => toast.error(`Lançamento offline recusado: ${m}`)); if (n) { toast.success(`${n} lançamento(s) feitos sem sinal foram enviados.`); qc.invalidateQueries({ queryKey: ["inv-tarefas", inv.id] }); } };
    const on = () => { setOnline(true); enviar(); }, off = () => setOnline(false);
    setOnline(navigator.onLine); atualizar(); enviar();
    window.addEventListener("inv-offline-fila", atualizar); window.addEventListener("online", on); window.addEventListener("offline", off);
    const t = setInterval(enviar, 20_000);
    return () => { window.removeEventListener("inv-offline-fila", atualizar); window.removeEventListener("online", on); window.removeEventListener("offline", off); clearInterval(t); };
  }, [cacheKey, inv.id, qc]);
  const guardar = (op: OpOffline) => { gravarFila(enfileirar(lerFila(), op)); feedback("salvo"); toast.info("Sem sinal: lançamento guardado no aparelho e enviado ao reconectar."); };
  const linhas = useMemo(() => aplicarPendentes(q.data ?? cache ?? [], fila, fase), [q.data, cache, fila, fase]); const skus = useMemo(() => [...new Set(linhas.map((l) => l.codigo_produto))], [linhas]);
  const extras = useQuery({ queryKey: ["inv-extras", inv.id, skus.join(",")], enabled: skus.length > 0, staleTime: 60_000, queryFn: async () => {
    const fam = new Map<string, string>(), baixas = new Map<string, number>();
    for (let k = 0; k < skus.length; k += 200) {
      const lote = skus.slice(k, k + 200);
      const [f, b] = await Promise.all([sb.from("familias").select("codigo_produto, familia").in("codigo_produto", lote), sb.from("baixa_operacional").select("codigo_produto, quantidade").in("status_fluxo", ["PENDENTE", "AGUARDANDO_ADMIN"]).eq("id_local", inv.almoxarifado).in("codigo_produto", lote)]);
      for (const x of f.data ?? []) fam.set(x.codigo_produto, x.familia); for (const x of b.data ?? []) baixas.set(x.codigo_produto, (baixas.get(x.codigo_produto) ?? 0) + Number(x.quantidade || 0));
    }
    let transito = new Map<string, TransitoMissao>();
    try {
      const [notas, lojas, cfg] = await Promise.all([fetchAll<NotaTransitoMissao>((a, z) => sb.from("notas_transferencia_recebimento").select("cod_prod, almox, qtd, nr_nf, lote, recebimento, nota_cancelada").eq("recebimento", "Pendente").or("nota_cancelada.is.null,nota_cancelada.neq.S").order("id").range(a, z)),
        sb.from("abast_lojas").select("codigo, almoxarifado"), sb.from("abast_config").select("valor").eq("chave", "cd_almoxarifado").maybeSingle()]);
      transito = somarTransitoMissao(notas, inv.almoxarifado, skus, lojas.data ?? [], String(cfg.data?.valor || "Alm_SP_Fabrica"));
    } catch { /* trânsito é informativo */ }
    return { fam, baixas, transito };
  } });
  const [busca, setBusca] = useState(""); const [fGrupo, setFGrupo] = useState(""); const [fFam, setFFam] = useState(""); const [fStatus, setFStatus] = useState(""); const [fManual, setFManual] = useState(false);
  const [val, setVal] = useState<Record<string, string>>({}); const [obs, setObs] = useState<Record<string, string>>({});
  const [novoLote, setNovoLote] = useState<Record<string, { lote: string; qtd: string; validade: string } | undefined>>({}); const [add, setAdd] = useState(false); const [correcao, setCorrecao] = useState(false); const [importar, setImportar] = useState(false);
  const recarregar = () => qc.invalidateQueries({ queryKey: ["inv-tarefas", inv.id, fase] });
  const sinaisQ = useQuery({
    queryKey: ["inv-sinalizacao-lotes", inv.id, fase, q.dataUpdatedAt],
    enabled: !!q.data && online,
    queryFn: async () => {
      const r = await sb.rpc("inv_sinalizacao_lotes", { p_inv: inv.id, p_fase: fase });
      if (r.error) throw r.error;
      return (r.data ?? {}) as Record<string, unknown>;
    },
  });
  const locaisQ = useQuery({ queryKey: ["inv-locais", inv.id], queryFn: async () => { const r = await sb.rpc("inv_locais", { p_inv: inv.id }); if (r.error) throw r.error; return new Map<string, string>((r.data ?? []).map((x: any) => [x.id, x.local_fisico])); } });
  const enderecosQ = useQuery({ queryKey: ["wms-enderecos-almox", inv.almoxarifado], queryFn: async () => { const r = await sb.from("wms_enderecos").select("codigo, descricao").eq("almoxarifado", inv.almoxarifado).eq("ativo", true).order("codigo"); return (r.data ?? []) as { codigo: string; descricao: string | null }[]; }, staleTime: 300_000 });
  const [loc, setLoc] = useState<Record<string, string>>({});
  /** Lote em mais de uma posição (opcional): posições adicionais além do local principal. */
  const posQ = useQuery({ queryKey: ["inv-posicoes-extra", inv.id], queryFn: async () => { const r = await sb.rpc("inv_posicoes_extra", { p_inv: inv.id }); if (r.error) throw r.error; return new Map<string, { local: string; qtd: number }[]>((r.data ?? []).map((x: any) => [x.id, (x.posicoes_extra ?? []).map((p: any) => ({ local: String(p.local ?? ""), qtd: Number(p.qtd) || 0 }))])); } });
  const [posEdit, setPosEdit] = useState<Record<string, { local: string; qtd: string }[] | undefined>>({});
  async function salvarPosicoes(l: Linha) {
    const linhasPos = (posEdit[l.id] ?? []).filter((p) => p.local.trim() || p.qtd.trim());
    const lista = linhasPos.map((p) => ({ local: p.local.trim(), qtd: Number(p.qtd.replace(",", ".")) }));
    if (lista.some((p) => !p.local || !(p.qtd > 0))) { feedback("erro"); return toast.error("Cada posição adicional precisa de local e quantidade maior que zero."); }
    const contado = val[l.id] != null && val[l.id] !== "" ? Number(String(val[l.id]).replace(",", ".")) : l.qtd != null ? Number(l.qtd) : null;
    const soma = lista.reduce((a, p) => a + p.qtd, 0);
    if (contado != null && soma > contado) { feedback("erro"); return toast.error(`As posições adicionais somam ${num(soma)}, mais que o contado do lote (${num(contado)}).`); }
    if (!navigator.onLine) return toast.error("Sem sinal: as posições adicionais precisam de internet para salvar.");
    const r = await sb.rpc("inv_definir_posicoes", { p_item: l.id, p_posicoes: lista });
    if (r.error) { feedback("erro"); return toast.error(r.error.message); }
    feedback("salvo"); toast.success(lista.length ? `Lote em ${lista.length + 1} posições.` : "Lote volta a ter uma única posição.");
    setPosEdit((s) => ({ ...s, [l.id]: undefined })); await qc.invalidateQueries({ queryKey: ["inv-posicoes-extra", inv.id] });
  }
  /** Lançamentos de quantidade já feitos em cada lote nesta etapa (máx. LIMITE_TENTATIVAS) e validade dos lotes manuais. */
  const infoQ = useQuery({ queryKey: ["inv-info-lotes", inv.id, fase, q.dataUpdatedAt], enabled: !!q.data && online, queryFn: async () => {
    const r = await sb.rpc("inv_info_lotes", { p_inv: inv.id, p_fase: fase }); if (r.error) throw r.error;
    return new Map<string, { tentativas: number; validade: string | null }>((r.data ?? []).map((x: any) => [x.id, { tentativas: Number(x.tentativas ?? 0), validade: x.validade ?? null }])); } });
  const tentativas = (l: Linha) => infoQ.data?.get(l.id)?.tentativas ?? 0;
  const bloqueado = (l: Linha) => tentativas(l) >= LIMITE_TENTATIVAS;
  // calculadora flutuante: trabalha sobre o último lote selecionado (foco na quantidade) e devolve o resultado para ele
  const [calcAberta, setCalcAberta] = useState(false); const [ultimoLote, setUltimoLote] = useState<string | null>(null); const [calcSku, setCalcSku] = useState<string | null>(null);
  const loteCalc = ultimoLote ? linhas.find((l) => l.id === ultimoLote) ?? null : null;
  const alvoCalc = (l: Linha) => { const atual = val[l.id] ?? (l.qtd != null ? String(l.qtd).replace(".", ",") : ""); return { id: l.id, lote: l.lote, sku: l.codigo_produto, desc: l.descricao, atual, contado: atual !== "" }; };
  /** A calculadora fica presa ao produto do ícone clicado: só os lotes dele podem receber o resultado. */
  const abrirCalc = (ls: Linha[]) => { if (!ls[0]) return; setCalcSku(ls[0].codigo_produto); if (!ls.some((l) => l.id === ultimoLote)) setUltimoLote(ls[0].id); setCalcAberta(true); };
  /** Selecionar um lote na lista só troca o lote da calculadora aberta se for do mesmo produto. */
  const selecionarLote = (l: Linha) => { if (calcAberta && calcSku && l.codigo_produto !== calcSku) return; setUltimoLote(l.id); };
  const lotesDoProdutoCalc = (): Linha[] => (calcSku ? porSku.find((x) => x.sku === calcSku)?.ls ?? [] : []);
  const BotaoCalc = ({ ls }: { ls: Linha[] }) => <button type="button" className="grid size-9 place-items-center rounded-lg border bg-background text-muted-foreground shadow-sm hover:bg-muted hover:text-foreground" onClick={() => abrirCalc(ls)} title="Calculadora (usa o lote selecionado)" aria-label="Abrir calculadora"><Calculator className="size-4" /></button>;
  async function salvarLocal(l: Linha) { const v = loc[l.id]; if (v == null || v === (locaisQ.data?.get(l.id) ?? "")) return; const r = await sb.rpc("inv_definir_local", { p_item: l.id, p_local: v }); if (r.error) return toast.error(r.error.message); feedback("salvo"); await qc.invalidateQueries({ queryKey: ["inv-locais", inv.id] }); setLoc((s) => { const n = { ...s }; delete n[l.id]; return n; }); }
  const verSistema = linhas.some((l) => l.sistema != null);

  const porSku = useMemo(() => { const m = new Map<string, Linha[]>(); for (const l of linhas) m.set(l.codigo_produto, [...(m.get(l.codigo_produto) ?? []), l]); return [...m].map(([sku, ls]) => {
    const contadas = ls.filter((l) => l.qtd != null), total = contadas.reduce((a, l) => a + Number(l.qtd), 0), sis = ls.reduce((a, l) => a + Number(l.sistema ?? 0), 0);
    const pend = contadas.length < ls.length, st = pend ? "PENDENTE" : !verSistema ? "CONTADO" : classe(total, sis, tol) === "OK" ? "ACURADO" : "DIVERGENTE";
    return { sku, ls, desc: ls[0].descricao, grupo: ls[0].grupo, un: unidadeDosLotes(ls), total, sis, st, ident: ls.find((l) => l.identificado != null)?.identificado ?? null, obs: ls.find((l) => l.observacao)?.observacao ?? "" }; }); }, [linhas, verSistema, tol]);
  const k = useMemo(() => { const conf = porSku.filter((x) => x.st !== "PENDENTE"), acur = porSku.filter((x) => x.st === "ACURADO"), div = porSku.filter((x) => x.st === "DIVERGENTE");
    return { total: porSku.length, pend: porSku.length - conf.length, conf: conf.length, acur: acur.length, div: div.length, pct: porSku.length ? Math.round((conf.length / porSku.length) * 100) : 0, ac: verSistema ? acuracidadePorItem(porSku) : null }; }, [porSku, verSistema]);
  const grupos = [...new Set(porSku.map((x) => x.grupo || "Sem grupo"))].sort(), familias = [...new Set(porSku.map((x) => extras.data?.fam.get(x.sku)).filter(Boolean) as string[])].sort();
  const lista = porSku.filter((x) => (!busca || `${x.sku} ${x.desc} ${x.ls.map((l) => l.lote).join(" ")}`.toLowerCase().includes(busca.toLowerCase())) && (!fGrupo || (x.grupo || "Sem grupo") === fGrupo) && (!fFam || extras.data?.fam.get(x.sku) === fFam) && (!fStatus || x.st === fStatus) && (!fManual || x.ls.some((l) => l.origem_item === "manual")));

  async function salvarLinha(l: Linha, identSku: boolean | null, valor?: string) {
    const v = valor ?? val[l.id]; if (v == null) return; const qtd = Number(String(v).replace(",", "."));
    if (v === "" || !(qtd >= 0)) { feedback("erro"); return toast.error("Quantidade inválida."); }
    if (fase !== "recontagem" && l.qtd != null && Number(l.qtd) === qtd) { setVal((s) => { const n = { ...s }; delete n[l.id]; return n; }); return; }
    if (bloqueado(l)) { feedback("erro"); setVal((s) => { const n = { ...s }; delete n[l.id]; return n; }); return toast.error(`Limite de ${LIMITE_TENTATIVAS} lançamentos atingido neste lote: o campo está bloqueado.`); }
    if (fase === "recontagem" && identSku == null) { feedback("erro"); return toast.error("Marque se o produto foi identificado na 2ª contagem (Sim/Não)."); }
    const args = { p_item: l.id, p_fase: fase, p_qtd: qtd, p_identificado: fase === "recontagem" ? identSku : null, p_obs: null };
    const offline = () => { guardar({ tipo: "registrar", chave: chaveRegistrar(l.id, fase, "qtd"), inv: inv.id, item: l.id, fase, qtd, identificado: args.p_identificado, obs: null, em: new Date().toISOString() }); setVal((s) => { const n = { ...s }; delete n[l.id]; return n; }); };
    if (!navigator.onLine) return offline();
    let r: any; try { r = await sb.rpc("inv_registrar", args); } catch (e) { r = { error: e }; }
    if (r.error && ehFalhaDeRede(r.error)) return offline();
    if (r.error) { feedback("erro"); if (/Limite de \d+ lançamentos/.test(r.error.message)) { setVal((s) => { const n = { ...s }; delete n[l.id]; return n; }); recarregar(); } return toast.error(r.error.message); }
    if (r.data === "OK") { feedback("ok"); toast.success("Dentro da tolerância"); }
    else if (r.data === "DIVERGENTE") { feedback("divergente"); toast.warning(fase === "recontagem" ? "Ainda divergente — confira antes de seguir" : inv.fluxo_auditado !== false ? "Divergência — SKU enviado para a recontagem de outra pessoa. Se digitou errado, corrija agora (antes da recontagem começar)." : "Divergência — reconfira a contagem deste SKU"); }
    else if (r.data === "RECONTADO") { feedback("ok"); toast.success("SKU recontado e registrado."); }
    else if (r.data === "RESOLVIDO_TERCEIRA") { feedback("ok"); toast.success("3ª contagem do SKU registrada."); }
    else feedback("salvo");
    const resta = LIMITE_TENTATIVAS - (tentativas(l) + 1);
    if (resta === 1) toast.warning("Atenção: resta 1 lançamento para este lote. Depois disso o campo será bloqueado.");
    else if (resta <= 0) toast.warning(`Limite de ${LIMITE_TENTATIVAS} lançamentos atingido: o campo deste lote foi bloqueado.`);
    setVal((s) => { const n = { ...s }; delete n[l.id]; return n; }); recarregar();
  }
  async function salvarObs(x: typeof porSku[number]) { const o = obs[x.sku]; if (o == null) return; const item = x.ls[0].id;
    const offline = () => guardar({ tipo: "registrar", chave: chaveRegistrar(item, fase, "obs"), inv: inv.id, item, fase, qtd: null, identificado: null, obs: o, em: new Date().toISOString() });
    if (!navigator.onLine) return offline();
    let r: any; try { r = await sb.rpc("inv_registrar", { p_item: item, p_fase: fase, p_qtd: null, p_identificado: null, p_obs: o }); } catch (e) { r = { error: e }; }
    if (r.error && ehFalhaDeRede(r.error)) return offline(); if (r.error) return toast.error(r.error.message); recarregar(); }
  async function salvarNovoLote(x: typeof porSku[number]) {
    const n = novoLote[x.sku]; if (!n) return; const qtd = Number(n.qtd.replace(",", ".")); if (!n.lote.trim() || n.qtd === "" || !(qtd >= 0)) { feedback("erro"); return toast.error("Informe lote e quantidade."); }
    const validade = n.validade || null; if (validade && !validadeOk(validade)) { feedback("erro"); return toast.error("Data de validade inválida."); }
    const idt = true;
    const pIdt = fase === "recontagem" ? idt ?? null : null;
    const offline = () => { guardar({ tipo: "manual", chave: chaveManual(inv.id, x.sku, n.lote, fase), inv: inv.id, codigo: x.sku, lote: n.lote.trim(), qtd, fase, identificado: pIdt, validade, em: new Date().toISOString() }); setNovoLote({ ...novoLote, [x.sku]: undefined }); };
    if (!navigator.onLine) return offline();
    let r: any; try { r = await sb.rpc("inv_adicionar_manual", { p_inv: inv.id, p_codigo: x.sku, p_lote: n.lote.trim(), p_qtd: qtd, p_fase: fase, p_identificado: pIdt }); } catch (e) { r = { error: e }; }
    if (r.error && ehFalhaDeRede(r.error)) return offline();
    if (r.error) { feedback("erro"); return toast.error(r.error.message); }
    if (validade && r.data) { const rv = await sb.rpc("inv_definir_validade", { p_item: r.data, p_validade: validade }); if (rv.error) toast.error(`Lote incluído, mas a validade não foi gravada: ${rv.error.message}`); }
    feedback("salvo"); setNovoLote({ ...novoLote, [x.sku]: undefined }); recarregar();
  }
  async function remover(l: Linha) { if (!confirm(`Remover o lote ${l.lote || "(sem lote)"} incluído manualmente?`)) return; const r = await sb.rpc("inv_remover_manual", { p_item: l.id }); if (r.error) return toast.error(r.error.message); recarregar(); }
  async function concluir() { if (fila.length) return toast.error("Aguarde o envio dos lançamentos feitos sem sinal antes de concluir."); if (k.pend > 0 && !confirm(`Faltam ${k.pend} SKU(s). Concluir mesmo assim?`)) return; const r = await sb.rpc("inv_concluir", { p_inv: inv.id, p_fase: fase }); if (r.error) return toast.error(r.error.message); toast.success("Etapa da sua dupla concluída."); if (fase === "recontagem") setCorrecao(true); }
  const Kpi = ({ t, v, tom = "" }: { t: string; v: string; tom?: string }) => <div className="min-w-0 rounded-xl border bg-card px-3 py-2.5 shadow-sm sm:rounded-2xl sm:px-4 sm:py-3"><div className="truncate text-[10px] font-semibold uppercase text-muted-foreground">{t}</div><div className={`text-xl font-bold tabular-nums sm:text-2xl ${tom}`}>{v}</div></div>;
  const ST: Record<string, string> = { PENDENTE: "bg-slate-200 text-slate-700", CONTADO: "bg-sky-100 text-sky-800", ACURADO: "bg-emerald-100 text-emerald-800", DIVERGENTE: "bg-red-100 text-red-700" };
  /** Unidade de medida: KG e LT em amarelo para o time não contar peso/volume como unidade. */
  const UnidadeBadge = ({ un }: { un: string }) => <span className={`inline-block shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${tomUnidade(un) === "alerta" ? "bg-warning text-warning-foreground" : "bg-muted text-muted-foreground"}`} title={tomUnidade(un) === "alerta" ? "Unidade de peso ou volume — confira antes de contar" : undefined}>{un || "—"}</span>;
  const renderContagem = (x: typeof porSku[number]) => <div className="space-y-2">
    {x.ls.map((l) => { const concluido = x.st !== "PENDENTE" && !x.ls.some((item) => val[item.id] != null || fila.some((op) => op.tipo === "registrar" && op.item === item.id && op.fase === fase && op.qtd != null)); const c = concluido ? sinalLote(true, l.qtd, l.sistema) ?? validarSinalLote(sinaisQ.data?.[l.id]) : null; return (
      <div key={l.id} data-lote={l.lote} data-sinal={c ?? "PENDENTE"} className={`rounded-lg border border-l-4 p-2.5 ${c ? ROT_CLASSE[c][2] : "bg-background"}`}>
        <div className="flex items-center gap-2"><button type="button" onClick={() => selecionarLote(l)} title={calcAberta && calcSku === l.codigo_produto ? "Usar este lote na calculadora" : calcAberta ? "A calculadora está em outro produto: use o ícone da calculadora desta linha" : "Selecionar este lote (a calculadora usa o lote selecionado)"} className={`min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left font-mono text-[11px] ${c ? ROT_CLASSE[c][1] : "bg-muted"} ${ultimoLote === l.id && calcAberta ? "ring-2 ring-primary" : ""}`}>{l.lote || "sem lote"}</button>{l.origem_item === "manual" && aberta && l.criado_por_mim && <button className="grid size-8 shrink-0 place-items-center" onClick={() => remover(l)} title="Remover lote manual" aria-label={`Remover lote ${l.lote || "sem lote"}`}><Trash2 className="size-4 text-muted-foreground" /></button>}</div>
        <div className="mt-2 grid gap-2 min-[420px]:grid-cols-[120px_minmax(0,1fr)] sm:flex">
          <label className="min-w-0 text-[10px] font-semibold uppercase text-muted-foreground">Quantidade<Input disabled={!aberta || bloqueado(l)} title={bloqueado(l) ? `Bloqueado: ${LIMITE_TENTATIVAS} lançamentos já feitos neste lote` : undefined} inputMode="decimal" className="mt-1 h-11 w-full text-base sm:h-9 sm:w-32 sm:text-sm" placeholder="Qtd" value={val[l.id] ?? (l.qtd != null ? String(l.qtd) : "")} onFocus={() => selecionarLote(l)} onChange={(e) => setVal({ ...val, [l.id]: e.target.value })} onBlur={() => salvarLinha(l, true)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /></label>
          <label className="min-w-0 flex-1 text-[10px] font-semibold uppercase text-muted-foreground">Local no estoque<Input disabled={visaoAdministrativa} className="mt-1 h-11 w-full text-base sm:h-9 sm:text-sm" list="wms-enderecos" placeholder={enderecosQ.data?.length ? "Endereço WMS (ex.: B2)" : "Ex.: Rua A, prateleira 2"} title="Onde o produto está — use o endereço cadastrado no WMS (rua + nível)" value={loc[l.id] ?? locaisQ.data?.get(l.id) ?? ""} onChange={(e) => setLoc({ ...loc, [l.id]: e.target.value })} onBlur={() => salvarLocal(l)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} /></label><datalist id="wms-enderecos">{(enderecosQ.data ?? []).map((e) => <option key={e.codigo} value={e.codigo}>{e.descricao ?? ""}</option>)}</datalist>
        </div>
        {(() => {
          const salvos = posQ.data?.get(l.id) ?? []; const ed = posEdit[l.id];
          const contado = val[l.id] != null && val[l.id] !== "" ? Number(String(val[l.id]).replace(",", ".")) : l.qtd != null ? Number(l.qtd) : null;
          const somaExtra = (ed ? ed.map((p) => Number(p.qtd.replace(",", ".")) || 0) : salvos.map((p) => p.qtd)).reduce((s, v) => s + v, 0);
          const principal = contado != null ? contado - somaExtra : null;
          const localPrincipal = loc[l.id] ?? locaisQ.data?.get(l.id) ?? "";
          if (!ed && !salvos.length) return visaoAdministrativa ? null : <button type="button" className="mt-1 text-[11px] font-semibold text-sky-700 hover:underline" onClick={() => setPosEdit({ ...posEdit, [l.id]: [{ local: "", qtd: "" }] })} title="Opcional: use quando parte do lote estiver guardada em outro endereço">+ Parte do lote em outra posição (opcional)</button>;
          if (!ed) return <div className="mt-2 rounded-md border border-dashed border-sky-300 bg-sky-50/60 p-2 text-[11px]">
            <div className="font-semibold text-sky-900">Lote em {salvos.length + 1} posições</div>
            <div className="text-muted-foreground">{localPrincipal || "local principal"}: <b>{principal != null ? num(Math.max(0, principal)) : "—"}</b>{salvos.map((p, i) => <span key={i}> · {p.local}: <b>{num(p.qtd)}</b></span>)}</div>
            {principal != null && principal < 0 && <div className="font-semibold text-red-600">As posições adicionais passam do contado: ajuste.</div>}
            {!visaoAdministrativa && <button type="button" className="mt-1 font-semibold text-sky-700 hover:underline" onClick={() => setPosEdit({ ...posEdit, [l.id]: salvos.map((p) => ({ local: p.local, qtd: String(p.qtd).replace(".", ",") })) })}>Editar posições</button>}
          </div>;
          return <div className="mt-2 space-y-1.5 rounded-md border border-sky-300 bg-sky-50/60 p-2">
            <div className="text-[10px] font-semibold uppercase text-sky-900">Posições adicionais deste lote</div>
            {ed.map((p, i) => <div key={i} className="flex items-center gap-1.5">
              <Input className="h-9 min-w-0 flex-1 text-sm" list="wms-enderecos" placeholder="Endereço (ex.: B3)" value={p.local} onChange={(e) => setPosEdit({ ...posEdit, [l.id]: ed.map((x, j) => j === i ? { ...x, local: e.target.value } : x) })} />
              <Input className="h-9 w-24 text-sm" inputMode="decimal" placeholder="Qtd" value={p.qtd} onChange={(e) => setPosEdit({ ...posEdit, [l.id]: ed.map((x, j) => j === i ? { ...x, qtd: e.target.value } : x) })} />
              <button type="button" className="grid size-8 shrink-0 place-items-center text-muted-foreground hover:text-foreground" onClick={() => setPosEdit({ ...posEdit, [l.id]: ed.filter((_, j) => j !== i) })} aria-label="Remover posição"><X className="size-4" /></button>
            </div>)}
            <div className="text-[11px] text-muted-foreground">No local principal ({localPrincipal || "informe acima"}) fica: <b className={principal != null && principal < 0 ? "text-red-600" : ""}>{principal != null ? num(principal) : "o restante do contado"}</b></div>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => setPosEdit({ ...posEdit, [l.id]: [...ed, { local: "", qtd: "" }] })}><Plus className="mr-1 size-3.5" />Posição</Button>
              <Button type="button" size="sm" className="h-8" onClick={() => salvarPosicoes(l)}>Salvar posições</Button>
              <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setPosEdit({ ...posEdit, [l.id]: undefined })}>Cancelar</Button>
            </div>
            <p className="text-[10px] text-muted-foreground">Opcional. Sem posições adicionais, o lote fica só no local principal (padrão). Para voltar a uma única posição, remova as linhas e salve.</p>
          </div>;
        })()}
        {l.sistema != null && <div className="mt-2 text-[11px] text-muted-foreground">Saldo Sistema: <b>{num(l.sistema)}</b></div>}
        {tentativas(l) > 0 && <div className={`mt-1 text-[11px] ${bloqueado(l) ? "font-semibold text-red-600" : tentativas(l) >= LIMITE_TENTATIVAS - 1 ? "font-semibold text-amber-600" : "text-muted-foreground"}`}>{bloqueado(l) ? `Campo bloqueado: ${LIMITE_TENTATIVAS} de ${LIMITE_TENTATIVAS} lançamentos feitos` : `Lançamentos: ${tentativas(l)} de ${LIMITE_TENTATIVAS}`}</div>}
        {infoQ.data?.get(l.id)?.validade && <div className="mt-1 text-[11px] text-muted-foreground">Validade: <b>{dataValidade(infoQ.data.get(l.id)!.validade!)}</b></div>}
        <div className="mt-1 flex flex-wrap items-center gap-1">{c && <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${ROT_CLASSE[c][1]}`}>{ROT_CLASSE[c][0]}</span>}{l.origem_item === "manual" && <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800">lote manual</span>}</div>
      </div>); })}
    {aberta && (novoLote[x.sku] ? <div className="grid grid-cols-[minmax(0,1fr)_80px] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_80px_140px_auto]"><label className="min-w-0 text-[10px] font-semibold uppercase text-muted-foreground">Novo lote<Input className="mt-1 h-10" placeholder="Lote" value={novoLote[x.sku]!.lote} onChange={(e) => setNovoLote({ ...novoLote, [x.sku]: { ...novoLote[x.sku]!, lote: e.target.value } })} /></label><label className="text-[10px] font-semibold uppercase text-muted-foreground">Qtd.<Input inputMode="decimal" className="mt-1 h-10" placeholder="0" value={novoLote[x.sku]!.qtd} onChange={(e) => setNovoLote({ ...novoLote, [x.sku]: { ...novoLote[x.sku]!, qtd: e.target.value } })} /></label><label className="min-w-0 text-[10px] font-semibold uppercase text-muted-foreground">Validade<Input type="date" className="mt-1 h-10" value={novoLote[x.sku]!.validade} onChange={(e) => setNovoLote({ ...novoLote, [x.sku]: { ...novoLote[x.sku]!, validade: e.target.value } })} /></label><Button className="h-10" size="sm" onClick={() => salvarNovoLote(x)}>OK</Button></div>
      : <Button size="sm" variant="secondary" className="h-10 w-full" onClick={() => setNovoLote({ ...novoLote, [x.sku]: { lote: "", qtd: "", validade: "" } })}><Plus className="mr-1 size-4" />Adicionar lote manual</Button>)}
    <div className="text-[11px] text-muted-foreground">Total contado: <b>{num(x.total)}</b>{verSistema && <> · Total Sistema: <b>{num(x.sis)}</b></>}</div>
    <Input disabled={!aberta} className="h-10 text-sm sm:h-8 sm:text-xs" placeholder="Observação desta linha" value={obs[x.sku] ?? x.obs} onChange={(e) => setObs({ ...obs, [x.sku]: e.target.value })} onBlur={() => salvarObs(x)} />
  </div>;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Button size="sm" variant="outline" className="h-10 w-full sm:h-9 sm:w-auto" title="Lista para contar no papel ou no Excel, sem o saldo do sistema" onClick={() => baixarPlanilhaCega(inv, fase, linhas, (sku) => extras.data?.fam.get(sku))}><FileSpreadsheet className="mr-1 size-4" />Planilha às cegas</Button>
        {aberta && <Button size="sm" variant="outline" className="h-10 w-full sm:h-9 sm:w-auto" onClick={() => fila.length ? toast.error("Aguarde o envio dos lançamentos feitos sem sinal antes de importar.") : setImportar(true)}><Upload className="mr-1 size-4" />Importar contagem</Button>}
        {fase === "recontagem" && verSistema && <Button size="sm" variant="outline" className="h-10 w-full sm:h-9 sm:w-auto" onClick={() => setCorrecao(true)}><Download className="mr-1 size-4" />Lotes a corrigir</Button>}
        <CorrecaoLotesDialog inv={inv} open={correcao} onOpenChange={setCorrecao} />
        {aberta && <Button size="sm" variant="outline" className="col-span-2 h-10 w-full sm:col-span-1 sm:h-9 sm:w-auto" onClick={() => setAdd(true)}><PackagePlus className="mr-1 size-4" />Produto fora da lista</Button>}
        {aberta && k.total > 0 && fase !== "terceira" && <Button size="sm" className="col-span-2 h-11 w-full sm:col-span-1 sm:h-9 sm:w-auto" onClick={concluir}><Check className="mr-1 size-4" />Concluir {fase === "recontagem" ? "recontagem" : "contagem"} da dupla</Button>}
        <span className="col-span-2 rounded-md bg-muted px-3 py-2 text-center text-xs leading-5 sm:col-span-1 sm:ml-auto sm:rounded-full sm:py-1 sm:text-left">Contagem restrita a <b>{inv.almoxarifado}</b>{verSistema ? " · saldo visível (administrador)" : " · contagem cega"}</span>
      </div>
      {(!online || fila.length > 0) && <p className={`rounded-md p-2 text-xs font-semibold ${online ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800"}`}>{online ? "Enviando lançamentos feitos sem sinal…" : "Sem sinal — continue contando: tudo fica guardado neste aparelho."}{fila.length > 0 && ` ${fila.length} lançamento(s) aguardando envio${fila.some((o) => o.tipo === "manual") ? " (lotes manuais aparecem na lista após o envio)" : ""}.`}</p>}
      {visaoAdministrativa ? <p className="rounded-md bg-muted p-2 text-xs">Visualização administrativa · todas as duplas · somente leitura</p> : !aberta && <p className="rounded-md bg-muted p-2 text-xs">{fase === "terceira" ? "A 3ª contagem está fechada." : fase === "recontagem" ? (inv.fluxo_auditado !== false ? "O inventário está fechado para lançamentos." : "A recontagem abre quando a gestão encerra a 1ª contagem.") : inv.status === "planejado" ? `A lista será gerada em ${dataHora(inv.data_geracao)}.` : "A contagem está encerrada para lançamentos."}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <Kpi t="Total SKU" v={String(k.total)} /><Kpi t="Pendentes" v={String(k.pend)} /><Kpi t={fase === "recontagem" ? "Recontados" : "Conferidos"} v={String(k.conf)} />
        <Kpi t="Divergentes" v={verSistema ? String(k.div) : "—"} tom="text-red-600" /><Kpi t="Acurados" v={verSistema ? String(k.acur) : "—"} tom="text-emerald-700" />
        <Kpi t="% Concluído" v={`${k.pct}%`} tom="text-teal-700" /><Kpi t="Acuracidade" v={k.ac != null ? `${k.ac}%` : "—"} />
      </div>
      <Card><CardContent className="space-y-3 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2"><b className="text-sm sm:text-base">{fase === "terceira" ? "Itens da 3ª contagem" : fase === "recontagem" ? "Itens a recontar" : "Itens a contar"}</b><span className="shrink-0 text-xs text-muted-foreground sm:text-sm">{k.conf} de {k.total} · {k.pct}%</span></div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative col-span-2 min-w-0 flex-1 sm:min-w-[200px]"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="h-10 pl-8 sm:h-9" placeholder="Buscar SKU, produto ou lote" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <select aria-label="Filtrar por grupo" className="h-10 min-w-0 rounded-md border bg-background px-2 text-sm sm:h-9" value={fGrupo} onChange={(e) => setFGrupo(e.target.value)}><option value="">Todos os grupos</option>{grupos.map((g) => <option key={g}>{g}</option>)}</select>
          <select aria-label="Filtrar por família" className="h-10 min-w-0 rounded-md border bg-background px-2 text-sm sm:h-9" value={fFam} onChange={(e) => setFFam(e.target.value)}><option value="">Todas as famílias</option>{familias.map((g) => <option key={g}>{g}</option>)}</select>
          <div className="col-span-2 flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">Status:</span>{(verSistema ? ["PENDENTE", "ACURADO", "DIVERGENTE"] : ["PENDENTE", "CONTADO"]).map((s) => <button key={s} onClick={() => setFStatus(fStatus === s ? "" : s)} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${fStatus === s ? "bg-slate-900 text-white" : "bg-muted"}`}>{s[0] + s.slice(1).toLowerCase()}</button>)}<button onClick={() => setFManual(!fManual)} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${fManual ? "bg-slate-900 text-white" : "bg-muted"}`}>Quebra de FEFO</button></div>
        </div>
        <div className="space-y-3 md:hidden">{lista.map((x) => { const tr = extras.data?.transito.get(x.sku), bx = extras.data?.baixas.get(x.sku); return (
          <article key={x.sku} className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <div className="flex items-start justify-between gap-3 border-b bg-muted/40 p-3"><div className="min-w-0"><div className="break-all font-mono text-xs font-semibold">{x.sku}</div><h3 className="mt-1 break-words text-sm font-semibold leading-5">{x.desc}</h3><div className="mt-1 flex flex-wrap gap-1 text-[10px] text-muted-foreground"><UnidadeBadge un={x.un} />{x.grupo && <span className="rounded bg-muted px-1.5 py-0.5">{x.grupo}</span>}{extras.data?.fam.get(x.sku) && <span>{extras.data.fam.get(x.sku)}</span>}</div></div><span className={`shrink-0 rounded px-2 py-1 text-[10px] font-bold ${ST[x.st]}`}>{x.st}</span></div>
            <div className="grid grid-cols-2 gap-2 border-b p-3 text-center sm:grid-cols-3"><div className="rounded-md bg-muted/50 p-2"><div className="text-[10px] uppercase text-muted-foreground">Em trânsito</div><div className="mt-1 font-semibold tabular-nums" title={tr?.detalhes.join("\n")}>{tr ? num(tr.qtd) : "0"}</div></div><div className="rounded-md bg-muted/50 p-2"><div className="text-[10px] uppercase text-muted-foreground">Baixa em aprovação</div><div className="mt-1 font-semibold tabular-nums">{bx ? num(bx) : "—"}</div></div>{verSistema && <div className="col-span-2 rounded-md bg-muted/50 p-2 sm:col-span-1"><div className="text-[10px] uppercase text-muted-foreground">Sistema</div><div className="mt-1 font-semibold tabular-nums">{num(x.sis)}</div></div>}</div>
            <div className="p-3"><div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold">Contagem por lote<BotaoCalc ls={x.ls} /></div>{renderContagem(x)}</div>
          </article>); })}</div>
        <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[900px] text-sm"><thead className="border-b text-xs text-muted-foreground"><tr>
          <th className="px-2 py-2 text-left">SKU</th><th className="px-2 py-2 text-left">Produto</th><th className="px-2 py-2 text-left">UM</th><th className="px-2 py-2 text-right">Estoque em trânsito</th><th className="px-2 py-2 text-right">Baixa em aprovação</th>{verSistema && <th className="px-2 py-2 text-right">Sistema</th>}<th className="px-2 py-2 text-left">Contagem por lote</th><th className="px-2 py-2 text-left">Status</th></tr></thead>
          <tbody>{lista.map((x) => { const tr = extras.data?.transito.get(x.sku), bx = extras.data?.baixas.get(x.sku); return (
            <tr key={x.sku} className="border-b align-top">
              <td className="px-2 py-3 font-mono text-xs">{x.sku}{x.grupo && <div className="mt-1 inline-block rounded bg-muted px-1 font-sans text-[10px]">{x.grupo}</div>}</td>
              <td className="px-2 py-3">{x.desc}{extras.data?.fam.get(x.sku) && <div className="text-[11px] text-muted-foreground">{extras.data.fam.get(x.sku)}</div>}</td>
              <td className="px-2 py-3"><UnidadeBadge un={x.un} /></td>
              <td className="px-2 py-3 text-right tabular-nums" title={tr?.detalhes.join("\n")}>{tr ? num(tr.qtd) : "0"}</td>
              <td className="px-2 py-3 text-right tabular-nums">{bx ? num(bx) : "—"}</td>
              {verSistema && <td className="px-2 py-3 text-right font-semibold tabular-nums">{num(x.sis)}</td>}
              <td className="w-[340px] px-2 py-3">{renderContagem(x)}</td>
              <td className="relative px-2 py-3"><span className={`rounded px-2 py-0.5 text-[10px] font-bold ${ST[x.st]}`}>{x.st}</span><div className="absolute bottom-3 right-2"><BotaoCalc ls={x.ls} /></div></td>
            </tr>); })}</tbody></table></div>
        {!q.isLoading && !k.total && <p className="py-6 text-center text-sm text-muted-foreground">{fase === "terceira" ? "Nenhum SKU na fila da 3ª contagem para você." : fase === "recontagem" ? (inv.fluxo_auditado !== false ? "Nenhum SKU na sua fila de recontagem agora. Os SKUs que divergirem na 1ª contagem de outra dupla aparecem aqui automaticamente." : "Nenhum item para a sua dupla recontar.") : "Nenhum item na lista da sua dupla."}</p>}
      </CardContent></Card>
      <ImportarContagemDialog inv={inv} fase={fase} itens={linhas} aberto={importar} onFechar={() => setImportar(false)} onOk={() => { recarregar(); qc.invalidateQueries({ queryKey: ["inv-locais", inv.id] }); }} />
      <AdicionarManual inv={inv} fase={fase} aberto={add} onFechar={() => setAdd(false)} onOk={recarregar} />
      {calcAberta && <CalculadoraFlutuante podeAplicar={aberta}
        alvo={loteCalc && loteCalc.codigo_produto === calcSku ? alvoCalc(loteCalc) : null} lotes={lotesDoProdutoCalc().map(alvoCalc)} onSelecionar={(id) => { if (lotesDoProdutoCalc().some((l) => l.id === id)) setUltimoLote(id); }}
        onAplicar={(v) => { if (!loteCalc || loteCalc.codigo_produto !== calcSku) return; const t = String(v).replace(".", ","); setVal((s) => ({ ...s, [loteCalc.id]: t })); void salvarLinha(loteCalc, true, t); }}
        onFechar={() => setCalcAberta(false)} />}
    </div>
  );
}

function AdicionarManual({ inv, fase, aberto, onFechar, onOk }: { inv: any; fase: string; aberto: boolean; onFechar: () => void; onOk: () => void }) {
  const [termo, setTermo] = useState(""); const [res, setRes] = useState<any[]>([]); const [sel, setSel] = useState<any>(null); const [lote, setLote] = useState(""); const [qtd, setQtd] = useState(""); const [validade, setValidade] = useState(""); const [ident, setIdent] = useState(true);
  async function buscar() {
    if (termo.trim().length < 2) return;
    const t = termo.trim().replace(/[%,]/g, "");
    const [a, e] = await Promise.all([sb.from("atlas_produtos").select("sku, descricao, unidade").or(`sku.ilike.%${t}%,descricao.ilike.%${t}%`).limit(25), sb.from("estoque_sistemico").select("id_produto, descricao, unidade").or(`id_produto.ilike.%${t}%,descricao.ilike.%${t}%`).limit(25)]);
    const m = new Map<string, any>(); for (const x of a.data ?? []) m.set(x.sku, { codigo: x.sku, descricao: x.descricao, unidade: x.unidade }); for (const x of e.data ?? []) if (!m.has(x.id_produto)) m.set(x.id_produto, { codigo: x.id_produto, descricao: x.descricao, unidade: x.unidade });
    setRes([...m.values()]);
  }
  async function incluir() {
    const n = Number(qtd.replace(",", ".")); if (!sel || !(n >= 0) || qtd === "") return toast.error("Escolha o produto e informe a quantidade.");
    if (validade && !validadeOk(validade)) return toast.error("Data de validade inválida.");
    const r = await sb.rpc("inv_adicionar_manual", { p_inv: inv.id, p_codigo: sel.codigo, p_lote: lote.trim(), p_qtd: n, p_fase: fase, p_identificado: fase === "recontagem" ? true : null });
    if (r.error) return toast.error(r.error.message);
    if (validade && r.data) { const rv = await sb.rpc("inv_definir_validade", { p_item: r.data, p_validade: validade }); if (rv.error) toast.error(`Produto incluído, mas a validade não foi gravada: ${rv.error.message}`); }
    toast.success("Produto incluído na lista da sua dupla."); setSel(null); setTermo(""); setRes([]); setLote(""); setQtd(""); setValidade(""); onOk(); onFechar();
  }
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Incluir produto fora da lista</DialogTitle></DialogHeader>
      <p className="text-xs text-muted-foreground">Busca em todo o cadastro, inclusive produtos zerados ou sem estoque neste almoxarifado.</p>
      <div className="flex gap-2"><Input placeholder="Código ou descrição" value={termo} onChange={(e) => setTermo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buscar()} /><Button variant="outline" onClick={buscar}><Search className="size-4" /></Button></div>
      <div className="max-h-56 divide-y overflow-y-auto rounded border">{res.map((p) => <button key={p.codigo} onClick={() => setSel(p)} className={`block w-full px-2 py-1.5 text-left text-sm hover:bg-muted ${sel?.codigo === p.codigo ? "bg-muted font-semibold" : ""}`}>{p.codigo} · {p.descricao}</button>)}</div>
      {sel && <div className="grid grid-cols-2 gap-2"><Input placeholder="Lote (opcional)" value={lote} onChange={(e) => setLote(e.target.value)} /><Input placeholder="Quantidade contada" inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} /><label className="col-span-2 text-[11px] font-semibold text-muted-foreground">Data de validade (opcional)<Input type="date" className="mt-1" value={validade} onChange={(e) => setValidade(e.target.value)} /></label>
        </div>}
      <div className="flex justify-end"><Button onClick={incluir} disabled={!sel}>Incluir</Button></div>
    </DialogContent></Dialog>
  );
}

function Painel({ inv, duplas }: { inv: any; duplas: any[] }) {
  const { isAdmin } = useRole(); const aoVivo = isAdmin && ["lista_gerada", "em_contagem", "em_recontagem"].includes(inv.status);
  const eventosQ = useQuery({ queryKey: ["inv-eventos", inv.id], refetchInterval: aoVivo ? 5000 : false, queryFn: async () => { const r = await sb.from("inv_eventos").select("id, codigo_produto, evento, detalhe, usuario, em").eq("inventario_id", inv.id).order("id", { ascending: false }).limit(40); return (r.data ?? []) as any[]; } });
  const q = useQuery({ queryKey: ["inv-painel", inv.id], refetchInterval: aoVivo ? 5000 : 30000, queryFn: async () => {
    const [it, us] = await Promise.all([fetchAll<any>((f, t) => sb.from("inv_itens").select("*").eq("inventario_id", inv.id).order("grupo").order("descricao").range(f, t)), sb.from("profiles").select("id, nome, email")]);
    return { itens: it as any[], usuarios: new Map(((us.data ?? []) as Usuario[]).map((u) => [u.id, u])) };
  } });
  const fechOficial = useQuery({ queryKey: ["inv-painel-fech", inv.id, inv.fechamento_id], queryFn: async () => { const base = sb.from("atlas_fechamentos_inventario").select("id, valor_total_divergente, total_divergentes"); const { data } = await (inv.fechamento_id ? base.eq("id", inv.fechamento_id) : base.like("arquivo_origem", `Contagem de Inventário #${inv.numero} ·%`)).order("id", { ascending: false }).limit(1); const f = data?.[0];
    // custo por SKU do fechamento oficial: base única dos valores do painel, da Trend e do Atlas
    const custos = new Map<string, number | null>();
    if (f?.id) { const r = await sb.from("atlas_itens_fechamento").select("sku, custo_unitario_usado").eq("fechamento_id", f.id); for (const x of (r.data ?? []) as any[]) custos.set(String(x.sku ?? "").trim().replace(/^0+/, ""), x.custo_unitario_usado == null ? null : Number(x.custo_unitario_usado)); }
    return { id: f?.id ?? null, valor: f?.valor_total_divergente ?? null, divergentes: f?.total_divergentes ?? null, custos }; } });
  /** Custo do SKU: o do fechamento oficial quando existe; senão, o da lista do inventário. */
  const custoOficial = (sku: string, custoLista: unknown): number | null => { const m = fechOficial.data?.custos; const k = String(sku ?? "").trim().replace(/^0+/, ""); if (m && m.has(k)) { const c = m.get(k); return c != null && c > 0 ? c : null; } return custoLista == null || custoLista === "" ? null : Number(custoLista); };
  const [filtro, setFiltro] = useState("todos"); const [correcaoPainel, setCorrecaoPainel] = useState(false);
  const [ordem, setOrdem] = useState<{ col: string; dir: 1 | -1 } | null>(null); const [buscaPainel, setBuscaPainel] = useState("");
  const qc = useQueryClient();
  const [edit, setEdit] = useState<any | null>(null);
  const [eQtd, setEQtd] = useState(""); const [eObs, setEObs] = useState(""); const [eLote, setELote] = useState(""); const [salvando, setSalvando] = useState(false);
  function abrirEdicao(i: any) { setEdit(i); setEQtd(i.qtd_final != null ? String(i.qtd_final) : ""); setEObs(i.observacao ?? ""); setELote(i.lote ?? ""); }
  async function salvarEdicao() {
    const n = Number(eQtd.replace(",", "."));
    if (!edit || eQtd.trim() === "" || !Number.isFinite(n) || n < 0) return toast.error("Informe uma quantidade válida.");
    setSalvando(true);
    const loteNovo = eLote.trim() || null;
    const novo = { qtd_final: n, observacao: eObs.trim() || null, lote: loteNovo, divergente: n !== Number(edit.qtd_sistema) };
    const { error } = await sb.from("inv_itens").update(novo).eq("id", edit.id);
    if (!error) { const u = await sb.auth.getUser(); const mudouLote = (edit.lote ?? null) !== loteNovo; await sb.from("auditoria").insert({ entidade: "inv_itens", entidade_id: edit.id, acao: "EDICAO_ADMIN", usuario: u.data.user?.id, dados_antes: { qtd_final: edit.qtd_final, observacao: edit.observacao, lote: edit.lote }, observacao: `Inventário #${inv.numero}: ${edit.codigo_produto} lote ${edit.lote || "—"}${mudouLote ? ` → ${loteNovo || "—"}` : ""} final ${edit.qtd_final ?? "—"} → ${n}` }); }
    setSalvando(false);
    if (error) return toast.error(error.message);
    toast.success("Item atualizado."); setEdit(null); qc.invalidateQueries({ queryKey: ["inv-painel", inv.id] });
  }
  if (!q.data) return <p className="py-10 text-center text-sm text-muted-foreground">Carregando…</p>;
  const it = q.data.itens, nomeD = new Map(duplas.map((d) => [d.id, d.nome]));
  const contados = it.filter((i) => i.qtd_contagem != null).length, div = it.filter((i) => i.divergente).length, rec = it.filter((i) => i.divergente && i.qtd_recontagem != null).length;
  const sim = it.filter((i) => i.identificado_recontagem === true).length, nao = it.filter((i) => i.identificado_recontagem === false).length;
  // Mesma regra do Resultado de Inventário: por SKU (soma dos lotes), Final vs sistema; valor = soma |diferença| × custo.
  const porSku = new Map<string, { sis: number; fin: number; custo: number; ok: boolean }>();
  for (const i of it) { const a = porSku.get(i.codigo_produto) ?? { sis: 0, fin: 0, custo: 0, ok: true }; a.sis += Number(i.qtd_sistema) || 0; a.fin += Number(i.qtd_final ?? i.qtd_contagem ?? 0); if (!a.custo) a.custo = custoOficial(i.codigo_produto, i.custo_unitario) || 0; if (i.qtd_final == null && i.qtd_contagem == null) a.ok = false; porSku.set(i.codigo_produto, a); }
  const skus = [...porSku.values()].filter((a) => a.ok), certos = skus.filter((a) => Math.abs(a.fin - a.sis) < 0.0001).length;
  const finais = skus; const finaisDiv = skus.length - certos;
  const valorCalc = skus.reduce((s, a) => s + Math.abs(a.fin - a.sis) * a.custo, 0);
  const valorDif = fechOficial.data?.valor != null ? Number(fechOficial.data.valor) : valorCalc;
  // Saldo do SKU (soma dos lotes): se o total contado bate com o sistema, a diferença por lote é só correção de lote
  const qtdItem = (i: any) => Number(i.qtd_final ?? i.qtd_contagem ?? 0);
  const totSku = new Map<string, { sis: number; fin: number }>();
  for (const i of it) { const t = totSku.get(i.codigo_produto) ?? { sis: 0, fin: 0 }; t.sis += Number(i.qtd_sistema || 0); t.fin += qtdItem(i); totSku.set(i.codigo_produto, t); }
  const difLote = (i: any) => Math.abs(qtdItem(i) - Number(i.qtd_sistema || 0)) > 0.0001;
  const skuBate = (i: any) => { const t = totSku.get(i.codigo_produto)!; return Math.abs(t.fin - t.sis) < 0.0001; };
  const correcaoLote = (i: any) => i.qtd_contagem != null && difLote(i) && skuBate(i);
  const termoPainel = buscaPainel.trim().toLowerCase();
  const filtrados = it.filter((i) => (filtro === "todos" || (filtro === "divergentes" ? (i.qtd_final != null ? Number(i.qtd_final) !== Number(i.qtd_sistema) : !!i.divergente) : filtro === "pendentes" ? (i.qtd_contagem == null || (i.divergente && i.qtd_recontagem == null)) : filtro === "fila2" ? i.etapa_auditoria === "AGUARDANDO_RECONTAGEM" : filtro === "fila3" ? i.etapa_auditoria === "AGUARDANDO_TERCEIRA" : filtro === "confirmada" ? i.etapa_auditoria === "DIVERGENCIA_CONFIRMADA" : filtro === "lote" ? correcaoLote(i) : filtro === "real" ? difLote(i) && !skuBate(i) : i.origem_item === "manual"))
    && (!termoPainel || `${i.codigo_produto} ${i.descricao ?? ""} ${i.lote ?? ""}`.toLowerCase().includes(termoPainel)));
  const nLote = new Set(it.filter(correcaoLote).map((i) => i.codigo_produto)).size;
  // Ordenação por coluna (clique no cabeçalho: crescente → decrescente → original); vazios sempre no fim
  const valorCol = (i: any, col: string): number | string | null => {
    const n = (v: any) => (v == null ? null : Number(v)); const dif = i.qtd_final == null ? null : Number(i.qtd_final) - Number(i.qtd_sistema);
    switch (col) {
      case "Produto": return `${i.descricao ?? ""} ${i.codigo_produto}`.toLowerCase(); case "Lote": return i.lote ? String(i.lote).toLowerCase() : null;
      case "Dupla": return nomeD.get(i.dupla_id) ?? null; case "Recontagem": return nomeD.get(i.dupla_recontagem_id) ?? null;
      case "Sistema": return n(i.qtd_sistema); case "1ª": return n(i.qtd_contagem); case "2ª": return n(i.qtd_recontagem); case "3ª": return n(i.qtd_terceira); case "Final": return n(i.qtd_final);
      case "Div.": return i.divergente == null ? null : i.divergente ? 1 : 0; case "Ident.": return i.identificado_recontagem == null ? null : i.identificado_recontagem ? 1 : 0;
      case "Dif.": return dif; case "Custo dif. (R$)": { const c = custoOficial(i.codigo_produto, i.custo_unitario); return dif == null || c == null ? null : dif * c; }
      default: return null;
    }
  };
  const lista = !ordem ? filtrados : [...filtrados].sort((a, b) => {
    const va = valorCol(a, ordem.col), vb = valorCol(b, ordem.col);
    if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
    return (typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR", { numeric: true })) * ordem.dir;
  });
  const ordenar = (col: string) => setOrdem((o) => (!o || o.col !== col ? { col, dir: 1 } : o.dir === 1 ? { col, dir: -1 } : null));
  function exportar() {
    const cab = ["Grupo", "Código", "Produto", "Lote", "Origem", "Dupla contagem", "Sistema", "1ª contagem", "Divergente", "Dupla recontagem", "2ª contagem", "Identificado na 2ª", "Final oficial", "Diferença", "Custo unit.", "Diferença R$"];
    // Números no padrão brasileiro (vírgula decimal) e arredondados, para o Excel não ler "4.9257" como milhar
    const num = (v: unknown, casas: number) => v == null || v === "" ? "" : (Math.round(Number(v) * 10 ** casas) / 10 ** casas).toLocaleString("pt-BR", { maximumFractionDigits: casas, useGrouping: false });
    const txt = (v: unknown) => v == null || v === "" ? "" : `="${String(v)}"`; // lote/código como texto (sem notação científica)
    const linhas = it.map((i) => {
      const dif = i.qtd_final == null ? null : Math.round((Number(i.qtd_final) - Number(i.qtd_sistema)) * 10000) / 10000;
      return [i.grupo, txt(i.codigo_produto), i.descricao, txt(i.lote), i.origem_item, nomeD.get(i.dupla_id) ?? "", num(i.qtd_sistema, 4), num(i.qtd_contagem, 4), i.divergente == null ? "" : i.divergente ? "Sim" : "Não", nomeD.get(i.dupla_recontagem_id) ?? "", num(i.qtd_recontagem, 4), i.identificado_recontagem == null ? "" : i.identificado_recontagem ? "Sim" : "Não", num(i.qtd_final, 4), num(dif, 4), num(custoOficial(i.codigo_produto, i.custo_unitario), 4), dif == null || custoOficial(i.codigo_produto, i.custo_unitario) == null ? "" : num(dif * (custoOficial(i.codigo_produto, i.custo_unitario) as number), 2)];
    });
    const csv = [cab, ...linhas].map((l) => l.map((c) => { const t = String(c ?? ""); return t.startsWith('="') ? t : `"${t.replace(/"/g, '""')}"`; }).join(";")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" })); a.download = `inventario-${inv.numero}.csv`; a.click();
  }
  const Kpi = ({ t, v, s }: { t: string; v: string; s?: string }) => <div className="rounded-xl border border-l-4 border-l-slate-800 bg-card p-3 shadow-sm"><div className="text-[10px] font-semibold uppercase text-muted-foreground">{t}</div><div className="text-xl font-bold tabular-nums">{v}</div>{s && <div className="text-[11px] text-muted-foreground">{s}</div>}</div>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        <Kpi t="Itens na lista" v={num(it.length, 0)} s={`${it.filter((i) => i.origem_item === "manual").length} incluídos manualmente`} />
        <Kpi t="1ª contagem" v={`${it.length ? Math.round((contados / it.length) * 100) : 0}%`} s={`${contados} de ${it.length}`} />
        <Kpi t="Divergências na 1ª contagem" v={num(div, 0)} s={`lote(s)${inv.apurado_em ? ` · apuradas em ${dataHora(inv.apurado_em)}` : ""} · final: ${num(fechOficial.data?.divergentes ?? (finaisDiv), 0)} SKU(s) divergentes${fechOficial.data?.divergentes != null ? ` (fechamento #${fechOficial.data.id})` : ""}`} />
        <Kpi t="Recontagem" v={`${rec}/${div}`} s={`identificado: ${sim} sim · ${nao} não`} />
        <Kpi t="Acurácia final" v={finais.length ? `${Math.round((certos / finais.length) * 1000) / 10}%` : "—"} s={`${certos} de ${finais.length} SKUs sem divergência (soma dos lotes)`} />
        <Kpi t="Valor divergente (R$)" v={valorDif.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} s={fechOficial.data?.valor != null ? `fechamento oficial #${fechOficial.data.id} · custo contábil` : "soma das diferenças por SKU, pelo custo"} />
      </div>
      <FluxoAuditado inv={inv} itens={it} eventos={eventosQ.data ?? []} aoVivo={aoVivo} usuarios={q.data.usuarios} duplas={nomeD} />
      <Card><CardContent className="p-3"><div className="mb-2 text-xs font-bold">Duplas</div>
        <div className="space-y-2 md:hidden">{duplas.map((d) => { const c = it.filter((i) => i.dupla_id === d.id), r = it.filter((i) => i.dupla_recontagem_id === d.id); return (
          <article key={d.id} className="rounded-lg border p-3"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><b className="text-sm">{d.nome}</b><p className="mt-1 break-words text-xs text-muted-foreground">{[d.membro1, d.membro2].filter(Boolean).map((u: string) => nomeUsuario(q.data!.usuarios.get(u))).join(" e ")}</p></div><span className="shrink-0 text-[10px] text-muted-foreground">{[d.conta && "conta", d.reconta && "reconta"].filter(Boolean).join(" · ")}</span></div><div className="mt-3 grid grid-cols-2 gap-2 text-center text-xs"><div className="rounded bg-muted p-2"><div className="text-muted-foreground">Contagem</div><b>{d.conta ? `${c.filter((i) => i.qtd_contagem != null).length}/${c.length}` : "—"}</b>{d.contagem_concluida_em && <div className="text-[10px]">concluída</div>}</div><div className="rounded bg-muted p-2"><div className="text-muted-foreground">Recontagem</div><b>{d.reconta ? `${r.filter((i) => i.qtd_recontagem != null).length}/${r.length}` : "—"}</b>{d.recontagem_concluida_em && <div className="text-[10px]">concluída</div>}</div></div></article>); })}</div>
        <table className="hidden w-full text-sm md:table"><thead className="bg-muted text-xs"><tr>{["Dupla", "Integrantes", "Papel", "Contagem", "Recontagem", "3ª contagem"].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
          <tbody>{duplas.map((d) => { const c = it.filter((i) => i.dupla_id === d.id), r = it.filter((i) => i.dupla_recontagem_id === d.id); return (
            <tr key={d.id} className="border-t"><td className="px-2 py-1 font-semibold">{d.nome}</td><td className="px-2 py-1 text-xs">{[d.membro1, d.membro2].filter(Boolean).map((u: string) => nomeUsuario(q.data!.usuarios.get(u))).join(" e ")}</td><td className="px-2 py-1 text-xs">{[d.conta && "conta", d.reconta && "reconta"].filter(Boolean).join(" · ")}</td>
              <td className="px-2 py-1 text-xs tabular-nums">{d.conta ? `${c.filter((i) => i.qtd_contagem != null).length}/${c.length}${d.contagem_concluida_em ? " · concluída" : ""}` : "—"}</td><td className="px-2 py-1 text-xs tabular-nums">{r.length ? `${r.filter((i) => i.qtd_recontagem != null).length}/${r.length}${d.recontagem_concluida_em ? " · concluída" : ""}` : "—"}</td><td className="px-2 py-1 text-xs tabular-nums">{(() => { const t3 = it.filter((i) => i.dupla_terceira_id === d.id); return t3.length ? `${t3.filter((i) => i.qtd_terceira != null).length}/${t3.length}` : "—"; })()}</td></tr>); })}</tbody></table></CardContent></Card>
      <Card><CardContent className="p-3">
        <div className="mb-3 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center"><div className="col-span-2 flex flex-wrap gap-1">{[["todos", "Todos"], ["divergentes", "Divergentes"], ["real", "Divergência real"], ["lote", `Só correção de lote (${nLote} SKU)`], ["pendentes", "Pendentes"], ["fila2", "Na fila da 2ª"], ["fila3", "Na fila da 3ª"], ["confirmada", "Divergência confirmada (1ª = 2ª)"], ["manuais", "Incluídos manualmente"]].map(([v, l]) => <button key={v} onClick={() => setFiltro(v)} title={v === "lote" ? "Lotes com diferença, mas o total do SKU (soma dos lotes) bate com o sistema: ajuste de lote, não falta nem sobra" : v === "real" ? "Diferença em que o total do SKU não bate com o sistema" : undefined} className={`min-h-9 rounded-md border px-2 text-xs font-semibold ${filtro === v ? "bg-slate-900 text-white" : ""}`}>{l}</button>)}
          <div className="relative min-w-[220px] flex-1"><input className="h-9 w-full rounded-md border bg-background pl-8 pr-2 text-sm" placeholder="Buscar SKU, produto ou lote" value={buscaPainel} onChange={(e) => setBuscaPainel(e.target.value)} /><Search className="pointer-events-none absolute left-2 top-2.5 size-4 text-muted-foreground" /></div></div>
          <Button size="sm" variant="outline" className="h-10 md:ml-auto" onClick={() => setCorrecaoPainel(true)}><Download className="mr-1 size-4" />Planilha de ajuste</Button><Button size="sm" variant="outline" className="h-10" onClick={exportar}><Download className="mr-1 size-4" />Exportar CSV</Button></div>
        <CorrecaoLotesDialog inv={inv} open={correcaoPainel} onOpenChange={setCorrecaoPainel} />
        <div className="mb-2 flex items-center gap-2 md:hidden"><span className="text-xs text-muted-foreground">Ordenar:</span>
          <select className="h-8 flex-1 rounded-md border bg-background px-2 text-xs" value={ordem?.col ?? ""} onChange={(e) => setOrdem(e.target.value ? { col: e.target.value, dir: ordem?.dir ?? 1 } : null)}><option value="">Original</option>{["Produto", "Lote", "Dupla", "Sistema", "1ª", "Final", "Dif.", "Custo dif. (R$)"].map((c) => <option key={c} value={c}>{c}</option>)}</select>
          {ordem && <button type="button" className="h-8 rounded-md border px-2 text-xs font-semibold" onClick={() => setOrdem({ ...ordem, dir: ordem.dir === 1 ? -1 : 1 })}>{ordem.dir === 1 ? "▲ menor → maior" : "▼ maior → menor"}</button>}</div>
        <div className="space-y-3 md:hidden">{lista.map((i) => { const dif = i.qtd_final == null ? null : Number(i.qtd_final) - Number(i.qtd_sistema); const custoDif = dif == null || custoOficial(i.codigo_produto, i.custo_unitario) == null ? null : dif * (custoOficial(i.codigo_produto, i.custo_unitario) as number); return (
          <article key={i.id} className="rounded-xl border p-3 shadow-sm"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="break-all font-mono text-xs font-semibold">{i.codigo_produto}</div><h3 className="mt-1 break-words text-sm font-semibold leading-5">{i.descricao}</h3><p className="mt-1 text-xs text-muted-foreground">Lote: {i.lote || "—"} · {nomeD.get(i.dupla_id) ?? "Sem dupla"}{i.origem_item === "manual" && " · manual"}</p></div>{isAdmin && <Button size="icon" variant="ghost" className="shrink-0" aria-label="Editar item" onClick={() => abrirEdicao(i)}><Pencil className="size-4" /></Button>}</div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs"><div className="rounded bg-muted p-2"><dt className="text-muted-foreground">Sistema</dt><dd className="mt-1 font-semibold tabular-nums">{num(i.qtd_sistema)}</dd></div><div className="rounded bg-muted p-2"><dt className="text-muted-foreground">1ª contagem</dt><dd className="mt-1 font-semibold tabular-nums">{num(i.qtd_contagem)}</dd></div><div className="rounded bg-muted p-2"><dt className="text-muted-foreground">2ª contagem</dt><dd className="mt-1 font-semibold tabular-nums">{num(i.qtd_recontagem)}</dd></div><div className="rounded bg-muted p-2"><dt className="text-muted-foreground">Final</dt><dd className="mt-1 font-semibold tabular-nums">{num(i.qtd_final)}</dd></div><div className="rounded bg-muted p-2"><dt className="text-muted-foreground">Diferença</dt><dd className={`mt-1 font-semibold tabular-nums ${dif != null && dif < 0 ? "text-red-600" : dif ? "text-sky-700" : ""}`}>{dif == null ? "—" : `${dif > 0 ? "+" : ""}${num(dif)}`}</dd></div><div className="rounded bg-muted p-2"><dt className="text-muted-foreground">Custo dif.</dt><dd className={`mt-1 break-words font-semibold tabular-nums ${custoDif != null && custoDif < 0 ? "text-red-600" : custoDif ? "text-sky-700" : ""}`}>{custoDif == null ? (dif ? "sem custo" : "—") : custoDif.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</dd></div></dl>
            {(i.dupla_recontagem_id || i.identificado_recontagem != null) && <p className="mt-2 text-xs text-muted-foreground">Recontagem: {nomeD.get(i.dupla_recontagem_id) ?? "—"}{i.identificado_recontagem != null && ` · identificado: ${i.identificado_recontagem ? "Sim" : "Não"}`}</p>}
          </article>); })}</div>
        <div className="hidden max-h-[520px] overflow-auto md:block"><table className="w-full text-xs"><thead className="sticky top-0 bg-muted"><tr>{["Produto", "Lote", "Dupla", "Sistema", "1ª", "Div.", "Recontagem", "2ª", "3ª", "Ident.", "Final", "Dif.", "Custo dif. (R$)", ...(isAdmin ? [""] : [])].map((h) => <th key={h} className="px-2 py-1 text-left">{h ? <button type="button" onClick={() => ordenar(h)} title="Ordenar: menor → maior / maior → menor" className="inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground">{h}<span className={`text-[10px] ${ordem?.col === h ? "text-foreground" : "text-muted-foreground/50"}`}>{ordem?.col === h ? (ordem.dir === 1 ? "▲" : "▼") : "↕"}</span></button> : null}</th>)}</tr></thead>
          <tbody>{lista.map((i) => { const dif = i.qtd_final == null ? null : Number(i.qtd_final) - Number(i.qtd_sistema); return (
            <tr key={i.id} className="border-t"><td className="px-2 py-1">{i.codigo_produto} · {i.descricao}{i.origem_item === "manual" && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">manual</span>}{i.etapa_auditoria && <EtapaBadge etapa={i.etapa_auditoria} />}</td><td className="px-2 py-1">{i.lote || "—"}</td><td className="px-2 py-1">{nomeD.get(i.dupla_id) ?? "—"}</td>
              <td className="px-2 py-1 tabular-nums">{num(i.qtd_sistema)}</td><td className="px-2 py-1 tabular-nums">{num(i.qtd_contagem)}</td><td className="px-2 py-1">{i.divergente == null ? "" : i.divergente ? "⚠" : "✓"}</td><td className="px-2 py-1">{nomeD.get(i.dupla_recontagem_id) ?? ""}</td>
              <td className="px-2 py-1 tabular-nums">{num(i.qtd_recontagem)}{i.origem_c2 === "replicado" && <span className="ml-1 text-[9px] text-muted-foreground" title="Padronização histórica: 2ª replicada da 1ª">rep.</span>}</td><td className="px-2 py-1 tabular-nums font-semibold text-indigo-700">{num(i.qtd_terceira)}{i.origem_c3 === "replicado" && <span className="ml-1 text-[9px] font-normal text-muted-foreground" title="Padronização histórica: 3ª replicada da decisão final">rep.</span>}</td><td className="px-2 py-1">{i.identificado_recontagem == null ? "" : i.identificado_recontagem ? "Sim" : "Não"}</td><td className="px-2 py-1 font-semibold tabular-nums">{num(i.qtd_final)}</td>
              <td className={`px-2 py-1 tabular-nums ${dif != null && dif < 0 ? "text-red-600" : dif ? "text-sky-700" : ""}`}>{dif == null ? "" : `${dif > 0 ? "+" : ""}${num(dif)}`}</td>
              {(() => { const v = dif == null || custoOficial(i.codigo_produto, i.custo_unitario) == null ? null : dif * (custoOficial(i.codigo_produto, i.custo_unitario) as number); return <td className={`px-2 py-1 tabular-nums ${v != null && v < 0 ? "text-red-600" : v ? "text-sky-700" : ""}`}>{v == null ? (dif ? "sem custo" : "") : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</td>; })()}{isAdmin && <td className="px-1 py-1"><button aria-label="Editar item" title="Editar (administrador)" onClick={() => abrirEdicao(i)} className="rounded p-1 hover:bg-muted"><Pencil className="size-3.5" /></button></td>}</tr>); })}</tbody></table></div>
      </CardContent></Card>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent><DialogHeader><DialogTitle>Editar item do inventário</DialogTitle></DialogHeader>
          {edit && <div className="space-y-3 text-sm">
            <p><b>{edit.codigo_produto}</b> · {edit.descricao}<br /><span className="text-xs text-muted-foreground">Lote {edit.lote || "—"} · Sistema {num(edit.qtd_sistema)}</span></p>
            <label className="block text-xs font-semibold">Lote<Input className="mt-1" value={eLote} onChange={(e) => setELote(e.target.value)} placeholder="Deixe vazio para sem lote" /></label>
            <label className="block text-xs font-semibold">Quantidade final oficial<Input inputMode="decimal" className="mt-1" value={eQtd} onChange={(e) => setEQtd(e.target.value)} /></label>
            <label className="block text-xs font-semibold">Observação<Input className="mt-1" value={eObs} onChange={(e) => setEObs(e.target.value)} /></label>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={salvarEdicao} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button></div>
          </div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
