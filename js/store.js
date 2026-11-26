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

  /* Pronto para a etapa 2/3. Ainda NÃO testado: só funciona depois de criar o
     projeto no Supabase e rodar supabase/schema.sql. O banco garante (RLS) que
     cada usuária só lê e grava as próprias linhas. */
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
    async sair() { await this.sb.auth.signOut(); }
    async usuaria() { const { data } = await this.sb.auth.getUser(); return data.user ? { email: data.user.email, id: data.user.id } : null; }
    async carregar() {
      const [a, b] = await Promise.all([this.sb.from('parcerias').select('*'), this.sb.from('pagamentos').select('*')]);
      if (a.error) throw a.error; if (b.error) throw b.error;
      const num = (x) => (x == null ? null : Number(x));
      return {
        parcerias: a.data.map((p) => ({ ...p, valor_produto: num(p.valor_produto), cache_contratado: num(p.cache_contratado) })),
        pagamentos: b.data.map((g) => ({ ...g, valor: num(g.valor) })),
      };
    }
    async salvarParceria(p, pags) {
      const u = await this.usuaria();
      const { origem, created_at, ...resto } = p;
      const reg = { ...resto, id: p.id || uid(), user_id: u.id, updated_at: agora() };
      if (created_at) reg.created_at = created_at;
      let r = await this.sb.from('parcerias').upsert(reg); if (r.error) throw r.error;
      r = await this.sb.from('pagamentos').delete().eq('parceria_id', reg.id); if (r.error) throw r.error;
      if (pags.length) {
        r = await this.sb.from('pagamentos').insert(pags.map((g) => ({ id: g.id || uid(), user_id: u.id, parceria_id: reg.id, valor: g.valor, data: g.data || null, observacao: g.observacao || null })));
        if (r.error) throw r.error;
      }
      return reg;
    }
    async excluirParceria(id) { const r = await this.sb.from('parcerias').delete().eq('id', id); if (r.error) throw r.error; }
    async substituirTudo(d) {
      const u = await this.usuaria();
      await this.sb.from('pagamentos').delete().eq('user_id', u.id);
      await this.sb.from('parcerias').delete().eq('user_id', u.id);
      const P = (d.parcerias || []).map((p) => { const { origem, ...resto } = p; return { ...resto, observacoes: [p.observacoes, origem].filter(Boolean).join(' | ') || null, user_id: u.id }; });
      const G = (d.pagamentos || []).map((g) => ({ id: g.id, parceria_id: g.parceria_id, valor: g.valor, data: g.data || null, observacao: g.observacao || null, user_id: u.id }));
      let r = await this.sb.from('parcerias').insert(P); if (r.error) throw r.error;
      if (G.length) { r = await this.sb.from('pagamentos').insert(G); if (r.error) throw r.error; }
    }
  }

  const cfg = window.APP_CONFIG || {};
  window.Store = cfg.supabaseUrl && cfg.supabaseAnonKey ? new SupabaseStore(cfg.supabaseUrl, cfg.supabaseAnonKey) : new LocalStore();
  window.novoId = uid;
})();
