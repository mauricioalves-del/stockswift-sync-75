// Praças de pedágio usadas nas rotas do lote: valor por passagem (carro e moto), editável pela gestão. As praças vêm do
// OpenStreetMap ao planejar; o valor do mapa pode estar desatualizado — confira com a tabela da concessionária.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { brl, inputCls, sb } from "@/components/logistica/ui";
import type { Praca } from "@/lib/pedagios";

type Uso = { osm_id: string; passagens: number };
export function PedagiosDialog({ aberto, onClose, pracas, uso }: { aberto: boolean; onClose: () => void; pracas: (Praca & { id: string; fonte?: string | null })[]; uso: Uso[] }) {
  const qc = useQueryClient();
  const [ed, setEd] = useState<Record<string, { carro: string; moto: string; ativo: boolean }>>({});
  useEffect(() => { if (aberto) setEd(Object.fromEntries(pracas.map((p) => [p.id, { carro: p.valor_carro == null ? "" : String(p.valor_carro).replace(".", ","), moto: p.valor_moto == null ? "" : String(p.valor_moto).replace(".", ","), ativo: p.ativo !== false }]))); }, [aberto, pracas]);
  const n = (x: string) => (x.trim() === "" ? null : Number(x.replace(",", ".")));
  async function salvar(p: Praca & { id: string }) {
    const e = ed[p.id]; const c = n(e.carro), m = n(e.moto);
    if ((c != null && !(c >= 0)) || (m != null && !(m >= 0))) { toast.error("Valor inválido."); return; }
    const r = await sb.from("log_pedagios").update({ valor_carro: c, valor_moto: m, ativo: e.ativo, fonte: `Informado na tela em ${new Date().toLocaleDateString("pt-BR")}`, atualizado_em: new Date().toISOString() }).eq("id", p.id);
    if (r.error) toast.error(r.error.message); else { await qc.invalidateQueries({ queryKey: ["log-pedagios"] }); toast.success(`${p.nome}: valor salvo.`); }
  }
  const ordenadas = [...pracas].sort((a, b) => (uso.find((u) => u.osm_id === b.osm_id)?.passagens ?? 0) - (uso.find((u) => u.osm_id === a.osm_id)?.passagens ?? 0));
  return <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
      <DialogHeader><DialogTitle>Pedágios nas rotas</DialogTitle></DialogHeader>
      <p className="text-xs text-muted-foreground">Praças encontradas no traçado das rotas planejadas (OpenStreetMap). O valor por passagem vem do mapa e pode estar desatualizado: confira com a concessionária e ajuste aqui. Van paga o dobro do carro; moto usa o valor de moto. Desative uma praça se a rota não passa por ela de verdade.</p>
      <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm">
        <thead className="bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Praça</th><th className="p-2 text-right">Passagens</th><th className="p-2">Carro (R$)</th><th className="p-2">Moto (R$)</th><th className="p-2">Ativa</th><th className="p-2">Fonte</th><th className="p-2" /></tr></thead>
        <tbody>{ordenadas.map((p) => { const e = ed[p.id]; if (!e) return null; const u = uso.find((x) => x.osm_id === p.osm_id)?.passagens ?? 0;
          return <tr key={p.id} className="border-t">
            <td className="p-2"><b>{p.nome}</b><div className="text-[11px] text-muted-foreground">{p.operador && p.operador !== p.nome ? `${p.operador} · ` : ""}<a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${p.lat},${p.lng}`}>ver no mapa</a></div></td>
            <td className="p-2 text-right tabular-nums">{u}{p.valor_carro != null && u ? <div className="text-[11px] text-muted-foreground">{brl(u * Number(p.valor_carro))}</div> : null}</td>
            <td className="p-2"><input className={`${inputCls} w-24`} inputMode="decimal" placeholder="sem valor" value={e.carro} onChange={(x) => setEd({ ...ed, [p.id]: { ...e, carro: x.target.value } })} /></td>
            <td className="p-2"><input className={`${inputCls} w-24`} inputMode="decimal" value={e.moto} onChange={(x) => setEd({ ...ed, [p.id]: { ...e, moto: x.target.value } })} /></td>
            <td className="p-2"><input type="checkbox" className="size-4" checked={e.ativo} onChange={(x) => setEd({ ...ed, [p.id]: { ...e, ativo: x.target.checked } })} /></td>
            <td className="p-2 text-[11px] text-muted-foreground">{p.fonte ?? "—"}</td>
            <td className="p-2"><Button size="sm" variant="outline" onClick={() => void salvar(p)}><Save className="size-4" /></Button></td>
          </tr>; })}
          {!pracas.length && <tr><td colSpan={7} className="p-4 text-center text-xs text-muted-foreground">Nenhuma praça de pedágio no traçado das rotas.</td></tr>}</tbody>
      </table></div>
      <p className="text-[11px] text-muted-foreground">Desativar uma praça tira o valor do custo agora; para a rota deixar de contar a praça no traçado, replaneje.</p>
    </DialogContent>
  </Dialog>;
}
