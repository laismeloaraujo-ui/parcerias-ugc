/* Tela Tarefas: a central do que fazer. Junta as pendências automáticas (calculadas pelo sistema)
   e as tarefas que você cria. Concluir uma tarefa ou resolver uma pendência atualiza tudo. */
(function (UI) {
  const C = window.Calc;
  const { $, $$, esc, dataBR, salvarPrefs } = UI;

  function telaTarefas() {
    const filtro = ['tudo', 'minhas', 'sistema'].includes(UI.prefs.tfFiltro) ? UI.prefs.tfFiltro : 'tudo';
    // Sem limite de dias: aqui aparece tudo que está em aberto, inclusive o que é para daqui a meses.
    let pend = C.pendencias(UI.dados, C.hojeISO(), 3650);
    if (filtro === 'minhas') pend = pend.filter((x) => x.origem === 'tarefa');
    if (filtro === 'sistema') pend = pend.filter((x) => x.origem !== 'tarefa');
    const feitas = (UI.dados.tarefas || []).filter((t) => t.feita).sort((a, b) => String(b.feita_em || '').localeCompare(String(a.feita_em || ''))).slice(0, 15);
    const nAbertas = (UI.dados.tarefas || []).filter((t) => !t.feita).length;
    return `
      <div class="cabecalho-secao">
        <div><h2>Tarefas</h2><p class="dica">${nAbertas} tarefa${nAbertas === 1 ? '' : 's'} sua${nAbertas === 1 ? '' : 's'} em aberto + pendências que o sistema encontra sozinho</p></div>
        <div class="controles">
          <div class="alternar" role="group" aria-label="Mostrar">
            ${[['tudo', 'Tudo'], ['minhas', 'Minhas tarefas'], ['sistema', 'Do sistema']].map(([v, t]) => `<button type="button" data-tf="${v}" class="${filtro === v ? 'ativa' : ''}">${t}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-principal" id="nova-tarefa">+ Nova tarefa</button>
        </div>
      </div>
      ${UI.temFase1() ? '' : '<div class="caixa-info"><p>As tarefas ficam disponíveis depois da atualização do banco (migração 002).</p></div>'}
      ${UI.htmlPendenciasAgrupadas(pend, { recolherCompletar: filtro !== 'sistema' })}
      ${feitas.length && filtro !== 'sistema' ? `<details class="grupo-pend"><summary>Concluídas recentemente <span class="cont">${feitas.length}</span></summary>
        <div class="lista-pend">${feitas.map((t) => `<div class="pend feita">
          <button type="button" class="pend-tx" data-acao="tarefa" data-id="${t.id}"><span class="ic" aria-hidden="true">✓</span><span><b>${esc(t.titulo)}</b><span>${t.data ? dataBR(t.data) : 'sem data'}</span></span></button>
          <button type="button" class="btn btn-acao" data-acao="feita" data-id="${t.id}">Reabrir</button></div>`).join('')}</div></details>` : ''}
      <p class="dica-peq">As pendências do sistema somem sozinhas quando você resolve: registrar o recebimento, marcar o produto como recebido, a entrega como feita ou o conteúdo na próxima etapa.</p>`;
  }
  function ligarTarefas() {
    $('#nova-tarefa').addEventListener('click', () => UI.abrirTarefa(null));
    $$('[data-tf]').forEach((b) => b.addEventListener('click', () => { UI.prefs.tfFiltro = b.dataset.tf; salvarPrefs(); UI.render(); }));
  }

  /* Tela "Mais": atalhos para todas as seções que não cabem no menu. */
  function telaMais() {
    return `
      <div class="cabecalho-secao"><div><h2>Mais</h2></div></div>
      <div class="grade-mais">
        <button type="button" class="kpi clicavel" data-ir="producao"><div class="val">Produção</div><div class="det">funil por etapa e calendário editorial</div></button>
        <button type="button" class="kpi clicavel" data-ir="financas"><div class="val">Finanças</div><div class="det">previsão de caixa, extrato, marcas e plataformas</div></button>
        <button type="button" class="kpi clicavel" data-ir="marcas"><div class="val">Marcas</div><div class="det">contatos, conversas e follow-ups</div></button>
        <button type="button" class="kpi clicavel" data-ir="metas"><div class="val">Metas</div><div class="det">meta do mês, resultado, quanto falta e evolução</div></button>
        <button type="button" class="kpi clicavel" data-ir="direitos"><div class="val">Direitos de uso</div><div class="det">até quando cada marca pode usar seu conteúdo</div></button>
        <button type="button" class="kpi clicavel" data-ir="biblioteca"><div class="val">Biblioteca</div><div class="det">briefings, roteiros, legendas e arquivos</div></button>
        <button type="button" class="kpi clicavel" data-ir="painel"><div class="val">Painel</div><div class="det">números por mês, trimestre, semestre ou ano</div></button>
        <button type="button" class="kpi clicavel" data-ir="relatorios"><div class="val">Relatórios</div><div class="det">rentabilidade por marca, produção, prazos e plataformas</div></button>
        <button type="button" class="kpi clicavel" data-ir="ajustes"><div class="val">Ajustes</div><div class="det">backup, planilha, conta e senha</div></button>
      </div>`;
  }

  Object.assign(UI, { telaTarefas, ligarTarefas, telaMais });
})(window.UI);
