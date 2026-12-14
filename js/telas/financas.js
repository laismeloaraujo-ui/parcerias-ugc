/* Tela Finanças: o período (recebido, contratado, pendente, permutas), a previsão de caixa
   (o que deve entrar e quando), o extrato dos recebimentos e os valores por marca e por plataforma.
   Regras: faturamento = só dinheiro que entrou; previsão nunca vira faturamento; permuta não é dinheiro. */
(function (UI) {
  const C = window.Calc;
  const { $, $$, esc, brl, dataBR, htmlPeriodo } = UI;

  const calcular = () => C.financas(UI.dados, UI.prefs.periodo, C.hojeISO());

  function tabelaGrupo(lista, nomeCol, tipo) {
    if (!lista.length) return '<div class="vazio">Sem valores no período.</div>';
    const linhas = (l) => l.map((e) => `<tr class="clicavel" data-fin-grupo="${tipo}" data-nome="${esc(e.nome)}">
        <td>${esc(e.nome)}</td><td class="dir num">${brl(e.recebido)}</td><td class="dir num">${brl(e.contratado)}</td><td class="dir num">${brl(e.aReceber)}</td><td class="dir num">${brl(e.permuta)}</td></tr>`).join('');
    const cab = `<thead><tr><th>${nomeCol}</th><th class="dir">Recebido</th><th class="dir">Contratado</th><th class="dir">A receber</th><th class="dir">Permutas</th></tr></thead>`;
    const primeiros = lista.slice(0, 10), resto = lista.slice(10);
    return `<div class="tabela-wrap"><table class="mini-tabela">${cab}<tbody>${linhas(primeiros)}</tbody></table></div>
      ${resto.length ? `<details><summary class="btn-texto">Ver mais ${resto.length}</summary><div class="tabela-wrap"><table class="mini-tabela">${cab}<tbody>${linhas(resto)}</tbody></table></div></details>` : ''}`;
  }

  function telaFinancas() {
    const f = calcular();
    const x = f.resumo.financeiro;
    const pv = f.previsao;
    const geral = C.resumo(UI.dados.parcerias, UI.dados.pagamentos, { tipo: 'tudo' }).financeiro;
    const linhasPrev = [
      ['atrasado', 'Atrasado', 'a data prevista já passou', pv.atrasado],
      ...pv.meses.map((m) => [m.mes, m.rotulo, '', m]),
      ['depois', 'Mais adiante', 'depois desses 6 meses', pv.depois],
      ['semData', 'Sem data prevista', 'combine a data com a marca', pv.semData],
    ];
    const maxPrev = Math.max(1, ...linhasPrev.map((l) => l[3].total));
    const rot = C.rotuloPeriodo(UI.prefs.periodo);
    return `
      <div class="cabecalho-secao">
        <div><h2>Finanças</h2><p class="dica">${esc(rot)} · faturamento é só o dinheiro que entrou</p></div>
        ${htmlPeriodo()}
      </div>
      <div class="grade-kpi">
        <button type="button" class="kpi destaque clicavel" data-numero="recebido"><div class="rot">Recebido (faturamento)</div><div class="val num">${brl(x.recebidoDinheiro)}</div><div class="det">${f.resumo.listas.recebimentos.length} recebimento${f.resumo.listas.recebimentos.length === 1 ? '' : 's'} · pela data em que entrou ›</div></button>
        <button type="button" class="kpi clicavel" data-numero="contratos"><div class="rot">Contratado</div><div class="val num">${brl(x.cachesFechados)}</div><div class="det">cachês fechados no período · pela data de fechamento ›</div></button>
        <button type="button" class="kpi manteiga clicavel" data-numero="pendentes"><div class="rot">Ainda falta desses contratos</div><div class="val num">${brl(x.cachesPendentes)}</div><div class="det">cachês do período que não entraram ›</div></button>
        <button type="button" class="kpi azul clicavel" data-numero="permuta"><div class="rot">Permutas recebidas</div><div class="val num">${brl(x.recebidoPermuta)}</div><div class="det">produtos que chegaram · não é faturamento ›</div></button>
      </div>

      <div class="grade-rel" style="margin-top:16px">
        <section class="painel largo">
          <h3>Previsão de caixa</h3>
          <p class="dica">Todo o dinheiro que ainda falta receber (${brl(pv.total)}), pela data prevista de pagamento. É previsão, não é faturamento: só vira faturamento quando você registra que entrou.</p>
          <div class="prev-lista">
            ${linhasPrev.map(([k, nome, det, g]) => `<button type="button" class="prev-linha ${k === 'atrasado' && g.total ? 'atrasado' : ''}" data-fin-prev="${k}" ${g.itens.length ? '' : 'disabled'}>
              <span class="prev-nome"><b>${esc(nome)}</b><small>${g.itens.length} parceria${g.itens.length === 1 ? '' : 's'}${det ? ' · ' + esc(det) : ''}</small></span>
              <span class="prev-barra"><i style="width:${(g.total / maxPrev) * 100}%"></i></span>
              <span class="num prev-val">${brl(g.total)}</span>
            </button>`).join('')}
          </div>
          ${geral.permutaPendente ? `<p class="dica-peq">Fora da previsão: ${brl(geral.permutaPendente)} em produtos de permuta que ainda não chegaram (não é dinheiro).</p>` : ''}
        </section>

        <section class="painel largo">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:start">
            <div><h3>Extrato</h3><p class="dica">Cada recebimento do período, pela data em que o dinheiro entrou.</p></div>
            ${f.extratoPorMes.length ? '<button type="button" class="btn" id="fin-csv">Baixar extrato (CSV)</button>' : ''}
          </div>
          ${f.extratoPorMes.length ? f.extratoPorMes.map((m) => `
            <details class="ext-mes" ${m === f.extratoPorMes[0] ? 'open' : ''}>
              <summary><b>${esc(m.rotulo)}</b><span class="num">${brl(m.total)}</span></summary>
              <div class="lista-pend">${m.itens.map((g) => `<button type="button" class="item-lista" data-acao="abrir" data-id="${g.p ? g.p.id : ''}">
                <span><b>${esc(g.p ? g.p.marca : 'Sem parceria')}</b><small>${dataBR(g.dataConta)}${g.observacao ? ' · ' + esc(g.observacao) : ''}</small></span><span class="num">${brl(g.valor)}</span></button>`).join('')}</div>
            </details>`).join('') : '<div class="vazio">Nenhum recebimento neste período.</div>'}
        </section>

        <section class="painel largo">
          <h3>Por marca</h3><p class="dica">Recebido pela data de entrada, contratado pela data de fechamento, permuta pela chegada. Toque numa marca para ver as parcerias.</p>
          ${tabelaGrupo(f.porMarca, 'Marca', 'marca')}
        </section>
        <section class="painel largo">
          <h3>Por plataforma</h3><p class="dica">Mesmas regras, agrupado pela plataforma da parceria.</p>
          ${tabelaGrupo(f.porPlataforma, 'Plataforma', 'plataforma')}
        </section>
      </div>`;
  }

  function baixarCSV(f) {
    const linhas = [['Data', 'Marca', 'Valor', 'Observação']];
    f.extratoPorMes.forEach((m) => m.itens.forEach((g) => linhas.push([dataBR(g.dataConta), g.p ? g.p.marca : '', String(g.valor).replace('.', ','), g.observacao || ''])));
    const csv = '﻿' + linhas.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `extrato-${C.rotuloPeriodo(UI.prefs.periodo).replace(/[^\w-]+/g, '-').toLowerCase()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function ligarFinancas() {
    $$('[data-fin-prev]').forEach((b) => b.addEventListener('click', () => {
      const f = calcular(); const k = b.dataset.finPrev; const pv = f.previsao;
      const g = pv[k] || pv.meses.find((m) => m.mes === k);
      const nome = { atrasado: 'Pagamentos atrasados', depois: 'Previstos mais adiante', semData: 'Sem data prevista' }[k] || `Previsto para ${g.rotulo}`;
      UI.abrirLista(nome, 'Previsão, não é faturamento. Toque em <b>Recebi</b> na parceria (ou no Início) quando o dinheiro entrar.',
        g.itens.sort((a, b) => String(a.p.pagamento_previsto).localeCompare(String(b.p.pagamento_previsto)))
          .map((i) => UI.linhaParceria(i.p, brl(i.valor), i.p.pagamento_previsto ? `previsto ${dataBR(i.p.pagamento_previsto)}` : 'sem data prevista')).join(''),
        `Total ${brl(g.total)}`);
    }));
    $$('[data-fin-grupo]').forEach((tr) => tr.addEventListener('click', () => {
      const tipo = tr.dataset.finGrupo, nome = tr.dataset.nome;
      const chave = (p) => (tipo === 'marca' ? C.chaveMarca(p.marca) === C.chaveMarca(nome) : (p.plataforma || 'Não informada').trim().toUpperCase() === nome.trim().toUpperCase());
      const r = calcular().resumo; const idx = C.indexarPagamentos(UI.dados.pagamentos);
      const ps = new Map();
      [...r.listas.doPeriodo, ...r.listas.comCache, ...r.listas.permutasRecebidas, ...r.listas.recebimentos.map((g) => g.p).filter(Boolean)]
        .filter(chave).forEach((p) => ps.set(p.id, p));
      UI.abrirLista(nome, `Parcerias com valores em ${esc(C.rotuloPeriodo(UI.prefs.periodo))}.`,
        [...ps.values()].sort((a, b) => String(b.data_fechamento).localeCompare(String(a.data_fechamento)))
          .map((p) => UI.linhaParceria(p, C.saldoDe(p, idx) ? `falta ${brl(C.saldoDe(p, idx))}` : '', `fechada em ${dataBR(p.data_fechamento)}`)).join(''));
    }));
    const csv = $('#fin-csv'); if (csv) csv.addEventListener('click', () => baixarCSV(calcular()));
  }

  Object.assign(UI, { telaFinancas, ligarFinancas });
})(window.UI);
