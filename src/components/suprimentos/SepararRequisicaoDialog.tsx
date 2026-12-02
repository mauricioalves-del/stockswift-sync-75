import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Printer, Check, MapPin } from "lucide-react";
import { toast } from "sonner";
import { formatNum } from "@/lib/inventory";
import { useNavigate } from "@tanstack/react-router";

type Req = {
  id: string; numero: string; origem_solicitante: string; origem_fornecedora: string;
  tipo: string; status: string;
};
type Item = {
  id: string; id_produto: string; descricao: string; unidade: string;
  quantidade_solicitada: number; quantidade_separada: number;
  status_item: string; motivo_nao_separacao: string | null;
  lotes_separados: Array<{ estoque_id: string; lote: string; data_validade: string | null; quantidade: number; custo_unitario: number }>;
};
type Lote = {
  id: string; lote: string; data_validade: string | null;
  quantidade: number; custo_unitario: number;
};

type LinhaState = {
  itemId: string;
  qtdSeparar: string;      // total a separar (input do usuário)
  motivo: string;
  alocacoes: Array<{ estoque_id: string; lote: string; data_validade: string | null; quantidade: number; custo_unitario: number }>;
  faltou: number;          // qtd que não conseguimos alocar via FEFO
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

/** Endereços do WMS dos lotes a separar (código × lote × almox), para a ficha impressa. */
function enderecosHtml(sku: string, lotes: string[], endDe: (sku: string, lote: string) => string | null) {
  const pares = [...new Set(lotes)].map((lt) => [lt, endDe(sku, lt)] as const).filter(([, e]) => !!e);
  if (!pares.length) return "";
  return `<div style="font-size:9pt;font-weight:600">📍 ${pares.map(([lt, e]) => (pares.length > 1 ? `${escapeHtml(e!)} (${escapeHtml(lt || "—")})` : escapeHtml(e!))).join(" · ")}</div>`;
}

function imprimirFichaSeparacao(
  requisicao: Req | null,
  itens: Item[],
  linhas: Record<string, LinhaState>,
  lotesMap: Record<string, Lote[]>,
  endDe: (sku: string, lote: string) => string | null = () => null,
) {
  if (!requisicao) return;
  const rows: string[] = [];
  for (const i of itens) {
    const l = linhas[i.id];
    const lotesDisp = lotesMap[i.id_produto] ?? [];
    const totalDisp = lotesDisp.reduce((s, x) => s + x.quantidade, 0);
    const qSol = Number(i.quantidade_solicitada);
    const qSep = Number(l?.qtdSeparar ?? 0);
    const primeiro = lotesDisp[0];
    const loteHtml = primeiro
      ? `<div style="font-family:monospace">${escapeHtml(primeiro.lote || "—")}</div>
         <div style="color:#555;font-size:9pt">val: ${primeiro.data_validade ? new Date(primeiro.data_validade).toLocaleDateString("pt-BR") : "—"}</div>
         ${(l?.alocacoes.length ?? 0) > 1 ? `<div style="color:#a15c00;font-size:8pt">+ ${(l!.alocacoes.length - 1)} lote(s) em cascata</div>` : ""}
         ${enderecosHtml(i.id_produto, (l?.alocacoes.length ? l.alocacoes.map((a) => a.lote) : [primeiro.lote]), endDe)}`
      : `<span style="color:#c00">Sem estoque</span>`;
    const motivoHtml = qSep < qSol
      ? escapeHtml(l?.motivo || "—")
      : (qSep > 0 ? `<span style="background:#dcfce7;color:#166534;padding:2px 6px;border-radius:4px;font-size:9pt">Total</span>` : "");
    rows.push(`
      <tr>
        <td class="check">☐</td>
        <td><div style="font-family:monospace;font-size:10pt">${escapeHtml(i.id_produto)}</div>
            <div style="color:#555;font-size:10pt">${escapeHtml(i.descricao)}</div></td>
        <td class="num">${formatNum(qSol)} ${escapeHtml(i.unidade || "")}</td>
        <td>${loteHtml}</td>
        <td class="num">${formatNum(totalDisp)}</td>
        <td class="num" style="font-weight:600">${formatNum(qSep)}</td>
        <td>${motivoHtml}</td>
      </tr>
    `);
  }
  const totalSolic = itens.reduce((s, i) => s + Number(i.quantidade_solicitada), 0);
  const totalSep = itens.reduce((s, i) => s + Number(linhas[i.id]?.qtdSeparar ?? 0), 0);

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha ${escapeHtml(requisicao.numero)}</title>
    <style>
      @page { size: A4; margin: 12mm; }
      body { font-family: system-ui, sans-serif; color: #000; margin: 0; padding: 16px; }
      h1 { font-size: 16pt; margin: 0; }
      .head { border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 12px; display:flex; justify-content:space-between; align-items:baseline; }
      .meta { font-size: 10pt; color: #444; margin-bottom: 10px; }
      table { width: 100%; border-collapse: collapse; font-size: 10.5pt; }
      th, td { border: 1px solid #333; padding: 4px 6px; text-align: left; vertical-align: top; }
      th { background: #eee; font-weight: 600; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .check { width: 24px; text-align: center; }
      .totais { margin-top: 8px; display:flex; justify-content:space-between; font-size: 10pt; }
      .sig { margin-top: 40px; display: grid; grid-template-columns: 1fr 1fr; gap: 24px; font-size: 10pt; }
      .sig div { border-top: 1px solid #000; padding-top: 4px; text-align: center; }
      @media print { .no-print { display: none !important; } }
    </style></head><body>
    <div class="head">
      <h1>Ficha de Separação</h1>
      <div style="font-size:12pt;font-weight:600">${escapeHtml(requisicao.numero)}</div>
    </div>
    <div class="meta">
      Origem: <b>${escapeHtml(requisicao.origem_fornecedora)}</b> → Destino: <b>${escapeHtml(requisicao.origem_solicitante)}</b>
      &nbsp;·&nbsp; Emitida em ${new Date().toLocaleString("pt-BR")}
    </div>
    <table>
      <thead><tr>
        <th class="check">☐</th>
        <th style="width:26%">SKU / Produto</th>
        <th class="num" style="width:10%">Solic.</th>
        <th style="width:20%">Lote (FEFO)</th>
        <th class="num" style="width:8%">Disp.</th>
        <th class="num" style="width:10%">Qtd Separada</th>
        <th>Motivo (se &lt; solic.)</th>
      </tr></thead>
      <tbody>${rows.join("") || `<tr><td colspan="7" style="text-align:center;padding:16px">Nenhum item.</td></tr>`}</tbody>
    </table>
    <div class="totais">
      <span>Total solicitado: <b>${formatNum(totalSolic)}</b></span>
      <span>Total a separar: <b>${formatNum(totalSep)}</b></span>
    </div>
    <div class="sig">
      <div>Nome / Assinatura de quem separou</div>
      <div>Data / Hora</div>
    </div>
    <script>window.addEventListener("load", () => setTimeout(() => window.print(), 300));</script>
    </body></html>`;
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) { toast.error("Bloqueio de pop-up impediu abrir a ficha."); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

export function SepararRequisicaoDialog({
  requisicao, open, onClose,
}: { requisicao: Req | null; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [linhas, setLinhas] = useState<Record<string, LinhaState>>({});

  const itensQ = useQuery({
    queryKey: ["req-separar-itens", requisicao?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("requisicao_itens" as never)
        .select("*").eq("requisicao_id", requisicao!.id).order("created_at");
      if (error) throw error;
      return (data ?? []) as unknown as Item[];
    },
    enabled: !!requisicao && open,
  });

  const lotesQ = useQuery({
    queryKey: ["req-separar-lotes", requisicao?.id, requisicao?.origem_fornecedora],
    queryFn: async () => {
      const skus = (itensQ.data ?? []).map((i) => i.id_produto);
      if (skus.length === 0) return {} as Record<string, Lote[]>;
      const { data, error } = await supabase.from("estoque_sistemico")
        .select("id, id_produto, lote, data_validade, quantidade, custo_unitario")
        .eq("origem", requisicao!.origem_fornecedora)
        .in("id_produto", skus)
        .gt("quantidade", 0);
      if (error) throw error;
      const map: Record<string, Lote[]> = {};
      for (const r of data ?? []) {
        const arr = map[r.id_produto] ?? (map[r.id_produto] = []);
        arr.push({ id: r.id, lote: r.lote, data_validade: r.data_validade, quantidade: Number(r.quantidade), custo_unitario: Number(r.custo_unitario ?? 0) });
      }
      for (const k of Object.keys(map)) {
        map[k].sort((a, b) => {
          const av = a.data_validade ?? "9999-12-31";
          const bv = b.data_validade ?? "9999-12-31";
          return av.localeCompare(bv);
        });
      }
      return map;
    },
    enabled: !!requisicao && open && !!itensQ.data && itensQ.data.length > 0,
  });

  // Endereços do WMS no almox fornecedor: onde buscar cada lote (código × lote × almox); sem o lote, onde o código costuma ficar.
  const wmsQ = useQuery({
    queryKey: ["req-separar-wms", requisicao?.id, requisicao?.origem_fornecedora],
    queryFn: async () => {
      const skus = [...new Set((itensQ.data ?? []).map((i) => i.id_produto))];
      const { data } = await (supabase as any).rpc("wms_posicoes", { p_almox: requisicao!.origem_fornecedora, p_codigos: skus });
      const porLote = new Map<string, string>(); const porSku = new Map<string, string>();
      for (const p of (data ?? []) as { codigo_produto: string; lote: string; endereco: string }[]) {
        const k = `${p.codigo_produto}|${p.lote}`; if (!porLote.has(k)) porLote.set(k, p.endereco);
        if (!porSku.has(p.codigo_produto)) porSku.set(p.codigo_produto, p.endereco);
      }
      return { porLote, porSku };
    },
    enabled: !!requisicao && open && !!itensQ.data && itensQ.data.length > 0,
    staleTime: 60_000,
  });
  const endDe = (sku: string, lote: string) => wmsQ.data?.porLote.get(`${sku}|${lote ?? ""}`) ?? wmsQ.data?.porSku.get(sku) ?? null;

  // Inicializa alocações FEFO com quantidade solicitada
  useEffect(() => {
    if (!itensQ.data || !lotesQ.data) return;
    const init: Record<string, LinhaState> = {};
    for (const i of itensQ.data) {
      const lotes = lotesQ.data[i.id_produto] ?? [];
      const { alocacoes, faltou } = alocarFEFO(lotes, Number(i.quantidade_solicitada));
      init[i.id] = {
        itemId: i.id,
        qtdSeparar: String(Number(i.quantidade_solicitada) - faltou),
        motivo: "",
        alocacoes,
        faltou,
      };
    }
    setLinhas(init);
  }, [itensQ.data, lotesQ.data]);

  function alocarFEFO(lotes: Lote[], qtd: number) {
    const alocacoes: LinhaState["alocacoes"] = [];
    let restante = qtd;
    for (const l of lotes) {
      if (restante <= 0) break;
      const usar = Math.min(l.quantidade, restante);
      if (usar > 0) {
        alocacoes.push({ estoque_id: l.id, lote: l.lote, data_validade: l.data_validade, quantidade: usar, custo_unitario: l.custo_unitario });
        restante -= usar;
      }
    }
    return { alocacoes, faltou: Math.max(0, restante) };
  }

  function reAlocar(itemId: string, novaQtd: number) {
    const item = (itensQ.data ?? []).find((x) => x.id === itemId);
    if (!item) return;
    const lotes = lotesQ.data?.[item.id_produto] ?? [];
    const { alocacoes, faltou } = alocarFEFO(lotes, novaQtd);
    setLinhas((s) => ({ ...s, [itemId]: { ...s[itemId], qtdSeparar: String(novaQtd - faltou), alocacoes, faltou } }));
  }

  const finalizar = useMutation({
    mutationFn: async () => {
      if (!requisicao) return;
      const items = itensQ.data ?? [];

      // Validar motivos
      for (const it of items) {
        const l = linhas[it.id];
        const qs = Number(l?.qtdSeparar || 0);
        if (qs < Number(it.quantidade_solicitada) && !l?.motivo.trim()) {
          throw new Error(`Item ${it.id_produto}: motivo obrigatório quando separar menos que o solicitado.`);
        }
      }

      // Separação atômica no banco: itens, baixa de estoque por lote, status e auditoria
      const payload = items.map((it) => {
        const l = linhas[it.id];
        return {
          item_id: it.id,
          quantidade: Number(l?.qtdSeparar || 0),
          motivo: l?.motivo ?? "",
          alocacoes: (l?.alocacoes ?? []).map((a) => ({ estoque_id: a.estoque_id, quantidade: a.quantidade })),
        };
      });
      const { error } = await supabase.rpc("separar_requisicao", {
        _requisicao_id: requisicao.id,
        _itens: payload,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Separação finalizada");
      qc.invalidateQueries({ queryKey: ["requisicoes"] });
      qc.invalidateQueries({ queryKey: ["requisicao", requisicao?.id] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const loading = itensQ.isLoading || lotesQ.isLoading;

  const totalGeral = useMemo(() => {
    const items = itensQ.data ?? [];
    let s = 0, sep = 0;
    for (const i of items) {
      s += Number(i.quantidade_solicitada);
      sep += Number(linhas[i.id]?.qtdSeparar || 0);
    }
    return { solicitado: s, separado: sep };
  }, [itensQ.data, linhas]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            Separação da requisição {requisicao?.numero}
            {requisicao && (
              <span className="ml-2 text-xs text-muted-foreground font-normal">
                Origem: {requisicao.origem_fornecedora} → Destino: {requisicao.origem_solicitante}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        {loading ? <Loader2 className="animate-spin" /> : (
          <div className="max-h-[60vh] overflow-y-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>SKU / Produto</TableHead>
                <TableHead className="text-right">Solic.</TableHead>
                <TableHead>Lote (FEFO)</TableHead>
                <TableHead className="text-right">Disp.</TableHead>
                <TableHead className="w-28">Qtd Separada</TableHead>
                <TableHead>Motivo (se &lt; solic.)</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {(itensQ.data ?? []).map((i) => {
                  const l = linhas[i.id];
                  const lotes = lotesQ.data?.[i.id_produto] ?? [];
                  const primeiro = lotes[0];
                  const totalDisp = lotes.reduce((s, x) => s + x.quantidade, 0);
                  const qSep = Number(l?.qtdSeparar ?? 0);
                  const qSol = Number(i.quantidade_solicitada);
                  return (
                    <TableRow key={i.id}>
                      <TableCell className="text-xs">
                        <div className="font-mono">{i.id_produto}</div>
                        <div className="text-muted-foreground truncate max-w-[220px]">{i.descricao}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{formatNum(qSol)} {i.unidade}</TableCell>
                      <TableCell className="text-xs">
                        {primeiro ? (
                          <>
                            <div className="font-mono">{primeiro.lote || "—"}</div>
                            <div className="text-muted-foreground">
                              val: {primeiro.data_validade ? new Date(primeiro.data_validade).toLocaleDateString("pt-BR") : "—"}
                            </div>
                            {(l?.alocacoes.length ?? 0) > 1 && (
                              <div className="text-warning text-[10px] mt-1">
                                + {(l!.alocacoes.length - 1)} lote(s) em cascata
                              </div>
                            )}
                            {(() => {
                              const lts = [...new Set(l?.alocacoes.length ? l.alocacoes.map((a) => a.lote) : [primeiro.lote])];
                              const pares = lts.map((lt) => [lt, endDe(i.id_produto, lt)] as const).filter(([, e]) => !!e);
                              return pares.length ? <div className="mt-1 inline-flex flex-wrap items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" title="Endereço no WMS"><MapPin className="size-3" />{pares.map(([lt, e]) => (pares.length > 1 ? `${e} (${lt || "—"})` : e)).join(" · ")}</div> : null;
                            })()}
                          </>
                        ) : <span className="text-destructive">Sem estoque</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-xs">{formatNum(totalDisp)}</TableCell>
                      <TableCell>
                        <Input
                          type="number" min="0" max={String(qSol)}
                          value={l?.qtdSeparar ?? ""}
                          onChange={(e) => reAlocar(i.id, Math.min(qSol, Math.max(0, Number(e.target.value))))}
                          className="h-8"
                        />
                        {(l?.faltou ?? 0) > 0 && (
                          <div className="text-[10px] text-destructive mt-0.5">Faltam {formatNum(l!.faltou)}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        {qSep < qSol && (
                          <Input
                            placeholder="obrigatório"
                            value={l?.motivo ?? ""}
                            onChange={(e) => setLinhas((s) => ({ ...s, [i.id]: { ...s[i.id], motivo: e.target.value } }))}
                            className="h-8 text-xs"
                          />
                        )}
                        {qSep >= qSol && qSep > 0 && (
                          <Badge className="bg-success/15 text-success text-[10px]">Total</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <div className="mt-3 text-xs text-muted-foreground flex justify-between px-1">
              <span>Total solicitado: <b>{formatNum(totalGeral.solicitado)}</b></span>
              <span>Total a separar: <b>{formatNum(totalGeral.separado)}</b></span>
            </div>
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => imprimirFichaSeparacao(requisicao, itensQ.data ?? [], linhas, lotesQ.data ?? {}, endDe)}
            disabled={!requisicao || loading}
          >
            <Printer className="size-4 mr-1" /> Imprimir ficha
          </Button>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => finalizar.mutate()} disabled={finalizar.isPending || loading}>
            {finalizar.isPending && <Loader2 className="size-4 mr-1 animate-spin" />}
            <Check className="size-4 mr-1" /> Finalizar separação
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
