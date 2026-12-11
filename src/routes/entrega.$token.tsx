// Página do motorista (sem login, pelo link da rota): a rota inteira em ordem de paradas, navegação para a próxima
// parada (Google Maps ou Waze), baixa de cada entrega e compartilhamento da localização para o acompanhamento.
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Check, ChevronDown, ChevronRight, Loader2, MapPin, Navigation, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MapaRotas, type RotaMapa } from "@/components/logistica/lotes/MapaRotas";
import { enviarPosicaoMotorista, marcarEntregaMotorista, rotaDoMotorista } from "@/lib/rota-motorista.functions";
import { linkNavegar, rotuloSetor } from "@/lib/rota-propria";

export const Route = createFileRoute("/entrega/$token")({
  ssr: false,
  component: PaginaMotorista,
  head: () => ({ meta: [{ title: "Rota de entrega — Mágio" }, { name: "robots", content: "noindex" }] }),
});

type Item = { id: string; linha: number; cliente: string | null; pedido: string | null; complemento: string | null; status: "ENTREGUE" | "NAO_ENTREGUE" | null; em: string | null; recebedor: string | null; documento?: string | null; obs: string | null; comFoto?: boolean };
type Parada = { n: number; lat: number; lng: number; eta: string | null; endereco: string; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; itens: Item[] };
const situacao = (p: Parada) => { const f = p.itens.filter((i) => i.status); if (!f.length) return null; if (f.length < p.itens.length) return "PARCIAL" as const;
  return f.every((i) => i.status === "ENTREGUE") ? ("ENTREGUE" as const) : f.every((i) => i.status === "NAO_ENTREGUE") ? ("NAO_ENTREGUE" as const) : ("PARCIAL" as const); };
const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");
const ENVIO_MS = 25_000; // posição enviada no máximo a cada 25 s
const MOTIVOS = ["Ninguém no local", "Endereço não encontrado", "Recusou o pedido", "Estabelecimento fechado", "Sem acesso / portaria não liberou"];
const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "");
/** Reduz a foto do celular (≤ 1280 px, JPEG) antes de enviar: sobe rápido mesmo com sinal fraco. */
async function reduzirFoto(f: File): Promise<string> {
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)); const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72);
  } catch {
    return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
  }
}
type Confirmacao = { p: Parada; status: "ENTREGUE" | "NAO_ENTREGUE"; ids: string[] };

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

  // confirmação da baixa: entregue = foto do comprovante + nome de quem recebeu (documento opcional); não entregue = motivo
  const [conf, setConf] = useState<Confirmacao | null>(null);
  const [foto, setFoto] = useState<string | null>(null); const [recebedor, setRecebedor] = useState(""); const [documento, setDocumento] = useState(""); const [obs, setObs] = useState("");
  const [lendoFoto, setLendoFoto] = useState(false);
  function abrir(p: Parada, status: Confirmacao["status"]) { setConf({ p, status, ids: p.itens.filter((i) => !i.status).map((i) => i.id) }); setFoto(null); setRecebedor(""); setDocumento(""); setObs(""); }
  async function escolherFoto(f: File | undefined) { if (!f) return; setLendoFoto(true); try { setFoto(await reduzirFoto(f)); } catch { toast.error("Não consegui ler a foto. Tente de novo."); } finally { setLendoFoto(false); } }
  async function confirmar() {
    if (!conf) return;
    if (conf.status === "ENTREGUE" && (!foto || recebedor.trim().length < 2)) { toast.error(!foto ? "Tire a foto do comprovante." : "Informe o nome de quem recebeu."); return; }
    if (conf.status === "NAO_ENTREGUE" && !obs.trim()) { toast.error("Informe o motivo."); return; }
    const ok = await baixa(conf.p, conf.status, conf.ids, { recebedor, documento, obs, foto });
    if (ok) setConf(null);
  }
  async function baixa(p: Parada, status: Item["status"], ids = p.itens.map((i) => i.id), extra: { recebedor?: string; documento?: string; obs?: string; foto?: string | null } = {}) {
    if (!status && !window.confirm(`Desfazer a baixa da parada ${p.n}? A foto e o recebedor registrados serão apagados.`)) return false;
    setEnviando(true);
    try {
      const r = await marcar({ data: { token, ids, status, ...extra, lat: pos?.lat ?? null, lng: pos?.lng ?? null } });
      await q.refetch(); setAberta(null);
      if (r.concluida) toast.success("Todas as entregas com baixa. Rota concluída — bom retorno à fábrica!");
      else if (status) toast.success(status === "ENTREGUE" ? `Parada ${p.n} entregue.` : `Parada ${p.n}: não entregue registrado.`);
      return true;
    } catch (e: any) { toast.error(e?.message ?? "Não consegui registrar. Tente de novo."); return false; } finally { setEnviando(false); }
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
        <Button disabled={enviando} className="bg-emerald-600 hover:bg-emerald-700" onClick={() => abrir(proxima, "ENTREGUE")}><Check className="size-4" />Entregue{proxima.itens.filter((i) => !i.status).length > 1 ? ` (${proxima.itens.filter((i) => !i.status).length})` : ""}</Button>
        <Button disabled={enviando} variant="outline" className="border-red-300 text-red-700" onClick={() => abrir(proxima, "NAO_ENTREGUE")}><X className="size-4" />Não entregue</Button>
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
            {p.itens.some((i) => !i.status) && <><Button size="sm" disabled={enviando} className="bg-emerald-600 hover:bg-emerald-700" onClick={() => abrir(p, "ENTREGUE")}><Check className="size-4" />Entregue</Button>
              <Button size="sm" disabled={enviando} variant="outline" className="border-red-300 text-red-700" onClick={() => abrir(p, "NAO_ENTREGUE")}><X className="size-4" />Não entregue</Button></>}
            {p.itens.some((i) => i.status) && <Button size="sm" disabled={enviando} variant="ghost" onClick={() => void baixa(p, null)}><RotateCcw className="size-4" />Desfazer baixa</Button>}
          </div>
        </div>}
      </div>; })}
    </section>
    <p className="text-center text-[11px] text-muted-foreground">A localização é enviada só enquanto esta página está aberta e a rota não foi concluída.</p>

    {conf && <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => !enviando && setConf(null)}>
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-background p-4 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div><div className="text-xs font-semibold uppercase text-muted-foreground">Parada {conf.p.n} · {conf.ids.length} pedido(s)</div>
            <h2 className="text-lg font-bold">{conf.status === "ENTREGUE" ? "Confirmar entrega" : "Registrar não entrega"}</h2>
            <div className="text-sm text-muted-foreground">{conf.p.endereco}</div></div>
          <Button size="icon" variant="ghost" disabled={enviando} onClick={() => setConf(null)} aria-label="Fechar"><X className="size-5" /></Button>
        </div>
        <ul className="mt-2 space-y-0.5 text-sm">{conf.p.itens.filter((i) => conf.ids.includes(i.id)).map((i) => <li key={i.id}>• <b>{i.cliente ?? `Linha ${i.linha}`}</b>{i.pedido ? ` · pedido ${i.pedido}` : ""}</li>)}</ul>

        <div className="mt-3">
          <div className="text-sm font-semibold">{conf.status === "ENTREGUE" ? "Foto do comprovante *" : "Foto da fachada (opcional)"}</div>
          <div className="text-xs text-muted-foreground">{conf.status === "ENTREGUE" ? "A caixa entregue com quem recebeu ou o canhoto assinado." : "Ajuda a confirmar que o motorista esteve no local."}</div>
          {foto ? <div className="mt-2"><img src={foto} alt="Foto do comprovante" className="max-h-64 w-full rounded-lg border object-contain" />
            <label className="mt-1 inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-sky-700"><Camera className="size-4" />Tirar outra<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void escolherFoto(e.target.files?.[0])} /></label></div>
            : <label className={`mt-2 flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed text-sm font-medium ${conf.status === "ENTREGUE" ? "border-emerald-400 text-emerald-800" : "text-muted-foreground"}`}>
              {lendoFoto ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-7" />}{lendoFoto ? "Preparando a foto…" : "Tirar foto"}
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void escolherFoto(e.target.files?.[0])} /></label>}
        </div>

        {conf.status === "ENTREGUE" ? <div className="mt-3 space-y-2">
          <label className="block text-sm font-semibold">Quem recebeu *<input value={recebedor} onChange={(e) => setRecebedor(e.target.value)} autoComplete="off" placeholder="Nome de quem recebeu" className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-base font-normal" /></label>
          <label className="block text-sm font-semibold">Documento <span className="font-normal text-muted-foreground">(RG ou CPF, opcional)</span><input value={documento} onChange={(e) => setDocumento(e.target.value)} autoComplete="off" inputMode="text" className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-base font-normal" /></label>
          <label className="block text-sm font-semibold">Observação <span className="font-normal text-muted-foreground">(opcional, ex.: portaria, vizinho)</span><input value={obs} onChange={(e) => setObs(e.target.value)} className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-base font-normal" /></label>
        </div> : <div className="mt-3">
          <div className="text-sm font-semibold">Motivo *</div>
          <div className="mt-1 flex flex-wrap gap-1.5">{MOTIVOS.map((m) => <button key={m} type="button" onClick={() => setObs(m)} className={`rounded-full border px-3 py-1.5 text-sm ${obs === m ? "border-red-600 bg-red-50 text-red-800" : ""}`}>{m}</button>)}</div>
          <input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ou descreva o motivo" className="mt-2 h-11 w-full rounded-md border bg-background px-3 text-base" />
        </div>}

        <Button className={`mt-4 h-12 w-full text-base ${conf.status === "ENTREGUE" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"}`}
          disabled={enviando || lendoFoto || (conf.status === "ENTREGUE" ? !foto || recebedor.trim().length < 2 : !obs.trim())} onClick={() => void confirmar()}>
          {enviando ? <Loader2 className="size-5 animate-spin" /> : <Check className="size-5" />}{conf.status === "ENTREGUE" ? "Confirmar entrega" : "Registrar não entrega"}</Button>
        {conf.status === "ENTREGUE" && (!foto || recebedor.trim().length < 2) && <p className="mt-1 text-center text-xs text-muted-foreground">Para confirmar: {[!foto && "tire a foto", recebedor.trim().length < 2 && "informe quem recebeu"].filter(Boolean).join(" e ")}.</p>}
      </div>
    </div>}
  </div>;
}

function ItensDaParada({ p }: { p: Parada }) {
  return <ul className="mt-2 space-y-1 text-sm">{p.itens.map((i) => <li key={i.id} className="flex items-start gap-2">
    <span className={`mt-1 inline-block size-2 shrink-0 rounded-full ${i.status === "ENTREGUE" ? "bg-emerald-600" : i.status === "NAO_ENTREGUE" ? "bg-red-600" : "bg-slate-400"}`} />
    <span><b>{i.cliente ?? `Linha ${i.linha}`}</b>{i.pedido ? ` · pedido ${i.pedido}` : ""}{i.complemento ? ` · ${i.complemento}` : ""}
      {i.status === "ENTREGUE" && <span className="block text-xs text-emerald-700">Entregue {hora(i.em)}{i.recebedor ? ` · recebido por ${i.recebedor}` : ""}{i.comFoto ? " · com foto" : ""}</span>}
      {i.status === "NAO_ENTREGUE" && <span className="block text-xs text-red-700">Não entregue: {i.obs}</span>}</span>
  </li>)}</ul>;
}
