// Teste de regressão das telas (rodar no navegador, em localhost/?modo=local com dados de exemplo).
// Tira uma "foto" (HTML) de cada tela e do formulário. Uso no console:
//   await fotoTelas()            -> objeto { nomeDaTela: html }
window.fotoTelas = async function () {
  const espera = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => document.querySelector(s);
  const foto = {};
  const aba = async (nome) => { q(`.abas-baixo [data-aba="${nome}"]`).click(); await espera(); };
  const periodo = async (tipo) => { const s = q('[data-periodo="tipo"]'); s.value = tipo; s.dispatchEvent(new Event('change')); await espera(); };

  for (const tipo of ['tudo', 'ano', 'mes']) {
    await aba('painel'); await periodo(tipo); foto[`painel-${tipo}`] = q('#conteudo').innerHTML;
    await aba('parcerias');
    for (const v of ['cards', 'tabela']) { q(`[data-vista="${v}"]`).click(); await espera(); foto[`parcerias-${tipo}-${v}`] = q('#conteudo').innerHTML; }
    const st = q('#f-status'); st.value = 'abertas'; st.dispatchEvent(new Event('change')); await espera(); foto[`parcerias-${tipo}-abertas`] = q('#lista').innerHTML;
    st.value = 'todos'; st.dispatchEvent(new Event('change')); await espera();
    await aba('relatorios');
    for (const m of ['contratado', 'recebido']) { q(`[data-rel="${m}"]`).click(); await espera(); foto[`relatorios-${tipo}-${m}`] = q('#conteudo').innerHTML; }
  }
  await aba('ajustes'); foto.ajustes = q('#conteudo').innerHTML.replace(/Conectada como [^<]*/, '');

  await aba('parcerias'); await periodo('tudo');
  const ids = [...document.querySelectorAll('#lista [data-abrir]')].slice(0, 6).map((e) => e.dataset.abrir);
  for (const id of ids) {
    document.querySelector(`#lista [data-abrir="${id}"]`).click(); await espera();
    foto[`form-${id}`] = q('#janela').innerHTML;
    if (q('#duplicar')) { q('#duplicar').click(); await espera(); foto[`form-copia-${id}`] = q('#janela').innerHTML; }
    q('#janela').close(); await espera();
  }
  q('#btn-adicionar').click(); await espera(); foto['form-novo'] = q('#janela').innerHTML; q('#janela').close();
  await aba('painel');
  return foto;
};
