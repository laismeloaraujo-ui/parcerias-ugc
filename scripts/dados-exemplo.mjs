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
console.log(JSON.stringify({ parcerias, pagamentos, conteudos, tarefas }));
