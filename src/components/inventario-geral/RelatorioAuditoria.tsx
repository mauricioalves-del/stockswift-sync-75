// Dossiê de auditoria de um inventário: Excel completo (contagens, fluxo, trilha, conciliação) + relatório gerencial (.pptx, padrão MBR).
import { useState } from "react";
import { FileCheck2, FileSpreadsheet, Loader2, Presentation } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PacoteAuditoria } from "@/lib/inventario-auditoria-excel";

function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Gera os dois arquivos a partir de um pacote já carregado. */
export async function baixarDossie(pacote: PacoteAuditoria, tipo: "excel" | "ppt", base: string, titulo: string, periodo: string) {
  const { montarExcelAuditoria, conciliacaoDoPacote } = await import("@/lib/inventario-auditoria-excel");
  if (tipo === "excel") {
    const wb = montarExcelAuditoria(pacote); const buf = await wb.xlsx.writeBuffer();
    baixarBlob(new Blob([new Uint8Array(buf)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${base}.xlsx`);
    return;
  }
  const { gerarRelatorioInventario } = await import("@/lib/inventario-relatorio-pptx");
  const blocos = conciliacaoDoPacote(pacote).map((b) => ({ ...b, inv: b.inv as any }));
  if (!blocos.length) throw new Error("Nenhum inventário com contagem no recorte.");
  const p = gerarRelatorioInventario(blocos, { titulo, periodo });
  const blob = (await p.write({ outputType: "blob" })) as Blob;
  baixarBlob(blob, `${base}.pptx`);
}

export function RelatorioAuditoriaButton({ inv }: { inv: any }) {
  const [aberto, setAberto] = useState(false); const [pacote, setPacote] = useState<PacoteAuditoria | null>(null); const [ocupado, setOcupado] = useState<string | null>(null);
  async function abrir() {
    setAberto(true); if (pacote) return;
    setOcupado("carregando");
    try { const { carregarAuditoriaInventario } = await import("@/lib/inventario-auditoria-carregar"); setPacote(await carregarAuditoriaInventario(inv.id)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível carregar o dossiê."); setAberto(false); }
    finally { setOcupado(null); }
  }
  async function baixar(tipo: "excel" | "ppt") {
    if (!pacote) return; setOcupado(tipo);
    try { await baixarDossie(pacote, tipo, `dossie-inventario-${inv.numero}-${new Date().toISOString().slice(0, 10)}`, `Inventário #${inv.numero} · ${inv.almoxarifado}`, new Date(inv.data_geracao).toLocaleDateString("pt-BR")); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar o arquivo."); }
    finally { setOcupado(null); }
  }
  return <>
    <Button size="sm" variant="secondary" onClick={abrir}><FileCheck2 className="mr-1 size-4" />Dossiê de auditoria</Button>
    <Dialog open={aberto} onOpenChange={setAberto}><DialogContent>
      <DialogHeader><DialogTitle>Dossiê de auditoria · #{inv.numero}</DialogTitle><DialogDescription>Relatório gerencial no padrão do MBR e o Excel completo: contagens por lote, etapa auditada de cada SKU, trilha do fluxo, conciliação com o fechamento oficial e justificativa de cada diferença final.</DialogDescription></DialogHeader>
      {ocupado === "carregando" ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Lendo contagens, fechamento e histórico…</p>
        : <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={!!ocupado} onClick={() => baixar("excel")}>{ocupado === "excel" ? <Loader2 className="mr-1 size-4 animate-spin" /> : <FileSpreadsheet className="mr-1 size-4 text-success" />}Excel do dossiê</Button>
          <Button disabled={!!ocupado} onClick={() => baixar("ppt")}>{ocupado === "ppt" ? <Loader2 className="mr-1 size-4 animate-spin" /> : <Presentation className="mr-1 size-4" />}Relatório gerencial (PPT)</Button>
        </div>}
    </DialogContent></Dialog>
  </>;
}
