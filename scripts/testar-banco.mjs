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
// Como o Supabase: toda tabela nova nasce com TODAS as permissões para anon e authenticated.
await db.exec('alter default privileges in schema public grant all on tables to anon, authenticated');
const sql = (f) => readFileSync(join(raiz, 'supabase', f), 'utf8');
await db.exec(sql('schema.sql'));
// Como o Supabase de verdade: usuárias logadas recebem TODAS as permissões por padrão (o diagnóstico mostrou).
await db.exec('grant all on public.perfis, public.parcerias, public.pagamentos to authenticated');
const migracoes = readdirSync(join(raiz, 'supabase', 'migracoes')).filter((f) => f.endsWith('.sql')).sort();
for (const m of migracoes) { await db.exec(sql('migracoes/' + m)); await db.exec(sql('migracoes/' + m)); } // 2x: pode rodar de novo

const ANA = '11111111-1111-1111-1111-111111111111', BIA = '22222222-2222-2222-2222-222222222222';
await db.exec(`insert into auth.users values ('${ANA}'), ('${BIA}')`);
// Testas antigas sem limite de plano (os planos têm testes próprios no fim, com outra usuária).
const semLimite = (...ids) => db.exec(`update public.perfis set plano = 'fundadora' where id in (${ids.map((i) => `'${i}'`).join(',')})`).catch(() => {});
await semLimite(ANA, BIA);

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
const salvar3 = (uid, p, pags, conts) => como(uid, (q) => q('select * from salvar_parceria($1, $2, $3)', [JSON.stringify(p), JSON.stringify(pags), conts == null ? null : JSON.stringify(conts)]));
const conteudosDe = (uid, id) => como(uid, (q) => q('select id, tipo, etapa, titulo from conteudos where parceria_id = $1 order by ordem', [id]));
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

/* ---------- Fase 1: conteúdos e tarefas (migração 002) ---------- */
await t('salvar com conteúdos: cria os vídeos da parceria junto', async () => {
  const pags = await como(ANA, (q) => q('select id, valor::float, data from pagamentos where parceria_id = $1', [PARC.id]));
  await salvar3(ANA, PARC, pags, [{ tipo: 'video', titulo: 'Vídeo 1', etapa: 'roteiro', ordem: 1 }, { tipo: 'story', ordem: 2 }]);
  const c = await conteudosDe(ANA, PARC.id);
  igual(c.map((x) => [x.tipo, x.etapa]), [['video', 'roteiro'], ['story', 'a_fazer']], 'conteúdos');
  igual((await como(ANA, (q) => q('select count(*)::int n from pagamentos where parceria_id = $1', [PARC.id])))[0].n, 2, 'recebimentos intactos');
});
await t('salvar SEM a lista de conteúdos (app antigo) não apaga os conteúdos', async () => {
  const pags = await como(ANA, (q) => q('select id, valor::float, data from pagamentos where parceria_id = $1', [PARC.id]));
  await salvar(ANA, PARC, pags);
  igual((await conteudosDe(ANA, PARC.id)).length, 2, 'conteúdos continuam');
});
await t('editar conteúdos: muda a etapa de um, tira o outro, mantém o id', async () => {
  const [v, st] = await conteudosDe(ANA, PARC.id);
  const pags = await como(ANA, (q) => q('select id, valor::float, data from pagamentos where parceria_id = $1', [PARC.id]));
  await salvar3(ANA, PARC, pags, [{ id: v.id, tipo: 'video', titulo: 'Vídeo 1', etapa: 'postado', postado_em: '2026-12-14', ordem: 1 }]);
  const c = await conteudosDe(ANA, PARC.id);
  igual(c.map((x) => [x.id, x.etapa]), [[v.id, 'postado']], 'conteúdo atualizado');
  igual(st && true, true, 'tinha story');
});
await t('etapa inválida é recusada e nada muda', async () => {
  const antes = (await como(ANA, (q) => q('select status from parcerias where id = $1', [PARC.id])))[0].status;
  await erroEsperado(() => salvar3(ANA, { ...PARC, status: 'Finalizada' }, [], [{ tipo: 'video', etapa: 'inventada' }]));
  igual((await como(ANA, (q) => q('select status from parcerias where id = $1', [PARC.id])))[0].status, antes, 'parceria intacta');
  igual((await conteudosDe(ANA, PARC.id)).length, 1, 'conteúdos intactos');
  igual((await como(ANA, (q) => q('select count(*)::int n from pagamentos where parceria_id = $1', [PARC.id])))[0].n, 2, 'recebimentos intactos');
});
await t('tarefas: criar, ligar a uma parceria e marcar como feita', async () => {
  const [tf] = await como(ANA, (q) => q(`insert into tarefas (titulo, data, parceria_id) values ('Mandar roteiro', '2026-12-15', $1) returning *`, [PARC.id]));
  igual(tf.user_id, ANA, 'dona');
  await como(ANA, (q) => q('update tarefas set feita = true, feita_em = now() where id = $1', [tf.id]));
  igual((await como(ANA, (q) => q('select feita from tarefas where id = $1', [tf.id])))[0].feita, true, 'feita');
});
await t('tarefa sem título é recusada', async () => {
  await erroEsperado(() => como(ANA, (q) => q(`insert into tarefas (titulo) values ('   ')`)));
});
await t('Bia não vê nem cria conteúdos/tarefas nas parcerias da Ana', async () => {
  igual((await como(BIA, (q) => q('select count(*)::int n from conteudos')))[0].n, 0, 'conteúdos visíveis');
  igual((await como(BIA, (q) => q('select count(*)::int n from tarefas')))[0].n, 0, 'tarefas visíveis');
  await erroEsperado(() => como(BIA, (q) => q(`insert into conteudos (user_id, parceria_id) values ($1, $2)`, [BIA, PARC.id])));
  await erroEsperado(() => como(BIA, (q) => q(`insert into tarefas (titulo, parceria_id) values ('x', $1)`, [PARC.id])));
  const n = await como(BIA, (q) => q(`update tarefas set titulo = 'invadido' returning id`));
  igual(n.length, 0, 'nada alterado');
});
await t('anônimo não lê conteúdos nem tarefas; ninguém usa TRUNCATE neles', async () => {
  await erroEsperado(() => como(null, (q) => q('select * from conteudos')), 'permission denied');
  await erroEsperado(() => como(null, (q) => q('select * from tarefas')), 'permission denied');
  await erroEsperado(() => como(ANA, (q) => q('truncate public.tarefas')), 'permission denied');
});
await t('excluir a parceria apaga os conteúdos dela e solta a tarefa (não apaga)', async () => {
  const [x] = await salvar3(ANA, { marca: 'Temporária', formato: 'paga', data_fechamento: '2026-12-01' }, [], [{ tipo: 'foto' }]);
  await como(ANA, (q) => q(`insert into tarefas (titulo, parceria_id) values ('ligada à temporária', $1)`, [x.id]));
  await como(ANA, (q) => q('delete from parcerias where id = $1', [x.id]));
  igual((await conteudosDe(ANA, x.id)).length, 0, 'conteúdos apagados');
  const tf = await como(ANA, (q) => q(`select parceria_id from tarefas where titulo = 'ligada à temporária'`));
  igual(tf.map((r) => r.parceria_id), [null], 'tarefa ficou, sem parceria');
});
await t('backup ANTIGO (sem conteúdos/tarefas) não apaga conteúdos nem tarefas', async () => {
  const [p] = await como(ANA, (q) => q('select * from parcerias where id = $1', [PARC.id]));
  const g = await como(ANA, (q) => q('select * from pagamentos'));
  const r = await como(ANA, (q) => q('select substituir_tudo($1) as r', [JSON.stringify({ parcerias: [p], pagamentos: g })]));
  igual([r[0].r.conteudos, r[0].r.tarefas], [1, 2], 'mantidos');
});
await t('backup NOVO restaura conteúdos e tarefas; "apagar tudo" limpa tudo', async () => {
  const pega = (tb) => como(ANA, (q) => q(`select * from ${tb}`));
  const backup = { parcerias: await pega('parcerias'), pagamentos: await pega('pagamentos'), conteudos: await pega('conteudos'), tarefas: await pega('tarefas') };
  await como(ANA, (q) => q('select substituir_tudo($1)', [JSON.stringify({ parcerias: [], pagamentos: [], conteudos: [], tarefas: [] })]));
  for (const tb of ['parcerias', 'pagamentos', 'conteudos', 'tarefas']) igual((await pega(tb)).length, 0, 'apagado: ' + tb);
  const r = await como(ANA, (q) => q('select substituir_tudo($1) as r', [JSON.stringify(backup)]));
  const rr = r[0].r; igual([rr.parcerias, rr.pagamentos, rr.conteudos, rr.tarefas], [1, 2, 1, 2], 'restaurado');
  const tf = await como(ANA, (q) => q(`select parceria_id from tarefas where titulo = 'Mandar roteiro'`));
  igual(tf[0].parceria_id, PARC.id, 'tarefa continua ligada à parceria');
});

/* ---------- Fase 2: horário, rede e legenda (migração 003) ---------- */
await t('conteúdo guarda horário, rede e legenda', async () => {
  const [x] = await salvar3(ANA, { marca: 'Editorial', formato: 'paga', data_fechamento: '2026-12-01' }, [],
    [{ tipo: 'video', etapa: 'aprovado', postagem_prevista: '2026-12-20', postagem_hora: '18:30', rede: 'Instagram', legenda: 'Legenda com "aspas" e emoji 🎉', ordem: 1 }]);
  const [c] = await como(ANA, (q) => q('select postagem_hora::text h, rede, legenda from conteudos where parceria_id = $1', [x.id]));
  igual([c.h, c.rede, c.legenda], ['18:30:00', 'Instagram', 'Legenda com "aspas" e emoji 🎉'], 'campos');
  PARC.editorial = x.id;
});
await t('app antigo (sem os campos novos) salvando NÃO apaga horário, rede e legenda', async () => {
  const [c] = await como(ANA, (q) => q('select id from conteudos where parceria_id = $1', [PARC.editorial]));
  await salvar3(ANA, { id: PARC.editorial, marca: 'Editorial', formato: 'paga', data_fechamento: '2026-12-01' }, [],
    [{ id: c.id, tipo: 'video', etapa: 'postado', postado_em: '2026-12-20', ordem: 1 }]);
  const [d] = await como(ANA, (q) => q('select etapa, postagem_hora::text h, rede, legenda from conteudos where id = $1', [c.id]));
  igual([d.etapa, d.h, d.rede, d.legenda], ['postado', '18:30:00', 'Instagram', 'Legenda com "aspas" e emoji 🎉'], 'mantidos');
});
await t('app novo pode apagar a legenda de propósito', async () => {
  const [c] = await como(ANA, (q) => q('select id from conteudos where parceria_id = $1', [PARC.editorial]));
  await salvar3(ANA, { id: PARC.editorial, marca: 'Editorial', formato: 'paga', data_fechamento: '2026-12-01' }, [],
    [{ id: c.id, tipo: 'video', etapa: 'postado', postado_em: '2026-12-20', ordem: 1, legenda: null, rede: 'TikTok', postagem_hora: null }]);
  const [d] = await como(ANA, (q) => q('select postagem_hora, rede, legenda from conteudos where id = $1', [c.id]));
  igual([d.postagem_hora, d.rede, d.legenda], [null, 'TikTok', null], 'apagados');
});
await t('backup com legenda volta igual ao restaurar', async () => {
  const [c] = await como(ANA, (q) => q('select id from conteudos where parceria_id = $1', [PARC.editorial]));
  await salvar3(ANA, { id: PARC.editorial, marca: 'Editorial', formato: 'paga', data_fechamento: '2026-12-01' }, [],
    [{ id: c.id, tipo: 'video', etapa: 'aprovado', ordem: 1, legenda: 'volta?', rede: 'Instagram', postagem_hora: '09:00' }]);
  const pega = (tb) => como(ANA, (q) => q(`select * from ${tb}`));
  const backup = { parcerias: await pega('parcerias'), pagamentos: await pega('pagamentos'), conteudos: await pega('conteudos'), tarefas: await pega('tarefas') };
  await como(ANA, (q) => q('select substituir_tudo($1)', [JSON.stringify(backup)]));
  const [d] = await como(ANA, (q) => q('select postagem_hora::text h, rede, legenda from conteudos where id = $1', [c.id]));
  igual([d.h, d.rede, d.legenda], ['09:00:00', 'Instagram', 'volta?'], 'restaurado');
  await como(ANA, (q) => q('delete from parcerias where id = $1', [PARC.editorial]));
});

/* ---------- Fase 3: marcas, conversas, direitos, notas e biblioteca (migração 004) ---------- */
const CAROL = '33333333-3333-3333-3333-333333333333';
await db.exec(`insert into auth.users values ('${CAROL}')`);
await semLimite(CAROL);
const marcasDe = (uid) => como(uid, (q) => q('select id, nome, etapa from marcas order by nome'));
await t('migração cria as marcas das parcerias que já existiam e liga cada parceria', async () => {
  // Simula dados antigos: parcerias sem marca_id (gatilho desligado), depois roda a 004 de novo.
  await db.exec('alter table public.parcerias disable trigger parcerias_ligar_marca');
  await db.exec(`insert into public.parcerias (user_id, marca, data_fechamento, updated_at) values
    ('${CAROL}', 'Gota Pura', '2026-01-10', '2026-01-10'), ('${CAROL}', '  gota pura ', '2026-03-01', '2026-03-01'),
    ('${CAROL}', 'Água Viva', '2026-02-01', '2026-02-01'), ('${CAROL}', 'AGUA VIVA', '2025-12-01', '2025-12-01')`);
  await db.exec('alter table public.parcerias enable trigger parcerias_ligar_marca');
  await db.exec(sql('migracoes/004-marcas-biblioteca-direitos-notas.sql'));
  for (const m of migracoes.filter((x) => x > '004')) await db.exec(sql('migracoes/' + m)); // as seguintes por cima, como no banco real
  const ms = await marcasDe(CAROL);
  igual(ms.map((m) => [m.nome, m.etapa]).sort(), [['gota pura', 'parceira'], ['Água Viva', 'parceira']].sort(), 'marcas (nome da parceria mais recente)');
  const ps = await como(CAROL, (q) => q('select count(*)::int n, count(marca_id)::int ligadas, min(updated_at)::date::text u from parcerias'));
  igual([ps[0].n, ps[0].ligadas, ps[0].u], [4, 4, '2025-12-01'], 'todas ligadas, sem mudar a data de atualização');
});
await t('salvar parceria liga à marca pelo nome (acento e maiúscula não importam) e cria marca nova', async () => {
  const [a] = await salvar(CAROL, { marca: 'GOTA PURA', formato: 'paga', data_fechamento: '2026-12-01', cache_contratado: 100 });
  const [b] = await salvar(CAROL, { marca: 'Marca Nova', formato: 'paga', data_fechamento: '2026-12-01', cache_contratado: 100 });
  const ms = await marcasDe(CAROL);
  igual(a.marca_id, ms.find((m) => m.nome === 'gota pura').id, 'ligou na existente');
  igual(b.marca_id, ms.find((m) => m.nome === 'Marca Nova').id, 'criou nova');
  igual(ms.length, 3, '3 marcas');
});
await t('renomear a marca atualiza o nome nas parcerias dela; nome repetido é recusado', async () => {
  const m = (await marcasDe(CAROL)).find((x) => x.nome === 'gota pura');
  await como(CAROL, (q) => q('select salvar_marca($1)', [JSON.stringify({ id: m.id, nome: 'Gota Pura Cosméticos', etapa: 'negociando', contatos: [{ nome: 'Ju', email: 'ju@x.com' }] })]));
  const ps = await como(CAROL, (q) => q('select distinct marca, marca_id from parcerias where marca_id = $1', [m.id]));
  igual(ps.map((x) => x.marca), ['Gota Pura Cosméticos'], 'parcerias renomeadas');
  const [mm] = await como(CAROL, (q) => q('select etapa, contatos from marcas where id = $1', [m.id]));
  igual([mm.etapa, mm.contatos[0].nome], ['negociando', 'Ju'], 'etapa e contatos');
  await erroEsperado(() => como(CAROL, (q) => q('select salvar_marca($1)', [JSON.stringify({ nome: 'marca nova' })])), 'Já existe');
});
await t('conversa com follow-up, direito de uso com renovação, nota fiscal e item da biblioteca', async () => {
  const m = (await marcasDe(CAROL)).find((x) => x.nome === 'Marca Nova');
  const [p] = await como(CAROL, (q) => q('select id from parcerias where marca_id = $1', [m.id]));
  await como(CAROL, async (q) => {
    await q(`insert into interacoes (marca_id, data, tipo, resumo, valor_proposto, followup) values ($1, '2026-12-01', 'proposta', 'Enviei proposta', 900, '2026-12-08')`, [m.id]);
    const [d1] = await q(`insert into direitos_uso (parceria_id, tipo, inicio, fim) values ($1, 'anuncio', '2026-12-01', '2027-02-28') returning id`, [p.id]);
    await q(`insert into direitos_uso (parceria_id, tipo, inicio, fim, renovacao_de) values ($1, 'anuncio', '2027-03-01', '2027-05-31', $2)`, [p.id, d1.id]);
    await q(`insert into notas_fiscais (parceria_id, numero, data_emissao, valor) values ($1, '123', '2026-12-05', 100)`, [p.id]);
    await q(`insert into biblioteca (marca_id, parceria_id, tipo, titulo, texto) values ($1, $2, 'briefing', 'Briefing dezembro', 'Falar do frasco novo')`, [m.id, p.id]);
  });
  const n = await como(CAROL, (q) => q(`select (select count(*) from interacoes)::int i, (select count(*) from direitos_uso where renovacao_de is not null)::int r,
    (select count(*) from notas_fiscais)::int nf, (select count(*) from biblioteca)::int b`));
  igual([n[0].i, n[0].r, n[0].nf, n[0].b], [1, 1, 1, 1], 'gravados');
  await erroEsperado(() => como(CAROL, (q) => q(`insert into direitos_uso (parceria_id, inicio, fim) values ($1, '2026-12-10', '2026-12-01')`, [p.id])), 'check');
});
await t('outra usuária não vê nem liga nada às marcas, parcerias e direitos da Carol; anônimo não vê nada', async () => {
  const m = (await marcasDe(CAROL))[0];
  const [p] = await como(CAROL, (q) => q('select id from parcerias limit 1'));
  const [dr] = await como(CAROL, (q) => q('select id from direitos_uso limit 1'));
  const vistos = await como(BIA, (q) => q(`select (select count(*) from marcas where user_id = '${CAROL}')::int m, (select count(*) from interacoes)::int i,
    (select count(*) from direitos_uso)::int d, (select count(*) from notas_fiscais)::int n, (select count(*) from biblioteca)::int b`));
  igual(Object.values(vistos[0]), [0, 0, 0, 0, 0], 'Bia não vê');
  await erroEsperado(() => como(BIA, (q) => q(`insert into interacoes (marca_id, resumo) values ($1, 'x')`, [m.id])), 'row-level security');
  await erroEsperado(() => como(BIA, (q) => q(`insert into direitos_uso (parceria_id) values ($1)`, [p.id])), 'row-level security');
  await erroEsperado(() => como(BIA, (q) => q(`insert into notas_fiscais (parceria_id) values ($1)`, [p.id])), 'row-level security');
  await erroEsperado(() => como(BIA, (q) => q(`insert into biblioteca (marca_id, titulo) values ($1, 'x')`, [m.id])), 'row-level security');
  await erroEsperado(() => como(BIA, (q) => q(`insert into tarefas (titulo, marca_id) values ('x', $1)`, [m.id])), 'row-level security');
  const [pb] = await salvar(BIA, { marca: 'Da Bia', formato: 'paga', data_fechamento: '2026-12-01' });
  await erroEsperado(() => como(BIA, (q) => q(`insert into direitos_uso (parceria_id, renovacao_de) values ($1, $2)`, [pb.id, dr.id])), 'row-level security');
  const r = await como(BIA, (q) => q(`select salvar_marca($1)`, [JSON.stringify({ id: m.id, nome: 'Roubada' })])).catch((e) => e.message);
  const [mm] = await como(CAROL, (q) => q('select nome from marcas where id = $1', [m.id]));
  igual(mm.nome !== 'Roubada', true, 'Bia não renomeia marca da Carol (' + String(r).slice(0, 40) + ')');
  await erroEsperado(() => como(null, (q) => q('select * from marcas')), 'permission denied');
  await erroEsperado(() => como(null, (q) => q('select * from biblioteca')), 'permission denied');
});
await t('backup antigo (sem as partes novas) mantém marcas, conversas, direitos, notas e biblioteca', async () => {
  const pega = (tb) => como(CAROL, (q) => q(`select * from ${tb}`));
  const antigo = { parcerias: await pega('parcerias'), pagamentos: await pega('pagamentos'), conteudos: [], tarefas: [] };
  const r = await como(CAROL, (q) => q('select substituir_tudo($1) as r', [JSON.stringify(antigo)]));
  igual([r[0].r.marcas, r[0].r.interacoes, r[0].r.direitos_uso, r[0].r.notas_fiscais, r[0].r.biblioteca], [3, 1, 2, 1, 1], 'mantidos');
  const [x] = await como(CAROL, (q) => q('select count(*)::int n from direitos_uso where renovacao_de is not null'));
  igual(x.n, 1, 'renovação continua ligada');
  const [y] = await como(CAROL, (q) => q('select etapa from marcas where nome = $1', ['Gota Pura Cosméticos']));
  igual(y.etapa, 'negociando', 'etapa da marca mantida');
});
await t('backup novo volta igual; apagar tudo zera todas as partes', async () => {
  const tabs = ['marcas', 'parcerias', 'pagamentos', 'conteudos', 'tarefas', 'interacoes', 'direitos_uso', 'notas_fiscais', 'biblioteca'];
  const backup = {}; for (const tb of tabs) backup[tb] = await como(CAROL, (q) => q(`select * from ${tb}`));
  const r = await como(CAROL, (q) => q('select substituir_tudo($1) as r', [JSON.stringify(backup)]));
  igual(tabs.map((tb) => r[0].r[tb]), tabs.map((tb) => backup[tb].length), 'contagens');
  const [l] = await como(CAROL, (q) => q('select count(*)::int n from parcerias p join marcas m on m.id = p.marca_id'));
  igual(l.n, backup.parcerias.length, 'parcerias religadas às marcas');
  const vazio = {}; for (const tb of tabs) vazio[tb] = [];
  const z = await como(CAROL, (q) => q('select substituir_tudo($1) as r', [JSON.stringify(vazio)]));
  igual(tabs.map((tb) => z[0].r[tb]), tabs.map(() => 0), 'zerado');
});

/* ---------- Fase 4: metas (migração 005) ---------- */
await t('metas: uma por mês e tipo, dia 1, valor positivo; editar pela mesma chave', async () => {
  await como(ANA, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-01', 'faturamento', 3000)`));
  await erroEsperado(() => como(ANA, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-01', 'faturamento', 10)`)), 'duplicate');
  await erroEsperado(() => como(ANA, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-15', 'contratos', 2)`)), 'check');
  await erroEsperado(() => como(ANA, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-01', 'contratos', 0)`)), 'check');
  await erroEsperado(() => como(ANA, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-01', 'inventado', 2)`)), 'check');
  await como(ANA, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-01', 'faturamento', 3500) on conflict (user_id, mes, tipo) do update set valor = excluded.valor`));
  const [m] = await como(ANA, (q) => q(`select valor::float v from metas where tipo = 'faturamento'`));
  igual(m.v, 3500, 'editada');
});
await t('metas: Bia não vê nem altera as da Ana; anônimo não vê', async () => {
  const [v] = await como(BIA, (q) => q('select count(*)::int n from metas'));
  igual(v.n, 0, 'Bia não vê');
  const [m] = await como(ANA, (q) => q('select id from metas limit 1'));
  const r = await como(BIA, (q) => q(`update metas set valor = 1 where id = $1 returning id`, [m.id]));
  igual(r.length, 0, 'update da Bia não pega nada');
  await erroEsperado(() => como(BIA, (q) => q(`insert into metas (user_id, mes, tipo, valor) values ('${ANA}', '2027-01-01', 'contratos', 2)`)), 'row-level security');
  await erroEsperado(() => como(null, (q) => q('select * from metas')), 'permission denied');
});
await t('metas no backup: backup antigo mantém; novo volta igual; apagar tudo zera', async () => {
  const pega = (tb) => como(ANA, (q) => q(`select * from ${tb}`));
  const antigo = { parcerias: await pega('parcerias'), pagamentos: await pega('pagamentos') };
  let r = await como(ANA, (q) => q('select substituir_tudo($1) as r', [JSON.stringify(antigo)]));
  igual(r[0].r.metas, 1, 'backup sem metas mantém');
  const metas = await pega('metas');
  r = await como(ANA, (q) => q('select substituir_tudo($1) as r', [JSON.stringify({ ...antigo, metas: [...metas, { mes: '2027-01-01', tipo: 'contratos', valor: 5 }] })]));
  igual(r[0].r.metas, 2, 'backup com metas');
  r = await como(ANA, (q) => q('select substituir_tudo($1) as r', [JSON.stringify({ parcerias: [], pagamentos: [], metas: [] })]));
  igual(r[0].r.metas, 0, 'apagar tudo');
});

/* ---------- Fase 5: planos e limites (migração 006) ---------- */
const DANI = '44444444-4444-4444-4444-444444444444', ELA = '55555555-5555-5555-5555-555555555555';
await db.exec(`insert into auth.users values ('${DANI}'), ('${ELA}')`);
const planoDe = (uid) => como(uid, (q) => q('select meu_plano() p')).then((r) => r[0].p);
await t('planos: conta nova começa no Gratuito; a usuária não muda o próprio plano', async () => {
  const p = await planoDe(DANI);
  igual([p.id, p.limites.parcerias, p.recursos.metas, p.recursos.arquivos], ['gratuito', 30, false, false], 'gratuito');
  await erroEsperado(() => como(DANI, (q) => q(`update perfis set plano = 'pago' where id = '${DANI}'`)), 'permission denied');
  await erroEsperado(() => como(DANI, (q) => q(`update perfis set assinatura_ate = '2099-01-01' where id = '${DANI}'`)), 'permission denied');
  await erroEsperado(() => como(DANI, (q) => q(`update planos set limites = '{}'`)), 'permission denied');
  await erroEsperado(() => como(DANI, (q) => q(`insert into planos (id, nome) values ('hack', 'x')`)), 'permission denied');
  await como(DANI, (q) => q(`update perfis set nome = 'Dani' where id = '${DANI}'`)); // o nome ela pode mudar
  igual((await planoDe(DANI)).id, 'gratuito', 'continua gratuito');
});
await t('planos: Gratuito tem limite de 30 parcerias (conferido no banco)', async () => {
  for (let i = 0; i < 29; i++) await db.exec(`insert into public.parcerias (user_id, marca, data_fechamento) values ('${DANI}', 'Loja ${i}', '2026-11-01')`);
  await salvar(DANI, { ...PARC, id: undefined, origem: undefined, marca: 'Trigésima' }); // a 30ª passa
  await erroEsperado(() => salvar(DANI, { ...PARC, id: undefined, origem: undefined, marca: 'Trigésima primeira' }), 'até 30 parcerias');
  await erroEsperado(() => como(DANI, (q) => q(`insert into parcerias (marca, data_fechamento) values ('Direto', '2026-12-01')`)), 'até 30 parcerias');
  const [n] = await como(DANI, (q) => q('select count(*)::int n from parcerias'));
  igual(n.n, 30, 'nada passou do limite');
  const [x] = await como(DANI, (q) => q('select id from parcerias limit 1'));
  await como(DANI, (q) => q(`update parcerias set observacoes = 'editar continua livre' where id = $1`, [x.id]));
});
await t('planos: Gratuito não cria metas nem envia arquivo; textos e links da biblioteca continuam', async () => {
  await erroEsperado(() => como(DANI, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-01', 'faturamento', 1000)`)), 'row-level security');
  await erroEsperado(() => como(DANI, (q) => q(`insert into biblioteca (titulo, tipo, arquivo_path) values ('Contrato', 'contrato', '${DANI}/x/a.pdf')`)), 'row-level security');
  await como(DANI, (q) => q(`insert into biblioteca (titulo, tipo, link) values ('Roteiro', 'roteiro', 'https://exemplo.com')`));
});
await t('planos: Completo libera tudo; assinatura vencida volta a valer como Gratuito sem apagar nada', async () => {
  await db.exec(`update public.perfis set plano = 'pago', assinatura_ate = '2099-01-01' where id = '${DANI}'`);
  igual((await planoDe(DANI)).id, 'pago', 'pago');
  await salvar(DANI, { ...PARC, id: undefined, origem: undefined, marca: 'Agora pode' });
  await como(DANI, (q) => q(`insert into metas (mes, tipo, valor) values ('2026-12-01', 'faturamento', 1000)`));
  await db.exec(`update public.perfis set assinatura_ate = '2020-01-01' where id = '${DANI}'`);
  const p = await planoDe(DANI);
  igual([p.id, p.contratado], ['gratuito', 'pago'], 'vencida');
  const [n] = await como(DANI, (q) => q('select (select count(*) from parcerias)::int p, (select count(*) from metas)::int m'));
  igual([n.p, n.m], [31, 1], 'nada apagado');
  await erroEsperado(() => salvar(DANI, { ...PARC, id: undefined, origem: undefined, marca: 'Mais uma' }), 'até 30 parcerias');
  const r = await como(DANI, (q) => q(`delete from metas returning id`));
  igual(r.length, 1, 'apagar a própria meta continua possível');
});
await t('planos: Fundadora não tem limite; outra usuária não é afetada', async () => {
  await db.exec(`update public.perfis set plano = 'fundadora' where id = '${ELA}'`);
  for (let i = 0; i < 30; i++) await db.exec(`insert into public.parcerias (user_id, marca, data_fechamento) values ('${ELA}', 'Loja ${i}', '2026-11-01')`);
  await salvar(ELA, { ...PARC, id: undefined, origem: undefined, marca: 'Sem limite' });
  igual((await planoDe(ELA)).id, 'fundadora', 'fundadora');
});
await t('segurança: anônimo não lê planos nem chama funções; RLS e regras em todas as tabelas', async () => {
  await erroEsperado(() => como(null, (q) => q('select * from planos')), 'permission denied');
  await erroEsperado(() => como(null, (q) => q('select meu_plano()')), 'permission denied');
  await erroEsperado(() => como(null, (q) => q('select * from perfis')), 'permission denied');
  const [c] = await db.query(`select
    not exists (select 1 from pg_tables where schemaname = 'public' and not rowsecurity) as rls,
    not exists (select 1 from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public') as anon,
    not exists (select 1 from pg_tables t where schemaname = 'public' and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename)) as regras`).then((r) => r.rows);
  igual([c.rls, c.anon, c.regras], [true, true, true], 'conferência');
  // Cada usuária só enxerga as próprias linhas em todas as tabelas com user_id.
  const tabs = (await db.query(`select table_name t from information_schema.columns where table_schema = 'public' and column_name = 'user_id'`)).rows.map((r) => r.t);
  for (const tb of tabs) {
    const [v] = await como(DANI, (q) => q(`select count(*) filter (where user_id <> '${DANI}')::int n from ${tb}`));
    igual(v.n, 0, 'linhas de outra usuária em ' + tb);
  }
});

await t('restaurar o backup real da planilha (contagens batem)', async () => {
  let dados;
  try { dados = JSON.parse(readFileSync(process.env.BACKUP_JSON, 'utf8')); } catch { console.log('        (pulado: defina BACKUP_JSON)'); return; }
  const r = await como(ANA, (q) => q('select substituir_tudo($1) as r', [JSON.stringify(dados)]));
  igual([r[0].r.parcerias, r[0].r.pagamentos], [dados.parcerias.length, dados.pagamentos.length], 'inseridos');
  const [s] = await como(ANA, (q) => q('select coalesce(sum(valor),0)::float s from pagamentos'));
  const esperado = Math.round(dados.pagamentos.reduce((a, g) => a + g.valor, 0) * 100) / 100;
  igual(Math.round(s.s * 100) / 100, esperado, 'soma dos recebimentos');
  const chave = (m) => String(m || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const esperadas = new Set(dados.parcerias.map((p) => chave(p.marca)).filter(Boolean)).size;
  const [m] = await como(ANA, (q) => q('select count(distinct marca_id)::int n, count(*) filter (where marca_id is null)::int soltas from parcerias'));
  igual([m.n, m.soltas], [esperadas, 0], 'uma marca por nome (igual ao app), nenhuma parceria solta');
});

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exit(falhas ? 1 : 0);
