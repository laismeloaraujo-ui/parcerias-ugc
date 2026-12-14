/* Tela Metas: meta do mês por tipo, resultado real (calculado na hora), %, quanto falta,
   comparação com o mês anterior e gráfico de evolução. Tocar no resultado mostra a lista exata. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, brl, dataBR, numCampo, salvarPrefs, graficoBarras, ligarDicas } = UI;

  const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const nomeMes = (ym) => `${NOMES_MES[Number(ym.slice(5, 7)) - 1]} de ${ym.slice(0, 4)}`;
  const mesAtual = () => C.hojeISO().slice(0, 7);
  const fmt = (x, v) => (v == null ? '—' : x.formato === 'dinheiro' ? brl(v) : String(Math.round(v * 100) / 100).replace('.', ','));

  function comparacao(x) {
    if (!x.anterior && !x.resultado) return 'igual ao mês anterior (zero)';
    if (x.resultado === x.anterior) return 'igual ao mês anterior';
    const dif = x.resultado - x.anterior;
    const pct = x.anterior ? ` (${dif > 0 ? '+' : ''}${Math.round((dif / x.anterior) * 100)}%)` : '';
    return `${dif > 0 ? '▲' : '▼'} ${fmt(x, Math.abs(dif))} ${dif > 0 ? 'a mais' : 'a menos'} que o mês anterior${pct}`;
  }

  function telaMetas() {
    if (!UI.temFase4()) return `<div class="cabecalho-secao"><div><h2>Metas</h2></div></div><div class="caixa-info"><h3>Falta a atualização do banco</h3><p>Esta parte precisa da migração 005 no Supabase. Seus dados continuam todos aqui.</p></div>`;
    if (!UI.liberado('metas')) return `<div class="cabecalho-secao"><div><h2>Metas</h2></div></div><div class="caixa-info"><h3>${UI.AVISO_PLANO.metas}</h3><p>Seu plano atual é <b>${esc(UI.plano().nome)}</b>. Os relatórios com os seus resultados continuam em <b>Relatórios</b>.</p></div>`;
    const p = UI.prefs;
    if (!/^\d{4}-\d{2}$/.test(p.mtMes || '')) p.mtMes = mesAtual();
    if (!C.TIPOS_META.some(([k]) => k === p.mtTipo)) p.mtTipo = 'faturamento';
    const ym = p.mtMes;
    const lista = C.metasDoMes(UI.dados, ym);
    const comMeta = lista.filter((x) => x.meta != null);
    const cartao = (x) => {
      const pct = x.pct == null ? 0 : Math.min(100, x.pct);
      const bateu = x.meta != null && x.resultado >= x.meta;
      return `<div class="mt-card ${bateu ? 'bateu' : ''}">
        <div class="mt-topo"><b>${esc(x.nome)}</b>${x.meta != null ? `<span class="etq ${bateu ? 'st-final' : x.pct >= 50 ? 'st-espera' : ''}">${x.pct}%</span>` : ''}</div>
        <button type="button" class="mt-val num" data-mt-lista="${x.tipo}" title="Ver de onde vem esse número">${fmt(x, x.resultado)}<small>${x.meta != null ? ` de ${fmt(x, x.meta)}` : ''} ›</small></button>
        ${x.meta != null ? `<div class="mt-barra" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
          <p class="mt-falta">${bateu ? (x.resultado > x.meta ? `Meta batida! ${fmt(x, x.resultado - x.meta)} além da meta 🎉` : 'Meta batida! 🎉') : `Faltam <b>${fmt(x, x.falta)}</b>`}</p>`
          : `<p class="mt-falta"><button type="button" class="btn-texto" data-mt-definir>Definir meta ›</button></p>`}
        <p class="mt-comp">${esc(comparacao(x))}</p>
      </div>`;
    };
    const tipo = C.TIPOS_META.find(([k]) => k === p.mtTipo);
    const ev = C.evolucaoMeta(UI.dados, p.mtTipo, ym, window.innerWidth <= 760 ? 4 : 6);
    const fmtG = tipo[2] === 'dinheiro' ? undefined : (v) => String(Math.round(v));
    return `
      <div class="cabecalho-secao">
        <div><h2>Metas</h2><p class="dica">${comMeta.length ? `${comMeta.filter((x) => x.resultado >= x.meta).length} de ${comMeta.length} metas batidas em ${nomeMes(ym)}` : 'Defina o que você quer alcançar no mês. O resultado é calculado sozinho com os seus dados.'}</p></div>
        <div class="controles">
          <div class="nav-mes"><button type="button" class="btn" data-mt-mes="-1" aria-label="Mês anterior">‹</button><b>${esc(nomeMes(ym))}</b><button type="button" class="btn" data-mt-mes="1" aria-label="Próximo mês">›</button></div>
          ${ym !== mesAtual() ? '<button type="button" class="btn-texto" data-mt-hoje>Este mês</button>' : ''}
          <button type="button" class="btn btn-principal" data-mt-definir>${comMeta.length ? 'Editar metas' : 'Definir metas'}</button>
        </div>
      </div>
      ${comMeta.length ? '' : `<div class="caixa-info"><h3>Nenhuma meta para ${esc(nomeMes(ym))}</h3><p>Escolha só as metas que fazem sentido para você (por exemplo, quanto quer receber e quantas parcerias quer fechar). Os resultados abaixo já são os reais do mês.</p></div>`}
      <div class="mt-grade">${[...comMeta, ...lista.filter((x) => x.meta == null)].map(cartao).join('')}</div>
      <section class="painel largo" style="margin-top:16px">
        <h3>Evolução</h3><p class="dica">${esc(tipo[3])}</p>
        <div class="etapas" role="group" aria-label="Tipo de meta">${C.TIPOS_META.map(([k, n]) => `<button type="button" class="etapa-chip ${p.mtTipo === k ? 'sel' : ''}" data-mt-tipo="${k}">${esc(n)}</button>`).join('')}</div>
        <div class="legenda"><span><i class="ponto" style="background:var(--serie-permuta)"></i>Meta</span><span><i class="ponto" style="background:var(--vinho)"></i>Resultado</span></div>
        ${graficoBarras(ev.map((x) => x.rotulo), [{ nome: 'Meta', cor: 'var(--serie-permuta)', valores: ev.map((x) => x.meta || 0) }, { nome: 'Resultado', cor: 'var(--vinho)', valores: ev.map((x) => x.resultado) }],
          fmtG ? { formato: fmtG, formatoDica: fmtG } : {})}
        <p class="dica-peq">Meses sem meta mostram só o resultado.</p>
      </section>`;
  }

  function ligarMetas() {
    if (!UI.temFase4()) return;
    $$('[data-mt-mes]').forEach((b) => b.addEventListener('click', () => { UI.prefs.mtMes = C.mesSomar(UI.prefs.mtMes, Number(b.dataset.mtMes)); salvarPrefs(); UI.render(); }));
    $$('[data-mt-hoje]').forEach((b) => b.addEventListener('click', () => { UI.prefs.mtMes = mesAtual(); salvarPrefs(); UI.render(); }));
    $$('[data-mt-tipo]').forEach((b) => b.addEventListener('click', () => { UI.prefs.mtTipo = b.dataset.mtTipo; salvarPrefs(); UI.render(); }));
    $$('[data-mt-definir]').forEach((b) => b.addEventListener('click', () => abrirMetas(UI.prefs.mtMes)));
    $$('[data-mt-lista]').forEach((b) => b.addEventListener('click', () => abrirListaMeta(UI.prefs.mtMes, b.dataset.mtLista)));
    ligarDicas();
  }

  // A lista exata por trás de cada resultado.
  function abrirListaMeta(ym, tipo) {
    const x = C.metasDoMes(UI.dados, ym).find((m) => m.tipo === tipo);
    const marcas = new Map((UI.dados.marcas || []).map((m) => [m.id, m]));
    let linhas;
    if (tipo === 'faturamento') linhas = x.itens.sort((a, b) => String(C.dataPagamento(a.g, a.p)).localeCompare(String(C.dataPagamento(b.g, b.p))))
      .map(({ g, p }) => UI.linhaParceria(p, brl(g.valor), `recebido em ${dataBR(C.dataPagamento(g, p))}`)).join('');
    else if (tipo === 'videos_produzidos') linhas = x.itens.map(({ p, qtd }) => UI.linhaParceria(p, `${qtd} vídeo${qtd === 1 ? '' : 's'}`, `entregue em ${dataBR(p.entrega_efetiva)}`)).join('');
    else if (tipo === 'videos_publicados') linhas = x.itens.map(({ c, p }) => UI.linhaParceria(p, C.rotuloConteudo(c, UI.dados.conteudos), `postado em ${dataBR(c.postado_em)}`)).join('');
    else if (tipo === 'propostas') linhas = x.itens.map((i) => `<button type="button" class="item-lista" data-acao="marca" data-id="${i.marca_id}"><span><b>${esc((marcas.get(i.marca_id) || {}).nome || 'Marca')}</b><small>${dataBR(i.data)} · ${esc(i.resumo)}</small></span><span class="num">${i.valor_proposto ? brl(i.valor_proposto) : ''}</span></button>`).join('');
    else linhas = x.itens.map((p) => UI.linhaParceria(p, C.contratado(p) ? brl(C.contratado(p)) : '', `fechada em ${dataBR(p.data_fechamento)}`)).join('');
    UI.abrirLista(`${x.nome} · ${nomeMes(ym)}`, esc(x.ajuda), linhas, `${fmt(x, x.resultado)}${x.meta != null ? ` de ${fmt(x, x.meta)} (${x.pct}%)` : ''}`);
  }

  // Definir/editar as metas de um mês (só as que quiser; campo vazio = sem meta).
  function abrirMetas(ym) {
    const existentes = (UI.dados.metas || []).filter((m) => String(m.mes).slice(0, 7) === ym);
    const anterior = (UI.dados.metas || []).filter((m) => String(m.mes).slice(0, 7) === C.mesSomar(ym, -1));
    const valorDe = (l, k) => { const m = l.find((x) => x.tipo === k); return m ? m.valor : ''; };
    const j = $('#janela');
    j.innerHTML = `
      <form class="form form-curto" novalidate>
        <div class="form-topo"><h2>Metas de ${esc(nomeMes(ym))}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <p class="nota" style="margin:12px 0">Preencha só o que quiser acompanhar. Deixe em branco para não ter meta daquele tipo.</p>
          ${anterior.length ? '<button type="button" class="btn" id="mt-copiar" style="margin-bottom:10px">Usar as metas do mês anterior</button>' : ''}
          ${C.TIPOS_META.map(([k, n, f, ajuda]) => `<label>${esc(n)}${f === 'dinheiro' ? ' (R$)' : ''}
            <input type="number" min="0" step="${f === 'dinheiro' ? '0.01' : '1'}" inputmode="${f === 'dinheiro' ? 'decimal' : 'numeric'}" name="${k}" value="${valorDe(existentes, k)}" placeholder="sem meta">
            <small class="nota" style="margin:2px 0 8px;display:block">${esc(ajuda)}</small></label>`).join('')}
        </div>
        <div class="form-rodape"><div></div><div class="dir"><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar metas</button></div></div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    if ($('#mt-copiar', j)) $('#mt-copiar', j).addEventListener('click', () => { for (const [k] of C.TIPOS_META) f[k].value = valorDe(anterior, k); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (UI.somenteLeitura) { alert(UI.SEM_INTERNET); return; }
      const mudancas = [];
      for (const [k] of C.TIPOS_META) {
        const v = numCampo(f[k].value); const atual = existentes.find((x) => x.tipo === k);
        if (v != null && v < 0) { alert('Use só números positivos.'); f[k].focus(); return; }
        if (v) { if (!atual || Number(atual.valor) !== v) mudancas.push(() => S.salvarItem('metas', { ...(atual || {}), mes: `${ym}-01`, tipo: k, valor: v })); }
        else if (atual) mudancas.push(() => S.excluirItem('metas', atual.id));
      }
      j.close();
      if (!mudancas.length) return;
      await UI.executar(async () => { for (const m of mudancas) await m(); }, 'Metas salvas.');
    });
    if (!j.open) j.showModal();
  }

  Object.assign(UI, { telaMetas, ligarMetas, abrirMetas });
})(window.UI);
