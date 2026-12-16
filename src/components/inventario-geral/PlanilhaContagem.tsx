// Contagem por planilha: baixa a lista às cegas (sem saldo do sistema) e importa a contagem preenchida.
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ABA_CONTAGEM, ABA_FORA, lerPlanilhaContagem, linhasContagemCega, linhasForaDaLista, type ItemLista, type LeituraPlanilha } from "@/lib/inventario-planilha-contagem";
import { num, sb } from "@/components/inventario-geral/comum";

export async function baixarPlanilhaCega(inv: { numero: number | string }, fase: string, itens: ItemLista[], familia: (sku: string) => string | undefined) {
  if (!itens.length) { toast.info("Não há itens na lista para baixar."); return; }
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(linhasContagemCega(itens, familia));
  ws["!cols"] = [{ wch: 14 }, { wch: 42 }, { wch: 6 }, { wch: 18 }, { wch: 18 }, { wch: 20 }, { wch: 18 }, { wch: 22 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, ws, ABA_CONTAGEM);
  const fora = XLSX.utils.aoa_to_sheet(linhasForaDaLista());
  fora["!cols"] = [{ wch: 14 }, { wch: 42 }, { wch: 6 }, { wch: 20 }, { wch: 18 }, { wch: 22 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, fora, ABA_FORA);
  XLSX.writeFile(wb, `contagem-cega-inventario-${inv.numero}-${fase}.xlsx`);
}

type Falha = { item: string; motivo: string };

export function ImportarContagemDialog({ inv, fase, itens, aberto, onFechar, onOk }: { inv: any; fase: "contagem" | "recontagem" | "terceira"; itens: ItemLista[]; aberto: boolean; onFechar: () => void; onOk: () => void }) {
  const arquivo = useRef<HTMLInputElement>(null);
  const [nome, setNome] = useState(""); const [lido, setLido] = useState<LeituraPlanilha | null>(null);
  const [andamento, setAndamento] = useState<{ feito: number; total: number } | null>(null); const [resultado, setResultado] = useState<{ ok: number; falhas: Falha[] } | null>(null);
  const limpar = () => { setNome(""); setLido(null); setAndamento(null); setResultado(null); if (arquivo.current) arquivo.current.value = ""; };
  const fechar = () => { if (andamento && !resultado) return; limpar(); onFechar(); };

  async function ler(f: File | undefined) {
    if (!f) return; setResultado(null);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const abas = wb.SheetNames.map((n) => ({ nome: n, linhas: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n]!, { header: 1, raw: true, defval: "" }) }));
      setNome(f.name); setLido(lerPlanilhaContagem(abas, itens));
    } catch { toast.error("Não foi possível ler a planilha. Use o arquivo baixado em “Planilha às cegas”."); }
  }

  async function lancar() {
    if (!lido) return; if (!navigator.onLine) return toast.error("Sem sinal: conecte-se para importar a planilha.");
    const total = lido.lancamentos.length + lido.fora.length, falhas: Falha[] = []; let ok = 0, feito = 0;
    setAndamento({ feito, total });
    const ident = fase === "recontagem" ? true : null;
    // Um por vez: cada lançamento reavalia o SKU inteiro no banco.
    for (const l of lido.lancamentos) {
      const rot = `${l.sku} · ${l.lote || "sem lote"}`;
      const r = await sb.rpc("inv_registrar", { p_item: l.id, p_fase: fase, p_qtd: l.qtd, p_identificado: ident, p_obs: l.obs || null });
      if (r.error) falhas.push({ item: rot, motivo: r.error.message });
      else { ok++; if (l.local) { const x = await sb.rpc("inv_definir_local", { p_item: l.id, p_local: l.local }); if (x.error) falhas.push({ item: rot, motivo: `Local não salvo: ${x.error.message}` }); } }
      setAndamento({ feito: ++feito, total });
    }
    for (const l of lido.fora) {
      const rot = `${l.sku} · ${l.lote || "sem lote"} (fora da lista)`;
      const r = await sb.rpc("inv_adicionar_manual", { p_inv: inv.id, p_codigo: l.sku, p_lote: l.lote, p_qtd: l.qtd, p_fase: fase, p_identificado: ident });
      if (r.error) falhas.push({ item: rot, motivo: r.error.message });
      else {
        ok++;
        if (l.local && r.data) { const x = await sb.rpc("inv_definir_local", { p_item: r.data, p_local: l.local }); if (x.error) falhas.push({ item: rot, motivo: `Local não salvo: ${x.error.message}` }); }
        if (l.obs && r.data) { const x = await sb.rpc("inv_registrar", { p_item: r.data, p_fase: fase, p_qtd: null, p_identificado: null, p_obs: l.obs }); if (x.error) falhas.push({ item: rot, motivo: `Observação não salva: ${x.error.message}` }); }
      }
      setAndamento({ feito: ++feito, total });
    }
    setResultado({ ok, falhas }); onOk();
    if (falhas.length) toast.warning(`${ok} lançamento(s) importados, ${falhas.length} com problema.`); else toast.success(`${ok} lançamento(s) importados da planilha.`);
  }

  const total = lido ? lido.lancamentos.length + lido.fora.length : 0;
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && fechar()}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>Importar contagem da planilha</DialogTitle><DialogDescription>Use a planilha baixada em “Planilha às cegas”. Linhas sem quantidade continuam pendentes; os itens da aba “{ABA_FORA}” entram como lotes incluídos manualmente.</DialogDescription></DialogHeader>
      {!resultado && <div className="flex flex-wrap items-center gap-2"><input ref={arquivo} type="file" accept=".xlsx,.xlsm,.xls" className="hidden" aria-label="Arquivo da contagem" onChange={(e) => ler(e.target.files?.[0])} /><Button variant="outline" disabled={!!andamento} onClick={() => arquivo.current?.click()}>Escolher planilha</Button>{nome && <span className="min-w-0 truncate text-sm text-muted-foreground">{nome}</span>}</div>}
      {lido && !resultado && <>
        <div className="grid grid-cols-3 gap-2 text-center">{[["Lotes da lista", lido.lancamentos.length], ["Fora da lista", lido.fora.length], ["Sem quantidade", lido.emBranco]].map(([t, v]) => <div key={t} className="rounded-lg border p-2"><div className="text-[10px] font-semibold uppercase text-muted-foreground">{t}</div><div className="text-xl font-bold tabular-nums">{v}</div></div>)}</div>
        {lido.avisos.length > 0 && <div className="max-h-32 overflow-y-auto rounded-md bg-warning/20 p-2 text-xs"><b>Atenção ({lido.avisos.length})</b><ul className="mt-1 list-disc pl-4">{lido.avisos.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
        {lido.fora.length > 0 && <div className="max-h-40 overflow-y-auto rounded-md border text-xs"><table className="w-full"><thead className="sticky top-0 bg-muted"><tr><th className="px-2 py-1 text-left">Fora da lista</th><th className="px-2 py-1 text-left">Lote</th><th className="px-2 py-1 text-right">Qtd</th></tr></thead><tbody>{lido.fora.map((f) => <tr key={`${f.sku}|${f.lote}`} className="border-t"><td className="px-2 py-1">{f.sku}{f.descricao && ` · ${f.descricao}`}</td><td className="px-2 py-1 font-mono">{f.lote || "—"}</td><td className="px-2 py-1 text-right tabular-nums">{num(f.qtd)}</td></tr>)}</tbody></table></div>}
        {!total && <p className="text-sm text-muted-foreground">Nenhuma quantidade preenchida foi encontrada na planilha.</p>}
        <div className="flex items-center justify-end gap-2">{andamento && <span className="mr-auto text-sm text-muted-foreground" role="status">Lançando {andamento.feito} de {andamento.total}…</span>}<Button variant="ghost" disabled={!!andamento} onClick={fechar}>Cancelar</Button><Button disabled={!total || !!andamento} onClick={lancar}>Lançar {total} contagem(ns)</Button></div>
      </>}
      {resultado && <>
        <p className="text-sm"><b>{resultado.ok}</b> lançamento(s) importados{resultado.falhas.length ? <> · <b className="text-destructive">{resultado.falhas.length}</b> com problema</> : "."}</p>
        {resultado.falhas.length > 0 && <div className="max-h-56 overflow-y-auto rounded-md border text-xs"><table className="w-full"><thead className="sticky top-0 bg-muted"><tr><th className="px-2 py-1 text-left">Item</th><th className="px-2 py-1 text-left">Motivo</th></tr></thead><tbody>{resultado.falhas.map((f, i) => <tr key={i} className="border-t"><td className="px-2 py-1 font-mono">{f.item}</td><td className="px-2 py-1">{f.motivo}</td></tr>)}</tbody></table></div>}
        <div className="flex justify-end"><Button onClick={fechar}>Fechar</Button></div>
      </>}
    </DialogContent></Dialog>
  );
}
