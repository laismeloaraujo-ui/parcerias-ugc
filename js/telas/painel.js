/* Tela Painel. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { esc, brl, dataBR, htmlPeriodo } = UI;

  /* ---------- PAINEL ---------- */
  function telaPainel() {
    const r = C.resumo(UI.dados.parcerias, UI.dados.pagamentos, UI.prefs.periodo);
    const f = r.financeiro, pr = r.producao;
    const al = C.alertas(UI.dados.parcerias, UI.dados.pagamentos);
    const semDados = !UI.dados.parcerias.length;
    return `
      <div class="cabecalho-secao">
        <div><h2>Painel</h2><p class="dica">${esc(C.rotuloPeriodo(UI.prefs.periodo))}</p></div>
        ${htmlPeriodo()}
      </div>
      ${semDados ? `<div class="caixa-info"><h3>Nenhuma parceria ainda</h3><p>Para trazer os dados da sua planilha, vá em <b>Ajustes → Restaurar backup</b> e escolha o arquivo <b>importacao-planilha.json</b>. Ou toque em <b>ADICIONAR PARCERIA</b>.</p></div>` : ''}
      <div class="grade-kpi">
        <div class="kpi destaque"><div class="rot">Total movimentado</div><div class="val num">${brl(f.totalMovimentado)}</div><div class="det">dinheiro + permutas recebidas</div></div>
        <div class="kpi"><div class="rot"><span class="ponto" style="background:var(--serie-cache)"></span>Recebido em dinheiro</div><div class="val num">${brl(f.recebidoDinheiro)}</div><div class="det">é o seu faturamento</div></div>
        <div class="kpi azul"><div class="rot"><span class="ponto" style="background:var(--serie-permuta)"></span>Recebido em permutas</div><div class="val num">${brl(f.recebidoPermuta)}</div><div class="det">produtos que chegaram · não é faturamento</div></div>
        <div class="kpi manteiga"><div class="rot">A receber</div><div class="val num">${brl(f.aReceber)}</div><div class="det">${brl(f.cachesPendentes)} em cachês + ${brl(f.permutaPendente)} em produtos</div></div>
        <div class="kpi"><div class="rot">Cachês fechados</div><div class="val num">${brl(f.cachesFechados)}</div><div class="det">${f.qtdCachesFechados} parcerias com cachê</div></div>
        <div class="kpi"><div class="rot">Cachês pendentes</div><div class="val num">${brl(f.cachesPendentes)}</div><div class="det">${f.qtdCachesPendentes} ainda não pagas (ou pagas em parte)</div></div>
      </div>
      <h3 class="secao-titulo">Produção</h3>
      <div class="grade-prod">
        ${[['Parcerias', pr.parcerias], ['Marcas', pr.marcas], ['Vídeos', pr.videos], ['Stories', pr.stories], ['Fotos', pr.fotos], ['Entregas pendentes', pr.entregasPendentes], ['Entregas feitas', pr.entregasFinalizadas]]
          .map(([t, v]) => `<div class="kpi"><div class="rot">${t}</div><div class="val num">${v}</div></div>`).join('')}
      </div>
      <h3 class="secao-titulo">Atenção</h3>
      <div class="lista-alertas">${al.length ? al.map(htmlAlerta).join('') : '<div class="vazio">Nada atrasado nem vencendo nos próximos 7 dias.</div>'}</div>
      <p class="dica" style="font-size:12px;color:var(--tinta-3);margin-top:20px">Como o período é contado: contratos e produção pela data de fechamento; dinheiro pela data do recebimento; permuta pela data em que o produto chegou. Os alertas olham todas as parcerias, de qualquer período.</p>`;
  }
  function htmlAlerta(a) {
    const nomes = { entrega: 'Entrega', pagamento: 'Pagamento', produto: 'Chegada do produto' };
    let det;
    if (a.nivel === 'atrasado') det = `${nomes[a.tipo]} atrasado desde ${dataBR(a.data)}`;
    else if (a.nivel === 'proximo') det = `${nomes[a.tipo]} previsto para ${dataBR(a.data)}`;
    else det = 'Entregue, mas sem data prevista de pagamento';
    if (a.valor) det += ` · ${brl(a.valor)}`;
    const ic = a.nivel === 'atrasado' ? '!' : a.nivel === 'proximo' ? '◷' : '?';
    return `<button class="alerta ${a.nivel}" data-abrir="${a.p.id}"><span class="ic" aria-hidden="true">${ic}</span><span class="tx"><b>${esc(a.p.marca)}</b><span>${esc(det)}</span></span></button>`;
  }


  Object.assign(UI, { telaPainel });
})(window.UI);
