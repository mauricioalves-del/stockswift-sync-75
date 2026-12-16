import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { embalagemSchema, type Embalagem } from "@/lib/logistica-embalagens";
import { salvarEmbalagem } from "@/lib/logistica-embalagens.functions";
import { brl, inputCls } from "./ui";

type Formulario = { id?: string; nome: string; tipo: Embalagem["tipo"]; capacidade_kg: string; custo: string; ativo: boolean };
export function EmbalagensTermicas({ itens }: { itens: Embalagem[] }) {
  const [form, setForm] = useState<Formulario | null>(null);
  const [erro, setErro] = useState("");
  const qc = useQueryClient();
  const salvar = useServerFn(salvarEmbalagem);
  const mutation = useMutation({ mutationFn: (data: Embalagem) => salvar({ data }), onSuccess: async () => {
    await qc.invalidateQueries({ queryKey: ["tms-cad"] });
    await qc.invalidateQueries({ queryKey: ["logistica"] });
    toast.success(form?.id ? "Embalagem atualizada" : "Embalagem cadastrada"); setForm(null);
  }, onError: (e: Error) => setErro(e.message) });
  const abrir = (item?: Embalagem) => { setErro(""); setForm(item ? { ...item, capacidade_kg: item.capacidade_kg == null ? "" : String(item.capacidade_kg), custo: String(item.custo) } : { nome: "", tipo: "isopor", capacidade_kg: "", custo: "", ativo: true }); };
  return <>
    <div className="mb-3 flex justify-end"><Button size="sm" onClick={() => abrir()}><Plus className="size-4" />Adicionar produto</Button></div>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted text-xs"><tr>{["Embalagem", "Tipo", "Capacidade", "Custo", "Status", "Ações"].map(h => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead><tbody>
      {itens.map(e => <tr key={e.id} className="border-t"><td className="px-2 py-2">{e.nome}</td><td className="px-2 py-2">{e.tipo}</td><td className="px-2 py-2">{e.capacidade_kg == null ? "—" : `${e.capacidade_kg} kg`}</td><td className="px-2 py-2">{brl(e.custo)}</td><td className="px-2 py-2">{e.ativo ? "Ativo" : "Inativo"}</td><td className="px-2 py-2"><Button size="sm" variant="outline" aria-label={`Editar ${e.nome}`} onClick={() => abrir(e)}><Pencil className="size-4" />Editar</Button></td></tr>)}
    </tbody></table></div>
    <Dialog open={!!form} onOpenChange={open => { if (!open && !mutation.isPending) setForm(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{form?.id ? "Editar embalagem térmica" : "Adicionar embalagem térmica"}</DialogTitle><DialogDescription>Cadastre nome, tipo, capacidade e custo do produto utilizado nas cotações.</DialogDescription></DialogHeader>
      {form && <form className="space-y-4" onSubmit={e => { e.preventDefault(); const resultado = embalagemSchema.safeParse(form); if (!resultado.success) { setErro(resultado.error.issues[0]?.message ?? "Verifique os campos."); return; } setErro(""); mutation.mutate(resultado.data); }}>
        <label className="block text-sm">Nome da embalagem<input className={inputCls} maxLength={120} required value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} /></label>
        <label className="block text-sm">Tipo de embalagem<select className={inputCls} value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value as Embalagem["tipo"] })}>{["isopor", "gelox", "caixa", "outro"].map(t => <option key={t} value={t}>{t}</option>)}</select></label>
        <div className="grid grid-cols-2 gap-3"><label className="block text-sm">Capacidade (kg)<input className={inputCls} inputMode="decimal" value={form.capacidade_kg} onChange={e => setForm({ ...form, capacidade_kg: e.target.value })} /><span className="text-xs text-muted-foreground">Opcional</span></label>
        <label className="block text-sm">Custo (R$)<input className={inputCls} inputMode="decimal" required value={form.custo} onChange={e => setForm({ ...form, custo: e.target.value })} /></label></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.ativo} onChange={e => setForm({ ...form, ativo: e.target.checked })} />Produto ativo</label>
        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={mutation.isPending} onClick={() => setForm(null)}>Cancelar</Button><Button disabled={mutation.isPending} type="submit">{mutation.isPending ? "Salvando…" : "Salvar embalagem"}</Button></div>
      </form>}
    </DialogContent></Dialog>
  </>;
}
