/* Cálculos do app. Funções puras: recebem os dados e devolvem números.
   Funciona no navegador (window.Calc) e no Node (require) para conferência.

   Regras:
   - Cachê contratado, dinheiro recebido e permuta recebida são separados.
   - Permuta NUNCA conta como faturamento (faturamento = só dinheiro recebido).
   - Dinheiro recebido vem só da tabela de recebimentos (vários por parceria).
   - Permuta só conta como recebida quando o produto chegou.
   - Parceria cancelada sai de contratado/pendente/produção.
*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STATUS = ['Fechada', 'Aguardando produto', 'Produto recebido', 'Em produção',
    'Aguardando aprovação', 'Entregue', 'Aguardando pagamento', 'Finalizada', 'Cancelada'];
  const STATUS_ENTREGUE = ['Entregue', 'Aguardando pagamento', 'Finalizada'];
  const FORMATOS = { paga: 'Paga', permuta: 'Permuta', hibrida: 'Híbrida' };
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const n0 = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
  const pad = (n) => String(n).padStart(2, '0');
  const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const addDias = (iso, dias) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + dias); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const chaveMarca = (m) => String(m || '').trim().toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  /* ---------- período ---------- */
  // periodo = { tipo: 'mes'|'trimestre'|'semestre'|'ano'|'tudo', ano: 2026, n: 1.. }
  function intervalo(periodo) {
    if (!periodo || periodo.tipo === 'tudo') return { inicio: '0000-01-01', fim: '9999-12-31' };
    const { tipo, ano } = periodo; const n = periodo.n || 1;
    let m1, m2;
    if (tipo === 'mes') { m1 = n; m2 = n; }
    else if (tipo === 'trimestre') { m1 = (n - 1) * 3 + 1; m2 = m1 + 2; }
    else if (tipo === 'semestre') { m1 = (n - 1) * 6 + 1; m2 = m1 + 5; }
    else { m1 = 1; m2 = 12; }
    const ult = new Date(ano, m2, 0).getDate();
    return { inicio: `${ano}-${pad(m1)}-01`, fim: `${ano}-${pad(m2)}-${pad(ult)}` };
  }
  function rotuloPeriodo(p) {
    if (!p || p.tipo === 'tudo') return 'Todo o período';
    const nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    if (p.tipo === 'mes') return `${nomes[p.n - 1]} de ${p.ano}`;
    if (p.tipo === 'trimestre') return `${p.n}º trimestre de ${p.ano}`;
    if (p.tipo === 'semestre') return `${p.n}º semestre de ${p.ano}`;
    return `${p.ano}`;
  }
  const dentro = (iso, iv) => !!iso && iso >= iv.inicio && iso <= iv.fim;

  /* ---------- regras por parceria ---------- */
  const ativa = (p) => p.status !== 'Cancelada';
  const temCache = (p) => p.formato === 'paga' || p.formato === 'hibrida';
  const temProduto = (p) => p.formato === 'permuta' || p.formato === 'hibrida';
  const entregue = (p) => STATUS_ENTREGUE.includes(p.status) || !!p.entrega_efetiva;
  const produtoChegou = (p) => temProduto(p) && (!!p.produto_recebido || !!p.produto_efetiva);
  const contratado = (p) => (temCache(p) && ativa(p) ? n0(p.cache_contratado) : 0);
  const dataPagamento = (pg, p) => pg.data || (p && p.data_fechamento) || null;
  const dataPermuta = (p) => p.produto_efetiva || p.data_fechamento;

  function indexarPagamentos(pagamentos) {
    const m = new Map();
    for (const pg of pagamentos) {
      if (!m.has(pg.parceria_id)) m.set(pg.parceria_id, []);
      m.get(pg.parceria_id).push(pg);
    }
    return m;
  }
  function recebidoDe(p, idx) { return r2((idx.get(p.id) || []).reduce((s, pg) => s + n0(pg.valor), 0)); }
  function saldoDe(p, idx) { return ativa(p) ? r2(Math.max(0, contratado(p) - recebidoDe(p, idx))) : 0; }

  /* ---------- painel ---------- */
  function resumo(parcerias, pagamentos, periodo) {
    const iv = intervalo(periodo);
    const idx = indexarPagamentos(pagamentos);
    const porId = new Map(parcerias.map((p) => [p.id, p]));
    const doPeriodo = parcerias.filter((p) => ativa(p) && dentro(p.data_fechamento, iv));

    const recebidoDinheiro = r2(pagamentos
      .filter((pg) => dentro(dataPagamento(pg, porId.get(pg.parceria_id)), iv))
      .reduce((s, pg) => s + n0(pg.valor), 0));
    const recebidoPermuta = r2(parcerias
      .filter((p) => produtoChegou(p) && dentro(dataPermuta(p), iv))
      .reduce((s, p) => s + n0(p.valor_produto), 0));
    const comCache = doPeriodo.filter((p) => temCache(p) && n0(p.cache_contratado) > 0);
    const cachesFechados = r2(comCache.reduce((s, p) => s + contratado(p), 0));
    const pendentes = comCache.filter((p) => saldoDe(p, idx) > 0);
    const cachesPendentes = r2(pendentes.reduce((s, p) => s + saldoDe(p, idx), 0));
    const produtosPendentes = doPeriodo.filter((p) => temProduto(p) && !produtoChegou(p));
    const permutaPendente = r2(produtosPendentes.reduce((s, p) => s + n0(p.valor_produto), 0));

    const recebimentos = pagamentos
      .filter((pg) => dentro(dataPagamento(pg, porId.get(pg.parceria_id)), iv))
      .map((pg) => ({ ...pg, p: porId.get(pg.parceria_id), dataConta: dataPagamento(pg, porId.get(pg.parceria_id)) }));
    const permutasRecebidas = parcerias.filter((p) => produtoChegou(p) && dentro(dataPermuta(p), iv));

    return {
      intervalo: iv,
      // As listas por trás de cada número (para tocar no número e ver de onde ele vem).
      listas: { recebimentos, permutasRecebidas, comCache, cachesPendentes: pendentes, produtosPendentes, doPeriodo },
      financeiro: {
        totalMovimentado: r2(recebidoDinheiro + recebidoPermuta),
        aReceber: r2(cachesPendentes + permutaPendente),
        recebidoDinheiro, recebidoPermuta,
        cachesFechados, qtdCachesFechados: comCache.length,
        cachesPendentes, qtdCachesPendentes: pendentes.length,
        permutaPendente, qtdProdutosPendentes: produtosPendentes.length,
      },
      producao: {
        parcerias: doPeriodo.length,
        marcas: new Set(doPeriodo.map((p) => chaveMarca(p.marca))).size,
        videos: doPeriodo.reduce((s, p) => s + n0(p.qtd_videos), 0),
        stories: doPeriodo.reduce((s, p) => s + n0(p.qtd_stories), 0),
        fotos: doPeriodo.reduce((s, p) => s + n0(p.qtd_fotos), 0),
        entregasPendentes: doPeriodo.filter((p) => !entregue(p)).length,
        entregasFinalizadas: doPeriodo.filter(entregue).length,
      },
    };
  }

  /* ---------- relatórios ---------- */
  function mesesDoIntervalo(parcerias, iv) {
    // Mostra só do primeiro ao último mês com parcerias dentro do período.
    const datas = parcerias.map((p) => p.data_fechamento).filter((d) => dentro(d, iv)).sort();
    if (!datas.length) return [];
    const ini = datas[0], fim = datas[datas.length - 1];
    const out = []; let [a, m] = ini.slice(0, 7).split('-').map(Number);
    const [af, mf] = fim.slice(0, 7).split('-').map(Number);
    while (a < af || (a === af && m <= mf)) { out.push(`${a}-${pad(m)}`); m++; if (m > 12) { m = 1; a++; } }
    return out;
  }
  const rotuloMes = (ym) => `${MESES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;

  function relatorios(parcerias, pagamentos, periodo) {
    const iv = intervalo(periodo);
    const idx = indexarPagamentos(pagamentos);
    const porId = new Map(parcerias.map((p) => [p.id, p]));
    const doPeriodo = parcerias.filter((p) => ativa(p) && dentro(p.data_fechamento, iv));
    const meses = mesesDoIntervalo(parcerias, iv);

    const mensal = meses.map((ym) => {
      const doMes = doPeriodo.filter((p) => p.data_fechamento.slice(0, 7) === ym);
      return {
        mes: ym, rotulo: rotuloMes(ym),
        parcerias: doMes.length,
        cacheContratado: r2(doMes.reduce((s, p) => s + contratado(p), 0)),
        permutaContratada: r2(doMes.filter(temProduto).reduce((s, p) => s + n0(p.valor_produto), 0)),
        dinheiroRecebido: r2(pagamentos.filter((pg) => (dataPagamento(pg, porId.get(pg.parceria_id)) || '').slice(0, 7) === ym).reduce((s, pg) => s + n0(pg.valor), 0)),
        permutaRecebida: r2(parcerias.filter((p) => produtoChegou(p) && (dataPermuta(p) || '').slice(0, 7) === ym).reduce((s, p) => s + n0(p.valor_produto), 0)),
      };
    });

    const porFormato = ['paga', 'permuta', 'hibrida'].map((f) => {
      const l = doPeriodo.filter((p) => p.formato === f);
      return { formato: f, rotulo: FORMATOS[f], qtd: l.length,
        cache: r2(l.reduce((s, p) => s + contratado(p), 0)),
        produto: r2(l.filter(temProduto).reduce((s, p) => s + n0(p.valor_produto), 0)) };
    });
    const semFormato = doPeriodo.filter((p) => !FORMATOS[p.formato]).length;

    function ranking(chave, rotular) {
      const m = new Map();
      for (const p of doPeriodo) {
        const k = chave(p); if (!k) continue;
        const e = m.get(k) || { nome: rotular(p), qtd: 0, cache: 0, produto: 0 };
        e.qtd++; e.cache += contratado(p); if (temProduto(p)) e.produto += n0(p.valor_produto);
        m.set(k, e);
      }
      return [...m.values()].map((e) => ({ ...e, cache: r2(e.cache), produto: r2(e.produto), total: r2(e.cache + e.produto) }))
        .sort((a, b) => b.qtd - a.qtd || b.total - a.total);
    }
    const plataformas = ranking((p) => (p.plataforma || 'Não informada').trim().toUpperCase(), (p) => p.plataforma || 'Não informada');
    const marcas = ranking((p) => chaveMarca(p.marca), (p) => String(p.marca).trim())
      .sort((a, b) => b.total - a.total || b.qtd - a.qtd);

    const pagas = doPeriodo.filter((p) => temCache(p) && n0(p.cache_contratado) > 0);
    const ticketMedio = pagas.length ? r2(pagas.reduce((s, p) => s + contratado(p), 0) / pagas.length) : 0;

    const pendentesValor = doPeriodo.filter((p) => saldoDe(p, idx) > 0)
      .map((p) => ({ id: p.id, marca: p.marca, saldo: saldoDe(p, idx), previsto: p.pagamento_previsto || null }))
      .sort((a, b) => (a.previsto || '9999').localeCompare(b.previsto || '9999'));

    return {
      mensal, porFormato, semFormato, plataformas, marcas, ticketMedio, qtdPagas: pagas.length,
      entregasRealizadas: doPeriodo.filter(entregue).length,
      entregasPendentes: doPeriodo.filter((p) => !entregue(p)).length,
      pendentesValor, totalPendente: r2(pendentesValor.reduce((s, x) => s + x.saldo, 0)),
    };
  }

  /* ---------- alertas (sempre olham tudo, não só o período) ---------- */
  function alertas(parcerias, pagamentos, hoje = hojeISO(), diasAviso = 7) {
    const idx = indexarPagamentos(pagamentos);
    const limite = addDias(hoje, diasAviso);
    const out = [];
    for (const p of parcerias.filter(ativa)) {
      const saldo = saldoDe(p, idx);
      if (!entregue(p) && p.entrega_prevista) {
        if (p.entrega_prevista < hoje) out.push({ tipo: 'entrega', nivel: 'atrasado', p, data: p.entrega_prevista });
        else if (p.entrega_prevista <= limite) out.push({ tipo: 'entrega', nivel: 'proximo', p, data: p.entrega_prevista });
      }
      if (saldo > 0 && p.pagamento_previsto) {
        if (p.pagamento_previsto < hoje) out.push({ tipo: 'pagamento', nivel: 'atrasado', p, data: p.pagamento_previsto, valor: saldo });
        else if (p.pagamento_previsto <= limite) out.push({ tipo: 'pagamento', nivel: 'proximo', p, data: p.pagamento_previsto, valor: saldo });
      }
      if (saldo > 0 && !p.pagamento_previsto && entregue(p)) out.push({ tipo: 'pagamento', nivel: 'sem-data', p, valor: saldo });
      if (temProduto(p) && !produtoChegou(p) && p.produto_prevista && p.produto_prevista < hoje) out.push({ tipo: 'produto', nivel: 'atrasado', p, data: p.produto_prevista });
    }
    const ordem = { atrasado: 0, proximo: 1, 'sem-data': 2 };
    return out.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || (a.data || '9').localeCompare(b.data || '9'));
  }

  /* ---------- conteúdos (cada vídeo/story/foto de uma parceria) ---------- */
  const ETAPAS = [['a_fazer', 'A fazer'], ['roteiro', 'Roteiro'], ['gravacao', 'Gravação'], ['edicao', 'Edição'],
    ['aprovacao', 'Em aprovação'], ['ajustes', 'Ajustes'], ['aprovado', 'Aprovado'], ['postado', 'Postado']];
  const NOME_ETAPA = Object.fromEntries(ETAPAS);
  const TIPOS_CONTEUDO = { video: 'Vídeo', story: 'Story', foto: 'Foto', outro: 'Outro' };
  const ordemEtapa = (e) => ETAPAS.findIndex(([k]) => k === e);
  // Pronto = postado, ou aprovado quando não tem postagem prevista.
  const conteudoPronto = (c) => c.etapa === 'postado' || (c.etapa === 'aprovado' && !c.postagem_prevista);
  function proximaEtapa(c) {
    if (c.etapa === 'ajustes') return 'aprovacao';
    if (c.etapa === 'aprovacao') return 'aprovado';
    const i = ordemEtapa(c.etapa);
    if (c.etapa === 'edicao') return 'aprovacao';
    return i >= 0 && i < ETAPAS.length - 1 ? ETAPAS[i + 1][0] : null;
  }
  // O próximo marco do conteúdo: gravar, entregar ou postar.
  function marcoConteudo(c) {
    if (conteudoPronto(c)) return null;
    const i = ordemEtapa(c.etapa);
    if (i <= ordemEtapa('gravacao') && c.gravacao_prevista) return { acao: 'gravar', data: c.gravacao_prevista };
    if (i < ordemEtapa('aprovado') && c.entrega_prevista) return { acao: 'entregar', data: c.entrega_prevista };
    if (c.postagem_prevista && c.etapa !== 'postado') return { acao: 'postar', data: c.postagem_prevista };
    return null;
  }
  const rotuloConteudo = (c, todos) => {
    if (c.titulo) return c.titulo;
    const mesmos = (todos || []).filter((x) => x.parceria_id === c.parceria_id && x.tipo === c.tipo);
    // Procura pelo id (o item pode ser uma cópia); sem id, pela posição na lista.
    const i = c.id ? mesmos.findIndex((x) => x.id === c.id) : mesmos.indexOf(c);
    const n = mesmos.length > 1 && i >= 0 ? ' ' + (i + 1) : '';
    return (TIPOS_CONTEUDO[c.tipo] || 'Conteúdo') + n;
  };

  /* ---------- "O que preciso resolver" (calculado; nada disso fica gravado) ---------- */
  // grupo: atrasado | hoje | semana | sem-data | completar
  function pendencias(d, hoje = hojeISO(), diasAviso = 7) {
    const parcerias = d.parcerias || [], conteudos = d.conteudos || [], tarefas = d.tarefas || [];
    const porId = new Map(parcerias.map((p) => [p.id, p]));
    const limite = addDias(hoje, diasAviso);
    const grupoDe = (data) => (data < hoje ? 'atrasado' : data === hoje ? 'hoje' : 'semana');
    const out = [];
    for (const a of alertas(parcerias, d.pagamentos || [], hoje, diasAviso)) {
      const grupo = a.nivel === 'sem-data' ? 'sem-data' : grupoDe(a.data);
      const acao = { pagamento: 'receber', entrega: 'entregar', produto: 'produto' }[a.tipo];
      out.push({ chave: `${a.tipo}:${a.p.id}`, origem: a.tipo, grupo, data: a.data || null, valor: a.valor || null, p: a.p, acao });
    }
    for (const c of conteudos) {
      const p = porId.get(c.parceria_id); if (!p || !ativa(p)) continue;
      const m = marcoConteudo(c); if (!m || m.data > limite) continue;
      out.push({ chave: `conteudo:${c.id}`, origem: 'conteudo', marco: m.acao, grupo: grupoDe(m.data), data: m.data, p, c, acao: 'avancar' });
    }
    for (const t of tarefas) {
      if (t.feita) continue;
      if (t.data && t.data > limite) continue;
      out.push({ chave: `tarefa:${t.id}`, origem: 'tarefa', grupo: t.data ? grupoDe(t.data) : 'sem-data', data: t.data || null, p: porId.get(t.parceria_id) || null, t, acao: 'feita' });
    }
    // Follow-ups das conversas com as marcas.
    const marcaPorId = new Map((d.marcas || []).map((m) => [m.id, m]));
    for (const i of d.interacoes || []) {
      if (!i.followup || i.followup_feito || i.followup > limite) continue;
      out.push({ chave: `followup:${i.id}`, origem: 'followup', grupo: grupoDe(i.followup), data: i.followup, i, m: marcaPorId.get(i.marca_id) || null, p: porId.get(i.parceria_id) || null, acao: 'followup' });
    }
    // Direitos de uso: vencidos (sem renovação), vencendo e sem prazo informado.
    for (const x of direitosComStatus(d, hoje)) {
      const base = { chave: `direito:${x.dr.id}`, origem: 'direito', dr: x.dr, p: x.p, status: x.status, acao: 'direito' };
      if (x.status === 'vencido') out.push({ ...base, grupo: 'atrasado', data: x.dr.fim });
      else if (x.status === 'vence_breve' && x.dr.fim <= limite) out.push({ ...base, grupo: grupoDe(x.dr.fim), data: x.dr.fim });
      else if (x.status === 'sem_prazo') out.push({ ...base, grupo: 'completar', falta: ['prazo do direito de uso'] });
    }
    // Cadastro incompleto: só parcerias em andamento (não finalizadas nem canceladas).
    for (const p of parcerias) {
      if (!ativa(p) || p.status === 'Finalizada') continue;
      const falta = [];
      if (!FORMATOS[p.formato]) falta.push('formato');
      if (temCache(p) && !(n0(p.cache_contratado) > 0)) falta.push('valor do cachê');
      if (temProduto(p) && p.valor_produto == null) falta.push('valor do produto');
      if (p.data_aproximada) falta.push('dia certo do fechamento');
      if (falta.length) out.push({ chave: `completar:${p.id}`, origem: 'completar', grupo: 'completar', falta, p, acao: 'abrir' });
    }
    const ordem = { atrasado: 0, hoje: 1, semana: 2, 'sem-data': 3, completar: 4 };
    return out.sort((a, b) => ordem[a.grupo] - ordem[b.grupo] || (a.data || '9').localeCompare(b.data || '9') || String(a.p ? a.p.marca : '').localeCompare(String(b.p ? b.p.marca : '')));
  }

  /* ---------- agenda: tudo que tem data, de todas as partes do sistema ---------- */
  // Cada evento: { data, tipo, feito, p?, c?, t?, g?, valor? }
  function agenda(d, inicio, fim) {
    const parcerias = d.parcerias || [], conteudos = d.conteudos || [], tarefas = d.tarefas || [], pagamentos = d.pagamentos || [];
    const idx = indexarPagamentos(pagamentos);
    const porId = new Map(parcerias.map((p) => [p.id, p]));
    const iv = { inicio, fim };
    const ev = [];
    const add = (data, o) => { if (dentro(data, iv)) ev.push({ data, ...o }); };
    for (const p of parcerias) {
      if (!ativa(p)) continue;
      add(p.data_fechamento, { tipo: 'contrato', feito: true, p });
      if (temProduto(p)) {
        if (produtoChegou(p)) add(p.produto_efetiva, { tipo: 'produto', feito: true, p });
        else add(p.produto_prevista, { tipo: 'produto', feito: false, p });
      }
      if (p.entrega_efetiva) add(p.entrega_efetiva, { tipo: 'entrega', feito: true, p });
      else if (!entregue(p)) add(p.entrega_prevista, { tipo: 'entrega', feito: false, p });
      const saldo = saldoDe(p, idx);
      if (saldo > 0) add(p.pagamento_previsto, { tipo: 'pagamento', feito: false, p, valor: saldo });
    }
    for (const g of pagamentos) {
      const p = porId.get(g.parceria_id); if (!p) continue;
      add(dataPagamento(g, p), { tipo: 'pagamento', feito: true, p, g, valor: n0(g.valor) });
    }
    for (const c of conteudos) {
      const p = porId.get(c.parceria_id); if (!p || !ativa(p)) continue;
      const i = ordemEtapa(c.etapa);
      add(c.gravacao_prevista, { tipo: 'gravacao', feito: i > ordemEtapa('gravacao'), p, c });
      add(c.entrega_prevista, { tipo: 'entrega-conteudo', feito: i >= ordemEtapa('aprovado'), p, c });
      if (c.postado_em) add(c.postado_em, { tipo: 'postagem', feito: true, p, c });
      else add(c.postagem_prevista, { tipo: 'postagem', feito: false, p, c });
    }
    for (const t of tarefas) add(t.data, { tipo: 'tarefa', feito: !!t.feita, t, p: porId.get(t.parceria_id) || null });
    const marcaPorId = new Map((d.marcas || []).map((m) => [m.id, m]));
    for (const i of d.interacoes || []) add(i.followup, { tipo: 'followup', feito: !!i.followup_feito, i, m: marcaPorId.get(i.marca_id) || null, p: porId.get(i.parceria_id) || null });
    for (const x of direitosComStatus(d, hojeISO())) add(x.dr.fim, { tipo: 'direito', feito: ['renovado', 'encerrado'].includes(x.status), dr: x.dr, p: x.p });
    const ordemTipo = ['tarefa', 'followup', 'gravacao', 'entrega-conteudo', 'entrega', 'postagem', 'produto', 'pagamento', 'direito', 'contrato'];
    return ev.sort((a, b) => a.data.localeCompare(b.data) || ordemTipo.indexOf(a.tipo) - ordemTipo.indexOf(b.tipo)
      || String((a.t && a.t.hora) || '').localeCompare(String((b.t && b.t.hora) || '')));
  }

  /* ---------- produção: conteúdos por etapa ---------- */
  function producaoPorEtapa(d) {
    const parcerias = d.parcerias || [], conteudos = d.conteudos || [];
    const porId = new Map(parcerias.map((p) => [p.id, p]));
    const ativos = conteudos.filter((c) => { const p = porId.get(c.parceria_id); return p && ativa(p); });
    const etapas = ETAPAS.map(([k, nome]) => ({ etapa: k, nome, itens: ativos.filter((c) => c.etapa === k) }));
    const comConteudo = new Set(conteudos.map((c) => c.parceria_id));
    // Parcerias em andamento que têm entregas combinadas mas ainda não foram detalhadas em conteúdos.
    const semDetalhar = parcerias.filter((p) => ativa(p) && !entregue(p) && !comConteudo.has(p.id)
      && n0(p.qtd_videos) + n0(p.qtd_stories) + n0(p.qtd_fotos) > 0);
    return { etapas, semDetalhar };
  }

  /* ---------- ações de um toque: devolvem a parceria (e listas) já atualizadas ---------- */
  // O status só anda para a frente e nunca mexe em parceria cancelada ou finalizada.
  const posStatus = (st) => STATUS.indexOf(st);
  const avancarStatus = (atual, novo) => (atual === 'Cancelada' || atual === 'Finalizada' || posStatus(novo) <= posStatus(atual) ? atual : novo);
  function acaoProdutoChegou(p, hoje = hojeISO()) {
    return { ...p, produto_recebido: true, produto_efetiva: p.produto_efetiva || hoje,
      status: ['Fechada', 'Aguardando produto'].includes(p.status) ? 'Produto recebido' : p.status };
  }
  function acaoEntregue(p, pags, hoje = hojeISO()) {
    const falta = ativa(p) && temCache(p) ? Math.max(0, n0(p.cache_contratado) - pags.reduce((s, g) => s + n0(g.valor), 0)) : 0;
    const novo = falta > 0.004 ? 'Aguardando pagamento' : temProduto(p) && !produtoChegou(p) ? 'Entregue' : 'Finalizada';
    return { ...p, entrega_efetiva: p.entrega_efetiva || hoje, status: avancarStatus(p.status, novo) };
  }
  function acaoRecebi(p, pags, valor, hoje = hojeISO()) {
    const novos = [...pags, { parceria_id: p.id, valor: r2(valor), data: hoje, observacao: null }];
    const falta = Math.max(0, n0(p.cache_contratado) - novos.reduce((s, g) => s + n0(g.valor), 0));
    const status = falta < 0.005 && p.status === 'Aguardando pagamento' ? 'Finalizada' : p.status;
    return { p: { ...p, status }, pags: novos };
  }
  // Status da parceria acompanhando os conteúdos (só para a frente, só nas etapas de produção).
  function statusPelosConteudos(p, conts) {
    if (!conts.length || !['Fechada', 'Aguardando produto', 'Produto recebido', 'Em produção'].includes(p.status)) return p.status;
    const pos = conts.map((c) => ordemEtapa(c.etapa));
    if (pos.every((i) => i >= ordemEtapa('aprovacao')) && pos.some((i) => i < ordemEtapa('aprovado') || conts.some((c) => c.etapa === 'ajustes')))
      return avancarStatus(p.status, 'Aguardando aprovação');
    if (pos.some((i) => i >= ordemEtapa('gravacao'))) return avancarStatus(p.status, 'Em produção');
    return p.status;
  }
  function acaoAvancarConteudo(p, conts, idConteudo, hoje = hojeISO()) {
    const novos = conts.map((c) => {
      if (c.id !== idConteudo) return c;
      const etapa = proximaEtapa(c); if (!etapa) return c;
      return { ...c, etapa, postado_em: etapa === 'postado' ? (c.postado_em || hoje) : c.postado_em };
    });
    return { p: { ...p, status: statusPelosConteudos(p, novos) }, conts: novos };
  }
  // "Detalhar entregas": cria um item para cada vídeo/story/foto combinado (sem inventar datas).
  function conteudosDaQuantidade(p) {
    const out = []; let ordem = 1;
    for (const [tipo, campo] of [['video', 'qtd_videos'], ['story', 'qtd_stories'], ['foto', 'qtd_fotos']])
      for (let i = 0; i < Math.min(50, n0(p[campo])); i++) out.push({ tipo, etapa: 'a_fazer', ordem: ordem++, entrega_prevista: p.entrega_prevista || null });
    return out;
  }

  // Mudar o conteúdo para qualquer etapa (funil). Postado ganha a data de hoje; saindo de postado, a data some.
  function acaoMudarEtapa(p, conts, idConteudo, etapa, hoje = hojeISO()) {
    if (!NOME_ETAPA[etapa]) return { p, conts };
    const novos = conts.map((c) => (c.id !== idConteudo ? c
      : { ...c, etapa, postado_em: etapa === 'postado' ? (c.postado_em || hoje) : null }));
    return { p: { ...p, status: statusPelosConteudos(p, novos) }, conts: novos };
  }

  /* ---------- calendário editorial: postagens (previstas e feitas) ---------- */
  function editorial(d, inicio, fim) {
    const porId = new Map((d.parcerias || []).map((p) => [p.id, p]));
    const iv = { inicio, fim };
    return (d.conteudos || []).map((c) => {
      const p = porId.get(c.parceria_id);
      const data = c.postado_em || c.postagem_prevista;
      return p && ativa(p) && dentro(data, iv) ? { data, hora: c.postagem_hora ? String(c.postagem_hora).slice(0, 5) : null, postado: c.etapa === 'postado' || !!c.postado_em, c, p } : null;
    }).filter(Boolean).sort((a, b) => a.data.localeCompare(b.data) || String(a.hora || '99').localeCompare(String(b.hora || '99')));
  }

  /* ---------- finanças ---------- */
  // Tudo que é "a receber" em dinheiro é dividido sem sobra: atrasado + por mês previsto + sem data = cachês pendentes.
  function financas(d, periodo, hoje = hojeISO(), mesesPrevisao = 6) {
    const parcerias = d.parcerias || [], pagamentos = d.pagamentos || [];
    const idx = indexarPagamentos(pagamentos);
    const r = resumo(parcerias, pagamentos, periodo);
    const comSaldo = parcerias.filter((p) => saldoDe(p, idx) > 0);
    const item = (p) => ({ p, valor: saldoDe(p, idx) });
    const atrasados = comSaldo.filter((p) => p.pagamento_previsto && p.pagamento_previsto < hoje).map(item);
    const semData = comSaldo.filter((p) => !p.pagamento_previsto).map(item);
    const futuros = comSaldo.filter((p) => p.pagamento_previsto && p.pagamento_previsto >= hoje).map(item);
    const meses = []; let [a, m] = hoje.slice(0, 7).split('-').map(Number);
    for (let i = 0; i < mesesPrevisao; i++) { const ym = `${a}-${pad(m)}`; meses.push({ mes: ym, rotulo: rotuloMes(ym), itens: futuros.filter((x) => x.p.pagamento_previsto.slice(0, 7) === ym) }); m++; if (m > 12) { m = 1; a++; } }
    const ultimo = meses[meses.length - 1].mes;
    const depois = futuros.filter((x) => x.p.pagamento_previsto.slice(0, 7) > ultimo);
    const soma = (l) => r2(l.reduce((s, x) => s + x.valor, 0));
    const previsao = {
      atrasado: { itens: atrasados, total: soma(atrasados) },
      meses: meses.map((x) => ({ ...x, total: soma(x.itens) })),
      depois: { itens: depois, total: soma(depois) },
      semData: { itens: semData, total: soma(semData) },
    };
    previsao.total = r2(previsao.atrasado.total + previsao.meses.reduce((s, x) => s + x.total, 0) + previsao.depois.total + previsao.semData.total);

    // Por marca e por plataforma, no período: contratos pela data de fechamento, dinheiro pela data de entrada, permuta pela chegada.
    function agrupar(chave, rotulo) {
      const g = new Map();
      const pega = (p) => { const k = chave(p); if (!g.has(k)) g.set(k, { nome: rotulo(p), contratado: 0, recebido: 0, aReceber: 0, permuta: 0, parcerias: 0 }); return g.get(k); };
      for (const p of r.listas.comCache) { const e = pega(p); e.contratado += contratado(p); e.aReceber += saldoDe(p, idx); }
      for (const p of r.listas.doPeriodo) pega(p).parcerias++;
      for (const g2 of r.listas.recebimentos) if (g2.p) pega(g2.p).recebido += n0(g2.valor);
      for (const p of r.listas.permutasRecebidas) pega(p).permuta += n0(p.valor_produto);
      return [...g.values()].map((e) => ({ ...e, contratado: r2(e.contratado), recebido: r2(e.recebido), aReceber: r2(e.aReceber), permuta: r2(e.permuta) }))
        .filter((e) => e.contratado || e.recebido || e.aReceber || e.permuta || e.parcerias)
        .sort((x, y) => y.recebido - x.recebido || y.contratado - x.contratado || x.nome.localeCompare(y.nome));
    }
    const porMarca = agrupar((p) => chaveMarca(p.marca), (p) => String(p.marca).trim());
    const porPlataforma = agrupar((p) => (p.plataforma || 'Não informada').trim().toUpperCase(), (p) => p.plataforma || 'Não informada');

    // Extrato: cada recebimento do período, do mais novo ao mais antigo, agrupado por mês.
    const extrato = [...r.listas.recebimentos].sort((x, y) => String(y.dataConta).localeCompare(String(x.dataConta)));
    const extratoPorMes = [];
    for (const g2 of extrato) {
      const ym = String(g2.dataConta).slice(0, 7);
      let grupo = extratoPorMes[extratoPorMes.length - 1];
      if (!grupo || grupo.mes !== ym) { grupo = { mes: ym, rotulo: rotuloMes(ym), itens: [], total: 0 }; extratoPorMes.push(grupo); }
      grupo.itens.push(g2); grupo.total = r2(grupo.total + n0(g2.valor));
    }
    return { resumo: r, previsao, porMarca, porPlataforma, extratoPorMes };
  }

  /* ---------- Fase 3: marcas (CRM), direitos de uso, notas fiscais e biblioteca ---------- */
  const ETAPAS_CRM = [['prospectar', 'Prospectar'], ['em_contato', 'Em contato'], ['negociando', 'Negociando'], ['proposta', 'Proposta enviada'],
    ['parceira', 'Parceira'], ['sem_retorno', 'Sem retorno'], ['pausada', 'Pausada']];
  const NOME_ETAPA_CRM = Object.fromEntries(ETAPAS_CRM);
  const TIPOS_INTERACAO = { mensagem: 'Mensagem', email: 'E-mail', ligacao: 'Ligação', reuniao: 'Reunião', proposta: 'Proposta', outro: 'Outro' };
  const TIPOS_DIREITO = { anuncio: 'Anúncio / impulsionamento', whitelisting: 'Whitelisting (anúncio pelo seu perfil)', organico: 'Uso orgânico no perfil da marca', outro: 'Outro' };
  const TIPOS_BIBLIOTECA = { briefing: 'Briefing', roteiro: 'Roteiro', referencia: 'Referência', legenda: 'Legenda', contrato: 'Contrato', arquivo: 'Arquivo', outro: 'Outro' };
  const NOME_STATUS_DIREITO = { vencido: 'Vencido', vence_breve: 'Vence em breve', sem_prazo: 'Prazo não informado', ativo: 'Em vigor', futuro: 'Ainda vai começar', renovado: 'Renovado', encerrado: 'Encerrado' };
  const DIAS_AVISO_DIREITO = 30;

  // Parceria pertence à marca: pelo vínculo (marca_id) ou, sem vínculo, pelo nome.
  const daMarca = (m, p) => (p.marca_id ? p.marca_id === m.id : chaveMarca(p.marca) === chaveMarca(m.nome));
  function parceriasDaMarca(d, m) { return (d.parcerias || []).filter((p) => daMarca(m, p)); }

  function resumoMarcas(d, hoje = hojeISO()) {
    const idx = indexarPagamentos(d.pagamentos || []);
    const inter = d.interacoes || [];
    return (d.marcas || []).map((m) => {
      const ps = parceriasDaMarca(d, m);
      const validas = ps.filter(ativa);
      const conversas = inter.filter((i) => i.marca_id === m.id).sort((a, b) => String(b.data).localeCompare(String(a.data)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
      const pendentes = conversas.filter((i) => i.followup && !i.followup_feito).sort((a, b) => a.followup.localeCompare(b.followup));
      return {
        m, parcerias: ps, qtd: validas.length,
        recebido: r2(validas.reduce((s, p) => s + recebidoDe(p, idx), 0)),
        aReceber: r2(validas.reduce((s, p) => s + saldoDe(p, idx), 0)),
        ultima: validas.map((p) => p.data_fechamento).filter(Boolean).sort().pop() || null,
        conversas, ultimaConversa: conversas[0] || null,
        followup: pendentes[0] || null, followupAtrasado: !!(pendentes[0] && pendentes[0].followup < hoje),
      };
    }).sort((a, b) => a.m.nome.localeCompare(b.m.nome, 'pt-BR'));
  }

  // "Virar parceria": aproveita a negociação (última proposta com valor e o resumo da conversa).
  function modeloParceria(m, conversas, hoje = hojeISO()) {
    const prop = (conversas || []).find((i) => i.valor_proposto > 0);
    const ult = (conversas || [])[0];
    const obs = [prop && `Proposta de ${prop.data.split('-').reverse().join('/')}: ${prop.resumo}`, !prop && ult && `Última conversa: ${ult.resumo}`].filter(Boolean).join(' ');
    return { marca: m.nome, data_fechamento: hoje, status: 'Fechada', formato: prop ? 'paga' : null,
      cache_contratado: prop ? n0(prop.valor_proposto) : null, observacoes: obs || null };
  }

  function statusDireito(dr, todos, hoje = hojeISO()) {
    if ((todos || []).some((x) => x.renovacao_de === dr.id)) return 'renovado';
    if (dr.encerrado) return 'encerrado';
    if (!dr.fim) return 'sem_prazo';
    if (dr.fim < hoje) return 'vencido';
    if (dr.inicio && dr.inicio > hoje) return 'futuro';
    if (dr.fim <= addDias(hoje, DIAS_AVISO_DIREITO)) return 'vence_breve';
    return 'ativo';
  }
  // Direitos de parcerias não canceladas, com a situação calculada.
  function direitosComStatus(d, hoje = hojeISO()) {
    const porId = new Map((d.parcerias || []).map((p) => [p.id, p]));
    const todos = d.direitos_uso || [];
    return todos.map((dr) => ({ dr, p: porId.get(dr.parceria_id) })).filter((x) => x.p && ativa(x.p))
      .map((x) => ({ ...x, status: statusDireito(x.dr, todos, hoje) }));
  }
  // Renovar: começa no dia seguinte ao fim do anterior; o novo prazo você informa (nunca é inventado).
  function modeloRenovacao(dr) {
    return { parceria_id: dr.parceria_id, conteudo_id: dr.conteudo_id || null, tipo: dr.tipo, descricao: dr.descricao || null,
      inicio: dr.fim ? addDias(dr.fim, 1) : null, fim: null, valor: null, renovacao_de: dr.id, encerrado: false };
  }

  // Notas fiscais: não mexem em nenhum número de faturamento. Só mostram o que ainda está sem nota.
  function campanhasSemNota(d) {
    const idx = indexarPagamentos(d.pagamentos || []);
    const comNota = new Set((d.notas_fiscais || []).map((n) => n.parceria_id));
    const ultima = new Map();
    for (const g of d.pagamentos || []) { const p = (d.parcerias || []).find((x) => x.id === g.parceria_id); const dt = p ? dataPagamento(g, p) : g.data; if (dt && (!ultima.has(g.parceria_id) || dt > ultima.get(g.parceria_id))) ultima.set(g.parceria_id, dt); }
    return (d.parcerias || []).filter((p) => ativa(p) && !comNota.has(p.id) && recebidoDe(p, idx) > 0)
      .map((p) => ({ p, recebido: recebidoDe(p, idx), ultimaEntrada: ultima.get(p.id) || null }))
      .sort((a, b) => String(b.ultimaEntrada || '').localeCompare(String(a.ultimaEntrada || '')));
  }
  function notasDoPeriodo(d, periodo) {
    const iv = intervalo(periodo); const porId = new Map((d.parcerias || []).map((p) => [p.id, p]));
    return (d.notas_fiscais || []).filter((n) => dentro(n.data_emissao, iv)).map((n) => ({ n, p: porId.get(n.parceria_id) || null }))
      .sort((a, b) => String(b.n.data_emissao).localeCompare(String(a.n.data_emissao)));
  }
  // Busca da biblioteca: título, texto, nome do arquivo, marca e parceria (sem acento e sem maiúscula).
  function buscarBiblioteca(d, termo, tipo = 'todos') {
    const k = chaveMarca(termo);
    const marcas = new Map((d.marcas || []).map((m) => [m.id, m]));
    const parcs = new Map((d.parcerias || []).map((p) => [p.id, p]));
    return (d.biblioteca || []).map((b) => ({ b, m: marcas.get(b.marca_id) || null, p: parcs.get(b.parceria_id) || null }))
      .filter((x) => (tipo === 'todos' || x.b.tipo === tipo)
        && (!k || chaveMarca([x.b.titulo, x.b.texto, x.b.arquivo_nome, x.b.link, x.m && x.m.nome, x.p && x.p.marca].filter(Boolean).join(' ')).includes(k)))
      .sort((a, b) => String(b.b.updated_at || b.b.created_at || '').localeCompare(String(a.b.updated_at || a.b.created_at || '')));
  }

  /* ---------- Fase 4: metas, rentabilidade e relatórios ----------
     Tudo com datas reais. Nada estimado:
     - Faturamento: dinheiro que entrou no mês (data do recebimento).
     - Contrato: data de fechamento. Marca nova: a 1ª parceria (não cancelada) daquela marca.
     - Vídeo produzido: parceria entregue com data de entrega real no mês. Conta os vídeos cadastrados
       na parceria (conteúdos); se ela não tiver conteúdos, a quantidade de vídeos do contrato.
     - Vídeo publicado: conteúdo do tipo vídeo com data de postagem no mês.
     - Proposta: conversa do tipo "Proposta" registrada na marca.
     - Parceria paga: cachê todo recebido, contada no mês do último recebimento.
     Parcerias canceladas ficam fora das contagens e da rentabilidade. O faturamento segue a mesma regra
     do Início e de Finanças: todo dinheiro que de fato entrou no mês. Permuta nunca conta como faturamento. */
  const TIPOS_META = [
    ['faturamento', 'Faturamento recebido', 'dinheiro', 'Dinheiro que entrou no mês. Permuta não conta.'],
    ['contratos', 'Contratos fechados', 'qtd', 'Parcerias fechadas no mês (pela data de fechamento).'],
    ['novas_marcas', 'Marcas novas', 'qtd', 'Marcas com a primeira parceria fechada no mês.'],
    ['videos_produzidos', 'Vídeos produzidos', 'qtd', 'Vídeos de parcerias entregues no mês (pela data real de entrega).'],
    ['videos_publicados', 'Vídeos publicados', 'qtd', 'Vídeos com data de postagem no mês (funil de produção).'],
    ['propostas', 'Propostas enviadas', 'qtd', 'Conversas do tipo "Proposta" registradas nas marcas.'],
    ['parcerias_pagas', 'Parcerias pagas', 'qtd', 'Parcerias com o cachê todo recebido, no mês do último recebimento.'],
  ];
  const NOME_META = Object.fromEntries(TIPOS_META.map(([k, n]) => [k, n]));
  const mesDe = (iso) => (iso ? String(iso).slice(0, 7) : null);
  const mesSomar = (ym, n) => { let [a, m] = ym.split('-').map(Number); m += n; while (m < 1) { m += 12; a--; } while (m > 12) { m -= 12; a++; } return `${a}-${pad(m)}`; };
  const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

  function videosDaParceria(p, conteudos) {
    const v = (conteudos || []).filter((c) => c.parceria_id === p.id && c.tipo === 'video').length;
    return v || n0(p.qtd_videos);
  }
  // Data da 1ª parceria de cada marca (não cancelada).
  function primeiraDeCadaMarca(parcerias) {
    const m = new Map();
    for (const p of parcerias.filter(ativa)) {
      const k = chaveMarca(p.marca); if (!k || !p.data_fechamento) continue;
      const a = m.get(k);
      if (!a || p.data_fechamento < a.data_fechamento || (p.data_fechamento === a.data_fechamento && String(p.id) < String(a.id))) m.set(k, p);
    }
    return m;
  }
  function ultimoRecebimento(p, idx) {
    return (idx.get(p.id) || []).map((g) => dataPagamento(g, p)).filter(Boolean).sort().pop() || null;
  }

  // Resultado de cada tipo num mês (aaaa-mm), com a lista exata por trás do número.
  function resultadosDoMes(d, ym) {
    const parcerias = d.parcerias || [], pagamentos = d.pagamentos || [], conteudos = d.conteudos || [];
    const porId = new Map(parcerias.map((p) => [p.id, p]));
    const idx = indexarPagamentos(pagamentos);
    const ativas = parcerias.filter(ativa);
    const recebimentos = pagamentos.map((g) => ({ g, p: porId.get(g.parceria_id) }))
      .filter((x) => mesDe(dataPagamento(x.g, x.p)) === ym); // igual ao Início: todo dinheiro que entrou no mês
    const contratos = ativas.filter((p) => mesDe(p.data_fechamento) === ym);
    const novas = [...primeiraDeCadaMarca(parcerias).values()].filter((p) => mesDe(p.data_fechamento) === ym);
    const entregues = ativas.filter((p) => entregue(p) && mesDe(p.entrega_efetiva) === ym)
      .map((p) => ({ p, qtd: videosDaParceria(p, conteudos) })).filter((x) => x.qtd > 0);
    const publicados = conteudos.filter((c) => c.tipo === 'video' && mesDe(c.postado_em) === ym)
      .map((c) => ({ c, p: porId.get(c.parceria_id) })).filter((x) => x.p && ativa(x.p));
    const propostas = (d.interacoes || []).filter((i) => i.tipo === 'proposta' && mesDe(i.data) === ym);
    const pagas = ativas.filter((p) => contratado(p) > 0 && saldoDe(p, idx) === 0 && mesDe(ultimoRecebimento(p, idx)) === ym);
    return {
      faturamento: { valor: r2(recebimentos.reduce((s, x) => s + n0(x.g.valor), 0)), itens: recebimentos },
      contratos: { valor: contratos.length, itens: contratos },
      novas_marcas: { valor: novas.length, itens: novas },
      videos_produzidos: { valor: entregues.reduce((s, x) => s + x.qtd, 0), itens: entregues },
      videos_publicados: { valor: publicados.length, itens: publicados },
      propostas: { valor: propostas.length, itens: propostas },
      parcerias_pagas: { valor: pagas.length, itens: pagas },
    };
  }
  const metaDe = (d, ym, tipo) => {
    const m = (d.metas || []).find((x) => mesDe(x.mes) === ym && x.tipo === tipo);
    return m && m.valor != null ? Number(m.valor) : null;
  };
  // Painel de metas de um mês: meta, resultado, %, quanto falta e o mês anterior.
  function metasDoMes(d, ym) {
    const r = resultadosDoMes(d, ym), ant = resultadosDoMes(d, mesSomar(ym, -1));
    return TIPOS_META.map(([tipo, nome, formato, ajuda]) => {
      const meta = metaDe(d, ym, tipo), resultado = r[tipo].valor;
      return { tipo, nome, formato, ajuda, meta, resultado, itens: r[tipo].itens,
        pct: meta ? Math.round((resultado / meta) * 100) : null,
        falta: meta != null ? r2(Math.max(0, meta - resultado)) : null,
        anterior: ant[tipo].valor, metaAnterior: metaDe(d, mesSomar(ym, -1), tipo) };
    });
  }
  function evolucaoMeta(d, tipo, ym, n = 6) {
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const m = mesSomar(ym, -i);
      out.push({ mes: m, rotulo: rotuloMes(m), meta: metaDe(d, m, tipo), resultado: resultadosDoMes(d, m)[tipo].valor });
    }
    return out;
  }

  // Rentabilidade por marca (parcerias fechadas no período; canceladas fora).
  function rentabilidadePorMarca(d, periodo) {
    const iv = intervalo(periodo);
    const idx = indexarPagamentos(d.pagamentos || []);
    const conteudos = d.conteudos || [];
    const marcas = new Map((d.marcas || []).map((m) => [m.id, m]));
    const g = new Map();
    for (const p of (d.parcerias || []).filter((x) => ativa(x) && dentro(x.data_fechamento, iv))) {
      const k = chaveMarca(p.marca); if (!k) continue;
      if (!g.has(k)) g.set(k, { nome: (marcas.get(p.marca_id) || {}).nome || String(p.marca).trim(), marca_id: p.marca_id || null, parcerias: [] });
      g.get(k).parcerias.push(p);
    }
    return [...g.values()].map((x) => {
      const l = x.parcerias;
      const pagas = l.filter((p) => contratado(p) > 0);
      const contratadoT = r2(l.reduce((s, p) => s + contratado(p), 0));
      const videosPagas = pagas.reduce((s, p) => s + videosDaParceria(p, conteudos), 0);
      const tempos = l.filter((p) => p.entrega_efetiva && contratado(p) > 0 && saldoDe(p, idx) === 0)
        .map((p) => Math.max(0, diasEntre(p.entrega_efetiva, ultimoRecebimento(p, idx))));
      return {
        nome: x.nome, marca_id: x.marca_id, parcerias: l,
        campanhas: l.length,
        videos: l.filter(entregue).reduce((s, p) => s + videosDaParceria(p, conteudos), 0),
        contratado: contratadoT,
        recebido: r2(l.reduce((s, p) => s + recebidoDe(p, idx), 0)),
        permutas: r2(l.filter(produtoChegou).reduce((s, p) => s + n0(p.valor_produto), 0)),
        ticketMedio: pagas.length ? r2(contratadoT / pagas.length) : null,
        ticketVideo: videosPagas ? r2(contratadoT / videosPagas) : null,
        pendente: r2(l.reduce((s, p) => s + saldoDe(p, idx), 0)),
        recorrente: l.length > 1,
        tempoMedio: tempos.length ? Math.round(tempos.reduce((s, t) => s + t, 0) / tempos.length) : null,
        qtdTempos: tempos.length,
      };
    });
  }

  // Relatórios novos do período.
  function relatoriosFase4(d, periodo, hoje = hojeISO()) {
    const iv = intervalo(periodo);
    const parcerias = d.parcerias || [], conteudos = d.conteudos || [];
    const idx = indexarPagamentos(d.pagamentos || []);
    const ativas = parcerias.filter(ativa);
    const doPeriodo = ativas.filter((p) => dentro(p.data_fechamento, iv));
    // Meses: do primeiro ao último mês com algum dado dentro do período.
    const datas = [...doPeriodo.map((p) => p.data_fechamento), ...ativas.map((p) => p.entrega_efetiva),
      ...conteudos.map((c) => c.postado_em)].filter((x) => dentro(x, iv)).sort();
    const meses = [];
    if (datas.length) for (let m = mesDe(datas[0]); m <= mesDe(datas[datas.length - 1]); m = mesSomar(m, 1)) meses.push(m);
    const primeira = primeiraDeCadaMarca(parcerias);
    const mensal = meses.map((ym) => {
      const r = resultadosDoMes(d, ym);
      const marcasMes = new Map();
      for (const p of ativas.filter((x) => mesDe(x.data_fechamento) === ym)) marcasMes.set(chaveMarca(p.marca), p);
      const recorrentes = [...marcasMes.keys()].filter((k) => primeira.get(k) && mesDe(primeira.get(k).data_fechamento) < ym);
      return { mes: ym, rotulo: rotuloMes(ym), produzidos: r.videos_produzidos.valor, publicados: r.videos_publicados.valor,
        marcasNovas: r.novas_marcas.valor, marcasRecorrentes: recorrentes.length, contratos: r.contratos.valor };
    });
    // Ticket médio por vídeo (parcerias com cachê fechadas no período).
    const pagas = doPeriodo.filter((p) => contratado(p) > 0);
    const vids = pagas.reduce((s, p) => s + videosDaParceria(p, conteudos), 0);
    const ticketVideo = vids ? r2(pagas.reduce((s, p) => s + contratado(p), 0) / vids) : null;
    // Conversão de propostas: marca com proposta no período que fechou parceria depois (ou no mesmo dia).
    const props = (d.interacoes || []).filter((i) => i.tipo === 'proposta' && dentro(i.data, iv));
    const porMarca = new Map();
    for (const i of props) if (!porMarca.has(i.marca_id) || i.data < porMarca.get(i.marca_id).data) porMarca.set(i.marca_id, i);
    const marcasCad = new Map((d.marcas || []).map((m) => [m.id, m]));
    const conversao = [...porMarca.values()].map((i) => {
      const m = marcasCad.get(i.marca_id);
      const fechou = ativas.filter((p) => (p.marca_id === i.marca_id || (m && chaveMarca(p.marca) === chaveMarca(m.nome))) && p.data_fechamento >= i.data)
        .sort((a, b) => a.data_fechamento.localeCompare(b.data_fechamento))[0] || null;
      return { i, m, fechou };
    });
    // Prazo de entrega (parcerias do período com data prevista).
    const comPrazo = doPeriodo.filter((p) => p.entrega_prevista);
    const noPrazo = comPrazo.filter((p) => p.entrega_efetiva && p.entrega_efetiva <= p.entrega_prevista);
    const entreguesAtrasadas = comPrazo.filter((p) => p.entrega_efetiva && p.entrega_efetiva > p.entrega_prevista)
      .map((p) => ({ p, dias: diasEntre(p.entrega_prevista, p.entrega_efetiva) }));
    const emAtraso = comPrazo.filter((p) => !entregue(p) && p.entrega_prevista < hoje).map((p) => ({ p, dias: diasEntre(p.entrega_prevista, hoje) }));
    const semDataReal = comPrazo.filter((p) => entregue(p) && !p.entrega_efetiva);
    // Desempenho por plataforma.
    const plat = new Map();
    for (const p of doPeriodo) {
      const nome = (p.plataforma || '').trim() || 'Não informada'; const k = nome.toUpperCase();
      const e = plat.get(k) || { nome, parcerias: [], contratado: 0, recebido: 0, permutas: 0 };
      e.parcerias.push(p); e.contratado += contratado(p); e.recebido += recebidoDe(p, idx);
      if (produtoChegou(p)) e.permutas += n0(p.valor_produto);
      plat.set(k, e);
    }
    const plataformas = [...plat.values()].map((e) => {
      const pg = e.parcerias.filter((p) => contratado(p) > 0);
      return { ...e, campanhas: e.parcerias.length, contratado: r2(e.contratado), recebido: r2(e.recebido), permutas: r2(e.permutas),
        ticketMedio: pg.length ? r2(e.contratado / pg.length) : null };
    }).sort((a, b) => b.recebido - a.recebido || b.campanhas - a.campanhas);
    return { mensal, ticketVideo, qtdVideosPagos: vids, conversao, convertidas: conversao.filter((x) => x.fechou).length,
      prazo: { comPrazo: comPrazo.length, noPrazo, entreguesAtrasadas, emAtraso, semDataReal }, plataformas };
  }

  return { TIPOS_META, NOME_META, mesSomar, resultadosDoMes, metasDoMes, evolucaoMeta, rentabilidadePorMarca, relatoriosFase4,
    ETAPAS_CRM, NOME_ETAPA_CRM, TIPOS_INTERACAO, TIPOS_DIREITO, TIPOS_BIBLIOTECA, NOME_STATUS_DIREITO, DIAS_AVISO_DIREITO,
    parceriasDaMarca, resumoMarcas, modeloParceria, statusDireito, direitosComStatus, modeloRenovacao, campanhasSemNota, notasDoPeriodo, buscarBiblioteca,
    acaoMudarEtapa, editorial, financas, acaoProdutoChegou, acaoEntregue, acaoRecebi, acaoAvancarConteudo, statusPelosConteudos, conteudosDaQuantidade,
    ETAPAS, NOME_ETAPA, TIPOS_CONTEUDO, ordemEtapa, conteudoPronto, proximaEtapa, marcoConteudo, rotuloConteudo,
    pendencias, agenda, producaoPorEtapa, addDias, dataPagamento, dataPermuta,
    STATUS, STATUS_ENTREGUE, FORMATOS, intervalo, rotuloPeriodo, dentro, ativa, temCache, temProduto,
    entregue, produtoChegou, contratado, indexarPagamentos, recebidoDe, saldoDe, resumo, relatorios, alertas,
    hojeISO, chaveMarca, rotuloMes, r2 };
});
