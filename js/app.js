/* Navegação e início do app. As telas ficam em js/telas/ e a base em js/base.js. */
(function (UI) {
  const S = window.Store;
  const { $, $$, esc, aviso, salvarPrefs, ligarPeriodo, ligarDicas } = UI;

  /* ---------- navegação ---------- */
  const TELAS = { painel: [UI.telaPainel], parcerias: [UI.telaParcerias, UI.ligarParcerias], relatorios: [UI.telaRelatorios], ajustes: [UI.telaAjustes, UI.ligarAjustes] };
  function render() {
    const [tela, ligar] = TELAS[UI.prefs.aba] || TELAS.painel;
    const el = $('#conteudo'); el.innerHTML = tela();
    ligarPeriodo(el);
    if (ligar) ligar();
    $$('[data-aba]').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === UI.prefs.aba));
    $$('[data-rel]', el).forEach((b) => b.addEventListener('click', () => { UI.prefs.relModo = b.dataset.rel; salvarPrefs(); render(); }));
    ligarDicas();
  }
  document.addEventListener('click', (e) => {
    const ab = e.target.closest('[data-abrir]');
    if (ab && !e.target.closest('dialog')) { const p = UI.dados.parcerias.find((x) => x.id === ab.dataset.abrir); if (p) UI.abrirFormulario(p); }
  });
  $$('[data-aba]').forEach((b) => b.addEventListener('click', () => { UI.prefs.aba = b.dataset.aba; salvarPrefs(); render(); scrollTo(0, 0); }));
  $('#btn-adicionar').addEventListener('click', () => UI.abrirFormulario(null));

  async function recarregar() { UI.dados = await S.carregar(); }

  // Lido antes do Supabase limpar o endereço: o link do e-mail de "esqueci a senha" chega com type=recovery.
  const HASH_INICIAL = location.hash;
  const VEIO_DO_LINK_DE_SENHA = HASH_INICIAL.includes('type=recovery');
  const LINK_EXPIRADO = /error_code=otp_expired|error=access_denied/.test(HASH_INICIAL);

  (async function iniciar() {
    try {
      const logada = await S.iniciar();
      if (S.modo === 'nuvem' && VEIO_DO_LINK_DE_SENHA && logada) return UI.telaNovaSenha();
      if (S.modo === 'nuvem' && !logada) return UI.telaLogin(LINK_EXPIRADO ? 'Esse link expirou ou já foi usado. Toque em "Esqueci minha senha" para receber outro.' : '');
      await recarregar();
      if (S.modo === 'nuvem') {
        const u = await S.usuaria(); if (u) $('#sub-usuaria').textContent = u.email;
        // Primeira vez na nuvem: oferece enviar os dados que já estavam guardados neste aparelho.
        let local = null;
        try { local = JSON.parse(localStorage.getItem('gestao-ugc:v1') || 'null'); } catch { /* sem dados locais */ }
        if (!UI.dados.parcerias.length && local && local.parcerias && local.parcerias.length &&
            confirm(`Encontrei ${local.parcerias.length} parcerias salvas neste aparelho.\n\nEnviar todas para a sua conta? Assim elas aparecem em qualquer aparelho.`)) {
          await S.substituirTudo(local); await recarregar(); aviso('Dados enviados para a sua conta.');
        }
      }
    } catch (err) { $('#conteudo').innerHTML = `<div class="caixa-info"><h3>Não foi possível abrir os dados</h3><p>${esc(err.message)}</p></div>`; return; }
    render();
  })();

  UI.render = render;
  UI.recarregar = recarregar;
})(window.UI);
