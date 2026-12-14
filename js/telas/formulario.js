/* Formulário da parceria (criar, editar, duplicar, recebimentos). */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, brl, dataBR, numCampo, aviso, PLATAFORMAS_PADRAO } = UI;

  /* ---------- FORMULÁRIO ---------- */
  function plataformasConhecidas() {
    const s = new Set(PLATAFORMAS_PADRAO);
    UI.dados.parcerias.forEach((p) => p.plataforma && s.add(p.plataforma));
    return [...PLATAFORMAS_PADRAO, ...[...s].filter((x) => !PLATAFORMAS_PADRAO.includes(x)).sort((a, b) => a.localeCompare(b))];
  }
  // modelo: dados para começar uma parceria nova (ex.: "virar parceria" no CRM). aoSalvar: chamado depois de salvar.
  function abrirFormulario(p, { copia = false, modelo = null, aoSalvar = null } = {}) {
    const novo = !p || copia;
    const lim = novo ? UI.limite('parcerias') : null;
    if (lim != null && UI.dados.parcerias.length >= lim) {
      alert(`Seu plano (${UI.plano().nome}) permite até ${lim} parcerias e você já tem ${UI.dados.parcerias.length}. Para cadastrar mais, é preciso o plano Completo.`);
      return;
    }
    const base = p ? { ...p } : { status: 'Fechada', recorrencia: 'novo', data_fechamento: C.hojeISO(), ...(modelo || {}) };
    if (copia) Object.assign(base, { id: null, created_at: null, recorrencia: 'recorrente', status: 'Fechada', data_fechamento: C.hojeISO(), data_aproximada: null, produto_prevista: null, produto_efetiva: null, produto_recebido: false, entrega_prevista: null, entrega_efetiva: null, pagamento_previsto: null, origem: null, observacoes: null });
    const pags = novo ? [] : UI.dados.pagamentos.filter((g) => g.parceria_id === p.id).map((g) => ({ ...g }));
    // Conteúdos (vídeos, stories, fotos). Na cópia, repete só a estrutura (tipo e título), sem datas nem etapa.
    const fase1 = UI.temFase1();
    const conts = !p ? [] : copia ? UI.contsDe(p.id).map((c) => ({ tipo: c.tipo, titulo: c.titulo, etapa: 'a_fazer' })) : UI.contsDe(p.id);
    const plats = plataformasConhecidas();
    const platOutra = base.plataforma && !plats.includes(base.plataforma);
    const v = (k) => esc(base[k] ?? '');
    const historico = p ? UI.dados.parcerias.filter((x) => x.id !== p.id && C.chaveMarca(x.marca) === C.chaveMarca(p.marca)).sort((a, b) => b.data_fechamento.localeCompare(a.data_fechamento)) : [];
    const j = $('#janela');
    j.innerHTML = `
      <form class="form" method="dialog" novalidate>
        <div class="form-topo"><h2>${novo ? 'Nova parceria' : esc(base.marca)}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <fieldset><legend>Parceria</legend>
            <div class="linha-campos">
              <label style="grid-column:1/-1">Marca *<input name="marca" required value="${v('marca')}" list="lista-marcas" autocomplete="off"></label>
              <datalist id="lista-marcas">${[...new Set([...UI.dados.parcerias.map((x) => x.marca.trim()), ...(UI.dados.marcas || []).map((m) => m.nome)])].sort().map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
            </div>
            ${!novo && UI.temFase3() ? `<div class="atalhos-parceria">
              ${p.marca_id ? `<button type="button" class="btn-texto" data-ir-marca="${p.marca_id}">Marca e conversas ›</button>` : ''}
              <button type="button" class="btn-texto" data-ir-direitos="${p.id}">Direitos de uso (${(UI.dados.direitos_uso || []).filter((x) => x.parceria_id === p.id).length}) ›</button>
              <button type="button" class="btn-texto" data-ir-nota="${p.id}">Nota fiscal (${(UI.dados.notas_fiscais || []).filter((x) => x.parceria_id === p.id).length}) ›</button>
            </div>` : ''}
            <div class="formato-opcoes" role="radiogroup" aria-label="Formato" style="margin-bottom:10px">
              ${Object.entries(C.FORMATOS).map(([k, t]) => `<label><input type="radio" name="formato" value="${k}" ${base.formato === k ? 'checked' : ''}>${t}</label>`).join('')}
            </div>
            <div class="linha-campos">
              <label>Data de fechamento *<input type="date" name="data_fechamento" required value="${v('data_fechamento')}"></label>
              <label>Plataforma<select name="plataforma_sel">
                <option value="">—</option>${plats.map((x) => `<option ${(base.plataforma === x) ? 'selected' : ''}>${esc(x)}</option>`).join('')}<option value="__outra" ${platOutra ? 'selected' : ''}>Outra…</option></select></label>
              <label data-outra ${platOutra ? '' : 'hidden'}>Qual plataforma?<input name="plataforma_outra" value="${platOutra ? v('plataforma') : ''}"></label>
              <label>Recorrência<select name="recorrencia"><option value="novo" ${base.recorrencia === 'novo' ? 'selected' : ''}>Nova</option><option value="recorrente" ${base.recorrencia === 'recorrente' ? 'selected' : ''}>Recorrente</option></select></label>
              <label>Status<select name="status">${C.STATUS.map((s) => `<option ${base.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
            </div>
            ${base.data_aproximada ? `<p class="nota">Data aproximada: na planilha estava "${esc(base.data_aproximada)}". Se souber o dia certo, corrija acima.</p>` : ''}
          </fieldset>
          <fieldset><legend>O que entregar</legend>
            <div class="linha-campos" style="grid-template-columns:repeat(3,1fr)">
              <label>Vídeos<input type="number" min="0" inputmode="numeric" name="qtd_videos" value="${v('qtd_videos')}"></label>
              <label>Stories<input type="number" min="0" inputmode="numeric" name="qtd_stories" value="${v('qtd_stories')}"></label>
              <label>Fotos<input type="number" min="0" inputmode="numeric" name="qtd_fotos" value="${v('qtd_fotos')}"></label>
            </div>
            <div class="linha-campos">
              <label>Entrega prevista<input type="date" name="entrega_prevista" value="${v('entrega_prevista')}"></label>
              <label>Entrega feita em<input type="date" name="entrega_efetiva" value="${v('entrega_efetiva')}"></label>
            </div>
          </fieldset>
          ${fase1 ? `<fieldset><legend>Conteúdos</legend>
            <p class="nota" style="margin:0 0 10px">Cada vídeo, story ou foto com a etapa e as datas. Aparecem na Agenda, no Início e na produção por etapa.</p>
            <div id="conts" class="conts"></div>
            <div class="controles" style="margin-bottom:10px">
              <button type="button" class="btn" data-add-cont="video">+ Vídeo</button><button type="button" class="btn" data-add-cont="story">+ Story</button><button type="button" class="btn" data-add-cont="foto">+ Foto</button>
              <button type="button" class="btn-texto" id="conts-da-qtd">Criar a partir das quantidades</button>
            </div>
          </fieldset>` : ''}
          <fieldset data-bloco="produto"><legend>Produto (permuta)</legend>
            <div class="linha-campos">
              <label>Valor estimado do produto (R$)<input type="number" step="0.01" min="0" inputmode="decimal" name="valor_produto" value="${v('valor_produto')}"></label>
              <label>Chegada prevista<input type="date" name="produto_prevista" value="${v('produto_prevista')}"></label>
              <label>Chegou em<input type="date" name="produto_efetiva" value="${v('produto_efetiva')}"></label>
              <label class="check"><input type="checkbox" name="produto_recebido" ${base.produto_recebido || base.produto_efetiva ? 'checked' : ''}> O produto chegou</label>
            </div>
            <p class="nota">A permuta só entra como recebida quando o produto chega. Ela nunca conta como faturamento.</p>
          </fieldset>
          <fieldset data-bloco="cache"><legend>Cachê (dinheiro)</legend>
            <div class="linha-campos">
              <label>Cachê contratado (R$)<input type="number" step="0.01" min="0" inputmode="decimal" name="cache_contratado" value="${v('cache_contratado')}"></label>
              <label>Pagamento previsto<input type="date" name="pagamento_previsto" value="${v('pagamento_previsto')}"></label>
            </div>
            <div class="saldo-box num" id="saldo-box"></div>
            <div style="font-size:13px;color:var(--tinta-2);font-weight:600;margin-bottom:6px">Recebimentos (pode ter vários)</div>
            <div class="pags" id="pags"></div>
            <button type="button" class="btn" id="add-pag">+ Registrar recebimento</button>
          </fieldset>
          <fieldset style="border-bottom:0"><legend>Outros</legend>
            <div class="linha-campos">
              <label>Cupom<input name="cupom" value="${v('cupom')}"></label>
              <label>Link<input type="url" name="link" value="${v('link')}" placeholder="https://"></label>
            </div>
            <label>Observações<textarea name="observacoes">${v('observacoes')}</textarea></label>
            ${base.origem ? `<p class="nota" style="margin-top:8px">Origem: ${esc(base.origem)}</p>` : ''}
            ${base.link ? `<p><a href="${esc(base.link)}" target="_blank" rel="noopener">Abrir link ↗</a></p>` : ''}
            ${historico.length ? `<div class="historico-marca"><b>Outras parcerias com ${esc(base.marca)}:</b><ul>${historico.map((h) => `<li><a href="#" data-trocar="${h.id}">${dataBR(h.data_fechamento)}</a> · ${C.FORMATOS[h.formato] || '—'} · ${esc(h.status)}${C.temCache(h) ? ' · ' + brl(h.cache_contratado) : ''}</li>`).join('')}</ul></div>` : ''}
          </fieldset>
        </div>
        <div class="form-rodape">
          <div>${novo ? '' : '<button type="button" class="btn btn-perigo" id="excluir">Excluir</button>'}</div>
          <div class="dir">${novo ? '' : '<button type="button" class="btn" id="duplicar">Duplicar</button>'}<button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar</button></div>
        </div>
      </form>`;
    const f = $('form', j);
    const pagsEl = $('#pags', j);
    function desenharPags() {
      pagsEl.innerHTML = pags.map((g, i) => `
        <div class="pag-linha">
          <label>Valor (R$)<input type="number" step="0.01" min="0" inputmode="decimal" data-pag="${i}" data-k="valor" value="${g.valor ?? ''}"></label>
          <label>Data<input type="date" data-pag="${i}" data-k="data" value="${g.data ?? ''}"></label>
          <label class="obs">Observação<input data-pag="${i}" data-k="observacao" value="${esc(g.observacao ?? '')}"></label>
          <button type="button" class="rm" data-rm="${i}" aria-label="Remover recebimento">×</button>
        </div>`).join('') || '<div class="nota" style="margin:0">Nenhum recebimento registrado.</div>';
      atualizarSaldo();
    }
    const contsEl = $('#conts', j);
    function desenharConts() {
      if (!contsEl) return;
      const prontos = conts.filter(C.conteudoPronto).length;
      contsEl.innerHTML = (conts.length ? `<p class="resumo-lista" style="margin:0 0 8px">${conts.length} conteúdo${conts.length === 1 ? '' : 's'} · ${prontos} pronto${prontos === 1 ? '' : 's'}</p>` : '<div class="nota" style="margin:0 0 8px">Nenhum conteúdo detalhado ainda.</div>')
        + conts.map((c, i) => `
        <div class="cont-linha">
          <div class="cont-l1">
            <select data-c="${i}" data-k="tipo" aria-label="Tipo">${Object.entries(C.TIPOS_CONTEUDO).map(([k, t]) => `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <input data-c="${i}" data-k="titulo" value="${esc(c.titulo ?? '')}" placeholder="${esc(C.rotuloConteudo(c, conts))}" aria-label="Título">
            <select data-c="${i}" data-k="etapa" aria-label="Etapa">${C.ETAPAS.map(([k, t]) => `<option value="${k}" ${c.etapa === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <button type="button" class="rm" data-rm-cont="${i}" aria-label="Remover conteúdo">×</button>
          </div>
          <div class="cont-l2">
            <label>Gravar<input type="date" data-c="${i}" data-k="gravacao_prevista" value="${c.gravacao_prevista ?? ''}"></label>
            <label>Entregar<input type="date" data-c="${i}" data-k="entrega_prevista" value="${c.entrega_prevista ?? ''}"></label>
            <label>Postar<input type="date" data-c="${i}" data-k="postagem_prevista" value="${c.postagem_prevista ?? ''}"></label>
            ${UI.temFase2() ? `<label>Horário<input type="time" data-c="${i}" data-k="postagem_hora" value="${c.postagem_hora ? String(c.postagem_hora).slice(0, 5) : ''}"></label>
            <label>Rede<select data-c="${i}" data-k="rede"><option value="">—</option>${[...new Set([...UI.REDES, c.rede].filter(Boolean))].map((r) => `<option ${c.rede === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>` : ''}
            <label>Postado em<input type="date" data-c="${i}" data-k="postado_em" value="${c.postado_em ?? ''}"></label>
          </div>
        </div>`).join('');
      const qtd = (numCampo(f.qtd_videos.value) || 0) + (numCampo(f.qtd_stories.value) || 0) + (numCampo(f.qtd_fotos.value) || 0);
      $('#conts-da-qtd', j).hidden = conts.length > 0 || qtd === 0;
    }
    if (contsEl) {
      contsEl.addEventListener('change', (e) => {
        const i = e.target.dataset.c; if (i == null) return;
        const c = conts[i]; c[e.target.dataset.k] = e.target.value || null;
        if (e.target.dataset.k === 'etapa' && c.etapa === 'postado' && !c.postado_em) c.postado_em = C.hojeISO();
        if (e.target.dataset.k === 'postado_em' && c.postado_em) c.etapa = 'postado';
        if (['etapa', 'postado_em', 'tipo'].includes(e.target.dataset.k)) desenharConts();
      });
      contsEl.addEventListener('input', (e) => { const i = e.target.dataset.c; if (i != null && e.target.dataset.k === 'titulo') conts[i].titulo = e.target.value; });
      contsEl.addEventListener('click', (e) => { const i = e.target.dataset.rmCont; if (i != null) { conts.splice(Number(i), 1); desenharConts(); } });
      $$('[data-add-cont]', j).forEach((b) => b.addEventListener('click', () => { conts.push({ tipo: b.dataset.addCont, etapa: 'a_fazer', entrega_prevista: f.entrega_prevista.value || null }); desenharConts(); }));
      $('#conts-da-qtd', j).addEventListener('click', () => {
        conts.push(...C.conteudosDaQuantidade({ qtd_videos: numCampo(f.qtd_videos.value), qtd_stories: numCampo(f.qtd_stories.value), qtd_fotos: numCampo(f.qtd_fotos.value), entrega_prevista: f.entrega_prevista.value || null }));
        desenharConts();
      });
      ['qtd_videos', 'qtd_stories', 'qtd_fotos'].forEach((n) => f[n].addEventListener('input', desenharConts));
    }
    function atualizarSaldo() {
      const cache = numCampo(f.cache_contratado.value) || 0;
      const rec = pags.reduce((s, g) => s + (numCampo(g.valor) || 0), 0);
      $('#saldo-box', j).innerHTML = `<div>Contratado<b>${brl(cache)}</b></div><div>Recebido<b>${brl(rec)}</b></div><div>Falta<b>${brl(Math.max(0, cache - rec))}</b></div>`;
    }
    function ajustarBlocos() {
      const fm = (f.querySelector('[name=formato]:checked') || {}).value;
      $('[data-bloco=produto]', j).hidden = fm === 'paga';
      $('[data-bloco=cache]', j).hidden = fm === 'permuta';
    }
    pagsEl.addEventListener('input', (e) => { const i = e.target.dataset.pag; if (i != null) { pags[i][e.target.dataset.k] = e.target.value; atualizarSaldo(); } });
    pagsEl.addEventListener('click', (e) => { const i = e.target.dataset.rm; if (i != null) { pags.splice(Number(i), 1); desenharPags(); } });
    $('#add-pag', j).addEventListener('click', () => {
      const cache = numCampo(f.cache_contratado.value) || 0; const rec = pags.reduce((s, g) => s + (numCampo(g.valor) || 0), 0);
      pags.push({ valor: cache > rec ? Math.round((cache - rec) * 100) / 100 : '', data: C.hojeISO(), observacao: '' }); desenharPags();
    });
    f.cache_contratado.addEventListener('input', atualizarSaldo);
    $$('[name=formato]', f).forEach((r) => r.addEventListener('change', ajustarBlocos));
    f.plataforma_sel.addEventListener('change', () => { $('[data-outra]', j).hidden = f.plataforma_sel.value !== '__outra'; });
    f.produto_efetiva.addEventListener('change', () => { if (f.produto_efetiva.value) f.produto_recebido.checked = true; });
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    $$('[data-trocar]', j).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); abrirFormulario(UI.dados.parcerias.find((x) => x.id === a.dataset.trocar)); }));
    // Atalhos para a marca, direitos e nota: se você já mexeu no formulário, confirma antes de sair.
    let mexeu = false;
    f.addEventListener('input', () => { mexeu = true; }); f.addEventListener('change', () => { mexeu = true; });
    const sair = (fn) => { if (mexeu && !confirm('Sair sem salvar as alterações desta parceria?')) return; fn(); };
    $$('[data-ir-marca]', j).forEach((b) => b.addEventListener('click', () => sair(() => UI.abrirMarca(b.dataset.irMarca))));
    $$('[data-ir-direitos]', j).forEach((b) => b.addEventListener('click', () => sair(() => UI.abrirDireitosDaParceria(p.id))));
    $$('[data-ir-nota]', j).forEach((b) => b.addEventListener('click', () => sair(() => UI.abrirNotasDaParceria(p.id))));
    if ($('#duplicar', j)) $('#duplicar', j).addEventListener('click', () => abrirFormulario(p, { copia: true }));
    if ($('#excluir', j)) $('#excluir', j).addEventListener('click', async () => {
      if (UI.somenteLeitura) { alert('Sem internet: você está vendo uma cópia guardada. Para salvar, conecte-se.'); return; }
      if (!confirm(`Excluir a parceria com ${p.marca} e os recebimentos dela?`)) return;
      await S.excluirParceria(p.id); await UI.recarregar(); j.close(); aviso('Parceria excluída.'); UI.render();
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (UI.somenteLeitura) { alert('Sem internet: você está vendo uma cópia guardada. Para salvar, conecte-se.'); return; }
      const formato = (f.querySelector('[name=formato]:checked') || {}).value || null;
      const marca = f.marca.value.trim();
      if (!marca) { alert('Preencha a marca.'); f.marca.focus(); return; }
      if (!formato) { alert('Escolha o formato: paga, permuta ou híbrida.'); return; }
      if (!f.data_fechamento.value) { alert('Preencha a data de fechamento.'); return; }
      const plataforma = f.plataforma_sel.value === '__outra' ? f.plataforma_outra.value.trim() || null : f.plataforma_sel.value || null;
      const pagsValidos = pags.map((g) => ({ ...g, valor: numCampo(g.valor), data: g.data || null, observacao: (g.observacao || '').trim() || null })).filter((g) => g.valor > 0);
      if (formato === 'permuta' && pagsValidos.length && !confirm('Esta parceria é permuta, mas tem recebimentos em dinheiro. Salvar mesmo assim?')) return;
      const reg = {
        ...base, marca, formato, plataforma,
        data_fechamento: f.data_fechamento.value,
        data_aproximada: base.data_aproximada && f.data_fechamento.value === p?.data_fechamento ? base.data_aproximada : null,
        qtd_videos: numCampo(f.qtd_videos.value), qtd_stories: numCampo(f.qtd_stories.value), qtd_fotos: numCampo(f.qtd_fotos.value),
        entrega_prevista: f.entrega_prevista.value || null, entrega_efetiva: f.entrega_efetiva.value || null,
        valor_produto: formato === 'paga' ? null : numCampo(f.valor_produto.value),
        produto_prevista: f.produto_prevista.value || null, produto_efetiva: f.produto_efetiva.value || null,
        produto_recebido: formato !== 'paga' && (f.produto_recebido.checked || !!f.produto_efetiva.value),
        cache_contratado: formato === 'permuta' ? null : numCampo(f.cache_contratado.value),
        pagamento_previsto: f.pagamento_previsto.value || null,
        recorrencia: f.recorrencia.value, status: f.status.value,
        cupom: f.cupom.value.trim() || null, link: f.link.value.trim() || null, observacoes: f.observacoes.value.trim() || null,
      };
      const contsValidos = conts.map((c, i) => ({ ...c, titulo: (c.titulo || '').trim() || null, ordem: i + 1 }));
      // Se você não mexeu no status, ele acompanha os conteúdos (ex.: começou a gravar → "Em produção").
      if (fase1 && reg.status === (base.status || 'Fechada')) reg.status = C.statusPelosConteudos(reg, contsValidos);
      try {
        await S.salvarParceria(reg, formato === 'permuta' ? [] : pagsValidos, fase1 ? contsValidos : undefined);
        await UI.recarregar(); j.close(); aviso(novo ? 'Parceria adicionada.' : 'Alterações salvas.');
        if (aoSalvar) { try { await aoSalvar(reg); await UI.recarregar(); } catch (err2) { alert('A parceria foi salva, mas não deu para atualizar a marca: ' + err2.message); } }
        UI.render();
      } catch (err) { alert('Não foi possível salvar: ' + err.message); }
    });
    desenharPags(); ajustarBlocos(); desenharConts();
    if (!j.open) j.showModal();
    $('.form-corpo', j).scrollTop = 0;
  }


  Object.assign(UI, { abrirFormulario });
})(window.UI);
