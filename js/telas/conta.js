/* Entrar, esqueci a senha, criar conta e senha nova. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc } = UI;

  function esconderNavegacao() {
    $('#btn-adicionar').hidden = true;
    $$('.abas, .abas-baixo').forEach((n) => (n.hidden = true));
  }
  function traduzirErro(err) {
    const m = String((err && err.message) || err);
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
    if (/Email not confirmed/i.test(m)) return 'Você ainda não confirmou o e-mail. Abra o e-mail do cadastro e toque no link de confirmação.';
    if (/rate limit|only request this after/i.test(m)) return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
    if (/should be different/i.test(m)) return 'A nova senha precisa ser diferente da antiga.';
    if (/at least|Password should/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.';
    if (/already registered/i.test(m)) return 'Esse e-mail já tem conta. Toque em Entrar (ou em Esqueci minha senha).';
    return m;
  }

  function telaLogin(mensagem) {
    esconderNavegacao();
    const manter = S.manterConectada ? S.manterConectada() : true;
    const cadastro = !!(window.APP_CONFIG || {}).permitirCadastro;
    $('#conteudo').innerHTML = `<div class="login caixa-info"><h3>Entrar</h3>
      ${mensagem ? `<p style="color:var(--vinho);font-weight:600">${esc(mensagem)}</p>` : ''}
      <p>Use seu e-mail e senha.</p>${cadastro ? '<p style="font-size:13px">Primeira vez? Digite seu e-mail, crie uma senha (mínimo 8 caracteres) e toque em <b>Criar conta</b>.</p>' : ''}
      <form class="form" id="f-login"><input name="email" type="email" placeholder="E-mail" required autocomplete="email"><input name="senha" type="password" placeholder="Senha" required autocomplete="current-password">
      <label class="check" style="flex-direction:row;align-items:center;gap:8px;margin:0 0 12px;color:var(--tinta)"><input type="checkbox" name="manter" ${manter ? 'checked' : ''} style="width:20px;height:20px;margin:0"> Manter conectada neste aparelho</label>
      <div class="controles"><button class="btn btn-principal">Entrar</button>${cadastro ? '<button type="button" class="btn" id="criar">Criar conta</button>' : ''}</div>
      <button type="button" class="btn-texto" id="esqueci" style="margin-top:12px">Esqueci minha senha</button></form>
      <p style="font-size:12px;color:var(--tinta-3)">Desmarque "Manter conectada" em aparelhos que não são seus: assim a conta sai sozinha quando o navegador fechar.</p></div>`;
    const f = $('#f-login');
    f.addEventListener('submit', async (e) => { e.preventDefault(); try { await S.entrar(f.email.value, f.senha.value, f.manter.checked); location.reload(); } catch (err) { alert(traduzirErro(err)); } });
    $('#esqueci').addEventListener('click', async () => {
      const email = (f.email.value || prompt('Digite o seu e-mail:') || '').trim();
      if (!email) return;
      try {
        await S.esqueciSenha(email);
        alert(`Se existir uma conta com ${email}, vai chegar um e-mail com um link para criar uma senha nova.\n\nAbra o e-mail neste aparelho e toque no link. Olhe também no spam.`);
      } catch (err) { alert(traduzirErro(err)); }
    });
    if ($('#criar')) $('#criar').addEventListener('click', async () => {
      if (!f.email.value || f.senha.value.length < 8) { alert('Preencha o e-mail e uma senha com pelo menos 8 caracteres.'); return; }
      try {
        const entrou = await S.criarConta(f.email.value, f.senha.value);
        if (entrou) location.reload();
        else alert('Conta criada! Abra o e-mail que chegou e toque no link de confirmação. Depois volte aqui e toque em Entrar.');
      } catch (err) { alert(traduzirErro(err)); }
    });
  }

  function telaNovaSenha() {
    esconderNavegacao();
    $('#conteudo').innerHTML = `<div class="login caixa-info"><h3>Criar senha nova</h3><p>Digite a senha nova duas vezes (mínimo 8 caracteres).</p>
      <form class="form" id="f-nova"><input name="s1" type="password" placeholder="Senha nova" required autocomplete="new-password"><input name="s2" type="password" placeholder="Repita a senha nova" required autocomplete="new-password">
      <div class="controles"><button class="btn btn-principal">Salvar senha nova</button></div></form></div>`;
    const f = $('#f-nova');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (f.s1.value.length < 8) { alert('A senha precisa ter pelo menos 8 caracteres.'); return; }
      if (f.s1.value !== f.s2.value) { alert('As duas senhas não estão iguais.'); return; }
      try { await S.novaSenha(f.s1.value); alert('Senha nova salva!'); location.replace(location.origin + location.pathname); }
      catch (err) { alert(traduzirErro(err)); }
    });
  }


  Object.assign(UI, { esconderNavegacao, traduzirErro, telaLogin, telaNovaSenha });
})(window.UI);
