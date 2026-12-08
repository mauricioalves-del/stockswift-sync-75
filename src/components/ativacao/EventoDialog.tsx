// Cadastro / edição do evento de ativação (dados, perfil P/M/G e almoxarifado rotativo).
import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ALMOX_ATIVACAO, PERFIS, ROT_PERFIL, type Perfil } from "@/lib/ativacao";

export type EventoForm = { id?: string; nome: string; cliente: string; local: string; data_inicio: string; data_fim: string; perfil: Perfil; almoxarifado: string; responsavel: string; observacao: string };
const vazio = (): EventoForm => ({ nome: "", cliente: "", local: "", data_inicio: "", data_fim: "", perfil: "M", almoxarifado: ALMOX_ATIVACAO[0].codigo, responsavel: "", observacao: "" });

export function EventoDialog({ aberto, inicial, travarPerfil, onFechar, onSalvo }: { aberto: boolean; inicial?: Partial<EventoForm> | null; travarPerfil?: boolean; onFechar: () => void; onSalvo: (id: string) => void }) {
  const [f, setF] = useState<EventoForm>(vazio());
  const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (aberto) setF({ ...vazio(), ...(inicial ?? {}) } as EventoForm); }, [aberto, inicial]);
  const set = <K extends keyof EventoForm>(k: K, v: EventoForm[K]) => setF((x) => ({ ...x, [k]: v }));
  async function salvar() {
    if (!f.nome.trim() || !f.data_inicio || !f.data_fim) { toast.error("Informe o nome e as datas do evento."); return; }
    if (f.data_fim < f.data_inicio) { toast.error("A data final é anterior à inicial."); return; }
    setSalvando(true);
    try {
      const { data, error } = await (supabase as any).rpc("ativ_salvar_evento", { p: f });
      if (error) throw error;
      toast.success(f.id ? "Evento atualizado." : "Evento cadastrado."); onSalvo(String(data));
    } catch (e: any) { toast.error(e?.message ?? "Não foi possível salvar o evento"); } finally { setSalvando(false); }
  }
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{f.id ? "Editar evento de ativação" : "Novo evento de ativação"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>Nome do evento *</Label><Input value={f.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Feira Naturaltech 2027" /></div>
          <div><Label>Cliente / parceiro</Label><Input value={f.cliente} onChange={(e) => set("cliente", e.target.value)} /></div>
          <div><Label>Local</Label><Input value={f.local} onChange={(e) => set("local", e.target.value)} placeholder="Cidade, espaço" /></div>
          <div><Label>Início *</Label><Input type="date" value={f.data_inicio} onChange={(e) => set("data_inicio", e.target.value)} /></div>
          <div><Label>Fim *</Label><Input type="date" min={f.data_inicio || undefined} value={f.data_fim} onChange={(e) => set("data_fim", e.target.value)} /></div>
          <div className="sm:col-span-2">
            <Label>Perfil do evento</Label>
            <div className="mt-1 grid grid-cols-3 gap-2">{PERFIS.map((p) => (
              <button key={p} type="button" disabled={travarPerfil} onClick={() => set("perfil", p)} className={`rounded-lg border p-2 text-left text-xs disabled:opacity-60 ${f.perfil === p ? "border-slate-900 bg-slate-900 text-white" : "hover:bg-muted"}`}>
                <div className="text-lg font-bold">{p}</div>{ROT_PERFIL[p].split("· ")[1]}</button>))}</div>
          </div>
          <div className="sm:col-span-2">
            <Label>Almoxarifado rotativo</Label>
            <div className="mt-1 grid grid-cols-2 gap-2">{ALMOX_ATIVACAO.map((a) => (
              <button key={a.codigo} type="button" disabled={travarPerfil} onClick={() => set("almoxarifado", a.codigo)} className={`rounded-lg border p-2 text-left text-xs disabled:opacity-60 ${f.almoxarifado === a.codigo ? "border-slate-900 bg-slate-900 text-white" : "hover:bg-muted"}`}>
                <div className="font-semibold">{a.rot}</div><div className="font-mono opacity-80">{a.codigo}</div></button>))}</div>
            {travarPerfil && <p className="mt-1 text-[11px] text-muted-foreground">Perfil e almoxarifado ficam travados depois que o pedido sai do rascunho.</p>}
          </div>
          <div><Label>Responsável no evento</Label><Input value={f.responsavel} onChange={(e) => set("responsavel", e.target.value)} /></div>
          <div className="sm:col-span-2"><Label>Observação</Label><Textarea value={f.observacao} onChange={(e) => set("observacao", e.target.value)} className="min-h-16" /></div>
        </div>
        <DialogFooter><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando}>{salvando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar evento</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
