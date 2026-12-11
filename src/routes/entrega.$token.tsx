// Página do motorista (sem login, pelo link da rota): a rota inteira em ordem de paradas, navegação para a próxima
// parada (Google Maps ou Waze), baixa de cada entrega e compartilhamento da localização para o acompanhamento.
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ChevronDown, ChevronRight, Loader2, MapPin, Navigation, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MapaRotas, type RotaMapa } from "@/components/logistica/lotes/MapaRotas";
import { enviarPosicaoMotorista, marcarEntregaMotorista, rotaDoMotorista } from "@/lib/rota-motorista.functions";
import { linkNavegar, rotuloSetor } from "@/lib/rota-propria";

export const Route = createFileRoute("/entrega/$token")({
  ssr: false,
  component: PaginaMotorista,
  head: () => ({ meta: [{ title: "Rota de entrega — Mágio" }, { name: "robots", content: "noindex" }] }),
});

type Item = { id: string; linha: number; cliente: string | null; pedido: string | null; complemento: string | null; status: "ENTREGUE" | "NAO_ENTREGUE" | null; em: string | null; recebedor: string | null; obs: string | null };
type Parada = { n: number; lat: number; lng: number; eta: string | null; endereco: string; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; itens: Item[] };
const situacao = (p: Parada) => { const f = p.itens.filter((i) => i.status); if (!f.length) return null; if (f.length < p.itens.length) return "PARCIAL" as const;
  return f.every((i) => i.status === "ENTREGUE") ? ("ENTREGUE" as const) : f.every((i) => i.status === "NAO_ENTREGUE") ? ("NAO_ENTREGUE" as const) : ("PARCIAL" as const); };
const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const ENVIO_MS = 25_000; // posição enviada no máximo a cada 25 s

function PaginaMotorista() {
  const { token } = Route.useParams();
  const carregar = useServerFn(rotaDoMotorista); const posFn = useServerFn(enviarPosicaoMotorista); const marcar = useServerFn(marcarEntregaMotorista);
  const q = useQuery({ queryKey: ["rota-motorista", token], queryFn: () => carregar({ data: { token } }), refetchInterval: 60_000, retry: 1 });
  const [gps, setGps] = useState<"off" | "on" | "erro">("off"); const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const watch = useRef<number | null>(null); const ultimoEnvio = useRef(0); const lock = useRef<any>(null);
  const [aberta, setAberta] = useState<number | null>(null); const [enviando, setEnviando] = useState(false);
  const chaveGps = `rota-gps-${token}`;

  function ligarGps() {
    if (!("geolocation" in navigator)) { setGps("erro"); toast.error("Este celular não informa a localização."); return; }
    if (watch.current != null) return;
    watch.current = navigator.geolocation.watchPosition((p) => {
      const atual = { lat: p.coords.latitude, lng: p.coords.longitude }; setPos(atual); setGps("on");
      if (Date.now() - ultimoEnvio.current >= ENVIO_MS) { ultimoEnvio.current = Date.now(); posFn({ data: { token, ...atual, precisao: p.coords.accuracy } }).catch(() => { ultimoEnvio.current = 0; }); }
    }, (e) => { setGps("erro"); if (e.code === e.PERMISSION_DENIED) toast.error("Libere a localização para este site nas configurações do navegador."); }, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 });
    try { localStorage.setItem(chaveGps, "1"); } catch { /* sem storage */ }
    (navigator as any).wakeLock?.request?.("screen").then((l: any) => { lock.current = l; }).catch(() => { /* sem wake lock */ });
  }
  function desligarGps() {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current); watch.current = null; setGps("off");
    try { localStorage.removeItem(chaveGps); } catch { /* sem storage */ }
    lock.current?.release?.().catch?.(() => {}); lock.current = null;
  }
  // volta a compartilhar sozinho se a página recarregar no meio da rota
  useEffect(() => { let on = false; try { on = localStorage.getItem(chaveGps) === "1"; } catch { /* sem storage */ } if (on) ligarGps(); return () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); }; }, []);
  useEffect(() => { if (q.data?.rota.concluida_em && gps === "on") desligarGps(); }, [q.data?.rota.concluida_em]);

  const paradas = (q.data?.paradas ?? []) as Parada[];
  const proxima = paradas.find((p) => p.itens.some((i) => !i.status)) ?? null;
  const feitas = paradas.filter((p) => p.itens.every((i) => i.status)).length;
  const mapa: RotaMapa[] = useMemo(() => (q.data ? [{ id: q.data.rota.id, ordem: q.data.rota.ordem, geometria: q.data.rota.geometria, paradas: paradas.map((p) => ({ seq: p.n, lat: p.lat, lng: p.lng, rotulo: p.endereco, status: situacao(p) })) }] : []), [q.data]);
  const veiculos = useMemo(() => (pos && q.data ? [{ ...pos, ordem: q.data.rota.ordem, rotulo: "Você está aqui" }] : []), [pos, q.data?.rota.ordem]);
  const origem = q.data?.origem?.lat ? q.data.origem : null;

  async function baixa(p: Parada, status: Item["status"], ids = p.itens.map((i) => i.id)) {
    let recebedor = "", obs = "";
    if (status === "ENTREGUE") recebedor = window.prompt("Quem recebeu? (opcional)") ?? "";
    if (status === "NAO_ENTREGUE") { const m = window.prompt("Motivo da não entrega (ex.: ausente, endereço não encontrado, recusou):"); if (!m?.trim()) return; obs = m; }
    setEnviando(true);
    try {
      const r = await marcar({ data: { token, ids, status, recebedor, obs, lat: pos?.lat ?? null, lng: pos?.lng ?? null } });
      await q.refetch(); setAberta(null);
      if (r.concluida) toast.success("Todas as entregas com baixa. Rota concluída — bom retorno à fábrica!");
      else if (status) toast.success(status === "ENTREGUE" ? `Parada ${p.n} entregue.` : `Parada ${p.n}: não entregue registrado.`);
    } catch (e: any) { toast.error(e?.message ?? "Não consegui registrar. Tente de novo."); } finally { setEnviando(false); }
  }

  if (q.isLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="size-6 animate-spin" /></div>;
  if (q.error || !q.data) return <div className="mx-auto max-w-md p-6 text-center"><h1 className="text-lg font-semibold">Rota de entrega</h1><p className="mt-2 text-sm text-muted-foreground">{(q.error as any)?.message ?? "Não consegui abrir esta rota."}</p></div>;
  const r = q.data.rota;
  return <div className="mx-auto max-w-xl space-y-3 bg-background p-3 pb-24 text-foreground">
    <header className="rounded-lg bg-slate-900 p-3 text-white">
      <div className="text-xs opacity-80">Mágio Chocolates · rota de entrega</div>
      <div className="text-lg font-bold">Rota {r.ordem}{r.setor && r.setor !== "INTERIOR" ? ` · ${rotuloSetor(r.setor)}` : r.regiao === "INTERIOR" ? " · Interior" : ""}</div>
      <div className="text-sm">{r.motorista} · {dataBR(r.dia)} · saída {r.saida} · {paradas.length} parada(s) · {r.km_total ?? "—"} km</div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-white/20"><div className="h-full bg-emerald-400" style={{ width: `${paradas.length ? (feitas / paradas.length) * 100 : 0}%` }} /></div>
      <div className="mt-1 text-xs">{feitas} de {paradas.length} paradas com baixa{r.concluida_em ? " · rota concluída" : ""}</div>
    </header>

    <div className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm ${gps === "on" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
      <MapPin className="size-4" />
      {gps === "on" ? <span className="flex-1">Localização compartilhada com a logística. Deixe esta página aberta durante a rota.</span>
        : <span className="flex-1">{gps === "erro" ? "Não consegui ler a localização. " : ""}Compartilhe a localização para a logística acompanhar a rota.</span>}
      {gps === "on" ? <Button size="sm" variant="outline" onClick={desligarGps}>Parar</Button> : !r.concluida_em && <Button size="sm" onClick={ligarGps}>{r.iniciada_em ? "Retomar" : "Iniciar rota"}</Button>}
    </div>

    {proxima ? <section className="rounded-lg border-2 border-slate-900 p-3">
      <div className="text-xs font-semibold uppercase text-muted-foreground">Próxima parada · {proxima.n} de {paradas.length}{proxima.eta ? ` · previsto ${proxima.eta}` : ""}</div>
      <div className="mt-1 text-lg font-bold leading-tight">{proxima.endereco}</div>
      <div className="text-sm text-muted-foreground">{[proxima.bairro, proxima.cidade].filter(Boolean).join(" · ")}{proxima.cep ? ` · ${proxima.cep}` : ""}</div>
      <ItensDaParada p={proxima} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button asChild variant="outline"><a href={linkNavegar(proxima, "google")} target="_blank" rel="noreferrer"><Navigation className="size-4" />Google Maps</a></Button>
        <Button asChild variant="outline"><a href={linkNavegar(proxima, "waze")} target="_blank" rel="noreferrer"><Navigation className="size-4" />Waze</a></Button>
        <Button disabled={enviando} className="bg-emerald-600 hover:bg-emerald-700" onClick={() => void baixa(proxima, "ENTREGUE", proxima.itens.filter((i) => !i.status).map((i) => i.id))}><Check className="size-4" />Entregue{proxima.itens.filter((i) => !i.status).length > 1 ? ` (${proxima.itens.filter((i) => !i.status).length})` : ""}</Button>
        <Button disabled={enviando} variant="outline" className="border-red-300 text-red-700" onClick={() => void baixa(proxima, "NAO_ENTREGUE", proxima.itens.filter((i) => !i.status).map((i) => i.id))}><X className="size-4" />Não entregue</Button>
      </div>
    </section> : <section className="rounded-lg border-2 border-emerald-600 p-3">
      <div className="font-bold text-emerald-800">Todas as paradas com baixa.</div>
      {origem && <><div className="mt-1 text-sm">Volta para a fábrica: {origem.endereco ?? origem.nome}</div>
        <div className="mt-2 grid grid-cols-2 gap-2"><Button asChild variant="outline"><a href={linkNavegar(origem, "google")} target="_blank" rel="noreferrer"><Navigation className="size-4" />Google Maps</a></Button><Button asChild variant="outline"><a href={linkNavegar(origem, "waze")} target="_blank" rel="noreferrer"><Navigation className="size-4" />Waze</a></Button></div></>}
    </section>}

    <MapaRotas origem={origem} rotas={mapa} soltos={[]} veiculos={veiculos} altura="h-[300px]" />

    <section className="space-y-1">
      <h2 className="text-sm font-semibold">Todas as paradas</h2>
      {paradas.map((p) => { const st = situacao(p); const open = aberta === p.n; return <div key={p.n} className={`rounded-md border ${p === proxima ? "border-slate-900" : ""}`}>
        <button type="button" className="flex w-full items-center gap-2 p-2 text-left text-sm" onClick={() => setAberta(open ? null : p.n)}>
          {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
          <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${st === "ENTREGUE" ? "bg-emerald-600" : st === "NAO_ENTREGUE" ? "bg-red-600" : st === "PARCIAL" ? "bg-amber-500" : "bg-slate-500"}`}>{p.n}</span>
          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.endereco}</span><span className="block truncate text-xs text-muted-foreground">{[p.bairro, p.cidade].filter(Boolean).join(" · ")}{p.itens.length > 1 ? ` · ${p.itens.length} pedidos` : ""}</span></span>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{st === "ENTREGUE" ? "entregue" : st === "NAO_ENTREGUE" ? "não entregue" : st === "PARCIAL" ? "parcial" : p.eta ?? ""}</span>
        </button>
        {open && <div className="border-t p-2">
          <ItensDaParada p={p} />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" asChild><a href={linkNavegar(p, "google")} target="_blank" rel="noreferrer"><Navigation className="size-4" />Maps</a></Button>
            <Button size="sm" variant="outline" asChild><a href={linkNavegar(p, "waze")} target="_blank" rel="noreferrer"><Navigation className="size-4" />Waze</a></Button>
            {p.itens.some((i) => !i.status) && <><Button size="sm" disabled={enviando} className="bg-emerald-600 hover:bg-emerald-700" onClick={() => void baixa(p, "ENTREGUE", p.itens.filter((i) => !i.status).map((i) => i.id))}><Check className="size-4" />Entregue</Button>
              <Button size="sm" disabled={enviando} variant="outline" className="border-red-300 text-red-700" onClick={() => void baixa(p, "NAO_ENTREGUE", p.itens.filter((i) => !i.status).map((i) => i.id))}><X className="size-4" />Não entregue</Button></>}
            {p.itens.some((i) => i.status) && <Button size="sm" disabled={enviando} variant="ghost" onClick={() => void baixa(p, null)}><RotateCcw className="size-4" />Desfazer baixa</Button>}
          </div>
        </div>}
      </div>; })}
    </section>
    <p className="text-center text-[11px] text-muted-foreground">A localização é enviada só enquanto esta página está aberta e a rota não foi concluída.</p>
  </div>;
}

function ItensDaParada({ p }: { p: Parada }) {
  return <ul className="mt-2 space-y-1 text-sm">{p.itens.map((i) => <li key={i.id} className="flex items-start gap-2">
    <span className={`mt-1 inline-block size-2 shrink-0 rounded-full ${i.status === "ENTREGUE" ? "bg-emerald-600" : i.status === "NAO_ENTREGUE" ? "bg-red-600" : "bg-slate-400"}`} />
    <span><b>{i.cliente ?? `Linha ${i.linha}`}</b>{i.pedido ? ` · pedido ${i.pedido}` : ""}{i.complemento ? ` · ${i.complemento}` : ""}
      {i.status === "ENTREGUE" && <span className="block text-xs text-emerald-700">Entregue{i.recebedor ? ` a ${i.recebedor}` : ""}</span>}
      {i.status === "NAO_ENTREGUE" && <span className="block text-xs text-red-700">Não entregue: {i.obs}</span>}</span>
  </li>)}</ul>;
}
