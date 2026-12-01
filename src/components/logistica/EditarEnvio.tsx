// Edição de um envio do histórico (Detalhe dos envios): cliente, pedido, natureza, CC, endereço de entrega, custos e observação.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { geocodificarEnvios } from "@/lib/geo-envios.functions";

const CAMPOS_NUM = ["valor_pedido", "kg", "km", "frete", "isopor", "gelox", "seguro", "cobrado"] as const;
const CAMPOS_TXT = ["pedido", "cliente", "operacao", "cc", "uf", "cidade", "cep", "origem_destino", "observacao"] as const;

/** Endereço de entrega: em "origem > destino", o trecho após o último ">". */
export function destinoDe(e: any): string {
  const od = String(e?.origem_destino ?? "");
  const d = od.includes(">") ? od.slice(od.lastIndexOf(">") + 1).trim() : od.trim();
  return [d, [e?.cidade, e?.uf].filter(Boolean).join("/"), e?.cep ? `CEP ${e.cep}` : null].filter(Boolean).join(" · ");
}

export function EditarEnvio({ envio, onFechar, onSalvo, modais = [] }: { envio: any | null; onFechar: () => void; onSalvo: () => void; modais?: string[] }) {
  const [v, setV] = useState<Record<string, any>>({}); const [salvando, setSalvando] = useState(false);
  useEffect(() => { if (envio) setV({ ...envio }); }, [envio]);
  if (!envio) return null;
  const campo = (k: string, rot: string, extra: any = {}) => <label className="text-[11px] font-semibold text-muted-foreground">{rot}<Input className="mt-0.5 h-8 text-sm" value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...extra} /></label>;
  async function salvar() {
    const novo = !envio.chave;
    if (novo && (!v.data || !String(v.modal ?? "").trim())) return toast.error("Informe a data e o modal/transportadora do frete.");
    const dados: Record<string, any> = { data: v.data, natureza: v.natureza ?? "venda" };
    if (novo) dados.modal = String(v.modal).trim().toUpperCase();
    for (const k of CAMPOS_TXT) dados[k] = String(v[k] ?? "").trim() || null;
    for (const k of CAMPOS_NUM) { const s = String(v[k] ?? "").replace(",", ".").trim(); dados[k] = s === "" ? (["frete", "isopor", "gelox", "seguro", "cobrado"].includes(k) ? 0 : null) : Number(s); if (dados[k] != null && !Number.isFinite(dados[k])) return toast.error(`Valor inválido em ${k}.`); }
    if (dados.uf) dados.uf = String(dados.uf).toUpperCase().slice(0, 2);
    if (dados.cep) dados.cep = String(dados.cep).replace(/\D/g, "").slice(0, 8);
    dados.fora_sp = dados.uf ? dados.uf !== "SP" : envio.fora_sp;
    const mudouEndereco = ["origem_destino", "cidade", "uf", "cep"].some((k) => (dados[k] ?? null) !== (envio[k] ?? null));
    if (mudouEndereco) { dados.lat = null; dados.lng = null; }
    setSalvando(true);
    let chave = envio.chave as string;
    if (novo) { const { data: u } = await supabase.auth.getUser(); chave = `manual:${crypto.randomUUID()}`; dados.chave = chave; dados.fonte = `Lançamento manual · ${u.user?.email ?? ""} · ${new Date().toLocaleDateString("pt-BR")}`; }
    const r = novo ? await (supabase as any).from("log_envios").insert(dados) : await (supabase as any).from("log_envios").update(dados).eq("chave", chave);
    setSalvando(false);
    if (r.error) return toast.error(r.error.message.includes("row-level") ? "Somente a gestão edita o histórico de fretes." : r.error.message);
    if (mudouEndereco && dados.origem_destino) { try { const g = await geocodificarEnvios({ data: { chave, lote: 1 } }); toast.success(g.localizados ? "Envio atualizado e localizado no mapa." : "Envio atualizado; endereço não encontrado no mapa — confira rua, cidade e CEP."); } catch { toast.success("Envio atualizado."); } }
    else toast.success(novo ? "Frete lançado." : "Envio atualizado.");
    onSalvo(); onFechar();
  }
  return (
    <Dialog open={!!envio} onOpenChange={(o) => !o && onFechar()}><DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>{envio.chave ? `Editar envio · ${envio.modal} · ${String(envio.data).split("-").reverse().join("/")}` : "Novo frete realizado (lançamento manual)"}</DialogTitle></DialogHeader>
      <div className="grid gap-2 md:grid-cols-4">
        {campo("data", "Data", { type: "date" })}
        {!envio.chave && <label className="text-[11px] font-semibold text-muted-foreground">Modal / transportadora<Input className="mt-0.5 h-8 text-sm" list="modais-frete" placeholder="ex.: LALAMOVE, RTX, CORREIOS" value={v.modal ?? ""} onChange={(e) => setV({ ...v, modal: e.target.value })} /><datalist id="modais-frete">{modais.map((m) => <option key={m} value={m} />)}</datalist></label>}
        {campo("pedido", "Pedido / NF")}
        {campo("valor_pedido", "Valor do pedido (R$)", { inputMode: "decimal" })}
        <label className="text-[11px] font-semibold text-muted-foreground">Natureza<select className="mt-0.5 h-8 w-full rounded-md border bg-background px-2 text-sm" value={v.natureza ?? "venda"} onChange={(e) => setV({ ...v, natureza: e.target.value })}><option value="venda">Venda</option><option value="compra">Compra</option><option value="interno">Interno</option></select></label>
        <div className="md:col-span-2">{campo("cliente", "Cliente / destinatário")}</div>
        {campo("operacao", "Operação")}
        {campo("cc", "Centro de custo")}
        <div className="md:col-span-4">{campo("origem_destino", "Origem > endereço de entrega (rua, número, complemento)")}</div>
        {campo("cidade", "Cidade")}
        {campo("uf", "UF")}
        {campo("cep", "CEP")}
        {campo("km", "km", { inputMode: "decimal" })}
        {campo("kg", "kg", { inputMode: "decimal" })}
        {campo("frete", "Frete (R$)", { inputMode: "decimal" })}
        {campo("isopor", "Isopor (R$)", { inputMode: "decimal" })}
        {campo("gelox", "Gelox (R$)", { inputMode: "decimal" })}
        {campo("seguro", "Seguro (R$)", { inputMode: "decimal" })}
        {campo("cobrado", "Cobrado do cliente (R$)", { inputMode: "decimal" })}
        <div className="md:col-span-4">{campo("observacao", "Observação")}</div>
      </div>
      <p className="text-[11px] text-muted-foreground">Fonte: {envio.fonte} · chave {envio.chave}</p>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onFechar}>Cancelar</Button><Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button></div>
    </DialogContent></Dialog>
  );
}

/** Botão do Painel: localiza no mapa os envios do período ainda sem coordenada (lotes até concluir). */
export function LocalizarEnvios({ de, ate, onFim }: { de: string; ate: string; onFim: () => void }) {
  const [rodando, setRodando] = useState<string | null>(null);
  async function rodar() {
    let total = 0, ok = 0; setRodando("localizando…");
    try {
      for (let i = 0; i < 20; i++) {
        const r = await geocodificarEnvios({ data: { de, ate, lote: 15, pular: total - ok } }); total += r.processados; ok += r.localizados;
        setRodando(`${ok}/${total} localizados…`);
        if (!r.processados || r.processados < 15) break;
      }
      toast.success(`Mapa de entregas: ${ok} de ${total} envio(s) com CEP e posição no mapa.${total - ok ? " Os demais precisam de endereço mais completo (lápis)." : ""}`, { duration: 8000 }); onFim();
    } catch (e: any) { toast.error(e?.message ?? String(e)); } finally { setRodando(null); }
  }
  return <button type="button" onClick={rodar} disabled={!!rodando} className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60">{rodando ?? "Localizar no mapa"}</button>;
}
