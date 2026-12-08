// Pilar Ativação · Eventos e pedidos: painel dos eventos de ativação no padrão dos painéis (cabeçalho escuro, blocos A, B, C).
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Loader2, PartyPopper, Search, Tags } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Secao } from "@/components/abast-dash/comum";
import { EventoDialog } from "@/components/ativacao/EventoDialog";
import { useAtivPapeis } from "@/components/ativacao/papeis";
import { ALMOX_ATIVACAO, STATUS_EVENTO, STATUS_PEDIDO, dmy, rotAlmox, situacaoSla, somaDias } from "@/lib/ativacao";

const sb = supabase as any;
export const Route = createFileRoute("/_authenticated/ativacao/")({
  component: EventosAtivacao,
  head: () => ({ meta: [{ title: "Eventos de Ativação" }, { name: "description", content: "Abastecimento dos eventos de ativação por perfil P, M e G: pedidos, aprovação, separação e conferências." }] }),
});

const hojeBrt = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

function EventosAtivacao() {
  const nav = useNavigate(); const qc = useQueryClient();
  const papeis = useAtivPapeis().data;
  const [novo, setNovo] = useState(false);
  const [filtro, setFiltro] = useState<"ativos" | string>("ativos");
  const [almox, setAlmox] = useState("todos");
  const [busca, setBusca] = useState("");
  const q = useQuery({
    queryKey: ["ativ-eventos"],
    queryFn: async () => {
      const [ev, pe, cf] = await Promise.all([
        sb.from("ativ_eventos").select("*").order("data_inicio", { ascending: false }).limit(1000),
        sb.from("ativ_pedidos").select("id, numero, evento_id, status, prazo_entrega, enviado_em, requisicao_numero").neq("status", "CANCELADO").limit(1000),
        sb.from("ativ_conferencias").select("evento_id, tipo").limit(2000),
      ]);
      if (ev.error) throw ev.error;
      const ped = new Map<string, any>((pe.data ?? []).map((p: any) => [p.evento_id, p]));
      const conf = new Map<string, Set<string>>(); for (const c of cf.data ?? []) { const s = conf.get(c.evento_id) ?? new Set<string>(); s.add(c.tipo); conf.set(c.evento_id, s); }
      return (ev.data ?? []).map((e: any) => ({ ...e, pedido: ped.get(e.id) ?? null, conf: conf.get(e.id) ?? new Set<string>() }));
    },
  });
  const hoje = hojeBrt();
  const eventos = q.data ?? [];
  const k = useMemo(() => {
    const ativos = eventos.filter((e: any) => !["ENCERRADO", "CANCELADO"].includes(e.status));
    return {
      proximos: ativos.filter((e: any) => e.data_inicio >= hoje && e.data_inicio <= somaDias(hoje, 7)).length,
      semPedido: ativos.filter((e: any) => !e.pedido && e.status === "PLANEJADO").length,
      comercial: eventos.filter((e: any) => e.pedido?.status === "AGUARD_COMERCIAL").length,
      separacao: eventos.filter((e: any) => ["APROVADO", "EM_SEPARACAO", "SEPARADO"].includes(e.pedido?.status)).length,
      atrasados: eventos.filter((e: any) => e.pedido && !["ENVIADO", "RECEBIDO"].includes(e.pedido.status) && hoje > e.pedido.prazo_entrega).length,
      recebimento: eventos.filter((e: any) => e.pedido?.status === "ENVIADO").length,
      posEvento: eventos.filter((e: any) => e.status === "RECEBIDO" && e.data_fim < hoje).length,
    };
  }, [eventos, hoje]);
  const lista = eventos.filter((e: any) => (filtro === "ativos" ? !["ENCERRADO", "CANCELADO"].includes(e.status) : filtro === "todos" || e.status === filtro)
    && (almox === "todos" || e.almoxarifado === almox)
    && (!busca.trim() || `${e.numero} ${e.nome} ${e.cliente ?? ""} ${e.local ?? ""}`.toLowerCase().includes(busca.trim().toLowerCase())));

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-slate-900 px-5 py-4 text-white">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-bold"><PartyPopper className="size-5" /> Eventos de Ativação <span className="ml-2 text-sm font-normal text-slate-300">Abastecimento por perfil P · M · G · SLA de entrega 3 dias</span></h1>
          <p className="mt-1 text-xs text-slate-300">Pedido pelo perfil do evento menos o saldo do almox rotativo → aprovação comercial → separação na tela Requisições → expedição → conferência do recebimento → checklist pós-evento.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/ativacao/perfis" className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold text-white hover:bg-slate-800"><Tags className="size-3.5" />Perfis de abastecimento</Link>
          {papeis?.cadastrar && <button type="button" onClick={() => setNovo(true)} className="flex h-8 items-center gap-1 rounded-md bg-white px-3 text-xs font-semibold text-slate-900 hover:bg-slate-100"><CalendarPlus className="size-3.5" />Novo evento</button>}
        </div>
      </div>

      <Secao letra="A" titulo="Filtros">
        <div className="flex flex-wrap items-center gap-2">
          {[["ativos", "Em andamento"], ["PLANEJADO", "Planejados"], ["ABASTECIMENTO", "Em abastecimento"], ["RECEBIDO", "Recebidos"], ["ENCERRADO", "Encerrados"], ["CANCELADO", "Cancelados"], ["todos", "Todos"]].map(([v, t]) =>
            <button key={v} type="button" onClick={() => setFiltro(v)} className={`h-9 rounded-md border px-3 text-xs font-semibold ${filtro === v ? "bg-slate-900 text-white" : "bg-background hover:bg-muted"}`}>{t}</button>)}
          <select value={almox} onChange={(e) => setAlmox(e.target.value)} className="h-9 rounded-md border bg-background px-3 text-xs">
            <option value="todos">Todos os almoxarifados</option>{ALMOX_ATIVACAO.map((a) => <option key={a.codigo} value={a.codigo}>{a.rot} · {a.codigo}</option>)}
          </select>
          <div className="relative ml-auto"><Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Evento, cliente ou local" className="h-9 w-64 rounded-md border bg-background pl-8 pr-3 text-sm" /></div>
        </div>
      </Secao>

      <Secao letra="B" titulo="Indicadores">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <Kpi t="Eventos em 7 dias" v={k.proximos} s="começam até a próxima semana" cor="border-l-slate-700" />
          <Kpi t="Sem pedido" v={k.semPedido} s="eventos planejados sem abastecimento" cor={k.semPedido ? "border-l-amber-500" : "border-l-emerald-500"} />
          <Kpi t="Aguardando comercial" v={k.comercial} s="pedidos para aprovar" cor="border-l-violet-500" />
          <Kpi t="Em separação" v={k.separacao} s="aprovados, separando ou separados" cor="border-l-sky-500" />
          <Kpi t="Fora do SLA" v={k.atrasados} s="prazo de 3 dias vencido sem expedição" cor={k.atrasados ? "border-l-red-500" : "border-l-emerald-500"} vc={k.atrasados ? "text-red-600" : ""} />
          <Kpi t="Recebimento a conferir" v={k.recebimento} s="expedidos sem conferência no evento" cor={k.recebimento ? "border-l-amber-500" : "border-l-emerald-500"} />
          <Kpi t="Pós-evento pendente" v={k.posEvento} s="eventos terminados sem checklist" cor={k.posEvento ? "border-l-amber-500" : "border-l-emerald-500"} />
        </div>
      </Secao>

      <Secao letra="C" titulo={`Eventos (${lista.length})`}>
        {q.isLoading ? <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Carregando eventos…</div>
          : q.isError ? <div className="p-4 text-sm text-destructive">{String((q.error as Error)?.message ?? q.error)}</div>
          : !lista.length ? <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhum evento neste filtro.{papeis?.cadastrar && <> <button type="button" className="font-semibold text-primary underline" onClick={() => setNovo(true)}>Cadastrar evento</button></>}</div>
          : <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b text-left text-[11px] uppercase text-muted-foreground"><th className="p-2">Nº</th><th className="p-2">Evento</th><th className="p-2">Período</th><th className="p-2">Perfil</th><th className="p-2">Almoxarifado</th><th className="p-2">Situação</th><th className="p-2">Pedido</th><th className="p-2">SLA</th><th className="p-2">Próximo passo</th></tr></thead>
            <tbody>{lista.map((e: any) => {
              const sla = e.pedido ? situacaoSla(e.pedido, e.data_inicio, hoje) : null;
              return <tr key={e.id} className="cursor-pointer border-b hover:bg-muted/50" onClick={() => nav({ to: "/ativacao/evento/$id", params: { id: e.id } })}>
                <td className="p-2 font-mono text-xs">{e.numero}</td>
                <td className="p-2"><div className="font-semibold">{e.nome}</div><div className="text-xs text-muted-foreground">{[e.cliente, e.local].filter(Boolean).join(" · ") || "—"}</div></td>
                <td className="whitespace-nowrap p-2 text-xs">{dmy(e.data_inicio)}{e.data_fim !== e.data_inicio ? ` a ${dmy(e.data_fim)}` : ""}</td>
                <td className="p-2"><span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">{e.perfil}</span></td>
                <td className="p-2 text-xs">{rotAlmox(e.almoxarifado)}</td>
                <td className="p-2"><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_EVENTO[e.status]?.cls}`}>{STATUS_EVENTO[e.status]?.rot ?? e.status}</span></td>
                <td className="p-2 text-xs">{e.pedido ? <><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${STATUS_PEDIDO[e.pedido.status]?.cls}`}>{STATUS_PEDIDO[e.pedido.status]?.rot}</span><div className="mt-0.5 text-muted-foreground">nº {e.pedido.numero}{e.pedido.requisicao_numero ? ` · ${e.pedido.requisicao_numero}` : ""}</div></> : "—"}</td>
                <td className={`p-2 text-xs ${sla?.cls ?? ""}`}>{sla?.t ?? "—"}</td>
                <td className="p-2 text-xs font-medium">{proximoPasso(e, hoje)}</td>
              </tr>;
            })}</tbody></table></div>}
      </Secao>

      <EventoDialog aberto={novo} onFechar={() => setNovo(false)} onSalvo={(id) => { setNovo(false); void qc.invalidateQueries({ queryKey: ["ativ-eventos"] }); nav({ to: "/ativacao/evento/$id", params: { id } }); }} />
    </div>
  );
}

function proximoPasso(e: any, hoje: string) {
  if (e.status === "CANCELADO") return "—";
  if (e.status === "ENCERRADO") return "Concluído";
  const p = e.pedido;
  if (!p) return "Criar pedido do perfil";
  switch (p.status) {
    case "ABERTO": return "Revisar itens e enviar para aprovação";
    case "AGUARD_COMERCIAL": return "Aprovação do comercial";
    case "APROVADO": case "EM_SEPARACAO": return "Separar a requisição";
    case "SEPARADO": return "Expedir para o evento";
    case "ENVIADO": return "Conferir o recebimento";
    case "RECEBIDO": return e.data_fim < hoje ? "Checklist pós-evento" : "Evento em andamento";
    default: return "—";
  }
}
function Kpi({ t, v, s, cor, vc = "" }: { t: string; v: number; s: string; cor: string; vc?: string }) {
  return <div className={`rounded-xl border border-l-4 bg-card p-3 shadow-sm ${cor}`}><div className="text-[11px] font-semibold uppercase text-muted-foreground">{t}</div><div className={`mt-1 text-2xl font-bold tabular-nums ${vc}`}>{v}</div><div className="mt-1 text-[11px] text-muted-foreground">{s}</div></div>;
}
