/* Tela Relatórios. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { esc, brl, dataBR, htmlPeriodo, etqFormato, graficoBarras } = UI;

  /* ---------- RELATÓRIOS ---------- */
  function telaRelatorios() {
    const r = C.relatorios(UI.dados.parcerias, UI.dados.pagamentos, UI.prefs.periodo);
    const m = r.mensal;
    const contratado = UI.prefs.relModo === 'contratado';
    const sCache = { nome: contratado ? 'Cachês fechados' : 'Dinheiro recebido', cor: 'var(--serie-cache)', valores: m.map((x) => (contratado ? x.cacheContratado : x.dinheiroRecebido)) };
    const sPerm = { nome: contratado ? 'Permutas fechadas' : 'Permutas recebidas', cor: 'var(--serie-permuta)', valores: m.map((x) => (contratado ? x.permutaContratada : x.permutaRecebida)) };
    const cats = m.map((x) => x.rotulo);
    const maxPlat = Math.max(1, ...r.plataformas.map((x) => x.qtd));
    const maxMarca = Math.max(1, ...r.marcas.map((x) => x.total));
    const totFmt = r.porFormato.reduce((s, x) => s + x.qtd, 0) || 1;
    return `
      <div class="cabecalho-secao">
        <div><h2>Relatórios</h2><p class="dica">${esc(C.rotuloPeriodo(UI.prefs.periodo))}</p></div>
        ${htmlPeriodo()}
      </div>
      <div class="grade-rel">
        <section class="painel largo">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:start">
            <div><h3>Evolução mensal: cachês e permutas</h3><p class="dica">${contratado ? 'Pelo mês de fechamento da parceria.' : 'Pelo mês em que o dinheiro entrou / o produto chegou.'} Permuta não é faturamento.</p></div>
            <div class="alternar" role="group"><button data-rel="contratado" class="${contratado ? 'ativa' : ''}">Fechados</button><button data-rel="recebido" class="${!contratado ? 'ativa' : ''}">Recebidos</button></div>
          </div>
          <div class="legenda"><span><i class="ponto" style="background:var(--serie-cache)"></i>${sCache.nome}</span><span><i class="ponto" style="background:var(--serie-permuta)"></i>${sPerm.nome}</span></div>
          ${m.length ? graficoBarras(cats, [sCache, sPerm]) : '<div class="vazio">Sem dados no período.</div>'}
          <details style="margin-top:8px"><summary class="btn-texto">Ver em tabela</summary>
            <div class="tabela-wrap" style="margin-top:8px"><table class="mini-tabela"><thead><tr><th>Mês</th><th class="dir">Parcerias</th><th class="dir">Cachês fechados</th><th class="dir">Dinheiro recebido</th><th class="dir">Permutas fechadas</th><th class="dir">Permutas recebidas</th></tr></thead>
            <tbody>${m.map((x) => `<tr><td>${x.rotulo}</td><td class="dir num">${x.parcerias}</td><td class="dir num">${brl(x.cacheContratado)}</td><td class="dir num">${brl(x.dinheiroRecebido)}</td><td class="dir num">${brl(x.permutaContratada)}</td><td class="dir num">${brl(x.permutaRecebida)}</td></tr>`).join('')}</tbody></table></div>
          </details>
        </section>
        <section class="painel">
          <h3>Parcerias por mês</h3><p class="dica">Pelo mês de fechamento.</p>
          ${m.length ? graficoBarras(cats, [{ nome: 'Parcerias', cor: 'var(--vinho)', valores: m.map((x) => x.parcerias) }], { altura: 210, largura: 380, formato: (v) => String(Math.round(v)), formatoDica: (v) => `${v}` }) : '<div class="vazio">Sem UI.dados.</div>'}
        </section>
        <section class="painel">
          <h3>Pagas × permutas</h3><p class="dica">Quantidade e valores fechados no período.</p>
          <div style="display:flex;height:12px;border-radius:6px;overflow:hidden;gap:2px;margin:6px 0 12px">
            ${r.porFormato.filter((x) => x.qtd).map((x) => `<div title="${x.rotulo}: ${x.qtd}" style="flex:${x.qtd};background:${{ paga: 'var(--serie-cache)', permuta: 'var(--serie-permuta)', hibrida: '#C9A227' }[x.formato]}"></div>`).join('')}
          </div>
          <table class="mini-tabela"><thead><tr><th>Formato</th><th class="dir">Qtd.</th><th class="dir">%</th><th class="dir">Cachê</th><th class="dir">Produtos</th></tr></thead>
          <tbody>${r.porFormato.map((x) => `<tr><td>${etqFormato(x.formato)}</td><td class="dir num">${x.qtd}</td><td class="dir num">${Math.round((x.qtd / totFmt) * 100)}%</td><td class="dir num">${brl(x.cache)}</td><td class="dir num">${brl(x.produto)}</td></tr>`).join('')}
          ${r.semFormato ? `<tr><td>Sem formato</td><td class="dir num">${r.semFormato}</td><td colspan="3"></td></tr>` : ''}</tbody></table>
        </section>
        <section class="painel">
          <h3>Ticket médio das pagas</h3><p class="dica">Média do cachê nas parcerias pagas e híbridas.</p>
          <div class="numero-grande num">${brl(r.ticketMedio)}</div><p class="dica">${r.qtdPagas} parcerias com cachê</p>
          <h3 style="margin-top:16px">Entregas</h3>
          <div class="grade-prod" style="grid-template-columns:1fr 1fr;margin-top:8px">
            <div class="kpi"><div class="rot">Realizadas</div><div class="val num">${r.entregasRealizadas}</div></div>
            <div class="kpi"><div class="rot">Pendentes</div><div class="val num">${r.entregasPendentes}</div></div>
          </div>
        </section>
        <section class="painel">
          <h3>Ranking de plataformas</h3><p class="dica">Por número de parcerias.</p>
          <ol class="ranking">${r.plataformas.slice(0, 10).map((x, i) => `<li><span class="pos">${i + 1}</span><div><b>${esc(x.nome)}</b> <small>· ${brl(x.cache)} cachê · ${brl(x.produto)} produtos</small><div class="barra-h" style="width:${(x.qtd / maxPlat) * 100}%"></div></div><span class="num">${x.qtd}</span></li>`).join('') || '<li>Sem UI.dados.</li>'}</ol>
        </section>
        <section class="painel">
          <h3>Ranking de marcas</h3><p class="dica">Por valor total (cachê + produtos).</p>
          <ol class="ranking">${r.marcas.slice(0, 10).map((x, i) => `<li><span class="pos">${i + 1}</span><div><b>${esc(x.nome)}</b> <small>· ${x.qtd} parceria${x.qtd > 1 ? 's' : ''}</small><div class="barra-h vinho" style="width:${(x.total / maxMarca) * 100}%"></div></div><span class="num">${brl(x.total)}</span></li>`).join('') || '<li>Sem UI.dados.</li>'}</ol>
        </section>
        <section class="painel">
          <h3>Valores pendentes</h3><p class="dica">Cachês que ainda faltam receber · total ${brl(r.totalPendente)}</p>
          ${r.pendentesValor.length ? `<table class="mini-tabela"><thead><tr><th>Marca</th><th>Previsto</th><th class="dir">Falta</th></tr></thead><tbody>${r.pendentesValor.map((x) => `<tr data-abrir="${x.id}" style="cursor:pointer"><td>${esc(x.marca)}</td><td class="num">${dataBR(x.previsto)}</td><td class="dir num">${brl(x.saldo)}</td></tr>`).join('')}</tbody></table>` : '<div class="vazio">Nada pendente.</div>'}
        </section>
      </div>`;
  }


  Object.assign(UI, { telaRelatorios });
})(window.UI);
