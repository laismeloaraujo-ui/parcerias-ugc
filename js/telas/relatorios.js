/* Tela Relatórios. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $$, esc, brl, dataBR, htmlPeriodo, etqFormato, graficoBarras, salvarPrefs, ligarDicas } = UI;
  const qtd = (v) => String(Math.round(v));
  const pctDe = (a, b) => (b ? Math.round((a / b) * 100) : 0);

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
            ${r.porFormato.filter((x) => x.qtd).map((x) => `<div title="${x.rotulo}: ${x.qtd}" style="flex:${x.qtd};background:${{ paga: 'var(--serie-cache)', permuta: 'var(--serie-permuta)', hibrida: '#8A5A35' }[x.formato]}"></div>`).join('')}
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
        ${htmlFase4()}
      </div>`;
  }

  /* ---------- Fase 4: produção, marcas, propostas, prazos, plataformas e rentabilidade ---------- */
  const ORDENS = { recebido: 'Faturamento', campanhas: 'Campanhas', ticketMedio: 'Ticket médio' };
  function htmlFase4() {
    const per = UI.prefs.periodo;
    const f = C.relatoriosFase4(UI.dados, per, C.hojeISO());
    UI._rel4 = f;
    const m = f.mensal; const cats = m.map((x) => x.rotulo);
    const pz = f.prazo;
    const entreguesComData = pz.noPrazo.length + pz.entreguesAtrasadas.length;
    if (!ORDENS[UI.prefs.rtOrdem]) UI.prefs.rtOrdem = 'recebido';
    const ordem = UI.prefs.rtOrdem;
    const rent = C.rentabilidadePorMarca(UI.dados, per).sort((a, b) => (b[ordem] || 0) - (a[ordem] || 0) || b.recebido - a.recebido || a.nome.localeCompare(b.nome, 'pt-BR'));
    UI._rent = rent;
    const linhaRent = (x, i) => `<tr class="clicavel" data-rent="${i}">
        <td><b>${esc(x.nome)}</b>${x.recorrente ? ' <span class="etq st-final">recorrente</span>' : ''}</td>
        <td class="dir num">${x.campanhas}</td><td class="dir num">${x.videos}</td>
        <td class="dir num">${brl(x.contratado)}</td><td class="dir num"><b>${brl(x.recebido)}</b></td><td class="dir num">${brl(x.permutas)}</td>
        <td class="dir num">${x.ticketMedio != null ? brl(x.ticketMedio) : '—'}</td><td class="dir num">${x.ticketVideo != null ? brl(x.ticketVideo) : '—'}</td>
        <td class="dir num">${x.pendente ? brl(x.pendente) : '—'}</td><td class="dir num">${x.tempoMedio != null ? x.tempoMedio + ' dias' : '—'}</td></tr>`;
    // No celular: cartões em vez de tabela (sem rolar para o lado).
    const celular = window.innerWidth <= 760;
    const cartaoRent = (x, i) => `<button type="button" class="mc-card" data-rent="${i}">
        <span class="mc-topo"><b>${esc(x.nome)}</b>${x.recorrente ? '<span class="etq st-final">recorrente</span>' : ''}</span>
        <span class="rent-num"><span>Recebido<b class="num">${brl(x.recebido)}</b></span><span>Ticket médio<b class="num">${x.ticketMedio != null ? brl(x.ticketMedio) : '—'}</b></span><span>Por vídeo<b class="num">${x.ticketVideo != null ? brl(x.ticketVideo) : '—'}</b></span></span>
        <span class="mc-det">${x.campanhas} campanha${x.campanhas === 1 ? '' : 's'} · ${x.videos} vídeo${x.videos === 1 ? '' : 's'} · contratado ${brl(x.contratado)}${x.permutas ? ` · permutas ${brl(x.permutas)}` : ''}${x.pendente ? ` · falta ${brl(x.pendente)}` : ''}${x.tempoMedio != null ? ` · recebe em ~${x.tempoMedio} dias` : ''}</span>
      </button>`;
    const cabRent = '<thead><tr><th>Marca</th><th class="dir">Campanhas</th><th class="dir">Vídeos</th><th class="dir">Contratado</th><th class="dir">Recebido</th><th class="dir">Permutas</th><th class="dir">Ticket médio</th><th class="dir">Por vídeo</th><th class="dir">Pendente</th><th class="dir" title="Da entrega até o último recebimento">Tempo p/ receber</th></tr></thead>';
    return `
        <section class="painel largo" id="rentabilidade">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:start">
            <div><h3>Rentabilidade por marca</h3><p class="dica">Parcerias fechadas no período (canceladas fora). Recebido é só dinheiro: permuta aparece separada e não conta como faturamento. Tempo para receber: da entrega até o último recebimento, nas parcerias já quitadas.</p></div>
            <div class="alternar" role="group" aria-label="Ordenar por">${Object.entries(ORDENS).map(([k, n]) => `<button data-rt-ordem="${k}" class="${ordem === k ? 'ativa' : ''}">${n}</button>`).join('')}</div>
          </div>
          ${!rent.length ? '<div class="vazio">Nenhuma parceria no período.</div>' : celular
            ? `<div class="mc-lista">${rent.slice(0, 10).map(cartaoRent).join('')}</div>${rent.length > 10 ? `<details class="ver-mais"><summary>Ver todas as ${rent.length} marcas</summary><div class="mc-lista">${rent.slice(10).map((x, i) => cartaoRent(x, i + 10)).join('')}</div></details>` : ''}`
            : `<div class="tabela-wrap"><table class="mini-tabela rent-tabela">${cabRent}<tbody>${rent.slice(0, 15).map(linhaRent).join('')}</tbody></table></div>
            ${rent.length > 15 ? `<details class="ver-mais"><summary>Ver todas as ${rent.length} marcas</summary><div class="tabela-wrap"><table class="mini-tabela rent-tabela">${cabRent}<tbody>${rent.slice(15).map((x, i) => linhaRent(x, i + 15)).join('')}</tbody></table></div></details>` : ''}`}
        </section>
        <section class="painel largo">
          <h3>Produção e publicações por mês</h3><p class="dica">Produzidos: vídeos de parcerias entregues no mês (pela data real de entrega). Publicados: vídeos marcados como postados no funil de Produção.</p>
          <div class="legenda"><span><i class="ponto" style="background:var(--vinho)"></i>Vídeos produzidos</span><span><i class="ponto" style="background:var(--serie-permuta)"></i>Vídeos publicados</span></div>
          ${m.length ? graficoBarras(cats, [{ nome: 'Produzidos', cor: 'var(--vinho)', valores: m.map((x) => x.produzidos) }, { nome: 'Publicados', cor: 'var(--serie-permuta)', valores: m.map((x) => x.publicados) }], { formato: qty(), formatoDica: qty() }) : '<div class="vazio">Sem dados no período.</div>'}
        </section>
        <section class="painel">
          <h3>Marcas novas e recorrentes</h3><p class="dica">Por mês de fechamento. Nova: primeira parceria com a marca. Recorrente: já tinha feito antes.</p>
          <div class="legenda"><span><i class="ponto" style="background:var(--vinho)"></i>Novas</span><span><i class="ponto" style="background:var(--serie-cache)"></i>Recorrentes</span></div>
          ${m.length ? graficoBarras(cats, [{ nome: 'Novas', cor: 'var(--vinho)', valores: m.map((x) => x.marcasNovas) }, { nome: 'Recorrentes', cor: 'var(--serie-cache)', valores: m.map((x) => x.marcasRecorrentes) }], { altura: 210, largura: 380, formato: qty(), formatoDica: qty() }) : '<div class="vazio">Sem dados no período.</div>'}
        </section>
        <section class="painel">
          <h3>Ticket médio por vídeo</h3><p class="dica">Cachê contratado ÷ vídeos das parcerias pagas fechadas no período.</p>
          <div class="numero-grande num">${f.ticketVideo != null ? brl(f.ticketVideo) : '—'}</div><p class="dica">${f.qtdVideosPagos} vídeo${f.qtdVideosPagos === 1 ? '' : 's'} em parcerias com cachê</p>
          <h3 style="margin-top:16px">Conversão de propostas</h3>
          ${f.conversao.length ? `<button type="button" class="kpi clicavel" data-rel4="conversao" style="width:100%;text-align:left;margin-top:8px"><div class="val num">${pctDe(f.convertidas, f.conversao.length)}%</div><div class="det">${f.convertidas} de ${f.conversao.length} marcas com proposta fecharam parceria ›</div></button>`
            : '<p class="nota">Para medir a conversão, registre as propostas nas <a href="#" data-ir="marcas">Marcas</a> (conversa do tipo "Proposta").</p>'}
        </section>
        <section class="painel">
          <h3>Entregas no prazo</h3><p class="dica">Parcerias do período com data prevista de entrega.</p>
          ${pz.comPrazo ? `<div class="grade-prod" style="grid-template-columns:1fr 1fr;margin-top:8px">
            <button type="button" class="kpi clicavel" data-rel4="noPrazo"><div class="rot">No prazo</div><div class="val num">${pz.noPrazo.length}</div><div class="det">${entreguesComData ? pctDe(pz.noPrazo.length, entreguesComData) + '% das entregues' : ''}</div></button>
            <button type="button" class="kpi clicavel" data-rel4="entreguesAtrasadas"><div class="rot">Entregues com atraso</div><div class="val num">${pz.entreguesAtrasadas.length}</div></button>
            <button type="button" class="kpi clicavel" data-rel4="emAtraso"><div class="rot">Atrasadas (não entregues)</div><div class="val num ${pz.emAtraso.length ? 'txt-atraso' : ''}">${pz.emAtraso.length}</div></button>
            <button type="button" class="kpi clicavel" data-rel4="semDataReal"><div class="rot">Entregues sem data real</div><div class="val num">${pz.semDataReal.length}</div><div class="det">preencha a data para medir</div></button>
          </div>` : '<p class="nota">Nenhuma parceria do período tem data prevista de entrega. Preencha "Entrega prevista" e "Entrega realizada" nas parcerias para acompanhar.</p>'}
        </section>
        <section class="painel largo">
          <h3>Desempenho por plataforma</h3><p class="dica">Parcerias fechadas no período. Recebido = dinheiro que entrou dessas parcerias.</p>
          ${f.plataformas.length ? `<div class="tabela-wrap"><table class="mini-tabela"><thead><tr><th>Plataforma</th><th class="dir">Campanhas</th><th class="dir">Contratado</th><th class="dir">Recebido</th><th class="dir">Permutas</th><th class="dir">Ticket médio</th></tr></thead><tbody>
            ${f.plataformas.map((x, i) => `<tr class="clicavel" data-plat4="${i}"><td>${esc(x.nome)}</td><td class="dir num">${x.campanhas}</td><td class="dir num">${brl(x.contratado)}</td><td class="dir num"><b>${brl(x.recebido)}</b></td><td class="dir num">${brl(x.permutas)}</td><td class="dir num">${x.ticketMedio != null ? brl(x.ticketMedio) : '—'}</td></tr>`).join('')}
          </tbody></table></div>` : '<div class="vazio">Nenhuma parceria no período.</div>'}
        </section>`;
  }
  function qty() { return qtd; }

  function ligarRelatorios() {
    ligarDicas();
    $$('[data-rt-ordem]').forEach((b) => b.addEventListener('click', () => {
      UI.prefs.rtOrdem = b.dataset.rtOrdem; salvarPrefs(); UI.render();
      const el = document.getElementById('rentabilidade'); if (el) el.scrollIntoView({ block: 'start' });
    }));
    $$('[data-rent]').forEach((tr) => tr.addEventListener('click', () => {
      const x = UI._rent[Number(tr.dataset.rent)];
      const idx = C.indexarPagamentos(UI.dados.pagamentos);
      UI.abrirLista(x.nome, `${x.campanhas} campanha${x.campanhas === 1 ? '' : 's'} no período · ${brl(x.recebido)} recebido${x.pendente ? ` · ${brl(x.pendente)} pendente` : ''}${x.marca_id && UI.temFase3() ? ` · <a href="#" data-acao="marca" data-id="${x.marca_id}">ver marca e conversas ›</a>` : ''}`,
        x.parcerias.slice().sort((a, b) => String(b.data_fechamento).localeCompare(String(a.data_fechamento)))
          .map((p) => UI.linhaParceria(p, C.contratado(p) ? `${brl(C.recebidoDe(p, idx))} de ${brl(C.contratado(p))}` : (p.valor_produto ? 'permuta ' + brl(p.valor_produto) : ''), `${dataBR(p.data_fechamento)} · ${p.status}`)).join(''));
    }));
    $$('[data-plat4]').forEach((tr) => tr.addEventListener('click', () => {
      const x = UI._rel4.plataformas[Number(tr.dataset.plat4)];
      UI.abrirLista(`Plataforma · ${x.nome}`, 'Parcerias fechadas no período.', x.parcerias.map((p) => UI.linhaParceria(p, C.contratado(p) ? brl(C.contratado(p)) : '', `${dataBR(p.data_fechamento)} · ${p.status}`)).join(''));
    }));
    $$('[data-rel4]').forEach((b) => b.addEventListener('click', () => {
      const f = UI._rel4; const k = b.dataset.rel4;
      if (k === 'conversao') {
        UI.abrirLista('Conversão de propostas', 'Marca com proposta registrada no período que fechou parceria na mesma data ou depois.',
          f.conversao.map(({ i, m, fechou }) => `<button type="button" class="item-lista" data-acao="marca" data-id="${i.marca_id}"><span><b>${esc(m ? m.nome : 'Marca')}</b><small>proposta em ${dataBR(i.data)}${i.valor_proposto ? ' · ' + brl(i.valor_proposto) : ''}</small></span><span class="etq ${fechou ? 'st-final' : ''}">${fechou ? 'fechou em ' + dataBR(fechou.data_fechamento).slice(0, 5) : 'não fechou'}</span></button>`).join(''));
        return;
      }
      const nomes = { noPrazo: 'Entregues no prazo', entreguesAtrasadas: 'Entregues com atraso', emAtraso: 'Atrasadas (ainda não entregues)', semDataReal: 'Entregues sem data real de entrega' };
      const l = f.prazo[k].map((x) => (x.p ? x : { p: x }));
      UI.abrirLista(nomes[k], k === 'semDataReal' ? 'O status diz que foi entregue, mas falta a data em que você entregou. Abra e preencha "Entrega realizada".' : 'Parcerias do período com data prevista de entrega.',
        l.map(({ p, dias }) => UI.linhaParceria(p, dias ? `${dias} dia${dias === 1 ? '' : 's'}` : '', `prevista ${dataBR(p.entrega_prevista)}${p.entrega_efetiva ? ' · entregue ' + dataBR(p.entrega_efetiva) : ''}`)).join(''));
    }));
  }

  Object.assign(UI, { telaRelatorios, ligarRelatorios });
})(window.UI);
