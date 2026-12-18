import { describe, expect, test } from "bun:test";
import {
  classificar, ehDoFiltro, linkSistema, montarPainel, respostasDoDia, resumir, textoTrend, tipoResponsavel,
  type LinhaEstoque, type Prioridade,
} from "../supabase/functions/trend-panettone-diario/montagem";

const LIM = { amarelo: 0.5, vermelho: 0.75 };
const HOJE = "2026-12-15";

const prios: Prioridade[] = [
  { id_produto: "PAN-LAR", descricao: "Panettone Chocolate com Laranja", faixa: "Follow-up", doi_dias: 42 },
  { id_produto: "PAN-CUP", descricao: "Panettone Chocolate, Cupuaçu e Castanha", faixa: "Follow-up", doi_dias: 42 },
  { id_produto: "OVO-1", descricao: "Ovo de Páscoa Premium", faixa: "Atenção", doi_dias: 120 },
];
const est = (id: string, origem: string, validade: string, qtd: number, custo = 14.12): LinhaEstoque =>
  ({ id_produto: id, origem, data_validade: validade, quantidade: qtd, custo_unitario: custo });
const estoque: LinhaEstoque[] = [
  est("PAN-LAR", "Alm_Eldorado", "2026-12-26", 4),
  est("PAN-LAR", "Alm_Eldorado", "2027-01-09", 6),
  est("PAN-LAR", "Alm_SP_Loja", "2027-01-09", 7),
  est("PAN-LAR", "Alm_SP_Fabrica", "2027-01-13", 20),
  est("PAN-LAR", "Alm_SP_Fabrica", "2027-01-13", 5), // mesmo origem+validade, outro lote: soma
  est("PAN-CUP", "Alm_Paulista", "2027-01-20", 7),
];

describe("Trend diária de Shelf dos Panettones", () => {
  test("filtra só panettones, com ou sem acento/grafia", () => {
    const termos = ["panettone", "panetone"];
    expect(prios.filter((p) => ehDoFiltro(p.descricao, termos)).map((p) => p.id_produto)).toEqual(["PAN-LAR", "PAN-CUP"]);
    expect(ehDoFiltro("PANETONE TRUFADO", termos)).toBe(true);
  });

  test("Shelf igual ao painel: 11 dias de 42 = 74% (amarelo); 25 dias = 40% (verde)", () => {
    expect(Math.round(classificar(11, 42, LIM).shelf * 100)).toBe(74);
    expect(classificar(11, 42, LIM).sem).toBe("amarelo");
    expect(classificar(25, 42, LIM).sem).toBe("verde");
    expect(classificar(-1, 42, LIM).sem).toBe("vermelho");
  });

  test("agrupa por origem + validade e totaliza", () => {
    const skus = montarPainel(prios.slice(0, 2), estoque, HOJE, LIM);
    const lar = skus.find((s) => s.id === "PAN-LAR")!;
    expect(lar.linhas.map((l) => [l.origem, l.validade, l.qtd, l.dias])).toEqual([
      ["Alm_Eldorado", "2026-12-26", 4, 11],
      ["Alm_Eldorado", "2027-01-09", 6, 25],
      ["Alm_SP_Loja", "2027-01-09", 7, 25],
      ["Alm_SP_Fabrica", "2027-01-13", 25, 29],
    ]);
    expect(lar.qtd).toBe(42);
    expect(resumir(skus).amarelo).toBe(1);
  });

  test("mensagens: link filtrado, responsáveis em cópia e uma tabela por produto", () => {
    const skus = montarPainel(prios.slice(0, 2), estoque, HOJE, LIM);
    const link = linkSistema("https://stockswift-sync-75.lovable.app/shelf-life/premium/", ["PAN-LAR", "PAN-CUP"]);
    expect(link).toBe("https://stockswift-sync-75.lovable.app/shelf-life/premium?produtos=PAN-LAR%2CPAN-CUP");
    const msgs = respostasDoDia(skus, HOJE, link, ["<@U1>", "<@U2>"], LIM);
    const tudo = msgs.join("\n\n");
    expect(tudo).toContain("cc: <@U1> <@U2>");
    expect(tudo).toContain(`<${link}|`);
    expect(tudo).toContain("Panettone Chocolate com Laranja");
    expect(tudo).toContain("Panettone Chocolate, Cupuaçu e Castanha");
    expect(tudo).toContain("🟡 74%");
    expect(msgs.every((m) => m.length <= 3500)).toBe(true);
    const trend = textoTrend("[Shelf Premium - Panettone Chocolate :gift:]", 12, HOJE);
    expect(trend).toContain("- 15/12/2026 #12");
    console.log("\n--- Trend ---\n" + trend);
    console.log("\n--- Resposta ---\n" + tudo);
  });

  test("responsáveis aceitam ID do Slack, e-mail ou nome", () => {
    expect(tipoResponsavel("U09ABCDEF12")).toBe("id");
    expect(tipoResponsavel("pedro@magio.com.br")).toBe("email");
    expect(tipoResponsavel("Maíra Terena")).toBe("nome");
  });
});
