// Relatório HTML da cotação em lote: um arquivo único (abre no navegador, sem internet) com a visão executiva,
// a tabela de entregas e filtros funcionando (busca, grupo, entrega, UF, serviço, situação, pedido), já com os
// filtros que estavam ativos na tela. Os totais são recalculados para o que estiver filtrado.

export type LinhaRelatorio = {
  linha: number; cliente: string; pedido: string; endereco: string; bairro: string; cidade: string; uf: string; cep: string;
  grupo: string; entrega: string; item: string; qtd: number; peso: number; servico: string; frete: number | null; cobrar: number | null;
  prazo: string; situacao: string; pedidoMe: string; rastreio: string; rota: string;
};
export type FiltrosRelatorio = { busca?: string; grupo?: string; entrega?: string; uf?: string; servico?: string; situacao?: string; pedidoMe?: string };

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** JSON seguro para ir dentro de <script>. */
const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(new RegExp("\\u2028", "g"), "\\u2028").replace(new RegExp("\\u2029", "g"), "\\u2029");

export function gerarHtmlLote(o: {
  titulo: string; subtitulo: string; geradoEm: string; linhas: LinhaRelatorio[]; filtros: FiltrosRelatorio;
  notas: string[]; nelson: { km: number; custo: number; rotas: number; tarifa: number; nome?: string; correios?: number | null; pedagio?: number;
    grupos?: Record<string, { custo: number; km: number; pedagio: number; rotas: number; correios: number | null }> };
}): string {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.titulo)}</title>
<style>
:root{--bg:#f6f5f2;--card:#fff;--tx:#1c1b19;--mu:#6b6862;--bd:#e3e0da;--ac:#2f6f6a;--v:#6d28d9;--s:#0284c7;--g:#059669;--w:#d97706;--r:#dc2626}
@media (prefers-color-scheme:dark){:root{--bg:#161614;--card:#1f1f1c;--tx:#eceae5;--mu:#a19d95;--bd:#34332f;--ac:#5fb3ab}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:1400px;margin:0 auto;padding:20px 16px}
h1{font-size:22px;margin:0}.sub{color:var(--mu);font-size:12px;margin-top:4px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:16px 0}
.k{background:var(--card);border:1px solid var(--bd);border-radius:12px;padding:10px 12px}.k b{display:block;font-size:20px;font-variant-numeric:tabular-nums}.k span{color:var(--mu);font-size:11px;text-transform:uppercase;letter-spacing:.03em}
.grupos{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:16px}
.gr{background:var(--card);border:1px solid var(--bd);border-top:4px solid var(--c);border-radius:12px;padding:10px 12px}
.gr h3{margin:0 0 6px;font-size:14px}.gr .n{font-size:26px;font-weight:700}.ln{display:flex;justify-content:space-between;gap:8px;font-size:12px}.ln span:first-child{color:var(--mu)}
.filtros{position:sticky;top:0;z-index:5;background:var(--bg);padding:8px 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-bottom:1px solid var(--bd)}
.filtros input,.filtros select{height:32px;border:1px solid var(--bd);border-radius:8px;background:var(--card);color:var(--tx);padding:0 8px;font:inherit;font-size:13px}
.filtros input{flex:1 1 220px}button{height:32px;border:1px solid var(--bd);border-radius:8px;background:var(--card);color:var(--tx);padding:0 10px;cursor:pointer;font:inherit;font-size:13px}
.tw{overflow:auto;border:1px solid var(--bd);border-radius:12px;background:var(--card);margin-top:10px}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:6px 8px;border-bottom:1px solid var(--bd);text-align:left;vertical-align:top}
th{position:sticky;top:0;background:var(--card);color:var(--mu);font-size:11px;text-transform:uppercase;cursor:pointer;white-space:nowrap}th:hover{color:var(--tx)}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}.pill{display:inline-block;white-space:nowrap;border-radius:99px;padding:1px 7px;font-size:11px;background:color-mix(in srgb,var(--c) 15%,transparent);color:var(--c)}
.mu{color:var(--mu)}.cont{color:var(--mu);font-size:12px;margin-left:auto}.notas{color:var(--mu);font-size:11px;margin-top:12px}
@media print{.filtros button{display:none}.filtros{position:static}th{position:static}body{background:#fff}}
</style></head><body><div class="wrap">
<h1>${esc(o.titulo)}</h1><div class="sub">${esc(o.subtitulo)} · gerado em ${esc(o.geradoEm)}</div>
<div class="kpis" id="kpis"></div>
<div class="grupos" id="grupos"></div>
<div class="filtros">
<input id="f-busca" type="search" placeholder="Buscar cliente, pedido, endereço, cidade ou CEP" aria-label="Buscar">
<select id="f-grupo" aria-label="Grupo"></select><select id="f-entrega" aria-label="Entrega"></select><select id="f-uf" aria-label="UF"></select>
<select id="f-servico" aria-label="Serviço"></select><select id="f-situacao" aria-label="Situação"></select><select id="f-pedidoMe" aria-label="Pedido Melhor Envio"></select>
<button id="limpar" type="button">Limpar filtros</button><button type="button" onclick="window.print()">Imprimir</button><span class="cont" id="cont"></span>
</div>
<div class="tw"><table><thead><tr id="cab"></tr></thead><tbody id="corpo"></tbody></table></div>
<div class="notas">${o.notas.map(esc).join("<br>")}</div>
</div>
<script>
const D=${json(o.linhas)}, F0=${json(o.filtros)}, NELSON=${json(o.nelson)}, GSP="Grande SP (rota própria)", OPN=NELSON.nome||"Nelson";
const brl=v=>v==null?"—":v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}), nf=(v,d=0)=>v.toLocaleString("pt-BR",{maximumFractionDigits:d,minimumFractionDigits:d});
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const COR={"Fora do estado de SP":"var(--v)","Interior de SP (fora da Grande SP)":"var(--s)","Grande SP (rota própria)":"var(--g)"};
const SEL=[["grupo","Todos os grupos"],["entrega","Transportadora e rota própria"],["uf","Todas as UFs"],["servico","Todos os serviços"],["situacao","Todas as situações"],["pedidoMe","Todos os pedidos"]];
for(const [k,t] of SEL){const s=document.getElementById("f-"+k);const vs=[...new Set(D.map(r=>r[k]).filter(Boolean))].sort();s.innerHTML='<option value="">'+t+'</option>'+vs.map(v=>'<option>'+esc(v)+'</option>').join("");}
const COLS=[["linha","#","num"],["cliente","Cliente"],["pedido","Pedido"],["endereco","Endereço"],["cidade","Cidade"],["uf","UF"],["cep","CEP"],["grupo","Grupo"],["entrega","Entrega"],["item","Item"],["qtd","Qtd","num"],["peso","Peso (kg)","num"],["servico","Serviço"],["prazo","Prazo"],["frete","Frete real","num"],["cobrar","A cobrar","num"],["situacao","Situação"],["pedidoMe","Pedido ME"],["rastreio","Rastreio"],["rota","Rota própria"]];
let ord={k:"linha",dir:1};
document.getElementById("cab").innerHTML=COLS.map(([k,t,c])=>'<th data-k="'+k+'" class="'+(c||"")+'">'+t+'</th>').join("");
document.getElementById("cab").onclick=e=>{const k=e.target.dataset.k;if(!k)return;ord=ord.k===k?{k,dir:-ord.dir}:{k,dir:1};desenhar();};
const campos=["busca",...SEL.map(s=>s[0])];
for(const k of campos){const el=document.getElementById("f-"+k);if(F0[k])el.value=F0[k];el.addEventListener("input",desenhar);}
document.getElementById("limpar").onclick=()=>{for(const k of campos)document.getElementById("f-"+k).value="";desenhar();};
function filtrar(){const f=Object.fromEntries(campos.map(k=>[k,document.getElementById("f-"+k).value.trim()]));const t=f.busca.toLowerCase();
 return D.filter(r=>(!t||[r.cliente,r.pedido,r.endereco,r.bairro,r.cidade,r.cep].join(" ").toLowerCase().includes(t))&&SEL.every(([k])=>!f[k]||r[k]===f[k]));}
function card(nome,rs){const tr=rs.filter(r=>r.entrega==="Transportadora"),fr=tr.reduce((s,r)=>s+(r.frete||0),0),cb=tr.reduce((s,r)=>s+(r.cobrar||0),0),cot=tr.filter(r=>r.frete!=null).length;
 const ufs={};rs.forEach(r=>ufs[r.uf]=(ufs[r.uf]||0)+1);const sv={};tr.forEach(r=>{if(r.servico)sv[r.servico]=(sv[r.servico]||0)+1});const pd={};tr.forEach(r=>pd[r.pedidoMe]=(pd[r.pedidoMe]||0)+1);
 const L=(a,b)=>'<div class="ln"><span>'+a+'</span><span>'+b+'</span></div>';
 let h='<div class="gr" style="--c:'+(COR[nome]||"var(--ac)")+'"><h3>'+esc(nome)+'</h3><div class="n">'+rs.length+'</div>';
 if(nome!==GSP)h+=L("UFs",Object.entries(ufs).sort((a,b)=>b[1]-a[1]).map(([u,n])=>u+" "+n).join(" · "));
 if(tr.length)h+=L("Transportadora",tr.length+" · "+cot+" cotadas")+L("Frete real",brl(fr))+L("A cobrar",brl(cb))+L("Frete médio",cot?brl(fr/cot):"—")+L("Serviços",Object.entries(sv).map(([s,n])=>s+" "+n).join(" · ")||"—")+L("Pedidos",Object.entries(pd).map(([s,n])=>s+" "+n).join(" · "));
 const rp=rs.filter(r=>r.entrega==="Rota própria");if(rp.length)h+=L("Rota própria",rp.length+" · "+rp.filter(r=>r.rota).length+" roteirizadas");
 const G=(NELSON.grupos||{})[nome]||(nome===GSP&&!NELSON.grupos?{custo:NELSON.custo,km:NELSON.km,rotas:NELSON.rotas,pedagio:NELSON.pedagio||0,correios:NELSON.correios}:null);
 if(G&&G.rotas){h+=L("Quem faz",OPN)+L("Rotas",G.rotas+" · "+nf(G.km,1)+" km")+(G.pedagio?L("Pedágios",brl(G.pedagio)):"")+L("Custo estimado",brl(G.custo));if(G.correios)h+=L("Se fosse por Correios",brl(G.correios))+L(G.correios>=G.custo?"Economia com a rota própria":"Correios sai mais barato em",brl(Math.abs(G.correios-G.custo)));}
 return h+'</div>';}
function desenhar(){const rs=filtrar().sort((a,b)=>{const x=a[ord.k],y=b[ord.k];return (x==null?1:y==null?-1:typeof x==="number"?x-y:String(x).localeCompare(String(y),"pt-BR"))*ord.dir;});
 const tr=rs.filter(r=>r.entrega==="Transportadora"),fr=tr.reduce((s,r)=>s+(r.frete||0),0),cb=tr.reduce((s,r)=>s+(r.cobrar||0),0);
 const K=(t,v)=>'<div class="k"><span>'+t+'</span><b>'+v+'</b></div>';
 document.getElementById("kpis").innerHTML=K("Entregas",nf(rs.length))+K("Por transportadora",nf(tr.length))+K("Frete real",brl(fr))+K("A cobrar dos clientes",brl(cb))+K("Rota própria",nf(rs.length-tr.length))+K("Total logística (c/ "+OPN+")",brl(fr+NELSON.custo));
 const gs=["Fora do estado de SP","Interior de SP (fora da Grande SP)",GSP];document.getElementById("grupos").innerHTML=gs.map(g=>card(g,rs.filter(r=>r.grupo===g))).filter((_,i)=>rs.some(r=>r.grupo===gs[i])).join("");
 document.getElementById("cont").textContent=rs.length+" de "+D.length+" entregas";
 document.getElementById("corpo").innerHTML=rs.map(r=>'<tr>'+COLS.map(([k,,c])=>{let v=r[k];if(k==="frete"||k==="cobrar")v=brl(v);else if(k==="peso")v=v?nf(v,2):"";else if(k==="grupo")v='<span class="pill" style="--c:'+(COR[v]||"var(--ac)")+'">'+esc(v)+'</span>';else v=esc(v);return '<td class="'+(c||"")+'">'+v+'</td>'}).join("")+'</tr>').join("")||'<tr><td colspan="'+COLS.length+'" class="mu">Nenhuma entrega com estes filtros.</td></tr>';}
desenhar();
</script></body></html>`;
}
