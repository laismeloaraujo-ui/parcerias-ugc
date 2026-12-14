/* Tela Direitos de uso: o que a marca pode fazer com o seu conteúdo e até quando.
   Avisa o que venceu, o que vence em breve e o que está sem prazo (nunca trata como ilimitado).
   Renovar cria um novo período ligado ao anterior (fica o histórico). */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, brl, dataBR, numCampo } = UI;

  const GRUPOS = [['vencido', 'Venceram (renovar ou encerrar)'], ['vence_breve', `Vencem nos próximos ${C.DIAS_AVISO_DIREITO} dias`], ['sem_prazo', 'Prazo não informado (confirme com a marca)'],
    ['ativo', 'Em vigor'], ['futuro', 'Ainda vão começar']];
  const CLS = { vencido: 'st-atraso', vence_breve: 'st-espera', sem_prazo: 'st-espera', ativo: 'st-final', futuro: '', renovado: '', encerrado: 'st-cancel' };
  const periodo = (dr) => (dr.fim ? `${dr.inicio ? dataBR(dr.inicio) + ' a ' : 'até '}${dataBR(dr.fim)}` : `${dr.inicio ? 'desde ' + dataBR(dr.inicio) + ' · ' : ''}prazo não informado`);
  const conteudo = (id) => (UI.dados.conteudos || []).find((c) => c.id === id);

  function linha(x) {
    const c = x.dr.conteudo_id ? conteudo(x.dr.conteudo_id) : null;
    const pode = ['vencido', 'vence_breve', 'ativo'].includes(x.status);
    return `<div class="pend ${{ vencido: 'atrasado', vence_breve: 'proximo', sem_prazo: 'sem-data' }[x.status] || 'completar'}">
      <button type="button" class="pend-tx" data-acao="direito" data-id="${x.dr.id}"><span class="ic" aria-hidden="true">©</span><span>
        <b>${esc(x.p.marca)}${c ? ' · ' + esc(C.rotuloConteudo(c, UI.dados.conteudos)) : ''}</b>
        <span>${esc((C.TIPOS_DIREITO[x.dr.tipo] || '').split(' (')[0])} · ${esc(periodo(x.dr))}${x.dr.valor ? ' · ' + brl(x.dr.valor) : ''}${x.dr.renovacao_de ? ' · renovação' : ''}</span>
        ${x.dr.descricao ? `<span>${esc(x.dr.descricao)}</span>` : ''}</span></button>
      <span class="etq ${CLS[x.status]}">${esc(C.NOME_STATUS_DIREITO[x.status])}</span>
      ${pode ? `<button type="button" class="btn btn-acao" data-dr-renovar="${x.dr.id}">Renovar</button>` : ''}
      ${x.status === 'vencido' ? `<button type="button" class="btn btn-acao" data-dr-encerrar="${x.dr.id}">Encerrar</button>` : ''}
    </div>`;
  }

  function telaDireitos() {
    if (!UI.temFase3()) return `<div class="cabecalho-secao"><div><h2>Direitos de uso</h2></div></div><div class="caixa-info"><h3>Falta a atualização do banco</h3><p>Esta parte precisa da migração 004 no Supabase.</p></div>`;
    const todos = C.direitosComStatus(UI.dados);
    const ord = (a, b) => String(a.dr.fim || '9999').localeCompare(String(b.dr.fim || '9999')) || a.p.marca.localeCompare(b.p.marca);
    const hist = todos.filter((x) => ['renovado', 'encerrado'].includes(x.status)).sort((a, b) => String(b.dr.fim || '').localeCompare(String(a.dr.fim || '')));
    return `
      <div class="cabecalho-secao">
        <div><h2>Direitos de uso</h2><p class="dica">Até quando cada marca pode usar o seu conteúdo (anúncios, whitelisting, perfil da marca)</p></div>
        <div class="controles"><button type="button" class="btn btn-principal" id="dr-novo">+ Direito de uso</button></div>
      </div>
      ${todos.length ? '' : '<div class="caixa-info"><h3>Nenhum direito de uso registrado</h3><p>Quando uma marca pedir para usar seu vídeo em anúncio ou no perfil dela, registre aqui com o prazo. O app avisa antes de vencer.</p></div>'}
      ${GRUPOS.map(([g, nome]) => { const l = todos.filter((x) => x.status === g).sort(ord); return l.length ? `<div class="grupo-pend"><h4>${esc(nome)} <span class="cont">${l.length}</span></h4><div class="lista-pend">${l.map(linha).join('')}</div></div>` : ''; }).join('')}
      ${hist.length ? `<details class="grupo-pend"><summary>Histórico: renovados e encerrados <span class="cont">${hist.length}</span></summary><div class="lista-pend">${hist.map(linha).join('')}</div></details>` : ''}`;
  }
  function ligarDireitos() {
    if (!UI.temFase3()) return;
    $('#dr-novo').addEventListener('click', () => abrirDireito(null));
  }

  async function encerrar(id) {
    const dr = UI.dados.direitos_uso.find((x) => x.id === id); if (!dr) return;
    const antes = { ...dr };
    if (await UI.executar(() => S.salvarItem('direitos_uso', { ...dr, encerrado: true })))
      UI.avisoDesfazer('Direito de uso encerrado.', () => S.salvarItem('direitos_uso', antes));
  }

  /* ---------- um direito de uso ---------- */
  function abrirDireito(dr, modelo = {}) {
    if (!UI.temFase3()) { alert('Esta parte precisa da atualização do banco (migração 004).'); return; }
    const x = dr ? { ...dr } : { tipo: 'anuncio', ...modelo };
    const novo = !dr;
    const anterior = x.renovacao_de ? UI.dados.direitos_uso.find((d) => d.id === x.renovacao_de) : null;
    const parcerias = UI.dados.parcerias.filter((p) => C.ativa(p) || p.id === x.parceria_id).sort((a, b) => String(b.data_fechamento).localeCompare(String(a.data_fechamento)));
    const opConteudos = (pid) => (UI.dados.conteudos || []).filter((c) => c.parceria_id === pid)
      .map((c) => `<option value="${c.id}" ${x.conteudo_id === c.id ? 'selected' : ''}>${esc(C.rotuloConteudo(c, UI.dados.conteudos))}</option>`).join('');
    const status = dr ? C.statusDireito(dr, UI.dados.direitos_uso) : null;
    const j = $('#janela');
    j.innerHTML = `
      <form class="form form-curto" novalidate>
        <div class="form-topo"><h2>${novo ? (x.renovacao_de ? 'Renovar direito de uso' : 'Novo direito de uso') : 'Direito de uso'}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          ${status ? `<p style="margin:10px 0"><span class="etq ${CLS[status]}">${esc(C.NOME_STATUS_DIREITO[status])}</span></p>` : ''}
          ${anterior ? `<p class="nota" style="margin:10px 0">Renovação do período ${esc(periodo(anterior))}.</p>` : ''}
          <label>Parceria *<select name="parceria_id" required><option value="">Escolha</option>${parcerias.map((p) => `<option value="${p.id}" ${x.parceria_id === p.id ? 'selected' : ''}>${esc(p.marca)} · ${dataBR(p.data_fechamento)}</option>`).join('')}</select></label>
          <div class="linha-campos">
            <label>Conteúdo (opcional)<select name="conteudo_id"><option value="">Todos da parceria</option>${opConteudos(x.parceria_id)}</select></label>
            <label>Tipo de uso<select name="tipo">${Object.entries(C.TIPOS_DIREITO).map(([k, t]) => `<option value="${k}" ${x.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          </div>
          <label>Descrição<input name="descricao" value="${esc(x.descricao ?? '')}" placeholder="ex.: anúncios no Meta Ads, sem edição do áudio"></label>
          <div class="linha-campos">
            <label>Começa em<input type="date" name="inicio" value="${x.inicio ?? ''}"></label>
            <label>Termina em<input type="date" name="fim" value="${x.fim ?? ''}"></label>
            <label>Valor cobrado (R$)<input type="number" step="0.01" min="0" inputmode="decimal" name="valor" value="${x.valor ?? ''}"></label>
          </div>
          <p class="nota">Sem data de término, fica como <b>prazo não informado</b> (o app nunca considera uso ilimitado) e aparece em "O que preciso resolver" até você confirmar. O valor é só informativo: o dinheiro conta no faturamento quando você registra o recebimento na parceria.</p>
          <label>Observações<textarea name="observacoes" rows="2">${esc(x.observacoes ?? '')}</textarea></label>
          ${novo ? '' : `<label class="check"><input type="checkbox" name="encerrado" ${x.encerrado ? 'checked' : ''}> A marca parou de usar (encerrado)</label>`}
        </div>
        <div class="form-rodape">
          <div>${novo ? '' : '<button type="button" class="btn btn-perigo" id="dr-excluir">Excluir</button>'}</div>
          <div class="dir">${!novo && ['vencido', 'vence_breve', 'ativo'].includes(status) ? '<button type="button" class="btn" id="dr-renovar">Renovar</button>' : ''}<button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar</button></div>
        </div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    f.parceria_id.addEventListener('change', () => { x.conteudo_id = null; f.conteudo_id.innerHTML = '<option value="">Todos da parceria</option>' + opConteudos(f.parceria_id.value); });
    if ($('#dr-renovar', j)) $('#dr-renovar', j).addEventListener('click', () => abrirDireito(null, C.modeloRenovacao(dr)));
    if ($('#dr-excluir', j)) $('#dr-excluir', j).addEventListener('click', async () => {
      if (!confirm('Excluir este direito de uso? Se for o período de uma renovação, o histórico perde esse elo.')) return;
      j.close(); await UI.executar(() => S.excluirItem('direitos_uso', dr.id), 'Direito de uso excluído.');
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!f.parceria_id.value) { alert('Escolha a parceria.'); return; }
      if (f.inicio.value && f.fim.value && f.fim.value < f.inicio.value) { alert('A data de término é antes do começo.'); return; }
      const reg = { ...x, parceria_id: f.parceria_id.value, conteudo_id: f.conteudo_id.value || null, tipo: f.tipo.value,
        descricao: f.descricao.value.trim() || null, inicio: f.inicio.value || null, fim: f.fim.value || null, valor: numCampo(f.valor.value),
        observacoes: f.observacoes.value.trim() || null, encerrado: f.encerrado ? f.encerrado.checked : false, renovacao_de: x.renovacao_de || null };
      j.close();
      await UI.executar(() => S.salvarItem('direitos_uso', reg), novo ? (reg.renovacao_de ? 'Renovação registrada.' : 'Direito de uso registrado.') : 'Direito de uso salvo.');
    });
    if (!j.open) j.showModal();
    $('.form-corpo', j).scrollTop = 0;
  }

  function abrirDireitosDaParceria(pid) {
    const p = UI.dados.parcerias.find((x) => x.id === pid);
    const l = C.direitosComStatus(UI.dados).filter((x) => x.p.id === pid);
    UI.abrirLista(`Direitos de uso · ${p.marca}`, 'Até quando a marca pode usar o seu conteúdo.',
      `<button type="button" class="btn" data-dr-novo-parceria="${pid}" style="margin-bottom:8px">+ Direito de uso</button>` + (l.map(linha).join('') || '<p class="nota">Nenhum direito de uso registrado para esta parceria.</p>'));
  }

  document.addEventListener('click', (e) => {
    const r = e.target.closest('[data-dr-renovar]');
    if (r) { const dr = UI.dados.direitos_uso.find((x) => x.id === r.dataset.drRenovar); if (dr) abrirDireito(null, C.modeloRenovacao(dr)); return; }
    const en = e.target.closest('[data-dr-encerrar]');
    if (en) { if ($('#janela').open) $('#janela').close(); encerrar(en.dataset.drEncerrar); return; }
    const n = e.target.closest('[data-dr-novo-parceria]');
    if (n) abrirDireito(null, { parceria_id: n.dataset.drNovoParceria });
  });

  Object.assign(UI, { telaDireitos, ligarDireitos, abrirDireito, abrirDireitosDaParceria });
})(window.UI);
