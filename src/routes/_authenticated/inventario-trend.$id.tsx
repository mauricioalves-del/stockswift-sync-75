// Aprovação do ajuste do inventário a partir da Trend do Slack: os botões da thread abrem esta página,
// o responsável confere a visão executiva e confirma com o login dele; a decisão volta para a Trend.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { decidirTrendInventario } from "@/lib/inventario-slack.functions";
import { brl, pct } from "@/lib/inventario-slack";
import { dataHora, num, sb } from "@/components/inventario-geral/comum";
import { COR_STATUS, ROTULO_STATUS, type TrendInv } from "@/components/inventario-geral/TrendSlack";

export const Route = createFileRoute("/_authenticated/inventario-trend/$id")({
  component: Pagina,
  head: () => ({ meta: [{ title: "Aprovação do ajuste de inventário" }] }),
});

function Pagina() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const decidir = useServerFn(decidirTrendInventario);
  const acaoUrl = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("acao") : null;
  const [escolha, setEscolha] = useState<"APROVADO" | "REPROVADO" | null>(acaoUrl === "aprovar" ? "APROVADO" : acaoUrl === "reprovar" ? "REPROVADO" : null);
  const [comentario, setComentario] = useState(""); const [salvando, setSalvando] = useState(false);
  const q = useQuery({ queryKey: ["inv-trend", id], queryFn: async () => {
    const t = await sb.from("inv_slack_trends").select("*").eq("id", id).maybeSingle(); if (t.error) throw t.error; if (!t.data) return null;
    const tr = t.data as TrendInv & { inventario_id: string };
    const [inv, me, ps] = await Promise.all([
      sb.from("inv_inventarios").select("id, numero, titulo, almoxarifado, status").eq("id", tr.inventario_id).maybeSingle(),
      sb.auth.getUser(),
      sb.from("profiles").select("id, nome, email").in("id", [...(tr.responsaveis ?? []), ...(tr.decidido_por ? [tr.decidido_por] : [])]),
    ]);
    const nomes = new Map<string, string>((ps.data ?? []).map((p: any) => [p.id, p.nome || p.email || "usuário"]));
    return { t: tr, inv: inv.data as any, uid: me.data.user?.id as string, nomes };
  } });

  if (q.isLoading) return <p className="p-8 text-center text-sm text-muted-foreground">Carregando…</p>;
  if (q.error || !q.data) return <p className="p-8 text-center text-sm text-muted-foreground">Trend não encontrada.</p>;
  const { t, inv, uid, nomes } = q.data; const r = t.resumo ?? {};
  const souResponsavel = !t.responsaveis?.length || t.responsaveis.includes(uid);
  const divs: any[] = (r.divergencias ?? []).slice(0, 30);

  async function confirmar() {
    if (!escolha) return;
    if (escolha === "REPROVADO" && !comentario.trim()) return toast.error("Informe o motivo da reprovação.");
    setSalvando(true);
    try {
      const res = await decidir({ data: { trendId: t.id, decisao: escolha, comentario: comentario.trim() || undefined } });
      toast.success(`Ajuste ${escolha === "APROVADO" ? "aprovado" : "reprovado"}${res.slackOk ? " · resposta enviada na Trend do Slack" : " (não foi possível responder no Slack)"}.`);
      qc.invalidateQueries({ queryKey: ["inv-trend", id] }); qc.invalidateQueries({ queryKey: ["inv-trends", t.inventario_id] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao registrar a decisão."); } finally { setSalvando(false); }
  }

  const kpi = (titulo: string, valor: string, sub?: string) => (
    <div className="rounded-xl border bg-card p-3"><div className="text-[11px] font-semibold uppercase text-muted-foreground">{titulo}</div><div className="mt-1 text-xl font-bold tabular-nums">{valor}</div>{sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}</div>);
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      {inv && <Link to="/inventario-geral/$id" params={{ id: inv.id }} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline"><ArrowLeft className="size-3" />Inventário #{inv.numero}</Link>}
      <div className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold">Trend #{t.numero} · Aprovação do ajuste</h1><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COR_STATUS[t.status]}`}>{ROTULO_STATUS[t.status]}</span></div>
        <p className="mt-1 text-sm text-muted-foreground">{inv ? `Inventário #${inv.numero} · ${inv.titulo} · ${inv.almoxarifado}` : ""} · enviada em {dataHora(t.created_at)}{t.link && <> · <a className="underline" href={t.link} target="_blank" rel="noreferrer">abrir no Slack</a></>}</p>
        {t.observacao && <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm">{t.observacao}</p>}
        {t.responsaveis?.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Responsável(is): {t.responsaveis.map((x) => nomes.get(x) ?? "usuário").join(", ")}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {kpi("Acuracidade item a item", pct(r.item ?? null), `${(r.skusAvaliados ?? 0) - (r.divergentes ?? 0)} de ${r.skusAvaliados ?? 0} SKUs`)}
        {kpi("Ponderada por quantidade", pct(r.iaq ?? null), "IAQ")}
        {kpi("Ponderada por valor", pct(r.iap ?? null), "IAP")}
        {kpi("Valor divergente ponderado", brl(Number(r.valorDivergente ?? 0)), `${pct(r.pctValor ?? null)} de ${brl(Number(r.valorSistema ?? 0))}`)}
        {kpi("Faltas", brl(Number(r.falta ?? 0)))}
        {kpi("Sobras", brl(Number(r.sobra ?? 0)))}
        {kpi("Impacto líquido", brl(Number(r.liquido ?? 0)))}
        {kpi("SKUs divergentes", String(r.divergentes ?? 0), `${r.lotes ?? 0} lotes na lista`)}
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <div className="border-b px-3 py-2 text-sm font-semibold">Principais divergências por SKU {r.divergencias?.length > divs.length ? `(${divs.length} de ${r.divergencias.length}; a lista completa está na Trend)` : ""}</div>
        {divs.length ? <table className="w-full text-xs"><thead className="bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">SKU</th><th className="p-2">Produto</th><th className="p-2 text-right">Sistema</th><th className="p-2 text-right">Final</th><th className="p-2 text-right">Dif.</th><th className="p-2 text-right">Valor</th></tr></thead>
          <tbody>{divs.map((d) => <tr key={d.sku} className="border-t"><td className="p-2 font-mono">{d.sku}</td><td className="p-2">{d.descricao}</td><td className="p-2 text-right tabular-nums">{num(d.sistema)}</td><td className="p-2 text-right tabular-nums">{num(d.final)}</td><td className={`p-2 text-right font-semibold tabular-nums ${d.dif < 0 ? "text-red-600" : "text-emerald-600"}`}>{d.dif > 0 ? "+" : ""}{num(d.dif)}</td><td className="p-2 text-right tabular-nums">{d.valor == null ? "sem custo" : brl(d.valor)}</td></tr>)}</tbody></table>
          : <p className="p-4 text-center text-sm text-muted-foreground">Nenhuma divergência.</p>}
      </div>
      {t.status !== "PENDENTE" ? (
        <div className={`rounded-xl border p-4 text-sm ${COR_STATUS[t.status]}`}><b>{ROTULO_STATUS[t.status]}</b> por {nomes.get(t.decidido_por ?? "") ?? "usuário"} em {t.decidido_em ? dataHora(t.decidido_em) : "—"}{t.comentario && <div className="mt-1">“{t.comentario}”</div>}</div>
      ) : t.erro ? (
        <p className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">Esta Trend falhou no envio ao Slack e não pode ser decidida. Crie uma nova pelo inventário.</p>
      ) : !souResponsavel ? (
        <p className="rounded-xl border bg-muted p-4 text-sm">Só o(s) responsável(is) indicado(s) na Trend pode(m) aprovar ou reprovar este ajuste.</p>
      ) : (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="text-sm font-semibold">Sua decisão sobre o ajuste</div>
          <div className="flex flex-wrap gap-2">
            <Button variant={escolha === "APROVADO" ? "default" : "outline"} className={escolha === "APROVADO" ? "bg-emerald-600 hover:bg-emerald-700" : ""} onClick={() => setEscolha("APROVADO")}><Check className="size-4" />Aprovar ajuste</Button>
            <Button variant={escolha === "REPROVADO" ? "default" : "outline"} className={escolha === "REPROVADO" ? "bg-red-600 hover:bg-red-700" : ""} onClick={() => setEscolha("REPROVADO")}><X className="size-4" />Reprovar ajuste</Button>
          </div>
          {escolha && <>
            <Textarea rows={3} maxLength={500} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder={escolha === "REPROVADO" ? "Motivo da reprovação (obrigatório)" : "Comentário (opcional)"} />
            <Button disabled={salvando} onClick={() => void confirmar()}>{salvando ? "Registrando…" : `Confirmar ${escolha === "APROVADO" ? "aprovação" : "reprovação"}`}</Button>
          </>}
        </div>
      )}
    </div>
  );
}
