// Trend do Slack com o resultado do inventário: botão no cabeçalho (gestão) que cria a thread com a visão executiva,
// as divergências e a mensagem de aprovação; e o histórico das Trends já enviadas com o status da aprovação.
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageSquareShare, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { enviarTrendInventario } from "@/lib/inventario-slack.functions";
import { brl, pct } from "@/lib/inventario-slack";
import { dataHora, sb } from "./comum";

export type TrendInv = {
  id: string; numero: number; canal: string; link: string | null; status: "PENDENTE" | "APROVADO" | "REPROVADO"; erro: string | null;
  resumo: any; responsaveis: string[]; decidido_por: string | null; decidido_em: string | null; comentario: string | null; created_at: string; observacao: string | null;
};
export const COR_STATUS: Record<string, string> = {
  PENDENTE: "bg-amber-100 text-amber-800", APROVADO: "bg-emerald-100 text-emerald-800", REPROVADO: "bg-red-100 text-red-800",
};
export const ROTULO_STATUS: Record<string, string> = { PENDENTE: "Aguardando aprovação", APROVADO: "Ajuste aprovado", REPROVADO: "Ajuste reprovado" };

export function TrendSlackBotao({ inv }: { inv: { id: string; numero: number; titulo: string; status: string } }) {
  const [aberto, setAberto] = useState(false);
  const trends = useQuery({ queryKey: ["inv-trends", inv.id], queryFn: async () => {
    const r = await sb.from("inv_slack_trends").select("*").eq("inventario_id", inv.id).order("created_at", { ascending: false });
    if (r.error) throw r.error; return (r.data ?? []) as TrendInv[]; } });
  const ultima = trends.data?.find((t) => !t.erro);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setAberto(true)} title="Cria uma Trend no Slack com o resultado do inventário e o pedido de aprovação do ajuste">
        <MessageSquareShare className="size-4" />Trend no Slack
        {ultima && <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${COR_STATUS[ultima.status]}`}>#{ultima.numero}</span>}
      </Button>
      {aberto && <TrendSlackDialog inv={inv} trends={trends.data ?? []} onFechar={() => setAberto(false)} />}
    </>
  );
}

function TrendSlackDialog({ inv, trends, onFechar }: { inv: { id: string; numero: number; titulo: string; status: string }; trends: TrendInv[]; onFechar: () => void }) {
  const qc = useQueryClient();
  const enviar = useServerFn(enviarTrendInventario);
  const [canal, setCanal] = useState(""); const [obs, setObs] = useState(""); const [resp, setResp] = useState<string[]>([]); const [busca, setBusca] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cad = useQuery({ queryKey: ["inv-trend-cadastro"], queryFn: async () => {
    const [u, c1, c2] = await Promise.all([
      sb.from("profiles").select("id, nome, email").eq("aprovado", true).order("nome"),
      sb.from("app_config").select("valor").eq("chave", "slack_canal_inventario").maybeSingle(),
      sb.from("app_config").select("valor").eq("chave", "slack_canal_shelf").maybeSingle(),
    ]);
    if (u.error) throw u.error;
    const v = (x: any) => (typeof x?.data?.valor === "string" ? x.data.valor.trim() : "");
    return { usuarios: (u.data ?? []) as { id: string; nome: string | null; email: string | null }[], canal: v(c1) || v(c2) };
  } });
  useEffect(() => { if (cad.data && !canal) setCanal(cad.data.canal); }, [cad.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const nome = (id: string) => { const u = cad.data?.usuarios.find((x) => x.id === id); return u?.nome || u?.email || "usuário"; };
  const lista = useMemo(() => { const t = busca.trim().toLowerCase(); return (cad.data?.usuarios ?? []).filter((u) => !t || `${u.nome ?? ""} ${u.email ?? ""}`.toLowerCase().includes(t)).slice(0, 60); }, [cad.data, busca]);
  const pendente = trends.find((t) => t.status === "PENDENTE" && !t.erro);

  async function confirmar() {
    if (!canal.trim()) return toast.error("Informe o canal do Slack (ex.: #inventario ou o ID do canal).");
    if (!resp.length && !confirm("Nenhum responsável escolhido: qualquer pessoa da gestão poderá aprovar ou reprovar o ajuste. Continuar?")) return;
    if (pendente && !confirm(`A Trend #${pendente.numero} deste inventário ainda está aguardando aprovação. Criar uma nova Trend mesmo assim?`)) return;
    setEnviando(true);
    try {
      const r = await enviar({ data: { inventarioId: inv.id, canal: canal.trim(), responsaveis: resp, observacao: obs.trim() || undefined, origem: window.location.origin } });
      toast.success(`Trend #${r.numero} criada no Slack · ${r.divergentes} SKU(s) divergente(s).`, r.link ? { action: { label: "Abrir no Slack", onClick: () => window.open(r.link!, "_blank") } } : undefined);
      qc.invalidateQueries({ queryKey: ["inv-trends", inv.id] }); onFechar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao enviar ao Slack."); qc.invalidateQueries({ queryKey: ["inv-trends", inv.id] });
    } finally { setEnviando(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !enviando && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Trend no Slack · Inventário #{inv.numero}</DialogTitle>
          <DialogDescription>Cria uma thread com a visão executiva (acuracidade item a item, ponderada por quantidade e por valor, valor divergente), a lista de divergências por SKU e os botões para o responsável aprovar ou reprovar o ajuste.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-muted-foreground">Canal do Slack
            <Input className="mt-1" value={canal} onChange={(e) => setCanal(e.target.value)} placeholder="#inventario ou ID do canal (C0123…)" />
            <span className="mt-1 block font-normal">O app do Slack precisa estar no canal. O último canal usado fica como padrão.</span>
          </label>
          <div>
            <div className="text-xs font-semibold text-muted-foreground">Responsável(is) pela aprovação do ajuste</div>
            {resp.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{resp.map((id) => <button key={id} type="button" className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold" onClick={() => setResp(resp.filter((x) => x !== id))} title="Remover">{nome(id)} ×</button>)}</div>}
            <div className="relative mt-1"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar usuário" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            <div className="mt-1 max-h-40 overflow-y-auto rounded-md border">
              {cad.isLoading ? <p className="p-2 text-xs text-muted-foreground">Carregando…</p> : lista.map((u) => (
                <label key={u.id} className="flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 text-sm last:border-b-0 hover:bg-muted/50">
                  <input type="checkbox" checked={resp.includes(u.id)} disabled={!resp.includes(u.id) && resp.length >= 10} onChange={(e) => setResp(e.target.checked ? [...resp, u.id] : resp.filter((x) => x !== u.id))} />
                  <span className="font-medium">{u.nome || u.email}</span>{u.nome && u.email && <span className="text-xs text-muted-foreground">{u.email}</span>}
                </label>))}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">São mencionados na Trend pelo e-mail do cadastro e só eles podem aprovar ou reprovar. Sem responsável, qualquer pessoa da gestão decide.</p>
          </div>
          <label className="block text-xs font-semibold text-muted-foreground">Observação (opcional)
            <Textarea className="mt-1" rows={2} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Contexto para quem vai aprovar" />
          </label>
          {trends.length > 0 && <HistoricoTrends trends={trends} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={enviando}>Cancelar</Button>
          <Button onClick={() => void confirmar()} disabled={enviando}>{enviando ? "Enviando ao Slack…" : "Criar Trend no Slack"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HistoricoTrends({ trends }: { trends: TrendInv[] }) {
  return (
    <div className="rounded-md border">
      <div className="border-b bg-muted/50 px-2 py-1 text-xs font-semibold">Trends já enviadas deste inventário</div>
      <div className="divide-y text-xs">{trends.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
          {t.link ? <a className="font-semibold underline" href={t.link} target="_blank" rel="noreferrer">Trend #{t.numero}</a> : <b>Trend #{t.numero}</b>}
          <span className="text-muted-foreground">{dataHora(t.created_at)} · {t.canal}</span>
          {t.erro ? <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-800" title={t.erro}>falhou no envio</span>
            : <span className={`rounded px-1.5 py-0.5 font-semibold ${COR_STATUS[t.status]}`}>{ROTULO_STATUS[t.status]}</span>}
          {t.resumo?.item != null && <span className="text-muted-foreground">item a item {pct(t.resumo.item)} · IAP {pct(t.resumo.iap)} · divergente {brl(Number(t.resumo.valorDivergente ?? 0))}</span>}
          {t.comentario && <span className="w-full text-muted-foreground">“{t.comentario}”</span>}
        </div>))}</div>
    </div>
  );
}
