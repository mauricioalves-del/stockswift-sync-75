// Markdown mínimo e seguro para respostas da IA: títulos, listas, tabelas, **negrito**, `código` e links.
// Gera elementos React (sem HTML injetado). Links: só caminhos internos (/...) ou http(s).
import { Fragment, type ReactNode } from "react";

function inline(texto: string, k: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let ult = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(texto))) {
    if (m.index > ult) out.push(texto.slice(ult, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<strong key={`${k}b${i++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={`${k}c${i++}`} className="rounded bg-muted px-1 text-[0.85em]">{t.slice(1, -1)}</code>);
    else {
      const [, rot, url] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t) ?? [];
      const ok = url && (/^\/[^/]/.test(url) || /^https?:\/\//.test(url));
      out.push(ok ? <a key={`${k}a${i++}`} href={url} target={url.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer" className="text-primary underline">{rot}</a> : rot ?? t);
    }
    ult = m.index + t.length;
  }
  if (ult < texto.length) out.push(texto.slice(ult));
  // Caminhos internos soltos (/shelf-life/risco) viram links.
  return out.flatMap((p, j): ReactNode[] => typeof p !== "string" ? [p] : p.split(/(\s\/[a-z][a-z0-9\-/]+)/g).map((s, x) =>
    /^\s\/[a-z]/.test(s) ? <Fragment key={`${k}p${j}-${x}`}> <a href={s.trim()} className="text-primary underline">{s.trim()}</a></Fragment> : s));
}

export function MarkdownSimples({ texto }: { texto: string }) {
  const linhas = texto.replace(/\r/g, "").split("\n");
  const blocos: ReactNode[] = [];
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i];
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const tab: string[][] = [];
      while (i < linhas.length && /^\s*\|.*\|\s*$/.test(linhas[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(linhas[i])) tab.push(linhas[i].trim().slice(1, -1).split("|").map((c) => c.trim()));
        i++;
      }
      const [cab, ...corpo] = tab;
      blocos.push(
        <div key={`t${i}`} className="my-2 overflow-x-auto"><table className="w-full text-xs border-collapse">
          <thead><tr>{cab?.map((c, j) => <th key={j} className="border-b px-2 py-1 text-left font-semibold">{inline(c, `h${i}${j}`)}</th>)}</tr></thead>
          <tbody>{corpo.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j} className="border-b px-2 py-1">{inline(c, `d${i}${ri}${j}`)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
      continue;
    }
    if (/^\s*[-*]\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) {
      const ordenada = /^\s*\d+[.)]\s+/.test(l);
      const itens: string[] = [];
      while (i < linhas.length && (ordenada ? /^\s*\d+[.)]\s+/ : /^\s*[-*]\s+/).test(linhas[i])) { itens.push(linhas[i].replace(/^\s*([-*]|\d+[.)])\s+/, "")); i++; }
      const Lista = ordenada ? "ol" : "ul";
      blocos.push(<Lista key={`l${i}`} className={`my-1 ml-5 space-y-0.5 ${ordenada ? "list-decimal" : "list-disc"}`}>{itens.map((it, j) => <li key={j}>{inline(it, `li${i}${j}`)}</li>)}</Lista>);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { blocos.push(<p key={`h${i}`} className="mt-3 mb-1 font-semibold">{inline(h[2], `hh${i}`)}</p>); i++; continue; }
    if (!l.trim()) { i++; continue; }
    blocos.push(<p key={`p${i}`} className="my-1.5 leading-relaxed">{inline(l, `p${i}`)}</p>);
    i++;
  }
  return <div className="text-sm">{blocos}</div>;
}
