/* Tela Ajustes (backup, CSV, conta, apagar tudo). */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, aviso, esc } = UI;

  /* ---------- AJUSTES ---------- */
  // Plano da conta (migração 006). Não existe cobrança: só mostra o que o plano libera.
  function htmlPlano() {
    const pl = UI.plano();
    if (!pl) return '';
    const NOMES = { metas: 'Metas', arquivos: 'Arquivos na biblioteca' };
    const lim = UI.limite('parcerias');
    const itens = [
      lim == null ? 'Parcerias sem limite' : `Parcerias: ${UI.dados.parcerias.length} de ${lim}`,
      ...Object.entries(NOMES).map(([k, n]) => `${n}: ${UI.liberado(k) ? 'liberado' : 'plano Completo'}`),
    ];
    const vencida = pl.contratado === 'pago' && pl.id !== 'pago';
    return `<div class="caixa-info"><h3>Seu plano: ${esc(pl.nome)}</h3><p>${esc(pl.descricao || '')}</p>
      <ul class="lista-plano">${itens.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      ${vencida ? '<p class="nota">A assinatura venceu, então a conta voltou a valer como Gratuito. Nada foi apagado.</p>' : ''}
      <p class="nota">Ainda não existe cobrança no app. Seus dados nunca são apagados por causa do plano.</p></div>`;
  }

  function telaAjustes() {
    const nuvem = S.modo === 'nuvem';
    return `
      <div class="cabecalho-secao"><div><h2>Ajustes</h2><p class="dica">Backup, importação e conta</p></div></div>
      <div class="caixa-info">
        <h3>Onde estão seus dados</h3>
        <p>${nuvem ? 'Na nuvem (Supabase), ligados à sua conta. Só você vê.' : 'Neste aparelho, dentro do navegador. Ninguém mais vê. Se limpar os dados do navegador ou trocar de aparelho, eles somem: faça backups.'}</p>
        <p>${UI.dados.parcerias.length} parcerias, ${UI.dados.pagamentos.length} recebimentos, ${(UI.dados.conteudos || []).length} conteúdos, ${(UI.dados.tarefas || []).length} tarefas, ${(UI.dados.marcas || []).length} marcas, ${(UI.dados.interacoes || []).length} conversas, ${(UI.dados.direitos_uso || []).length} direitos de uso, ${(UI.dados.notas_fiscais || []).length} notas fiscais, ${(UI.dados.biblioteca || []).length} itens da biblioteca e ${(UI.dados.metas || []).length} metas cadastrados.</p>
        <p class="nota">O backup guarda os textos e links da biblioteca. Os arquivos enviados ficam na sua conta e não vão dentro do backup.</p>
      </div>
      <div class="caixa-info">
        <h3>Backup</h3>
        <p>Baixe uma cópia de tudo e guarde no seu Google Drive. Para levar os dados para outro aparelho, restaure esse arquivo nele.</p>
        <div class="controles">
          <button class="btn btn-principal" id="exportar">Baixar backup (.json)</button>
          <button class="btn" id="exportar-csv">Baixar planilha (.csv)</button>
          <label class="btn" style="cursor:pointer">Restaurar backup<input type="file" id="importar" hidden></label>
        </div>
        <p style="font-size:12px">Restaurar substitui tudo o que está no app pelos dados do arquivo.</p>
      </div>
      ${htmlPlano()}
      <div class="caixa-info"><h3>Guia de boas-vindas</h3><p>O passo a passo que aparece no Início (como cadastrar, resolver com um toque e acompanhar metas).</p>
        <button class="btn" id="ver-guia">Mostrar de novo no Início</button></div>
      ${nuvem ? '<div class="caixa-info"><h3>Conta</h3><p id="conta-email"></p><div class="controles"><button class="btn" id="trocar-senha">Trocar senha</button><button class="btn" id="sair">Sair</button></div></div>' : ''}
      <div class="caixa-info">
        <h3>Apagar tudo</h3><p>Remove todas as parcerias, recebimentos, conteúdos, tarefas, marcas, conversas, direitos, notas, metas e a biblioteca (com os arquivos) deste app. Faça um backup antes.</p>
        <button class="btn btn-perigo" id="apagar">Apagar todos os dados</button>
      </div>`;
  }
  function baixar(nome, conteudo, tipo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nome }); document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function ligarAjustes() {
    const hoje = C.hojeISO();
    $('#ver-guia').addEventListener('click', () => { UI.prefs.boasVindasVista = false; UI.prefs.aba = 'inicio'; UI.salvarPrefs(); UI.render(); scrollTo(0, 0); });
    $('#exportar').addEventListener('click', () => baixar(`parcerias-backup-${hoje}.json`, JSON.stringify({ app: 'gestao-ugc', versao: 4, exportado_em: new Date().toISOString(), ...UI.dados }, null, 1), 'application/json'));
    $('#exportar-csv').addEventListener('click', () => {
      const idx = C.indexarPagamentos(UI.dados.pagamentos);
      const cols = ['marca', 'formato', 'data_fechamento', 'plataforma', 'qtd_videos', 'qtd_stories', 'qtd_fotos', 'produto_prevista', 'produto_efetiva', 'entrega_prevista', 'entrega_efetiva', 'pagamento_previsto', 'valor_produto', 'cache_contratado', 'recorrencia', 'status', 'cupom', 'link', 'observacoes'];
      const cel = (v) => { if (v == null) return ''; const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const linhas = [cols.concat(['recebido', 'a_receber']).join(';')].concat(UI.dados.parcerias.map((p) => cols.map((c) => cel(p[c])).concat([cel(C.recebidoDe(p, idx)), cel(C.saldoDe(p, idx))]).join(';')));
      baixar(`parcerias-${hoje}.csv`, '﻿' + linhas.join('\n'), 'text/csv;charset=utf-8');
    });
    $('#importar').addEventListener('change', async (e) => {
      const arq = e.target.files[0]; if (!arq) return;
      try {
        const d = JSON.parse(await arq.text());
        if (!Array.isArray(d.parcerias) || !Array.isArray(d.pagamentos)) throw new Error('Arquivo não é um backup deste app.');
        if (UI.somenteLeitura) { alert('Sem internet: você está vendo uma cópia guardada. Para salvar, conecte-se.'); return; }
        const extra = Array.isArray(d.conteudos) ? `, ${d.conteudos.length} conteúdos e ${(d.tarefas || []).length} tarefas` : '';
        const antigo = (Array.isArray(d.conteudos) ? '' : '\n\nEste backup é de antes dos conteúdos e tarefas: os que você já tem continuam aqui.')
          + (Array.isArray(d.marcas) ? '' : '\n\nEste backup é de antes das marcas, conversas, direitos, notas e biblioteca: o que você já tem dessas partes continua aqui.');
        if (!confirm(`Restaurar ${d.parcerias.length} parcerias e ${d.pagamentos.length} recebimentos${extra}?\n\nIsso substitui os ${UI.dados.parcerias.length} registros atuais.${antigo}`)) return;
        await S.substituirTudo(d); await UI.recarregar(); aviso('Backup restaurado.'); UI.render();
      } catch (err) { alert('Não foi possível restaurar: ' + err.message); }
      e.target.value = '';
    });
    $('#apagar').addEventListener('click', async () => {
      if (UI.somenteLeitura) { alert('Sem internet: você está vendo uma cópia guardada. Para salvar, conecte-se.'); return; }
      if (!confirm('Apagar TODAS as parcerias, recebimentos, conteúdos, tarefas, marcas, conversas, direitos, notas e a biblioteca (com os arquivos)? Não dá para desfazer (a não ser com um backup).')) return;
      try { await S.substituirTudo({ parcerias: [], pagamentos: [], conteudos: [], tarefas: [], marcas: [], interacoes: [], direitos_uso: [], notas_fiscais: [], biblioteca: [], metas: [] }); await UI.recarregar(); aviso('Dados apagados.'); UI.render(); }
      catch (err) { alert('Não foi possível apagar. Nada foi alterado.\n\n' + err.message); }
    });
    if ($('#sair')) { S.usuaria().then((u) => { const el = $('#conta-email'); if (el) el.textContent = u ? `Conectada como ${u.email}` : ''; }); $('#sair').addEventListener('click', async () => { await S.sair(); location.reload(); }); $('#trocar-senha').addEventListener('click', () => UI.telaNovaSenha()); }
  }


  Object.assign(UI, { telaAjustes, ligarAjustes });
})(window.UI);
