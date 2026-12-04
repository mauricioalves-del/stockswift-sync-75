import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Download, FileSpreadsheet, ListChecks, Loader2, Mail, MapPin, Upload } from "lucide-react";
import * as XLSX from "xlsx";
import { LISTAS, enderecosPorSku, montarLista, nomeArquivo, planilha, type MovErp, type Saldo } from "../../../supabase/functions/lista-movimentados/logica";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchAll } from "@/lib/fetch-all";
import { carregarMovimentados } from "@/lib/farol-movimentados-carga";
import {
  ALMOX_FAROL, ORIGEM_SALDO, chaveSku, coberturaItens, diferencaConciliacao, saldoECustoPorSku, statusConciliacao, linhasPlanilhaErp, type LinhaErp, conciliacaoPorDia, diaSP, diasDaSemana, movimentoPelaConciliacao, movimentosPorDia, nivelServico, proximaSemana, semanaAnterior, situacaoDia,
  type AlmoxFarol, type StatusConc, type ConcDia, type ConcLinha, type Conferencia, type ItemMov, type MovLinha, type SituacaoDia,
} from "@/lib/farol-movimentados";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/gestao/farol-movimentados")({
  component: FarolMovimentadosPage,
  head: () => ({ meta: [{ title: "Farol de Processo · Conferência de Movimentados — Gestão" }] }),
});

const sb = supabase as any;
const META = 0.95;
const SEMANAS_TENDENCIA = 8;
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex"];
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(0)}%`);
const somaDias = (dia: string, n: number) => { const d = new Date(`${dia}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function FarolMovimentadosPage() {
  const hoje = diaSP(new Date());
  const [ref, setRef] = useState(hoje);
  const semana = diasDaSemana(ref);
  const ini = somaDias(semana[0], -7 * (SEMANAS_TENDENCIA - 1));
  const fim = semana[4];
  const navigate = useNavigate();
  const setAberto = (x: { almox: AlmoxFarol; dia: string }) => void navigate({ to: "/conferencia-movimentados/$almox/$dia", params: { almox: x.almox, dia: x.dia } });

  const q = useQuery({
    queryKey: ["farol-movimentados", ini, fim],
    queryFn: () => carregarMovimentados(ini, fim),
  });

  const porDia = useMemo(() => movimentosPorDia(q.data?.mov ?? []), [q.data?.mov]);
  const concPor = useMemo(() => conciliacaoPorDia(q.data?.conc ?? []), [q.data?.conc]);
  const confPor = useMemo(() => new Map<string, Conferencia>(((q.data?.conf ?? []) as Conferencia[]).map((c: Conferencia) => [`${c.almox}|${String(c.data_movimento).slice(0, 10)}`, c])), [q.data?.conf]);
  const sit = (a: AlmoxFarol, dia: string): SituacaoDia => situacaoDia(porDia.get(`${a}|${dia}`), concPor.get(`${a}|${dia}`), dia, hoje);
  const ultimaMov = useMemo(() => {
    const m = new Map<AlmoxFarol, string>();
    for (const k of porDia.keys()) { const [a, d] = k.split("|") as [AlmoxFarol, string]; if (!m.has(a) || d > m.get(a)!) m.set(a, d); }
    return m;
  }, [porDia]);

  const sitsSemana = ALMOX_FAROL.flatMap((a) => semana.map((d) => ({ a: a.id, d, s: sit(a.id, d) })));
  const geral = nivelServico(sitsSemana.map((x) => x.s));
  const divergencias = sitsSemana.reduce((acc, x) => acc + ("divergentes" in x.s ? x.s.divergentes : 0), 0);
  const falhas = sitsSemana.filter((x) => x.s.tipo === "FALHA" || x.s.tipo === "ATRASADO");
  const cobertura = coberturaItens(sitsSemana.map((x) => x.s));
  const [importando, setImportando] = useState(false);
  const [listaAberta, setListaAberta] = useState(false);
  const tendencia = Array.from({ length: SEMANAS_TENDENCIA }, (_, i) => diasDaSemana(somaDias(semana[0], -7 * (SEMANAS_TENDENCIA - 1 - i))));

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><ClipboardCheck className="size-6" /> Farol de Processo · Conferência de Movimentados</h1>
          <p className="text-sm text-muted-foreground">Almoxarifados Fábrica, Processo, Qualidade e Pará. Cruza todas as bases de movimentação ativas com a conciliação do indicador de Movimentados do Atlas: todo item movimentado num dia útil precisa ser conciliado (contagem × sistema) até o dia útil seguinte (D+1). Meta de nível de serviço: {pct(META)}.</p>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={() => setRef(semanaAnterior(ref))} aria-label="Semana anterior"><ChevronLeft className="size-4" /></Button>
          <span className="min-w-48 text-center text-sm font-semibold">Semana {dm(semana[0])} a {dm(semana[4])}</span>
          <Button variant="outline" size="icon" onClick={() => setRef(proximaSemana(ref))} disabled={semana[0] > hoje} aria-label="Próxima semana"><ChevronRight className="size-4" /></Button>
          {!semana.includes(hoje) && <Button variant="ghost" size="sm" onClick={() => setRef(hoje)}>Esta semana</Button>}
          <Button variant="outline" size="sm" className="ml-2 gap-1" onClick={() => setImportando(true)}><Upload className="size-4" />Importar movimentação (ERP)</Button>
          <Button variant="outline" size="sm" className="gap-1" onClick={() => setListaAberta(true)}><ListChecks className="size-4" />Lista de movimentados</Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Nível de serviço da semana" valor={pct(geral.nivel)} detalhe={`${geral.cumpridos} de ${geral.vencidos} dias movimentados conciliados no prazo · meta ${pct(META)}`} cor={geral.nivel === null ? "" : geral.nivel >= META ? "text-emerald-600" : geral.nivel >= 0.8 ? "text-amber-600" : "text-destructive"} />
        <Kpi titulo="Falhas de rotina" valor={String(geral.falhas)} detalhe="Dias movimentados sem conciliação no prazo" cor={geral.falhas ? "text-destructive" : "text-emerald-600"} />
        <Kpi titulo="Conferências atrasadas" valor={String(geral.atrasados)} detalhe="Upload do histórico depois do D+1 útil" cor={geral.atrasados ? "text-amber-600" : "text-emerald-600"} />
        <Kpi titulo="Cobertura de itens" valor={pct(cobertura.pct)} detalhe={`${cobertura.conciliados} de ${cobertura.itens} SKUs movimentados aparecem na conciliação · ${divergencias} divergência(s)`} cor={cobertura.pct === null ? "" : cobertura.pct >= 0.95 ? "text-emerald-600" : "text-amber-600"} />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Movimentado × Conciliado na semana</CardTitle>
          <CardDescription>Clique num dia para ver os itens movimentados, o que já foi conciliado no Atlas e registrar a conferência do restante.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {q.isLoading ? <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Carregando…</div> : (
            <Table>
              <TableHeader><TableRow><TableHead className="w-40" />{semana.map((d, i) => <TableHead key={d} className="text-center">{DIAS[i]} <span className="text-[10px] text-muted-foreground">{dm(d)}</span></TableHead>)}<TableHead className="text-center">Nível</TableHead></TableRow></TableHeader>
              <TableBody>
                {ALMOX_FAROL.map((a) => {
                  const sits = semana.map((d) => sit(a.id, d)); const n = nivelServico(sits);
                  return [
                    <TableRow key={a.id + "m"} className="bg-muted/30">
                      <TableCell className="text-xs text-muted-foreground">Movimentado</TableCell>
                      {semana.map((d, i) => { const it = porDia.get(`${a.id}|${d}`); return <TableCell key={d} className="text-center text-xs">{d > hoje ? "" : it?.length ? <span className="font-semibold">Sim <span className="font-normal text-muted-foreground">({it.length})</span></span> : <span className="text-muted-foreground">Não</span>}</TableCell>; })}
                      <TableCell />
                    </TableRow>,
                    <TableRow key={a.id + "c"} className="border-b-2">
                      <TableCell className="font-semibold">{a.nome}<span className={`block text-[10px] font-normal ${ultimaMov.get(a.id) && ultimaMov.get(a.id)! >= semana[0] ? "text-muted-foreground" : "text-amber-600"}`}>{ultimaMov.get(a.id) ? `movimento na base até ${dm(ultimaMov.get(a.id)!)}` : "sem movimento nas bases"}</span></TableCell>
                      {semana.map((d, i) => <TableCell key={d} className="p-1 text-center"><Celula s={sits[i]} futuro={d > hoje} onClick={() => setAberto({ almox: a.id, dia: d })} /></TableCell>)}
                      <TableCell className={`text-center font-semibold tabular-nums ${n.nivel === null ? "text-muted-foreground" : n.nivel >= META ? "text-emerald-600" : "text-destructive"}`}>{pct(n.nivel)}</TableCell>
                    </TableRow>,
                  ];
                })}
              </TableBody>
            </Table>
          )}
          <div className="flex flex-wrap gap-3 border-t p-3 text-[11px] text-muted-foreground">
            <span><b className="text-emerald-600">Sim</b> conferido e histórico enviado ao Atlas no prazo (abaixo: SKUs conciliados/movimentados)</span>
            <span><b className="text-amber-600">Atrasada</b> histórico enviado depois do D+1</span><span><b className="text-destructive">Não</b> movimentou e não houve upload até o prazo</span>
            <span><b className="text-sky-600">Pendente</b> dentro do prazo</span><span><b>—</b> sem movimentação nas bases (conciliado* = conciliado no Atlas sem movimento nas bases)</span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="size-4 text-destructive" />Possíveis falhas operacionais</CardTitle></CardHeader>
          <CardContent>
            {!falhas.length ? <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="size-4" />Nenhuma falha de rotina na semana.</p> : (
              <ul className="space-y-1.5 text-sm">{falhas.map((x) => {
                const nome = ALMOX_FAROL.find((a) => a.id === x.a)!.nome; const s = x.s as Exclude<SituacaoDia, { tipo: "SEM_MOV" }>;
                const texto = s.tipo === "FALHA" ? `movimentou ${s.itens} item(ns) e não teve upload de conferência até ${dm(s.prazo)}`
                  : s.tipo === "ATRASADO" ? `histórico enviado em ${s.em ? dm(diaSP(s.em)) : "—"}, depois do prazo (${dm(s.prazo)}) · ${s.conciliados}/${s.itens} SKUs`
                  : "";
                return <li key={x.a + x.d}><button type="button" className="text-left hover:underline" onClick={() => setAberto({ almox: x.a, dia: x.d })}><b>{nome}</b> · {DIAS[semana.indexOf(x.d)]} {dm(x.d)}: {texto}</button></li>;
              })}</ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Nível de serviço · últimas {SEMANAS_TENDENCIA} semanas</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Almox</TableHead>{tendencia.map((s) => <TableHead key={s[0]} className="text-center text-[11px]">{dm(s[0])}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{ALMOX_FAROL.map((a) => <TableRow key={a.id}><TableCell className="text-xs font-semibold">{a.nome}</TableCell>{tendencia.map((s) => { const n = nivelServico(s.map((d) => sit(a.id, d))); return <TableCell key={s[0]} className={`text-center text-xs tabular-nums ${n.nivel === null ? "text-muted-foreground" : n.nivel >= META ? "text-emerald-600" : "font-semibold text-destructive"}`}>{pct(n.nivel)}</TableCell>; })}</TableRow>)}</TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <p className="text-[11px] text-muted-foreground">
        Bases de movimentação lidas na janela: livro-caixa do Atlas ({q.data?.bases.brutas ?? 0} linhas, importado em <Link to="/atlas/painel" search={{ importar: true }} className="underline">Contagem Cíclica Fabril › Importar dados</Link>),
        planilha diária do ERP ({q.data?.bases.erp ?? 0}, em <Link to="/suprimentos/fefo/movimentacoes" className="underline">Controle FEFO › Importar Movimentação Diária</Link>) e movimentação por lote ({q.data?.bases.lote ?? 0}). Dias sem nenhuma dessas bases usam os itens da conciliação do Atlas como movimento ({q.data?.bases.atlas ?? 0} linhas).
        Conciliação = indicador de Movimentados do Atlas (itens sem divergência e divergências de origem movimentação).
        {" "}Últimas datas: {ALMOX_FAROL.map((a) => `${a.nome}: ${(q.data?.frescor ?? []).filter((f) => f[1] === a.id).map((f) => `${f[0]} ${f[2] ? dm(String(f[2]).slice(0, 10)) : "—"}`).join(", ")}`).join(" · ")}.
      </p>

      {importando && <ImportarErpDialog onClose={() => setImportando(false)} />}
      {listaAberta && <ListaMovimentadosDialog hoje={hoje} onClose={() => setListaAberta(false)} />}
    </div>
  );
}

function Kpi({ titulo, valor, detalhe, cor }: { titulo: string; valor: string; detalhe: string; cor: string }) {
  return <Card><CardContent className="space-y-1 p-4"><p className="text-xs text-muted-foreground">{titulo}</p><p className={`text-3xl font-bold tabular-nums ${cor}`}>{valor}</p><p className="text-[11px] text-muted-foreground">{detalhe}</p></CardContent></Card>;
}

function Celula({ s, futuro, onClick }: { s: SituacaoDia; futuro: boolean; onClick: () => void }) {
  if (futuro) return null;
  const cfg: Record<SituacaoDia["tipo"], { t: string; c: string }> = {
    SEM_MOV: { t: s.tipo === "SEM_MOV" && s.conciliados ? "Conciliado*" : "—", c: "text-muted-foreground" },
    PENDENTE: { t: "Pendente", c: "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200" },
    FALHA: { t: "Não", c: "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-200" },
    CONFERIDO: { t: "Sim", c: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" },
    ATRASADO: { t: "Atrasada", c: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200" },
    PARCIAL: { t: "Parcial", c: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200" },
  };
  const x = cfg[s.tipo];
  const sub = s.tipo === "SEM_MOV" ? (s.conciliados ? `${s.conciliados} itens` : "") : s.tipo === "PENDENTE" ? `até ${dm(s.prazo)}` : `${s.conciliados}/${s.itens}${s.divergentes ? ` · ${s.divergentes} div.` : ""}`;
  const clicavel = s.tipo !== "SEM_MOV" || s.conciliados > 0;
  return <button type="button" disabled={!clicavel} onClick={onClick} className={`w-full rounded px-1 py-1 text-xs font-semibold ${x.c} ${clicavel ? "hover:ring-1 hover:ring-primary" : "cursor-default"}`}>{x.t}{sub && <span className="block text-[10px] font-normal">{sub}</span>}</button>;
}

function ImportarErpDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [arquivo, setArquivo] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<LinhaErp[]>([]);
  const [erros, setErros] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  async function ler(f: File) {
    setArquivo(f.name); setLinhas([]); setErros([]);
    try {
      const wb = XLSX.read(await f.arrayBuffer());
      const aba = wb.SheetNames.find((n) => n.trim().toLowerCase() === "planilha2") ?? wb.SheetNames[0];
      const r = linhasPlanilhaErp(XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[aba], { defval: "" }));
      if (!r.linhas.length) r.erros.unshift(`Nenhuma linha válida na aba "${aba}" (colunas esperadas: id_produto, descricao, Data, doc, desc_movimento, desc_almox, qtd, id_lote).`);
      setLinhas(r.linhas); setErros(r.erros.slice(0, 20));
    } catch (e) { setErros([(e as Error).message]); }
  }
  const resumo = useMemo(() => {
    const m = new Map<string, { almox: string; dias: Set<string>; linhas: number; skus: Set<string> }>();
    for (const l of linhas) {
      const k = l.almox ?? "OUTROS"; const x = m.get(k) ?? { almox: k, dias: new Set(), linhas: 0, skus: new Set() };
      x.dias.add(l.data); x.linhas++; x.skus.add(l.id_produto); m.set(k, x);
    }
    return [...m.values()];
  }, [linhas]);
  async function importar() {
    setSalvando(true);
    try {
      const pares = [...new Map(linhas.map((l) => [`${l.desc_almox}|${l.data}`, { desc_almox: l.desc_almox, data: l.data }])).values()];
      const { error: e1 } = await sb.rpc("limpar_movimentacoes_erp", { p_pares: pares });
      if (e1) throw e1;
      const payload = linhas.map((l) => ({ ...l, arquivo }));
      for (let i = 0; i < payload.length; i += 500) {
        const { error } = await sb.from("movimentacoes_erp").insert(payload.slice(i, i + 500));
        if (error) throw error;
      }
      toast.success(`${payload.length} movimentações importadas`, { description: `${pares.length} combinação(ões) de almoxarifado e dia atualizadas.` });
      await qc.invalidateQueries({ queryKey: ["farol-movimentados"] }); onClose();
    } catch (e: any) { toast.error(e?.message ?? "Falha ao importar"); } finally { setSalvando(false); }
  }
  const nome = (id: string) => ALMOX_FAROL.find((a) => a.id === id)?.nome ?? "Outros almoxarifados (não entram no farol)";
  return <Dialog open onOpenChange={(o) => !o && !salvando && onClose()}>
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><FileSpreadsheet className="size-5" />Importar movimentação do ERP</DialogTitle>
        <DialogDescription>Planilha com a aba "Planilha2" (id_produto, descricao, Data, doc, desc_movimento, desc_almox, qtd, id_lote). Pode conter vários dias; reimportar substitui o mesmo almoxarifado e dia. Não altera o FEFO.</DialogDescription>
      </DialogHeader>
      <Input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void ler(f); }} />
      {resumo.length > 0 && <Table>
        <TableHeader><TableRow><TableHead>Almoxarifado</TableHead><TableHead>Dias</TableHead><TableHead className="text-right">Linhas</TableHead><TableHead className="text-right">SKUs</TableHead></TableRow></TableHeader>
        <TableBody>{resumo.map((r) => <TableRow key={r.almox} className={r.almox === "OUTROS" ? "text-muted-foreground" : ""}>
          <TableCell className="text-xs font-semibold">{nome(r.almox)}</TableCell>
          <TableCell className="text-xs">{[...r.dias].sort().map(dm).join(", ")}</TableCell>
          <TableCell className="text-right text-xs tabular-nums">{r.linhas.toLocaleString("pt-BR")}</TableCell>
          <TableCell className="text-right text-xs tabular-nums">{r.skus.size}</TableCell></TableRow>)}</TableBody>
      </Table>}
      {erros.length > 0 && <ul className="max-h-24 overflow-auto text-xs text-destructive">{erros.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      <DialogFooter>
        <Button variant="ghost" onClick={onClose} disabled={salvando}>Cancelar</Button>
        <Button onClick={() => void importar()} disabled={salvando || !linhas.length}>{salvando && <Loader2 className="size-4 animate-spin" />}Importar {linhas.length ? `${linhas.length.toLocaleString("pt-BR")} linhas` : ""}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** Gera as listas de contagem (Geral, Processo, Qualidade, Pará) no formato das planilhas de Movimentação. Envio automático: 22h, dias úteis. */
function ListaMovimentadosDialog({ hoje, onClose }: { hoje: string; onClose: () => void }) {
  const [dia, setDia] = useState(hoje);
  const [ocupado, setOcupado] = useState<null | "baixar" | "enviar">(null);
  const [resultado, setResultado] = useState<{ almox: string; linhas: number }[] | null>(null);
  // Baixar: gera no próprio navegador (mesma lógica da função das 22h). Enviar: usa a função do servidor.
  async function baixar() {
    const [movs, saldos, grupos] = await Promise.all([
      fetchAll<MovErp>((f, t) => sb.from("movimentacoes_erp").select("data, desc_almox, id_produto, descricao, doc, desc_movimento, qtd").eq("data", dia).range(f, t)),
      fetchAll<any>((f, t) => sb.from("estoque_sistemico").select("id_produto, origem, quantidade, id_local, unidade, custo_unitario").in("origem", LISTAS.map((l) => l.saldo)).range(f, t)),
      fetchAll<any>((f, t) => sb.from("grupo_produtos").select("codigo_produto, grupo").range(f, t)),
    ]);
    if (!movs.length) { toast.warning(`Nenhuma movimentação do ERP importada para ${dm(dia)}. Importe a planilha primeiro.`); setResultado(LISTAS.map((l) => ({ almox: l.arquivo, linhas: 0 }))); return; }
    const un = (r: any) => (/^(KG|PC|UN|UND|UNI|LT|CX|G|ML|L)$/i.test(String(r.id_local ?? "")) ? String(r.id_local).toUpperCase() : (r.unidade || null));
    const sal: Saldo[] = saldos.map((r) => ({ id_produto: r.id_produto, almox: r.origem, quantidade: Number(r.quantidade) || 0, unidade: un(r), custo: r.custo_unitario ?? null }));
    const mapa = new Map<string, string>(grupos.map((g) => [String(g.codigo_produto).replace(/^0+/, ""), g.grupo]));
    const res: { almox: string; linhas: number }[] = [];
    for (const l of LISTAS) {
      const { data: pos } = await sb.rpc("wms_posicoes", { p_almox: l.saldo, p_codigos: null });
      const linhas = montarLista(l.id, dia, movs, sal, mapa, enderecosPorSku((pos ?? []) as { codigo_produto: string; endereco: string }[]));
      res.push({ almox: l.arquivo, linhas: linhas.length });
      if (!linhas.length) continue;
      const p = planilha(linhas);
      const ws: XLSX.WorkSheet = XLSX.utils.aoa_to_sheet([p.cabecalho]);
      p.linhas.forEach((row, i) => row.forEach((v, c) => {
        const ref = XLSX.utils.encode_cell({ r: i + 1, c });
        if (v && typeof v === "object") ws[ref] = { t: "s", f: (v as { f: string }).f } as any;
        else if (v === null) return;
        else if (c === 1) ws[ref] = { t: "d", v: new Date(`${v}T12:00:00`), z: "dd/mm/yyyy" } as any;
        else ws[ref] = (typeof v === "number" ? { t: "n", v } : { t: "s", v: String(v) }) as any;
      }));
      ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: p.linhas.length, c: p.cabecalho.length - 1 } });
      ws["!cols"] = [{ wch: 20 }, { wch: 11 }, { wch: 13 }, { wch: 42 }, { wch: 6 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 24 }, { wch: 10 }, { hidden: true }, { wch: 16 }];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Movimentados");
      XLSX.writeFile(wb, nomeArquivo(l.id, dia));
    }
    setResultado(res);
  }
  async function executar(acao: "baixar" | "enviar") {
    setOcupado(acao);
    try {
      if (acao === "baixar") { await baixar(); return; }
      const { data, error } = await supabase.functions.invoke("lista-movimentados", { body: { acao, data: dia } });
      if (error) throw new Error("O envio por e-mail ainda não está disponível: a função lista-movimentados precisa ser publicada no Lovable. Enquanto isso, use \"Baixar listas\".");
      if (!data?.ok) throw new Error(data?.error ?? "Falha ao enviar as listas");
      setResultado(data.listas.map((l: any) => ({ almox: l.almox, linhas: l.linhas })));
      toast.success(`Listas enviadas para ${data.destinatarios.length} destinatário(s)`);
    } catch (e: any) { toast.error(e?.message ?? "Falha ao gerar as listas"); } finally { setOcupado(null); }
  }
  return <Dialog open onOpenChange={(o) => !o && !ocupado && onClose()}>
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><ListChecks className="size-5" />Lista de movimentados para contagem</DialogTitle>
        <DialogDescription>Mesmo formato das planilhas "Movimentação - Geral / Processo / Qualidade / Pará": itens movimentados no dia (planilha do ERP importada aqui) com o saldo atual do sistema. O envio por e-mail é automático às 22h dos dias úteis: cada lista vai para os cadastrados em Cadastros › E-mails com a finalidade do seu almoxarifado ("Lista de Movimentados - Fabrica", "- Processo", "- Qualidade" ou "- Pará").</DialogDescription>
      </DialogHeader>
      <label className="text-xs font-semibold text-muted-foreground">Dia da movimentação
        <Input type="date" value={dia} max={hoje} onChange={(e) => e.target.value && setDia(e.target.value)} className="mt-1 w-44" />
      </label>
      {resultado && <ul className="text-sm">{resultado.map((r) => <li key={r.almox} className="flex justify-between border-b py-1"><span>{r.almox}</span><span className="text-muted-foreground">{r.linhas ? `${r.linhas} SKU(s)` : "sem movimentação"}</span></li>)}</ul>}
      <DialogFooter>
        <Button variant="ghost" onClick={onClose} disabled={!!ocupado}>Fechar</Button>
        <Button variant="outline" onClick={() => void executar("enviar")} disabled={!!ocupado}>{ocupado === "enviar" ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}Enviar por e-mail agora</Button>
        <Button onClick={() => void executar("baixar")} disabled={!!ocupado}>{ocupado === "baixar" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}Baixar listas</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
