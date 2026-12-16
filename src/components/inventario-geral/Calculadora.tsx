// Calculadora flutuante da conferência: fica por cima da lista (arrastável), minimiza ou fecha, e já parte do lote
// selecionado — o resultado pode ir direto para a quantidade desse lote, sem o conferente sair do inventário.
import { useEffect, useRef, useState } from "react";
import { Calculator, Minus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Lote em que a calculadora trabalha (o último selecionado na conferência). */
export type AlvoCalculadora = { id: string; lote: string; sku: string; desc: string; atual: string };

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

export function CalculadoraFlutuante({ alvo, podeAplicar, onAplicar, onFechar }: {
  alvo: AlvoCalculadora | null; podeAplicar: boolean; onAplicar: (valor: number) => void; onFechar: () => void;
}) {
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
      if (!caixa.current?.contains(el) && el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return; // não rouba a digitação da conferência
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
          {alvo ? <div className="truncate text-[11px] text-muted-foreground" title={`${alvo.sku} · ${alvo.desc}`}>Lote {alvo.lote || "sem lote"} · {alvo.sku}</div> : <div className="text-[11px] text-muted-foreground">selecione a quantidade de um lote</div>}
        </div>
        <button className="grid size-7 place-items-center rounded hover:bg-muted" onPointerDown={(e) => e.stopPropagation()} onClick={() => setMin(true)} title="Minimizar" aria-label="Minimizar calculadora"><Minus className="size-4" /></button>
        <button className="grid size-7 place-items-center rounded hover:bg-muted" onPointerDown={(e) => e.stopPropagation()} onClick={onFechar} title="Fechar" aria-label="Fechar calculadora"><X className="size-4" /></button>
      </div>
      <div className="p-3">
        <input className="w-full rounded-lg border bg-background px-3 py-2 text-right font-mono text-lg tabular-nums" value={conta} onChange={(e) => setConta(e.target.value.replace(/[^0-9+\-*/().,%×÷ ]/g, ""))}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); tecla("="); } }} placeholder="ex.: 12×24+7" inputMode="decimal" aria-label="Conta" />
        <div className="mt-1 h-5 text-right text-sm tabular-nums text-muted-foreground">{res != null && conta.trim() !== String(res).replace(".", ",") ? `= ${fmt(res)}` : ""}</div>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {teclas.map((k) => <button key={k} type="button" onClick={() => tecla(k)}
            className={`h-11 rounded-lg text-base font-semibold active:scale-95 ${k === "=" ? "bg-primary text-primary-foreground" : /[÷×+\-()]/.test(k) ? "bg-muted" : k === "C" || k === "⌫" ? "bg-muted text-red-700" : "border bg-background"}`}>{k}</button>)}
        </div>
        {alvo && podeAplicar && <Button className="mt-3 h-10 w-full" disabled={res == null || res < 0} onClick={() => res != null && onAplicar(res)}>
          Usar {res != null ? fmt(res) : ""} no lote {alvo.lote || "sem lote"}
        </Button>}
        <p className="mt-2 text-[10px] leading-tight text-muted-foreground">Clique na quantidade de um lote para trocar o lote da calculadora. Ex.: 12×24+7 (caixas × unidades + avulsas).</p>
      </div>
    </div>
  );
}
