// Inventário auditado: etapas por SKU, painel ao vivo do Administrador e finalização com justificativa.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Radio, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ETAPAS, ROTULO_EVENTO, etapasPorSku, type Etapa } from "@/lib/inventario-auditado";
import { dataHora, nomeUsuario, sb, type Usuario } from "./comum";

export function EtapaBadge({ etapa }: { etapa: string }) {
  const e = ETAPAS[etapa as Etapa]; if (!e) return null;
  return <span title={e.descricao} className={`ml-1 inline-block rounded px-1 text-[10px] font-semibold ${e.classe}`}>{e.curto}</span>;
}

export function FluxoAuditado({ inv, itens, eventos, aoVivo, usuarios, duplas }: { inv: any; itens: any[]; eventos: any[]; aoVivo: boolean; usuarios: Map<string, Usuario>; duplas: Map<string, string> }) {
  const cont = useMemo(() => etapasPorSku(itens), [itens]);
  const total = Object.values(cont).reduce((a, b) => a + b, 0);
  const ordem: Etapa[] = ["PENDENTE_CONTAGEM", "CONFORME", "AGUARDANDO_RECONTAGEM", "DIVERGENCIA_CONFIRMADA", "AGUARDANDO_TERCEIRA", "RESOLVIDO_TERCEIRA", "FINAL_FORCADO"];
  const resolvidos = (cont.CONFORME ?? 0) + (cont.DIVERGENCIA_CONFIRMADA ?? 0) + (cont.RESOLVIDO_TERCEIRA ?? 0) + (cont.FINAL_FORCADO ?? 0);
  const desc = (e: any) => {
    const d = e.detalhe ?? {}; const p: string[] = [];
    if (d.lote != null) p.push(`lote ${d.lote || "—"}`);
    if (d.c1 != null) p.push(`1ª ${d.c1}`); if (d.c2 != null) p.push(`2ª ${d.c2}`);
    if (d.de !== undefined && d.para !== undefined && !String(e.evento).startsWith("RECONTAGEM_REDIST")) p.push(`${d.de ?? "—"} → ${d.para ?? "—"}`);
    if (d.dupla || d.para) { const n = duplas.get(d.dupla ?? d.para); if (n) p.push(`→ ${n}`); }
    if (d.justificativa) p.push(`“${d.justificativa}”`);
    return p.join(" · ");
  };
  return (
    <Card><CardContent className="space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-2"><ShieldCheck className="size-4 text-emerald-700" /><b className="text-sm">Fluxo auditado por SKU</b>
        <span className="text-xs text-muted-foreground">{resolvidos}/{total} SKU(s) com resultado definido</span>
        {!inv.fluxo_auditado && <span className="rounded bg-muted px-2 py-0.5 text-[11px]">histórico padronizado (regra anterior)</span>}
        {aoVivo && <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/30 dark:text-red-300"><Radio className="size-3 animate-pulse" />Ao vivo · atualiza a cada 5 s</span>}
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-muted">{ordem.map((e) => cont[e] ? <div key={e} className={ETAPAS[e].barra} style={{ width: `${(cont[e]! / Math.max(1, total)) * 100}%` }} title={`${ETAPAS[e].nome}: ${cont[e]}`} /> : null)}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{ordem.map((e) => (
        <div key={e} className="rounded-lg border p-2" title={ETAPAS[e].descricao}><div className="truncate text-[10px] font-semibold uppercase text-muted-foreground">{ETAPAS[e].nome}</div><div className="text-lg font-bold tabular-nums">{cont[e] ?? 0}</div></div>))}</div>
      {eventos.length > 0 && <details className="rounded-lg border p-2" open={aoVivo}>
        <summary className="cursor-pointer text-xs font-semibold">Trilha de auditoria (últimos {eventos.length} eventos)</summary>
        <ul className="mt-2 max-h-56 space-y-1 overflow-auto text-xs">{eventos.map((e) => (
          <li key={e.id} className="flex flex-wrap gap-x-2 border-b pb-1 last:border-0"><span className="tabular-nums text-muted-foreground">{dataHora(e.em)}</span><b>{ROTULO_EVENTO[e.evento] ?? e.evento}</b>{e.codigo_produto && <span className="font-mono">{e.codigo_produto}</span>}<span className="text-muted-foreground">{desc(e)}</span>{e.usuario && <span className="ml-auto text-muted-foreground">{nomeUsuario(usuarios.get(e.usuario))}</span>}</li>))}</ul>
      </details>}
    </CardContent></Card>
  );
}

/** Finalização (só Administrador): mostra o que está pendente e exige justificativa para fechar com pendência. */
export function FinalizarDialog({ inv, aberto, onFechar, onFinalizado }: { inv: any; aberto: boolean; onFechar: () => void; onFinalizado: () => void }) {
  const q = useQuery({ queryKey: ["inv-resumo-fluxo", inv.id, aberto], enabled: aberto, queryFn: async () => { const r = await sb.rpc("inv_resumo_fluxo", { p_inv: inv.id }); if (r.error) throw r.error; return r.data as { skus: number; etapas: Record<string, number> } | null; } });
  const ciclica = !!inv.so_grupos_duplas;
  const [just, setJust] = useState(""); const [obsCic, setObsCic] = useState<string>(inv.observacao ?? ""); const [enviando, setEnviando] = useState(false);
  const et = q.data?.etapas ?? {};
  const pend = inv.fluxo_auditado ? Object.entries(et).filter(([k]) => !["CONFORME", "DIVERGENCIA_CONFIRMADA", "RESOLVIDO_TERCEIRA", "FINAL_FORCADO"].includes(k)).reduce((a, [, n]) => a + Number(n), 0) : 0;
  async function finalizar() {
    if (ciclica && obsCic.trim().length < 10) return toast.error("Escreva a observação da contagem cíclica (mín. 10 caracteres): justificativa da contagem e dos ajustes realizados.");
    const justFinal = just.trim() || (ciclica ? obsCic.trim() : "");
    if (pend > 0 && justFinal.length < 10) return toast.error("Escreva a justificativa (mín. 10 caracteres) para finalizar com pendências.");
    setEnviando(true);
    if (ciclica) { const o = await sb.from("inv_inventarios").update({ observacao: obsCic.trim() }).eq("id", inv.id); if (o.error) { setEnviando(false); return toast.error(o.error.message); } }
    const r = await sb.rpc("inv_finalizar", { p_inv: inv.id, p_forcar: pend > 0, p_justificativa: justFinal || null });
    setEnviando(false);
    if (r.error) return toast.error(r.error.message);
    toast.success(ciclica ? (pend > 0 ? `Contagem cíclica finalizada; ${r.data} SKU(s) com final forçado. Sem fechamento oficial.` : "Contagem cíclica finalizada. Sem fechamento oficial (lista de conferência).") : pend > 0 ? `Inventário finalizado; ${r.data} SKU(s) com final forçado e justificado.` : "Inventário finalizado.");
    onFinalizado();
  }
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent><DialogHeader><DialogTitle>{ciclica ? `Finalizar contagem cíclica #${inv.numero}` : `Finalizar inventário #${inv.numero}`}</DialogTitle><DialogDescription>{ciclica ? "Contagem cíclica de grupo: é uma lista de conferência, não o inventário oficial. Ao finalizar, NÃO é gerado fechamento oficial nem assinaturas no Atlas." : "Somente o Administrador finaliza. Em seguida o fechamento oficial é gerado para as assinaturas no Atlas."}</DialogDescription></DialogHeader>
        {q.isLoading ? <p className="text-sm text-muted-foreground">Conferindo o fluxo…</p> : <div className="space-y-3 text-sm">
          <ul className="grid grid-cols-2 gap-1 text-xs">{Object.entries(et).map(([k, n]) => <li key={k} className="flex justify-between rounded bg-muted px-2 py-1"><span>{ETAPAS[k as Etapa]?.nome ?? k}</span><b className="tabular-nums">{n}</b></li>)}</ul>
          {pend > 0 ? <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{pend} SKU(s) ainda sem resultado auditado (recontagem ou 3ª contagem pendente). Ao finalizar, o final desses SKUs será a última contagem disponível (3ª → 2ª → 1ª), marcado como <b>final forçado</b> com a sua justificativa na trilha de auditoria.</p>
            : <p className="rounded-md bg-emerald-50 p-2 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">Todos os SKUs têm resultado auditado.</p>}
          {ciclica && <label className="block text-xs font-semibold">Observação da contagem cíclica *<Textarea className="mt-1" rows={4} value={obsCic} onChange={(e) => setObsCic(e.target.value)} placeholder="Justificativa da contagem e dos ajustes realizados (ex.: conferência cíclica de Produto Acabado; diferenças do lote X ajustadas por erro de apontamento)" /></label>}
          {pend > 0 && <label className="block text-xs font-semibold">{ciclica ? "Justificativa dos SKUs pendentes (opcional: usa a observação acima)" : "Justificativa"}<Textarea className="mt-1" rows={3} value={just} onChange={(e) => setJust(e.target.value)} placeholder="Ex.: SKUs não localizados após 3 buscas; ajuste aprovado pela controladoria" /></label>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button onClick={finalizar} disabled={enviando}>{enviando ? "Finalizando…" : ciclica ? "Finalizar contagem cíclica" : pend > 0 ? "Finalizar com justificativa" : "Finalizar e gerar fechamento"}</Button></div>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
