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
    const n = mesmos.length > 1 ? ' ' + (mesmos.indexOf(c) + 1) : '';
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
    const ordemTipo = ['tarefa', 'gravacao', 'entrega-conteudo', 'entrega', 'postagem', 'produto', 'pagamento', 'contrato'];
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

  return { acaoProdutoChegou, acaoEntregue, acaoRecebi, acaoAvancarConteudo, statusPelosConteudos, conteudosDaQuantidade,
    ETAPAS, NOME_ETAPA, TIPOS_CONTEUDO, ordemEtapa, conteudoPronto, proximaEtapa, marcoConteudo, rotuloConteudo,
    pendencias, agenda, producaoPorEtapa, addDias, dataPagamento, dataPermuta,
    STATUS, STATUS_ENTREGUE, FORMATOS, intervalo, rotuloPeriodo, dentro, ativa, temCache, temProduto,
    entregue, produtoChegou, contratado, indexarPagamentos, recebidoDe, saldoDe, resumo, relatorios, alertas,
    hojeISO, chaveMarca, rotuloMes, r2 };
});
