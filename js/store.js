/* Camada de armazenamento. As telas só conversam com esta interface:
     carregar() -> { parcerias, pagamentos, conteudos, tarefas }
     salvarParceria(p, pagamentosDaParceria, conteudosDaParceria?)  // tudo de uma vez; sem a 3ª lista, não mexe nos conteúdos
     excluirParceria(id)
     salvarTarefa(t) / excluirTarefa(id)
     substituirTudo({ parcerias, pagamentos, conteudos?, tarefas? })  // restaurar backup (sem a lista = mantém os atuais)
     ouvirMudancas(fn)   // nuvem: avisa quando algo muda em outro aparelho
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
    _lerBruto() {
      try { const s = localStorage.getItem(CHAVE); if (s) return JSON.parse(s); } catch (e) { console.warn(e); }
      return { parcerias: [], pagamentos: [], conteudos: [], tarefas: [] };
    }
    _ler() {
      const d = this._lerBruto();
      return { parcerias: d.parcerias || [], pagamentos: d.pagamentos || [], conteudos: d.conteudos || [], tarefas: d.tarefas || [] };
    }
    _gravar(d) { localStorage.setItem(CHAVE, JSON.stringify({ parcerias: d.parcerias, pagamentos: d.pagamentos, conteudos: d.conteudos || [], tarefas: d.tarefas || [] })); }
    async iniciar() { return true; }
    async usuaria() { return null; }
    async carregar() { return this._ler(); }
    async salvarParceria(p, pags, conts) {
      const d = this._ler();
      const reg = { ...p, id: p.id || uid(), updated_at: agora(), created_at: p.created_at || agora() };
      const i = d.parcerias.findIndex((x) => x.id === reg.id);
      if (i >= 0) d.parcerias[i] = reg; else d.parcerias.push(reg);
      d.pagamentos = d.pagamentos.filter((g) => g.parceria_id !== reg.id)
        .concat(pags.map((g) => ({ ...g, id: g.id || uid(), parceria_id: reg.id, created_at: g.created_at || agora() })));
      if (conts) {
        d.conteudos = d.conteudos.filter((c) => c.parceria_id !== reg.id)
          .concat(conts.map((c) => ({ ...c, id: c.id || uid(), parceria_id: reg.id, created_at: c.created_at || agora(), updated_at: agora() })));
      }
      this._gravar(d);
      return reg;
    }
    async excluirParceria(id) {
      const d = this._ler();
      d.parcerias = d.parcerias.filter((x) => x.id !== id);
      d.pagamentos = d.pagamentos.filter((g) => g.parceria_id !== id);
      d.conteudos = d.conteudos.filter((c) => c.parceria_id !== id);
      d.tarefas = d.tarefas.map((t) => (t.parceria_id === id ? { ...t, parceria_id: null } : t));
      this._gravar(d);
    }
    async salvarTarefa(t) {
      if (!String(t.titulo || '').trim()) throw new Error('Escreva o que precisa ser feito.');
      const d = this._ler();
      const reg = { ...t, id: t.id || uid(), updated_at: agora(), created_at: t.created_at || agora() };
      const i = d.tarefas.findIndex((x) => x.id === reg.id);
      if (i >= 0) d.tarefas[i] = reg; else d.tarefas.push(reg);
      this._gravar(d);
      return reg;
    }
    async excluirTarefa(id) { const d = this._ler(); d.tarefas = d.tarefas.filter((t) => t.id !== id); this._gravar(d); }
    // Igual ao banco: backup sem conteúdos/tarefas mantém os atuais (só os que ainda têm parceria, no caso dos conteúdos).
    async substituirTudo(n) {
      const atual = this._ler();
      const parcerias = n.parcerias || [];
      const ids = new Set(parcerias.map((p) => p.id));
      const conteudos = (n.conteudos || atual.conteudos).filter((c) => ids.has(c.parceria_id));
      const tarefas = (n.tarefas || atual.tarefas).map((t) => (t.parceria_id && !ids.has(t.parceria_id) ? { ...t, parceria_id: null } : t));
      this._gravar({ parcerias, pagamentos: n.pagamentos || [], conteudos, tarefas });
    }
    ouvirMudancas() { return () => {}; }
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
        const copia = JSON.stringify({ email: email || (ant && ant.email) || '', em: agora(), parcerias: d.parcerias, pagamentos: d.pagamentos, conteudos: d.conteudos || [], tarefas: d.tarefas || [] });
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
      const [a, b, c, t] = await Promise.all(['parcerias', 'pagamentos', 'conteudos', 'tarefas'].map((tb) => this.sb.from(tb).select('*')));
      if (a.error) throw erroRede(a.error); if (b.error) throw erroRede(b.error);
      // Tabelas novas (migração 002): se ainda não existirem, o app segue funcionando sem elas.
      const tabelaFaltando = (e) => e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|Could not find the table/i.test(e.message));
      for (const r of [c, t]) if (r.error && !tabelaFaltando(r.error)) throw erroRede(r.error);
      this.temFase1 = !c.error && !t.error;
      // Migração 003 (horário, rede e legenda nos conteúdos): confere se as colunas já existem.
      if (this.temFase1) { const r3 = await this.sb.from('conteudos').select('legenda').limit(1); this.temFase2 = !r3.error; }
      else this.temFase2 = false;
      const num = (x) => (x == null ? null : Number(x));
      return {
        parcerias: a.data.map((p) => ({ ...p, valor_produto: num(p.valor_produto), cache_contratado: num(p.cache_contratado) })),
        pagamentos: b.data.map((g) => ({ ...g, valor: num(g.valor) })),
        conteudos: c.error ? [] : c.data.map((x) => ({ ...x, postagem_hora: x.postagem_hora ? x.postagem_hora.slice(0, 5) : null })),
        tarefas: t.error ? [] : t.data.map((x) => ({ ...x, hora: x.hora ? x.hora.slice(0, 5) : null })),
      };
    }
    // Parceria + recebimentos numa única operação no banco (função salvar_parceria,
    // migração 001): se algo falhar, nada muda. As regras RLS continuam valendo.
    async salvarParceria(p, pags, conts) {
      const { origem, user_id, updated_at, ...resto } = p;
      const reg = { ...resto, id: p.id || uid() };
      const recebimentos = pags.map((g) => ({ id: g.id || uid(), valor: g.valor, data: g.data || null, observacao: g.observacao || null }));
      const args = { p: reg, pags: recebimentos };
      if (conts) args.conts = conts.map((c) => ({ id: c.id || uid(), tipo: c.tipo, titulo: c.titulo || null, etapa: c.etapa,
        gravacao_prevista: c.gravacao_prevista || null, entrega_prevista: c.entrega_prevista || null, postagem_prevista: c.postagem_prevista || null,
        postado_em: c.postado_em || null, link: c.link || null, observacoes: c.observacoes || null, ordem: c.ordem ?? null,
        ...(this.temFase2 ? { postagem_hora: c.postagem_hora || null, rede: c.rede || null, legenda: c.legenda || null } : {}) }));
      const { data, error } = await this.sb.rpc('salvar_parceria', args);
      if (error) throw erroRede(error);
      return data;
    }
    async excluirParceria(id) { const r = await this.sb.from('parcerias').delete().eq('id', id); if (r.error) throw erroRede(r.error); }
    async salvarTarefa(t) {
      if (!String(t.titulo || '').trim()) throw new Error('Escreva o que precisa ser feito.');
      const reg = { id: t.id || uid(), titulo: t.titulo.trim(), data: t.data || null, hora: t.hora || null, parceria_id: t.parceria_id || null,
        feita: !!t.feita, feita_em: t.feita ? (t.feita_em || agora()) : null, observacoes: t.observacoes || null };
      const { data, error } = await this.sb.from('tarefas').upsert(reg).select().single();
      if (error) throw erroRede(error);
      return data;
    }
    async excluirTarefa(id) { const r = await this.sb.from('tarefas').delete().eq('id', id); if (r.error) throw erroRede(r.error); }
    // Tempo real: quando algo muda (em qualquer aparelho), avisa o app. O banco só manda as mudanças da própria usuária.
    ouvirMudancas(fn) {
      let espera;
      const avisar = () => { clearTimeout(espera); espera = setTimeout(fn, 600); };
      const canal = this.sb.channel('mudancas');
      for (const tb of ['parcerias', 'pagamentos', 'conteudos', 'tarefas']) canal.on('postgres_changes', { event: '*', schema: 'public', table: tb }, avisar);
      canal.subscribe();
      return () => this.sb.removeChannel(canal);
    }
    // Restaurar backup / apagar tudo: tudo ou nada (função substituir_tudo, migração 001).
    async substituirTudo(d) {
      const P = (d.parcerias || []).map((p) => { const { origem, user_id, ...resto } = p; return { ...resto, observacoes: [p.observacoes, origem].filter(Boolean).join(' | ') || null }; });
      const G = (d.pagamentos || []).map((g) => ({ id: g.id, parceria_id: g.parceria_id, valor: g.valor, data: g.data || null, observacao: g.observacao || null, created_at: g.created_at || null }));
      const d2 = { parcerias: P, pagamentos: G };
      if (Array.isArray(d.conteudos)) d2.conteudos = d.conteudos.map(({ user_id, updated_at, ...c }) => c);
      if (Array.isArray(d.tarefas)) d2.tarefas = d.tarefas.map(({ user_id, updated_at, ...t }) => t);
      const { error } = await this.sb.rpc('substituir_tudo', { d: d2 });
      if (error) throw erroRede(error);
    }
  }

  const cfg = window.APP_CONFIG || {};
  // Modo de teste: em localhost, ?modo=local usa só o navegador (nunca a nuvem). No site não tem efeito.
  const testeLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('modo') === 'local';
  window.Store = cfg.supabaseUrl && cfg.supabaseAnonKey && !testeLocal ? new SupabaseStore(cfg.supabaseUrl, cfg.supabaseAnonKey) : new LocalStore();
  window.novoId = uid;
})();
