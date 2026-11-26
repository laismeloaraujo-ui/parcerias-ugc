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

    return {
      intervalo: iv,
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

  return { STATUS, STATUS_ENTREGUE, FORMATOS, intervalo, rotuloPeriodo, dentro, ativa, temCache, temProduto,
    entregue, produtoChegou, contratado, indexarPagamentos, recebidoDe, saldoDe, resumo, relatorios, alertas,
    hojeISO, chaveMarca, rotuloMes, r2 };
});
