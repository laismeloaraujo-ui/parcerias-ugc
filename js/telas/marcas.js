/* Tela Marcas (CRM): cada marca uma vez só, com etapa comercial, contatos, histórico de conversas
   e follow-ups. "Virar parceria" abre uma parceria nova já com os dados da negociação. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, brl, dataBR, numCampo, aviso, salvarPrefs } = UI;

  const semFase3 = () => `<div class="caixa-info"><h3>Falta a atualização do banco</h3><p>Esta parte precisa da migração 004 no Supabase. Seus dados continuam todos aqui.</p></div>`;
  const marca = (id) => (UI.dados.marcas || []).find((m) => m.id === id);
  const quando = (d) => (d ? dataBR(d).slice(0, 5) : '');

  function telaMarcas() {
    if (!UI.temFase3()) return `<div class="cabecalho-secao"><div><h2>Marcas</h2></div></div>${semFase3()}`;
    const p = UI.prefs;
    if (!['todas', ...C.ETAPAS_CRM.map(([k]) => k)].includes(p.mcEtapa)) p.mcEtapa = 'todas';
    const hoje = C.hojeISO();
    const todas = C.resumoMarcas(UI.dados, hoje);
    const lista = todas.filter((x) => p.mcEtapa === 'todas' || x.m.etapa === p.mcEtapa);
    const recente = (x) => [x.ultima, x.ultimaConversa && x.ultimaConversa.data].filter(Boolean).sort().pop() || '';
    lista.sort((a, b) => (a.followup ? 0 : 1) - (b.followup ? 0 : 1)
      || String(a.followup ? a.followup.followup : '').localeCompare(String(b.followup ? b.followup.followup : ''))
      || recente(b).localeCompare(recente(a)) || a.m.nome.localeCompare(b.m.nome, 'pt-BR'));
    const conta = (k) => todas.filter((x) => x.m.etapa === k).length;
    const card = (x) => `<button type="button" class="mc-card" data-acao="marca" data-id="${x.m.id}" data-busca="${esc(C.chaveMarca([x.m.nome, x.m.segmento, x.m.instagram, ...(x.m.contatos || []).map((c) => c.nome)].filter(Boolean).join(' ')))}">
        <span class="mc-topo"><b>${esc(x.m.nome)}</b><span class="etq mc-${x.m.etapa}">${esc(C.NOME_ETAPA_CRM[x.m.etapa] || x.m.etapa)}</span></span>
        <span class="mc-det">${x.qtd ? `${x.qtd} parceria${x.qtd === 1 ? '' : 's'} · ${brl(x.recebido)} recebido${x.aReceber ? ` · falta ${brl(x.aReceber)}` : ''}${x.ultima ? ` · última em ${dataBR(x.ultima).slice(3)}` : ''}` : 'Nenhuma parceria ainda'}</span>
        ${x.followup ? `<span class="mc-fu ${x.followupAtrasado ? 'txt-atraso' : ''}">Follow-up ${x.followup.followup === hoje ? 'hoje' : quando(x.followup.followup)}${x.followupAtrasado ? ' (atrasado)' : ''}: ${esc(x.followup.resumo)}</span>`
          : x.ultimaConversa ? `<span class="mc-det">Última conversa ${quando(x.ultimaConversa.data)}: ${esc(x.ultimaConversa.resumo)}</span>` : ''}
      </button>`;
    return `
      <div class="cabecalho-secao">
        <div><h2>Marcas</h2><p class="dica">${todas.length} marcas · conversas, follow-ups e o histórico de cada uma</p></div>
        <div class="controles">
          <input class="ctl" type="search" id="mc-busca" placeholder="Buscar marca ou contato" aria-label="Buscar marca">
          <button type="button" class="btn btn-principal" id="mc-nova">+ Marca</button>
        </div>
      </div>
      <div class="etapas" role="group" aria-label="Etapa">
        <button type="button" class="etapa-chip ${p.mcEtapa === 'todas' ? 'sel' : ''}" data-mc-etapa="todas"><b class="num">${todas.length}</b>Todas</button>
        ${C.ETAPAS_CRM.map(([k, nome]) => `<button type="button" class="etapa-chip ${p.mcEtapa === k ? 'sel' : ''} ${conta(k) ? '' : 'vazia'}" data-mc-etapa="${k}"><b class="num">${conta(k)}</b>${esc(nome)}</button>`).join('')}
      </div>
      <div class="mc-lista">${lista.map(card).join('') || '<div class="vazio">Nenhuma marca nesta etapa.</div>'}</div>
      <p class="vazio" id="mc-nada" hidden>Nenhuma marca encontrada.</p>`;
  }

  function ligarMarcas() {
    if (!UI.temFase3()) return;
    $$('[data-mc-etapa]').forEach((b) => b.addEventListener('click', () => { UI.prefs.mcEtapa = b.dataset.mcEtapa; salvarPrefs(); UI.render(); }));
    $('#mc-nova').addEventListener('click', () => abrirMarca(null));
    // Busca sem redesenhar a tela (o cursor não sai do campo).
    $('#mc-busca').addEventListener('input', (e) => {
      const k = C.chaveMarca(e.target.value); let n = 0;
      $$('.mc-card').forEach((c) => { const ok = !k || c.dataset.busca.includes(k); c.hidden = !ok; if (ok) n++; });
      $('#mc-nada').hidden = n > 0;
    });
  }

  /* ---------- a marca: dados, contatos, conversas, parcerias e biblioteca ---------- */
  function abrirMarca(id) {
    if (!UI.temFase3()) { alert('Esta parte precisa da atualização do banco (migração 004).'); return; }
    const m0 = id ? marca(id) : null;
    if (id && !m0) return;
    const m = m0 ? { ...m0, contatos: (m0.contatos || []).map((c) => ({ ...c })) } : { nome: '', etapa: 'prospectar', contatos: [] };
    const r = m0 ? C.resumoMarcas(UI.dados).find((x) => x.m.id === id) : null;
    const hoje = C.hojeISO();
    const bib = m0 ? (UI.dados.biblioteca || []).filter((b) => b.marca_id === id) : [];
    const j = $('#janela');
    j.innerHTML = `
      <form class="form" novalidate>
        <div class="form-topo"><h2>${m0 ? esc(m0.nome) : 'Nova marca'}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          ${m0 ? `<p class="resumo-lista" style="margin:8px 0">${esc(C.NOME_ETAPA_CRM[m0.etapa])} · ${r.qtd} parceria${r.qtd === 1 ? '' : 's'} · ${brl(r.recebido)} recebido${r.aReceber ? ` · falta ${brl(r.aReceber)}` : ''}</p>
          <div class="controles" style="margin-bottom:12px"><button type="button" class="btn btn-principal" id="mc-virar">Virar parceria</button><button type="button" class="btn" id="mc-bib">+ Item na biblioteca</button></div>` : ''}
          <details class="mc-dados" ${m0 ? '' : 'open'}><summary><b>Dados e contatos</b></summary>
            <div class="linha-campos" style="margin-top:10px">
              <label>Nome *<input name="nome" value="${esc(m.nome)}" required></label>
              <label>Etapa<select name="etapa">${C.ETAPAS_CRM.map(([k, t]) => `<option value="${k}" ${m.etapa === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
            </div>
            <div class="linha-campos">
              <label>Segmento<input name="segmento" value="${esc(m.segmento ?? '')}" placeholder="ex.: beleza, casa"></label>
              <label>Instagram<input name="instagram" value="${esc(m.instagram ?? '')}" placeholder="@marca"></label>
              <label>Site<input name="site" value="${esc(m.site ?? '')}" placeholder="https://"></label>
            </div>
            <div id="mc-contatos"></div>
            <button type="button" class="btn-texto" id="mc-add-contato">+ Contato</button>
            <label style="margin-top:10px">Observações<textarea name="observacoes" rows="2">${esc(m.observacoes ?? '')}</textarea></label>
            <div class="controles" style="justify-content:flex-end;margin-top:8px">
              ${m0 ? '<button type="button" class="btn btn-perigo" id="mc-excluir">Excluir marca</button>' : ''}
              <button type="submit" class="btn btn-principal">${m0 ? 'Salvar dados' : 'Criar marca'}</button>
            </div>
          </details>
          ${m0 ? `
          <fieldset><legend>Conversas e follow-ups</legend>
            <div class="mc-nova-conversa">
              <div class="linha-campos">
                <label>Data<input type="date" id="cv-data" value="${hoje}"></label>
                <label>Tipo<select id="cv-tipo">${Object.entries(C.TIPOS_INTERACAO).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
                <label>Valor proposto (R$)<input type="number" step="0.01" min="0" inputmode="decimal" id="cv-valor"></label>
                <label>Follow-up em<input type="date" id="cv-fu"></label>
              </div>
              <label>O que foi conversado<textarea id="cv-resumo" rows="2" placeholder="ex.: mandei mídia kit e proposta de 2 vídeos"></textarea></label>
              <button type="button" class="btn" id="cv-salvar">Registrar conversa</button>
            </div>
            <div class="lista-pend" style="margin-top:10px">${r.conversas.map((i) => `<div class="pend ${i.followup && !i.followup_feito ? (i.followup < hoje ? 'atrasado' : 'proximo') : 'completar'}">
                <div class="pend-tx"><span class="ic" aria-hidden="true">${esc((C.TIPOS_INTERACAO[i.tipo] || '?')[0])}</span><span><b>${dataBR(i.data)} · ${esc(C.TIPOS_INTERACAO[i.tipo] || i.tipo)}${i.valor_proposto ? ` · ${brl(i.valor_proposto)}` : ''}</b>
                  <span class="mc-resumo">${esc(i.resumo)}</span>
                  ${i.followup ? `<span>Follow-up ${dataBR(i.followup)}${i.followup_feito ? ' · feito ✓' : i.followup < hoje ? ' · atrasado' : ''}</span>` : ''}</span></div>
                ${i.followup ? `<button type="button" class="btn btn-acao" data-cv-fu="${i.id}">${i.followup_feito ? 'Reabrir' : 'Feito'}</button>` : ''}
                <button type="button" class="rm" data-cv-rm="${i.id}" aria-label="Apagar conversa">×</button>
              </div>`).join('') || '<p class="nota">Nenhuma conversa registrada ainda.</p>'}</div>
          </fieldset>
          <fieldset><legend>Parcerias (${r.parcerias.length})</legend>
            <div class="lista-pend">${r.parcerias.slice().sort((a, b) => String(b.data_fechamento).localeCompare(String(a.data_fechamento))).map((p) => UI.linhaParceria(p, C.contratado(p) ? brl(C.contratado(p)) : '', `${dataBR(p.data_fechamento)} · ${p.status}`)).join('') || '<p class="nota">Nenhuma parceria ainda. Quando fechar, use <b>Virar parceria</b>.</p>'}</div>
          </fieldset>
          ${bib.length ? `<fieldset><legend>Biblioteca (${bib.length})</legend><div class="lista-pend">${bib.map((b) => `<button type="button" class="item-lista" data-bib-abrir="${b.id}"><span><b>${esc(b.titulo)}</b><small>${esc(C.TIPOS_BIBLIOTECA[b.tipo] || b.tipo)}${b.arquivo_nome ? ' · ' + esc(b.arquivo_nome) : ''}</small></span><span>›</span></button>`).join('')}</div></fieldset>` : ''}` : ''}
        </div>
        <div class="form-rodape"><div></div><div class="dir"><button type="button" class="btn" data-fechar>Fechar</button></div></div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));

    // Contatos (vários por marca)
    const contEl = $('#mc-contatos', j);
    function desenharContatos() {
      contEl.innerHTML = m.contatos.map((c, i) => `<div class="mc-contato">
        <input data-ct="${i}" data-k="nome" value="${esc(c.nome ?? '')}" placeholder="Nome" aria-label="Nome do contato">
        <input data-ct="${i}" data-k="cargo" value="${esc(c.cargo ?? '')}" placeholder="Cargo" aria-label="Cargo">
        <input data-ct="${i}" data-k="email" type="email" value="${esc(c.email ?? '')}" placeholder="E-mail" aria-label="E-mail">
        <input data-ct="${i}" data-k="telefone" type="tel" value="${esc(c.telefone ?? '')}" placeholder="WhatsApp / telefone" aria-label="Telefone">
        <button type="button" class="rm" data-ct-rm="${i}" aria-label="Remover contato">×</button>
      </div>`).join('') || '<p class="nota" style="margin:0 0 6px">Nenhum contato.</p>';
    }
    contEl.addEventListener('input', (e) => { const i = e.target.dataset.ct; if (i != null) m.contatos[i][e.target.dataset.k] = e.target.value; });
    contEl.addEventListener('click', (e) => { const i = e.target.dataset.ctRm; if (i != null) { m.contatos.splice(Number(i), 1); desenharContatos(); } });
    $('#mc-add-contato', j).addEventListener('click', () => { m.contatos.push({ nome: '', cargo: '', email: '', telefone: '' }); desenharContatos(); });
    desenharContatos();

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (UI.somenteLeitura) { alert(UI.SEM_INTERNET); return; }
      const nome = f.nome.value.trim(); if (!nome) { alert('Escreva o nome da marca.'); f.nome.focus(); return; }
      const reg = { ...m, nome, etapa: f.etapa.value, segmento: f.segmento.value.trim() || null, instagram: f.instagram.value.trim() || null,
        site: f.site.value.trim() || null, observacoes: f.observacoes.value.trim() || null,
        contatos: m.contatos.map((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, String(v || '').trim()]))).filter((c) => c.nome || c.email || c.telefone) };
      try {
        const salvo = await S.salvarMarca(reg);
        await UI.recarregar(); UI.render(); aviso(m0 ? 'Marca salva.' : 'Marca criada.');
        abrirMarca(salvo.id);
      } catch (err) { alert('Não foi possível salvar: ' + err.message); }
    });
    if (!m0) { if (!j.open) j.showModal(); f.nome.focus(); return; }

    // Conversas
    $('#cv-salvar', j).addEventListener('click', async () => {
      const resumo = $('#cv-resumo', j).value.trim();
      if (!resumo) { alert('Escreva o que foi conversado.'); $('#cv-resumo', j).focus(); return; }
      const reg = { marca_id: id, data: $('#cv-data', j).value || hoje, tipo: $('#cv-tipo', j).value, resumo,
        valor_proposto: numCampo($('#cv-valor', j).value), followup: $('#cv-fu', j).value || null, followup_feito: false };
      if (await UI.executar(() => S.salvarItem('interacoes', reg), 'Conversa registrada.')) abrirMarca(id);
    });
    $$('[data-cv-fu]', j).forEach((b) => b.addEventListener('click', async () => {
      const i = UI.dados.interacoes.find((x) => x.id === b.dataset.cvFu);
      if (await UI.executar(() => S.salvarItem('interacoes', { ...i, followup_feito: !i.followup_feito }), i.followup_feito ? 'Follow-up reaberto.' : 'Follow-up feito.')) abrirMarca(id);
    }));
    $$('[data-cv-rm]', j).forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Apagar esta conversa do histórico?')) return;
      if (await UI.executar(() => S.excluirItem('interacoes', b.dataset.cvRm), 'Conversa apagada.')) abrirMarca(id);
    }));
    $('#mc-virar', j).addEventListener('click', () => {
      const atual = marca(id);
      UI.abrirFormulario(null, {
        modelo: C.modeloParceria(atual, r.conversas, hoje),
        aoSalvar: async () => { if (atual.etapa !== 'parceira') await S.salvarMarca({ ...atual, etapa: 'parceira' }); },
      });
    });
    $('#mc-bib', j).addEventListener('click', () => UI.abrirItemBiblioteca(null, { marca_id: id }));
    $('#mc-excluir', j).addEventListener('click', async () => {
      if (r.parcerias.length) { alert(`${m0.nome} tem ${r.parcerias.length} parceria${r.parcerias.length === 1 ? '' : 's'}. Para excluir a marca, exclua essas parcerias antes (ou troque o nome da marca nelas).`); return; }
      if (!confirm(`Excluir a marca ${m0.nome} e as conversas dela? Itens da biblioteca continuam, só sem a marca.`)) return;
      j.close();
      await UI.executar(() => S.excluirItem('marcas', id), 'Marca excluída.');
    });
    if (!j.open) j.showModal();
    $('.form-corpo', j).scrollTop = 0;
  }

  Object.assign(UI, { telaMarcas, ligarMarcas, abrirMarca });
})(window.UI);
