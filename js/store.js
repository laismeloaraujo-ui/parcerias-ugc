/* Camada de armazenamento. As telas só conversam com esta interface:
     carregar() -> { parcerias, pagamentos }
     salvarParceria(p, pagamentosDaParceria)   // grava a parceria e substitui os recebimentos dela
     excluirParceria(id)
     substituirTudo({ parcerias, pagamentos })  // restaurar backup
     usuaria() -> { email } | null
   Hoje: LocalStore (dados no próprio aparelho).
   Etapa 2/3: SupabaseStore (login + nuvem + dados separados por usuária).
   Para ligar o Supabase basta preencher js/config.js. As telas não mudam. */
(function () {
  const CHAVE = 'gestao-ugc:v1';
  const CHAVE_COPIA = 'gestao-ugc:copia-offline';
  // Sem internet, o Supabase devolve "Failed to fetch": troca por uma mensagem clara.
  const erroRede = (e) => (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(String((e && e.message) || e))
    ? new Error('Sem internet. Nada foi alterado: tente de novo quando a conexão voltar.') : e);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  const agora = () => new Date().toISOString();

  class LocalStore {
    constructor() { this.modo = 'local'; }
    _ler() {
      try { const s = localStorage.getItem(CHAVE); if (s) return JSON.parse(s); } catch (e) { console.warn(e); }
      return { parcerias: [], pagamentos: [] };
    }
    _gravar(d) { localStorage.setItem(CHAVE, JSON.stringify({ parcerias: d.parcerias, pagamentos: d.pagamentos })); }
    async iniciar() { return true; }
    async usuaria() { return null; }
    async carregar() { return this._ler(); }
    async salvarParceria(p, pags) {
      const d = this._ler();
      const reg = { ...p, id: p.id || uid(), updated_at: agora(), created_at: p.created_at || agora() };
      const i = d.parcerias.findIndex((x) => x.id === reg.id);
      if (i >= 0) d.parcerias[i] = reg; else d.parcerias.push(reg);
      d.pagamentos = d.pagamentos.filter((g) => g.parceria_id !== reg.id)
        .concat(pags.map((g) => ({ ...g, id: g.id || uid(), parceria_id: reg.id, created_at: g.created_at || agora() })));
      this._gravar(d);
      return reg;
    }
    async excluirParceria(id) {
      const d = this._ler();
      d.parcerias = d.parcerias.filter((x) => x.id !== id);
      d.pagamentos = d.pagamentos.filter((g) => g.parceria_id !== id);
      this._gravar(d);
    }
    async substituirTudo(d) { this._gravar({ parcerias: d.parcerias || [], pagamentos: d.pagamentos || [] }); }
  }

  /* Nuvem (Supabase). Precisa de supabase/schema.sql + supabase/migracoes/*.sql.
     O banco garante (RLS) que cada usuária só lê e grava as próprias linhas.
     Testes do banco: scripts/testar-banco.mjs. */
  class SupabaseStore {
    constructor(url, chave) { this.modo = 'nuvem'; this.url = url; this.chave = chave; this.sb = null; }
    async iniciar() {
      if (!window.supabase) {
        await new Promise((ok, erro) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.min.js';
          s.onload = ok; s.onerror = erro; document.head.appendChild(s);
        });
      }
      // "Manter conectada": sim = sessão guardada no aparelho (localStorage);
      // não = sessão só enquanto o navegador estiver aberto (sessionStorage).
      const lugar = () => (this.manterConectada() ? localStorage : sessionStorage);
      const armazenamento = {
        getItem: (k) => { try { return lugar().getItem(k); } catch { return null; } },
        setItem: (k, v) => { try { lugar().setItem(k, v); } catch { /* sem armazenamento */ } },
        removeItem: (k) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* sem armazenamento */ } },
      };
      this.sb = window.supabase.createClient(this.url, this.chave, { auth: { storage: armazenamento, persistSession: true, detectSessionInUrl: true } });
      const { data } = await this.sb.auth.getSession();
      return !!data.session;
    }
    manterConectada() { try { return localStorage.getItem('gestao-ugc:manter') !== 'nao'; } catch { return true; } }
    async entrar(email, senha, manter = true) {
      try { localStorage.setItem('gestao-ugc:manter', manter ? 'sim' : 'nao'); } catch { /* sem armazenamento */ }
      const { error } = await this.sb.auth.signInWithPassword({ email, password: senha });
      if (error) throw error;
    }
    async esqueciSenha(email) {
      const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      if (error) throw error;
    }
    async novaSenha(senha) { const { error } = await this.sb.auth.updateUser({ password: senha }); if (error) throw error; }
    async criarConta(email, senha) {
      const { data, error } = await this.sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
      return !!data.session; // true = já entrou; false = precisa confirmar o e-mail
    }
    async sair() { this.apagarCopia(); await this.sb.auth.signOut(); }

    // Cópia dos dados no aparelho, para abrir sem internet (só leitura).
    // "Manter conectada" desmarcado: a cópia fica só enquanto o navegador estiver aberto.
    guardarCopia(d, email) {
      try {
        const ant = this.lerCopia();
        const copia = JSON.stringify({ email: email || (ant && ant.email) || '', em: agora(), parcerias: d.parcerias, pagamentos: d.pagamentos });
        const [usar, outro] = this.manterConectada() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
        usar.setItem(CHAVE_COPIA, copia); outro.removeItem(CHAVE_COPIA);
      } catch { /* sem espaço ou sem armazenamento: segue sem cópia */ }
    }
    lerCopia() {
      try { const s = sessionStorage.getItem(CHAVE_COPIA) || localStorage.getItem(CHAVE_COPIA); return s ? JSON.parse(s) : null; } catch { return null; }
    }
    apagarCopia() { try { localStorage.removeItem(CHAVE_COPIA); sessionStorage.removeItem(CHAVE_COPIA); } catch { /* sem armazenamento */ } }
    async usuaria() { const { data } = await this.sb.auth.getUser(); return data.user ? { email: data.user.email, id: data.user.id } : null; }
    async carregar() {
      const [a, b] = await Promise.all([this.sb.from('parcerias').select('*'), this.sb.from('pagamentos').select('*')]);
      if (a.error) throw erroRede(a.error); if (b.error) throw erroRede(b.error);
      const num = (x) => (x == null ? null : Number(x));
      return {
        parcerias: a.data.map((p) => ({ ...p, valor_produto: num(p.valor_produto), cache_contratado: num(p.cache_contratado) })),
        pagamentos: b.data.map((g) => ({ ...g, valor: num(g.valor) })),
      };
    }
    // Parceria + recebimentos numa única operação no banco (função salvar_parceria,
    // migração 001): se algo falhar, nada muda. As regras RLS continuam valendo.
    async salvarParceria(p, pags) {
      const { origem, user_id, updated_at, ...resto } = p;
      const reg = { ...resto, id: p.id || uid() };
      const recebimentos = pags.map((g) => ({ id: g.id || uid(), valor: g.valor, data: g.data || null, observacao: g.observacao || null }));
      const { data, error } = await this.sb.rpc('salvar_parceria', { p: reg, pags: recebimentos });
      if (error) throw erroRede(error);
      return data;
    }
    async excluirParceria(id) { const r = await this.sb.from('parcerias').delete().eq('id', id); if (r.error) throw erroRede(r.error); }
    // Restaurar backup / apagar tudo: tudo ou nada (função substituir_tudo, migração 001).
    async substituirTudo(d) {
      const P = (d.parcerias || []).map((p) => { const { origem, user_id, ...resto } = p; return { ...resto, observacoes: [p.observacoes, origem].filter(Boolean).join(' | ') || null }; });
      const G = (d.pagamentos || []).map((g) => ({ id: g.id, parceria_id: g.parceria_id, valor: g.valor, data: g.data || null, observacao: g.observacao || null, created_at: g.created_at || null }));
      const { error } = await this.sb.rpc('substituir_tudo', { d: { parcerias: P, pagamentos: G } });
      if (error) throw erroRede(error);
    }
  }

  const cfg = window.APP_CONFIG || {};
  // Modo de teste: em localhost, ?modo=local usa só o navegador (nunca a nuvem). No site não tem efeito.
  const testeLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('modo') === 'local';
  window.Store = cfg.supabaseUrl && cfg.supabaseAnonKey && !testeLocal ? new SupabaseStore(cfg.supabaseUrl, cfg.supabaseAnonKey) : new LocalStore();
  window.novoId = uid;
})();
