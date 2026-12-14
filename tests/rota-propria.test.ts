import { describe, expect, test } from "bun:test";
import { rotasPorRegiao, rotasProdutividade, zonaDe, setorDe, agruparRotas, diasDoPeriodo, lerConfigRota, linksGoogleMaps, planejar, proximaSemana, somaHora } from "../src/lib/rota-propria";
import { cargaEntrega, catalogoDoLote, grandeSP, prepararLote, resumoLote } from "../src/lib/cotacao-lote";

const fab = { lat: -23.592, lng: -46.679 };
// 40 pontos em volta da fábrica (raio 3–25 km)
const pts = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * 2 * Math.PI, r = 0.03 + (i % 5) * 0.045; return { id: `p${i}`, lat: fab.lat + r * Math.sin(a), lng: fab.lng + r * Math.cos(a) }; });

describe("rota própria", () => {
  test("próxima semana e dias do período", () => {
    expect(proximaSemana("2026-12-09")).toEqual({ inicio: "2026-12-14", fim: "2026-12-18" });
    expect(proximaSemana("2026-12-14")).toEqual({ inicio: "2026-12-21", fim: "2026-12-25" });
    expect(diasDoPeriodo({ inicio: "2026-12-12", fim: "2026-12-18", dias_semana: [1, 2, 3, 4, 5] })).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  });
  test("agrupa respeitando jornada e limite de paradas, sem perder entregas", () => {
    const c = lerConfigRota({ inicio: "2026-12-14", fim: "2026-12-18", max_paradas: 12 }, "2026-12-09");
    const g = agruparRotas(pts, fab, c);
    expect(g.flat().length).toBe(40);
    expect(new Set(g.flat().map((p) => p.id)).size).toBe(40);
    expect(Math.max(...g.map((x) => x.length))).toBeLessThanOrEqual(12);
  });
  test("cedo usa o mínimo de rotas; equilibrar espalha nos dias do período", () => {
    const c = lerConfigRota({ inicio: "2026-12-14", fim: "2026-12-18", jornada_h: 12, distribuir: "cedo" }, "2026-12-09");
    const cedo = planejar(pts, fab, c);
    const eq = planejar(pts, fab, { ...c, distribuir: "equilibrar" });
    expect(eq.rotas.length).toBe(5);
    expect(eq.rotas.map((r) => r.dia)).toEqual(diasDoPeriodo(c));
    expect(cedo.rotas.length).toBeLessThanOrEqual(eq.rotas.length);
    expect(cedo.rotas[0].dia).toBe("2026-12-14");
  });
  test("rotas além da capacidade do período ficam sem dia", () => {
    const c = lerConfigRota({ inicio: "2026-12-14", fim: "2026-12-14", max_paradas: 10, distribuir: "cedo" }, "2026-12-09");
    const p = planejar(pts, fab, c);
    expect(p.cabe).toBe(false);
    expect(p.rotas.filter((r) => r.dia === null).length).toBe(p.rotas.length - 1);
  });
  test("horário e links do Maps em trechos de até 10 pontos", () => {
    expect(somaHora("08:00", 95)).toBe("09:35");
    const l = linksGoogleMaps(fab, pts.slice(0, 15));
    expect(l.length).toBe(2);
    expect(decodeURIComponent(l[0]).split("|").length).toBe(9);
  });
});

describe("itens do lote", () => {
  test("lote antigo vira item Padrão com os parâmetros", () => {
    const c = catalogoDoLote({ valor_declarado: 549.9, peso_kg: 1, volumes: 1, altura: 15, largura: 20, comprimento: 25 });
    expect(c).toHaveLength(1); expect(c[0].id).toBe("padrao"); expect(c[0].valor).toBe(549.9);
  });
  test("carga = item × quantidade; planilha manda no valor", () => {
    const cat = catalogoDoLote({ itens: [{ id: "kit-p", nome: "Kit P", valor: 200, peso_kg: 0.8, volumes: 1, altura: 10, largura: 20, comprimento: 30 }, { id: "kit-g", nome: "Kit G", valor: 550, peso_kg: 2, volumes: 2, altura: 20, largura: 30, comprimento: 40 }] });
    expect(cargaEntrega({ item_id: "kit-g", qtd: 3 }, cat)).toMatchObject({ volumes: 6, peso: 12, valor: 1650 });
    expect(cargaEntrega({ item_id: "x", qtd: 2, valor: 999 }, cat)).toMatchObject({ volumes: 2, valor: 999 });
  });
  test("Grande SP pelo CEP e colunas Item/Quantidade", () => {
    expect(grandeSP("05382070")).toBe(true); expect(grandeSP("8710000")).toBe(true); expect(grandeSP("13010000")).toBe(false); expect(grandeSP("45816000")).toBe(false);
    const [l] = prepararLote([{ Endereço: "Rua A", CEP: "1310100", Item: "Kit G", Quantidade: "2" }]);
    expect(l.item).toBe("Kit G"); expect(l.qtd).toBe(2);
  });
  test("resumo separa rota própria", () => {
    const r = resumoLote([{ uf: "SP", status: "COTADO", escolha_fonte: "MELHOR_ENVIO", escolha_preco: 10, modo: "ROTA_PROPRIA", rota_id: "x" }, { uf: "BA", status: "COTADO", escolha_fonte: "MELHOR_ENVIO", escolha_preco: 30, modo: "COTAR" }]);
    expect(r.total).toBe(30); expect(r.rotaPropria).toEqual({ n: 1, roteirizadas: 1, referencia: 10 });
  });
});

describe("isopor e Gelo-X", () => {
  test("isopor vira a caixa externa e soma peso; Gelo-X soma peso e custo por volume", async () => {
    const { lerTermico, precoCobrar } = await import("../src/lib/cotacao-lote");
    const cat = catalogoDoLote({ itens: [{ id: "k", nome: "Kit", valor: 300, peso_kg: 1, volumes: 1, altura: 15, largura: 20, comprimento: 25, isopor: 1, gelox: 2 }] });
    const t = lerTermico({ isopor_altura: 30, isopor_largura: 35, isopor_comprimento: 45, isopor_peso_kg: 0.4, isopor_custo: 12, gelox_peso_kg: 0.5, gelox_custo: 3, repassar: 1 });
    const c = cargaEntrega({ item_id: "k", qtd: 2 }, cat, t);
    expect(c).toMatchObject({ volumes: 2, altura: 30, largura: 35, comprimento: 45, peso: 4.8, peso_mercadoria: 2, custoTermico: 36 });
    expect(precoCobrar(20, { margem_pct: 10 }, c.custoTermico)).toBe(58);
    const sem = cargaEntrega({ item_id: "k" }, catalogoDoLote({ itens: [{ id: "k", nome: "Kit", valor: 300 }] }), t);
    expect(sem).toMatchObject({ altura: 15, peso: 1, custoTermico: 0 });
  });
});

describe("modo de cotação", () => {
  test("Correios (padrão) filtra só Correios; Geral pega o melhor valor; manual válida é mantida", async () => {
    const { escolherCotacao, modoDoLote } = await import("../src/lib/cotacao-lote");
    const cs: any[] = [
      { fonte: "MELHOR_ENVIO", transportadora: "Loggi", servico: "Ponto", preco: 16.83, prazo: 5, erro: null },
      { fonte: "MELHOR_ENVIO", transportadora: "Correios", servico: "PAC", preco: 21.5, prazo: 6, erro: null },
      { fonte: "MELHOR_ENVIO", transportadora: "Correios", servico: "SEDEX", preco: 28.9, prazo: 2, erro: null },
      { fonte: "MELHOR_ENVIO", transportadora: "Correios", servico: "Mini Envios", preco: null, prazo: null, erro: "excede" },
    ];
    expect(modoDoLote({ modo_cotacao: "CORREIOS" })).toBe("CORREIOS");
    expect(escolherCotacao(cs, "CORREIOS").campos).toMatchObject({ escolha_servico: "Correios · PAC", escolha_preco: 21.5 });
    expect(escolherCotacao(cs, "GERAL").campos).toMatchObject({ escolha_servico: "Loggi · Ponto", escolha_preco: 16.83 });
    const man = { escolha_manual: true, escolha_fonte: "MELHOR_ENVIO", escolha_servico: "Correios · SEDEX" };
    expect(escolherCotacao(cs, "GERAL", man).campos).toMatchObject({ escolha_preco: 28.9, escolha_manual: true });
    const soLoggi = escolherCotacao(cs.slice(0, 1), "CORREIOS");
    expect(soLoggi.status).toBe("ERRO"); expect(soLoggi.semOpcao).toContain("Correios não atende");
  });
});

describe("SEDEX e pedido no Melhor Envio", () => {
  const cs: any[] = [
    { fonte: "MELHOR_ENVIO", transportadora: "Correios", servico: "PAC", preco: 21.5, prazo: 6, erro: null },
    { fonte: "MELHOR_ENVIO", transportadora: "Correios", servico: "SEDEX", preco: 28.9, prazo: 2, erro: null, servico_id: 2 },
    { fonte: "MELHOR_ENVIO", transportadora: "Loggi", servico: "Ponto", preco: 16.8, prazo: 5, erro: null, servico_id: 31 },
  ];
  test("padrão prioriza SEDEX mesmo mais caro; sem SEDEX cai no Correios mais barato", async () => {
    const { escolherCotacao, modoDoLote } = await import("../src/lib/cotacao-lote");
    expect(modoDoLote({})).toBe("SEDEX");
    expect(escolherCotacao(cs, "SEDEX").campos.escolha_servico).toBe("Correios · SEDEX");
    expect(escolherCotacao(cs, "CORREIOS").campos.escolha_servico).toBe("Correios · PAC");
    expect(escolherCotacao([cs[0], cs[2]], "SEDEX").campos.escolha_servico).toBe("Correios · PAC");
  });
  test("pedido: id do serviço, pendências e um pedido por volume com isopor", async () => {
    const { servicoIdDe, pendenciasPedido, montarPedidos, lerRemetente } = await import("../src/lib/pedido-me");
    const { lerTermico } = await import("../src/lib/cotacao-lote");
    expect(servicoIdDe(cs, { escolha_fonte: "MELHOR_ENVIO", escolha_servico: "Correios · PAC" })).toBe(1);
    expect(servicoIdDe(cs, { escolha_fonte: "MELHOR_ENVIO", escolha_servico: "Correios · SEDEX" })).toBe(2);
    const rem = lerRemetente({ cnpj: "12.345.678/0001-90", telefone: "11 99999-0000", email: "log@magio.com.br" });
    const it = { modo: "COTAR", escolha_fonte: "MELHOR_ENVIO", cliente: "Ana", documento: "123.456.789-09", endereco: "Rua A", numero: "10", bairro: "Centro", cidade: "Salvador", uf: "BA", cep: "40150550", item_id: "k", qtd: 2, linha: 5 };
    expect(pendenciasPedido(it, rem, 2)).toEqual([]);
    expect(pendenciasPedido({ ...it, numero: "" }, lerRemetente({}), null).length).toBe(4);
    const cat = catalogoDoLote({ itens: [{ id: "k", nome: "Kit 2", valor: 730, peso_kg: 1, volumes: 1, altura: 15, largura: 20, comprimento: 25, isopor: 1, gelox: 5 }] });
    const ps = montarPedidos(it, cat, lerTermico({}), rem, 2, "Lote 1 · linha 5");
    expect(ps).toHaveLength(2);
    expect(ps[0]).toMatchObject({ service: 2, to: { document: "12345678909", postal_code: "40150550" }, from: { company_document: "12345678000190", state_register: "ISENTO" }, volumes: [{ height: 30, width: 35, length: 45, weight: 3.9 }], options: { insurance_value: 730, non_commercial: true } });
    expect(ps[1].options.tags[0].tag).toBe("Lote 1 · linha 5 · vol 2/2");
  });
});

describe("visão executiva", () => {
  test("separa fora de SP, interior e Grande SP com status", async () => {
    const { visaoExecutiva, grupoEntrega } = await import("../src/lib/cotacao-lote");
    expect(grupoEntrega({ uf: "SP", cep: "05382070" })).toBe("GRANDE_SP");
    expect(grupoEntrega({ uf: "SP", cep: "13049564" })).toBe("INTERIOR_SP");
    expect(grupoEntrega({ uf: "RJ", cep: "22611000" })).toBe("FORA_SP");
    expect(grupoEntrega({ uf: null, cep: "14804520" })).toBe("INTERIOR_SP");
    const v = visaoExecutiva([
      { uf: "RJ", cep: "22611000", modo: "COTAR", status: "COTADO", escolha_preco: 62.15, escolha_prazo: 2, escolha_servico: "Correios · SEDEX", me_status: "CARRINHO" },
      { uf: "BA", cep: "45816000", modo: "COTAR", status: "ERRO" },
      { uf: "SP", cep: "13049564", modo: "COTAR", status: "COTADO", escolha_preco: 23.12, escolha_prazo: 3, escolha_servico: "Correios · SEDEX" },
      { uf: "SP", cep: "05382070", modo: "ROTA_PROPRIA", status: "COTADO", escolha_preco: 25.02, rota_id: "r1" },
    ], (i) => i.escolha_preco * 1.1);
    expect(v.FORA_SP).toMatchObject({ entregas: 2, cotadas: 1, erros: 1, frete: 62.15, prazoMedio: 2, servicos: { SEDEX: 1 }, pedidos: { CARRINHO: 1, SEM_PEDIDO: 1 }, ufs: { RJ: 1, BA: 1 } });
    expect(v.INTERIOR_SP).toMatchObject({ entregas: 1, frete: 23.12, cobrar: 25.43 });
    expect(v.GRANDE_SP).toMatchObject({ entregas: 1, rotaPropria: 1, roteirizadas: 1, referencia: 25.02, transportadora: 0 });
  });
});

describe("rota própria · Grande SP e Interior", () => {
  test("nunca mistura Grande SP e Interior na mesma rota", () => {
    const interior = [{ id: "i1", lat: -22.906, lng: -47.061, regiao: "INTERIOR" as const }, { id: "i2", lat: -22.91, lng: -47.05, regiao: "INTERIOR" as const }, { id: "i3", lat: -23.18, lng: -46.89, regiao: "INTERIOR" as const }];
    const todos = [...pts.map((p) => ({ ...p, regiao: "GRANDE_SP" as const })), ...interior];
    for (const distribuir of ["cedo", "equilibrar"] as const) {
      const c = lerConfigRota({ inicio: "2026-12-14", fim: "2026-12-18", veiculos: 2, distribuir }, "2026-12-09");
      const p = planejar(todos, fab, c);
      expect(p.rotas.flatMap((r) => r.pontos).length).toBe(todos.length);
      for (const r of p.rotas) expect(new Set(r.pontos.map((x) => x.regiao)).size).toBe(1);
      for (const r of p.rotas) expect(r.regiao).toBe(r.pontos[0].regiao);
      expect(p.rotas.some((r) => r.regiao === "INTERIOR")).toBe(true);
    }
  });
});

describe("rota própria · por região", () => {
  test("4 setores da Grande SP + 1 Interior; interior no caminho entra na rota do setor", () => {
    const interior = [
      { id: "camp", lat: -22.906, lng: -47.061, regiao: "INTERIOR" as const },
      { id: "arq", lat: -21.794, lng: -48.175, regiao: "INTERIOR" as const },
      { id: "mogi", lat: -22.372, lng: -46.942, regiao: "INTERIOR" as const },
      // Itapevi-ish, quase colado numa entrega da rota Oeste: deve ir junto com o Oeste
      { id: "perto", lat: fab.lat + 0.02, lng: fab.lng - 0.26, regiao: "INTERIOR" as const },
    ];
    const gsp = pts.map((p) => ({ ...p, regiao: "GRANDE_SP" as const }));
    const r = rotasPorRegiao([...gsp, ...interior], fab);
    expect(r.map((x) => x.setor)).toEqual(["NORTE", "LESTE", "SUL", "OESTE", "INTERIOR"]);
    void setorDe;
    expect(r.flatMap((x) => x.pontos).length).toBe(gsp.length + interior.length);
    const oeste = r.find((x) => x.setor === "OESTE")!; const inte = r.find((x) => x.setor === "INTERIOR")!;
    expect(oeste.pontos.some((p) => p.id === "perto")).toBe(true);
    expect(inte.pontos.map((p) => p.id).sort()).toEqual(["arq", "camp", "mogi"]);
    for (const x of r.filter((y) => y.setor !== "INTERIOR")) for (const p of x.pontos.filter((q) => q.regiao === "GRANDE_SP" && zonaDe(q) !== "CENTRO")) expect(zonaDe(p)).toBe(x.setor);
    const c = lerConfigRota({ inicio: "2026-12-14", fim: "2026-12-18", veiculos: 2, distribuir: "regioes" }, "2026-12-09");
    const p = planejar([...gsp, ...interior], fab, c);
    expect(p.rotas.length).toBe(5); expect(p.rotas.every((x) => x.dia)).toBe(true);
  });
});

describe("rota própria · zonas pelo CEP e produtividade", () => {
  test("zona da capital vem do CEP (não da direção em relação à fábrica)", () => {
    const vnc = { lat: -23.592, lng: -46.679 };
    expect(zonaDe({ ...vnc, cep: "04530070" })).toBe("SUL");     // Itaim Bibi
    expect(zonaDe({ ...vnc, cep: "05422001" })).toBe("OESTE");   // Pinheiros
    expect(zonaDe({ ...vnc, cep: "01424005" })).toBe("CENTRO");  // Jardim Paulista
    expect(zonaDe({ ...vnc, cep: "02450001" })).toBe("NORTE");   // Santa Teresinha
    expect(zonaDe({ ...vnc, cep: "08210000" })).toBe("LESTE");   // Itaquera
    expect(zonaDe({ lat: -23.44, lng: -46.92, cep: "06537485" })).toBe("OESTE"); // Santana de Parnaíba (rumo do Marco Zero)
    expect(zonaDe({ lat: -23.66, lng: -46.53, cep: "09010000" })).toBe("SUL");    // Santo André
  });
  test("2 motoristas: Grande SP em 2 rotas de zonas vizinhas inteiras no 1º dia, Interior no 2º com o carro 1", () => {
    const z = (id: string, cep: string, lat: number, lng: number) => ({ id, cep, lat, lng, regiao: "GRANDE_SP" as const });
    const gsp = [
      z("n1", "02450001", -23.50, -46.64), z("n2", "02010000", -23.51, -46.63),
      z("l1", "03310000", -23.55, -46.57), z("l2", "08210000", -23.54, -46.46),
      z("s1", "04530070", -23.585, -46.676), z("s2", "04700000", -23.63, -46.70),
      z("o1", "05422001", -23.56, -46.69), z("o2", "05036150", -23.525, -46.69),
      z("c1", "01240000", -23.545, -46.655), z("c2", "01424005", -23.567, -46.66),
    ];
    const interior = [{ id: "camp", lat: -22.906, lng: -47.061, regiao: "INTERIOR" as const }, { id: "arq", lat: -21.794, lng: -48.175, regiao: "INTERIOR" as const }];
    const c = lerConfigRota({ inicio: "2026-12-19", fim: "2026-12-20", dias_semana: [6, 0], veiculos: 2, distribuir: "produtividade" }, "2026-12-10");
    expect(c.distribuir).toBe("produtividade");
    const r = rotasProdutividade([...gsp, ...interior], fab, c);
    const g = r.filter((x) => x.regiao === "GRANDE_SP");
    expect(g.length).toBe(2);
    expect(r.flatMap((x) => x.pontos).length).toBe(gsp.length + interior.length);
    // cada zona (fora o Centro) fica inteira numa rota só
    for (const zona of ["NORTE", "LESTE", "SUL", "OESTE"] as const) expect(g.filter((x) => x.pontos.some((p) => zonaDe(p) === zona)).length).toBe(1);
    const p = planejar([...gsp, ...interior], fab, c);
    expect(p.rotas.filter((x) => x.regiao === "GRANDE_SP").map((x) => [x.dia, x.veiculo])).toEqual([["2026-12-19", 1], ["2026-12-19", 2]]);
    expect(p.rotas.filter((x) => x.regiao === "INTERIOR").map((x) => [x.dia, x.veiculo])).toEqual([["2026-12-20", 1]]);
    expect(p.cabe).toBe(true);
  });
});

describe("rota própria · paradas no mesmo endereço", () => {
  test("pedidos no mesmo endereço viram uma parada só (e um ponto só no Google Maps)", async () => {
    const { agruparParadas, linksGoogleMaps, estimarMinutos } = await import("../src/lib/rota-propria");
    const a = { lat: -23.5966, lng: -46.67 }; const b = { lat: -23.6095, lng: -46.6557 };
    const itens = [{ id: "44", ...a }, { id: "x", ...b }, { id: "50", ...a }, { id: "64", lat: -23.596600001, lng: -46.670000002 }];
    const g = agruparParadas(itens);
    expect(g.length).toBe(2);
    expect(g[0].itens.map((i) => i.id)).toEqual(["44", "50", "64"]);
    const l = linksGoogleMaps(fab, itens);
    expect(l.length).toBe(1);
    expect((decodeURIComponent(l[0]).match(/-23\.596600,-46\.670000/g) ?? []).length).toBe(1);
    const c = { parada_min: 10, folga_transito_pct: 0 };
    expect(Math.round(estimarMinutos(itens, fab, c) - estimarMinutos([itens[0], itens[1]], fab, c))).toBe(0);
  });
});

describe("rota própria · tirar parada para os Correios", () => {
  test("escolhe o SEDEX comum do Melhor Envio (não SEDEX 10/12/Hoje)", async () => {
    const { sedexDe } = await import("../src/lib/rota-propria.functions");
    const c = (servico: string, preco: number, transportadora = "Correios") => ({ fonte: "MELHOR_ENVIO" as const, servico, transportadora, preco, prazo: 2, erro: null });
    expect(sedexDe([c("SEDEX 10", 90), c("PAC", 20), c("SEDEX", 36.99), c("Expresso", 30, "Jadlog")])?.preco).toBe(36.99);
    expect(sedexDe([c("PAC", 20)])).toBeNull();
  });
});
