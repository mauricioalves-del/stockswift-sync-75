// IA de Controle — voz (puro, testável). Arquitetura clássica de assistente pessoal:
// palavra de ativação → transcrição (pt-BR) → roteador de intenções (comandos locais rápidos) → senão, pergunta à IA →
// resposta falada curta (primeiro parágrafo) + texto completo na tela. Interromper falando "parar".

export type Intencao =
  | { tipo: "parar" }
  | { tipo: "rodar_radar" }
  | { tipo: "ler_resumo" }
  | { tipo: "criticos" }
  | { tipo: "abrir_aba"; aba: "radar" | "planos" | "chat" | "memoria" }
  | { tipo: "apresentacao" }
  | { tipo: "nova_conversa" }
  | { tipo: "repetir" }
  | { tipo: "pergunta"; texto: string }
  | { tipo: "vazio" };

export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Verifica a palavra de ativação ("controle", "ei controle", "ok controle"…) e devolve o resto da frase. */
export function separarAtivacao(frase: string, nome: string): { ativou: boolean; resto: string } {
  const n = normalizar(frase), alvo = normalizar(nome);
  if (!alvo) return { ativou: true, resto: frase.trim() };
  const m = new RegExp(`^(?:(?:ei|hey|oi|ok|ola|fala)\\s+)?${alvo.replace(/\s+/g, "\\s+")}\\b[\\s,]*`).exec(n);
  if (!m) return { ativou: false, resto: "" };
  // corta o mesmo número de palavras do original para preservar acentos e pontuação na pergunta
  const palavras = m[0].trim().split(" ").length;
  return { ativou: true, resto: frase.trim().split(/\s+/).slice(palavras).join(" ").replace(/^[,.\s]+/, "") };
}

const tem = (n: string, ...ps: string[]) => ps.some((p) => new RegExp(`\\b${p}\\b`).test(n));

/** Comandos de voz resolvidos localmente (sem custo de IA); o resto vira pergunta à analista. */
export function interpretar(texto: string): Intencao {
  const n = normalizar(texto);
  if (!n) return { tipo: "vazio" };
  if (/^(para|parar|pare|silencio|chega|cancela|cancelar|cala a boca)$/.test(n)) return { tipo: "parar" };
  if (/^(repete|repetir|repita|fala de novo|o que voce disse)$/.test(n)) return { tipo: "repetir" };
  if (tem(n, "rodar|roda|rode|atualizar|atualiza|atualize|executar|executa") && tem(n, "radar")) return { tipo: "rodar_radar" };
  if (tem(n, "resumo") && (tem(n, "radar|dia|hoje|executivo") || n.split(" ").length <= 3)) return { tipo: "ler_resumo" };
  if (tem(n, "criticos|critico|criticas|critica") && n.split(" ").length <= 8 && !tem(n, "por que|porque|como|plano")) return { tipo: "criticos" };
  if (tem(n, "gerar|gera|gere|montar|monta|monte|criar|cria|crie") && tem(n, "apresentacao|slides|powerpoint")) return { tipo: "apresentacao" };
  if (tem(n, "nova conversa|limpar conversa|comecar de novo")) return { tipo: "nova_conversa" };
  if (tem(n, "abrir|abre|abra|mostrar|mostra|mostre|ir para|ver") && n.split(" ").length <= 6) {
    if (tem(n, "planos?|acoes|acao")) return { tipo: "abrir_aba", aba: "planos" };
    if (tem(n, "radar|alertas")) return { tipo: "abrir_aba", aba: "radar" };
    if (tem(n, "aprendizado|aprendeu|memoria|licoes")) return { tipo: "abrir_aba", aba: "memoria" };
    if (tem(n, "chat|analista|conversa")) return { tipo: "abrir_aba", aba: "chat" };
  }
  return { tipo: "pergunta", texto: texto.trim() };
}

/** Converte markdown em texto bom de ouvir: sem tabelas, símbolos e links; R$ e % por extenso. */
export function paraFala(md: string): string {
  return md
    .split("\n").filter((l) => !/^\s*\|/.test(l)).join("\n")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(^|\s)\/[a-z][a-z0-9\-/]*/g, " ")
    .replace(/[*_`#>]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/R\$\s?([\d.,]+)/g, "$1 reais")
    .replace(/(\d)\s?%/g, "$1 por cento")
    .replace(/\s+·\s+/g, ", ")
    .replace(/[🔴🟡🟢⚠️📊👇🎁]/gu, "")
    .replace(/\n{2,}/g, "\n").replace(/[ \t]+/g, " ").trim();
}

/** Parte falada da resposta: o primeiro parágrafo (a IA é instruída a abrir com o resumo falado). */
export function trechoFalado(md: string, maxCaracteres = 600): string {
  const blocos = md.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const primeiro = paraFala(blocos.find((b) => !/^\s*\|/.test(b) && !/^#{1,4}\s/.test(b)) ?? blocos[0] ?? "");
  return primeiro.length > maxCaracteres ? primeiro.slice(0, primeiro.lastIndexOf(".", maxCaracteres) + 1 || maxCaracteres) : primeiro;
}

/** O Chrome corta falas longas: divide em frases de até ~200 caracteres. */
export function dividirFala(texto: string, max = 200): string[] {
  const frases = texto.match(/[^.!?;\n]+[.!?;]?/g)?.map((f) => f.trim()).filter(Boolean) ?? [];
  const out: string[] = [];
  let atual = "";
  for (const f of frases) {
    if ((atual + " " + f).trim().length > max && atual) { out.push(atual); atual = f; }
    else atual = (atual + " " + f).trim();
  }
  if (atual) out.push(atual);
  return out.flatMap((p) => p.length <= max ? [p] : p.match(new RegExp(`.{1,${max}}(\\s|$)`, "g"))!.map((x) => x.trim()));
}

export const INSTRUCAO_VOZ = `\nA pergunta veio por VOZ: comece a resposta com um parágrafo curto (até 3 frases, sem tabela, sem listas, números arredondados e falados de forma natural) que será lido em voz alta. Depois, se precisar, deixe uma linha em branco e traga os detalhes em texto.`;
