// Testa as regras de cálculo (js/calc.js). Não mostra dados pessoais: só confere números.
// Uso: node scripts/testar-calculos.mjs [backup.json] [calc-antigo.js]
//  - backup.json: confere com dados reais (opcional)
//  - calc-antigo.js: confere que os números de antes continuam iguais (opcional)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const C = require(join(raiz, 'js', 'calc.js'));

let ok = 0, falhas = 0;
const t = (nome, fn) => { try { fn(); ok++; console.log('  ok  ', nome); } catch (e) { falhas++; console.log('  FALHOU', nome, '->', e.message); } };
const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); };
const soma = (l, f) => C.r2(l.reduce((s, x) => s + (f(x) || 0), 0));

const HOJE = '2026-12-14';
const P = (o) => ({ id: o.id, marca: o.marca || o.id, formato: 'paga', data_fechamento: '2026-12-01', status: 'Fechada', ...o });
const base = {
  parcerias: [
    P({ id: 'a', cache_contratado: 1000, pagamento_previsto: '2026-12-10', entrega_efetiva: '2026-12-05', status: 'Aguardando pagamento' }),
    P({ id: 'b', formato: 'permuta', valor_produto: 300, produto_efetiva: '2026-12-03', produto_recebido: true }),
    P({ id: 'c', formato: 'hibrida', cache_contratado: 500, valor_produto: 200, produto_prevista: '2026-12-01' }),
    P({ id: 'd', cache_contratado: 9999, status: 'Cancelada', pagamento_previsto: '2026-12-01' }),
    P({ id: 'e', cache_contratado: 400, data_fechamento: '2026-11-20', entrega_prevista: '2026-12-16' }),
  ],
  pagamentos: [
    { id: 'g1', parceria_id: 'a', valor: 400, data: '2026-12-02' },
    { id: 'g2', parceria_id: 'e', valor: 400, data: '2026-12-01' },
  ],
  conteudos: [
    { id: 'c1', parceria_id: 'c', tipo: 'video', etapa: 'roteiro', gravacao_prevista: '2026-12-13' },
    { id: 'c2', parceria_id: 'c', tipo: 'video', etapa: 'aprovado', postagem_prevista: '2026-12-15' },
    { id: 'c3', parceria_id: 'd', tipo: 'video', etapa: 'a_fazer', gravacao_prevista: '2026-12-14' },
  ],
  tarefas: [
    { id: 't1', titulo: 'Enviar NF', data: '2026-12-14', feita: false, parceria_id: 'a' },
    { id: 't2', titulo: 'Feita', data: '2026-12-10', feita: true },
    { id: 't3', titulo: 'Sem data', feita: false },
    { id: 't4', titulo: 'Longe', data: '2027-03-01', feita: false },
  ],
};
const DEZ = { tipo: 'mes', ano: 2026, n: 12 };

console.log('Regras financeiras');
t('faturamento = só dinheiro recebido; permuta separada; cancelada fora', () => {
  const r = C.resumo(base.parcerias, base.pagamentos, DEZ).financeiro;
  igual(r.recebidoDinheiro, 800, 'dinheiro recebido em dezembro');
  igual(r.recebidoPermuta, 300, 'permuta recebida');
  igual(r.cachesFechados, 1500, 'contratos de dezembro (a + c; d cancelada, e é de novembro)');
});
t('a receber = cachês pendentes + produtos não recebidos (recebimento parcial conta)', () => {
  const r = C.resumo(base.parcerias, base.pagamentos, DEZ).financeiro;
  igual([r.cachesPendentes, r.permutaPendente, r.aReceber], [1100, 200, 1300], 'a receber');
});
t('previsão de pagamento nunca vira faturamento', () => {
  const r = C.resumo(base.parcerias, [], DEZ).financeiro;
  igual(r.recebidoDinheiro, 0, 'sem recebimento, sem faturamento');
});
t('cada número tem a lista por trás e as somas batem (nada contado duas vezes)', () => {
  for (const per of [DEZ, { tipo: 'tudo' }, { tipo: 'ano', ano: 2026, n: 1 }]) {
    const r = C.resumo(base.parcerias, base.pagamentos, per); const L = r.listas, f = r.financeiro;
    const idx = C.indexarPagamentos(base.pagamentos);
    igual(soma(L.recebimentos, (g) => g.valor), f.recebidoDinheiro, 'recebimentos');
    igual(soma(L.permutasRecebidas, (p) => p.valor_produto), f.recebidoPermuta, 'permutas');
    igual(soma(L.comCache, C.contratado), f.cachesFechados, 'contratos');
    igual(soma(L.cachesPendentes, (p) => C.saldoDe(p, idx)), f.cachesPendentes, 'pendentes');
    igual(soma(L.produtosPendentes, (p) => p.valor_produto), f.permutaPendente, 'produtos pendentes');
    igual(new Set(L.recebimentos.map((g) => g.id)).size, L.recebimentos.length, 'recebimento repetido');
  }
});

console.log('Ações de um toque');
t('produto chegou: entra na permuta recebida na data de hoje', () => {
  const c = C.acaoProdutoChegou(base.parcerias[2], HOJE);
  igual([c.produto_recebido, c.produto_efetiva, c.status], [true, HOJE, 'Produto recebido'], 'parceria');
  const r = C.resumo([c], [], DEZ).financeiro;
  igual([r.recebidoPermuta, r.recebidoDinheiro], [200, 0], 'permuta conta, faturamento não');
});
t('recebi (parcial e depois o resto): só finaliza quando quita', () => {
  const a = base.parcerias[0]; const pags = base.pagamentos.filter((g) => g.parceria_id === 'a');
  const r1 = C.acaoRecebi(a, pags, 100, HOJE);
  igual([r1.pags.length, r1.p.status], [2, 'Aguardando pagamento'], 'parcial');
  const r2 = C.acaoRecebi(r1.p, r1.pags, 500, HOJE);
  igual(r2.p.status, 'Finalizada', 'quitado');
  igual(C.resumo([r2.p], r2.pags, DEZ).financeiro.cachesPendentes, 0, 'nada pendente');
});
t('entreguei: com saldo vai para "Aguardando pagamento"; status nunca anda para trás', () => {
  igual(C.acaoEntregue(base.parcerias[4], [], HOJE).status, 'Aguardando pagamento', 'com saldo');
  igual(C.acaoEntregue(base.parcerias[4], [{ valor: 400 }], HOJE).status, 'Finalizada', 'quitado');
  igual(C.acaoEntregue({ ...base.parcerias[4], status: 'Finalizada' }, [], HOJE).status, 'Finalizada', 'não volta');
  igual(C.acaoEntregue(base.parcerias[3], [], HOJE).status, 'Cancelada', 'cancelada fica cancelada');
  igual(C.acaoEntregue({ ...base.parcerias[2], cache_contratado: 0 }, [], HOJE).status, 'Entregue', 'produto ainda não chegou');
});
t('avançar conteúdo: etapa anda, postado ganha data, parceria vira "Em produção"', () => {
  const p = base.parcerias[2]; const conts = base.conteudos.filter((c) => c.parceria_id === 'c');
  const r1 = C.acaoAvancarConteudo(p, conts, 'c1', HOJE);
  igual([r1.conts[0].etapa, r1.p.status], ['gravacao', 'Em produção'], 'gravação');
  const r2 = C.acaoAvancarConteudo(r1.p, r1.conts, 'c2', HOJE);
  igual([r2.conts[1].etapa, r2.conts[1].postado_em], ['postado', HOJE], 'postado');
});
t('detalhar entregas: um item por vídeo/story/foto, sem inventar datas', () => {
  const l = C.conteudosDaQuantidade({ qtd_videos: 2, qtd_stories: 1, qtd_fotos: null, entrega_prevista: null });
  igual(l.map((c) => c.tipo), ['video', 'video', 'story'], 'itens');
  igual(l.every((c) => !c.gravacao_prevista && !c.postagem_prevista && !c.entrega_prevista), true, 'sem datas');
});

console.log('Pendências e agenda');
const pend = C.pendencias(base, HOJE);
t('pendências: sem repetição; canceladas e tarefas feitas/longe ficam de fora', () => {
  igual(new Set(pend.map((x) => x.chave)).size, pend.length, 'repetida');
  igual(pend.some((x) => x.p && x.p.id === 'd'), false, 'cancelada');
  igual(pend.filter((x) => x.t).map((x) => x.t.id).sort(), ['t1', 't3'], 'tarefas');
});
t('pendências: grupos certos', () => {
  const g = Object.fromEntries(pend.map((x) => [x.chave, x.grupo]));
  igual(g['pagamento:a'], 'atrasado', 'pagamento vencido dia 10');
  igual(g['conteudo:c1'], 'atrasado', 'gravação do dia 13');
  igual(g['tarefa:t1'], 'hoje', 'tarefa de hoje');
  igual(g['conteudo:c2'], 'semana', 'postagem dia 15');
  igual(g['entrega:e'], 'semana', 'entrega dia 16');
  igual(g['tarefa:t3'], 'sem-data', 'tarefa sem data');
});
t('agenda: junta datas de parcerias, recebimentos, conteúdos e tarefas; cancelada fora', () => {
  const ev = C.agenda(base, '2026-12-01', '2026-12-31');
  igual(ev.some((e) => e.p && e.p.id === 'd'), false, 'cancelada');
  igual(ev.filter((e) => e.tipo === 'pagamento' && e.feito).map((e) => e.valor).sort(), [400, 400], 'recebimentos');
  igual(ev.filter((e) => e.tipo === 'pagamento' && !e.feito).map((e) => e.valor), [600], 'previsto = só o que falta');
  igual(ev.filter((e) => e.tipo === 'tarefa').length, 2, 'tarefas de dezembro');
  igual([...ev].sort((a, b) => a.data.localeCompare(b.data)).map((e) => e.data), ev.map((e) => e.data), 'em ordem');
});
t('produção por etapa: conta só conteúdos de parcerias ativas', () => {
  const pr = C.producaoPorEtapa(base);
  igual(pr.etapas.reduce((s, e) => s + e.itens.length, 0), 2, 'conteúdos');
});

console.log('Fase 2: funil, editorial e finanças');
t('rótulo do conteúdo funciona com cópia do item', () => {
  const todos = [{ id: 'x1', parceria_id: 'p', tipo: 'video' }, { id: 'x2', parceria_id: 'p', tipo: 'video' }];
  igual(C.rotuloConteudo({ ...todos[1] }, todos), 'Vídeo 2', 'cópia');
  igual(C.rotuloConteudo(todos[0], todos), 'Vídeo 1', 'original');
});
t('mudar etapa: para trás tira a data de postado; para postado coloca hoje', () => {
  const p = base.parcerias[2]; const conts = base.conteudos.filter((c) => c.parceria_id === 'c');
  const r1 = C.acaoMudarEtapa(p, conts, 'c2', 'postado', HOJE);
  igual([r1.conts[1].etapa, r1.conts[1].postado_em], ['postado', HOJE], 'postado');
  const r2 = C.acaoMudarEtapa(r1.p, r1.conts, 'c2', 'ajustes', HOJE);
  igual([r2.conts[1].etapa, r2.conts[1].postado_em], ['ajustes', null], 'voltou');
  igual(C.acaoMudarEtapa(p, conts, 'c1', 'inventada', HOJE).conts, conts, 'etapa inválida não muda nada');
});
t('editorial: só postagens de parcerias ativas, em ordem de data e hora', () => {
  const d = { ...base, conteudos: [...base.conteudos,
    { id: 'c4', parceria_id: 'c', tipo: 'story', etapa: 'aprovado', postagem_prevista: '2026-12-15', postagem_hora: '09:00:00' },
    { id: 'c5', parceria_id: 'd', tipo: 'video', etapa: 'aprovado', postagem_prevista: '2026-12-15' }] };
  const ed = C.editorial(d, '2026-12-01', '2026-12-31');
  igual(ed.map((x) => [x.c.id, x.hora]), [['c4', '09:00'], ['c2', null]], 'ordem e filtro');
});
t('finanças: previsão divide o a receber sem sobra (atrasado + meses + depois + sem data)', () => {
  const d = { ...base, parcerias: [...base.parcerias,
    P({ id: 'f', cache_contratado: 700, pagamento_previsto: '2027-02-10' }),
    P({ id: 'g', cache_contratado: 300, pagamento_previsto: '2028-01-01' }),
    P({ id: 'h', cache_contratado: 250 })] };
  const f = C.financas(d, { tipo: 'tudo' }, HOJE);
  const tudo = C.resumo(d.parcerias, d.pagamentos, { tipo: 'tudo' }).financeiro.cachesPendentes;
  igual(f.previsao.total, tudo, 'soma = cachês pendentes');
  igual(f.previsao.atrasado.itens.map((x) => x.p.id), ['a'], 'atrasado');
  igual(f.previsao.meses.find((m) => m.mes === '2027-02').total, 700, 'fevereiro');
  igual(f.previsao.depois.total, 300, 'depois dos 6 meses');
  igual(f.previsao.semData.itens.map((x) => x.p.id).sort(), ['c', 'h'], 'sem data');
  igual(f.previsao.meses.length, 6, '6 meses');
});
t('finanças: por marca e por plataforma somam igual ao total do período', () => {
  for (const per of [DEZ, { tipo: 'tudo' }]) {
    const f = C.financas(base, per, HOJE); const x = f.resumo.financeiro;
    for (const grupo of [f.porMarca, f.porPlataforma]) {
      igual(soma(grupo, (e) => e.recebido), x.recebidoDinheiro, 'recebido');
      igual(soma(grupo, (e) => e.contratado), x.cachesFechados, 'contratado');
      igual(soma(grupo, (e) => e.aReceber), x.cachesPendentes, 'a receber');
      igual(soma(grupo, (e) => e.permuta), x.recebidoPermuta, 'permuta');
    }
    igual(soma(f.extratoPorMes, (m) => m.total), x.recebidoDinheiro, 'extrato');
  }
});

// ---------- dados reais ----------
const arqBackup = process.argv[2];
if (arqBackup) {
  console.log('Com os dados reais (só números)');
  const d = JSON.parse(readFileSync(resolve(arqBackup), 'utf8'));
  const periodos = [{ tipo: 'tudo' }];
  for (const ano of [2024, 2025, 2026]) { periodos.push({ tipo: 'ano', ano, n: 1 }); for (let n = 1; n <= 12; n++) periodos.push({ tipo: 'mes', ano, n }); }
  t(`listas batem com os números em ${periodos.length} períodos`, () => {
    const idx = C.indexarPagamentos(d.pagamentos);
    for (const per of periodos) {
      const r = C.resumo(d.parcerias, d.pagamentos, per); const L = r.listas, f = r.financeiro;
      igual(soma(L.recebimentos, (g) => g.valor), f.recebidoDinheiro, 'recebimentos ' + JSON.stringify(per));
      igual(soma(L.permutasRecebidas, (p) => p.valor_produto), f.recebidoPermuta, 'permutas ' + JSON.stringify(per));
      igual(soma(L.cachesPendentes, (p) => C.saldoDe(p, idx)), f.cachesPendentes, 'pendentes ' + JSON.stringify(per));
    }
  });
  t('soma dos meses = ano (dinheiro recebido)', () => {
    for (const ano of [2025, 2026]) {
      const meses = C.r2([...Array(12)].reduce((s, _, i) => s + C.resumo(d.parcerias, d.pagamentos, { tipo: 'mes', ano, n: i + 1 }).financeiro.recebidoDinheiro, 0));
      igual(meses, C.resumo(d.parcerias, d.pagamentos, { tipo: 'ano', ano, n: 1 }).financeiro.recebidoDinheiro, String(ano));
    }
  });
  t('pendências e agenda rodam com os dados reais, sem repetição', () => {
    const p = C.pendencias({ ...d, conteudos: [], tarefas: [] });
    igual(new Set(p.map((x) => x.chave)).size, p.length, 'repetida');
    const ev = C.agenda(d, '2020-01-01', '2030-12-31');
    igual(ev.filter((e) => e.tipo === 'pagamento' && e.feito).length, d.pagamentos.length, 'cada recebimento aparece uma vez');
  });
  t('finanças com os dados reais: previsão e agrupamentos batem em todos os períodos', () => {
    const tudo = C.resumo(d.parcerias, d.pagamentos, { tipo: 'tudo' }).financeiro.cachesPendentes;
    igual(C.financas(d, { tipo: 'tudo' }, HOJE).previsao.total, tudo, 'previsão');
    for (const per of periodos) {
      const f = C.financas(d, per, HOJE); const x = f.resumo.financeiro;
      igual(soma(f.porMarca, (e) => e.recebido), x.recebidoDinheiro, 'marca ' + JSON.stringify(per));
      igual(soma(f.porPlataforma, (e) => e.contratado), x.cachesFechados, 'plataforma ' + JSON.stringify(per));
      igual(soma(f.extratoPorMes, (m) => m.total), x.recebidoDinheiro, 'extrato ' + JSON.stringify(per));
    }
  });
  const arqAntigo = process.argv[3];
  if (arqAntigo) {
    const A = require(resolve(arqAntigo));
    t('números de antes continuam iguais (painel, relatórios e alertas)', () => {
      for (const per of periodos) {
        const novo = C.resumo(d.parcerias, d.pagamentos, per); delete novo.listas;
        igual(novo, A.resumo(d.parcerias, d.pagamentos, per), 'resumo ' + JSON.stringify(per));
        igual(C.relatorios(d.parcerias, d.pagamentos, per), A.relatorios(d.parcerias, d.pagamentos, per), 'relatórios ' + JSON.stringify(per));
      }
      igual(C.alertas(d.parcerias, d.pagamentos, HOJE).map((a) => a.tipo + a.nivel + a.p.id), A.alertas(d.parcerias, d.pagamentos, HOJE).map((a) => a.tipo + a.nivel + a.p.id), 'alertas');
    });
  }
}

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
