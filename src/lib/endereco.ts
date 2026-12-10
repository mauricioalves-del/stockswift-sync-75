// Auditoria de endereço: o CEP (Correios/ViaCEP) é a referência. Compara a rua da planilha com o logradouro do CEP —
// tolerando abreviações (R, AV, AL, CEL, DR…), nome cortado no fim (planilha com 25 caracteres), acento, caixa e erro de
// digitação pequeno — e decide com qual nome localizar no mapa.

const TIPOS = new Set(["r", "rua", "av", "ave", "avenida", "al", "alameda", "tv", "trav", "travessa", "pc", "pca", "praca", "est", "estr", "estrada", "rod", "rodovia", "lg", "largo", "vl", "viela", "via", "pq", "parque", "jd", "jardim", "vila"]);
// abreviações que valem pela palavra inteira
const ABREV: Record<string, string> = { cel: "coronel", dr: "doutor", dra: "doutora", prof: "professor", profa: "professora", eng: "engenheiro", gal: "general", gen: "general", sto: "santo", sta: "santa", pe: "padre", dep: "deputado", ver: "vereador", pres: "presidente", mal: "marechal", brig: "brigadeiro", maj: "major", ten: "tenente", cap: "capitao", sen: "senador", min: "ministro", cons: "conselheiro", com: "comendador", d: "dom", n: "nossa", sra: "senhora", s: "sao" };
const LIGA = new Set(["de", "da", "do", "das", "dos", "e"]);

export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Palavras significativas do nome da rua (sem tipo de logradouro, sem "de/da/do", abreviações expandidas). */
export function palavrasRua(s: unknown): string[] {
  const t = semAcento(String(s ?? "")).toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  t.forEach((w, i) => { if (i === 0 && TIPOS.has(w)) return; if (LIGA.has(w)) return; out.push(ABREV[w] ?? w); });
  return out;
}
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** A palavra da planilha "bate" com a do CEP: igual, abreviação/inicial (prefixo) ou erro de digitação pequeno. */
function bate(p: string, c: string) {
  if (p === c) return true;
  if (c.startsWith(p) && p.length >= 1) return true;              // "g" → "gomes", "lop" → "lopes" (cortado)
  if (p.length >= 5 && lev(p, c) <= 1) return true;               // "schimidt" × "schmidt"
  if (p.length >= 8 && lev(p, c) <= 2) return true;
  return false;
}
/** Palavras de `a` encontradas, na ordem, em `b`. */
function emOrdem(a: string[], b: string[], f: (x: string, y: string) => boolean) { let j = 0, ok = 0; for (const w of a) { const k = b.findIndex((x, i) => i >= j && f(w, x)); if (k >= 0) { ok++; j = k + 1; } } return ok; }
/** Semelhança entre a rua da planilha e o logradouro do CEP (0 a 1): o nome da planilha está no do CEP (abreviado ou
 *  cortado) ou o do CEP está inteiro na planilha (planilha com complemento junto, ex.: "AV IBIRAPUERA EMP EVORA"). */
export function semelhancaRua(planilha: unknown, cep: unknown) {
  const p = palavrasRua(planilha), c = palavrasRua(cep);
  if (!p.length || !c.length) return 0;
  // precisa de ao menos uma palavra "de verdade" (não só iniciais) em comum
  if (!p.some((w) => w.length > 2 && c.some((x) => bate(w, x)))) return 0;
  return Math.max(emOrdem(p, c, bate) / p.length, emOrdem(c, p, (x, w) => bate(w, x)) / c.length);
}
export const cidadeIgual = (a: unknown, b: unknown) => { const x = palavrasRua(a).join(" "), y = palavrasRua(b).join(" "); return !!x && !!y && (x === y || lev(x, y) <= 2); };

export type StatusEndereco = "OK" | "DIVERGENTE" | "CIDADE_DIVERGENTE" | "CEP_INVALIDO" | "CEP_GERAL";
export const ROT_STATUS_END: Record<StatusEndereco, string> = { OK: "Confere com o CEP", DIVERGENTE: "Rua diferente do CEP", CIDADE_DIVERGENTE: "Cidade diferente do CEP", CEP_INVALIDO: "CEP não encontrado", CEP_GERAL: "CEP geral da cidade" };
export type DadosCep = { logradouro: string | null; bairro: string | null; cidade: string | null; uf: string | null };

/** Confere a entrega com o CEP e diz qual rua usar para localizar. */
export function auditarEndereco(it: { endereco?: string | null; cidade?: string | null; uf?: string | null }, cep: DadosCep | null) {
  if (!cep) return { status: "CEP_INVALIDO" as StatusEndereco, rua: it.endereco ?? "", cidade: it.cidade ?? "", uf: it.uf ?? "", sem: 0, obs: "CEP não existe nos Correios — confira o CEP" };
  const cidade = cep.cidade ?? it.cidade ?? ""; const uf = cep.uf ?? it.uf ?? "";
  if (it.cidade && cep.cidade && !cidadeIgual(it.cidade, cep.cidade))
    return { status: "CIDADE_DIVERGENTE" as StatusEndereco, rua: it.endereco ?? "", cidade, uf, sem: semelhancaRua(it.endereco, cep.logradouro), obs: `Planilha diz ${it.cidade}; o CEP é de ${cep.cidade}${cep.logradouro ? ` (${cep.logradouro})` : ""}` };
  if (!cep.logradouro) return { status: "CEP_GERAL" as StatusEndereco, rua: it.endereco ?? "", cidade, uf, sem: 0, obs: `CEP geral de ${cidade} — localizado pela rua da planilha` };
  const sem = semelhancaRua(it.endereco, cep.logradouro);
  if (sem >= 0.6) return { status: "OK" as StatusEndereco, rua: cep.logradouro, cidade, uf, sem, obs: null as string | null };
  return { status: "DIVERGENTE" as StatusEndereco, rua: it.endereco ?? "", cidade, uf, sem, obs: `Planilha: ${it.endereco ?? "—"} · CEP ${cep.logradouro}${cep.bairro ? ` (${cep.bairro})` : ""}` };
}
