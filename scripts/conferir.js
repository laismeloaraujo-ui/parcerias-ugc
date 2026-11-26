// Confere os cálculos do app contra as somas da planilha.  Uso: node scripts/conferir.js
const fs = require('fs'); const path = require('path');
const C = require('../js/calc.js');
const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'dados', 'importacao-planilha.json'), 'utf8'));
const { parcerias: P, pagamentos: G } = d;
const rel = C.relatorios(P, G, { tipo: 'tudo' });
const blocos = { '2026-07': 0, '2026-09': 1, '2026-10': 2, '2026-11': 3 };
let ok = true;
console.log('Mês      | cachê app | cachê planilha | produtos app | produtos planilha');
for (const m of rel.mensal) {
  const b = d.totais_por_bloco[blocos[m.mes]];
  if (!b) { console.log(m.rotulo.padEnd(8), '| (sem linhas na planilha)', m.cacheContratado, m.permutaContratada); continue; }
  const okC = m.cacheContratado === b.soma_cache, okP = m.permutaContratada === b.soma_valor_produto;
  ok = ok && okC && okP;
  console.log(`${m.rotulo.padEnd(8)} | ${String(m.cacheContratado).padStart(9)} | ${String(b.soma_cache).padStart(14)} ${okC ? 'OK' : 'DIFERENTE'} | ${String(m.permutaContratada).padStart(12)} | ${String(b.soma_valor_produto).padStart(17)} ${okP ? 'OK' : 'DIFERENTE'}`);
}
const pagasComProduto = P.filter((p) => p.formato === 'paga' && (p.valor_produto || 0) > 0);
console.log('Pagas com valor de produto:', pagasComProduto.map((p) => p.marca + ' ' + p.valor_produto));
const r = C.resumo(P, G, { tipo: 'tudo' });
console.log('Resumo geral:', JSON.stringify(r, null, 1));
console.log('Parcerias por mês:', rel.mensal.map((m) => m.rotulo + '=' + m.parcerias).join(' '));
console.log('Por formato:', JSON.stringify(rel.porFormato), 'sem formato:', rel.semFormato);
console.log('Ticket médio pagas:', rel.ticketMedio, 'n=', rel.qtdPagas);
const al = C.alertas(P, G, '2026-11-26');
console.log('Alertas em 26/11/2026:\n ' + al.map((a) => `${a.nivel} ${a.tipo} ${a.p.marca} ${a.data || ''} ${a.valor || ''}`).join('\n '));
console.log(ok ? '\nTUDO CONFERE com as somas das linhas da planilha.' : '\nHÁ DIFERENÇAS.');
process.exit(ok ? 0 : 1);
