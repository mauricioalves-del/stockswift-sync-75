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
import { enviarTrendInventario, listarCanaisSlack } from "@/lib/inventario-slack.functions";
import { brl, pct } from "@/lib/inventario-slack";
import { dataHora, sb } from "./comum";

export type TrendInv = {
  id: string; numero: number; canal: string; link: string | null; status: "PENDENTE" | "APROVADO" | "REPROVADO"; erro: string | null;
  resumo: any; responsaveis: string[]; inv_slack_trend_assinaturas?: { decisao: string | null }[]; decidido_por: string | null; decidido_em: string | null; comentario: string | null; created_at: string; observacao: string | null;
};
export const COR_STATUS: Record<string, string> = {
  PENDENTE: "bg-amber-100 text-amber-800", APROVADO: "bg-emerald-100 text-emerald-800", REPROVADO: "bg-red-100 text-red-800",
};
export const PAPEIS_FLUXO: Record<string, string> = {
  Diretor_Operacoes: "Diretor de Operações", Coordenador_Financeiro: "Coordenador Financeiro",
  Responsavel_Departamento: "Responsável pelo Departamento", Adicional: "Participante adicional",
};
type Assinante = { userId: string; papel: string; origem: string | null };
export const ROTULO_STATUS: Record<string, string> = { PENDENTE: "Aguardando aprovação", APROVADO: "Ajuste aprovado", REPROVADO: "Ajuste reprovado" };

export function TrendSlackBotao({ inv }: { inv: { id: string; numero: number; titulo: string; status: string } }) {
  const [aberto, setAberto] = useState(false);
  const trends = useQuery({ queryKey: ["inv-trends", inv.id], queryFn: async () => {
    const r = await sb.from("inv_slack_trends").select("*, inv_slack_trend_assinaturas(decisao)").eq("inventario_id", inv.id).order("created_at", { ascending: false });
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
  const listar = useServerFn(listarCanaisSlack);
  const canaisQ = useQuery({ queryKey: ["slack-canais"], staleTime: 5 * 60_000, retry: false, queryFn: async () => (await listar()).canais });
  const [buscaCanal, setBuscaCanal] = useState("");
  const [canal, setCanal] = useState(""); const [obs, setObs] = useState(""); const [fluxo, setFluxo] = useState<Assinante[]>([]); const [fluxoIni, setFluxoIni] = useState(false); const [busca, setBusca] = useState("");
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
  // responsáveis pelas assinaturas do almoxarifado (mesma regra dos fechamentos do Atlas)
  const padraoQ = useQuery({ queryKey: ["inv-formalizacao-padrao", inv.id], queryFn: async () => {
    const r = await sb.rpc("inv_responsaveis_formalizacao", { p_inv: inv.id }); if (r.error) throw r.error;
    return (r.data ?? []) as { papel: string; papel_nome: string; user_id: string | null; nome: string | null; origem: string | null }[]; } });
  useEffect(() => { if (padraoQ.data && !fluxoIni) { setFluxo(padraoQ.data.filter((x) => x.user_id).map((x) => ({ userId: x.user_id!, papel: x.papel, origem: x.origem }))); setFluxoIni(true); } }, [padraoQ.data, fluxoIni]);
  const papeisSemResp = (padraoQ.data ?? []).filter((x) => !x.user_id).map((x) => x.papel_nome);
  const nome = (id: string) => { const u = cad.data?.usuarios.find((x) => x.id === id); return u?.nome || u?.email || "usuário"; };
  const lista = useMemo(() => { const t = busca.trim().toLowerCase(); return (cad.data?.usuarios ?? []).filter((u) => !t || `${u.nome ?? ""} ${u.email ?? ""}`.toLowerCase().includes(t)).slice(0, 60); }, [cad.data, busca]);
  const pendente = trends.find((t) => t.status === "PENDENTE" && !t.erro);

  async function confirmar() {
    if (!canal.trim()) return toast.error("Escolha o canal do Slack.");
    if (/^https?:\/\//i.test(canal.trim()) || canal.includes("hooks.slack.com")) return toast.error("Esse é um link de webhook: aqui vai o canal do Slack. Escolha o canal na lista.");
    if (!fluxo.length) return toast.error("Inclua ao menos um responsável no fluxo de formalização.");
    if (papeisSemResp.some((p) => !fluxo.some((f) => PAPEIS_FLUXO[f.papel] === p)) && !confirm(`Sem responsável cadastrado para: ${papeisSemResp.join(", ")}. Enviar mesmo assim?`)) return;
    if (pendente && !confirm(`A Trend #${pendente.numero} deste inventário ainda está aguardando aprovação. Criar uma nova Trend mesmo assim?`)) return;
    setEnviando(true);
    try {
      const r = await enviar({ data: { inventarioId: inv.id, canal: canal.trim(), assinantes: fluxo.map((f) => ({ userId: f.userId, papel: f.papel as any, origem: f.origem ?? undefined })), observacao: obs.trim() || undefined, origem: window.location.origin } });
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
          <div>
            <div className="text-xs font-semibold text-muted-foreground">Canal do Slack</div>
            {canaisQ.data ? (() => {
              const atual = canaisQ.data.find((c) => c.id === canal || c.nome === canal.replace(/^#/, ""));
              const t = buscaCanal.trim().toLowerCase().replace(/^#/, "");
              const lista = canaisQ.data.filter((c) => !t || c.nome.toLowerCase().includes(t)).slice(0, 80);
              return <>
                <div className="mt-1 rounded-md border bg-muted/40 px-3 py-2 text-sm">{atual ? <><b>#{atual.nome}</b>{atual.privado && " 🔒"}{!atual.membro && <span className="ml-2 text-xs font-semibold text-amber-600">o app não está neste canal: convide-o antes de enviar</span>}</> : canal ? <span>{canal} <span className="text-xs text-muted-foreground">(fora da lista)</span></span> : <span className="text-muted-foreground">Escolha um canal abaixo</span>}</div>
                <div className="relative mt-1"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar canal" value={buscaCanal} onChange={(e) => setBuscaCanal(e.target.value)} /></div>
                <div className="mt-1 max-h-36 overflow-y-auto rounded-md border">{lista.length ? lista.map((c) => (
                  <button key={c.id} type="button" onClick={() => setCanal(c.id)} className={`flex w-full items-center gap-2 border-b px-2 py-1.5 text-left text-sm last:border-b-0 hover:bg-muted/50 ${atual?.id === c.id ? "bg-primary/10 font-semibold" : ""}`}>
                    <span>#{c.nome}{c.privado && " 🔒"}</span>{!c.membro && <span className="ml-auto text-[11px] text-muted-foreground">app fora do canal</span>}
                  </button>)) : <p className="p-2 text-xs text-muted-foreground">Nenhum canal encontrado.</p>}</div>
                <span className="mt-1 block text-[11px] text-muted-foreground">Canais em que o app já está aparecem primeiro. O último canal usado fica como padrão.</span>
              </>;
            })() : <>
              <Input className="mt-1" value={canal} onChange={(e) => setCanal(e.target.value)} placeholder="Nome do canal (ex.: inventario) ou ID (C0123…)" />
              <span className="mt-1 block text-[11px] text-muted-foreground">{canaisQ.isLoading ? "Carregando os canais do Slack…" : "Não foi possível listar os canais: digite o nome ou o ID do canal (não o link de webhook)."} O app do Slack precisa estar no canal.</span>
            </>}
          </div>
          <div>
            <div className="text-xs font-semibold text-muted-foreground">Fluxo de formalização (quem aprova o ajuste)</div>
            <div className="mt-1 divide-y rounded-md border">
              {padraoQ.isLoading ? <p className="p-2 text-xs text-muted-foreground">Carregando os responsáveis pelas assinaturas…</p>
                : fluxo.length ? fluxo.map((f, i) => (
                  <div key={`${f.userId}|${f.papel}`} className="flex items-center gap-2 px-2 py-1.5 text-sm">
                    <span className="min-w-0 flex-1"><b>{nome(f.userId)}</b> <span className="text-xs text-muted-foreground">· {PAPEIS_FLUXO[f.papel]}{f.origem ? ` · ${f.origem}` : ""}</span></span>
                    <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => setFluxo(fluxo.filter((_, j) => j !== i))}>remover</button>
                  </div>)) : <p className="p-2 text-xs text-muted-foreground">Ninguém no fluxo ainda.</p>}
            </div>
            {papeisSemResp.length > 0 && <p className="mt-1 text-[11px] font-semibold text-amber-600">Sem responsável cadastrado para {papeisSemResp.join(", ")} neste almoxarifado (cadastro em Atlas › Responsáveis pelas assinaturas). Inclua alguém abaixo se precisar.</p>}
            <div className="mt-2 text-[11px] font-semibold text-muted-foreground">Adicionar pessoa ao fluxo</div>
            <div className="relative mt-1"><Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input className="pl-8" placeholder="Buscar usuário" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            {busca.trim() && <div className="mt-1 max-h-36 overflow-y-auto rounded-md border">
              {lista.filter((u) => !fluxo.some((f) => f.userId === u.id && f.papel === "Adicional")).map((u) => (
                <button key={u.id} type="button" disabled={fluxo.length >= 15} className="flex w-full items-center gap-2 border-b px-2 py-1.5 text-left text-sm last:border-b-0 hover:bg-muted/50"
                  onClick={() => { setFluxo([...fluxo, { userId: u.id, papel: "Adicional", origem: "Incluído no fluxo" }]); setBusca(""); }}>
                  <span className="font-medium">+ {u.nome || u.email}</span>{u.nome && u.email && <span className="text-xs text-muted-foreground">{u.email}</span>}
                </button>))}
            </div>}
            <p className="mt-1 text-[11px] text-muted-foreground">Os responsáveis vêm do cadastro de assinaturas (almoxarifado → todos os almoxarifados → perfil). Cada pessoa é mencionada na Trend, recebe uma tarefa no sino e aprova ou reprova; o ajuste fica aprovado quando todos aprovam e reprovado na primeira reprovação.</p>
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
          <span className="text-muted-foreground">{dataHora(t.created_at)}{/^https?:/.test(t.canal) ? "" : ` · ${t.canal}`}</span>
          {t.erro ? <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold text-red-800" title={t.erro}>falhou no envio</span>
            : <span className={`rounded px-1.5 py-0.5 font-semibold ${COR_STATUS[t.status]}`}>{ROTULO_STATUS[t.status]}{t.inv_slack_trend_assinaturas?.length ? ` · ${t.inv_slack_trend_assinaturas.filter((a) => a.decisao === "APROVADO").length}/${t.inv_slack_trend_assinaturas.length}` : ""}</span>}
          {t.resumo?.item != null && <span className="text-muted-foreground">item a item {pct(t.resumo.item)} · IAP {pct(t.resumo.iap)} · divergente {brl(Number(t.resumo.valorDivergente ?? 0))}</span>}
          {t.comentario && <span className="w-full text-muted-foreground">“{t.comentario}”</span>}
        </div>))}</div>
    </div>
  );
}
