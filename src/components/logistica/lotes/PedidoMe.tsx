// Pedido no Melhor Envio pela cotação em lote: remetente (Mágio) e documento fiscal, dados do destinatário por
// entrega e situação do pedido (carrinho → etiqueta paga/gerada → postada → entregue).
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, Loader2, Save, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Campo, brl, inputCls, sb } from "@/components/logistica/ui";
import { CAMPOS_REMETENTE, ROT_STATUS_ME, lerRemetente, type Remetente } from "@/lib/pedido-me";
import { lerRemetenteMe, remetenteDaContaMe, salvarRemetenteMe } from "@/lib/pedido-me.functions";

export function useRemetente() {
  const ler = useServerFn(lerRemetenteMe);
  return useQuery({ queryKey: ["log-remetente-me"], queryFn: () => ler(), staleTime: 60_000 });
}

export function RemetentePainel({ pendencias }: { pendencias: number }) {
  const q = useRemetente(); const salvar = useServerFn(salvarRemetenteMe); const daConta = useServerFn(remetenteDaContaMe);
  const [aberto, setAberto] = useState(false); const [f, setF] = useState<Remetente | null>(null); const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (q.data?.remetente && !f) setF(q.data.remetente); }, [q.data]);
  const r = q.data?.remetente; const completo = !!r && r.cnpj.replace(/\D/g, "").length === 14 && !!r.telefone && !!r.email;
  if (!f) return null;
  async function gravar() { setOcupado(true); try { const v = await salvar({ data: f as any }); setF(v); await q.refetch(); toast.success("Remetente salvo."); } catch (e: any) { toast.error(e?.message ?? "Não consegui salvar."); } finally { setOcupado(false); } }
  async function preencher() { setOcupado(true); try { setF(await daConta()); toast.success("Dados da conta do Melhor Envio carregados — confira e salve."); } catch (e: any) { toast.error(e?.message ?? "Não consegui ler a conta."); } finally { setOcupado(false); } }
  return <div className="rounded-lg border p-3">
    <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full flex-wrap items-center gap-2 text-left text-sm">
      {aberto ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<b>Pedido no Melhor Envio · remetente e documento fiscal</b>
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${completo ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{completo ? "remetente completo" : "complete CNPJ, telefone e e-mail do remetente"}</span>
      <span className="text-xs text-muted-foreground">{r?.documento_fiscal === "NFE" ? "NF-e (chave por entrega)" : "declaração de conteúdo"}{q.data?.saldo != null ? ` · saldo Melhor Envio ${brl(q.data.saldo)}` : ""}{pendencias ? ` · ${pendencias} entrega(s) com dados faltando` : ""}</span>
    </button>
    {aberto && <div className="mt-2 space-y-2">
      <div className="grid gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {CAMPOS_REMETENTE.map(([k, t]) => <Campo key={k} l={t} className={k === "nome" || k === "endereco" ? "sm:col-span-2" : ""}><input className={inputCls} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Campo>)}
        <Campo l="Documento fiscal" className="sm:col-span-2"><select className={inputCls} value={f.documento_fiscal} onChange={(e) => setF({ ...f, documento_fiscal: e.target.value as any })}><option value="DECLARACAO">Declaração de conteúdo (sem nota)</option><option value="NFE">NF-e — chave de 44 dígitos por entrega</option></select></Campo>
      </div>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={ocupado} onClick={() => void preencher()}><Wand2 className="size-4" />Preencher com a conta do Melhor Envio</Button>
        <Button size="sm" disabled={ocupado} onClick={() => void gravar()}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar remetente</Button></div>
      <p className="text-[11px] text-muted-foreground">O pedido entra no carrinho do Melhor Envio com o serviço escolhido na entrega (SEDEX por padrão), as medidas do item com isopor/Gelo-X e o valor da mercadoria no seguro. Comprar as etiquetas usa o saldo da conta do Melhor Envio. Correios: um pedido por volume.</p>
    </div>}
  </div>;
}

const CAMPOS_DEST: [string, string, string?][] = [
  ["cliente", "Nome do destinatário", "sm:col-span-2"], ["documento", "CPF/CNPJ"], ["telefone", "Telefone"], ["email", "E-mail", "sm:col-span-2"],
  ["pedido", "Pedido / NF"], ["nf_chave", "Chave da NF-e (44 dígitos)", "sm:col-span-4"],
];
/** Edita os dados do destinatário para o pedido (nome, CPF/CNPJ, contato, NF). O endereço é editado em "Editar". */
export function DestinatarioDialog({ item, onClose, onSalvo }: { item: any | null; onClose: () => void; onSalvo: (recotar: boolean) => void }) {
  const [f, setF] = useState<Record<string, string>>({}); const [ocupado, setOcupado] = useState(false);
  useEffect(() => { if (item) setF(Object.fromEntries(CAMPOS_DEST.map(([k]) => [k, String(item[k] ?? "")]))); }, [item]);
  if (!item) return null;
  const travado = (item.me_pedidos ?? []).some((p: any) => p.status !== "CANCELADA");
  async function salvar() {
    setOcupado(true);
    try {
      const upd: Record<string, unknown> = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
      upd.me_erro = null;
      const r = await sb.from("log_lote_itens").update(upd).eq("id", item.id);
      if (r.error) throw r.error;
      toast.success("Destinatário salvo.");
      onSalvo(false);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui salvar."); } finally { setOcupado(false); }
  }
  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="max-w-3xl">
      <DialogHeader><DialogTitle>Destinatário · linha {item.linha}</DialogTitle></DialogHeader>
      {travado && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">Esta entrega já tem pedido no Melhor Envio. Para mudar o destinatário, remova do carrinho antes (pedido não pago).</p>}
      <div className="grid gap-2 sm:grid-cols-4">{CAMPOS_DEST.map(([k, t, cls]) => <Campo key={k} l={t} className={cls ?? ""}><input className={inputCls} disabled={travado} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Campo>)}</div>
      <DialogFooter><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button disabled={ocupado || travado} onClick={() => void salvar()}>{ocupado ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

const COR_STATUS: Record<string, string> = { CARRINHO: "bg-sky-100 text-sky-800", PAGA: "bg-violet-100 text-violet-800", GERADA: "bg-emerald-100 text-emerald-800", POSTADA: "bg-emerald-200 text-emerald-900", ENTREGUE: "bg-emerald-600 text-white", CANCELADA: "bg-slate-200 text-slate-700", NAO_ENTREGUE: "bg-red-100 text-red-800" };
export function StatusPedidoMe({ it }: { it: any }) {
  const ps: any[] = Array.isArray(it.me_pedidos) ? it.me_pedidos : [];
  if (!it.me_status) return it.me_erro ? <span className="text-[10px] text-red-700">{it.me_erro}</span> : <span className="text-muted-foreground">—</span>;
  return <div className="text-[10px] leading-tight">
    <span className={`inline-block rounded-full px-2 py-0.5 font-semibold ${COR_STATUS[it.me_status] ?? "bg-muted"}`}>{ROT_STATUS_ME[it.me_status] ?? it.me_status}{ps.length > 1 ? ` · ${ps.length} vol` : ""}</span>
    {ps.some((p) => p.protocolo) && <div className="mt-0.5 text-muted-foreground">{ps.map((p) => p.protocolo).filter(Boolean).join(", ")}</div>}
    {it.me_rastreio && <div className="font-mono">{it.me_rastreio}</div>}
    {it.me_erro && <div className="text-amber-700">{it.me_erro}</div>}
  </div>;
}

export { lerRemetente };
