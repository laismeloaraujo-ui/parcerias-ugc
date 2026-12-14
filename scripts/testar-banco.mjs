// Testa o banco num Postgres local (PGlite), imitando o Supabase. Nunca toca no banco real.
// Uso: node scripts/testar-banco.mjs <pasta-onde-esta-o-node_modules-com-@electric-sql/pglite>
// Roda: schema.sql + todas as migrações em supabase/migracoes, depois os testes.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(join(process.argv[2] || raiz, 'x.js'));
const { PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href);
const db = new PGlite();

// --- imitação mínima do Supabase ---
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
`);
const sql = (f) => readFileSync(join(raiz, 'supabase', f), 'utf8');
await db.exec(sql('schema.sql'));
// Como o Supabase de verdade: usuárias logadas recebem TODAS as permissões por padrão (o diagnóstico mostrou).
await db.exec('grant all on public.perfis, public.parcerias, public.pagamentos to authenticated');
const migracoes = readdirSync(join(raiz, 'supabase', 'migracoes')).filter((f) => f.endsWith('.sql')).sort();
for (const m of migracoes) { await db.exec(sql('migracoes/' + m)); await db.exec(sql('migracoes/' + m)); } // 2x: pode rodar de novo

const ANA = '11111111-1111-1111-1111-111111111111', BIA = '22222222-2222-2222-2222-222222222222';
await db.exec(`insert into auth.users values ('${ANA}'), ('${BIA}')`);

let ok = 0, falhas = 0;
const t = async (nome, fn) => { try { await fn(); ok++; console.log('  ok  ', nome); } catch (e) { falhas++; console.log('  FALHOU', nome, '->', e.message); } };
const igual = (a, b, msg) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); };
const erroEsperado = async (fn, trecho) => { try { await fn(); } catch (e) { if (!trecho || e.message.includes(trecho)) return; throw new Error('erro diferente: ' + e.message); } throw new Error('deveria ter dado erro'); };

// Executa como uma usuária logada (ou anônima), dentro de uma transação que é desfeita se der erro.
async function como(uid, fn) {
  return db.transaction(async (tx) => {
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid || '']);
    return fn((q, p) => tx.query(q, p).then((r) => r.rows));
  });
}
const salvar = (uid, p, pags = []) => como(uid, (q) => q('select * from salvar_parceria($1, $2)', [JSON.stringify(p), JSON.stringify(pags)]));
const PARC = { marca: 'Marca Teste', formato: 'hibrida', data_fechamento: '2026-12-01', cache_contratado: 800, valor_produto: 120, status: 'Fechada', origem: 'campo que não existe no banco' };

console.log('Migrações aplicadas:', migracoes.join(', '));

await t('criar parceria com 2 recebimentos parciais', async () => {
  const [p] = await salvar(ANA, PARC, [{ valor: 500, data: '2026-12-02', observacao: 'adiantado' }, { valor: 300, data: '2026-12-10' }]);
  igual(p.user_id, ANA, 'dona'); igual(Number(p.cache_contratado), 800, 'cachê');
  const g = await como(ANA, (q) => q('select valor::float from pagamentos where parceria_id = $1 order by valor', [p.id]));
  igual(g.map((x) => x.valor), [300, 500], 'recebimentos');
  PARC.id = p.id;
});

await t('editar: troca um recebimento, mantém o outro (com id)', async () => {
  const antes = await como(ANA, (q) => q('select id, valor::float from pagamentos where parceria_id = $1 order by valor', [PARC.id]));
  const manter = antes.find((x) => x.valor === 500);
  await salvar(ANA, { ...PARC, status: 'Entregue' }, [{ id: manter.id, valor: 500, data: '2026-12-02' }, { valor: 100, data: '2026-12-12' }]);
  const g = await como(ANA, (q) => q('select id, valor::float from pagamentos where parceria_id = $1 order by valor', [PARC.id]));
  igual(g.map((x) => x.valor), [100, 500], 'valores');
  igual(g.find((x) => x.valor === 500).id, manter.id, 'id preservado');
  const [p] = await como(ANA, (q) => q('select status from parcerias where id = $1', [PARC.id]));
  igual(p.status, 'Entregue', 'status');
});

await t('ERRO no meio do salvamento não apaga os recebimentos (tudo ou nada)', async () => {
  await erroEsperado(() => salvar(ANA, { ...PARC, status: 'Finalizada' }, [{ valor: -5 }])); // valor negativo é recusado pelo banco
  const g = await como(ANA, (q) => q('select valor::float from pagamentos where parceria_id = $1 order by valor', [PARC.id]));
  igual(g.map((x) => x.valor), [100, 500], 'recebimentos intactos');
  const [p] = await como(ANA, (q) => q('select status from parcerias where id = $1', [PARC.id]));
  igual(p.status, 'Entregue', 'status intacto');
});

await t('Bia não vê as parcerias da Ana', async () => {
  igual((await como(BIA, (q) => q('select count(*)::int n from parcerias')))[0].n, 0, 'parcerias visíveis');
  igual((await como(BIA, (q) => q('select count(*)::int n from pagamentos')))[0].n, 0, 'pagamentos visíveis');
});
await t('Bia não consegue sobrescrever a parceria da Ana pelo id', async () => {
  await erroEsperado(() => salvar(BIA, { ...PARC, marca: 'invadido' }));
  const [p] = await como(ANA, (q) => q('select marca from parcerias where id = $1', [PARC.id]));
  igual(p.marca, 'Marca Teste', 'marca intacta');
});
await t('Bia não consegue pendurar recebimento na parceria da Ana', async () => {
  await erroEsperado(() => como(BIA, (q) => q('insert into pagamentos (user_id, parceria_id, valor) values ($1, $2, 10)', [BIA, PARC.id])));
});
await t('Bia não apaga nada da Ana com "apagar tudo"', async () => {
  await como(BIA, (q) => q('select substituir_tudo($1)', [JSON.stringify({ parcerias: [], pagamentos: [] })]));
  igual((await como(ANA, (q) => q('select count(*)::int n from parcerias')))[0].n, 1, 'parcerias da Ana');
});
await t('anônimo não lê tabelas nem chama as funções de gravação', async () => {
  await erroEsperado(() => como(null, (q) => q('select * from parcerias')), 'permission denied');
  await erroEsperado(() => salvar(null, PARC), 'permission denied');
});
await t('anônimo pode chamar ping()', async () => { igual((await como(null, (q) => q('select ping() as x')))[0].x, 1, 'ping'); });

await t('perfil: usuária não consegue virar plano "pago"', async () => {
  await erroEsperado(() => como(ANA, (q) => q(`update perfis set plano = 'pago' where id = $1`, [ANA])), 'permission denied');
});
await t('usuária logada não pode usar TRUNCATE (que ignora o RLS)', async () => {
  await erroEsperado(() => como(BIA, (q) => q('truncate public.parcerias cascade')), 'permission denied');
});
await t('perfil: usuária pode mudar o próprio nome', async () => {
  await db.exec(`insert into perfis (id) values ('${ANA}') on conflict do nothing`);
  await como(ANA, (q) => q(`update perfis set nome = 'Ana' where id = $1`, [ANA]));
  igual((await db.query(`select nome from perfis where id = '${ANA}'`)).rows[0].nome, 'Ana', 'nome');
});

await t('restaurar backup é tudo ou nada (recebimento de parceria inexistente desfaz tudo)', async () => {
  await erroEsperado(() => como(ANA, (q) => q('select substituir_tudo($1)', [JSON.stringify({ parcerias: [], pagamentos: [{ parceria_id: '99999999-9999-9999-9999-999999999999', valor: 10 }] })])));
  igual((await como(ANA, (q) => q('select count(*)::int n from parcerias')))[0].n, 1, 'parceria da Ana continua lá');
});

await t('restaurar o backup real da planilha (contagens batem)', async () => {
  let dados;
  try { dados = JSON.parse(readFileSync(process.env.BACKUP_JSON, 'utf8')); } catch { console.log('        (pulado: defina BACKUP_JSON)'); return; }
  const r = await como(ANA, (q) => q('select substituir_tudo($1) as r', [JSON.stringify(dados)]));
  igual(r[0].r, { parcerias: dados.parcerias.length, pagamentos: dados.pagamentos.length }, 'inseridos');
  const [s] = await como(ANA, (q) => q('select coalesce(sum(valor),0)::float s from pagamentos'));
  const esperado = Math.round(dados.pagamentos.reduce((a, g) => a + g.valor, 0) * 100) / 100;
  igual(Math.round(s.s * 100) / 100, esperado, 'soma dos recebimentos');
});

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
