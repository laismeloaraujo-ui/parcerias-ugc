// Gera dados FICTÍCIOS para testar as telas no modo local (?modo=local). Nunca usa dados reais.
// Uso: node scripts/dados-exemplo.mjs > dados-exemplo.json
const marcas = ['Marca Aurora', 'Bela Pele', 'Casa Lume', 'Doce Lar', 'Estúdio Fio', 'Flor de Sal', 'Gota Pura', 'Horta Viva'];
const plats = ['Instagram', 'TikTok', 'Noovid', 'MIS', null];
const status = ['Fechada', 'Aguardando produto', 'Produto recebido', 'Em produção', 'Aguardando aprovação', 'Entregue', 'Aguardando pagamento', 'Finalizada', 'Cancelada'];
const formatos = ['paga', 'permuta', 'hibrida'];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const pad = (n) => String(n).padStart(2, '0');
const dia = (m, d) => `2026-${pad(m)}-${pad(d)}`;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const parcerias = [], pagamentos = [];
for (let i = 1; i <= 40; i++) {
  const f = formatos[i % 3], m = 7 + (i % 6), st = status[i % status.length];
  const p = { id: id(i), marca: pick(marcas), formato: f, data_fechamento: dia(m, 1 + (i % 27)), plataforma: pick(plats),
    qtd_videos: 1 + (i % 3), qtd_stories: i % 2 ? 2 : null, qtd_fotos: i % 5 === 0 ? 3 : null,
    produto_prevista: f !== 'paga' ? dia(m, 10 + (i % 15)) : null, produto_efetiva: f !== 'paga' && i % 2 ? dia(m, 12 + (i % 15)) : null,
    produto_recebido: f !== 'paga' && i % 2 === 1, entrega_prevista: dia(Math.min(12, m + 1), 1 + (i % 25)), entrega_efetiva: i % 3 === 0 ? dia(Math.min(12, m + 1), 2 + (i % 25)) : null,
    pagamento_previsto: f !== 'permuta' ? dia(Math.min(12, m + 1), 5 + (i % 20)) : null,
    valor_produto: f !== 'paga' ? 80 + i * 7 : null, cache_contratado: f !== 'permuta' ? 150 + i * 25 : null,
    recorrencia: i % 4 === 0 ? 'recorrente' : 'novo', status: st, cupom: i % 6 === 0 ? 'CUPOM10' : null, link: null,
    observacoes: i % 7 === 0 ? 'Observação de exemplo' : null, data_aproximada: i % 9 === 0 ? 'AGO/SET' : null };
  parcerias.push(p);
  if (f !== 'permuta' && i % 2 === 0) pagamentos.push({ id: id(1000 + i), parceria_id: p.id, valor: Math.round(p.cache_contratado / 2), data: dia(Math.min(12, m + 1), 3), observacao: '50% antes' });
  if (f !== 'permuta' && i % 4 === 0) pagamentos.push({ id: id(2000 + i), parceria_id: p.id, valor: p.cache_contratado - Math.round(p.cache_contratado / 2), data: dia(12, 1), observacao: null });
}
// Conteúdos e tarefas (Fase 1), com datas em volta de meados de dezembro de 2026.
const etapas = ['a_fazer', 'roteiro', 'gravacao', 'edicao', 'aprovacao', 'ajustes', 'aprovado', 'postado'];
const conteudos = [], tarefas = [];
let nc = 1;
for (const p of parcerias.filter((x, i) => i % 3 !== 2 && !['Finalizada', 'Cancelada'].includes(x.status)).slice(0, 12)) {
  for (let v = 0; v < (p.qtd_videos || 1); v++) {
    const e = etapas[(nc * 3) % etapas.length];
    conteudos.push({ id: id(5000 + nc), parceria_id: p.id, tipo: v === 2 ? 'story' : 'video', titulo: null, etapa: e, ordem: v + 1,
      gravacao_prevista: dia(12, 8 + (nc % 12)), entrega_prevista: dia(12, 12 + (nc % 14)), postagem_prevista: nc % 2 ? dia(12, 15 + (nc % 13)) : null,
      postado_em: e === 'postado' ? dia(12, 10 + (nc % 4)) : null, link: null, observacoes: null,
      postagem_hora: nc % 3 ? ['09:00', '12:30', '18:00', '20:15'][nc % 4] : null, rede: nc % 4 ? ['Instagram', 'TikTok'][nc % 2] : null,
      legenda: nc % 2 ? `Legenda fictícia ${nc}: rotina com o produto, link na bio. #publi` : null });
    nc++;
  }
}
const titulos = ['Enviar nota fiscal', 'Responder briefing', 'Comprar fundo para gravação', 'Cobrar pagamento', 'Mandar roteiro para aprovação', 'Separar looks'];
titulos.forEach((t, i) => tarefas.push({ id: id(8000 + i), titulo: t, data: i === 5 ? null : dia(12, 11 + i * 2), hora: i % 2 ? '10:00' : null,
  parceria_id: i < 3 ? parcerias[i * 4].id : null, feita: i === 0, feita_em: i === 0 ? '2026-12-11T15:00:00.000Z' : null, observacoes: null }));
// Fase 3 (fictício): marcas viram cadastro no app; aqui só conversas, direitos, notas e biblioteca.
// As marcas são criadas pelo próprio app a partir das parcerias; as que só estão em negociação vêm aqui.
const mIds = Object.fromEntries(marcas.map((m, i) => [m, id(9000 + i)]));
const marcasCad = [...marcas.map((m) => ({ id: mIds[m], nome: m, etapa: 'parceira', contatos: [{ nome: 'Contato ' + m.split(' ')[1], cargo: 'Marketing', email: 'contato@exemplo.com', telefone: '' }] })),
  { id: id(9100), nome: 'Ilha Verde', etapa: 'negociando', segmento: 'skincare', contatos: [] },
  { id: id(9101), nome: 'Jardim Azul', etapa: 'prospectar', segmento: 'casa', contatos: [] },
  { id: id(9102), nome: 'Kiwi Kids', etapa: 'sem_retorno', contatos: [] }];
parcerias.forEach((p) => { p.marca_id = mIds[p.marca]; });
const interacoes = [
  { id: id(9200), marca_id: id(9100), data: dia(12, 2), tipo: 'proposta', resumo: 'Mandei mídia kit e proposta de 2 vídeos', valor_proposto: 900, followup: dia(12, 10), followup_feito: false },
  { id: id(9201), marca_id: id(9100), data: dia(11, 20), tipo: 'mensagem', resumo: 'Marca respondeu o direct pedindo valores', valor_proposto: null, followup: null, followup_feito: false },
  { id: id(9202), marca_id: id(9101), data: dia(12, 12), tipo: 'mensagem', resumo: 'Primeiro contato com a agência', valor_proposto: null, followup: dia(12, 16), followup_feito: false },
  { id: id(9203), marca_id: mIds['Casa Lume'], data: dia(12, 5), tipo: 'proposta', resumo: 'Proposta da campanha de verão', valor_proposto: 1500, followup: dia(12, 18), followup_feito: false }];
const pagas = parcerias.filter((p) => p.formato !== 'permuta' && p.status !== 'Cancelada');
const direitos_uso = [
  { id: id(9300), parceria_id: pagas[0].id, conteudo_id: null, tipo: 'anuncio', descricao: 'Meta Ads', inicio: dia(9, 1), fim: dia(12, 1), valor: 300, renovacao_de: null, encerrado: false },
  { id: id(9301), parceria_id: pagas[1].id, conteudo_id: null, tipo: 'whitelisting', descricao: 'Anúncio pelo meu perfil', inicio: dia(11, 1), fim: dia(12, 28), valor: 450, renovacao_de: null, encerrado: false },
  { id: id(9302), parceria_id: pagas[2].id, conteudo_id: null, tipo: 'organico', descricao: 'Repost no perfil da marca', inicio: dia(10, 1), fim: null, valor: null, renovacao_de: null, encerrado: false },
  { id: id(9303), parceria_id: pagas[3].id, conteudo_id: null, tipo: 'anuncio', descricao: 'TikTok Ads', inicio: dia(12, 1), fim: '2027-03-01', valor: 600, renovacao_de: null, encerrado: false }];
const notas_fiscais = [{ id: id(9400), parceria_id: pagamentos[0].parceria_id, numero: '123', data_emissao: dia(12, 3), valor: pagamentos[0].valor, link: null, observacao: null }];
const biblioteca = [
  { id: id(9500), tipo: 'briefing', titulo: 'Briefing campanha de verão', marca_id: mIds['Casa Lume'], parceria_id: null, texto: 'Mostrar o produto na rotina da manhã. Tom leve, luz natural. Evitar falar de preço.', link: null },
  { id: id(9501), tipo: 'legenda', titulo: 'Legenda padrão com cupom', marca_id: null, parceria_id: null, texto: 'Testei e amei! Use o cupom CUPOM10 para 10% off. #publi', link: null },
  { id: id(9502), tipo: 'referencia', titulo: 'Referência de transição', marca_id: null, parceria_id: null, texto: null, link: 'https://exemplo.com/referencia' }];
// Fase 4 (fictício): metas de novembro e dezembro.
const metas = [
  { id: id(9600), mes: dia(12, 1), tipo: 'faturamento', valor: 3000 },
  { id: id(9601), mes: dia(12, 1), tipo: 'contratos', valor: 6 },
  { id: id(9602), mes: dia(12, 1), tipo: 'propostas', valor: 4 },
  { id: id(9603), mes: dia(11, 1), tipo: 'faturamento', valor: 2500 },
  { id: id(9604), mes: dia(11, 1), tipo: 'contratos', valor: 5 }];
console.log(JSON.stringify({ parcerias, pagamentos, conteudos, tarefas, marcas: marcasCad, interacoes, direitos_uso, notas_fiscais, biblioteca, metas }));
