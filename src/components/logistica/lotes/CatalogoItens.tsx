// Editor do catálogo de itens do lote: cada item (kit, caixa…) tem valor da mercadoria, peso, volumes e medidas próprios,
// e pode ir em caixa de isopor com Gelo-X (embalagem térmica: mais peso e cubagem na cotação).
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CAMPOS_ITEM, CAMPOS_TERMICO, novoItem, type CampoItem, type ItemCatalogo, type Termico } from "@/lib/cotacao-lote";

export type ItemEdit = Omit<ItemCatalogo, CampoItem> & Record<CampoItem, string>;
export const paraEdicao = (cat: ItemCatalogo[]): ItemEdit[] => cat.map((c) => ({ ...c, ...Object.fromEntries(CAMPOS_ITEM.map(([k]) => [k, String(c[k]).replace(".", ",")])) }) as unknown as ItemEdit);
export const daEdicao = (ed: ItemEdit[]): ItemCatalogo[] => ed.map((e) => {
  const out: any = { id: e.id, nome: e.nome.trim() || "Item", isopor: e.isopor ? 1 : 0, gelox: Math.max(0, Math.round(Number(String(e.gelox ?? 0).replace(",", ".")) || 0)) };
  for (const [k] of CAMPOS_ITEM) { const n = Number(String(e[k] ?? "").replace(",", ".")); out[k] = Number.isFinite(n) && n > 0 ? n : 1; }
  return out as ItemCatalogo;
});

export function CatalogoItens({ itens, onChange, uso }: { itens: ItemEdit[]; onChange: (v: ItemEdit[]) => void; uso?: Record<string, number> }) {
  const cell = "h-8 w-full rounded-md border bg-background px-1.5 text-sm";
  const set = (i: number, k: string, v: string) => onChange(itens.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return <div className="overflow-x-auto rounded-lg border">
    <table className="w-full min-w-[760px] text-sm">
      <thead className="bg-muted"><tr className="text-left text-[10px] uppercase text-muted-foreground"><th className="p-1.5">Item</th>{CAMPOS_ITEM.map(([k, t]) => <th key={k} className="p-1.5">{t}</th>)}<th className="p-1.5" title="Vai em caixa de isopor">Isopor</th><th className="p-1.5" title="Unidades de Gelo-X por volume">Gelo-X/vol.</th><th className="p-1.5 text-right">Entregas</th><th /></tr></thead>
      <tbody>{itens.map((it, i) => <tr key={it.id} className="border-t">
        <td className="p-1.5"><input className={cell} value={it.nome} onChange={(e) => set(i, "nome", e.target.value)} /></td>
        {CAMPOS_ITEM.map(([k]) => <td key={k} className="w-28 p-1.5"><input className={cell} inputMode="decimal" value={it[k]} onChange={(e) => set(i, k, e.target.value)} /></td>)}
        <td className="p-1.5 text-center"><input type="checkbox" className="size-4" checked={!!it.isopor} onChange={(e) => onChange(itens.map((x, j) => (j === i ? { ...x, isopor: e.target.checked ? 1 : 0 } : x)))} /></td>
        <td className="w-20 p-1.5"><input className={cell} inputMode="numeric" value={String(it.gelox ?? 0)} onChange={(e) => onChange(itens.map((x, j) => (j === i ? { ...x, gelox: Number(e.target.value.replace(/\D/g, "")) || 0 } : x)))} /></td>
        <td className="p-1.5 text-right text-xs tabular-nums text-muted-foreground">{uso?.[it.id] ?? 0}</td>
        <td className="p-1.5"><button type="button" title="Remover item" disabled={itens.length < 2} onClick={() => onChange(itens.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-red-600 disabled:opacity-30"><Trash2 className="size-4" /></button></td>
      </tr>)}</tbody>
    </table>
    <div className="border-t p-1.5"><Button type="button" size="sm" variant="ghost" onClick={() => { const n = novoItem(`Item ${itens.length + 1}`, {}, itens.map((x) => x.id)); onChange([...itens, ...paraEdicao([n])]); }}><Plus className="size-4" />Adicionar item</Button>
      <span className="ml-2 text-[11px] text-muted-foreground">Entregas de um item removido passam para o primeiro item da lista.</span></div>
  </div>;
}

export type TermicoEdit = Record<keyof Termico, string>;
export const termicoParaEdicao = (t: Termico): TermicoEdit => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, String(v).replace(".", ",")])) as TermicoEdit;

/** Medidas, peso e custo da caixa de isopor e do Gelo-X do lote (valem para os itens marcados). */
export function EditorTermico({ v, onChange }: { v: TermicoEdit; onChange: (v: TermicoEdit) => void }) {
  return <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-2">
    <div className="mb-1 text-xs font-semibold text-sky-900">Embalagem térmica (isopor e Gelo-X)</div>
    <div className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {CAMPOS_TERMICO.map(([k, t]) => <label key={k} className="text-[11px] font-semibold text-muted-foreground">{t}<input className="mt-1 block h-8 w-full rounded-md border bg-background px-2 text-sm" inputMode="decimal" value={v[k]} onChange={(e) => onChange({ ...v, [k]: e.target.value })} /></label>)}
      <label className="text-[11px] font-semibold text-muted-foreground">Custo do isopor/Gelo-X<select className="mt-1 block h-8 w-full rounded-md border bg-background px-2 text-sm" value={v.repassar} onChange={(e) => onChange({ ...v, repassar: e.target.value })}><option value="0">Não repassar</option><option value="1">Somar ao frete cobrado</option></select></label>
    </div>
    <p className="mt-1 text-[11px] text-muted-foreground">Itens marcados com isopor usam as medidas externas da caixa de isopor (se maiores) e somam o peso dela; cada Gelo-X soma peso por volume. Isso entra na cotação real e encarece o frete.</p>
  </div>;
}
