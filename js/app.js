/* Navegação e início do app. As telas ficam em js/telas/ e a base em js/base.js. */
(function (UI) {
  const S = window.Store;
  const { $, $$, esc, aviso, salvarPrefs, ligarPeriodo, ligarDicas } = UI;

  /* ---------- navegação ---------- */
  const TELAS = {
    inicio: [UI.telaInicio, UI.ligarInicio], agenda: [UI.telaAgenda, UI.ligarAgenda], tarefas: [UI.telaTarefas, UI.ligarTarefas],
    painel: [UI.telaPainel], parcerias: [UI.telaParcerias, UI.ligarParcerias], relatorios: [UI.telaRelatorios, UI.ligarRelatorios],
    ajustes: [UI.telaAjustes, UI.ligarAjustes], mais: [UI.telaMais],
    producao: [UI.telaProducao, UI.ligarProducao], financas: [UI.telaFinancas, UI.ligarFinancas],
    marcas: [UI.telaMarcas, UI.ligarMarcas], biblioteca: [UI.telaBiblioteca, UI.ligarBiblioteca], direitos: [UI.telaDireitos, UI.ligarDireitos],
    metas: [UI.telaMetas, UI.ligarMetas],
  };
  const NO_MAIS = ['mais', 'producao', 'financas', 'marcas', 'metas', 'biblioteca', 'direitos', 'painel', 'relatorios', 'ajustes']; // no celular, ficam dentro de "Mais"
  function render() {
    const [tela, ligar] = TELAS[UI.prefs.aba] || TELAS.inicio;
    const el = $('#conteudo'); el.innerHTML = tela();
    ligarPeriodo(el);
    if (ligar) ligar();
    // Em cada menu: marca a seção aberta; se ela não está nesse menu, marca "Mais".
    $$('.abas, .abas-baixo').forEach((nav) => {
      const tem = !!nav.querySelector(`[data-aba="${UI.prefs.aba}"]`);
      $$('[data-aba]', nav).forEach((b) => b.classList.toggle('ativa', b.dataset.aba === UI.prefs.aba || (!tem && b.dataset.aba === 'mais' && NO_MAIS.includes(UI.prefs.aba))));
    });
    $$('[data-rel]', el).forEach((b) => b.addEventListener('click', () => { UI.prefs.relModo = b.dataset.rel; salvarPrefs(); render(); }));
    ligarDicas();
    // O botão grande de adicionar parceria só aparece onde faz sentido (no celular ele cobre a tela).
    $('#btn-adicionar').hidden = !!UI.somenteLeitura || !['inicio', 'parcerias', 'painel'].includes(UI.prefs.aba);
  }
  document.addEventListener('click', (e) => {
    const ab = e.target.closest('[data-abrir]');
    if (ab && !e.target.closest('dialog')) { const p = UI.dados.parcerias.find((x) => x.id === ab.dataset.abrir); if (p) UI.abrirFormulario(p); }
  });
  function irPara(aba) { UI.prefs.aba = aba; salvarPrefs(); render(); scrollTo(0, 0); }
  $$('[data-aba]').forEach((b) => b.addEventListener('click', () => irPara(b.dataset.aba)));
  document.addEventListener('click', (e) => { const a = e.target.closest('[data-ir]'); if (a) { e.preventDefault(); irPara(a.dataset.ir); } });
  $('#btn-adicionar').addEventListener('click', () => UI.abrirFormulario(null));

  async function recarregar() {
    UI.dados = await S.carregar();
    if (S.guardarCopia) S.guardarCopia(UI.dados);
  }

  /* ---------- sincronização: o que muda em outro aparelho aparece aqui ---------- */
  // Com uma janela aberta (você editando), espera ela fechar para não atrapalhar.
  let mudouLaFora = false;
  async function atualizarDeFora() {
    if (UI.somenteLeitura) return;
    if ($('#janela').open) { mudouLaFora = true; return; }
    mudouLaFora = false;
    const antes = JSON.stringify(UI.dados);
    try { await recarregar(); } catch { return; }
    if (JSON.stringify(UI.dados) !== antes) { const y = scrollY; render(); scrollTo(0, y); }
  }
  $('#janela').addEventListener('close', () => { if (mudouLaFora) atualizarDeFora(); });
  // Ao voltar para o app (depois de usar outro app no celular), confere se algo mudou.
  let saiuEm = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saiuEm = Date.now();
    else if (saiuEm && Date.now() - saiuEm > 20000) atualizarDeFora();
  });

  // Sem internet: abre a última cópia guardada neste aparelho, só para consulta.
  function abrirCopiaOffline() {
    const c = S.lerCopia ? S.lerCopia() : null;
    if (!c || !Array.isArray(c.parcerias)) return false;
    UI.dados = { parcerias: c.parcerias, pagamentos: c.pagamentos || [], conteudos: c.conteudos || [], tarefas: c.tarefas || [],
      marcas: c.marcas || [], interacoes: c.interacoes || [], direitos_uso: c.direitos_uso || [], notas_fiscais: c.notas_fiscais || [], biblioteca: c.biblioteca || [], metas: c.metas || [] };
    UI.somenteLeitura = true;
    if (c.email) $('#sub-usuaria').textContent = c.email;
    const quando = new Date(c.em);
    const faixa = document.createElement('div');
    faixa.className = 'faixa-offline'; faixa.setAttribute('role', 'status');
    faixa.innerHTML = `<b>Sem internet.</b> Mostrando os dados de ${quando.toLocaleDateString('pt-BR')} às ${quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Para editar, conecte-se.`;
    $('#conteudo').before(faixa);
    $('#btn-adicionar').hidden = true;
    window.addEventListener('online', () => location.reload(), { once: true });
    render();
    return true;
  }

  // Guarda o app no aparelho (abre sem internet e sempre busca a versão nova quando há conexão).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* sem service worker: o app funciona igual, só não abre offline */ });
  }

  // Lido antes do Supabase limpar o endereço: o link do e-mail de "esqueci a senha" chega com type=recovery.
  const HASH_INICIAL = location.hash;
  const VEIO_DO_LINK_DE_SENHA = HASH_INICIAL.includes('type=recovery');
  const LINK_EXPIRADO = /error_code=otp_expired|error=access_denied/.test(HASH_INICIAL);

  (async function iniciar() {
    try {
      let logada;
      try { logada = await S.iniciar(); } catch (err) { if (abrirCopiaOffline()) return; throw err; }
      if (S.modo === 'nuvem' && VEIO_DO_LINK_DE_SENHA && logada) return UI.telaNovaSenha();
      if (S.modo === 'nuvem' && !logada) {
        if (!navigator.onLine && abrirCopiaOffline()) return;
        return UI.telaLogin(LINK_EXPIRADO ? 'Esse link expirou ou já foi usado. Toque em "Esqueci minha senha" para receber outro.' : '');
      }
      try { await recarregar(); } catch (err) { if (abrirCopiaOffline()) return; throw err; }
      if (S.modo === 'nuvem') {
        const u = await S.usuaria(); if (u) { $('#sub-usuaria').textContent = u.email; S.guardarCopia(UI.dados, u.email); }
        // Primeira vez na nuvem: oferece enviar os dados que já estavam guardados neste aparelho.
        let local = null;
        try { local = JSON.parse(localStorage.getItem('gestao-ugc:v1') || 'null'); } catch { /* sem dados locais */ }
        if (!UI.dados.parcerias.length && local && local.parcerias && local.parcerias.length &&
            confirm(`Encontrei ${local.parcerias.length} parcerias salvas neste aparelho.\n\nEnviar todas para a sua conta? Assim elas aparecem em qualquer aparelho.`)) {
          await S.substituirTudo(local); await recarregar(); aviso('Dados enviados para a sua conta.');
        }
        S.ouvirMudancas(atualizarDeFora);
      }
    } catch (err) { $('#conteudo').innerHTML = `<div class="caixa-info"><h3>Não foi possível abrir os dados</h3><p>${esc(err.message)}</p></div>`; return; }
    render();
  })();

  UI.render = render;
  UI.recarregar = recarregar;
  UI.abrirCopiaOffline = abrirCopiaOffline; // usado nos testes
  UI.atualizarDeFora = atualizarDeFora;
})(window.UI);
