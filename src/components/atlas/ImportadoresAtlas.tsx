// Importadores do pilar Inventário, cada um no módulo que ele alimenta:
// - Contagem Cíclica Fabril: movimentação (sistema × contagem) e o histórico das importações, livro-caixa, custos e dados de contexto
//   (tudo o que alimenta o farol de movimentados e a investigação das divergências);
// - Mapeamento de Passivos: inventário sistêmico (ajustes oficiais), que alimenta o Resultado de Inventário.
// Mesma lógica e mesmas mensagens da antiga tela Atlas › Importar.
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileSpreadsheet, Loader2, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useRole } from "@/hooks/useRole";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FONTES_CONTEXTO, abrirPlanilha, carregarContexto, excluirLote, importarContexto, importarCustosPlanilhaPreco, importarCustosSimples,
  importarLivroCaixa, importarMovimentacao, type FonteContexto, type Planilha,
} from "@/lib/atlas-importar";
import { investigarLote } from "@/lib/atlas-investigacao";
import { ABA_PADRAO_AJUSTES, excluirLoteAjuste, importarAjustesInventario } from "@/lib/atlas-ajustes-inventario";

const sb = supabase as any;
const un = (n: number) => n.toLocaleString("pt-BR");
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const quando = (v: unknown) => (v ? new Date(String(v).replace(" ", "T")).toLocaleString("pt-BR") : "—");
type Arq = { nome: string; planilha: Planilha } | null;
type Res = { texto?: string; erro?: string };

/** Quem importa: gestores (Administrador ou Gerente). */
export function usePodeImportarAtlas() {
  const { role } = useRole();
  return role === "ADMINISTRADOR" || role === "GERENTE";
}

/** Escolha de arquivo (.xlsx/.xlsm/.csv) + aba. */
function Arquivo({ arq, setArq, aba, setAba, abaPadrao, csv = true }: { arq: Arq; setArq: (a: Arq) => void; aba: string; setAba: (s: string) => void; abaPadrao?: string; csv?: boolean }) {
  const [lendo, setLendo] = useState(false);
  async function escolher(f?: File) {
    if (!f) return;
    setLendo(true);
    try {
      const planilha = abrirPlanilha(await f.arrayBuffer(), f.name);
      setArq({ nome: f.name, planilha });
      setAba(planilha.abas[0] === "CSV" ? "" : abaPadrao && planilha.abas.includes(abaPadrao) ? abaPadrao : planilha.abas[0]);
    } catch (e: any) { toast.error("Não consegui abrir o arquivo: " + (e?.message ?? e)); setArq(null); }
    finally { setLendo(false); }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-muted">
        {lendo ? <Loader2 className="size-4 animate-spin" /> : <FileSpreadsheet className="size-4" />}
        <span className="max-w-[260px] truncate">{arq?.nome || "Escolher arquivo"}</span>
        <input type="file" className="hidden" accept={csv ? ".xlsx,.xlsm,.xls,.csv" : ".xlsx,.xlsm,.xls"} onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {arq && arq.planilha.abas[0] !== "CSV" && (
        <Select value={aba} onValueChange={setAba}>
          <SelectTrigger className="h-8 w-48"><SelectValue placeholder="Aba" /></SelectTrigger>
          <SelectContent>{arq.planilha.abas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
        </Select>
      )}
    </div>
  );
}

function Resultado({ texto, erro }: Res) {
  if (erro) return <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">{erro}</div>;
  if (texto) return <div className="whitespace-pre-line rounded-md border border-emerald-300/60 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{texto}</div>;
  return null;
}

/** Bloco de um importador dentro do diálogo: título, o que o arquivo precisa ter e os controles. */
function Bloco({ titulo, descricao, children }: { titulo: string; descricao: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <div>
        <h3 className="text-sm font-semibold">{titulo}</h3>
        <p className="text-xs text-muted-foreground">{descricao}</p>
      </div>
      {children}
    </section>
  );
}

/** Estado de execução compartilhado: um importador por vez, com progresso e atualização das telas ao terminar. */
function useExecucao() {
  const qc = useQueryClient();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [prog, setProg] = useState("");
  async function rodar(chave: string, fn: (ctx: Awaited<ReturnType<typeof carregarContexto>>) => Promise<string>, setRes: (r: Res) => void) {
    setOcupado(chave); setProg(""); setRes({});
    try { const ctx = await carregarContexto(); const texto = await fn(ctx); setRes({ texto }); toast.success("Importação concluída."); }
    catch (e: any) { setRes({ erro: e?.message ?? String(e) }); }
    finally {
      setOcupado(null); setProg("");
      for (const k of ["atlas-lotes", "atlas-contagens", "atlas-lotes-ajuste", "atlas-passivos", "atlas-painel", "farol-movimentados", "atlas-divergencias"]) qc.invalidateQueries({ queryKey: [k] });
    }
  }
  const Botao = ({ chave, ok, onClick }: { chave: string; ok: boolean; onClick: () => void }) => (
    <Button size="sm" className="gap-1" disabled={!ok || !!ocupado} onClick={onClick}>{ocupado === chave ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{ocupado === chave ? "Importando…" : "Importar"}</Button>
  );
  return { qc, ocupado, prog, setProg, rodar, Botao };
}

function useAlmoxAtivos(enabled: boolean) {
  const q = useQuery({ queryKey: ["atlas-almox-ativos"], enabled, queryFn: async () => ((await sb.from("atlas_almoxarifados").select("codigo, nome_exibicao, ativo").order("codigo")).data ?? []).filter((a: any) => a.ativo !== false) as { codigo: string; nome_exibicao: string | null }[] });
  const almox = q.data ?? [];
  return (v: string, set: (s: string) => void) => (
    <Select value={v} onValueChange={set}>
      <SelectTrigger className="h-8 w-60"><SelectValue placeholder="Almoxarifado do arquivo" /></SelectTrigger>
      <SelectContent>{almox.map((a) => <SelectItem key={a.codigo} value={a.codigo}>{a.nome_exibicao || a.codigo} <span className="text-muted-foreground">({a.codigo})</span></SelectItem>)}</SelectContent>
    </Select>
  );
}

const Progresso = ({ ocupado, prog }: { ocupado: string | null; prog: string }) => (ocupado ? <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs"><Loader2 className="size-3.5 animate-spin" /> Importando… {prog}</div> : null);

// ───────────────────────── Contagem Cíclica Fabril ─────────────────────────

/** Botão do cabeçalho escuro da Contagem Cíclica Fabril + diálogo com os importadores que alimentam o módulo. */
export function ImportarContagemCiclicaDialog({ aberto, onAberto }: { aberto: boolean; onAberto: (v: boolean) => void }) {
  const pode = usePodeImportarAtlas();
  const { qc, ocupado, prog, setProg, rodar, Botao } = useExecucao();
  const listaAlmox = useAlmoxAtivos(aberto);
  const lotesQ = useQuery({ queryKey: ["atlas-lotes"], enabled: aberto, queryFn: async () => ((await sb.from("atlas_lotes_importacao").select("*").order("criado_em", { ascending: false }).limit(50)).data ?? []) as any[] });

  const [movArq, setMovArq] = useState<Arq>(null); const [movAba, setMovAba] = useState(""); const [movAlmox, setMovAlmox] = useState(""); const [movRes, setMovRes] = useState<Res>({});
  const [lcArq, setLcArq] = useState<Arq>(null); const [lcAba, setLcAba] = useState(""); const [lcAlmox, setLcAlmox] = useState(""); const [lcRes, setLcRes] = useState<Res>({});
  const [cArq, setCArq] = useState<Arq>(null); const [cAba, setCAba] = useState(""); const [cRes, setCRes] = useState<Res>({});
  const [ppArq, setPpArq] = useState<Arq>(null); const [ppAba, setPpAba] = useState("tabela de preço"); const [ppRes, setPpRes] = useState<Res>({});
  const [ctxArq, setCtxArq] = useState<Record<string, Arq>>({}); const [ctxAba, setCtxAba] = useState<Record<string, string>>({}); const [ctxRes, setCtxRes] = useState<Record<string, Res>>({});

  async function desfazer(l: any) {
    if (!confirm(`Desfazer a importação #${l.id} (${l.arquivo_origem})?\n\nRemove as ${l.divergencias_criadas ?? 0} divergências e os ${l.historico_criado ?? 0} registros de histórico criados por ela.`)) return;
    try { const ctx = await carregarContexto(); const r = await excluirLote(l.id, ctx); toast.success(`Importação desfeita: ${r.divergencias} divergências e ${r.historico} registros de histórico removidos.`); }
    catch (e: any) { toast.error(e?.message ?? String(e)); }
    qc.invalidateQueries({ queryKey: ["atlas-lotes"] });
  }

  if (!pode) return null;
  return <>
    <button type="button" onClick={() => onAberto(true)} className="flex h-8 items-center gap-1 rounded-md border border-slate-600 px-3 text-xs font-semibold text-white hover:bg-slate-800"><Upload className="size-3.5" />Importar dados</button>
    <Dialog open={aberto} onOpenChange={(v) => !ocupado && onAberto(v)}>
      <DialogContent className="max-h-[88vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Upload className="size-5" />Importar dados · Contagem Cíclica Fabril</DialogTitle>
          <DialogDescription>Planilhas que alimentam o painel, o farol de movimentados e a investigação das divergências. Cada divergência criada pela movimentação já passa pelo motor de investigação (hipótese, evidências e casos similares); baixa aprovada compatível resolve a divergência automaticamente.</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="movimentacao">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="movimentacao">Movimentação</TabsTrigger>
            <TabsTrigger value="livro">Livro-caixa</TabsTrigger>
            <TabsTrigger value="custos">Custos</TabsTrigger>
            <TabsTrigger value="contexto">Dados de contexto</TabsTrigger>
          </TabsList>

          <TabsContent value="movimentacao" className="space-y-3">
            <Bloco titulo="Movimentação (sistema × contagem)" descricao={<><strong>Excel (.xlsx/.xlsm)</strong>: aba "Movimentação" com Grupo, Data, Id_Produto, Unid., Sistema, Entrada, Saídas, Contagem, Obs, Prejuízo — o arquivo do dia a dia, um almoxarifado por arquivo. <strong>CSV</strong>: colunas sku, almoxarifado, data_movimento, entrada, saida, saldo_sistema, saldo_fisico, unidade. Saldo igual vai para o histórico; diferente vira divergência.</>}>
              <div className="flex flex-wrap items-center gap-2">
                <Arquivo arq={movArq} setArq={setMovArq} aba={movAba} setAba={setMovAba} abaPadrao="Movimentação" />
                {movArq && movArq.planilha.abas[0] !== "CSV" && listaAlmox(movAlmox, setMovAlmox)}
                <Botao chave="mov" ok={!!movArq && (movArq.planilha.abas[0] === "CSV" || !!movAlmox)} onClick={() => rodar("mov", async (ctx) => {
                  const r = await importarMovimentacao(movArq!.planilha, movArq!.nome, movArq!.planilha.abas[0] === "CSV" ? null : movAlmox, movAba || null, ctx);
                  // mesma sequência do Atlas: cada divergência nova já passa pelo motor de investigação
                  const inv = r.divergencias ? await investigarLote((q) => q.eq("lote_importacao_id", r.loteId), ctx.usuario, (a, t) => setProg(`investigando ${a}/${t}…`)) : null;
                  return `Importação #${r.loteId}: ${un(r.linhas)} linhas · ${un(r.historico)} no histórico · ${un(r.divergencias)} divergências${inv ? ` (investigadas: ${inv.ok}${inv.porBaixa ? `, ${inv.porBaixa} resolvida(s) por baixa aprovada` : ""}${inv.erros.length ? `, ${inv.erros.length} com erro — use Investigar pendentes` : ""})` : ""}.${r.erros.length ? `\n${r.erros.length} linha(s) com erro: ${r.erros.slice(0, 8).join(" | ")}${r.erros.length > 8 ? " …" : ""}` : ""}`;
                }, setMovRes)} />
              </div>
              <Resultado {...movRes} />
            </Bloco>
            <Bloco titulo="Últimas importações de movimentação" descricao="Inclui as importações feitas no Atlas antes da migração. Desfazer remove as divergências e o histórico criados por aquela importação.">
              <div className="max-h-[40vh] overflow-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card"><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-2">#</th><th className="p-2">Quando</th><th className="p-2">Arquivo</th><th className="p-2">Almox.</th><th className="p-2">Por</th><th className="p-2 text-right">Linhas</th><th className="p-2 text-right">Diverg.</th><th className="p-2 text-right">Histórico</th><th className="p-2" /></tr></thead>
                  <tbody>
                    {(lotesQ.data ?? []).map((l) => (
                      <tr key={l.id} className="border-b last:border-0">
                        <td className="p-2 text-xs">{l.id}</td>
                        <td className="whitespace-nowrap p-2 text-xs">{quando(l.criado_em)}</td>
                        <td className="max-w-[240px] truncate p-2 text-xs" title={l.arquivo_origem}>{l.arquivo_origem}</td>
                        <td className="p-2 text-xs">{l.almoxarifado || "—"}</td>
                        <td className="p-2 text-xs">{l.usuario || "—"}</td>
                        <td className="p-2 text-right text-xs">{un(l.linhas_processadas ?? 0)}</td>
                        <td className="p-2 text-right text-xs">{un(l.divergencias_criadas ?? 0)}</td>
                        <td className="p-2 text-right text-xs">{un(l.historico_criado ?? 0)}</td>
                        <td className="p-2 text-right"><Button size="icon" variant="ghost" className="size-7" disabled={!!ocupado} onClick={() => desfazer(l)} title="Desfazer esta importação"><Trash2 className="size-3.5" /></Button></td>
                      </tr>
                    ))}
                    {lotesQ.isLoading && <tr><td colSpan={9} className="p-4 text-center text-xs text-muted-foreground"><Loader2 className="mx-auto size-4 animate-spin" /></td></tr>}
                    {!lotesQ.isLoading && !(lotesQ.data ?? []).length && <tr><td colSpan={9} className="p-4 text-center text-xs text-muted-foreground">Nenhuma importação.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Bloco>
          </TabsContent>

          <TabsContent value="livro">
            <Bloco titulo="Livro-caixa bruto do sistema" descricao="Exportação direta do sistema (Id_Produto, Data, Operacao, Id_Doc, Doc, Qtd_Sai, Qtd_Ent…), um arquivo por almoxarifado. Substitui o livro-caixa anterior desse almoxarifado, casa as transferências internas (documento INT) entre origem e destino, registra as conferências (&quot;Inventário (+)/(-)&quot;) e os dias com movimento — a base da Cobertura de Conferência e do farol de movimentados.">
              <div className="flex flex-wrap items-center gap-2">
                <Arquivo arq={lcArq} setArq={setLcArq} aba={lcAba} setAba={setLcAba} csv={false} />
                {listaAlmox(lcAlmox, setLcAlmox)}
                <Botao chave="lc" ok={!!lcArq && !!lcAlmox} onClick={() => rodar("lc", async (ctx) => {
                  const r = await importarLivroCaixa(lcArq!.planilha, lcArq!.nome, lcAlmox, lcAba || null, ctx, setProg);
                  return `${lcAlmox}: ${un(r.linhas)} linhas do livro-caixa · ${un(r.dias)} dia(s) com movimento novos · ${un(r.conferencias)} conferências · transferências: ${un(r.transfCriadas)} novas, ${un(r.transfAtualizadas)} atualizadas.${r.naoMapeados.length ? `\nAlmoxarifados sem de-para (revise): ${r.naoMapeados.join(", ")}` : ""}`;
                }, setLcRes)} />
              </div>
              <Resultado {...lcRes} />
            </Bloco>
          </TabsContent>

          <TabsContent value="custos" className="space-y-3">
            <Bloco titulo="Custos por SKU" descricao="Duas colunas: sku, custo_unitario (CSV ou Excel). Alimenta o valor estimado (R$) das divergências. SKU fora do cadastro é ignorado e listado.">
              <div className="flex flex-wrap items-center gap-2">
                <Arquivo arq={cArq} setArq={setCArq} aba={cAba} setAba={setCAba} />
                <Botao chave="c" ok={!!cArq} onClick={() => rodar("c", async (ctx) => {
                  const r = await importarCustosSimples(cArq!.planilha, cArq!.nome, cAba || null, ctx);
                  return `${un(r.atualizados)} produtos atualizados.${r.naoEncontrados.length ? `\nFora do cadastro (${r.naoEncontrados.length}): ${r.naoEncontrados.slice(0, 20).join(", ")}${r.naoEncontrados.length > 20 ? " …" : ""}` : ""}${r.erros.length ? `\nErros: ${r.erros.slice(0, 5).join(" | ")}` : ""}`;
                }, setCRes)} />
              </div>
              <Resultado {...cRes} />
            </Bloco>
            <Bloco titulo="Custos via planilha de preço" descricao={'Explosão de ficha técnica com custo (ex.: aba "tabela de preço"). Só grava o SKU cujo custo é igual em todas as ocorrências.'}>
              <div className="flex flex-wrap items-center gap-2">
                <Arquivo arq={ppArq} setArq={setPpArq} aba={ppAba} setAba={setPpAba} abaPadrao="tabela de preço" csv={false} />
                <Botao chave="pp" ok={!!ppArq && !!ppAba} onClick={() => rodar("pp", async (ctx) => {
                  const r = await importarCustosPlanilhaPreco(ppArq!.planilha, ppArq!.nome, ppAba, ctx);
                  return `${un(r.atualizados)} produtos atualizados · ${r.ambiguos.length} SKU(s) com custo ambíguo ignorados · ${r.naoEncontrados.length} fora do cadastro.${r.ambiguos.length ? `\nAmbíguos: ${r.ambiguos.slice(0, 15).join(", ")}${r.ambiguos.length > 15 ? " …" : ""}` : ""}`;
                }, setPpRes)} />
              </div>
              <Resultado {...ppRes} />
            </Bloco>
          </TabsContent>

          <TabsContent value="contexto">
            <Bloco titulo="Dados de contexto (planilhas do banco SQL da empresa)" descricao={<>Usados na investigação das divergências. Cada envio <strong>substitui</strong> os dados anteriores por completo (são espelhos do sistema da empresa) — reenviar a versão mais atual é seguro, não duplica.</>}>
              <div className="divide-y rounded-md border">
                {(Object.keys(FONTES_CONTEXTO) as FonteContexto[]).map((f) => {
                  const cfg = FONTES_CONTEXTO[f]; const chave = "ctx_" + f;
                  return (
                    <div key={f} className="space-y-1.5 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-40 text-sm font-medium">{cfg.nome}</span>
                        <Arquivo arq={ctxArq[f] ?? null} setArq={(a) => setCtxArq({ ...ctxArq, [f]: a })} aba={ctxAba[f] ?? cfg.abaPadrao} setAba={(s) => setCtxAba({ ...ctxAba, [f]: s })} abaPadrao={cfg.abaPadrao} csv={false} />
                        <Botao chave={chave} ok={!!ctxArq[f]} onClick={() => rodar(chave, async (ctx) => {
                          const r = await importarContexto(f, ctxArq[f]!.planilha, ctxArq[f]!.nome, ctxAba[f] || null, ctx, setProg);
                          return `${cfg.nome}: ${un(r.linhas)} linhas importadas (substituição completa)${r.ignorados ? ` · ${un(r.ignorados)} ignoradas` : ""}.`;
                        }, (r) => setCtxRes((s) => ({ ...s, [f]: r })))} />
                        <span className="text-[11px] text-muted-foreground">aba padrão: {cfg.abaPadrao}</span>
                      </div>
                      <Resultado {...(ctxRes[f] ?? {})} />
                    </div>
                  );
                })}
              </div>
            </Bloco>
          </TabsContent>
        </Tabs>
        <Progresso ocupado={ocupado} prog={prog} />
      </DialogContent>
    </Dialog>
  </>;
}

// ───────────────────────── Mapeamento de Passivos ─────────────────────────

/** Botão do cabeçalho do Mapeamento de Passivos + diálogo do inventário sistêmico (ajustes oficiais) com o histórico. */
export function ImportarInventarioSistemicoDialog() {
  const pode = usePodeImportarAtlas();
  const [aberto, setAberto] = useState(false);
  const { qc, ocupado, prog, setProg, rodar, Botao } = useExecucao();
  const lotesAjQ = useQuery({ queryKey: ["atlas-lotes-ajuste"], enabled: aberto, queryFn: async () => ((await sb.from("atlas_lotes_ajuste_inventario").select("*").order("id", { ascending: false }).limit(50)).data ?? []) as any[] });
  const [ajArq, setAjArq] = useState<Arq>(null); const [ajAba, setAjAba] = useState(ABA_PADRAO_AJUSTES); const [ajRes, setAjRes] = useState<Res>({});

  async function desfazerAjuste(l: any) {
    if (!confirm(`Excluir a importação de inventário sistêmico #${l.id} (${l.arquivo_origem})?\n\nRemove as ${l.importadas ?? 0} linhas de ajuste criadas por ela — o Resultado de Inventário do Mapeamento de Passivos e do MBR é recalculado sem elas.`)) return;
    try { const n = await excluirLoteAjuste(l.id); toast.success(`Importação excluída: ${un(n)} linha(s) de ajuste removidas.`); }
    catch (e: any) { toast.error(e?.message ?? String(e)); }
    qc.invalidateQueries({ queryKey: ["atlas-lotes-ajuste"] }); qc.invalidateQueries({ queryKey: ["atlas-passivos"] });
  }

  if (!pode) return null;
  return <>
    <Button variant="outline" size="sm" className="gap-1" onClick={() => setAberto(true)}><Upload className="size-4" /> Importar inventário sistêmico</Button>
    <Dialog open={aberto} onOpenChange={(v) => !ocupado && setAberto(v)}>
      <DialogContent className="max-h-[88vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Upload className="size-5" />Importar inventário sistêmico · Mapeamento de Passivos</DialogTitle>
          <DialogDescription>Ajustes oficiais de inventário que formam o Resultado de Inventário deste módulo e do MBR.</DialogDescription>
        </DialogHeader>
        <Bloco titulo="Inventário sistêmico — ajustes oficiais de inventário" descricao={<>Planilha "Inventários" do sistema, aba <strong>Estoque</strong> (Id_Produto, Status, Id_Invent, Dt_Invent, Almox, Descricao, Id_Lote, Qtd, Cont1, Ajuste, Custo, Vlr_Total, Grupo, Obs, Inventário). Alimenta o <strong>Resultado de Inventário</strong> (Entradas − Saídas) do Mapeamento de Passivos e do MBR. Desde jul/2026 todo lançamento conta como ajuste; antes, só os marcados "Sim" na coluna Inventário. Pode reenviar a planilha acumulada: linha idêntica a uma já importada é ignorada, e o mesmo lançamento com custo novo só atualiza o custo.</>}>
          <div className="flex flex-wrap items-center gap-2">
            <Arquivo arq={ajArq} setArq={setAjArq} aba={ajAba} setAba={setAjAba} abaPadrao={ABA_PADRAO_AJUSTES} csv={false} />
            <Botao chave="aj" ok={!!ajArq} onClick={() => rodar("aj", async (ctx) => {
              const r = await importarAjustesInventario(ajArq!.planilha, ajArq!.nome, ajAba || null, ctx, setProg);
              const l = [
                `${r.loteId ? `Importação #${r.loteId}: ` : ""}${un(r.importadas)} de ${un(r.total)} linha(s) novas da aba "${r.aba}".`,
                `Contadas como ajuste de inventário: ${un(r.contadas)} (${brl(r.valorContado)}).`,
                `Fora do cálculo — coluna "Não" (já mapeada em Baixas): ${un(r.ignoradasNao)} · legado antes da separação Sim/Não: ${un(r.ignoradasLegado)}.`,
              ];
              if (r.duplicadasArquivo || r.duplicadasAnteriores) l.push(`Linhas idênticas ignoradas: ${un(r.duplicadasArquivo)} repetidas no próprio arquivo · ${un(r.duplicadasAnteriores)} já importadas antes.`);
              if (r.custosCorrigidos) l.push(`${un(r.custosCorrigidos)} lançamento(s) já existentes só tiveram o custo atualizado (variação líquida de ${brl(r.valorCorrecaoCusto)}).`);
              if (r.idsInventRepetidos.length) l.push(`Atenção: ${un(r.idsInventRepetidos.length)} Id_Invent já existiam de uma importação anterior, com valores diferentes — confira se não é envio duplicado.`);
              if (r.erros.length) l.push(`${r.erros.length} linha(s) com erro: ${r.erros.slice(0, 8).join(" | ")}${r.erros.length > 8 ? " …" : ""}`);
              return l.join("\n");
            }, setAjRes)} />
          </div>
          <Resultado {...ajRes} />
          <div className="max-h-[40vh] overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card"><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-2">#</th><th className="p-2">Quando</th><th className="p-2">Arquivo</th><th className="p-2">Por</th><th className="p-2 text-right">Linhas</th><th className="p-2 text-right">Contadas</th><th className="p-2 text-right">Valor contado</th><th className="p-2" /></tr></thead>
              <tbody>
                {(lotesAjQ.data ?? []).map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="p-2 text-xs">{l.id}</td>
                    <td className="whitespace-nowrap p-2 text-xs">{quando(l.criado_em)}</td>
                    <td className="max-w-[260px] truncate p-2 text-xs" title={l.arquivo_origem}>{l.arquivo_origem}</td>
                    <td className="p-2 text-xs">{l.criado_por || "—"}</td>
                    <td className="p-2 text-right text-xs">{un(l.importadas ?? 0)}</td>
                    <td className="p-2 text-right text-xs">{un(l.contadas_como_ajuste_inventario ?? 0)}</td>
                    <td className="p-2 text-right text-xs">{brl(Number(l.valor_total_ajustes_contados ?? 0))}</td>
                    <td className="p-2 text-right"><Button size="icon" variant="ghost" className="size-7" disabled={!!ocupado} onClick={() => desfazerAjuste(l)} title="Excluir esta importação"><Trash2 className="size-3.5" /></Button></td>
                  </tr>
                ))}
                {lotesAjQ.isLoading && <tr><td colSpan={8} className="p-4 text-center text-xs text-muted-foreground"><Loader2 className="mx-auto size-4 animate-spin" /></td></tr>}
                {!lotesAjQ.isLoading && !(lotesAjQ.data ?? []).length && <tr><td colSpan={8} className="p-4 text-center text-xs text-muted-foreground">Nenhuma importação de inventário sistêmico.</td></tr>}
              </tbody>
            </table>
          </div>
        </Bloco>
        <Progresso ocupado={ocupado} prog={prog} />
      </DialogContent>
    </Dialog>
  </>;
}
