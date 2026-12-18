// Voz do assistente (navegador): reconhecimento pt-BR (Web Speech API) com palavra de ativação ou toque para falar,
// e fala pt-BR em trechos curtos. Enquanto fala, o microfone fica pausado (para não ouvir a própria voz).
import { useCallback, useEffect, useRef, useState } from "react";
import { dividirFala, separarAtivacao } from "@/lib/ia-controle-voz";

export type EstadoVoz = "parado" | "aguardando_ativacao" | "ouvindo" | "pensando" | "falando";

export function useVozAssistente(opts: { nome: string; aoFalarComigo: (texto: string) => void }) {
  const Rec: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
  const suportado = !!Rec && typeof window !== "undefined" && !!window.speechSynthesis;
  const [estado, setEstado] = useState<EstadoVoz>("parado");
  const [maosLivres, setMaosLivres] = useState(false);
  const [transcricao, setTranscricao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const recRef = useRef<any>(null);
  const continuoRef = useRef(false);
  const pausadoRef = useRef(false);
  const ultimaFalaRef = useRef("");
  const aoFalarRef = useRef(opts.aoFalarComigo);
  aoFalarRef.current = opts.aoFalarComigo;
  const nomeRef = useRef(opts.nome);
  nomeRef.current = opts.nome;

  const criar = useCallback((continuo: boolean) => {
    const r = new Rec();
    r.lang = "pt-BR"; r.continuous = continuo; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (ev: any) => {
      const res = ev.results[ev.results.length - 1];
      const frase = String(res[0]?.transcript ?? "");
      setTranscricao(frase);
      if (!res.isFinal) return;
      if (continuo) {
        const { ativou, resto } = separarAtivacao(frase, nomeRef.current);
        if (!ativou) return;
        if (!resto) { setTranscricao(`${nomeRef.current}: estou ouvindo…`); return; }
        aoFalarRef.current(resto);
      } else {
        aoFalarRef.current(frase);
      }
    };
    r.onstart = () => setEstado(continuo ? "aguardando_ativacao" : "ouvindo");
    r.onend = () => {
      if (continuoRef.current && !pausadoRef.current) { try { r.start(); } catch { /* reiniciando */ } return; }
      setEstado((e) => (e === "ouvindo" || e === "aguardando_ativacao" ? "parado" : e));
    };
    r.onerror = (e: any) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setErro("O navegador não permitiu usar o microfone."); continuoRef.current = false; setMaosLivres(false); setEstado("parado");
      } else if (e.error !== "no-speech" && e.error !== "aborted") setErro(`Microfone: ${e.error}`);
    };
    return r;
  }, [Rec]);

  const pausarMicrofone = () => { pausadoRef.current = true; try { recRef.current?.stop(); } catch { /* parado */ } };
  const retomarMicrofone = () => {
    pausadoRef.current = false;
    if (continuoRef.current) { try { recRef.current?.start(); } catch { /* já ativo */ } setEstado("aguardando_ativacao"); }
    else setEstado("parado");
  };

  const pararFala = useCallback(() => {
    window.speechSynthesis?.cancel();
    retomarMicrofone();
  }, []);

  const falar = useCallback((texto: string) => {
    if (!window.speechSynthesis || !texto.trim()) { retomarMicrofone(); return; }
    ultimaFalaRef.current = texto;
    window.speechSynthesis.cancel();
    pausarMicrofone();
    setEstado("falando");
    const vozes = window.speechSynthesis.getVoices();
    const voz = vozes.find((v) => v.lang?.toLowerCase() === "pt-br" && /google|natural|online/i.test(v.name))
      ?? vozes.find((v) => v.lang?.toLowerCase().startsWith("pt-br")) ?? vozes.find((v) => v.lang?.toLowerCase().startsWith("pt"));
    const partes = dividirFala(texto);
    partes.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p);
      u.lang = "pt-BR"; u.rate = 1.05; if (voz) u.voice = voz;
      if (i === partes.length - 1) { u.onend = () => retomarMicrofone(); u.onerror = () => retomarMicrofone(); }
      window.speechSynthesis.speak(u);
    });
  }, []);

  const repetir = useCallback(() => { if (ultimaFalaRef.current) falar(ultimaFalaRef.current); }, [falar]);

  const ouvirUmaVez = useCallback(() => {
    if (!suportado) return;
    window.speechSynthesis.cancel();
    try { recRef.current?.abort(); } catch { /* nada */ }
    continuoRef.current = false; setMaosLivres(false); setErro(null); setTranscricao("");
    recRef.current = criar(false); recRef.current.start();
  }, [suportado, criar]);

  const alternarMaosLivres = useCallback(() => {
    if (!suportado) return;
    if (continuoRef.current) {
      continuoRef.current = false; setMaosLivres(false);
      try { recRef.current?.stop(); } catch { /* parado */ } setEstado("parado"); return;
    }
    try { recRef.current?.abort(); } catch { /* nada */ }
    continuoRef.current = true; setMaosLivres(true); setErro(null);
    recRef.current = criar(true); recRef.current.start();
  }, [suportado, criar]);

  const marcarPensando = useCallback((sim: boolean) => {
    if (sim) { pausarMicrofone(); setEstado("pensando"); } else if (!window.speechSynthesis?.speaking) retomarMicrofone();
  }, []);

  useEffect(() => {
    // carrega as vozes (Chrome entrega a lista de forma assíncrona) e libera tudo ao sair da tela
    window.speechSynthesis?.getVoices();
    return () => { continuoRef.current = false; try { recRef.current?.abort(); } catch { /* nada */ } window.speechSynthesis?.cancel(); };
  }, []);

  return { suportado, estado, maosLivres, transcricao, erro, ouvirUmaVez, alternarMaosLivres, falar, pararFala, repetir, marcarPensando };
}
