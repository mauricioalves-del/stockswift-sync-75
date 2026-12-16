// Calculadora flutuante da conferência: fica por cima da lista (arrastável), minimiza ou fecha, e já parte do lote
// selecionado — o resultado pode ir direto para a quantidade desse lote, sem o conferente sair do inventário.
// O lote também pode ser escolhido dentro da calculadora (busca, anterior/próximo, próximo sem contagem).
import { useEffect, useRef, useState } from "react";
import { Calculator, ChevronLeft, ChevronRight, Minus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Lote em que a calculadora trabalha (o último selecionado na conferência). */
export type AlvoCalculadora = { id: string; lote: string; sku: string; desc: string; atual: string; contado?: boolean };

/** Avalia + − × ÷ e parênteses com vírgula ou ponto decimal, sem eval. Devolve null se a conta estiver incompleta. */
export function avaliarConta(txt: string): number | null {
  const s = txt.replace(/\s+/g, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,/g, ".");
  if (!s) return null;
  let i = 0;
  const peek = () => s[i];
  function num(): number | null {
    if (peek() === "(") { i++; const v = soma(); if (peek() !== ")") return null; i++; return v; }
    if (peek() === "-") { i++; const v = num(); return v == null ? null : -v; }
    if (peek() === "+") { i++; return num(); }
    const m = /^\d*\.?\d+|^\d+\./.exec(s.slice(i)); if (!m) return null; i += m[0].length;
    let v = Number(m[0]);
    if (peek() === "%") { i++; v = v / 100; }
    return v;
  }
  function produto(): number | null {
    let v = num(); if (v == null) return null;
    while (peek() === "*" || peek() === "/") { const op = s[i++]; const d = num(); if (d == null) return null; v = op === "*" ? v * d : d === 0 ? NaN : v / d; }
    return v;
  }
  function soma(): number | null {
    let v = produto(); if (v == null) return null;
    while (peek() === "+" || peek() === "-") { const op = s[i++]; const d = produto(); if (d == null) return null; v = op === "+" ? v + d : v - d; }
    return v;
  }
  const v = soma();
  if (v == null || i !== s.length || !Number.isFinite(v)) return null;
  return Math.round(v * 1e6) / 1e6;
}
const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 6 });

export function CalculadoraFlutuante({ alvo, lotes = [], podeAplicar, onAplicar, onSelecionar, onFechar }: {
  alvo: AlvoCalculadora | null; lotes?: AlvoCalculadora[]; podeAplicar: boolean; onAplicar: (valor: number) => void; onSelecionar?: (id: string) => void; onFechar: () => void;
}) {
  // escolher o lote sem sair da calculadora: busca por lote/SKU/produto e anterior/próximo na ordem da lista
  const [busca, setBusca] = useState(""); const [escolhendo, setEscolhendo] = useState(false);
  const idx = alvo ? lotes.findIndex((l) => l.id === alvo.id) : -1;
  const ir = (d: number) => { if (!lotes.length || !onSelecionar) return; const n = idx < 0 ? 0 : (idx + d + lotes.length) % lotes.length; onSelecionar(lotes[n].id); };
  const proximoPendente = () => { if (!onSelecionar) return; for (let k = 1; k <= lotes.length; k++) { const l = lotes[((idx < 0 ? -1 : idx) + k) % lotes.length]; if (!l.contado) return onSelecionar(l.id); } };
  const termo = busca.trim().toLowerCase();
  const achados = termo ? lotes.filter((l) => `${l.lote} ${l.sku} ${l.desc}`.toLowerCase().includes(termo)).slice(0, 30) : lotes.slice(Math.max(0, idx - 3), Math.max(0, idx - 3) + 30);
  const [conta, setConta] = useState(alvo?.atual ?? "");
  const [min, setMin] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const arraste = useRef<{ dx: number; dy: number } | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  // trocou o lote selecionado: a conta recomeça da quantidade dele
  useEffect(() => { setConta(alvo?.atual ?? ""); }, [alvo?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = avaliarConta(conta);

  const tecla = (k: string) => {
    if (k === "C") return setConta("");
    if (k === "⌫") return setConta((c) => c.slice(0, -1));
    if (k === "=") { if (res != null) setConta(String(res).replace(".", ",")); return; }
    setConta((c) => c + k);
  };
  useEffect(() => {
    if (min) return;
    const h = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !el.dataset.calc) return; // não rouba a digitação da conferência nem da busca de lote
      if (/^[0-9+\-*/().,%]$/.test(e.key)) { e.preventDefault(); tecla(e.key === "*" ? "×" : e.key === "/" ? "÷" : e.key === "." ? "," : e.key); }
      else if (e.key === "Enter" || e.key === "=") { e.preventDefault(); tecla("="); }
      else if (e.key === "Backspace") { e.preventDefault(); tecla("⌫"); }
      else if (e.key === "Escape") { e.preventDefault(); setMin(true); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [min, res]); // eslint-disable-line react-hooks/exhaustive-deps

  const inicio = (e: React.PointerEvent) => {
    const r = caixa.current?.getBoundingClientRect(); if (!r) return;
    arraste.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const mover = (e: React.PointerEvent) => {
    if (!arraste.current) return;
    const w = caixa.current?.offsetWidth ?? 280, h = caixa.current?.offsetHeight ?? 400;
    setPos({ x: Math.min(Math.max(0, e.clientX - arraste.current.dx), window.innerWidth - w), y: Math.min(Math.max(0, e.clientY - arraste.current.dy), window.innerHeight - h) });
  };
  const fim = () => { arraste.current = null; };

  if (min) return (
    <button className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-semibold shadow-lg" onClick={() => setMin(false)} title="Abrir a calculadora">
      <Calculator className="size-4" />{res != null ? fmt(res) : "Calculadora"}{alvo && <span className="text-xs font-normal text-muted-foreground">· {alvo.lote || "sem lote"}</span>}
    </button>
  );

  const teclas = ["C", "(", ")", "÷", "7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "0", ",", "⌫", "="];
  return (
    <div ref={caixa} role="dialog" aria-label="Calculadora" className="fixed z-50 w-[280px] select-none rounded-2xl border bg-card shadow-2xl"
      style={pos ? { left: pos.x, top: pos.y } : { right: 16, bottom: 16 }}>
      <div className="flex cursor-move items-center gap-2 rounded-t-2xl border-b bg-muted/60 px-3 py-2 touch-none" onPointerDown={inicio} onPointerMove={mover} onPointerUp={fim} onPointerCancel={fim}>
        <Calculator className="size-4 shrink-0" />
        <div className="min-w-0 flex-1 text-xs leading-tight">
          <div className="font-semibold">Calculadora</div>
          <div className="text-[11px] text-muted-foreground">{lotes.length ? `${idx >= 0 ? idx + 1 : "–"} de ${lotes.length} lotes` : "conferência"}</div>
        </div>
        <button className="grid size-7 place-items-center rounded hover:bg-muted" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMin(true)} title="Minimizar" aria-label="Minimizar calculadora"><Minus className="size-4" /></button>
        <button className="grid size-7 place-items-center rounded hover:bg-muted" onPointerDown={(e) => e.stopPropagation()} onClick={onFechar} title="Fechar" aria-label="Fechar calculadora"><X className="size-4" /></button>
      </div>
      <div className="p-3">
        {onSelecionar && lotes.length > 0 && <div className="mb-2">
          <div className="flex items-stretch gap-1">
            <button type="button" className="grid w-8 shrink-0 place-items-center rounded-lg border bg-background hover:bg-muted" onClick={() => ir(-1)} title="Lote anterior" aria-label="Lote anterior"><ChevronLeft className="size-4" /></button>
            <button type="button" className="min-w-0 flex-1 rounded-lg border bg-background px-2 py-1 text-left hover:bg-muted" onClick={() => { setEscolhendo(!escolhendo); setBusca(""); }} title="Escolher outro lote">
              {alvo ? <><div className="break-all font-mono text-[11px] font-semibold leading-tight">{alvo.lote || "sem lote"}</div><div className="truncate text-[10px] text-muted-foreground">{alvo.sku} · {alvo.desc}</div></> : <div className="py-1 text-xs text-muted-foreground">Escolher o lote…</div>}
            </button>
            <button type="button" className="grid w-8 shrink-0 place-items-center rounded-lg border bg-background hover:bg-muted" onClick={() => ir(1)} title="Próximo lote" aria-label="Próximo lote"><ChevronRight className="size-4" /></button>
          </div>
          {escolhendo && <div className="mt-1 rounded-lg border bg-background p-1">
            <div className="flex items-center gap-1 px-1"><Search className="size-3.5 text-muted-foreground" /><input autoFocus className="h-8 min-w-0 flex-1 bg-transparent text-xs outline-none" placeholder="Buscar lote, SKU ou produto" value={busca} onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && achados[0]) { onSelecionar(achados[0].id); setEscolhendo(false); } if (e.key === "Escape") setEscolhendo(false); }} /></div>
            <div className="max-h-48 overflow-auto">{achados.length ? achados.map((l) => <button key={l.id} type="button" onClick={() => { onSelecionar(l.id); setEscolhendo(false); }}
              className={`block w-full rounded px-2 py-1 text-left hover:bg-muted ${l.id === alvo?.id ? "bg-muted" : ""}`}>
              <div className="flex items-center justify-between gap-2"><span className="break-all font-mono text-[11px]">{l.lote || "sem lote"}</span><span className={`shrink-0 text-[10px] ${l.contado ? "text-emerald-700" : "text-muted-foreground"}`}>{l.atual !== "" ? l.atual : "—"}</span></div>
              <div className="truncate text-[10px] text-muted-foreground">{l.sku} · {l.desc}</div></button>) : <div className="px-2 py-2 text-xs text-muted-foreground">Nenhum lote encontrado.</div>}</div>
          </div>}
          {!escolhendo && lotes.some((l) => !l.contado) && <button type="button" className="mt-1 text-[11px] text-primary underline-offset-2 hover:underline" onClick={proximoPendente}>Ir para o próximo lote sem contagem</button>}
        </div>}
        <input data-calc="1" className="w-full rounded-lg border bg-background px-3 py-2 text-right font-mono text-lg tabular-nums" value={conta} onChange={(e) => setConta(e.target.value.replace(/[^0-9+\-*/().,%×÷ ]/g, ""))}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); tecla("="); } }} placeholder="ex.: 12×24+7" inputMode="decimal" aria-label="Conta" />
        <div className="mt-1 h-5 text-right text-sm tabular-nums text-muted-foreground">{res != null && conta.trim() !== String(res).replace(".", ",") ? `= ${fmt(res)}` : ""}</div>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {teclas.map((k) => <button key={k} type="button" onClick={() => tecla(k)}
            className={`h-11 rounded-lg text-base font-semibold active:scale-95 ${k === "=" ? "bg-primary text-primary-foreground" : /[÷×+\-()]/.test(k) ? "bg-muted" : k === "C" || k === "⌫" ? "bg-muted text-red-700" : "border bg-background"}`}>{k}</button>)}
        </div>
        {alvo && podeAplicar && <div className="mt-3 grid grid-cols-2 gap-1.5">
          <Button variant="secondary" className="h-10" disabled={res == null || res < 0} onClick={() => res != null && onAplicar(res)} title={`Lança no lote ${alvo.lote || "sem lote"}`}>Usar {res != null ? fmt(res) : ""}</Button>
          <Button className="h-10" disabled={res == null || res < 0 || !onSelecionar || lotes.length < 2} onClick={() => { if (res == null) return; onAplicar(res); ir(1); }} title="Lança no lote e já abre o próximo">Usar e próximo <ChevronRight className="ml-0.5 size-4" /></Button>
        </div>}
        <p className="mt-2 text-[10px] leading-tight text-muted-foreground">Escolha o lote acima (ou clique no lote na lista). Ex.: 12×24+7 (caixas × unidades + avulsas).</p>
      </div>
    </div>
  );
}
