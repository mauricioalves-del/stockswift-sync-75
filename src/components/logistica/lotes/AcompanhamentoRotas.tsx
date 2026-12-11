// Acompanhamento das rotas próprias em tempo real (gestão): link de cada motorista, posição dos carros no mapa com a
// trilha percorrida, baixa das entregas parada a parada, atrasos e não entregas. Atualiza a cada 15 s enquanto aberto.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Camera, ChevronDown, ChevronRight, Copy, Link2, Loader2, Radio, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dataBR, sb } from "@/components/logistica/ui";
import { agruparParadas, rotuloSetor } from "@/lib/rota-propria";
import { gerarLinksMotoristas } from "@/lib/rota-motorista.functions";
import { CORES_ROTA, MapaRotas, type RotaMapa, type VeiculoMapa } from "./MapaRotas";

const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const agoraHHMM = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(11, 16);
const haMin = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)) : null);
const minutos = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const statusParada = (its: any[]) => { const f = its.filter((i) => i.entrega_status); if (!f.length) return null; if (f.length < its.length) return "PARCIAL" as const;
  return f.every((i) => i.entrega_status === "ENTREGUE") ? ("ENTREGUE" as const) : f.every((i) => i.entrega_status === "NAO_ENTREGUE") ? ("NAO_ENTREGUE" as const) : ("PARCIAL" as const); };

export function AcompanhamentoRotas({ lote, origem, nomeDaRota }: { lote: any; origem: { lat: number; lng: number; nome?: string } | null; nomeDaRota: (r: any) => string }) {
  const [aberto, setAberto] = useState(false); const [gerando, setGerando] = useState(false);
  const gerar = useServerFn(gerarLinksMotoristas);
  const vivo = aberto ? 15_000 : false;
  const rotasQ = useQuery({ queryKey: ["log-rotas-vivo", lote?.id], enabled: !!lote?.id && aberto, refetchInterval: vivo, queryFn: async () =>
    ((await sb.from("log_lote_rotas").select("id, ordem, dia, veiculo, regiao, setor, motorista_id, saida, retorno, geometria, token_motorista, pos_lat, pos_lng, pos_em, iniciada_em, concluida_em").eq("lote_id", lote.id).order("ordem")).data ?? []) as any[] });
  const itensQ = useQuery({ queryKey: ["log-itens-vivo", lote?.id], enabled: !!lote?.id && aberto, refetchInterval: vivo, queryFn: async () =>
    ((await sb.from("log_lote_itens").select("id, linha, cliente, pedido, endereco, numero, bairro, cidade, lat, lng, rota_id, rota_seq, rota_eta, entrega_status, entrega_em, entrega_obs, entrega_recebedor, entrega_documento, entrega_foto").eq("lote_id", lote.id).not("rota_id", "is", null).order("rota_seq").limit(3000)).data ?? []) as any[] });
  const rotas = rotasQ.data ?? []; const itens = itensQ.data ?? [];
  const idsIniciadas = rotas.filter((r) => r.iniciada_em).map((r) => r.id).join(",");
  const trilhaQ = useQuery({ queryKey: ["log-trilhas", idsIniciadas], enabled: aberto && !!idsIniciadas, refetchInterval: aberto ? 30_000 : false, queryFn: async () =>
    ((await sb.from("log_rota_posicoes" as any).select("rota_id, lat, lng, em").in("rota_id", idsIniciadas.split(",")).order("em").limit(10000)).data ?? []) as any[] });

  const porRota = useMemo(() => { const m: Record<string, any[]> = {}; for (const i of itens) if (i.lat != null) (m[i.rota_id] ??= []).push(i); return m; }, [itens]);
  const resumo = rotas.map((r) => {
    const ps = agruparParadas(porRota[r.id] ?? []); const feitas = ps.filter((p) => p.itens.every((i: any) => i.entrega_status)).length;
    const prox = ps.find((p) => p.itens.some((i: any) => !i.entrega_status)) ?? null; const eta = prox?.itens[0]?.rota_eta as string | null;
    const nao = (porRota[r.id] ?? []).filter((i) => i.entrega_status === "NAO_ENTREGUE");
    const atraso = r.iniciada_em && !r.concluida_em && r.dia === hojeSP() && eta ? minutos(agoraHHMM()) - minutos(eta) : null;
    const sem = haMin(r.pos_em);
    const st = r.concluida_em ? "Concluída" : r.iniciada_em ? (sem != null && sem > 5 ? `Em rota · sem sinal há ${sem} min` : "Em rota") : "Não iniciada";
    return { r, ps, feitas, prox, eta, nao, atraso, st, sem };
  });
  const mapa: RotaMapa[] = useMemo(() => resumo.map(({ r, ps }) => ({ id: r.id, ordem: r.ordem, geometria: r.geometria, paradas: ps.map((p, k) => ({ seq: k + 1, lat: p.lat, lng: p.lng, rotulo: [p.itens[0].endereco, p.itens[0].numero].filter(Boolean).join(", "), status: statusParada(p.itens) })) })), [rotas, itens]);
  const veiculos: VeiculoMapa[] = useMemo(() => rotas.filter((r) => r.pos_lat != null && !r.concluida_em).map((r) => ({ lat: +r.pos_lat, lng: +r.pos_lng, ordem: r.ordem,
    rotulo: `Rota ${r.ordem} · ${nomeDaRota(r)} · há ${haMin(r.pos_em)} min`, trilha: (trilhaQ.data ?? []).filter((p) => p.rota_id === r.id).map((p) => [+p.lat, +p.lng] as [number, number]) })), [rotas, trilhaQ.data]);

  // comprovantes: fotos no bucket privado, abertas por link assinado (1 h)
  const comBaixa = useMemo(() => itens.filter((i) => i.entrega_status).sort((a, b) => String(b.entrega_em).localeCompare(String(a.entrega_em))), [itens]);
  const caminhos = [...new Set(comBaixa.map((i) => i.entrega_foto).filter(Boolean))] as string[];
  const fotosQ = useQuery({ queryKey: ["log-entregas-fotos", caminhos.join("|")], enabled: aberto && caminhos.length > 0, staleTime: 50 * 60_000, queryFn: async () => {
    const { data } = await sb.storage.from("entregas-fotos").createSignedUrls(caminhos, 3600);
    return Object.fromEntries((data ?? []).filter((x: any) => x.signedUrl).map((x: any) => [x.path, x.signedUrl])) as Record<string, string>; } });
  const [verFoto, setVerFoto] = useState<any | null>(null); const [verComp, setVerComp] = useState(false);
  const ordemDe = Object.fromEntries(rotas.map((r) => [r.id, r.ordem]));
  const horaBR = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
  const url = (t: string) => `${window.location.origin}/entrega/${t}`;
  async function gerarLinks(novo = false, rotaId?: string) {
    setGerando(true);
    try { await gerar({ data: { loteId: lote.id, rotaId, novo } }); await rotasQ.refetch(); toast.success(novo ? "Link novo gerado — o anterior deixou de valer." : "Links dos motoristas prontos."); }
    catch (e: any) { toast.error(e?.message ?? "Não consegui gerar os links."); } finally { setGerando(false); }
  }
  const msgWhats = (r: any) => `Olá, ${nomeDaRota(r)}! Sua rota de entregas da Mágio (rota ${r.ordem}${r.dia ? `, ${dataBR(r.dia)}` : ""}): ${url(r.token_motorista)}\nAbra no celular, toque em "Iniciar rota" e deixe a página aberta durante as entregas.`;
  const semLink = rotas.filter((r) => !r.token_motorista).length;
  const totais = resumo.reduce((a, x) => ({ ent: a.ent + (porRota[x.r.id] ?? []).filter((i) => i.entrega_status === "ENTREGUE").length, nao: a.nao + x.nao.length, tot: a.tot + (porRota[x.r.id] ?? []).length }), { ent: 0, nao: 0, tot: 0 });

  return <div className="rounded-lg border">
    <button type="button" onClick={() => setAberto(!aberto)} className="flex w-full flex-wrap items-center gap-2 p-2.5 text-left text-sm">
      {aberto ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<Radio className="size-4 text-emerald-600" /><b>Acompanhamento em tempo real</b>
      <span className="text-xs text-muted-foreground">link do motorista com a rota inteira · posição dos carros · baixa de cada entrega</span>
      {aberto && (rotasQ.isFetching || itensQ.isFetching) && <Loader2 className="ml-auto size-3.5 animate-spin text-muted-foreground" />}
    </button>
    {aberto && <div className="space-y-2 border-t p-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span><b>{totais.ent}</b> entregue(s) · <b className={totais.nao ? "text-red-700" : ""}>{totais.nao}</b> não entregue(s) · <b>{totais.tot - totais.ent - totais.nao}</b> pendente(s) de {totais.tot}</span>
        <span className="text-muted-foreground">· atualiza a cada 15 s</span>
        {semLink > 0 && <Button size="sm" className="ml-auto" disabled={gerando} onClick={() => void gerarLinks()}>{gerando ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}Gerar links dos motoristas ({semLink})</Button>}
      </div>
      <MapaRotas origem={origem} rotas={mapa} soltos={[]} veiculos={veiculos} />
      <div className="overflow-x-auto rounded-md border"><table className="w-full text-sm">
        <thead className="bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Rota</th><th className="p-2">Motorista</th><th className="p-2">Situação</th><th className="p-2">Paradas</th><th className="p-2">Próxima</th><th className="p-2">Link do motorista</th></tr></thead>
        <tbody>{resumo.map(({ r, ps, feitas, prox, eta, nao, atraso, st, sem }) => <tr key={r.id} className="border-t align-top">
          <td className="p-2"><span className="mr-1 inline-block size-3 rounded-full align-middle" style={{ background: CORES_ROTA[(r.ordem - 1) % CORES_ROTA.length] }} /><b>Rota {r.ordem}</b><div className="text-xs text-muted-foreground">{r.dia ? dataBR(r.dia) : "sem dia"} · {r.setor && r.setor !== "INTERIOR" ? rotuloSetor(r.setor) : r.regiao === "INTERIOR" ? "Interior" : ""}</div></td>
          <td className="p-2">{nomeDaRota(r)}</td>
          <td className="p-2"><span className={`font-semibold ${r.concluida_em ? "text-emerald-700" : r.iniciada_em ? (sem != null && sem > 5 ? "text-amber-700" : "text-sky-700") : "text-muted-foreground"}`}>{st}</span>
            {atraso != null && atraso > 15 && <div className="text-xs font-semibold text-red-700">{atraso} min atrasado</div>}
            {nao.length > 0 && <div className="text-xs text-red-700">{nao.length} não entregue(s): {nao.slice(0, 3).map((i) => `${i.cliente ?? `linha ${i.linha}`} (${i.entrega_obs})`).join("; ")}</div>}</td>
          <td className="p-2 tabular-nums"><b>{feitas}</b>/{ps.length}<div className="mt-1 h-1.5 w-24 overflow-hidden rounded bg-muted"><div className="h-full bg-emerald-500" style={{ width: `${ps.length ? (feitas / ps.length) * 100 : 0}%` }} /></div></td>
          <td className="p-2 text-xs">{prox ? <>{[prox.itens[0].endereco, prox.itens[0].numero].filter(Boolean).join(", ")}{prox.itens.length > 1 ? ` (${prox.itens.length} pedidos)` : ""}<div className="text-muted-foreground">previsto {eta ?? "—"}</div></> : "—"}</td>
          <td className="p-2">{r.token_motorista ? <div className="flex flex-wrap gap-1">
            <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard?.writeText(url(r.token_motorista)).then(() => toast.success("Link copiado.")); }}><Copy className="size-3.5" />Copiar</Button>
            <Button size="sm" variant="outline" asChild><a href={`https://wa.me/?text=${encodeURIComponent(msgWhats(r))}`} target="_blank" rel="noreferrer"><Send className="size-3.5" />WhatsApp</a></Button>
            <Button size="sm" variant="ghost" asChild><a href={url(r.token_motorista)} target="_blank" rel="noreferrer">Abrir</a></Button>
            <Button size="sm" variant="ghost" disabled={gerando} title="Gera outro link e invalida o atual" onClick={() => void gerarLinks(true, r.id)}>Novo link</Button>
          </div> : <span className="text-xs text-muted-foreground">sem link</span>}</td>
        </tr>)}</tbody>
      </table></div>
      <div className="rounded-md border">
        <button type="button" onClick={() => setVerComp(!verComp)} className="flex w-full items-center gap-2 p-2 text-left text-sm">
          {verComp ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<Camera className="size-4" /><b>Comprovantes de entrega</b>
          <span className="text-xs text-muted-foreground">{comBaixa.length ? `${comBaixa.filter((i) => i.entrega_status === "ENTREGUE").length} entregue(s) com foto e recebedor · ${comBaixa.filter((i) => i.entrega_status === "NAO_ENTREGUE").length} não entregue(s)` : "nenhuma baixa ainda"}</span>
        </button>
        {verComp && comBaixa.length > 0 && <div className="overflow-x-auto border-t"><table className="w-full text-sm">
          <thead className="bg-muted text-left text-[11px] uppercase text-muted-foreground"><tr><th className="p-2">Quando</th><th className="p-2">Rota</th><th className="p-2">Cliente / endereço</th><th className="p-2">Situação</th><th className="p-2">Recebido por</th><th className="p-2">Foto</th></tr></thead>
          <tbody>{comBaixa.map((i) => { const f = i.entrega_foto ? fotosQ.data?.[i.entrega_foto] : null; return <tr key={i.id} className="border-t align-top">
            <td className="p-2 whitespace-nowrap tabular-nums">{horaBR(i.entrega_em)}</td>
            <td className="p-2">Rota {ordemDe[i.rota_id] ?? "—"}</td>
            <td className="p-2"><b>{i.cliente ?? `Linha ${i.linha}`}</b>{i.pedido ? ` · ${i.pedido}` : ""}<div className="text-xs text-muted-foreground">{[i.endereco, i.numero].filter(Boolean).join(", ")}{i.bairro ? ` · ${i.bairro}` : ""}</div></td>
            <td className="p-2">{i.entrega_status === "ENTREGUE" ? <span className="font-semibold text-emerald-700">Entregue</span> : <span className="font-semibold text-red-700">Não entregue</span>}{i.entrega_obs ? <div className="text-xs text-muted-foreground">{i.entrega_obs}</div> : null}</td>
            <td className="p-2">{i.entrega_recebedor ?? "—"}{i.entrega_documento ? <div className="text-xs text-muted-foreground">doc. {i.entrega_documento}</div> : null}</td>
            <td className="p-2">{i.entrega_foto ? (f ? <button type="button" onClick={() => setVerFoto({ ...i, url: f })}><img src={f} alt="Comprovante" className="h-14 w-14 rounded border object-cover" /></button> : <Loader2 className="size-4 animate-spin text-muted-foreground" />) : <span className="text-xs text-muted-foreground">sem foto</span>}</td>
          </tr>; })}</tbody></table></div>}
      </div>
      {verFoto && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/70 p-4" onClick={() => setVerFoto(null)}>
        <div className="max-h-full max-w-3xl overflow-auto rounded-lg bg-background p-3" onClick={(e) => e.stopPropagation()}>
          <div className="mb-2 flex items-start justify-between gap-3 text-sm"><div><b>{verFoto.cliente ?? `Linha ${verFoto.linha}`}</b> · {[verFoto.endereco, verFoto.numero].filter(Boolean).join(", ")}
            <div className="text-muted-foreground">{verFoto.entrega_status === "ENTREGUE" ? `Entregue ${horaBR(verFoto.entrega_em)} · recebido por ${verFoto.entrega_recebedor ?? "—"}${verFoto.entrega_documento ? ` (doc. ${verFoto.entrega_documento})` : ""}` : `Não entregue ${horaBR(verFoto.entrega_em)} · ${verFoto.entrega_obs ?? ""}`}</div></div>
            <Button size="icon" variant="ghost" onClick={() => setVerFoto(null)} aria-label="Fechar"><X className="size-5" /></Button></div>
          <img src={verFoto.url} alt="Comprovante de entrega" className="max-h-[75vh] w-full object-contain" />
          <a href={verFoto.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-sky-700 underline">Abrir em tamanho original</a>
        </div>
      </div>}
      <p className="text-[11px] text-muted-foreground">O motorista abre o link no celular (sem login), vê a rota inteira em ordem, navega parada a parada pelo Google Maps ou Waze e dá baixa em cada entrega com foto do comprovante e nome de quem recebeu; a posição do carro vem enquanto a página dele está aberta. O link vale até 3 dias depois do dia da rota. Replanejar as rotas troca os links.</p>
    </div>}
  </div>;
}
