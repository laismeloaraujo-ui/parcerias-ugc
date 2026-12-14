/* Tela Início (Central de Comando): o mês, o que resolver, próximas postagens e produção por etapa. */
(function (UI) {
  const C = window.Calc;
  const { esc, brl, dataBR } = UI;

  function mesAtual() { const h = C.hojeISO(); return { tipo: 'mes', ano: Number(h.slice(0, 4)), n: Number(h.slice(5, 7)) }; }
  const attrPeriodo = (p) => `data-numero-periodo='${JSON.stringify(p)}'`;

  function telaInicio() {
    const d = UI.dados, hoje = C.hojeISO(), mes = mesAtual();
    const nomeMes = C.rotuloPeriodo(mes).split(' de ')[0];
    const r = C.resumo(d.parcerias, d.pagamentos, mes).financeiro;
    const geral = C.resumo(d.parcerias, d.pagamentos, { tipo: 'tudo' });
    const idx = C.indexarPagamentos(d.pagamentos);
    // Previsão do mês: o que falta receber das parcerias com pagamento previsto neste mês (nunca é faturamento).
    const iv = C.intervalo(mes);
    const previstos = d.parcerias.filter((p) => C.saldoDe(p, idx) > 0 && C.dentro(p.pagamento_previsto, iv));
    const previsto = C.r2(previstos.reduce((s, p) => s + C.saldoDe(p, idx), 0));
    const pend = C.pendencias(d, hoje);
    const urgentes = pend.filter((x) => x.grupo === 'atrasado' || x.grupo === 'hoje').length;
    const prod = C.producaoPorEtapa(d);
    const proxPost = (d.conteudos || []).filter((c) => !c.postado_em && c.etapa !== 'postado' && c.postagem_prevista && c.postagem_prevista >= hoje)
      .map((c) => ({ c, p: d.parcerias.find((p) => p.id === c.parceria_id) })).filter((x) => x.p && C.ativa(x.p))
      .sort((a, b) => a.c.postagem_prevista.localeCompare(b.c.postagem_prevista)).slice(0, 5);
    const postadosMes = (d.conteudos || []).filter((c) => C.dentro(c.postado_em, iv)).length;
    const tarefasFeitasMes = (d.tarefas || []).filter((t) => t.feita && C.dentro(String(t.feita_em || '').slice(0, 10), iv)).length;
    const dataLonga = new Date(hoje + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const pm = attrPeriodo(mes), pt = attrPeriodo({ tipo: 'tudo' });

    UI.__previstos = previstos;
    // Metas do mês (só as que você definiu).
    const metas = UI.temFase4() && UI.liberado('metas') ? C.metasDoMes(d, hoje.slice(0, 7)).filter((x) => x.meta != null) : [];
    const fmtMeta = (x, v) => (x.formato === 'dinheiro' ? brl(v) : String(Math.round(v)));
    return `
      <div class="cabecalho-secao">
        <div><h2>Início</h2><p class="dica">${esc(dataLonga.charAt(0).toUpperCase() + dataLonga.slice(1))}${urgentes ? ` · <b class="txt-alerta">${urgentes} ${urgentes === 1 ? 'item atrasado ou para hoje' : 'itens atrasados ou para hoje'}</b>` : ' · nada atrasado'}</p></div>
      </div>
      ${!UI.prefs.boasVindasVista ? htmlBoasVindas() : ''}
      ${!d.parcerias.length ? '<div class="caixa-info"><h3>Nenhuma parceria ainda</h3><p>Toque em <b>ADICIONAR PARCERIA</b> para começar.</p></div>' : ''}
      <div class="grade-kpi">
        <button type="button" class="kpi destaque clicavel" data-numero="recebido" ${pm}><div class="rot">Recebido em ${esc(nomeMes)}</div><div class="val num">${brl(r.recebidoDinheiro)}</div><div class="det">seu faturamento do mês · ver de onde veio ›</div></button>
        <button type="button" class="kpi manteiga clicavel" data-numero="areceber" ${pt}><div class="rot">A receber</div><div class="val num">${brl(geral.financeiro.aReceber)}</div><div class="det">${brl(geral.financeiro.cachesPendentes)} em cachês + ${brl(geral.financeiro.permutaPendente)} em produtos ›</div></button>
        <button type="button" class="kpi clicavel" id="kpi-previsto"><div class="rot">Previsto para ${esc(nomeMes)}</div><div class="val num">${brl(previsto)}</div><div class="det">${previstos.length} pagamento${previstos.length === 1 ? '' : 's'} previsto${previstos.length === 1 ? '' : 's'} · previsão, não é faturamento ›</div></button>
        <button type="button" class="kpi azul clicavel" data-numero="permuta" ${pm}><div class="rot">Permutas em ${esc(nomeMes)}</div><div class="val num">${brl(r.recebidoPermuta)}</div><div class="det">produtos que chegaram · não é faturamento ›</div></button>
        <button type="button" class="kpi clicavel" data-numero="contratos" ${pm}><div class="rot">Contratos de ${esc(nomeMes)}</div><div class="val num">${brl(r.cachesFechados)}</div><div class="det">${r.qtdCachesFechados} com cachê fechados no mês ›</div></button>
        <button type="button" class="kpi clicavel" data-numero="entregas" ${pt}><div class="rot">Entregas pendentes</div><div class="val num">${geral.producao.entregasPendentes}</div><div class="det">parcerias ainda não entregues ›</div></button>
      </div>

      ${metas.length ? `<h3 class="secao-titulo">Metas de ${esc(nomeMes)} <a href="#" class="btn-texto" data-ir="metas">ver metas ›</a></h3>
      <div class="mt-grade mt-mini">${metas.map((x) => { const pct = Math.min(100, x.pct); const bateu = x.resultado >= x.meta; return `<button type="button" class="mt-card clicavel ${bateu ? 'bateu' : ''}" data-ir="metas" style="text-align:left">
        <div class="mt-topo"><b>${esc(x.nome)}</b><span class="etq ${bateu ? 'st-final' : ''}">${x.pct}%</span></div>
        <div class="num" style="font-weight:600">${fmtMeta(x, x.resultado)} <small style="color:var(--tinta-3);font-weight:500">de ${fmtMeta(x, x.meta)}</small></div>
        <div class="mt-barra"><i style="width:${pct}%"></i></div></button>`; }).join('')}</div>` : ''}

      <div class="titulo-com-botao"><h3 class="secao-titulo">O que preciso resolver</h3><button type="button" class="btn" id="nova-tarefa-inicio">+ Tarefa</button></div>
      ${UI.htmlPendenciasAgrupadas(pend, { limite: 6 })}

      ${UI.temFase1() ? `
      <h3 class="secao-titulo">Produção por etapa <a href="#" class="btn-texto" data-ir="producao">ver funil ›</a></h3>
      <div class="etapas">${prod.etapas.filter((e) => e.etapa !== 'postado').map((e) => `<button type="button" class="etapa-chip ${e.itens.length ? '' : 'vazia'}" data-etapa="${e.etapa}"><b class="num">${e.itens.length}</b>${esc(e.nome)}</button>`).join('')}</div>
      ${prod.semDetalhar.length ? `<button type="button" class="btn-texto" id="sem-detalhar">${prod.semDetalhar.length} parceria${prod.semDetalhar.length === 1 ? '' : 's'} em andamento com entregas ainda não detalhadas em conteúdos ›</button>` : ''}

      <h3 class="secao-titulo">Próximas postagens</h3>
      <div class="lista-pend">${proxPost.length ? proxPost.map(({ c, p }) => UI.htmlEvento({ data: c.postagem_prevista, tipo: 'postagem', feito: false, p, c }, { comData: true })).join('') : '<div class="vazio">Nenhuma postagem com data marcada. Marque a data de postagem nos conteúdos da parceria.</div>'}</div>` : ''}

      <h3 class="secao-titulo">Resumo de ${esc(nomeMes)}</h3>
      <div class="caixa-info resumo-mes">
        <p><b>${r.qtdCachesFechados}</b> contrato${r.qtdCachesFechados === 1 ? '' : 's'} com cachê fechado${r.qtdCachesFechados === 1 ? '' : 's'} (${brl(r.cachesFechados)}) · <b>${C.resumo(d.parcerias, d.pagamentos, mes).producao.parcerias}</b> parcerias no total</p>
        <p><b>${brl(r.recebidoDinheiro)}</b> recebidos em dinheiro · <b>${brl(r.recebidoPermuta)}</b> em produtos</p>
        ${UI.temFase1() ? `<p><b>${postadosMes}</b> conteúdo${postadosMes === 1 ? '' : 's'} postado${postadosMes === 1 ? '' : 's'} · <b>${tarefasFeitasMes}</b> tarefa${tarefasFeitasMes === 1 ? '' : 's'} concluída${tarefasFeitasMes === 1 ? '' : 's'}</p>` : ''}
        <p class="dica-peq">Para outros meses e anos, veja o <a href="#" data-ir="painel">Painel</a> e os <a href="#" data-ir="relatorios">Relatórios</a>.</p>
      </div>`;
  }

  // Guia de boas-vindas (aparece até você fechar; dá para ver de novo em Ajustes).
  function htmlBoasVindas() {
    return `<div class="boas-vindas">
      <h3>Bem-vinda ao Meu Universo UGC ✨</h3>
      <ol>
        <li><b>Cadastre uma vez:</b> toque em <b>Adicionar parceria</b> com marca, valores e datas. Tudo (agenda, finanças, relatórios) se atualiza sozinho.</li>
        <li><b>Resolva com um toque:</b> em "O que preciso resolver" use <b>Recebi</b>, <b>Entreguei</b>, <b>Chegou</b> e <b>Feita</b>. Errou? Toque em <b>Desfazer</b>.</li>
        <li><b>Toque nos números:</b> cada valor abre a lista exata que forma aquele número.</li>
        <li><b>Acompanhe o mês:</b> defina suas <a href="#" data-ir="metas">Metas</a> e veja a rentabilidade de cada marca em <a href="#" data-ir="relatorios">Relatórios</a>.</li>
      </ol>
      <div class="controles"><button type="button" class="btn btn-principal" id="bv-fechar">Entendi</button><span class="dica">Faturamento é só o dinheiro que entrou. Permuta e previsão aparecem separadas.</span></div>
    </div>`;
  }

  function ligarInicio() {
    const $ = UI.$, $$ = UI.$$;
    if ($('#bv-fechar')) $('#bv-fechar').addEventListener('click', () => { UI.prefs.boasVindasVista = true; UI.salvarPrefs(); UI.render(); });
    $('#nova-tarefa-inicio').addEventListener('click', () => UI.abrirTarefa(null));
    $('#kpi-previsto').addEventListener('click', () => {
      const idx = C.indexarPagamentos(UI.dados.pagamentos);
      const l = [...UI.__previstos].sort((a, b) => a.pagamento_previsto.localeCompare(b.pagamento_previsto));
      UI.abrirLista('Previsto para este mês', 'O que falta receber das parcerias com pagamento previsto neste mês. É só previsão: entra no faturamento quando você registrar o recebimento.',
        l.map((p) => `<div class="item-com-acao">${UI.linhaParceria(p, brl(C.saldoDe(p, idx)), `previsto ${dataBR(p.pagamento_previsto)}${p.pagamento_previsto < C.hojeISO() ? ' · atrasado' : ''}`)}<button type="button" class="btn btn-acao" data-acao="receber" data-id="${p.id}">Recebi</button></div>`).join(''),
        `Total ${brl(C.r2(l.reduce((s, p) => s + C.saldoDe(p, idx), 0)))}`);
    });
    $$('[data-etapa]').forEach((b) => b.addEventListener('click', () => {
      const e = C.producaoPorEtapa(UI.dados).etapas.find((x) => x.etapa === b.dataset.etapa);
      const porId = new Map(UI.dados.parcerias.map((p) => [p.id, p]));
      UI.abrirLista(`Etapa: ${e.nome}`, 'Conteúdos das parcerias em andamento que estão nesta etapa.',
        e.itens.map((c) => { const p = porId.get(c.parceria_id); const prox = C.proximaEtapa(c);
          const datas = [c.gravacao_prevista && 'gravar ' + dataBR(c.gravacao_prevista).slice(0, 5), c.entrega_prevista && 'entregar ' + dataBR(c.entrega_prevista).slice(0, 5), c.postagem_prevista && 'postar ' + dataBR(c.postagem_prevista).slice(0, 5)].filter(Boolean).join(' · ');
          return `<div class="item-com-acao">${UI.linhaParceria(p, '', `${C.rotuloConteudo(c, UI.dados.conteudos)}${datas ? ' · ' + datas : ''}`)}${prox ? `<button type="button" class="btn btn-acao" data-acao="avancar" data-id="${c.id}">→ ${esc(C.NOME_ETAPA[prox])}</button>` : ''}</div>`; }).join(''),
        `${e.itens.length} conteúdo${e.itens.length === 1 ? '' : 's'}`);
    }));
    if ($('#sem-detalhar')) $('#sem-detalhar').addEventListener('click', () => {
      const l = C.producaoPorEtapa(UI.dados).semDetalhar;
      UI.abrirLista('Entregas para detalhar', 'Abra a parceria e toque em <b>Criar a partir das quantidades</b> para acompanhar cada vídeo, story e foto pela etapa.',
        l.map((p) => UI.linhaParceria(p, '', [p.qtd_videos && `${p.qtd_videos} vídeo(s)`, p.qtd_stories && `${p.qtd_stories} story(s)`, p.qtd_fotos && `${p.qtd_fotos} foto(s)`].filter(Boolean).join(' · '))).join(''), `${l.length} parcerias`);
    });
  }

  Object.assign(UI, { telaInicio, ligarInicio, mesAtual });
})(window.UI);
