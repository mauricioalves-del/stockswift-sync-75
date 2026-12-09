// Pedido no Melhor Envio a partir de uma entrega do lote: remetente (Mágio), destinatário, serviço escolhido,
// volumes (item × quantidade, com isopor/Gelo-X) e documento fiscal (NF-e ou declaração de conteúdo).
// Regras puras — o servidor só envia o que sai daqui. Correios não aceita vários volumes no mesmo pedido:
// cada volume vira um pedido no carrinho.
import { cargaEntrega, chaveOpcao, type Cotacao, type ItemCatalogo, type Termico } from "./cotacao-lote";

export type Remetente = {
  nome: string; telefone: string; email: string; cnpj: string; ie: string; cnae: string;
  endereco: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string; cep: string;
  documento_fiscal: "NFE" | "DECLARACAO"; // NF-e: chave por entrega; declaração de conteúdo: sem nota
};
export const REMETENTE_PADRAO: Remetente = {
  nome: "Mágio Chocolates", telefone: "", email: "", cnpj: "", ie: "", cnae: "",
  endereco: "Rua Ministro Jesuíno Cardoso", numero: "105", complemento: "", bairro: "Vila Nova Conceição", cidade: "São Paulo", uf: "SP", cep: "04544050",
  documento_fiscal: "DECLARACAO",
};
export const CAMPOS_REMETENTE: [keyof Omit<Remetente, "documento_fiscal">, string][] = [
  ["nome", "Razão social / nome"], ["cnpj", "CNPJ"], ["ie", "Inscrição estadual"], ["telefone", "Telefone"], ["email", "E-mail"],
  ["endereco", "Endereço"], ["numero", "Número"], ["complemento", "Complemento"], ["bairro", "Bairro"], ["cidade", "Cidade"], ["uf", "UF"], ["cep", "CEP"],
];
export function lerRemetente(v: Record<string, unknown> | null | undefined): Remetente {
  const o: any = { ...REMETENTE_PADRAO };
  for (const k of Object.keys(REMETENTE_PADRAO)) if (v?.[k] != null && String(v[k]).trim() !== "") o[k] = String(v[k]).trim();
  o.documento_fiscal = v?.documento_fiscal === "NFE" ? "NFE" : "DECLARACAO";
  return o as Remetente;
}

const dig = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const t = (s: unknown) => String(s ?? "").trim();

/** Status do pedido no Melhor Envio, em português. */
export const ROT_STATUS_ME: Record<string, string> = {
  CARRINHO: "No carrinho", PAGA: "Etiqueta paga", GERADA: "Etiqueta gerada", POSTADA: "Postada", ENTREGUE: "Entregue", CANCELADA: "Cancelada", NAO_ENTREGUE: "Não entregue",
};
export function statusDoMe(s: unknown): string {
  const x = String(s ?? "").toLowerCase();
  return x === "pending" ? "CARRINHO" : x === "paid" ? "PAGA" : x === "generated" || x === "released" ? "GERADA" : x === "posted" ? "POSTADA"
    : x === "delivered" ? "ENTREGUE" : x === "canceled" || x === "cancelled" ? "CANCELADA" : x === "undelivered" ? "NAO_ENTREGUE" : "CARRINHO";
}

/** Id do serviço no Melhor Envio. Cotações novas trazem o id; antigas dos Correios são reconhecidas pelo nome. */
export function servicoIdDe(cs: readonly Cotacao[] | null | undefined, escolha: { escolha_fonte?: string | null; escolha_servico?: string | null }): number | null {
  const c = (cs ?? []).find((x) => x.fonte === "MELHOR_ENVIO" && x.fonte === escolha.escolha_fonte && chaveOpcao(x) === escolha.escolha_servico);
  if (!c) return null;
  if (c.servico_id) return c.servico_id;
  if (/correios/i.test(c.transportadora)) { const s = c.servico.toLowerCase(); if (s === "pac") return 1; if (s === "sedex") return 2; if (/mini/.test(s)) return 17; }
  return null;
}

/** O que falta para gerar o pedido (lista vazia = pronto). */
export function pendenciasPedido(it: any, rem: Remetente, servicoId: number | null): string[] {
  const p: string[] = [];
  if (it.modo === "ROTA_PROPRIA") p.push("entrega de rota própria");
  if (it.escolha_fonte !== "MELHOR_ENVIO") p.push("escolha um serviço do Melhor Envio");
  else if (!servicoId) p.push("recote a entrega (serviço sem id do Melhor Envio)");
  if (!t(it.cliente)) p.push("nome do destinatário");
  const doc = dig(it.documento); if (doc && doc.length !== 11 && doc.length !== 14) p.push("CPF/CNPJ do destinatário inválido");
  if (!t(it.endereco) || !t(it.cidade) || !t(it.uf) || dig(it.cep).length !== 8) p.push("endereço completo do destinatário (rua, cidade, UF e CEP)");
  if (!t(it.numero)) p.push("número do endereço (use S/N se não houver)");
  if (dig(rem.cnpj).length !== 14) p.push("CNPJ do remetente (Mágio)");
  if (!t(rem.telefone) || !t(rem.email)) p.push("telefone e e-mail do remetente");
  if (rem.documento_fiscal === "NFE" && dig(it.nf_chave).length !== 44) p.push("chave da NF-e (44 dígitos)");
  return p;
}

/** Corpos dos pedidos do carrinho (um por volume). */
export function montarPedidos(it: any, cat: ItemCatalogo[], term: Termico, rem: Remetente, servicoId: number, rotulo: string) {
  const c = cargaEntrega(it, cat, term);
  const doc = dig(it.documento);
  const decl = rem.documento_fiscal === "DECLARACAO";
  const from = {
    name: rem.nome, phone: dig(rem.telefone), email: rem.email, company_document: dig(rem.cnpj), state_register: decl ? "ISENTO" : (t(rem.ie) || "ISENTO"),
    ...(rem.cnae ? { economic_activity_code: dig(rem.cnae) } : {}),
    address: rem.endereco, complement: rem.complemento, number: rem.numero, district: rem.bairro, city: rem.cidade, state_abbr: rem.uf, country_id: "BR", postal_code: dig(rem.cep),
  };
  const to = {
    name: t(it.cliente), phone: dig(it.telefone), email: t(it.email),
    ...(doc.length === 14 ? { company_document: doc } : doc.length === 11 ? { document: doc } : {}),
    address: t(it.endereco), complement: t(it.complemento), number: t(it.numero) || "S/N", district: t(it.bairro) || "Centro",
    city: t(it.cidade), state_abbr: t(it.uf).toUpperCase(), country_id: "BR", postal_code: dig(it.cep),
  };
  const valorVol = Math.round((c.valor / c.volumes) * 100) / 100;
  const pesoVol = Math.round((c.peso / c.volumes) * 1000) / 1000;
  const qtdVol = Math.max(1, Math.round(c.qtd / c.volumes)) || 1;
  return Array.from({ length: c.volumes }, (_, k) => ({
    service: servicoId, from, to,
    products: [{ name: `${c.item.nome} (chocolates)`, quantity: qtdVol, unitary_value: Math.round((valorVol / qtdVol) * 100) / 100 }],
    volumes: [{ height: c.altura, width: c.largura, length: c.comprimento, weight: pesoVol }],
    options: {
      insurance_value: valorVol, receipt: false, own_hand: false, reverse: false, non_commercial: decl,
      ...(decl ? {} : { invoice: { key: dig(it.nf_chave) } }),
      platform: "Stock Savvy Mágio", tags: [{ tag: `${rotulo}${c.volumes > 1 ? ` · vol ${k + 1}/${c.volumes}` : ""}`, url: null }],
    },
  }));
}
