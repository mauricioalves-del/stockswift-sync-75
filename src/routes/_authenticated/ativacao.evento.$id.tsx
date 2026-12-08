// Evento de ativação: pedido pelo perfil (com itens manuais), aprovação comercial, separação (Requisições),
// expedição, conferência do recebimento contra a lista separada e checklist pós-evento com o saldo restante.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, Check, MapPin, Navigation, Phone, RefreshCw, ClipboardCheck, ClipboardList, ExternalLink, Loader2, PackagePlus, Pencil, Plus, Save, Send, Trash2, Truck, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Secao } from "@/components/abast-dash/comum";
import { EventoDialog } from "@/components/ativacao/EventoDialog";
import { useAtivPapeis } from "@/components/ativacao/papeis";
import { useServerFn } from "@tanstack/react-start";
import { calcularRotaEvento } from "@/lib/ativacao-rota.functions";
import { ETAPAS, ROT_PERFIL, STATUS_EVENTO, STATUS_PEDIDO, carregarCatalogo, chaveSku, consumoEvento, dmy, r3, resumoConferencia, rotAlmox, situacaoSla, sugestaoPerfil, type Perfil } from "@/lib/ativacao";

const sb = supabase as any;
export const Route = createFileRoute("/_authenticated/ativacao/evento/$id")({
  component: EventoAtivacao,
  head: () => ({ meta: [{ title: "Evento de Ativação" }, { name: "description", content: "Pedido, aprovação, separação e conferências do evento de ativação." }] }),
});
const un = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 }));
const hojeBrt = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const dh = (s: string | null | undefined) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—");
const numOuNull = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

function EventoAtivacao() {
  const { id } = Route.useParams(); const qc = useQueryClient();
  const papeis = useAtivPapeis().data;
  const [editar, setEditar] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["ativ-evento", id],
    queryFn: async () => {
      const { data: e, error } = await sb.from("ativ_eventos").select("*").eq("id", id).single();
      if (error) throw error;
      const [pe, cf, pf] = await Promise.all([
        sb.from("ativ_pedidos").select("*").eq("evento_id", id).order("criado_em", { ascending: false }),
        sb.from("ativ_conferencias").select("*, itens:ativ_conferencia_itens(*)").eq("evento_id", id),
        sb.from("ativ_perfis_itens").select("id_produto, descricao, quantidade").eq("perfil", e.perfil).eq("ativo", true),
      ]);
      const pedidos = pe.data ?? []; const pedido = pedidos.find((p: any) => p.status !== "CANCELADO") ?? null;
      const [it, rq, ri] = pedido ? await Promise.all([
        sb.from("ativ_pedido_itens").select("*").eq("pedido_id", pedido.id).order("origem").order("descricao"),
        pedido.requisicao_id ? sb.from("requisicoes").select("id, numero, status, valor_total").eq("id", pedido.requisicao_id).maybeSingle() : Promise.resolve({ data: null }),
        pedido.requisicao_id ? sb.from("requisicao_itens").select("id_produto, descricao, unidade, quantidade_solicitada, quantidade_separada, quantidade_atendida, lotes_separados, status_item").eq("requisicao_id", pedido.requisicao_id).order("descricao") : Promise.resolve({ data: [] }),
      ]) : [{ data: [] }, { data: null }, { data: [] }];
      const its = ((await sb.from("log_itinerarios").select("id, ativ_etapa, status, data, km_total, finalizado_em, motivo_cancelamento").eq("ativ_evento_id", id).order("data")).data ?? []) as any[];
      const lancs = its.length ? ((await sb.from("log_lancamentos").select("id, itinerario_id, status, valor, quantidade, data").in("itinerario_id", its.map((i) => i.id))).data ?? []) as any[] : [];
      const conf = new Map<string, any>((cf.data ?? []).map((c: any) => [c.tipo, c]));
      return { e, pedido, cancelados: pedidos.filter((p: any) => p.status === "CANCELADO"), itens: it.data ?? [], req: rq.data, reqItens: ri.data ?? [], rec: conf.get("RECEBIMENTO") ?? null, pos: conf.get("POS_EVENTO") ?? null, perfil: pf.data ?? [], its, lancs };
    },
  });
  const recarregar = () => { void qc.invalidateQueries({ queryKey: ["ativ-evento", id] }); void qc.invalidateQueries({ queryKey: ["ativ-eventos"] }); };
  async function rpc(nome: string, args: Record<string, unknown>, ok: string, chave = nome) {
    setOcupado(chave);
    try { const { error } = await sb.rpc(nome, args); if (error) throw error; toast.success(ok); recarregar(); return true; }
    catch (e: any) { toast.error(e?.message ?? String(e)); return false; } finally { setOcupado(null); }
  }

  if (q.isLoading) return <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Carregando evento…</div>;
  if (q.isError || !q.data) return <div className="p-6 text-sm text-destructive">Evento não encontrado. <Link to="/ativacao" className="underline">Voltar</Link></div>;
  const { e, pedido, itens, req, reqItens, rec, pos } = q.data;
  const hoje = hojeBrt();
  const fechado = ["ENCERRADO", "CANCELADO"].includes(e.status);
  // etapa atual: 1 pedido · 2 aprovação · 3 separação · 4 expedição · 5 recebimento · 6 pós-evento · 7 concluído
  const etapa = e.status === "ENCERRADO" ? 7 : pedido ? STATUS_PEDIDO[pedido.status]?.passo ?? 1 : 1;
  const sla = pedido ? situacaoSla(pedido, e.data_inicio, hoje) : null;

  return (
    <div className="w-full space-y-4">
      <Link to="/ativacao" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ArrowLeft className="size-3.5" />Eventos de Ativação</Link>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-slate-900 px-5 py-4 text-white">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">Evento nº {e.numero} · {e.nome}</h1>
          <p className="mt-1 text-xs text-slate-300">{dmy(e.data_inicio)}{e.data_fim !== e.data_inicio ? ` a ${dmy(e.data_fim)}` : ""} · {ROT_PERFIL[e.perfil as Perfil]} · {rotAlmox(e.almoxarifado)} ({e.almoxarifado}){e.local ? ` · ${e.local}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded px-2 py-1 text-xs font-semibold ${STATUS_EVENTO[e.status]?.cls}`}>{STATUS_EVENTO[e.status]?.rot}</span>
          {papeis?.cadastrar && !fechado && <button type="button" onClick={() => setEditar(true)} className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold hover:bg-slate-800"><Pencil className="size-3.5" />Editar evento</button>}
          {papeis?.cadastrar && !fechado && (!pedido || ["ABERTO", "AGUARD_COMERCIAL", "APROVADO", "EM_SEPARACAO"].includes(pedido.status)) && <BotaoMotivo rot="Cancelar evento" icon={Ban} claro onConfirmar={(m) => rpc("ativ_cancelar_evento", { p_evento: e.id, p_motivo: m }, "Evento cancelado.")} />}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1 md:grid-cols-6">{ETAPAS.map((t, i) => {
        const n = i + 1; const feito = n < etapa; const atual = n === etapa && e.status !== "CANCELADO";
        return <div key={t} className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold ${feito ? "border-emerald-300 bg-emerald-50 text-emerald-800" : atual ? "border-slate-900 bg-slate-900 text-white" : "bg-card text-muted-foreground"}`}>{n}. {t}</div>;
      })}</div>

      <Secao letra="A" titulo="Evento">
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-4">
          <Campo t="Cliente / parceiro" v={e.cliente} /><Campo t="Local" v={e.local} /><Campo t="Responsável" v={e.responsavel} /><Campo t="Cadastrado por" v={`${e.criado_por_nome ?? "—"} · ${dh(e.criado_em)}`} />
          <Campo t="Perfil" v={ROT_PERFIL[e.perfil as Perfil]} /><Campo t="Almoxarifado rotativo" v={`${rotAlmox(e.almoxarifado)} · ${e.almoxarifado}`} /><Campo t="SLA do pedido" v={sla ? <span className={sla.cls}>{sla.t}</span> : "Entrega em até 3 dias após o pedido"} /><Campo t="Observação" v={e.observacao} />
          {e.cancelado_motivo && <div className="col-span-full rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">Cancelado: {e.cancelado_motivo}</div>}
        </div>
      </Secao>

      <Logistica e={e} its={q.data.its} lancs={q.data.lancs} pode={!!papeis?.cadastrar || !!papeis?.operar} onMudou={recarregar} />

      <Pedido e={e} pedido={pedido} itens={itens} perfil={q.data.perfil} cancelados={q.data.cancelados} papeis={papeis} ocupado={ocupado} rpc={rpc} hoje={hoje} />

      {pedido?.requisicao_id && <Secao letra="C" titulo="Separação e expedição" acao={<div className="flex gap-3 text-xs font-semibold">
        <Link to="/suprimentos/requisicoes/$id/ficha" params={{ id: pedido.requisicao_id }} target="_blank" className="inline-flex items-center gap-1 text-primary underline"><ClipboardList className="size-3.5" />Lista de separação</Link>
        <Link to="/suprimentos/requisicoes/$id" params={{ id: pedido.requisicao_id }} target="_blank" className="inline-flex items-center gap-1 text-primary underline"><ExternalLink className="size-3.5" />Requisição {pedido.requisicao_numero}</Link></div>}>
        <p className="mb-2 text-xs text-muted-foreground">A separação é feita na tela Requisições ({req?.status ?? "—"}). Quando a requisição é concluída, o pedido fica <b>Separado</b> e pode ser expedido para o evento.</p>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2 text-right">Pedido</th><th className="p-2 text-right">Separado</th><th className="p-2">Lotes</th></tr></thead>
          <tbody>{reqItens.map((r: any) => { const sep = r.quantidade_separada ?? r.quantidade_atendida; return <tr key={r.id_produto} className="border-b">
            <td className="p-2 font-mono text-xs">{r.id_produto}</td><td className="p-2">{r.descricao}</td><td className="p-2 text-right tabular-nums">{un(r.quantidade_solicitada)}</td>
            <td className={`p-2 text-right font-semibold tabular-nums ${sep != null && Number(sep) < Number(r.quantidade_solicitada) ? "text-amber-700" : ""}`}>{un(sep)}</td>
            <td className="p-2 text-xs text-muted-foreground">{Array.isArray(r.lotes_separados) ? r.lotes_separados.map((l: any) => `${l.lote ?? l.id_lote ?? "s/ lote"}: ${un(l.quantidade ?? l.qtd)}`).join(" · ") : "—"}</td></tr>; })}</tbody></table></div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {pedido.status === "SEPARADO" && papeis?.operar && <Button onClick={() => void rpc("ativ_marcar_enviado", { p_pedido: pedido.id }, "Pedido expedido para o evento.")} disabled={!!ocupado}>{ocupado === "ativ_marcar_enviado" ? <Loader2 className="size-4 animate-spin" /> : <Truck className="size-4" />}Marcar como expedido</Button>}
          {pedido.enviado_em && <span className="text-xs text-muted-foreground">Expedido por {pedido.enviado_por_nome} em {dh(pedido.enviado_em)}.</span>}
        </div>
      </Secao>}

      {pedido && ["ENVIADO", "RECEBIDO"].includes(pedido.status) && <Conferencia letra="D" tipo="RECEBIMENTO" e={e} salva={rec} podeEditar={!!papeis?.operar && e.status !== "ENCERRADO"} onSalvar={(itensC, obs) => rpc("ativ_registrar_conferencia", { p_evento: e.id, p_tipo: "RECEBIMENTO", p_itens: itensC, p_obs: obs }, "Recebimento conferido.", "rec")} ocupado={ocupado === "rec"}
        base={reqItens.map((r: any) => ({ sku: r.id_produto, descricao: r.descricao, referencia: Number(r.quantidade_separada ?? r.quantidade_atendida ?? r.quantidade_solicitada) || 0 }))} />}

      {["RECEBIDO", "ENCERRADO"].includes(e.status) && <Conferencia letra="E" tipo="POS_EVENTO" e={e} salva={pos} podeEditar={!!papeis?.operar} onSalvar={(itensC, obs) => rpc("ativ_registrar_conferencia", { p_evento: e.id, p_tipo: "POS_EVENTO", p_itens: itensC, p_obs: obs }, "Checklist pós-evento registrado; evento encerrado.", "pos")} ocupado={ocupado === "pos"}
        base={baseposEvento(itens, rec)} />}

      <EventoDialog aberto={editar} travarPerfil={!!pedido && pedido.status !== "ABERTO"} inicial={e}
        onFechar={() => setEditar(false)} onSalvo={() => { setEditar(false); recarregar(); }} />
    </div>
  );
}

/** Pós-evento: cada item do pedido e do recebimento; disponível = saldo antes do pedido + recebido conferido. */
function baseposEvento(itens: any[], rec: any) {
  const m = new Map<string, { sku: string; descricao: string; referencia: number }>();
  for (const i of itens) m.set(chaveSku(i.id_produto), { sku: i.id_produto, descricao: i.descricao ?? i.id_produto, referencia: Number(i.saldo_almox) || 0 });
  for (const c of rec?.itens ?? []) { const k = chaveSku(c.id_produto); const o = m.get(k) ?? { sku: c.id_produto, descricao: c.descricao ?? c.id_produto, referencia: 0 }; o.referencia = r3(o.referencia + (Number(c.qtd_contada) || 0)); m.set(k, o); }
  return [...m.values()].sort((a, b) => a.descricao.localeCompare(b.descricao));
}

function Pedido({ e, pedido, itens, perfil, cancelados, papeis, ocupado, rpc, hoje }: { e: any; pedido: any; itens: any[]; perfil: any[]; cancelados: any[]; papeis?: { gestor: boolean; comercial: boolean; operar: boolean; cadastrar: boolean }; ocupado: string | null; rpc: (n: string, a: Record<string, unknown>, ok: string, k?: string) => Promise<boolean>; hoje: string }) {
  const editavel = !!papeis?.cadastrar && pedido?.status === "ABERTO";
  type Linha = { sku: string; descricao: string; unidade: string | null; origem: string; padrao: number; saldo: number; qtd: string; obs: string };
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [obs, setObs] = useState("");
  const [novoSku, setNovoSku] = useState(""); const [novaQtd, setNovaQtd] = useState("");
  const catQ = useQuery({ queryKey: ["ativ-catalogo"], queryFn: carregarCatalogo, staleTime: 600000, enabled: editavel });
  useEffect(() => {
    setLinhas(itens.map((i) => ({ sku: i.id_produto, descricao: i.descricao ?? "", unidade: i.unidade, origem: i.origem, padrao: Number(i.qtd_padrao) || 0, saldo: Number(i.saldo_almox) || 0, qtd: String(Number(i.qtd_pedida)), obs: i.observacao ?? "" })));
    setObs(pedido?.observacao ?? "");
  }, [itens, pedido?.id, pedido?.observacao]);
  const alterado = useMemo(() => linhas.length !== itens.length || linhas.some((l) => { const i = itens.find((x) => x.id_produto === l.sku); return !i || Number(i.qtd_pedida) !== Number(l.qtd.replace(",", ".")) || (i.observacao ?? "") !== l.obs; }) || (obs || "") !== (pedido?.observacao ?? ""), [linhas, itens, obs, pedido?.observacao]);
  const total = linhas.reduce((s, l) => s + (Number(l.qtd.replace(",", ".")) || 0), 0);
  const prodNovo = catQ.data?.get(chaveSku(novoSku));
  function adicionar() {
    const sku = prodNovo?.sku ?? novoSku.trim(); const qtd = Number(novaQtd.replace(",", "."));
    if (!sku || !(qtd > 0)) { toast.error("Informe o SKU e a quantidade."); return; }
    if (linhas.some((l) => chaveSku(l.sku) === chaveSku(sku))) { toast.error("O item já está no pedido: ajuste a quantidade na linha."); return; }
    setLinhas((ls) => [...ls, { sku, descricao: prodNovo?.descricao ?? "", unidade: prodNovo?.unidade ?? null, origem: "MANUAL", padrao: 0, saldo: 0, qtd: String(qtd), obs: "" }]);
    setNovoSku(""); setNovaQtd("");
  }
  const payload = () => linhas.map((l) => ({ id_produto: l.sku, descricao: l.descricao, unidade: l.unidade, qtd_pedida: Number(l.qtd.replace(",", ".")) || 0, observacao: l.obs }));
  async function salvar(depois?: () => Promise<boolean>) {
    if (linhas.some((l) => !(Number(l.qtd.replace(",", ".")) >= 0))) { toast.error("Quantidade inválida em algum item."); return; }
    const ok = await rpc("ativ_salvar_itens", { p_pedido: pedido.id, p_itens: payload(), p_obs: obs }, depois ? "Itens salvos." : "Pedido salvo.", "salvar");
    if (ok && depois) await depois();
  }

  return (
    <Secao letra="B" titulo="Pedido de abastecimento" acao={pedido ? <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_PEDIDO[pedido.status]?.cls}`}>nº {pedido.numero} · {STATUS_PEDIDO[pedido.status]?.rot}</span> : undefined}>
      {!pedido ? (
        <div className="space-y-3">
          <p className="text-sm">O pedido nasce do <b>{ROT_PERFIL[e.perfil as Perfil]}</b> ({perfil.length} item(ns) no padrão), descontando o saldo que já está em {rotAlmox(e.almoxarifado)}. Depois de criado, dá para ajustar quantidades e incluir itens manuais. A entrega tem SLA de 3 dias a partir do pedido.</p>
          {!perfil.length && <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">O perfil {e.perfil} ainda não tem itens. Importe os padrões em <Link to="/ativacao/perfis" className="font-semibold underline">Perfis de abastecimento</Link> ou crie o pedido e inclua os itens manualmente.</p>}
          {papeis?.cadastrar && !["ENCERRADO", "CANCELADO"].includes(e.status) && <Button onClick={() => void rpc("ativ_criar_pedido", { p_evento: e.id }, "Pedido criado a partir do perfil.", "criar")} disabled={!!ocupado}>{ocupado === "criar" ? <Loader2 className="size-4 animate-spin" /> : <PackagePlus className="size-4" />}Criar pedido do perfil {e.perfil}</Button>}
          {cancelados.length > 0 && <p className="text-xs text-muted-foreground">Pedidos cancelados: {cancelados.map((c) => `nº ${c.numero} (${c.cancelado_motivo ?? "sem motivo"})`).join(" · ")}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          {pedido.obs_comercial && <div className={`rounded-md px-3 py-2 text-xs ${pedido.status === "ABERTO" ? "bg-red-50 text-red-800" : "bg-violet-50 text-violet-900"}`}><b>{pedido.status === "ABERTO" ? "Reprovado pelo comercial:" : "Comercial:"}</b> {pedido.obs_comercial}</div>}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
            <span>Criado por {pedido.criado_por_nome} em {dh(pedido.criado_em)}</span><span>Entrega até <b className="text-foreground">{dmy(pedido.prazo_entrega)}</b> (SLA 3 dias){e.data_inicio < pedido.prazo_entrega && <b className="text-amber-700"> · o evento começa antes do prazo</b>}</span>
            {pedido.aprovado_em && <span>Aprovado por {pedido.aprovado_por_nome} em {dh(pedido.aprovado_em)}</span>}
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2">Origem</th><th className="p-2 text-right">Padrão do perfil</th><th className="p-2 text-right">Saldo no almox</th><th className="p-2 text-right">Sugestão</th><th className="p-2 text-right">Pedido</th><th className="p-2">Obs.</th>{editavel && <th className="p-2" />}</tr></thead>
            <tbody>{linhas.map((l, i) => <tr key={l.sku} className="border-b">
              <td className="p-2 font-mono text-xs">{l.sku}</td><td className="p-2">{l.descricao || <span className="italic text-muted-foreground">sem descrição</span>}</td>
              <td className="p-2"><span className={`rounded px-1.5 text-[10px] font-semibold ${l.origem === "PERFIL" ? "bg-slate-100 text-slate-700" : "bg-violet-100 text-violet-800"}`}>{l.origem === "PERFIL" ? `Perfil ${e.perfil}` : "Manual"}</span></td>
              <td className="p-2 text-right tabular-nums">{l.origem === "PERFIL" ? un(l.padrao) : "—"}</td><td className="p-2 text-right tabular-nums">{un(l.saldo)}</td>
              <td className="p-2 text-right tabular-nums text-muted-foreground">{l.origem === "PERFIL" ? un(sugestaoPerfil(l.padrao, l.saldo)) : "—"}</td>
              <td className="p-2 text-right">{editavel ? <Input value={l.qtd} inputMode="decimal" onChange={(ev) => setLinhas((ls) => ls.map((x, j) => (j === i ? { ...x, qtd: ev.target.value } : x)))} className="ml-auto h-8 w-24 text-right" /> : <b className="tabular-nums">{un(Number(l.qtd))}</b>}</td>
              <td className="p-2">{editavel ? <Input value={l.obs} onChange={(ev) => setLinhas((ls) => ls.map((x, j) => (j === i ? { ...x, obs: ev.target.value } : x)))} className="h-8 min-w-32" /> : <span className="text-xs">{l.obs}</span>}</td>
              {editavel && <td className="p-2"><button type="button" title="Remover do pedido" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))} className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button></td>}
            </tr>)}
            {!linhas.length && <tr><td colSpan={9} className="p-4 text-center text-xs text-muted-foreground">Nenhum item. Inclua itens manualmente abaixo.</td></tr>}</tbody>
            <tfoot><tr><td colSpan={6} className="p-2 text-right text-xs text-muted-foreground">{linhas.length} item(ns) · total pedido</td><td className="p-2 text-right font-bold tabular-nums">{un(total)}</td><td colSpan={2} /></tr></tfoot>
          </table></div>

          {editavel && <>
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed p-3">
              <div><div className="text-[11px] font-semibold uppercase text-muted-foreground">Adicionar item manual</div>
                <Input value={novoSku} onChange={(ev) => setNovoSku(ev.target.value)} placeholder="SKU" className="mt-1 h-8 w-40 font-mono" list="ativ-catalogo" /></div>
              <Input value={novaQtd} onChange={(ev) => setNovaQtd(ev.target.value)} placeholder="Qtd" inputMode="decimal" className="h-8 w-24" />
              <span className="min-w-0 flex-1 truncate pb-1.5 text-xs text-muted-foreground">{novoSku.trim() ? (prodNovo ? prodNovo.descricao : catQ.isLoading ? "buscando…" : "SKU fora do estoque do sistema") : "Perfil específico do evento: inclua o que não está no padrão."}</span>
              <Button size="sm" variant="outline" onClick={adicionar}><Plus className="size-4" />Adicionar</Button>
              <datalist id="ativ-catalogo">{novoSku.trim().length >= 2 && [...(catQ.data?.values() ?? [])].filter((p) => `${p.sku} ${p.descricao}`.toLowerCase().includes(novoSku.trim().toLowerCase())).slice(0, 30).map((p) => <option key={p.sku} value={p.sku}>{p.descricao}</option>)}</datalist>
            </div>
            <Textarea value={obs} onChange={(ev) => setObs(ev.target.value)} placeholder="Observação do pedido (aparece na requisição de separação)" className="min-h-14" />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => void salvar()} disabled={!!ocupado || !alterado}>{ocupado === "salvar" ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar pedido</Button>
              <Button onClick={() => void salvar(() => rpc("ativ_enviar_aprovacao", { p_pedido: pedido.id }, "Pedido enviado para aprovação do comercial.", "enviar"))} disabled={!!ocupado || !linhas.some((l) => Number(l.qtd.replace(",", ".")) > 0)}>{ocupado === "enviar" ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}Enviar para aprovação</Button>
              {alterado && <span className="text-xs text-amber-700">Alterações não salvas</span>}
            </div>
          </>}

          {pedido.status === "AGUARD_COMERCIAL" && (papeis?.comercial ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-300 bg-violet-50/60 p-3">
            <span className="mr-auto text-sm font-semibold text-violet-900">Aprovação comercial: ao aprovar, a requisição de separação é gerada para {rotAlmox(e.almoxarifado)}.</span>
            <BotaoMotivo rot="Reprovar" icon={X} onConfirmar={(m) => rpc("ativ_aprovar", { p_pedido: pedido.id, p_aprovado: false, p_obs: m }, "Pedido reprovado e devolvido para ajuste.")} />
            <Button onClick={() => void rpc("ativ_aprovar", { p_pedido: pedido.id, p_aprovado: true, p_obs: null }, "Pedido aprovado: requisição de separação gerada.", "aprovar")} disabled={!!ocupado}>{ocupado === "aprovar" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Aprovar pedido</Button>
          </div> : <p className="text-xs text-violet-800">Aguardando a aprovação do gerente comercial.</p>)}

          {papeis?.cadastrar && ["ABERTO", "AGUARD_COMERCIAL", "APROVADO", "EM_SEPARACAO"].includes(pedido.status) && <div className="flex justify-end"><BotaoMotivo rot="Cancelar pedido" icon={Ban} onConfirmar={(m) => rpc("ativ_cancelar_pedido", { p_pedido: pedido.id, p_motivo: m }, "Pedido cancelado.")} /></div>}
          {hoje > pedido.prazo_entrega && !["ENVIADO", "RECEBIDO"].includes(pedido.status) && <p className="text-xs font-semibold text-red-600">Pedido fora do SLA: a entrega era até {dmy(pedido.prazo_entrega)}.</p>}
        </div>
      )}
    </Secao>
  );
}

function Conferencia({ letra, tipo, e, base, salva, podeEditar, onSalvar, ocupado }: { letra: string; tipo: "RECEBIMENTO" | "POS_EVENTO"; e: any; base: { sku: string; descricao: string; referencia: number }[]; salva: any; podeEditar: boolean; onSalvar: (itens: any[], obs: string) => Promise<boolean>; ocupado: boolean }) {
  const pos = tipo === "POS_EVENTO";
  const [cont, setCont] = useState<Record<string, string>>({});
  const [obsItem, setObsItem] = useState<Record<string, string>>({});
  const [extras, setExtras] = useState<{ sku: string; descricao: string }[]>([]);
  const [obs, setObs] = useState("");
  const [novo, setNovo] = useState("");
  useEffect(() => {
    const c: Record<string, string> = {}, o: Record<string, string> = {};
    for (const i of salva?.itens ?? []) { c[chaveSku(i.id_produto)] = String(Number(i.qtd_contada)); if (i.observacao) o[chaveSku(i.id_produto)] = i.observacao; }
    setCont(c); setObsItem(o); setObs(salva?.observacao ?? "");
    const ks = new Set(base.map((b) => chaveSku(b.sku)));
    setExtras((salva?.itens ?? []).filter((i: any) => !ks.has(chaveSku(i.id_produto))).map((i: any) => ({ sku: i.id_produto, descricao: i.descricao ?? i.id_produto })));
  }, [salva?.id, salva?.conferido_em]); // eslint-disable-line react-hooks/exhaustive-deps
  const todas = [...base, ...extras.map((x) => ({ ...x, referencia: 0 }))];
  const itens = todas.map((b) => ({ ...b, contada: numOuNull(cont[chaveSku(b.sku)] ?? "") }));
  const res = resumoConferencia(itens);
  const consumoTotal = r3(itens.reduce((s, i) => s + (i.contada == null ? 0 : consumoEvento(i.referencia, i.contada)), 0));
  async function registrar() {
    if (res.pendentes) { toast.error(`Conte todos os itens (${res.pendentes} pendente(s)). Use 0 para o que não chegou${pos ? " ou acabou" : ""}.`); return; }
    if (itens.some((i) => i.contada! < 0 || Number.isNaN(i.contada))) { toast.error("Contagem inválida."); return; }
    await onSalvar(itens.map((i) => ({ id_produto: i.sku, descricao: i.descricao, qtd_contada: i.contada, observacao: obsItem[chaveSku(i.sku)] ?? null })), obs);
  }
  return (
    <Secao letra={letra} titulo={pos ? "Checklist pós-evento · saldo restante" : "Conferência do recebimento no evento"}
      acao={salva ? <span className="text-xs text-muted-foreground"><ClipboardCheck className="mr-1 inline size-3.5" />Registrado por {salva.conferente_nome} em {dh(salva.conferido_em)}</span> : undefined}>
      <p className="mb-2 text-xs text-muted-foreground">{pos
        ? "Conte o que sobrou do evento. Disponível = saldo do almox rotativo antes do pedido + recebido conferido; consumo = disponível − restante. O saldo restante fica no almoxarifado rotativo para o próximo evento e é descontado no próximo pedido."
        : "Conte o que chegou ao evento, item a item, contra a lista separada da requisição. Diferenças ficam registradas no recebimento."}</p>
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2 text-right">{pos ? "Disponível" : "Separado"}</th><th className="p-2 text-right">{pos ? "Restante" : "Recebido"}</th><th className="p-2 text-right">{pos ? "Consumo" : "Diferença"}</th><th className="p-2">Obs.</th></tr></thead>
        <tbody>{itens.map((i) => { const k = chaveSku(i.sku); const dif = i.contada == null ? null : r3(i.contada - i.referencia); return <tr key={k} className="border-b">
          <td className="p-2 font-mono text-xs">{i.sku}</td><td className="p-2">{i.descricao}{i.referencia === 0 && !pos && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-800">fora da lista</span>}</td>
          <td className="p-2 text-right tabular-nums">{un(i.referencia)}</td>
          <td className="p-2 text-right">{podeEditar ? <Input value={cont[k] ?? ""} inputMode="decimal" placeholder="qtd" onChange={(ev) => setCont((c) => ({ ...c, [k]: ev.target.value }))} className="ml-auto h-8 w-24 text-right" /> : <b className="tabular-nums">{un(i.contada)}</b>}</td>
          <td className={`p-2 text-right font-semibold tabular-nums ${pos ? "" : dif == null ? "" : dif < 0 ? "text-red-600" : dif > 0 ? "text-amber-700" : "text-emerald-700"}`}>{i.contada == null ? "—" : pos ? un(consumoEvento(i.referencia, i.contada)) : `${dif! > 0 ? "+" : ""}${un(dif)}`}</td>
          <td className="p-2">{podeEditar ? <Input value={obsItem[k] ?? ""} onChange={(ev) => setObsItem((o) => ({ ...o, [k]: ev.target.value }))} className="h-8 min-w-32" /> : <span className="text-xs">{obsItem[k]}</span>}</td>
        </tr>; })}</tbody></table></div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span>{res.contados}/{itens.length} contado(s)</span>
        {pos ? <span>Consumo total no evento: <b>{un(consumoTotal)}</b></span> : <span className={res.divergentes ? "font-semibold text-red-600" : "text-emerald-700"}>{res.divergentes} item(ns) com diferença</span>}
      </div>
      {podeEditar && <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2"><Input value={novo} onChange={(ev) => setNovo(ev.target.value)} placeholder="SKU de item fora da lista" className="h-8 w-56 font-mono" />
          <Button size="sm" variant="outline" onClick={() => { const s = novo.trim(); if (!s) return; if (todas.some((t) => chaveSku(t.sku) === chaveSku(s))) { toast.error("Item já está na lista."); return; } setExtras((x) => [...x, { sku: s, descricao: s }]); setNovo(""); }}><Plus className="size-4" />Incluir item</Button></div>
        <Textarea value={obs} onChange={(ev) => setObs(ev.target.value)} placeholder={pos ? "Observação do pós-evento (avarias, degustação, devoluções…)" : "Observação do recebimento"} className="min-h-14" />
        <Button onClick={() => void registrar()} disabled={ocupado}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <ClipboardCheck className="size-4" />}{salva ? "Atualizar" : "Registrar"} {pos ? "checklist e encerrar evento" : "recebimento"}</Button>
      </div>}
      {e.status === "ENCERRADO" && pos && <p className="mt-2 text-xs text-emerald-700">Evento encerrado. O saldo restante segue no {rotAlmox(e.almoxarifado)}.</p>}
    </Secao>
  );
}

function BotaoMotivo({ rot, icon: Icon, claro, onConfirmar }: { rot: string; icon: React.ComponentType<{ className?: string }>; claro?: boolean; onConfirmar: (motivo: string) => Promise<boolean> }) {
  const [aberto, setAberto] = useState(false); const [m, setM] = useState(""); const [ind, setInd] = useState(false);
  if (!aberto) return <button type="button" onClick={() => setAberto(true)} className={`flex h-8 items-center gap-1 rounded-md border px-3 text-xs font-semibold ${claro ? "border-slate-600 text-white hover:bg-slate-800" : "border-red-300 text-red-700 hover:bg-red-50"}`}><Icon className="size-3.5" />{rot}</button>;
  return <div className="flex flex-wrap items-center gap-1">
    <Input autoFocus value={m} onChange={(ev) => setM(ev.target.value)} placeholder="Motivo (obrigatório)" className="h-8 w-56 text-foreground" />
    <Button size="sm" variant="destructive" disabled={!m.trim() || ind} onClick={async () => { setInd(true); const ok = await onConfirmar(m.trim()); setInd(false); if (ok) { setAberto(false); setM(""); } }}>{ind ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" />}Confirmar</Button>
    <Button size="sm" variant="ghost" className={claro ? "text-white hover:bg-slate-800" : ""} onClick={() => { setAberto(false); setM(""); }}>Voltar</Button>
  </div>;
}
function Campo({ t, v }: { t: string; v: React.ReactNode }) { return <div><div className="text-xs text-muted-foreground">{t}</div><div>{v || "—"}</div></div>; }

const ETAPA_ROT: Record<string, string> = { ABASTECIMENTO: "Abastecimento", RETIRADA: "Retirada do equipamento" };
const ITIN_ROT: Record<string, { t: string; c: string }> = {
  planejado: { t: "Planejada", c: "bg-slate-100 text-slate-700" }, em_rota: { t: "Em rota", c: "bg-amber-100 text-amber-800" },
  finalizado: { t: "Finalizada", c: "bg-emerald-100 text-emerald-800" }, cancelado: { t: "Cancelada", c: "bg-red-100 text-red-700" },
};
const LANC_ROT: Record<string, string> = { pendente: "Lançamento pendente de aprovação", aprovado: "Lançamento aprovado", rejeitado: "Lançamento rejeitado" };
const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const km = (v: number | null | undefined) => (v == null ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`);

/** Logística da entrega com o prestador: local, contato, rota (ida e volta × 2) e as corridas no portal do prestador. */
function Logistica({ e, its, lancs, pode, onMudou }: { e: any; its: any[]; lancs: any[]; pode: boolean; onMudou: () => void }) {
  const rota = useServerFn(calcularRotaEvento);
  const [calc, setCalc] = useState(false);
  async function recalcular() {
    setCalc(true);
    try { const r = await rota({ data: { id: e.id } }); toast.success(`Rota: ${km(r.km_ida)} ida + ${km(r.km_volta)} volta · ${km(r.km_previsto)} previstos.`); onMudou(); }
    catch (x: any) { toast.error(x?.message ?? "Não foi possível calcular a rota"); } finally { setCalc(false); }
  }
  if (!e.entrega_cep) return (
    <Secao letra="L" titulo="Logística da entrega">
      <p className="rounded-md border border-dashed p-4 text-sm text-amber-800">Evento sem local de entrega cadastrado. Edite o evento e informe o CEP, o contato e as datas de entrega e retirada para gerar a rota do prestador.</p>
    </Secao>);
  const endereco = [`${e.entrega_endereco}, ${e.entrega_numero}`, e.entrega_complemento, e.entrega_bairro, `${e.entrega_cidade}/${e.entrega_uf}`, String(e.entrega_cep).replace(/(\d{5})(\d{3})/, "$1-$2")].filter(Boolean).join(" · ");
  const maps = e.entrega_lat != null ? `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${e.entrega_lat},${e.entrega_lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}`;
  const lancDe = (id: string) => lancs.find((l) => l.itinerario_id === id);
  const realizado = lancs.filter((l) => l.status !== "rejeitado").reduce((s, l) => s + (Number(l.valor) || 0), 0);
  return (
    <Secao letra="L" titulo="Logística da entrega · prestador" acao={pode && !["ENCERRADO", "CANCELADO"].includes(e.status) ? <Button size="sm" variant="outline" onClick={() => void recalcular()} disabled={calc}>{calc ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Recalcular rota</Button> : undefined}>
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1 text-sm md:col-span-2">
          <div className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-amber-700" /><div><b>{e.local}</b><div className="text-muted-foreground">{endereco}</div><a href={maps} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline"><Navigation className="size-3" />Abrir no mapa</a></div></div>
          <div className="flex items-center gap-2"><Phone className="size-4 shrink-0 text-muted-foreground" /><span>{e.contato_nome} · {e.contato_telefone}{e.contato_email ? ` · ${e.contato_email}` : ""}</span></div>
          <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
            <div className="rounded-md bg-muted/50 p-2"><div className="text-muted-foreground">Entrega (abastecimento)</div><b>{dmy(e.data_entrega)}</b>{e.janela_entrega ? ` · ${e.janela_entrega}` : ""}</div>
            <div className="rounded-md bg-muted/50 p-2"><div className="text-muted-foreground">Retirada do equipamento</div><b>{dmy(e.data_retirada)}</b>{e.janela_retirada ? ` · ${e.janela_retirada}` : ""}</div>
          </div>
          {e.instrucoes_acesso && <p className="text-xs"><span className="text-muted-foreground">Acesso:</span> {e.instrucoes_acesso}</p>}
        </div>
        <div className="rounded-lg border p-3 text-sm">
          <div className="text-[11px] uppercase text-muted-foreground">Rota prevista (saindo da fábrica)</div>
          {e.km_previsto != null ? <>
            <div className="mt-1 text-2xl font-bold tabular-nums">{km(e.km_previsto)}</div>
            <div className="text-xs text-muted-foreground">{km(e.km_ida)} ida + {km(e.km_volta)} volta, × 2 viagens{e.duracao_min ? ` · ~${e.duracao_min} min por viagem` : ""}</div>
            <div className="mt-2 text-xs">Estimado: <b>{brl(e.valor_estimado)}</b>{e.valor_km ? ` (R$ ${Number(e.valor_km).toLocaleString("pt-BR")}/km)` : ""}</div>
            {realizado > 0 && <div className="text-xs">Lançado pelo prestador: <b>{brl(realizado)}</b></div>}
          </> : <p className="mt-1 text-xs text-amber-700">{e.rota_erro ?? "Rota ainda não calculada."}</p>}
        </div>
      </div>
      <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">Corrida do prestador</th><th className="p-2">Data</th><th className="p-2">Situação</th><th className="p-2 text-right">Km</th><th className="p-2">Lançamento</th></tr></thead>
        <tbody>{its.map((it) => { const l = lancDe(it.id); return <tr key={it.id} className="border-b">
          <td className="p-2">{ETAPA_ROT[it.ativ_etapa] ?? it.ativ_etapa} · ida e volta</td><td className="p-2 text-xs">{dmy(it.data)}</td>
          <td className="p-2"><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${ITIN_ROT[it.status]?.c ?? ""}`}>{ITIN_ROT[it.status]?.t ?? it.status}</span>{it.motivo_cancelamento ? <span className="ml-1 text-[11px] text-muted-foreground">{it.motivo_cancelamento}</span> : null}</td>
          <td className="p-2 text-right tabular-nums">{km(it.km_total)}</td>
          <td className="p-2 text-xs">{l ? `${LANC_ROT[l.status] ?? l.status} · ${brl(l.valor)}` : it.status === "finalizado" ? "—" : "Gerado ao finalizar a corrida"}</td></tr>; })}
          {!its.length && <tr><td colSpan={5} className="p-3 text-center text-xs text-muted-foreground">As corridas aparecem aqui depois que o evento é salvo com o local de entrega.</td></tr>}</tbody></table></div>
      <p className="mt-2 text-[11px] text-muted-foreground">As duas corridas ficam no portal do prestador. Ao finalizar cada uma, o km apurado vira lançamento de quilometragem para aprovação em Controle Logístico › Ordens.</p>
    </Secao>
  );
}
