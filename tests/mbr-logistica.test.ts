import { expect, test } from "bun:test";
import JSZip from "jszip";
import { coordenadaConfiavel, corVolume, montarLogistica, svgBrasil, svgSaoPaulo, imagemDoSvg } from "../src/lib/mbr/logistica";
import { proximosPassosLogistica, statusModulos } from "../src/lib/mbr/secao-logistica";
import { montarMbr } from "../src/lib/mbr/gerar";

const env = (o: Partial<any>) => ({ data: "2026-11-10", pedido: null, valor_pedido: null, cliente: "Cliente", operacao: "Venda", cc: "COMERCIAL", natureza: "venda", modal: "LALAMOVE", km: null, fora_sp: false, uf: "SP", origem_destino: null, kg: null, frete: 20, isopor: 0, gelox: 0, seguro: 0, cobrado: 0, observacao: null, fonte: "t", chave: Math.random().toString(), lat: null, lng: null, cep: null, cidade: null, zona: null, ...o });
const uso = { prestadores: 12, tabelas: 10, clientes: 3, solicitacoes: 2, solicitacoesMes: 1, cotacoes: 7, estimativasIa: 5, analises: { enviada: 1 }, ordens: { cancelada: 1 }, itinerarios: 1 };

test("Coordenada confiável: descarta centro genérico sem CEP e ponto longe do CEP da capital", () => {
  expect(coordenadaConfiavel({ lat: -23.551, lng: -46.633, cep: null })).toBe(false);
  expect(coordenadaConfiavel({ lat: -23.551, lng: -46.633, cep: "01001000" })).toBe(true);
  expect(coordenadaConfiavel({ lat: -21.534, lng: -50.553, cep: "01441000" })).toBe(false); // CEP dos Jardins, ponto no oeste paulista
  expect(coordenadaConfiavel({ lat: -21.534, lng: -50.553, cep: "16010000" })).toBe(true); // interior com CEP do interior
  expect(coordenadaConfiavel({ lat: null, lng: null })).toBe(false);
});

test("Fechamento do mês, comparação com o mês anterior, regiões e zonas de SP", () => {
  const E = [
    env({ lat: -23.586, lng: -46.676, cep: "04542000" }), // Itaim Bibi: subprefeitura de Pinheiros (Zona Oeste) pelo polígono
    env({ lat: -23.551, lng: -46.633 }), // centro genérico sem CEP → sem endereço
    env({ uf: "PR", lat: -25.42, lng: -49.27, cep: "80510000", frete: 90 }),
    env({ natureza: "interno", operacao: "Transferência", modal: "LATAM", uf: "PA", kg: 40, origem_destino: "BEL - GRU", frete: 300 }),
    env({ data: "2026-10-05", frete: 50 }),
  ] as any[];
  const T = [{ prestador: "Nelson", data: "2026-11-03", saida: "Residência", destino: "Fábrica", operacao: "Ativação", cc: "ATIVAÇÃO", km: 10, valor: 40, fonte: "t", chave: "a" }];
  const F = [{ prestador: "Nelson", mes: "2026-11", valor: 4000, rateio: {} }];
  const d = montarLogistica(E, T as any, F as any, uso, "2026-11");
  expect(d.k.qtdEnvios).toBe(4);
  expect(d.k.total).toBe(20 + 20 + 90 + 300 + 40 + 4000);
  expect(d.kAnt?.total).toBe(50);
  expect(d.serie.map((s) => s.mes)).toEqual(["2026-10", "2026-11"]);
  expect(d.mapa.geo).toBe(2); // o ponto genérico sai do mapa
  expect(d.mapa.corrigir).toBe(1);
  expect(Object.fromEntries(d.mapa.zonasSp.map((z) => [z.id, z.n]))).toEqual({ oeste: 1, sem_endereco: 1 });
  expect(Object.fromEntries(d.mapa.porRegiao.map((r) => [r.zona, r.n]))).toEqual({ grande_sp: 2, fora_estado: 1, para_sp: 1 });
  expect(d.oportunidades.some((o) => /residência/.test(o.titulo))).toBe(true);
  const st = Object.fromEntries(statusModulos(d).map((m) => [m.id, m.st.t]));
  expect(st).toMatchObject({ painel: "Em operação", cotacao: "Em adoção", followup: "Em adoção", cadastros: "Em operação", mapa: "Em operação" });
  const passos = proximosPassosLogistica(d).join(" | ");
  expect(passos).toMatch(/solicitação → 3 cotações/);
  expect(passos).toMatch(/residência/);
  expect(passos).toMatch(/2 entrega\(s\) do mês sem endereço preciso/);
});

test("Mapas em SVG: estados com volume e bolhas por endereço", async () => {
  expect(corVolume(0)).toBe("#eef2f7");
  const br = svgBrasil([{ uf: "SP", n: 70 }, { uf: "RJ", n: 1 }]);
  expect(br).toContain("SP · 70");
  expect(br).toContain("RJ · 1");
  const sp = svgSaoPaulo([], [{ lat: -23.586, lng: -46.676, zona: "sul" }, { lat: -23.5861, lng: -46.6761, zona: "sul" }, { lat: -21.5, lng: -50.5, zona: "interior" }]);
  expect(sp).toContain(">2</text>"); // dois envios no mesmo endereço viram uma bolha "2"
  expect(sp).toContain("1 entrega(s) de SP fora do recorte");
  expect(await imagemDoSvg("<svg/>")).toStartWith("data:image/svg+xml;base64,");
});

test("MBR com a Seção 4 de Controle Logístico preenchida", async () => {
  const d = montarLogistica([env({ lat: -23.586, lng: -46.676, cep: "04542000" }), env({ data: "2026-10-02" })] as any, [], [], uso, "2026-11");
  d.mapa.imgBrasil = await imagemDoSvg(svgBrasil(d.mapa.porUf)); d.mapa.imgSp = await imagemDoSvg(svgSaoPaulo(d.mapa.zonasSp, d.mapa.pontos));
  const F: any = { inv: { fechamentos: [], itens: [] }, movHist: [], movDiv: [], resumoMov: [], almox: [] };
  const { pptx } = montarMbr(F, "2026-11", new Date(), { logistica: d } as any);
  expect((pptx as any).slides.length).toBe(52);
  const zip = await JSZip.loadAsync((await pptx.write({ outputType: "nodebuffer" })) as Buffer);
  const textos = await Promise.all(Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).map((f) => zip.file(f)!.async("string")));
  const tudo = textos.join(" ");
  expect(tudo).toContain("Fechamento de fretes de novembro");
  expect(tudo).toContain("Mapa de entregas");
  expect(tudo).toContain("Pilar Controle Logístico implantado");
  expect(tudo).toContain("Custo logístico total — envios + PJ"); // linha nos Resultados do período (Seção 1)
  expect(Object.keys(zip.files).filter((f) => /^ppt\/media\//.test(f)).length).toBeGreaterThanOrEqual(2);
});

test("Alerta do PJ: valor igual ao km no mês e transferência só com peso", () => {
  const T = Array.from({ length: 4 }, (_, i) => ({ prestador: "Nelson", data: "2026-11-0" + (i + 1), saida: "Fábrica", destino: "Cliente", operacao: "Ativação", cc: i < 2 ? "ATIVAÇÃO" : "OPERAÇÃO", km: 10, valor: 10, fonte: "t", chave: "k" + i }));
  const d = montarLogistica([env({ uf: "PA", cep: "66040000", lat: -1.44, lng: -48.48 })] as any, T as any, [], uso, "2026-11");
  expect(d.alertaPJ).toEqual({ trechos: 4, total: 4, km: 40, valor: 40, contrato: 2 * 10 * 4 + 2 * 10 * 2 });
  expect(d.mapa.porRegiao.map((r) => r.zona)).toEqual(["fora_estado"]); // entrega a cliente em Belém não é transferência
  expect(proximosPassosLogistica(d)[0]).toMatch(/Conferir o km do PJ de novembro: 4 trechos/);
});
