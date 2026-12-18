// Voz do assistente (navegador): reconhecimento pt-BR (Web Speech API) com palavra de ativação ou toque para falar,
// e fala pt-BR em trechos curtos. Enquanto fala, o microfone fica pausado (para não ouvir a própria voz).
import { useCallback, useEffect, useRef, useState } from "react";
import { dividirFala, separarAtivacao, ESTILOS_VOZ, type EstiloVoz } from "@/lib/ia-controle-voz";

export type EstadoVoz = "parado" | "aguardando_ativacao" | "ouvindo" | "pensando" | "falando";

export function useVozAssistente(opts: { nome: string; estilo?: EstiloVoz; aoFalarComigo: (texto: string) => void }) {
  const Rec: any = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
  const suportado = !!Rec && typeof window !== "undefined" && !!window.speechSynthesis;
  const [estado, setEstadoBruto] = useState<EstadoVoz>("parado");
  const estadoRef = useRef<EstadoVoz>("parado");
  const setEstado = (e: EstadoVoz | ((a: EstadoVoz) => EstadoVoz)) => setEstadoBruto((ant) => { const n = typeof e === "function" ? e(ant) : e; estadoRef.current = n; return n; });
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
  const estiloRef = useRef<EstiloVoz>(opts.estilo ?? "natural");
  estiloRef.current = opts.estilo ?? "natural";
  const falasRef = useRef<SpeechSynthesisUtterance[]>([]); // mantém referência (o Chrome corta falas coletadas pelo GC)
  const [ouvido, setOuvido] = useState(""); // última frase final ouvida, com ou sem ativação (diagnóstico na tela)

  const criar = useCallback((continuo: boolean) => {
    const r = new Rec();
    r.lang = "pt-BR"; r.continuous = continuo; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = (ev: any) => {
      const res = ev.results[ev.results.length - 1];
      const frase = String(res[0]?.transcript ?? "");
      setTranscricao(frase);
      if (!res.isFinal) return;
      setOuvido(frase);
      if (continuo) {
        const { ativou, resto } = separarAtivacao(frase, nomeRef.current);
        if (!ativou) { setTranscricao(`Ouvi "${frase}", mas sem o nome "${nomeRef.current}" no começo.`); return; }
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
    const synth = window.speechSynthesis;
    if (!synth || !texto.trim()) { retomarMicrofone(); return; }
    ultimaFalaRef.current = texto;
    pausarMicrofone();
    setEstado("falando");
    const estilo = ESTILOS_VOZ[estiloRef.current];
    const vozes = synth.getVoices().filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("pt"));
    const masc = (v: SpeechSynthesisVoice) => /daniel|antonio|ricardo|male|masculin/i.test(v.name);
    // Vozes do próprio sistema (offline) primeiro: são as mais estáveis no Chrome/Edge.
    const ordem = [...vozes].sort((a, b) =>
      Number(b.lang.toLowerCase().includes("br")) - Number(a.lang.toLowerCase().includes("br"))
      || (estilo.preferirMasculina ? Number(masc(b)) - Number(masc(a)) : 0)
      || Number(b.localService) - Number(a.localService));
    const voz = ordem[0];
    const iniciar = () => {
      const partes = dividirFala(texto);
      falasRef.current = partes.map((p, i) => {
        const u = new SpeechSynthesisUtterance(p);
        u.lang = voz?.lang ?? "pt-BR"; u.rate = estilo.rate; u.pitch = estilo.pitch; if (voz) u.voice = voz;
        if (i === partes.length - 1) { u.onend = () => retomarMicrofone(); u.onerror = () => retomarMicrofone(); }
        return u;
      });
      falasRef.current.forEach((u) => synth.speak(u));
    };
    // Só cancela se houver algo tocando; e espera um instante — o Chrome pode descartar uma fala enviada logo após cancel().
    if (synth.speaking || synth.pending) { synth.cancel(); setTimeout(iniciar, 150); } else iniciar();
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
    if (sim) { pausarMicrofone(); setEstado("pensando"); }
    else if (!window.speechSynthesis?.speaking && !window.speechSynthesis?.pending && estadoRef.current !== "falando") retomarMicrofone();
  }, []);

  useEffect(() => {
    // carrega as vozes (Chrome entrega a lista de forma assíncrona) e libera tudo ao sair da tela
    window.speechSynthesis?.getVoices();
    return () => { continuoRef.current = false; try { recRef.current?.abort(); } catch { /* nada */ } window.speechSynthesis?.cancel(); };
  }, []);

  return { suportado, estado, maosLivres, transcricao, ouvido, erro, ouvirUmaVez, alternarMaosLivres, falar, pararFala, repetir, marcarPensando };
}
