import { describe, expect, test } from "bun:test";
import { dividirFala, interpretar, paraFala, separarAtivacao, trechoFalado } from "../src/lib/ia-controle-voz";

describe("Voz da IA de Controle", () => {
  test("palavra de ativação com variações e preservando a pergunta", () => {
    expect(separarAtivacao("Ei Controle, quais são os críticos?", "Controle")).toEqual({ ativou: true, resto: "quais são os críticos?" });
    expect(separarAtivacao("ok controle rodar o radar", "Controle")).toEqual({ ativou: true, resto: "rodar o radar" });
    expect(separarAtivacao("o estoque de controle está ruim", "Controle").ativou).toBe(false);
    expect(separarAtivacao("ok o tron quais são os críticos", "Ultron")).toEqual({ ativou: true, resto: "quais são os críticos" });
    expect(separarAtivacao("ultra, rodar o radar", "Ultron")).toEqual({ ativou: true, resto: "rodar o radar" });
    expect(separarAtivacao("controli rodar o radar", "Controle").ativou).toBe(true);
    expect(separarAtivacao("Mágica, resumo", "Mágica")).toEqual({ ativou: true, resto: "resumo" });
  });
  test("roteador de intenções: comandos locais e perguntas", () => {
    expect(interpretar("parar")).toEqual({ tipo: "parar" });
    expect(interpretar("rodar o radar agora")).toEqual({ tipo: "rodar_radar" });
    expect(interpretar("lê o resumo do radar")).toEqual({ tipo: "ler_resumo" });
    expect(interpretar("quais são os pontos críticos")).toEqual({ tipo: "criticos" });
    expect(interpretar("abrir os planos de ação")).toEqual({ tipo: "abrir_aba", aba: "planos" });
    expect(interpretar("gerar a apresentação")).toEqual({ tipo: "apresentacao" });
    expect(interpretar("por que os pontos críticos de shelf subiram esta semana?").tipo).toBe("pergunta");
    expect(interpretar("qual o valor do estoque vencido no Eldorado?")).toEqual({ tipo: "pergunta", texto: "qual o valor do estoque vencido no Eldorado?" });
  });
  test("texto para fala: sem tabela, links e símbolos; R$ e % por extenso", () => {
    const md = "**Atenção:** R$ 13.967,55 em risco (4,4%) · ver /shelf-life/risco\n\n| a | b |\n|---|---|\n| 1 | 2 |";
    const f = paraFala(md);
    expect(f).toContain("13.967,55 reais");
    expect(f).toContain("4,4 por cento");
    expect(f).not.toContain("|");
    expect(f).not.toContain("/shelf-life");
    expect(f).not.toContain("*");
    expect(trechoFalado("Resumo curto falado.\n\nDetalhes longos em texto.")).toBe("Resumo curto falado.");
  });
  test("fala dividida em trechos curtos", () => {
    const partes = dividirFala("Primeira frase. ".repeat(40), 200);
    expect(partes.length).toBeGreaterThan(1);
    expect(partes.every((p) => p.length <= 200)).toBe(true);
  });
});
