/* Tela Parcerias (cards e tabela). */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, brl, dataBR, salvarPrefs, htmlPeriodo, etqFormato, etqStatus, etqAlertas } = UI;

  /* ---------- PARCERIAS ---------- */
  function filtrar() {
    const iv = C.intervalo(UI.prefs.periodo);
    const q = C.chaveMarca(UI.prefs.busca);
    return UI.dados.parcerias.filter((p) => {
      if (!C.dentro(p.data_fechamento, iv)) return false;
      if (q && !C.chaveMarca(p.marca).includes(q)) return false;
      if (UI.prefs.formato !== 'todos' && p.formato !== UI.prefs.formato) return false;
      if (UI.prefs.status === 'abertas') { if (['Finalizada', 'Cancelada'].includes(p.status)) return false; }
      else if (UI.prefs.status !== 'todos' && p.status !== UI.prefs.status) return false;
      return true;
    }).sort((a, b) => b.data_fechamento.localeCompare(a.data_fechamento) || a.marca.localeCompare(b.marca));
  }
  function telaParcerias() {
    return `
      <div class="cabecalho-secao">
        <div><h2>Parcerias</h2><p class="dica">Histórico completo · toque em uma parceria para ver ou editar</p></div>
        ${htmlPeriodo()}
      </div>
      <div class="controles" style="margin-bottom:10px">
        <input class="ctl busca" type="search" id="busca" placeholder="Buscar marca…" value="${esc(UI.prefs.busca)}" aria-label="Buscar marca">
        <select class="ctl" id="f-status" aria-label="Status">
          <option value="todos">Todos os status</option><option value="abertas" ${UI.prefs.status === 'abertas' ? 'selected' : ''}>Em aberto</option>
          ${C.STATUS.map((s) => `<option ${UI.prefs.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <select class="ctl" id="f-formato" aria-label="Formato">
          <option value="todos">Todos os formatos</option>
          ${Object.entries(C.FORMATOS).map(([k, v]) => `<option value="${k}" ${UI.prefs.formato === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
        <div class="alternar" role="group" aria-label="Visualização">
          <button data-vista="cards" class="${UI.prefs.vista === 'cards' ? 'ativa' : ''}">Cards</button>
          <button data-vista="tabela" class="${UI.prefs.vista === 'tabela' ? 'ativa' : ''}">Tabela</button>
        </div>
      </div>
      <div id="lista"></div>`;
  }
  function renderLista() {
    const el = $('#lista'); if (!el) return;
    const lista = filtrar();
    const idx = C.indexarPagamentos(UI.dados.pagamentos);
    const al = C.alertas(UI.dados.parcerias, UI.dados.pagamentos);
    const tot = lista.reduce((t, p) => { t.c += C.contratado(p); t.r += C.recebidoDe(p, idx); t.s += C.saldoDe(p, idx); t.pr += C.temProduto(p) ? (p.valor_produto || 0) : 0; t.v += p.qtd_videos || 0; t.st += p.qtd_stories || 0; t.f += p.qtd_fotos || 0; return t; }, { c: 0, r: 0, s: 0, pr: 0, v: 0, st: 0, f: 0 });
    const resumo = `<p class="resumo-lista">${lista.length} parceria${lista.length === 1 ? '' : 's'} · cachê ${brl(tot.c)} · recebido ${brl(tot.r)} · produtos ${brl(tot.pr)}</p>`;
    if (!lista.length) { el.innerHTML = resumo + '<div class="vazio">Nenhuma parceria com esses filtros.</div>'; return; }
    if (UI.prefs.vista === 'cards') {
      el.innerHTML = resumo + `<div class="grade-cards">${lista.map((p) => `
        <button class="card" data-abrir="${p.id}">
          <div class="l1"><div><h3>${esc(p.marca)}</h3><div class="meta">${dataBR(p.data_fechamento)}${p.data_aproximada ? ' (aprox.)' : ''} · ${esc(p.plataforma || 'Plataforma?')}${p.recorrencia === 'recorrente' ? ' · recorrente' : ''}</div></div>${etqFormato(p.formato)}</div>
          <div class="etqs">${etqStatus(p)}${etqAlertas(p, al)}${etqConteudos(p)}</div>
          <div class="vals num">
            <div><small>Cachê</small><b>${C.temCache(p) ? brl(p.cache_contratado) : '—'}</b></div>
            <div><small>Recebido</small><b>${C.temCache(p) ? brl(C.recebidoDe(p, idx)) : '—'}</b></div>
            <div><small>Produto</small><b>${C.temProduto(p) ? brl(p.valor_produto) : '—'}</b></div>
          </div>
        </button>`).join('')}</div>`;
    } else {
      el.innerHTML = resumo + `<div class="tabela-wrap"><table>
        <thead><tr><th>Fechamento</th><th>Marca</th><th>Formato</th><th>Plataforma</th><th>Status</th><th class="dir">Víd.</th><th class="dir">Stor.</th><th class="dir">Fotos</th><th class="dir">Cachê</th><th class="dir">Recebido</th><th class="dir">A receber</th><th class="dir">Produto</th><th>Pagto. previsto</th></tr></thead>
        <tbody>${lista.map((p) => `<tr data-abrir="${p.id}">
          <td class="num">${dataBR(p.data_fechamento)}${p.data_aproximada ? '*' : ''}</td><td><b>${esc(p.marca)}</b></td><td>${etqFormato(p.formato)}</td><td>${esc(p.plataforma || '—')}</td>
          <td>${etqStatus(p)} ${etqAlertas(p, al)}</td><td class="dir num">${p.qtd_videos ?? ''}</td><td class="dir num">${p.qtd_stories ?? ''}</td><td class="dir num">${p.qtd_fotos ?? ''}</td>
          <td class="dir num">${C.temCache(p) ? brl(p.cache_contratado) : ''}</td><td class="dir num">${C.temCache(p) ? brl(C.recebidoDe(p, idx)) : ''}</td><td class="dir num">${C.saldoDe(p, idx) ? brl(C.saldoDe(p, idx)) : ''}</td>
          <td class="dir num">${C.temProduto(p) ? brl(p.valor_produto) : ''}</td><td class="num">${dataBR(p.pagamento_previsto)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="5">Total (${lista.length})</td><td class="dir num">${tot.v}</td><td class="dir num">${tot.st}</td><td class="dir num">${tot.f}</td><td class="dir num">${brl(tot.c)}</td><td class="dir num">${brl(tot.r)}</td><td class="dir num">${brl(tot.s)}</td><td class="dir num">${brl(tot.pr)}</td><td></td></tr></tfoot>
      </table></div><p class="dica" style="font-size:12px;color:var(--tinta-3)">* data aproximada: a planilha só tinha o mês.</p>`;
    }
  }
  function etqConteudos(p) {
    const l = (UI.dados.conteudos || []).filter((c) => c.parceria_id === p.id); if (!l.length) return '';
    const prontos = l.filter(C.conteudoPronto).length;
    return `<span class="etq ${prontos === l.length ? 'st-final' : ''}">▶ ${prontos}/${l.length} conteúdos</span>`;
  }
  function ligarParcerias() {
    $('#busca').addEventListener('input', (e) => { UI.prefs.busca = e.target.value; renderLista(); });
    $('#f-status').addEventListener('change', (e) => { UI.prefs.status = e.target.value; salvarPrefs(); renderLista(); });
    $('#f-formato').addEventListener('change', (e) => { UI.prefs.formato = e.target.value; salvarPrefs(); renderLista(); });
    $$('[data-vista]').forEach((b) => b.addEventListener('click', () => { UI.prefs.vista = b.dataset.vista; salvarPrefs(); $$('[data-vista]').forEach((x) => x.classList.toggle('ativa', x === b)); renderLista(); }));
    renderLista();
  }


  Object.assign(UI, { telaParcerias, ligarParcerias });
})(window.UI);
