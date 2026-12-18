import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BrainCircuit, Loader2, Radar, RefreshCw, Send, ThumbsDown, ThumbsUp, Lock, BookOpen, Plus, ExternalLink, MessageSquarePlus, ListChecks, Check, X, Sparkles, Presentation, Mic, MicOff, Square, AudioLines } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useRole } from "@/hooks/useRole";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MarkdownSimples } from "@/components/ia-controle/MarkdownSimples";
import { decidirProposta, gerarPlanoAcao, perguntarIaControle, registrarFeedbackIa, rodarRadarAgora } from "@/lib/ia-controle.functions";
import { gerarApresentacaoIa } from "@/lib/ia-controle-pptx";
import { interpretar, paraFala, trechoFalado, ESTILOS_VOZ, type EstiloVoz } from "@/lib/ia-controle-voz";
import { useVozAssistente } from "@/hooks/useVozAssistente";

export const Route = createFileRoute("/_authenticated/ia-controle")({
  component: IaControlePage,
  head: () => ({ meta: [{ title: "IA de Controle | Stock Savvy" }, { name: "description", content: "Especialista em controle: radar de atenção, análises e aprendizado." }] }),
});

type PontoRadar = {
  id: string; data: string; chave: string; pilar: string; titulo: string; descricao: string; severidade: 1 | 2 | 3;
  origem: "regra" | "anomalia" | "previsao"; link: string | null; prioridade: number; peso: number; status: string;
};
type Msg = { id?: string; papel: "user" | "assistant"; conteudo: string; consultas?: number };

const SEV: Record<number, { rot: string; cls: string }> = {
  3: { rot: "Crítico", cls: "bg-red-600 text-white" },
  2: { rot: "Atenção", cls: "bg-amber-500 text-white" },
  1: { rot: "Acompanhar", cls: "bg-sky-600 text-white" },
};
const ORIGEM: Record<string, string> = { regra: "Regra", anomalia: "Anomalia", previsao: "Previsão" };
const SUGESTOES = [
  "Quais são os 5 maiores riscos de perda financeira hoje e o que fazer em cada um?",
  "Monte um plano de ação para reduzir o valor de lotes que vencem nos próximos 30 dias.",
  "A ruptura das lojas está melhorando ou piorando? Projete os próximos 7 dias.",
  "O que precisa estar resolvido antes da auditoria de inventário de 26/01?",
];

function IaControlePage() {
  const { isAdmin, loading } = useRole();
  if (loading) return <div className="p-8 flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Carregando…</div>;
  if (!isAdmin) return (
    <div className="p-10 max-w-lg mx-auto text-center space-y-2">
      <Lock className="size-8 mx-auto text-muted-foreground" />
      <h1 className="text-lg font-semibold">Acesso restrito</h1>
      <p className="text-sm text-muted-foreground">A IA de Controle é exclusiva de administradores.</p>
    </div>
  );
  return <Conteudo />;
}

function Conteudo() {
  const [aba, setAba] = useState("radar");
  const qc = useQueryClient();
  // ---- chat (estado aqui para a voz poder perguntar) ----
  const [conversaId, setConversaId] = useState(() => crypto.randomUUID());
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [pensando, setPensando] = useState(false);
  const perguntarFn = useServerFn(perguntarIaControle);
  const rodarFn = useServerFn(rodarRadarAgora);
  const [nome, setNome] = useState(() => { try { return localStorage.getItem("ia-controle-nome") || "Controle"; } catch { return "Controle"; } });
  function salvarNome(n: string) { setNome(n); try { localStorage.setItem("ia-controle-nome", n); } catch { /* sem storage */ } }
  const [estilo, setEstilo] = useState<EstiloVoz>(() => { try { return (localStorage.getItem("ia-controle-estilo") as EstiloVoz) || "natural"; } catch { return "natural"; } });
  function salvarEstilo(e: EstiloVoz) { setEstilo(e); try { localStorage.setItem("ia-controle-estilo", e); } catch { /* sem storage */ } }

  async function perguntar(pergunta: string, porVoz = false) {
    const q = pergunta.trim();
    if (!q || pensando) return;
    setMsgs((m) => [...m, { papel: "user", conteudo: q }]); setPensando(true);
    if (porVoz) voz.marcarPensando(true);
    try {
      const r = await perguntarFn({ data: { conversaId, pergunta: q, voz: porVoz } });
      setMsgs((m) => [...m, { id: r.id, papel: "assistant", conteudo: r.resposta, consultas: r.consultas }]);
      if (porVoz) voz.falar(trechoFalado(r.resposta));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Falha na análise.";
      setMsgs((m) => [...m, { papel: "assistant", conteudo: `⚠️ ${msg}` }]);
      if (porVoz) voz.falar(`Não consegui concluir. ${msg}`);
    } finally { setPensando(false); if (porVoz) voz.marcarPensando(false); }
  }
  function novaConversa() { setConversaId(crypto.randomUUID()); setMsgs([]); }

  async function ultimoRadar() {
    const sb = supabase as any;
    const { data: exec } = await sb.from("ia_controle_execucoes").select("data, resumo").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!exec) return { exec: null, pontos: [] as PontoRadar[] };
    const { data } = await sb.from("ia_controle_radar").select("titulo, severidade, status").eq("data", exec.data).order("prioridade", { ascending: false });
    return { exec, pontos: (data ?? []) as PontoRadar[] };
  }

  // ---- voz: palavra de ativação → roteador de intenções → ação local ou pergunta à analista ----
  const voz = useVozAssistente({
    nome,
    estilo,
    aoFalarComigo: async (texto) => {
      const it = interpretar(texto);
      switch (it.tipo) {
        case "vazio": return;
        case "parar": voz.pararFala(); return;
        case "repetir": voz.repetir(); return;
        case "abrir_aba": setAba(it.aba); voz.falar({ radar: "Abrindo o radar.", planos: "Abrindo os planos de ação.", chat: "Pode perguntar.", memoria: "Abrindo o que eu aprendi." }[it.aba]); return;
        case "nova_conversa": novaConversa(); setAba("chat"); voz.falar("Nova conversa iniciada."); return;
        case "ler_resumo": {
          const { exec } = await ultimoRadar();
          voz.falar(exec?.resumo ? paraFala(exec.resumo) : "O radar ainda não rodou hoje. Diga: rodar o radar.");
          return;
        }
        case "criticos": {
          const { pontos } = await ultimoRadar();
          const crit = pontos.filter((p) => p.severidade === 3 && p.status !== "resolvido" && p.status !== "descartado");
          voz.falar(crit.length ? `São ${crit.length} pontos críticos. ${crit.slice(0, 4).map((p, i) => `${i + 1}: ${paraFala(p.titulo)}.`).join(" ")}` : "Nenhum ponto crítico em aberto no último radar.");
          setAba("radar");
          return;
        }
        case "rodar_radar": {
          setAba("radar"); voz.marcarPensando(true);
          try {
            const r = await rodarFn();
            qc.invalidateQueries({ queryKey: ["ia-controle-radar"] });
            voz.falar(r.ok ? `Radar atualizado: ${r.pontos} pontos de atenção, ${r.criticos} críticos. Quer que eu leia o resumo?` : `Não consegui rodar o radar. ${r.error ?? ""}`);
          } catch (e) { voz.falar(`Falha ao rodar o radar. ${e instanceof Error ? e.message : ""}`); }
          return;
        }
        case "apresentacao": {
          voz.marcarPensando(true);
          try { await gerarApresentacaoIa(); voz.falar("Apresentação gerada. O arquivo foi baixado."); }
          catch (e) { voz.falar(e instanceof Error ? e.message : "Não consegui gerar a apresentação."); }
          return;
        }
        case "pergunta": setAba("chat"); await perguntar(it.texto, true); return;
      }
    },
  });

  return (
    <div className="space-y-4 p-1">
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-primary/10 p-2"><BrainCircuit className="size-6 text-primary" /></div>
        <div>
          <h1 className="text-2xl font-bold leading-tight">IA de Controle</h1>
          <p className="text-xs text-muted-foreground">Especialista em controle: vigia os processos, explica os números e propõe soluções. Aprende com o seu feedback.</p>
        </div>
      </div>
      <BarraVoz voz={voz} nome={nome} onNome={salvarNome} estilo={estilo} onEstilo={salvarEstilo} />
      <Tabs value={aba} onValueChange={setAba}>
        <TabsList>
          <TabsTrigger value="radar"><Radar className="size-4 mr-1" /> Radar de atenção</TabsTrigger>
          <TabsTrigger value="planos"><ListChecks className="size-4 mr-1" /> Planos de ação</TabsTrigger>
          <TabsTrigger value="chat"><MessageSquarePlus className="size-4 mr-1" /> Analista</TabsTrigger>
          <TabsTrigger value="memoria"><BookOpen className="size-4 mr-1" /> O que a IA aprendeu</TabsTrigger>
        </TabsList>
        <TabsContent value="radar"><RadarAba irParaPlanos={() => setAba("planos")} /></TabsContent>
        <TabsContent value="planos"><PlanosAba /></TabsContent>
        <TabsContent value="chat"><ChatAba msgs={msgs} pensando={pensando} perguntar={(q) => perguntar(q)} novaConversa={novaConversa} /></TabsContent>
        <TabsContent value="memoria"><MemoriaAba /></TabsContent>
      </Tabs>
    </div>
  );
}

// ---------------- Radar ----------------
function RadarAba({ irParaPlanos }: { irParaPlanos: () => void }) {
  const qc = useQueryClient();
  const rodarFn = useServerFn(rodarRadarAgora);
  const [rodando, setRodando] = useState(false);
  const [gerandoPpt, setGerandoPpt] = useState(false);
  const q = useQuery({
    queryKey: ["ia-controle-radar"],
    queryFn: async () => {
      const sb = supabase as any;
      const { data: exec } = await sb.from("ia_controle_execucoes").select("data, resumo, pontos, falhas, created_at").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!exec) return { exec: null, pontos: [] as PontoRadar[] };
      const { data } = await sb.from("ia_controle_radar").select("*").eq("data", exec.data).order("prioridade", { ascending: false });
      return { exec, pontos: (data ?? []) as PontoRadar[] };
    },
  });
  async function rodar() {
    setRodando(true);
    try {
      const r = await rodarFn();
      if (!r.ok) throw new Error(r.error);
      toast.success(`Radar atualizado: ${r.pontos} ponto(s), ${r.criticos} crítico(s)`);
      if (r.falhas?.length) toast.warning(`Alguns detectores falharam: ${r.falhas.join(" · ").slice(0, 200)}`);
      qc.invalidateQueries({ queryKey: ["ia-controle-radar"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao rodar o radar"); } finally { setRodando(false); }
  }
  async function mudarStatus(p: PontoRadar, status: string) {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await (supabase as any).from("ia_controle_radar").update({ status, status_por: u.user?.id, status_em: new Date().toISOString() }).eq("id", p.id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["ia-controle-radar"] });
  }
  const exec = q.data?.exec;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {exec ? `Última varredura: ${new Date(exec.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · roda sozinha todo dia às 7h` : "O radar ainda não rodou."}
        </p>
        <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!exec || gerandoPpt} onClick={async () => {
          setGerandoPpt(true);
          try { await gerarApresentacaoIa(); toast.success("Apresentação gerada"); } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar"); } finally { setGerandoPpt(false); }
        }}>{gerandoPpt ? <Loader2 className="size-4 animate-spin mr-1" /> : <Presentation className="size-4 mr-1" />} Gerar apresentação</Button>
        <Button size="sm" onClick={rodar} disabled={rodando}>{rodando ? <Loader2 className="size-4 animate-spin mr-1" /> : <RefreshCw className="size-4 mr-1" />} Rodar radar agora</Button>
        </div>
      </div>
      {exec?.resumo && (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-semibold uppercase text-muted-foreground mb-1">Resumo executivo</p>
          <MarkdownSimples texto={exec.resumo} />
        </div>
      )}
      {q.isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : (q.data?.pontos ?? []).length === 0 && exec ? (
        <p className="text-sm text-muted-foreground">Nenhum ponto de atenção na última varredura.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {(q.data?.pontos ?? []).map((p) => <CardPonto key={p.id} p={p} onStatus={mudarStatus} onPlano={irParaPlanos} />)}
        </div>
      )}
    </div>
  );
}

function CardPonto({ p, onStatus, onPlano }: { p: PontoRadar; onStatus: (p: PontoRadar, s: string) => void; onPlano: () => void }) {
  const qc = useQueryClient();
  const planoFn = useServerFn(gerarPlanoAcao);
  const [planejando, setPlanejando] = useState(false);
  async function plano() {
    setPlanejando(true);
    try {
      const r = await planoFn({ data: { radarId: p.id } });
      toast.success(`Plano com ${r.acoes} ação(ões) proposto. Revise e aprove.`);
      qc.invalidateQueries({ queryKey: ["ia-controle-propostas"] }); qc.invalidateQueries({ queryKey: ["ia-controle-radar"] });
      onPlano();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar o plano"); } finally { setPlanejando(false); }
  }
  const [comentando, setComentando] = useState<null | 1 | -1>(null);
  const [comentario, setComentario] = useState("");
  const [dado, setDado] = useState<null | 1 | -1>(null);
  const fbFn = useServerFn(registrarFeedbackIa);
  async function enviar(nota: 1 | -1, texto?: string) {
    try {
      const r = await fbFn({ data: { alvo_tipo: "radar", alvo_id: p.id, chave: p.chave, nota, comentario: texto || undefined } });
      setDado(nota); setComentando(null); setComentario("");
      toast.success(r.licao ? "Obrigado! A IA guardou essa orientação." : "Feedback registrado: o peso deste alerta vai se ajustar.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao registrar"); }
  }
  const sev = SEV[p.severidade];
  return (
    <div className={`rounded-xl border bg-card p-4 space-y-2 ${p.status === "resolvido" || p.status === "descartado" ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${sev.cls}`}>{sev.rot}</span>
        <Badge variant="outline">{p.pilar}</Badge>
        <Badge variant="secondary">{ORIGEM[p.origem]}</Badge>
        {p.peso !== 1 && <span className="text-[11px] text-muted-foreground" title="Peso ajustado pelo feedback dos administradores">peso {Number(p.peso).toFixed(2)}</span>}
      </div>
      <p className="font-semibold leading-snug">{p.titulo}</p>
      <p className="text-sm text-muted-foreground">{p.descricao}</p>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {p.link && <a href={p.link} className="inline-flex items-center gap-1 text-xs text-primary underline"><ExternalLink className="size-3" /> Abrir no sistema</a>}
        <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={plano} disabled={planejando}>
          {planejando ? <Loader2 className="size-3.5 animate-spin mr-1" /> : <Sparkles className="size-3.5 mr-1" />} {planejando ? "Investigando…" : "Gerar plano de ação"}
        </Button>
        <select value={p.status} onChange={(e) => onStatus(p, e.target.value)} className="ml-auto rounded-md border bg-background px-2 py-1 text-xs">
          <option value="novo">Novo</option><option value="em_analise">Em análise</option><option value="resolvido">Resolvido</option><option value="descartado">Descartado</option>
        </select>
        <Button size="icon" variant={dado === 1 ? "default" : "outline"} className="size-7" title="Útil" onClick={() => enviar(1)}><ThumbsUp className="size-3.5" /></Button>
        <Button size="icon" variant={dado === -1 ? "default" : "outline"} className="size-7" title="Não útil / corrigir" onClick={() => setComentando(-1)}><ThumbsDown className="size-3.5" /></Button>
      </div>
      {comentando && (
        <div className="space-y-1.5">
          <Textarea rows={2} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Opcional: o que está errado ou como a IA deve tratar este alerta? (vira orientação permanente)" />
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="ghost" onClick={() => setComentando(null)}>Cancelar</Button>
            <Button size="sm" onClick={() => enviar(-1, comentario.trim())}>Enviar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Chat analista ----------------
function ChatAba({ msgs, pensando, perguntar: enviar, novaConversa }: { msgs: Msg[]; pensando: boolean; perguntar: (q: string) => void; novaConversa: () => void }) {
  const [texto, setTexto] = useState("");
  const fimRef = useRef<HTMLDivElement>(null);
  useEffect(() => { fimRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, pensando]);
  function perguntar(p?: string) {
    const q = (p ?? texto).trim();
    if (!q || pensando) return;
    setTexto(""); enviar(q);
  }

  return (
    <div className="rounded-xl border bg-card flex flex-col h-[70vh]">
      <div className="flex items-center justify-between border-b px-4 py-2">
        <p className="text-xs text-muted-foreground">A IA consulta os dados do sistema com o seu acesso; todo número vem de uma consulta.</p>
        <Button size="sm" variant="ghost" onClick={novaConversa}><Plus className="size-4 mr-1" /> Nova conversa</Button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {msgs.length === 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {SUGESTOES.map((s) => <button key={s} onClick={() => perguntar(s)} className="rounded-lg border p-3 text-left text-sm hover:bg-muted">{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => m.papel === "user" ? (
          <div key={i} className="ml-auto max-w-[80%] rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground whitespace-pre-wrap">{m.conteudo}</div>
        ) : (
          <RespostaIA key={i} m={m} />
        ))}
        {pensando && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Analisando os dados…</div>}
        <div ref={fimRef} />
      </div>
      <form className="border-t p-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); perguntar(); }}>
        <Textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Pergunte sobre estoque, perdas, inventário, baixas, ruptura…"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); perguntar(); } }} className="resize-none" />
        <Button type="submit" disabled={pensando || !texto.trim()} className="self-end"><Send className="size-4" /></Button>
      </form>
    </div>
  );
}

function RespostaIA({ m }: { m: Msg }) {
  const [dado, setDado] = useState<null | 1 | -1>(null);
  const [corrigindo, setCorrigindo] = useState(false);
  const [correcao, setCorrecao] = useState("");
  const fbFn = useServerFn(registrarFeedbackIa);
  async function enviar(nota: 1 | -1, texto?: string) {
    if (!m.id) return;
    try {
      const r = await fbFn({ data: { alvo_tipo: "resposta", alvo_id: m.id, chave: "chat", nota, comentario: texto || undefined } });
      setDado(nota); setCorrigindo(false); setCorrecao("");
      toast.success(r.licao ? "A IA guardou essa correção para as próximas análises." : "Obrigado pelo feedback.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao registrar"); }
  }
  return (
    <div className="max-w-[90%] rounded-xl border bg-background px-3 py-2">
      <MarkdownSimples texto={m.conteudo} />
      {m.id && (
        <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
          {m.consultas ? <span>{m.consultas} consulta(s) aos dados</span> : null}
          <Button size="icon" variant={dado === 1 ? "default" : "ghost"} className="size-6 ml-auto" onClick={() => enviar(1)} title="Boa resposta"><ThumbsUp className="size-3" /></Button>
          <Button size="icon" variant={dado === -1 ? "default" : "ghost"} className="size-6" onClick={() => setCorrigindo(true)} title="Corrigir"><ThumbsDown className="size-3" /></Button>
        </div>
      )}
      {corrigindo && (
        <div className="mt-2 space-y-1.5">
          <Textarea rows={2} value={correcao} onChange={(e) => setCorrecao(e.target.value)} placeholder="O que estava errado? Ex.: 'Valor de baixa de degustação não é perda; trate separado.' (vira orientação permanente)" />
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="ghost" onClick={() => setCorrigindo(false)}>Cancelar</Button>
            <Button size="sm" onClick={() => enviar(-1, correcao.trim())}>Enviar</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Memória (lições) ----------------
function MemoriaAba() {
  const qc = useQueryClient();
  const [nova, setNova] = useState("");
  const q = useQuery({
    queryKey: ["ia-controle-memoria"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("ia_controle_memoria").select("id, texto, origem, ativo, created_at").order("created_at", { ascending: false });
      if (error) throw error;
      return data as { id: string; texto: string; origem: string; ativo: boolean; created_at: string }[];
    },
  });
  const fb = useQuery({
    queryKey: ["ia-controle-pesos"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("ia_controle_feedback").select("chave, nota").eq("alvo_tipo", "radar");
      const m = new Map<string, { pos: number; neg: number }>();
      for (const f of (data ?? []) as { chave: string; nota: number }[]) { const a = m.get(f.chave) ?? { pos: 0, neg: 0 }; if (f.nota > 0) a.pos++; else a.neg++; m.set(f.chave, a); }
      return [...m.entries()].map(([chave, v]) => ({ chave, ...v })).sort((a, b) => b.pos + b.neg - (a.pos + a.neg));
    },
  });
  async function adicionar() {
    const t = nova.trim();
    if (t.length < 3) return;
    const { error } = await (supabase as any).from("ia_controle_memoria").insert({ texto: t, origem: "manual" });
    if (error) toast.error(error.message); else { setNova(""); qc.invalidateQueries({ queryKey: ["ia-controle-memoria"] }); }
  }
  async function alternar(id: string, ativo: boolean) {
    const { error } = await (supabase as any).from("ia_controle_memoria").update({ ativo }).eq("id", id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["ia-controle-memoria"] });
  }
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <div className="md:col-span-2 rounded-xl border bg-card p-4 space-y-3">
        <div>
          <p className="font-semibold">Orientações aprendidas</p>
          <p className="text-xs text-muted-foreground">Toda correção que você faz vira uma orientação aplicada nas próximas análises e no resumo do radar. Você também pode ensinar diretamente.</p>
        </div>
        <div className="flex gap-2">
          <Textarea rows={2} value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Ex.: Almoxarifado Pará usa custo contábil do Pará. Priorize perdas acima de R$ 1.000." />
          <Button onClick={adicionar} className="self-end">Ensinar</Button>
        </div>
        <ul className="divide-y">
          {(q.data ?? []).map((l) => (
            <li key={l.id} className={`flex items-start gap-3 py-2 ${l.ativo ? "" : "opacity-50"}`}>
              <div className="flex-1 text-sm">{l.texto}<div className="text-[11px] text-muted-foreground">{l.origem === "correcao" ? "Aprendido de uma correção" : "Ensinado manualmente"} · {new Date(l.created_at).toLocaleDateString("pt-BR")}</div></div>
              <Button size="sm" variant="outline" onClick={() => alternar(l.id, !l.ativo)}>{l.ativo ? "Desativar" : "Reativar"}</Button>
            </li>
          ))}
          {q.data?.length === 0 && <li className="py-2 text-sm text-muted-foreground">Nenhuma orientação ainda.</li>}
        </ul>
      </div>
      <div className="rounded-xl border bg-card p-4 space-y-2">
        <p className="font-semibold">Relevância dos alertas</p>
        <p className="text-xs text-muted-foreground">👍 aumenta e 👎 diminui o peso de cada tipo de alerta na priorização do radar.</p>
        <ul className="text-sm space-y-1">
          {(fb.data ?? []).map((f) => <li key={f.chave} className="flex justify-between gap-2"><span className="font-mono text-xs">{f.chave}</span><span>👍 {f.pos} · 👎 {f.neg}</span></li>)}
          {fb.data?.length === 0 && <li className="text-muted-foreground text-xs">Sem avaliações ainda.</li>}
        </ul>
      </div>
    </div>
  );
}


// ---------------- Planos de ação ----------------
type Proposta = {
  id: string; plano_id: string; radar_id: string | null; diagnostico: string | null; titulo: string; descricao: string; area: string | null;
  prioridade: "Alta" | "Media" | "Baixa"; prazo: string | null; indicador: string | null; status: "proposta" | "aprovada" | "rejeitada";
  motivo_rejeicao: string | null; tarefa_id: string | null; created_at: string;
  tarefa?: { status: string; data_prevista: string | null; responsavel_label: string | null; concluido_em: string | null } | null;
};
const hojeISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

function PlanosAba() {
  const qc = useQueryClient();
  const planoFn = useServerFn(gerarPlanoAcao);
  const [tema, setTema] = useState("");
  const [gerando, setGerando] = useState(false);
  const q = useQuery({
    queryKey: ["ia-controle-propostas"],
    queryFn: async () => {
      const sb = supabase as any;
      const { data, error } = await sb.from("ia_controle_propostas").select("*").order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      const ids = (data ?? []).map((p: Proposta) => p.tarefa_id).filter(Boolean);
      const { data: ts } = ids.length ? await sb.from("tarefas_operacionais").select("id, status, data_prevista, responsavel_label, concluido_em").in("id", ids) : { data: [] };
      const mt = new Map((ts ?? []).map((t: any) => [t.id, t]));
      return (data ?? []).map((p: Proposta) => ({ ...p, tarefa: p.tarefa_id ? (mt.get(p.tarefa_id) as Proposta["tarefa"]) ?? null : null })) as Proposta[];
    },
  });
  const pessoas = useQuery({
    queryKey: ["ia-controle-pessoas"],
    queryFn: async () => ((await (supabase as any).from("profiles").select("id, nome").eq("aprovado", true).order("nome")).data ?? []) as { id: string; nome: string }[],
    staleTime: 5 * 60_000,
  });
  async function gerarTema() {
    setGerando(true);
    try {
      const r = await planoFn({ data: { tema } });
      toast.success(`Plano com ${r.acoes} ação(ões) proposto.`); setTema("");
      qc.invalidateQueries({ queryKey: ["ia-controle-propostas"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao gerar"); } finally { setGerando(false); }
  }
  const planos = new Map<string, Proposta[]>();
  for (const p of q.data ?? []) planos.set(p.plano_id, [...(planos.get(p.plano_id) ?? []), p]);
  const aprovadas = (q.data ?? []).filter((p) => p.status === "aprovada");
  const concluidas = aprovadas.filter((p) => p.tarefa?.concluido_em || /conclu/i.test(p.tarefa?.status ?? ""));
  const atrasadas = aprovadas.filter((p) => !concluidas.includes(p) && p.tarefa?.data_prevista && p.tarefa.data_prevista < hojeISO());
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[["Aguardando decisão", (q.data ?? []).filter((p) => p.status === "proposta").length], ["Em execução", aprovadas.length - concluidas.length], ["Atrasadas", atrasadas.length], ["Concluídas", concluidas.length]].map(([r, v]) => (
          <div key={r as string} className="rounded-xl border bg-card p-3"><p className="text-[11px] uppercase text-muted-foreground">{r}</p><p className={`text-2xl font-bold ${r === "Atrasadas" && Number(v) > 0 ? "text-red-600" : ""}`}>{v}</p></div>
        ))}
      </div>
      <div className="rounded-xl border bg-card p-3 flex gap-2">
        <Textarea rows={2} value={tema} onChange={(e) => setTema(e.target.value)} placeholder="Peça um plano sobre qualquer tema. Ex.: Preparar o inventário auditado de 26/01 sem pendências." />
        <Button className="self-end" onClick={gerarTema} disabled={gerando || tema.trim().length < 5}>{gerando ? <Loader2 className="size-4 animate-spin mr-1" /> : <Sparkles className="size-4 mr-1" />} Gerar plano</Button>
      </div>
      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {planos.size === 0 && !q.isLoading && <p className="text-sm text-muted-foreground">Nenhum plano ainda. Use "Gerar plano de ação" em um ponto do radar ou peça acima.</p>}
      {[...planos.values()].map((acoes) => (
        <div key={acoes[0].plano_id} className="rounded-xl border bg-card p-4 space-y-3">
          <div>
            <p className="text-xs text-muted-foreground">Plano de {new Date(acoes[0].created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>
            {acoes[0].diagnostico && <p className="text-sm mt-1"><strong>Diagnóstico:</strong> {acoes[0].diagnostico}</p>}
          </div>
          <div className="space-y-2">{acoes.map((a) => <LinhaProposta key={a.id} a={a} pessoas={pessoas.data ?? []} />)}</div>
        </div>
      ))}
    </div>
  );
}

function LinhaProposta({ a, pessoas }: { a: Proposta; pessoas: { id: string; nome: string }[] }) {
  const qc = useQueryClient();
  const decidirFn = useServerFn(decidirProposta);
  const [resp, setResp] = useState("");
  const [prazo, setPrazo] = useState(a.prazo ?? "");
  const [rejeitando, setRejeitando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function decidir(aprovar: boolean) {
    setSalvando(true);
    try {
      await decidirFn({ data: { id: a.id, aprovar, responsavel_id: resp || undefined, prazo: prazo || undefined, motivo: motivo.trim() || undefined } });
      toast.success(aprovar ? "Aprovada: tarefa criada em Planejamento" : "Rejeitada. A IA vai considerar isso nos próximos planos.");
      qc.invalidateQueries({ queryKey: ["ia-controle-propostas"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Falha"); } finally { setSalvando(false); }
  }
  const atrasada = a.status === "aprovada" && !a.tarefa?.concluido_em && a.tarefa?.data_prevista && a.tarefa.data_prevista < hojeISO();
  const cor = a.prioridade === "Alta" ? "bg-red-600" : a.prioridade === "Media" ? "bg-amber-500" : "bg-sky-600";
  return (
    <div className={`rounded-lg border p-3 ${a.status === "rejeitada" ? "opacity-50" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold text-white ${cor}`}>{a.prioridade === "Media" ? "Média" : a.prioridade}</span>
        {a.area && <Badge variant="outline">{a.area}</Badge>}
        <p className="font-semibold text-sm">{a.titulo}</p>
        <span className="ml-auto text-xs text-muted-foreground">
          {a.status === "proposta" ? "Aguardando decisão" : a.status === "rejeitada" ? `Rejeitada${a.motivo_rejeicao ? `: ${a.motivo_rejeicao}` : ""}`
            : a.tarefa ? `${a.tarefa.concluido_em ? "Concluída" : a.tarefa.status}${a.tarefa.responsavel_label ? ` · ${a.tarefa.responsavel_label}` : ""}${a.tarefa.data_prevista ? ` · prazo ${a.tarefa.data_prevista.split("-").reverse().join("/")}` : ""}` : "Aprovada"}
          {atrasada && <span className="ml-1 font-semibold text-red-600">· ATRASADA</span>}
        </span>
      </div>
      <p className="text-sm text-muted-foreground mt-1">{a.descricao}</p>
      {a.indicador && <p className="text-xs mt-1"><strong>Indicador:</strong> {a.indicador}</p>}
      {a.status === "proposta" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select value={resp} onChange={(e) => setResp(e.target.value)} className="rounded-md border bg-background px-2 py-1 text-xs">
            <option value="">Responsável (opcional)</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
          <input type="date" value={prazo} onChange={(e) => setPrazo(e.target.value)} className="rounded-md border bg-background px-2 py-1 text-xs" />
          <Button size="sm" className="h-7 text-xs" disabled={salvando} onClick={() => decidir(true)}><Check className="size-3.5 mr-1" /> Aprovar e criar tarefa</Button>
          <Button size="sm" variant="outline" className="h-7 text-xs" disabled={salvando} onClick={() => setRejeitando(true)}><X className="size-3.5 mr-1" /> Rejeitar</Button>
        </div>
      )}
      {rejeitando && (
        <div className="mt-2 flex gap-2">
          <Textarea rows={1} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por quê? (a IA aprende com isso)" />
          <Button size="sm" variant="destructive" className="self-end" disabled={salvando} onClick={() => decidir(false)}>Confirmar</Button>
        </div>
      )}
    </div>
  );
}


// ---------------- Barra de voz ----------------
const ROTULO_VOZ: Record<string, string> = {
  parado: "Toque no microfone para falar",
  aguardando_ativacao: "Mãos livres: diga o nome para chamar",
  ouvindo: "Ouvindo…",
  pensando: "Analisando…",
  falando: "Falando…",
};
function BarraVoz({ voz, nome, onNome, estilo, onEstilo }: { voz: ReturnType<typeof useVozAssistente>; nome: string; onNome: (n: string) => void; estilo: EstiloVoz; onEstilo: (e: EstiloVoz) => void }) {
  const [editando, setEditando] = useState(false);
  if (!voz.suportado) return <p className="text-xs text-muted-foreground">Voz indisponível neste navegador (use Chrome ou Edge).</p>;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-3 py-2">
      <button type="button" onClick={voz.estado === "falando" ? voz.pararFala : voz.ouvirUmaVez}
        title={voz.estado === "falando" ? "Parar de falar" : "Falar com a IA"}
        className={`relative grid size-11 place-items-center rounded-full text-white transition ${voz.estado === "ouvindo" ? "bg-red-600" : voz.estado === "falando" ? "bg-emerald-600" : voz.estado === "pensando" ? "bg-amber-500" : "bg-primary"}`}>
        {(voz.estado === "ouvindo" || voz.estado === "falando") && <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-20" />}
        {voz.estado === "falando" ? <Square className="size-4" /> : voz.estado === "pensando" ? <Loader2 className="size-5 animate-spin" /> : voz.estado === "ouvindo" ? <AudioLines className="size-5" /> : <Mic className="size-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{ROTULO_VOZ[voz.estado]}</p>
        <p className="truncate text-xs text-muted-foreground">
          {voz.erro ? <span className="text-red-600">{voz.erro}</span> : voz.transcricao ? `“${voz.transcricao}”` : `Ex.: "${nome}, quais são os pontos críticos?" · "${nome}, rodar o radar" · "parar"`}
        </p>
      </div>
      <select value={estilo} onChange={(e) => onEstilo(e.target.value as EstiloVoz)} className="rounded-md border bg-background px-2 py-1 text-xs" title="Estilo da voz">
        {(Object.keys(ESTILOS_VOZ) as EstiloVoz[]).map((k) => <option key={k} value={k}>{ESTILOS_VOZ[k].rotulo}</option>)}
      </select>
      <Button size="sm" variant="ghost" onClick={() => voz.falar(`Olá. Eu sou ${nome}, sua especialista em controle. Estou pronta.`)} title="Ouvir a voz">Testar voz</Button>
      <Button size="sm" variant={voz.maosLivres ? "default" : "outline"} onClick={voz.alternarMaosLivres}>
        {voz.maosLivres ? <MicOff className="size-4 mr-1" /> : <Mic className="size-4 mr-1" />} {voz.maosLivres ? "Desligar mãos livres" : "Mãos livres"}
      </Button>
      {editando ? (
        <input autoFocus defaultValue={nome} maxLength={20} onBlur={(e) => { onNome(e.target.value.trim() || "Controle"); setEditando(false); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} className="w-28 rounded-md border bg-background px-2 py-1 text-xs" />
      ) : (
        <button type="button" onClick={() => setEditando(true)} className="text-xs text-muted-foreground underline" title="Nome usado para chamar a IA no modo mãos livres">Chamar de: {nome}</button>
      )}
    </div>
  );
}
