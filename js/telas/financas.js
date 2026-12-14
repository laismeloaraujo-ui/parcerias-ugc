/* Tela Finanças: o período (recebido, contratado, pendente, permutas), a previsão de caixa
   (o que deve entrar e quando), o extrato dos recebimentos e os valores por marca e por plataforma.
   Regras: faturamento = só dinheiro que entrou; previsão nunca vira faturamento; permuta não é dinheiro. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, brl, dataBR, htmlPeriodo, numCampo } = UI;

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

        ${UI.temFase3() ? htmlNotas() : ''}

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

  /* ---------- notas fiscais (não mudam nenhum número de faturamento) ---------- */
  function htmlNotas() {
    const per = UI.prefs.periodo; const iv = C.intervalo(per);
    const sem = C.campanhasSemNota(UI.dados).filter((x) => C.dentro(x.ultimaEntrada, iv));
    const notas = C.notasDoPeriodo(UI.dados, per);
    const totNotas = notas.reduce((t, x) => t + (x.n.valor || 0), 0);
    const linhaSem = (x) => `<div class="pend completar"><button type="button" class="pend-tx" data-acao="abrir" data-id="${x.p.id}"><span class="ic" aria-hidden="true">NF</span><span><b>${esc(x.p.marca)}</b><span>${brl(x.recebido)} recebido · última entrada ${dataBR(x.ultimaEntrada)}</span></span></button>
        <button type="button" class="btn btn-acao" data-nova-nota="${x.p.id}">Registrar nota</button></div>`;
    return `<section class="painel largo">
        <h3>Notas fiscais</h3><p class="dica">Só para controle: notas não mudam nenhum número de faturamento.</p>
        <div class="nf-grade">
          <div><h4 class="nf-tit">Recebido e ainda sem nota <span class="cont">${sem.length}</span></h4>
            ${sem.length ? `<div class="lista-pend">${sem.slice(0, 8).map(linhaSem).join('')}</div>${sem.length > 8 ? `<details class="ver-mais"><summary>Ver mais ${sem.length - 8}</summary><div class="lista-pend">${sem.slice(8).map(linhaSem).join('')}</div></details>` : ''}`
              : '<p class="nota">Nenhuma campanha com dinheiro recebido sem nota neste período.</p>'}</div>
          <div><h4 class="nf-tit">Notas emitidas no período <span class="cont">${notas.length}</span>${notas.length ? ` · ${brl(totNotas)}` : ''}</h4>
            ${notas.length ? `<div class="lista-pend">${notas.map(({ n, p }) => `<button type="button" class="item-lista" data-nota="${n.id}"><span><b>${esc(p ? p.marca : '—')}${n.numero ? ' · NF ' + esc(n.numero) : ''}</b><small>emitida em ${dataBR(n.data_emissao)}</small></span><span class="num">${n.valor != null ? brl(n.valor) : ''}</span></button>`).join('')}</div>`
              : '<p class="nota">Nenhuma nota registrada neste período.</p>'}</div>
        </div>
      </section>`;
  }
  function abrirNota(n, parceriaId) {
    const x = n ? { ...n } : { parceria_id: parceriaId, data_emissao: C.hojeISO() };
    const p = UI.dados.parcerias.find((y) => y.id === x.parceria_id);
    if (!n && p) { const idx = C.indexarPagamentos(UI.dados.pagamentos); x.valor = C.recebidoDe(p, idx) || null; }
    const j = $('#janela');
    j.innerHTML = `
      <form class="form form-curto" novalidate>
        <div class="form-topo"><h2>${n ? 'Nota fiscal' : 'Registrar nota'} · ${esc(p ? p.marca : '')}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <div class="linha-campos" style="margin-top:10px">
            <label>Número<input name="numero" value="${esc(x.numero ?? '')}"></label>
            <label>Data de emissão<input type="date" name="data_emissao" value="${x.data_emissao ?? ''}"></label>
            <label>Valor (R$)<input type="number" step="0.01" min="0" inputmode="decimal" name="valor" value="${x.valor ?? ''}"></label>
          </div>
          <label>Link (PDF da nota)<input type="url" name="link" value="${esc(x.link ?? '')}" placeholder="https://"></label>
          <label>Observação<input name="observacao" value="${esc(x.observacao ?? '')}"></label>
          <p class="nota">Só para controle: a nota não muda o faturamento (ele conta pelo dinheiro que entrou).</p>
        </div>
        <div class="form-rodape">
          <div>${n ? '<button type="button" class="btn btn-perigo" id="nf-excluir">Excluir</button>' : ''}</div>
          <div class="dir">${x.link ? `<a class="btn" href="${esc(x.link)}" target="_blank" rel="noopener">Abrir PDF</a>` : ''}<button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar</button></div>
        </div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    if ($('#nf-excluir', j)) $('#nf-excluir', j).addEventListener('click', async () => {
      if (!confirm('Excluir esta nota fiscal do controle?')) return;
      j.close(); await UI.executar(() => S.excluirItem('notas_fiscais', n.id), 'Nota excluída.');
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const reg = { ...x, numero: f.numero.value.trim() || null, data_emissao: f.data_emissao.value || null, valor: numCampo(f.valor.value),
        link: f.link.value.trim() || null, observacao: f.observacao.value.trim() || null };
      j.close(); await UI.executar(() => S.salvarItem('notas_fiscais', reg), n ? 'Nota salva.' : 'Nota registrada.');
    });
    if (!j.open) j.showModal();
  }
  function abrirNotasDaParceria(pid) {
    const p = UI.dados.parcerias.find((x) => x.id === pid);
    const l = (UI.dados.notas_fiscais || []).filter((n) => n.parceria_id === pid).sort((a, b) => String(b.data_emissao).localeCompare(String(a.data_emissao)));
    UI.abrirLista(`Notas fiscais · ${p.marca}`, 'Só para controle: notas não mudam o faturamento.',
      `<button type="button" class="btn" data-nova-nota="${pid}" style="margin-bottom:8px">+ Nota fiscal</button>`
      + (l.map((n) => `<button type="button" class="item-lista" data-nota="${n.id}"><span><b>${n.numero ? 'NF ' + esc(n.numero) : 'Nota sem número'}</b><small>emitida em ${dataBR(n.data_emissao)}</small></span><span class="num">${n.valor != null ? brl(n.valor) : ''}</span></button>`).join('') || '<p class="nota">Nenhuma nota registrada.</p>'));
  }
  document.addEventListener('click', (e) => {
    const nv = e.target.closest('[data-nova-nota]'); if (nv) { abrirNota(null, nv.dataset.novaNota); return; }
    const nt = e.target.closest('[data-nota]');
    if (nt) { const n = (UI.dados.notas_fiscais || []).find((x) => x.id === nt.dataset.nota); if (n) abrirNota(n); }
  });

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

  Object.assign(UI, { telaFinancas, ligarFinancas, abrirNota, abrirNotasDaParceria });
})(window.UI);
