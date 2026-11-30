// Melhor Envio no Controle Logístico: cotação real numa solicitação e importação do histórico de fretes.
import { useState } from "react";
import { Loader2, Truck, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { cotarMelhorEnvio, importarHistoricoMelhorEnvio, type OpcaoMelhorEnvio } from "@/lib/melhor-envio.functions";

const brl = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export function CotacaoMelhorEnvio({ sol, prestadorId, onSalvo }: { sol: any; prestadorId: string | null; onSalvo: () => void }) {
  const [aberto, setAberto] = useState(false); const [carregando, setCarregando] = useState(false);
  const [dim, setDim] = useState({ altura: "30", largura: "30", comprimento: "40" });
  const [res, setRes] = useState<{ origem: string; destino: string; volumes: number; peso: number; opcoes: OpcaoMelhorEnvio[] } | null>(null);
  async function cotar() {
    setCarregando(true);
    try { setRes(await cotarMelhorEnvio({ data: { solicitacaoId: sol.id, altura: +dim.altura, largura: +dim.largura, comprimento: +dim.comprimento } })); }
    catch (e: any) { toast.error(e?.message ?? String(e)); } finally { setCarregando(false); }
  }
  async function usar(o: OpcaoMelhorEnvio) {
    if (!prestadorId) return toast.error("Cadastre o prestador \"Melhor Envio\" em Cadastros para salvar a cotação.");
    const r = await (supabase as any).from("log_cotacoes").insert({ solicitacao_id: sol.id, prestador_id: prestadorId, modal: "correios", frete: o.preco ?? 0, prazo_dias: o.prazo, origem: "api", detalhe: { fonte: "Melhor Envio (API)", servico: `${o.transportadora} ${o.servico}`.trim(), servico_id: o.id } });
    if (r.error) return toast.error(r.error.message);
    toast.success(`Cotação ${o.transportadora} ${o.servico} salva.`); onSalvo();
  }
  if (!aberto) return <Button size="sm" variant="outline" onClick={() => setAberto(true)}><Truck className="mr-1 size-4" />Cotação real Melhor Envio</Button>;
  return (
    <div className="w-full rounded-lg border p-3">
      <div className="mb-2 flex flex-wrap items-end gap-2 text-xs">
        <b className="mr-auto text-sm">Cotação real · Melhor Envio</b>
        {(["altura", "largura", "comprimento"] as const).map((k) => <label key={k} className="text-muted-foreground">{k} (cm)<Input className="h-8 w-20" value={dim[k]} onChange={(e) => setDim({ ...dim, [k]: e.target.value })} /></label>)}
        <Button size="sm" onClick={cotar} disabled={carregando}>{carregando ? <Loader2 className="mr-1 size-4 animate-spin" /> : null}Cotar</Button>
        <button type="button" className="text-muted-foreground" onClick={() => setAberto(false)}>fechar</button>
      </div>
      <p className="text-[11px] text-muted-foreground">Usa peso, volumes, valor do pedido e CEP de destino da solicitação; dimensões por volume acima. Preços reais da sua conta Melhor Envio (com os descontos dela).</p>
      {res && <table className="mt-2 w-full text-xs"><thead className="bg-muted"><tr>{["Transportadora", "Serviço", "Preço", "Prazo", ""].map((h) => <th key={h} className="px-2 py-1 text-left">{h}</th>)}</tr></thead>
        <tbody>{res.opcoes.map((o) => <tr key={o.id} className="border-t"><td className="px-2 py-1">{o.transportadora}</td><td className="px-2 py-1">{o.servico}</td><td className="px-2 py-1 font-semibold">{o.erro ? <span className="font-normal text-muted-foreground">{o.erro}</span> : brl(o.preco)}</td><td className="px-2 py-1">{o.prazo ? `${o.prazo} d` : "—"}</td><td className="px-2 py-1">{!o.erro && <Button size="sm" variant="outline" className="h-7" onClick={() => usar(o)}>Usar como cotação</Button>}</td></tr>)}</tbody></table>}
      {res && <p className="mt-1 text-[11px] text-muted-foreground">CEP {res.origem} → {res.destino} · {res.volumes} volume(s) · {res.peso} kg</p>}
    </div>
  );
}

export function ImportarMelhorEnvio({ de, ate, onFim }: { de: string; ate: string; onFim: () => void }) {
  const [rodando, setRodando] = useState(false);
  async function importar() {
    if (!confirm(`Importar os fretes do Melhor Envio de ${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")}? Lançamentos da planilha com o mesmo valor (até 3 dias de diferença) serão substituídos pelo registro oficial, mantendo cliente e CC.`)) return;
    setRodando(true);
    try { const r = await importarHistoricoMelhorEnvio({ data: { de, ate } }); toast.success(`Melhor Envio: ${r.encontrados} etiqueta(s) no período, ${r.inseridos} nova(s) importada(s), ${r.conciliados} conciliada(s) com a planilha${r.atualizados ? `, ${r.atualizados} com endereço completado` : ""} · total ${brl(r.total)}${r.planilhaSemPar ? ` · ${r.planilhaSemPar} lançamento(s) da planilha sem par` : ""}.`, { duration: 9000 }); onFim(); }
    catch (e: any) { toast.error(e?.message ?? String(e)); } finally { setRodando(false); }
  }
  return <button type="button" onClick={importar} disabled={rodando} className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60">{rodando ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}Importar Melhor Envio</button>;
}
