/* Tela Produção: funil (cada vídeo/story/foto por etapa, arrastando no computador)
   e calendário editorial (o que vai ao ar em cada dia, com horário, rede e legenda). */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, dataBR, salvarPrefs } = UI;

  const REDES = ['Instagram', 'TikTok', 'YouTube', 'Kwai', 'Pinterest', 'Só para a marca'];
  const temFase2 = () => S.modo === 'local' || !!S.temFase2;
  const pad = (n) => String(n).padStart(2, '0');
  const dt = (s) => new Date(s + 'T12:00:00');
  const DIAS_POSTADO = 30; // no funil, a coluna "Postado" mostra só o último mês

  function estado() {
    const p = UI.prefs;
    if (!['funil', 'editorial'].includes(p.prVista)) p.prVista = 'funil';
    if (!['todos', ...Object.keys(C.TIPOS_CONTEUDO)].includes(p.prTipo)) p.prTipo = 'todos';
    if (!p.prMes) p.prMes = C.hojeISO().slice(0, 7);
    return p;
  }
  // Conteúdos de parcerias em andamento (canceladas ficam de fora), com a parceria junto.
  function itens() {
    const porId = new Map(UI.dados.parcerias.map((p) => [p.id, p]));
    const tipo = UI.prefs.prTipo;
    return (UI.dados.conteudos || []).map((c) => ({ c, p: porId.get(c.parceria_id) }))
      .filter((x) => x.p && C.ativa(x.p) && (tipo === 'todos' || x.c.tipo === tipo));
  }
  const rotulo = (c) => C.rotuloConteudo(c, UI.dados.conteudos);
  const hora = (c) => (c.postagem_hora ? String(c.postagem_hora).slice(0, 5) : '');

  /* ---------- funil ---------- */
  function htmlCartao({ c, p }) {
    const hoje = C.hojeISO();
    const m = C.marcoConteudo(c);
    const quando = c.etapa === 'postado'
      ? `postado ${dataBR(c.postado_em).slice(0, 5)}`
      : m ? `${{ gravar: 'gravar', entregar: 'entregar', postar: 'postar' }[m.acao]} ${m.data === hoje ? 'hoje' : dataBR(m.data).slice(0, 5)}` : 'sem data';
    const atrasado = m && m.data < hoje;
    const prox = C.proximaEtapa(c);
    return `<div class="fn-card ${atrasado ? 'atrasado' : ''}" draggable="${UI.somenteLeitura ? 'false' : 'true'}" data-cont="${c.id}">
      <button type="button" class="fn-tx" data-editar-cont="${c.id}">
        <b>${esc(p.marca)}</b>
        <span>${esc(rotulo(c))} · <span class="${atrasado ? 'txt-atraso' : ''}">${esc(quando)}</span></span>
        ${c.rede || hora(c) ? `<small>${esc([c.rede, hora(c)].filter(Boolean).join(' · '))}</small>` : ''}
      </button>
      ${prox ? `<button type="button" class="fn-av" data-acao="avancar" data-id="${c.id}" aria-label="Passar para ${esc(C.NOME_ETAPA[prox])}" title="Passar para ${esc(C.NOME_ETAPA[prox])}">›</button>` : ''}
    </div>`;
  }
  function htmlFunil() {
    const lista = itens();
    const limite = C.addDias(C.hojeISO(), -DIAS_POSTADO);
    const ordenar = (a, b) => String((C.marcoConteudo(a.c) || {}).data || '9999').localeCompare(String((C.marcoConteudo(b.c) || {}).data || '9999'))
      || a.p.marca.localeCompare(b.p.marca);
    const colunas = C.ETAPAS.map(([k, nome]) => {
      let l = lista.filter((x) => x.c.etapa === k);
      let antigos = 0;
      if (k === 'postado') {
        const recentes = l.filter((x) => !x.c.postado_em || x.c.postado_em >= limite);
        antigos = l.length - recentes.length;
        l = recentes.sort((a, b) => String(b.c.postado_em).localeCompare(String(a.c.postado_em)));
      } else l.sort(ordenar);
      return `<section class="fn-col" data-coluna="${k}" aria-label="${esc(nome)}">
        <h4>${esc(nome)} <span class="num">${l.length}</span></h4>
        <div class="fn-lista">${l.map(htmlCartao).join('') || '<p class="fn-vazio">—</p>'}</div>
        ${antigos ? `<p class="dica-peq">+ ${antigos} postado${antigos === 1 ? '' : 's'} há mais de ${DIAS_POSTADO} dias</p>` : ''}
      </section>`;
    }).join('');
    const sem = C.producaoPorEtapa(UI.dados).semDetalhar.length;
    return `
      ${lista.length ? '' : `<div class="caixa-info"><h3>Nenhum conteúdo detalhado ainda</h3><p>Abra uma parceria e toque em <b>Criar a partir das quantidades</b>: cada vídeo, story e foto vira um cartão aqui.</p></div>`}
      <p class="dica-peq fn-ajuda">No computador, arraste o cartão para outra coluna. No celular, toque em <b>›</b> para passar para a próxima etapa ou toque no cartão para escolher qualquer etapa.</p>
      <div class="fn-quadro">${colunas}</div>
      ${sem ? `<p class="dica-peq"><a href="#" id="pr-sem-detalhar">${sem} parceria${sem === 1 ? '' : 's'} em andamento ainda sem conteúdos detalhados ›</a></p>` : ''}`;
  }

  /* ---------- calendário editorial ---------- */
  function htmlEditorial() {
    const p = UI.prefs;
    const [a, m] = p.prMes.split('-').map(Number);
    const ini = `${a}-${pad(m)}-01`; const fim = `${a}-${pad(m)}-${pad(new Date(a, m, 0).getDate())}`;
    const tipo = p.prTipo;
    const posts = C.editorial(UI.dados, ini, fim).filter((x) => tipo === 'todos' || x.c.tipo === tipo);
    const hoje = C.hojeISO();
    const porDia = new Map(); posts.forEach((x) => { if (!porDia.has(x.data)) porDia.set(x.data, []); porDia.get(x.data).push(x); });
    const nPost = posts.filter((x) => x.postado).length;
    const atrasados = posts.filter((x) => !x.postado && x.data < hoje).length;
    const semHora = posts.filter((x) => !x.postado && !x.hora).length;
    const semData = itens().filter((x) => x.c.etapa !== 'postado' && !x.c.postado_em && !x.c.postagem_prevista);
    const titulo = dt(ini).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const linha = (x) => {
      const status = x.postado ? '<span class="etq st-final">Postado</span>'
        : x.data < hoje ? '<span class="etq st-atraso">Atrasado</span>'
          : C.conteudoPronto(x.c) ? '<span class="etq st-espera">Pronto</span>'
            : `<span class="etq">Em ${esc(C.NOME_ETAPA[x.c.etapa].toLowerCase())}</span>`;
      const leg = x.c.legenda ? esc(String(x.c.legenda).slice(0, 110)) + (String(x.c.legenda).length > 110 ? '…' : '') : '';
      return `<div class="ed-post ${x.postado ? 'feito' : ''}">
        <button type="button" class="ed-tx" data-editar-cont="${x.c.id}">
          <span class="ed-hora num">${esc(x.hora || '--:--')}</span>
          <span><b>${esc(x.p.marca)}</b> · ${esc(rotulo(x.c))}${x.c.rede ? ` · ${esc(x.c.rede)}` : ''}
            ${leg ? `<span class="ed-leg">${leg}</span>` : ''}</span>
        </button>
        <span class="ed-lado">${status}${x.c.legenda ? `<button type="button" class="btn-texto" data-copiar-legenda="${x.c.id}">Copiar legenda</button>` : ''}</span>
      </div>`;
    };
    const dias = [...porDia.keys()].sort();
    return `
      <div class="ag-nav">
        <button type="button" class="btn" data-pr-mes="-1" aria-label="Mês anterior">‹</button>
        <h3>${esc(titulo.charAt(0).toUpperCase() + titulo.slice(1))}</h3>
        <button type="button" class="btn" data-pr-mes="1" aria-label="Próximo mês">›</button>
        <button type="button" class="btn" id="pr-mes-hoje">Este mês</button>
      </div>
      <p class="dica-peq">${posts.length} postage${posts.length === 1 ? 'm' : 'ns'} no mês · ${nPost} feita${nPost === 1 ? '' : 's'}${atrasados ? ` · <b class="txt-atraso">${atrasados} atrasada${atrasados === 1 ? '' : 's'}</b>` : ''}${temFase2() && semHora ? ` · ${semHora} sem horário` : ''}</p>
      ${dias.length ? dias.map((d) => `<div class="ag-dia ${d === hoje ? 'hoje' : ''}">
          <div class="ag-dia-cab"><h4>${esc(dt(d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (x) => x.toUpperCase()))}${d === hoje ? ' <span class="etq st-espera">hoje</span>' : ''}</h4></div>
          <div class="lista-pend">${porDia.get(d).map(linha).join('')}</div>
        </div>`).join('') : '<div class="vazio">Nenhuma postagem marcada neste mês. Coloque a data de postagem nos conteúdos (toque num cartão do Funil).</div>'}
      ${semData.length ? `<p class="dica-peq"><a href="#" id="pr-sem-data">${semData.length} conteúdo${semData.length === 1 ? '' : 's'} sem data de postagem ›</a></p>` : ''}`;
  }

  function telaProducao() {
    const p = estado();
    return `
      <div class="cabecalho-secao">
        <div><h2>Produção</h2><p class="dica">${p.prVista === 'funil' ? 'Cada vídeo, story e foto pela etapa em que está' : 'O que vai ao ar em cada dia'}</p></div>
        <div class="controles">
          <div class="alternar" role="group" aria-label="Visualização">
            ${[['funil', 'Funil'], ['editorial', 'Calendário']].map(([v, t]) => `<button type="button" data-pr-vista="${v}" class="${p.prVista === v ? 'ativa' : ''}">${t}</button>`).join('')}
          </div>
          <select class="ctl" id="pr-tipo" aria-label="Tipo de conteúdo">
            <option value="todos">Todos os tipos</option>
            ${Object.entries(C.TIPOS_CONTEUDO).map(([k, t]) => `<option value="${k}" ${p.prTipo === k ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
      </div>
      ${p.prVista === 'funil' ? htmlFunil() : htmlEditorial()}`;
  }

  /* ---------- mudar etapa (arrastar) e editar um conteúdo ---------- */
  async function mudarEtapa(id, etapa) {
    const c = (UI.dados.conteudos || []).find((x) => x.id === id);
    if (!c || c.etapa === etapa) return;
    const p = UI.dados.parcerias.find((x) => x.id === c.parceria_id);
    const volta = UI.fotoParceria(p.id);
    const r = C.acaoMudarEtapa(p, UI.contsDe(p.id), id, etapa);
    if (await UI.executar(() => S.salvarParceria(r.p, UI.pagsDe(p.id), r.conts)))
      UI.avisoDesfazer(`${rotulo(c)} de ${p.marca}: ${C.NOME_ETAPA[etapa]}.`, volta);
  }

  function abrirConteudo(id) {
    const original = (UI.dados.conteudos || []).find((x) => x.id === id); if (!original) return;
    const p = UI.dados.parcerias.find((x) => x.id === original.parceria_id);
    const c = { ...original };
    const f2 = temFase2();
    const opRede = [...new Set([...REDES, c.rede].filter(Boolean))];
    const j = $('#janela');
    j.innerHTML = `
      <form class="form form-curto" novalidate>
        <div class="form-topo"><h2>${esc(rotulo(c))} · ${esc(p.marca)}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <div class="linha-campos">
            <label>Tipo<select name="tipo">${Object.entries(C.TIPOS_CONTEUDO).map(([k, t]) => `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
            <label>Título (opcional)<input name="titulo" value="${esc(c.titulo ?? '')}" placeholder="${esc(rotulo({ ...c, titulo: null }))}"></label>
          </div>
          <label>Etapa<select name="etapa">${C.ETAPAS.map(([k, t]) => `<option value="${k}" ${c.etapa === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <div class="linha-campos">
            <label>Gravar em<input type="date" name="gravacao_prevista" value="${c.gravacao_prevista ?? ''}"></label>
            <label>Entregar em<input type="date" name="entrega_prevista" value="${c.entrega_prevista ?? ''}"></label>
          </div>
          <div class="linha-campos">
            <label>Postar em<input type="date" name="postagem_prevista" value="${c.postagem_prevista ?? ''}"></label>
            ${f2 ? `<label>Horário<input type="time" name="postagem_hora" value="${hora(c)}"></label>` : ''}
          </div>
          <div class="linha-campos">
            ${f2 ? `<label>Rede<select name="rede"><option value="">—</option>${opRede.map((r) => `<option ${c.rede === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>` : ''}
            <label>Postado em<input type="date" name="postado_em" value="${c.postado_em ?? ''}"></label>
          </div>
          <label>Link do post ou do arquivo<input type="url" name="link" value="${esc(c.link ?? '')}" placeholder="https://"></label>
          ${f2 ? `<label>Legenda<textarea name="legenda" rows="5">${esc(c.legenda ?? '')}</textarea><small class="nota" id="leg-conta"></small></label>` : ''}
          <label>Observações<textarea name="observacoes" rows="2">${esc(c.observacoes ?? '')}</textarea></label>
          ${f2 ? '' : '<p class="nota">Horário, rede e legenda aparecem depois que a atualização do banco (migração 003) for aplicada.</p>'}
        </div>
        <div class="form-rodape">
          <div><button type="button" class="btn" data-acao="abrir" data-id="${p.id}">Abrir parceria</button></div>
          <div class="dir"><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar</button></div>
        </div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    const contar = () => { if (f.legenda) $('#leg-conta', j).textContent = `${f.legenda.value.length} caracteres`; };
    if (f.legenda) { f.legenda.addEventListener('input', contar); contar(); }
    // Mesmas regras do formulário: postado ganha data; com data de postado, a etapa vira "Postado".
    f.etapa.addEventListener('change', () => {
      if (f.etapa.value === 'postado' && !f.postado_em.value) f.postado_em.value = C.hojeISO();
      if (f.etapa.value !== 'postado') f.postado_em.value = '';
    });
    f.postado_em.addEventListener('change', () => { if (f.postado_em.value) f.etapa.value = 'postado'; });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const novo = {
        ...c, tipo: f.tipo.value, titulo: f.titulo.value.trim() || null, etapa: f.etapa.value,
        gravacao_prevista: f.gravacao_prevista.value || null, entrega_prevista: f.entrega_prevista.value || null,
        postagem_prevista: f.postagem_prevista.value || null, postado_em: f.postado_em.value || null,
        link: f.link.value.trim() || null, observacoes: f.observacoes.value.trim() || null,
      };
      if (f2) Object.assign(novo, { postagem_hora: f.postagem_hora.value || null, rede: f.rede.value || null, legenda: f.legenda.value.trim() ? f.legenda.value : null });
      if (novo.etapa === 'postado' && !novo.postado_em) novo.postado_em = C.hojeISO();
      const conts = UI.contsDe(p.id).map((x) => (x.id === c.id ? novo : x));
      const volta = UI.fotoParceria(p.id);
      j.close();
      if (await UI.executar(() => S.salvarParceria({ ...p, status: C.statusPelosConteudos(p, conts) }, UI.pagsDe(p.id), conts)))
        UI.avisoDesfazer(`${rotulo(novo)} de ${p.marca} salvo.`, volta);
    });
    if (!j.open) j.showModal();
    $('.form-corpo', j).scrollTop = 0;
  }

  function ligarProducao() {
    const p = UI.prefs;
    const mudar = () => { salvarPrefs(); UI.render(); };
    $$('[data-pr-vista]').forEach((b) => b.addEventListener('click', () => { p.prVista = b.dataset.prVista; mudar(); }));
    $('#pr-tipo').addEventListener('change', (e) => { p.prTipo = e.target.value; mudar(); });
    $$('[data-pr-mes]').forEach((b) => b.addEventListener('click', () => {
      let [a, m] = p.prMes.split('-').map(Number); m += Number(b.dataset.prMes);
      if (m < 1) { m = 12; a--; } if (m > 12) { m = 1; a++; }
      p.prMes = `${a}-${pad(m)}`; mudar();
    }));
    if ($('#pr-mes-hoje')) $('#pr-mes-hoje').addEventListener('click', () => { p.prMes = C.hojeISO().slice(0, 7); mudar(); });
    const semDet = $('#pr-sem-detalhar');
    if (semDet) semDet.addEventListener('click', (e) => {
      e.preventDefault();
      UI.abrirLista('Entregas para detalhar', 'Abra a parceria e toque em <b>Criar a partir das quantidades</b>.', C.producaoPorEtapa(UI.dados).semDetalhar.map((x) => UI.linhaParceria(x)).join(''));
    });
    const semData = $('#pr-sem-data');
    if (semData) semData.addEventListener('click', (e) => {
      e.preventDefault();
      const l = itens().filter((x) => x.c.etapa !== 'postado' && !x.c.postado_em && !x.c.postagem_prevista);
      UI.abrirLista('Sem data de postagem', 'Toque para marcar quando vai ao ar.', l.map((x) => `<button type="button" class="item-lista" data-editar-cont="${x.c.id}"><span><b>${esc(x.p.marca)}</b><small>${esc(rotulo(x.c))} · ${esc(C.NOME_ETAPA[x.c.etapa])}</small></span><span>›</span></button>`).join(''));
    });

    // Arrastar e soltar (computador). No celular o toque abre o cartão.
    let arrastando = null;
    $$('.fn-card[draggable=true]').forEach((el) => {
      el.addEventListener('dragstart', (e) => { arrastando = el.dataset.cont; el.classList.add('arrastando'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arrastando); });
      el.addEventListener('dragend', () => { el.classList.remove('arrastando'); $$('.fn-col.alvo').forEach((x) => x.classList.remove('alvo')); });
    });
    $$('.fn-col').forEach((col) => {
      col.addEventListener('dragover', (e) => { if (!arrastando) return; e.preventDefault(); col.classList.add('alvo'); });
      col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('alvo'); });
      col.addEventListener('drop', (e) => {
        e.preventDefault(); col.classList.remove('alvo');
        const id = arrastando || e.dataTransfer.getData('text/plain'); arrastando = null;
        if (id) mudarEtapa(id, col.dataset.coluna);
      });
    });
  }

  // Cartões e linhas de conteúdo abrem a edição em qualquer tela (inclusive dentro de listas).
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-editar-cont]');
    if (b) { e.preventDefault(); abrirConteudo(b.dataset.editarCont); return; }
    const cp = e.target.closest('[data-copiar-legenda]');
    if (cp) {
      const c = (UI.dados.conteudos || []).find((x) => x.id === cp.dataset.copiarLegenda);
      try { await navigator.clipboard.writeText(c.legenda || ''); UI.aviso('Legenda copiada.'); } catch { UI.aviso('Não foi possível copiar. Abra o conteúdo e copie pelo campo.'); }
    }
  });

  Object.assign(UI, { telaProducao, ligarProducao, abrirConteudo, mudarEtapa, temFase2, REDES });
})(window.UI);
