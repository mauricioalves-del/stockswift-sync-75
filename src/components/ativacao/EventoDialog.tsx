// Cadastro / edição do evento de ativação: dados do evento, perfil P/M/G, almoxarifado rotativo e a logística da
// entrega (local por CEP, contato que recebe a equipe e datas de abastecimento e retirada). Ao salvar, calcula a rota
// (ida e volta da fábrica × 2 viagens) e gera os itinerários do prestador.
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Loader2, MapPin, Save, Truck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ALMOX_ATIVACAO, PERFIS, ROT_PERFIL, SLA_DIAS, somaDias, type Perfil } from "@/lib/ativacao";
import { pendenciasLogistica } from "@/lib/ativacao-logistica";
import { calcularRotaEvento } from "@/lib/ativacao-rota.functions";
import { buscarCep, formatarCep, soDigitosCep } from "@/lib/cep";

export type EventoForm = {
  id?: string; nome: string; cliente: string; local: string; data_inicio: string; data_fim: string; perfil: Perfil; almoxarifado: string; responsavel: string; observacao: string;
  entrega_cep: string; entrega_endereco: string; entrega_numero: string; entrega_complemento: string; entrega_bairro: string; entrega_cidade: string; entrega_uf: string;
  contato_nome: string; contato_telefone: string; contato_email: string;
  data_entrega: string; janela_entrega: string; data_retirada: string; janela_retirada: string; instrucoes_acesso: string;
};
const vazio = (): EventoForm => ({
  nome: "", cliente: "", local: "", data_inicio: "", data_fim: "", perfil: "M", almoxarifado: ALMOX_ATIVACAO[0].codigo, responsavel: "", observacao: "",
  entrega_cep: "", entrega_endereco: "", entrega_numero: "", entrega_complemento: "", entrega_bairro: "", entrega_cidade: "", entrega_uf: "",
  contato_nome: "", contato_telefone: "", contato_email: "", data_entrega: "", janela_entrega: "", data_retirada: "", janela_retirada: "", instrucoes_acesso: "",
});
const limpo = (v: unknown) => (v == null ? "" : String(v));
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

export function EventoDialog({ aberto, inicial, travarPerfil, onFechar, onSalvo }: { aberto: boolean; inicial?: Partial<Record<keyof EventoForm, unknown>> | null; travarPerfil?: boolean; onFechar: () => void; onSalvo: (id: string) => void }) {
  const [f, setF] = useState<EventoForm>(vazio());
  const [salvando, setSalvando] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [tentou, setTentou] = useState(false);
  const rota = useServerFn(calcularRotaEvento);
  useEffect(() => {
    if (!aberto) return;
    const base = vazio(); const ini = inicial ?? {};
    for (const k of Object.keys(base) as (keyof EventoForm)[]) if (ini[k] != null) (base as any)[k] = k === "entrega_cep" ? formatarCep(limpo(ini[k])) : limpo(ini[k]);
    if (ini.id) base.id = String(ini.id);
    setF(base); setTentou(false);
  }, [aberto, inicial]);
  const set = <K extends keyof EventoForm>(k: K, v: EventoForm[K]) => setF((x) => ({ ...x, [k]: v }));

  async function mudarCep(v: string) {
    const fmt = formatarCep(v); set("entrega_cep", fmt);
    if (soDigitosCep(fmt).length !== 8) return;
    setBuscandoCep(true);
    const e = await buscarCep(fmt);
    setBuscandoCep(false);
    if (!e) { toast.error("CEP não encontrado. Confira o número ou preencha o endereço manualmente."); return; }
    setF((x) => (soDigitosCep(x.entrega_cep) === e.cep ? { ...x, entrega_endereco: e.endereco || x.entrega_endereco, entrega_bairro: e.bairro || x.entrega_bairro, entrega_cidade: e.cidade, entrega_uf: e.uf } : x));
    if (!e.endereco) toast.message("CEP geral da cidade: informe a rua manualmente.");
  }

  const pend = pendenciasLogistica(f);
  const slaCurto = !!f.data_entrega && f.data_entrega < somaDias(hojeSP(), SLA_DIAS);

  async function salvar() {
    setTentou(true);
    if (!f.nome.trim() || !f.data_inicio || !f.data_fim) { toast.error("Informe o nome e as datas do evento."); return; }
    if (f.data_fim < f.data_inicio) { toast.error("A data final é anterior à inicial."); return; }
    if (pend.length) { toast.error(`Logística da entrega incompleta: ${pend.join(", ")}.`); return; }
    setSalvando(true);
    try {
      const { data, error } = await (supabase as any).rpc("ativ_salvar_evento", { p: { ...f, entrega_cep: soDigitosCep(f.entrega_cep) } });
      if (error) throw error;
      const id = String(data);
      toast.success(f.id ? "Evento atualizado." : "Evento cadastrado.");
      try {
        const r = await rota({ data: { id } });
        toast.success(`Rota de entrega: ${r.km_ida.toLocaleString("pt-BR")} km ida + ${r.km_volta.toLocaleString("pt-BR")} km volta · ${r.km_previsto.toLocaleString("pt-BR")} km previstos (abastecimento e retirada).`);
      } catch (e: any) { toast.warning(`Evento salvo, mas a rota não foi calculada: ${e?.message ?? "erro"}. Use "Recalcular rota" no evento.`); }
      onSalvo(id);
    } catch (e: any) { toast.error(e?.message ?? "Não foi possível salvar o evento"); } finally { setSalvando(false); }
  }
  const erro = (cond: boolean) => (tentou && cond ? "border-red-500" : "");

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>{f.id ? "Editar evento de ativação" : "Novo evento de ativação"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label>Nome do evento *</Label><Input value={f.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Feira Naturaltech 2027" className={erro(!f.nome.trim())} /></div>
          <div><Label>Cliente / parceiro</Label><Input value={f.cliente} onChange={(e) => set("cliente", e.target.value)} /></div>
          <div><Label>Responsável Mágio no evento</Label><Input value={f.responsavel} onChange={(e) => set("responsavel", e.target.value)} /></div>
          <div><Label>Início *</Label><Input type="date" value={f.data_inicio} onChange={(e) => set("data_inicio", e.target.value)} className={erro(!f.data_inicio)} /></div>
          <div><Label>Fim *</Label><Input type="date" min={f.data_inicio || undefined} value={f.data_fim} onChange={(e) => set("data_fim", e.target.value)} className={erro(!f.data_fim)} /></div>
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

          <div className="mt-1 rounded-lg border border-amber-300 bg-amber-50/60 p-3 sm:col-span-2 dark:border-amber-800 dark:bg-amber-950/20">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold"><MapPin className="size-4 text-amber-700" />Local de entrega e contato <span className="text-[11px] font-normal text-muted-foreground">obrigatório · a rota do prestador sai daqui</span></div>
            <div className="grid gap-2 sm:grid-cols-6">
              <div className="sm:col-span-6"><Label>Nome do local (espaço / pavilhão / estande) *</Label><Input value={f.local} onChange={(e) => set("local", e.target.value)} placeholder="Ex.: Expo Center Norte · Pavilhão Branco · estande 120" className={erro(!f.local.trim())} /></div>
              <div className="sm:col-span-2"><Label>CEP *</Label><div className="relative"><Input value={f.entrega_cep} inputMode="numeric" onChange={(e) => void mudarCep(e.target.value)} placeholder="00000-000" className={`font-mono ${erro(soDigitosCep(f.entrega_cep).length !== 8)}`} />{buscandoCep && <Loader2 className="absolute right-2 top-2.5 size-4 animate-spin text-muted-foreground" />}</div></div>
              <div className="sm:col-span-4"><Label>Rua *</Label><Input value={f.entrega_endereco} onChange={(e) => set("entrega_endereco", e.target.value)} className={erro(!f.entrega_endereco.trim())} /></div>
              <div className="sm:col-span-1"><Label>Número *</Label><Input value={f.entrega_numero} onChange={(e) => set("entrega_numero", e.target.value)} className={erro(!f.entrega_numero.trim())} /></div>
              <div className="sm:col-span-2"><Label>Complemento</Label><Input value={f.entrega_complemento} onChange={(e) => set("entrega_complemento", e.target.value)} placeholder="Portão, doca…" /></div>
              <div className="sm:col-span-3"><Label>Bairro</Label><Input value={f.entrega_bairro} onChange={(e) => set("entrega_bairro", e.target.value)} /></div>
              <div className="sm:col-span-4"><Label>Cidade *</Label><Input value={f.entrega_cidade} onChange={(e) => set("entrega_cidade", e.target.value)} className={erro(!f.entrega_cidade.trim())} /></div>
              <div className="sm:col-span-2"><Label>UF *</Label><Input value={f.entrega_uf} maxLength={2} onChange={(e) => set("entrega_uf", e.target.value.toUpperCase())} className={erro(!f.entrega_uf.trim())} /></div>
              <div className="sm:col-span-3"><Label>Contato que recebe a equipe *</Label><Input value={f.contato_nome} onChange={(e) => set("contato_nome", e.target.value)} className={erro(!f.contato_nome.trim())} /></div>
              <div className="sm:col-span-3"><Label>Telefone / WhatsApp *</Label><Input value={f.contato_telefone} inputMode="tel" onChange={(e) => set("contato_telefone", e.target.value)} placeholder="(11) 90000-0000" className={erro(f.contato_telefone.replace(/\D/g, "").length < 10)} /></div>
              <div className="sm:col-span-6"><Label>E-mail do contato</Label><Input value={f.contato_email} type="email" onChange={(e) => set("contato_email", e.target.value)} /></div>
            </div>
          </div>

          <div className="rounded-lg border p-3 sm:col-span-2">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Truck className="size-4" />Entrega e retirada com o prestador</div>
            <div className="grid gap-2 sm:grid-cols-4">
              <div><Label>Entrega (abastecimento) *</Label><Input type="date" max={f.data_inicio || undefined} value={f.data_entrega} onChange={(e) => set("data_entrega", e.target.value)} className={erro(!f.data_entrega)} /></div>
              <div><Label>Janela de entrega</Label><Input value={f.janela_entrega} onChange={(e) => set("janela_entrega", e.target.value)} placeholder="Ex.: 07h–09h" /></div>
              <div><Label>Retirada do equipamento *</Label><Input type="date" min={f.data_fim || undefined} value={f.data_retirada} onChange={(e) => set("data_retirada", e.target.value)} className={erro(!f.data_retirada)} /></div>
              <div><Label>Janela de retirada</Label><Input value={f.janela_retirada} onChange={(e) => set("janela_retirada", e.target.value)} placeholder="Ex.: após 20h" /></div>
              <div className="sm:col-span-4"><Label>Instruções de acesso</Label><Textarea value={f.instrucoes_acesso} onChange={(e) => set("instrucoes_acesso", e.target.value)} className="min-h-14" placeholder="Doca, credenciamento, estacionamento, horário de carga e descarga, restrições do pavilhão…" /></div>
            </div>
            {slaCurto && <p className="mt-2 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle className="size-3.5" />Entrega em menos de {SLA_DIAS} dias: fora do SLA do pedido de abastecimento.</p>}
            <p className="mt-2 text-[11px] text-muted-foreground">A rota sai da fábrica, vai ao local e volta, nas duas viagens (abastecimento e retirada). As corridas aparecem no portal do prestador e o km finalizado vira lançamento para aprovação.</p>
          </div>

          <div className="sm:col-span-2"><Label>Observação</Label><Textarea value={f.observacao} onChange={(e) => set("observacao", e.target.value)} className="min-h-16" /></div>
        </div>
        {tentou && pend.length > 0 && <p className="text-xs text-red-600">Falta: {pend.join(", ")}.</p>}
        <DialogFooter><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button onClick={() => void salvar()} disabled={salvando}>{salvando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}Salvar evento</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
