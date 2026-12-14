/* Tela Biblioteca: briefings, roteiros, referências, legendas, contratos e arquivos,
   ligados (se quiser) a uma marca e a uma parceria. Com busca. Arquivos ficam numa pasta privada. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, dataBR, aviso, salvarPrefs } = UI;

  const tamanho = (n) => (!n ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`);
  const SIGLA = { briefing: 'B', roteiro: 'R', referencia: 'Rf', legenda: 'L', contrato: 'C', arquivo: 'A', outro: '•' };

  function telaBiblioteca() {
    if (!UI.temFase3()) return `<div class="cabecalho-secao"><div><h2>Biblioteca</h2></div></div><div class="caixa-info"><h3>Falta a atualização do banco</h3><p>Esta parte precisa da migração 004 no Supabase.</p></div>`;
    const p = UI.prefs;
    if (!['todos', ...Object.keys(C.TIPOS_BIBLIOTECA)].includes(p.bbTipo)) p.bbTipo = 'todos';
    const total = (UI.dados.biblioteca || []).length;
    return `
      <div class="cabecalho-secao">
        <div><h2>Biblioteca</h2><p class="dica">${total} ite${total === 1 ? 'm' : 'ns'} · briefings, roteiros, referências, legendas e arquivos</p></div>
        <div class="controles">
          <input class="ctl" type="search" id="bb-busca" placeholder="Buscar (título, texto, marca)" aria-label="Buscar na biblioteca" value="${esc(UI.bbBusca || '')}">
          <select class="ctl" id="bb-tipo" aria-label="Tipo"><option value="todos">Todos os tipos</option>${Object.entries(C.TIPOS_BIBLIOTECA).map(([k, t]) => `<option value="${k}" ${p.bbTipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
          <button type="button" class="btn btn-principal" id="bb-novo">+ Item</button>
        </div>
      </div>
      <div class="lista-pend" id="bb-lista"></div>`;
  }
  function desenharLista() {
    const l = C.buscarBiblioteca(UI.dados, UI.bbBusca || '', UI.prefs.bbTipo);
    $('#bb-lista').innerHTML = l.map(({ b, m, p }) => `<button type="button" class="item-lista bb-item" data-bib-abrir="${b.id}">
        <span class="bb-sigla" aria-hidden="true">${SIGLA[b.tipo] || '•'}</span>
        <span class="bb-tx"><b>${esc(b.titulo)}</b>
          <small>${esc([C.TIPOS_BIBLIOTECA[b.tipo], m && m.nome, p && !m ? p.marca : '', b.arquivo_nome && `${b.arquivo_nome} (${tamanho(b.arquivo_tamanho)})`, b.link && 'link', dataBR(String(b.updated_at || b.created_at || '').slice(0, 10))].filter(Boolean).join(' · '))}</small>
          ${b.texto ? `<small class="bb-trecho">${esc(String(b.texto).slice(0, 140))}${String(b.texto).length > 140 ? '…' : ''}</small>` : ''}</span>
        <span>›</span></button>`).join('')
      || `<div class="vazio">${(UI.dados.biblioteca || []).length ? 'Nada encontrado com essa busca.' : 'Biblioteca vazia. Toque em <b>+ Item</b> para guardar um briefing, roteiro, legenda ou arquivo.'}</div>`;
  }
  function ligarBiblioteca() {
    if (!UI.temFase3()) return;
    desenharLista();
    $('#bb-busca').addEventListener('input', (e) => { UI.bbBusca = e.target.value; desenharLista(); });
    $('#bb-tipo').addEventListener('change', (e) => { UI.prefs.bbTipo = e.target.value; salvarPrefs(); desenharLista(); });
    $('#bb-novo').addEventListener('click', () => abrirItemBiblioteca(null));
  }

  /* ---------- um item ---------- */
  function abrirItemBiblioteca(item, modelo = {}) {
    if (!UI.temFase3()) { alert('Esta parte precisa da atualização do banco (migração 004).'); return; }
    const b = item ? { ...item } : { tipo: 'briefing', titulo: '', ...modelo };
    const novo = !item;
    const marcas = (UI.dados.marcas || []).slice().sort((a, c) => a.nome.localeCompare(c.nome, 'pt-BR'));
    const opParcerias = (marcaId) => UI.dados.parcerias.filter((p) => C.ativa(p) && (!marcaId || p.marca_id === marcaId || (!p.marca_id && marcas.find((m) => m.id === marcaId && C.chaveMarca(m.nome) === C.chaveMarca(p.marca)))))
      .sort((x, y) => String(y.data_fechamento).localeCompare(String(x.data_fechamento)))
      .map((p) => `<option value="${p.id}" ${b.parceria_id === p.id ? 'selected' : ''}>${esc(p.marca)} · ${dataBR(p.data_fechamento)}</option>`).join('');
    const nuvem = S.modo === 'nuvem';
    let arquivoNovo = null, tirarArquivo = false;
    const j = $('#janela');
    j.innerHTML = `
      <form class="form" novalidate>
        <div class="form-topo"><h2>${novo ? 'Novo item' : esc(b.titulo)}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <div class="linha-campos">
            <label>Tipo<select name="tipo">${Object.entries(C.TIPOS_BIBLIOTECA).map(([k, t]) => `<option value="${k}" ${b.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
            <label style="grid-column:span 2">Título *<input name="titulo" value="${esc(b.titulo)}" required></label>
          </div>
          <div class="linha-campos">
            <label>Marca<select name="marca_id"><option value="">—</option>${marcas.map((m) => `<option value="${m.id}" ${b.marca_id === m.id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label>
            <label>Parceria<select name="parceria_id"><option value="">—</option>${opParcerias(b.marca_id)}</select></label>
          </div>
          <label>Texto<textarea name="texto" rows="8" placeholder="Cole aqui o briefing, o roteiro ou a legenda">${esc(b.texto ?? '')}</textarea></label>
          <label>Link<input type="url" name="link" value="${esc(b.link ?? '')}" placeholder="https:// (Drive, Canva, post de referência...)"></label>
          <fieldset><legend>Arquivo</legend>
            <div id="bb-arquivo"></div>
            ${nuvem && !UI.liberado('arquivos') ? `<p class="nota">${UI.AVISO_PLANO.arquivos}</p>` : nuvem ? '<label>Enviar arquivo (até 20 MB)<input type="file" name="arquivo"></label><p class="nota">Fica numa pasta só sua. O backup guarda o item, mas não o arquivo.</p>'
              : '<p class="nota">Envio de arquivos só funciona com a sua conta (na nuvem).</p>'}
          </fieldset>
        </div>
        <div class="form-rodape">
          <div>${novo ? '' : '<button type="button" class="btn btn-perigo" id="bb-excluir">Excluir</button>'}</div>
          <div class="dir">${b.texto ? '<button type="button" class="btn" id="bb-copiar">Copiar texto</button>' : ''}<button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar</button></div>
        </div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((x) => x.addEventListener('click', () => j.close()));
    f.marca_id.addEventListener('change', () => { b.parceria_id = null; f.parceria_id.innerHTML = '<option value="">—</option>' + opParcerias(f.marca_id.value || null); });
    const arqEl = $('#bb-arquivo', j);
    function desenharArquivo() {
      if (arquivoNovo) arqEl.innerHTML = `<p class="nota">Vai enviar: <b>${esc(arquivoNovo.name)}</b> (${tamanho(arquivoNovo.size)})</p>`;
      else if (b.arquivo_path && !tirarArquivo) arqEl.innerHTML = `<div class="controles" style="margin-bottom:8px"><span><b>${esc(b.arquivo_nome || 'arquivo')}</b> <small>${tamanho(b.arquivo_tamanho)}</small></span>
          <button type="button" class="btn" data-arq="abrir">Abrir</button><button type="button" class="btn" data-arq="baixar">Baixar</button><button type="button" class="btn-texto" data-arq="tirar">Tirar arquivo</button></div>`;
      else arqEl.innerHTML = tirarArquivo ? '<p class="nota">O arquivo será apagado ao salvar.</p>' : '';
    }
    desenharArquivo();
    arqEl.addEventListener('click', async (e) => {
      const a = e.target.dataset.arq; if (!a) return;
      if (a === 'tirar') { tirarArquivo = true; desenharArquivo(); return; }
      // Abre a janela antes (o navegador do celular bloqueia janelas abertas depois de esperar).
      const w = a === 'abrir' ? window.open('', '_blank') : null;
      try {
        const url = await S.linkArquivo(b.arquivo_path, a === 'baixar');
        if (w) w.location = url; else { const l = document.createElement('a'); l.href = url; l.download = b.arquivo_nome || ''; document.body.appendChild(l); l.click(); l.remove(); }
      } catch (err) { if (w) w.close(); alert('Não foi possível abrir o arquivo: ' + err.message); }
    });
    if (f.arquivo) f.arquivo.addEventListener('change', () => {
      const a = f.arquivo.files[0] || null;
      if (a && a.size > 20 * 1024 * 1024) { alert('Arquivo maior que 20 MB. Use um link (Drive, por exemplo).'); f.arquivo.value = ''; return; }
      arquivoNovo = a; desenharArquivo();
    });
    if ($('#bb-copiar', j)) $('#bb-copiar', j).addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(f.texto.value); aviso('Texto copiado.'); } catch { aviso('Não foi possível copiar.'); }
    });
    if ($('#bb-excluir', j)) $('#bb-excluir', j).addEventListener('click', async () => {
      if (!confirm(`Excluir "${b.titulo}"${b.arquivo_path ? ' e o arquivo' : ''}?`)) return;
      j.close();
      await UI.executar(async () => { await S.excluirItem('biblioteca', b.id); if (b.arquivo_path) await S.apagarArquivo(b.arquivo_path).catch(() => {}); }, 'Item excluído.');
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (UI.somenteLeitura) { alert(UI.SEM_INTERNET); return; }
      const titulo = f.titulo.value.trim(); if (!titulo) { alert('Escreva um título.'); f.titulo.focus(); return; }
      const id = b.id || window.novoId();
      const reg = { ...b, id, tipo: f.tipo.value, titulo, marca_id: f.marca_id.value || null, parceria_id: f.parceria_id.value || null,
        texto: f.texto.value.trim() ? f.texto.value : null, link: f.link.value.trim() || null };
      const antigo = b.arquivo_path;
      const botao = $('[type=submit]', f); botao.disabled = true; botao.textContent = arquivoNovo ? 'Enviando…' : 'Salvando…';
      let enviado = null;
      try {
        if (arquivoNovo) { enviado = await S.enviarArquivo(id, arquivoNovo); Object.assign(reg, enviado); }
        else if (tirarArquivo) Object.assign(reg, { arquivo_path: null, arquivo_nome: null, arquivo_tipo: null, arquivo_tamanho: null });
        await S.salvarItem('biblioteca', reg);
      } catch (err) {
        if (enviado) await S.apagarArquivo(enviado.arquivo_path).catch(() => {});
        botao.disabled = false; botao.textContent = 'Salvar';
        alert('Não foi possível salvar. Nada foi alterado.\n\n' + err.message); return;
      }
      // O arquivo antigo só é apagado depois que o novo já está salvo.
      if (antigo && (enviado || tirarArquivo)) await S.apagarArquivo(antigo).catch(() => {});
      j.close();
      await UI.recarregar(); UI.render(); aviso(novo ? 'Item guardado.' : 'Item salvo.');
    });
    if (!j.open) j.showModal();
    $('.form-corpo', j).scrollTop = 0;
    if (novo) f.titulo.focus();
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bib-abrir]'); if (!b) return;
    e.preventDefault();
    const item = (UI.dados.biblioteca || []).find((x) => x.id === b.dataset.bibAbrir);
    if (item) abrirItemBiblioteca(item);
  });

  Object.assign(UI, { telaBiblioteca, ligarBiblioteca, abrirItemBiblioteca });
})(window.UI);
