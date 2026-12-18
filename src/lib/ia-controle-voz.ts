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

/** Distância de edição (Levenshtein) — tolera erros do reconhecimento ("ultra" ≈ "ultron", "controli" ≈ "controle"). */
export function distancia(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const SAUDACOES = new Set(["ei", "hey", "oi", "ok", "ola", "fala"]);

/**
 * Verifica a palavra de ativação no começo da frase ("Controle, …", "Ei Controle …", "ok controle …") e devolve o resto.
 * Tolerante: aceita o nome junto ou separado ("o tron" ≈ "ultron") e pequenos erros de transcrição.
 */
export function separarAtivacao(frase: string, nome: string): { ativou: boolean; resto: string } {
  const alvo = normalizar(nome).replace(/\s+/g, "");
  const original = frase.trim().split(/\s+/);
  if (!alvo) return { ativou: true, resto: frase.trim() };
  const tokens = original.map((t) => normalizar(t));
  let i = 0;
  while (i < tokens.length && i < 2 && SAUDACOES.has(tokens[i])) i++;
  const tol = alvo.length <= 4 ? 1 : 2;
  for (const inicio of [i, 0]) {
    for (let n = 1; n <= 2 && inicio + n <= tokens.length; n++) {
      const candidato = tokens.slice(inicio, inicio + n).join("");
      if (candidato && distancia(candidato, alvo) <= tol) {
        return { ativou: true, resto: original.slice(inicio + n).join(" ").replace(/^[,.!?\s]+/, "") };
      }
    }
  }
  return { ativou: false, resto: "" };
}

export type EstiloVoz = "natural" | "robotica";
/** Ajustes de tom e ritmo de cada estilo (a voz em si vem do sistema; "robótica" = grave e pausada). */
export const ESTILOS_VOZ: Record<EstiloVoz, { rotulo: string; pitch: number; rate: number; preferirMasculina: boolean }> = {
  natural: { rotulo: "Natural", pitch: 1, rate: 1.05, preferirMasculina: false },
  robotica: { rotulo: "IA grave (robótica)", pitch: 0.35, rate: 0.9, preferirMasculina: true },
};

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
