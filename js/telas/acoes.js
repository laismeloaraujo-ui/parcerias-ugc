/* Peças usadas por várias telas: ações de um toque (com "Desfazer"), lista por trás de cada número,
   linha de pendência/evento e a janela de tarefa. */
(function (UI) {
  const C = window.Calc;
  const S = window.Store;
  const { $, $$, esc, brl, dataBR, numCampo, aviso } = UI;

  const SEM_INTERNET = 'Sem internet: você está vendo uma cópia guardada. Para salvar, conecte-se.';
  const temFase1 = () => S.modo === 'local' || !!S.temFase1;
  const temFase3 = () => S.modo === 'local' || !!S.temFase3;
  const temFase4 = () => S.modo === 'local' || !!S.temFase4;
  // Planos (migração 006). Sem plano carregado (modo local ou banco antigo) = tudo liberado.
  const plano = () => (S.modo === 'nuvem' && S.plano) || null;
  const liberado = (r) => { const p = plano(); return !p || !p.recursos || p.recursos[r] !== false; };
  const limite = (r) => { const p = plano(); const v = p && p.limites ? p.limites[r] : null; return v == null ? null : Number(v); };
  const AVISO_PLANO = { metas: 'Metas fazem parte do plano Completo.', arquivos: 'Enviar arquivos faz parte do plano Completo. Textos e links continuam liberados.' };
  const pagsDe = (id) => UI.dados.pagamentos.filter((g) => g.parceria_id === id).map((g) => ({ ...g }));
  const contsDe = (id) => (UI.dados.conteudos || []).filter((c) => c.parceria_id === id)
    .sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || String(a.created_at || '').localeCompare(String(b.created_at || ''))).map((c) => ({ ...c }));
  const parceria = (id) => UI.dados.parcerias.find((p) => p.id === id);

  /* ---------- aviso com "Desfazer" ---------- */
  function avisoDesfazer(msg, desfazer) {
    let el = $('#aviso-desfazer');
    if (!el) { el = document.createElement('div'); el.id = 'aviso-desfazer'; el.className = 'aviso-desfazer'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = `<span>${esc(msg)}</span><button type="button">Desfazer</button>`;
    el.classList.add('mostrar');
    clearTimeout(avisoDesfazer.t); avisoDesfazer.t = setTimeout(() => el.classList.remove('mostrar'), 6000);
    $('button', el).onclick = async () => {
      el.classList.remove('mostrar');
      await executar(desfazer, 'Desfeito.');
    };
  }

  // Roda uma gravação, recarrega e redesenha. Se der erro, avisa e nada muda.
  async function executar(fn, msgOk) {
    if (UI.somenteLeitura) { alert(SEM_INTERNET); return false; }
    try {
      await fn();
      await UI.recarregar(); UI.render();
      if (msgOk) aviso(msgOk);
      return true;
    } catch (err) { alert('Não foi possível salvar. Nada foi alterado.\n\n' + err.message); return false; }
  }

  // Guarda como a parceria estava, para o "Desfazer".
  function fotoParceria(id) {
    const p = { ...parceria(id) }, pags = pagsDe(id), conts = contsDe(id);
    return () => S.salvarParceria(p, pags, temFase1() ? conts : undefined);
  }

  /* ---------- ações de um toque ---------- */
  async function acao(tipo, id) {
    const hoje = C.hojeISO();
    if (tipo === 'produto') {
      const p = parceria(id); const volta = fotoParceria(id);
      if (await executar(() => S.salvarParceria(C.acaoProdutoChegou(p, hoje), pagsDe(id)))) avisoDesfazer(`Produto de ${p.marca} marcado como recebido.`, volta);
    } else if (tipo === 'entregar') {
      const p = parceria(id); const volta = fotoParceria(id);
      const novo = C.acaoEntregue(p, pagsDe(id), hoje);
      if (await executar(() => S.salvarParceria(novo, pagsDe(id)))) avisoDesfazer(`${p.marca}: entrega feita · ${novo.status}.`, volta);
    } else if (tipo === 'receber') {
      abrirRecebimento(parceria(id));
    } else if (tipo === 'avancar') {
      const c = (UI.dados.conteudos || []).find((x) => x.id === id); if (!c) return;
      const p = parceria(c.parceria_id); const volta = fotoParceria(p.id);
      const r = C.acaoAvancarConteudo(p, contsDe(p.id), id, hoje);
      const nova = r.conts.find((x) => x.id === id).etapa;
      if (await executar(() => S.salvarParceria(r.p, pagsDe(p.id), r.conts)))
        avisoDesfazer(`${C.rotuloConteudo(c, UI.dados.conteudos)} de ${p.marca}: ${C.NOME_ETAPA[nova]}.`, volta);
    } else if (tipo === 'feita') {
      const t = (UI.dados.tarefas || []).find((x) => x.id === id); if (!t) return;
      const antes = { ...t };
      if (await executar(() => S.salvarTarefa({ ...t, feita: !t.feita, feita_em: t.feita ? null : new Date().toISOString() })))
        avisoDesfazer(t.feita ? 'Tarefa reaberta.' : 'Tarefa concluída.', () => S.salvarTarefa(antes));
    } else if (tipo === 'followup') {
      const i = (UI.dados.interacoes || []).find((x) => x.id === id); if (!i) return;
      const antes = { ...i };
      if (await executar(() => S.salvarItem('interacoes', { ...i, followup_feito: !i.followup_feito })))
        avisoDesfazer(i.followup_feito ? 'Follow-up reaberto.' : 'Follow-up feito.', () => S.salvarItem('interacoes', antes));
    } else if (tipo === 'marca') {
      UI.abrirMarca(id);
    } else if (tipo === 'direito') {
      const dr = (UI.dados.direitos_uso || []).find((x) => x.id === id); if (dr) UI.abrirDireito(dr);
    } else if (tipo === 'abrir') {
      const p = parceria(id); if (p) UI.abrirFormulario(p);
    } else if (tipo === 'tarefa') {
      const t = (UI.dados.tarefas || []).find((x) => x.id === id); if (t) abrirTarefa(t);
    }
  }

  /* ---------- "Recebi": quanto entrou (pode ser parcial) ---------- */
  function abrirRecebimento(p) {
    const pags = pagsDe(p.id);
    const falta = C.saldoDe(p, C.indexarPagamentos(UI.dados.pagamentos));
    const j = $('#janela');
    j.innerHTML = `
      <form class="form form-curto" novalidate>
        <div class="form-topo"><h2>Recebi de ${esc(p.marca)}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <p class="nota" style="margin:10px 0">Contratado ${brl(C.contratado(p))} · já recebido ${brl(C.recebidoDe(p, C.indexarPagamentos(UI.dados.pagamentos)))} · falta ${brl(falta)}</p>
          <div class="linha-campos">
            <label>Quanto entrou (R$)<input type="number" step="0.01" min="0" inputmode="decimal" name="valor" value="${falta || ''}" required></label>
            <label>Data em que entrou<input type="date" name="data" value="${C.hojeISO()}" required></label>
          </div>
          <p class="nota">Pode ser só uma parte: o restante continua em "A receber".</p>
        </div>
        <div class="form-rodape"><div></div><div class="dir"><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Registrar</button></div></div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const valor = numCampo(f.valor.value);
      if (!(valor > 0)) { alert('Informe quanto entrou.'); return; }
      if (!f.data.value) { alert('Informe a data.'); return; }
      const volta = fotoParceria(p.id);
      const r = C.acaoRecebi(p, pags, valor, f.data.value);
      j.close();
      if (await executar(() => S.salvarParceria(r.p, r.pags))) avisoDesfazer(`${brl(valor)} de ${p.marca} registrado.`, volta);
    });
    j.showModal(); f.valor.focus(); f.valor.select();
  }

  /* ---------- linha de pendência (Início e Tarefas) ---------- */
  const TEXTO_ACAO = { receber: 'Recebi', entregar: 'Entreguei', produto: 'Chegou', feita: 'Feita', abrir: 'Completar', followup: 'Feito', direito: 'Ver' };
  function htmlPendencia(x) {
    const quando = (d) => (d ? (d === C.hojeISO() ? 'hoje' : dataBR(d).slice(0, 5)) : '');
    let titulo, det, abrir, botao = TEXTO_ACAO[x.acao];
    if (x.origem === 'tarefa') {
      titulo = x.t.titulo; abrir = `data-acao="tarefa" data-id="${x.t.id}"`;
      det = [x.data ? (x.grupo === 'atrasado' ? `atrasada desde ${dataBR(x.data)}` : quando(x.data)) : 'sem data', x.t.hora, x.p ? x.p.marca : ''].filter(Boolean).join(' · ');
    } else if (x.origem === 'conteudo') {
      const nome = C.rotuloConteudo(x.c, UI.dados.conteudos);
      const verbo = { gravar: 'Gravar', entregar: 'Entregar', postar: 'Postar' }[x.marco];
      titulo = x.p.marca; abrir = `data-acao="abrir" data-id="${x.p.id}"`;
      det = `${verbo} ${nome.toLowerCase()} · ${x.grupo === 'atrasado' ? 'era ' : ''}${quando(x.data)} · etapa: ${C.NOME_ETAPA[x.c.etapa]}`;
      const prox = C.proximaEtapa(x.c); botao = prox ? `→ ${C.NOME_ETAPA[prox]}` : null;
    } else if (x.origem === 'followup') {
      titulo = x.m ? x.m.nome : 'Follow-up'; abrir = x.m ? `data-acao="marca" data-id="${x.m.id}"` : '';
      det = `Follow-up ${x.grupo === 'atrasado' ? 'era ' + dataBR(x.data) : quando(x.data)} · ${x.i.resumo}`;
    } else if (x.origem === 'direito') {
      titulo = x.p.marca; abrir = `data-acao="direito" data-id="${x.dr.id}"`;
      const tipo = (C.TIPOS_DIREITO[x.dr.tipo] || 'Direito de uso').split(' (')[0];
      det = x.status === 'sem_prazo' ? `Direito de uso (${tipo.toLowerCase()}): prazo não informado, confirme com a marca`
        : x.status === 'vencido' ? `Direito de uso venceu em ${dataBR(x.data)}: renovar ou encerrar` : `Direito de uso vence ${quando(x.data)}`;
    } else if (x.origem === 'completar') {
      titulo = x.p.marca; abrir = `data-acao="abrir" data-id="${x.p.id}"`;
      det = 'Falta: ' + x.falta.join(', ');
    } else {
      const nome = { pagamento: 'Pagamento', entrega: 'Entrega', produto: 'Chegada do produto' }[x.origem];
      titulo = x.p.marca; abrir = `data-acao="abrir" data-id="${x.p.id}"`;
      if (x.grupo === 'sem-data') det = 'Entregue, mas sem data prevista de pagamento';
      else det = `${nome} ${x.grupo === 'atrasado' ? 'atrasado desde ' + dataBR(x.data) : 'previsto para ' + quando(x.data)}`;
      if (x.valor) det += ` · ${brl(x.valor)}`;
    }
    const nivel = { atrasado: 'atrasado', hoje: 'hoje', semana: 'proximo', 'sem-data': 'sem-data', completar: 'completar' }[x.grupo];
    const ic = { atrasado: '!', hoje: '●', semana: '◷', 'sem-data': '?', completar: '✎' }[x.grupo];
    const idAcao = x.origem === 'tarefa' ? x.t.id : x.origem === 'conteudo' ? x.c.id : x.origem === 'followup' ? x.i.id : x.origem === 'direito' ? x.dr.id : x.p.id;
    return `<div class="pend ${nivel}">
      <button type="button" class="pend-tx" ${abrir}><span class="ic" aria-hidden="true">${ic}</span><span><b>${esc(titulo)}</b><span>${esc(det)}</span></span></button>
      ${botao && x.acao !== 'abrir' ? `<button type="button" class="btn btn-acao" data-acao="${x.acao}" data-id="${idAcao}">${esc(botao)}</button>` : ''}
    </div>`;
  }
  const GRUPOS = [['atrasado', 'Atrasado'], ['hoje', 'Hoje'], ['semana', 'Próximos dias'], ['sem-data', 'Sem data'], ['completar', 'Completar cadastro']];
  function htmlPendenciasAgrupadas(lista, { recolherCompletar = true, limite = 0 } = {}) {
    if (!lista.length) return '<div class="vazio">Tudo em dia. Nada atrasado nem vencendo nos próximos dias. 🎉</div>';
    return GRUPOS.map(([g, nome]) => {
      const itens = lista.filter((x) => x.grupo === g); if (!itens.length) return '';
      const mostrar = limite && itens.length > limite + 2 ? itens.slice(0, limite) : itens;
      const resto = itens.slice(mostrar.length);
      const corpo = `<div class="lista-pend">${mostrar.map(htmlPendencia).join('')}</div>`
        + (resto.length ? `<details class="ver-mais"><summary>Ver mais ${resto.length}</summary><div class="lista-pend">${resto.map(htmlPendencia).join('')}</div></details>` : '');
      if (g === 'completar' && recolherCompletar) return `<details class="grupo-pend"><summary>${nome} <span class="cont">${itens.length}</span></summary>${corpo}</details>`;
      return `<div class="grupo-pend"><h4>${nome} <span class="cont">${itens.length}</span></h4>${corpo}</div>`;
    }).join('');
  }

  /* ---------- evento da agenda ---------- */
  const TIPO_EVENTO = {
    tarefa: ['Tarefa', 'ev-tarefa'], gravacao: ['Gravar', 'ev-prod'], 'entrega-conteudo': ['Entregar', 'ev-prod'], entrega: ['Entrega', 'ev-prod'],
    postagem: ['Postar', 'ev-post'], produto: ['Produto', 'ev-produto'], pagamento: ['Pagamento', 'ev-dinheiro'], contrato: ['Contrato fechado', 'ev-contrato'],
    followup: ['Follow-up', 'ev-tarefa'], direito: ['Direito de uso', 'ev-contrato'],
  };
  function textoEvento(e) {
    const marca = e.p ? e.p.marca : '';
    const cont = e.c ? C.rotuloConteudo(e.c, UI.dados.conteudos) : '';
    switch (e.tipo) {
      case 'tarefa': return [e.t.titulo, [e.t.hora, marca].filter(Boolean).join(' · ')];
      case 'gravacao': return [`Gravar ${cont.toLowerCase()}`, marca];
      case 'entrega-conteudo': return [`Entregar ${cont.toLowerCase()}`, marca];
      case 'entrega': return [e.feito ? 'Entrega feita' : 'Entrega prevista', marca];
      case 'postagem': return [e.feito ? `${cont} postado` : `Postar ${cont.toLowerCase()}`, [e.c.postagem_hora ? String(e.c.postagem_hora).slice(0, 5) : '', e.c.rede, marca].filter(Boolean).join(' · ')];
      case 'produto': return [e.feito ? 'Produto chegou' : 'Produto deve chegar', marca];
      case 'pagamento': return [e.feito ? `Recebido ${brl(e.valor)}` : `Previsto ${brl(e.valor)}`, marca + (e.feito ? '' : ' · previsão, não é faturamento')];
      case 'contrato': return ['Contrato fechado', marca];
      case 'followup': return [`Follow-up: ${e.m ? e.m.nome : ''}`, e.i.resumo];
      case 'direito': return [e.feito ? 'Direito de uso (fim)' : 'Direito de uso vence', marca];
      default: return [e.tipo, marca];
    }
  }
  function acaoDoEvento(e) {
    if (e.feito) return null;
    if (e.tipo === 'tarefa') return ['feita', e.t.id, 'Feita'];
    if (e.tipo === 'followup') return ['followup', e.i.id, 'Feito'];
    if (e.tipo === 'direito') return ['direito', e.dr.id, 'Ver'];
    if (e.tipo === 'pagamento') return ['receber', e.p.id, 'Recebi'];
    if (e.tipo === 'produto') return ['produto', e.p.id, 'Chegou'];
    if (e.tipo === 'entrega') return ['entregar', e.p.id, 'Entreguei'];
    if (e.c) { const prox = C.proximaEtapa(e.c); return prox ? ['avancar', e.c.id, `→ ${C.NOME_ETAPA[prox]}`] : null; }
    return null;
  }
  function htmlEvento(e, { comData = false } = {}) {
    const [tit, det] = textoEvento(e); const [nome, cls] = TIPO_EVENTO[e.tipo] || ['', ''];
    const abrir = e.tipo === 'tarefa' ? `data-acao="tarefa" data-id="${e.t.id}"` : e.tipo === 'followup' && e.m ? `data-acao="marca" data-id="${e.m.id}"`
      : e.tipo === 'direito' ? `data-acao="direito" data-id="${e.dr.id}"` : e.p ? `data-acao="abrir" data-id="${e.p.id}"` : '';
    const a = acaoDoEvento(e);
    const atrasado = !e.feito && e.data < C.hojeISO();
    return `<div class="evento ${cls} ${e.feito ? 'feito' : ''} ${atrasado ? 'atrasado' : ''}">
      <button type="button" class="ev-tx" ${abrir}>
        <span class="ev-tipo">${comData ? esc(dataBR(e.data).slice(0, 5)) + ' · ' : ''}${esc(nome)}${e.feito ? ' ✓' : atrasado ? ' · atrasado' : ''}</span>
        <b>${esc(tit)}</b>${det ? `<span>${esc(det)}</span>` : ''}
      </button>
      ${a ? `<button type="button" class="btn btn-acao" data-acao="${a[0]}" data-id="${a[1]}">${esc(a[2])}</button>` : ''}
    </div>`;
  }

  /* ---------- lista por trás de um número ---------- */
  function abrirLista(titulo, explicacao, linhasHtml, total) {
    const j = $('#janela');
    j.innerHTML = `
      <div class="form">
        <div class="form-topo"><h2>${esc(titulo)}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          ${explicacao ? `<p class="nota" style="margin:12px 0">${explicacao}</p>` : ''}
          ${total ? `<p class="total-lista num">${total}</p>` : ''}
          <div class="lista-itens">${linhasHtml || '<div class="vazio">Nada aqui.</div>'}</div>
        </div>
      </div>`;
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    if (!j.open) j.showModal();
  }
  const linhaParceria = (p, direita, sub) => `<button type="button" class="item-lista" data-acao="abrir" data-id="${p.id}">
    <span><b>${esc(p.marca)}</b><small>${esc(sub || `${dataBR(p.data_fechamento)} · ${C.FORMATOS[p.formato] || 'Formato?'} · ${p.status}`)}</small></span><span class="num">${direita || ''}</span></button>`;

  // Abre a lista certa para cada número do painel. Usa as mesmas listas do cálculo, então a soma bate sempre.
  function listaDoNumero(chave, periodo) {
    const r = C.resumo(UI.dados.parcerias, UI.dados.pagamentos, periodo);
    const L = r.listas, f = r.financeiro, idx = C.indexarPagamentos(UI.dados.pagamentos);
    const rot = C.rotuloPeriodo(periodo);
    const saldo = (p) => brl(C.saldoDe(p, idx));
    const porData = (a, b) => String(b.dataConta || b.data_fechamento).localeCompare(String(a.dataConta || a.data_fechamento));
    if (chave === 'recebido') return abrirLista('Recebido em dinheiro', `Seu faturamento · ${esc(rot)} · conta pela data em que o dinheiro entrou.`,
      [...L.recebimentos].sort(porData).map((g) => linhaParceria(g.p, brl(g.valor), `entrou em ${dataBR(g.dataConta)}${g.observacao ? ' · ' + g.observacao : ''}`)).join(''), `Total ${brl(f.recebidoDinheiro)}`);
    if (chave === 'permuta') return abrirLista('Recebido em permutas', `Produtos que chegaram · ${esc(rot)} · não é faturamento.`,
      L.permutasRecebidas.map((p) => linhaParceria(p, brl(p.valor_produto), `chegou em ${dataBR(C.dataPermuta(p))}`)).join(''), `Total ${brl(f.recebidoPermuta)}`);
    if (chave === 'contratos') return abrirLista('Cachês fechados', `Contratos com cachê · ${esc(rot)} · conta pela data de fechamento.`,
      L.comCache.map((p) => linhaParceria(p, brl(C.contratado(p)))).join(''), `${L.comCache.length} contratos · ${brl(f.cachesFechados)}`);
    if (chave === 'pendentes') return abrirLista('Cachês pendentes', `O que falta receber em dinheiro · contratos de ${esc(rot)}.`,
      L.cachesPendentes.map((p) => linhaParceria(p, saldo(p), `falta de ${brl(C.contratado(p))}${p.pagamento_previsto ? ' · previsto ' + dataBR(p.pagamento_previsto) : ''}`)).join(''), `Total ${brl(f.cachesPendentes)}`);
    if (chave === 'areceber') return abrirLista('A receber', `Cachês que faltam + produtos que ainda não chegaram · contratos de ${esc(rot)}.`,
      L.cachesPendentes.map((p) => linhaParceria(p, saldo(p), 'cachê' + (p.pagamento_previsto ? ' · previsto ' + dataBR(p.pagamento_previsto) : ''))).join('')
      + L.produtosPendentes.map((p) => linhaParceria(p, brl(p.valor_produto), 'produto' + (p.produto_prevista ? ' · previsto ' + dataBR(p.produto_prevista) : ''))).join(''),
      `${brl(f.cachesPendentes)} em cachês + ${brl(f.permutaPendente)} em produtos = ${brl(f.aReceber)}`);
    if (chave === 'total') return abrirLista('Total movimentado', `Dinheiro + permutas recebidas · ${esc(rot)}.`,
      [...L.recebimentos].sort(porData).map((g) => linhaParceria(g.p, brl(g.valor), `dinheiro · ${dataBR(g.dataConta)}`)).join('')
      + L.permutasRecebidas.map((p) => linhaParceria(p, brl(p.valor_produto), `permuta · ${dataBR(C.dataPermuta(p))}`)).join(''), `Total ${brl(f.totalMovimentado)}`);
    if (chave === 'parcerias') return abrirLista('Parcerias', `Fechadas em ${esc(rot)} (sem as canceladas).`, L.doPeriodo.map((p) => linhaParceria(p)).join(''), `${L.doPeriodo.length} parcerias`);
    if (chave === 'entregas') {
      const l = L.doPeriodo.filter((p) => !C.entregue(p));
      return abrirLista('Entregas pendentes', `Parcerias de ${esc(rot)} ainda não entregues.`,
        l.map((p) => linhaParceria(p, '', p.entrega_prevista ? `entrega prevista ${dataBR(p.entrega_prevista)}` : 'sem data de entrega')).join(''), `${l.length} parcerias`);
    }
  }

  /* ---------- janela de tarefa ---------- */
  function abrirTarefa(t, { data = null, parceria_id = null } = {}) {
    const nova = !t; const base = t ? { ...t } : { titulo: '', data: data || C.hojeISO(), hora: null, parceria_id, feita: false };
    const ativas = UI.dados.parcerias.filter((p) => C.ativa(p) && (p.status !== 'Finalizada' || p.id === base.parceria_id))
      .sort((a, b) => a.marca.localeCompare(b.marca));
    const j = $('#janela');
    j.innerHTML = `
      <form class="form form-curto" novalidate>
        <div class="form-topo"><h2>${nova ? 'Nova tarefa' : 'Tarefa'}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <label style="margin-top:12px">O que fazer *<input name="titulo" value="${esc(base.titulo)}" required maxlength="200" placeholder="Ex.: mandar o roteiro para aprovação"></label>
          <div class="linha-campos" style="margin-top:10px">
            <label>Dia<input type="date" name="data" value="${esc(base.data || '')}"></label>
            <label>Hora<input type="time" name="hora" value="${esc(base.hora || '')}"></label>
          </div>
          <label>Parceria (opcional)<select name="parceria_id"><option value="">—</option>${ativas.map((p) => `<option value="${p.id}" ${p.id === base.parceria_id ? 'selected' : ''}>${esc(p.marca)} · ${dataBR(p.data_fechamento)}</option>`).join('')}</select></label>
          <label style="margin-top:10px">Observações<textarea name="observacoes">${esc(base.observacoes || '')}</textarea></label>
          ${nova ? '' : `<label class="check"><input type="checkbox" name="feita" ${base.feita ? 'checked' : ''}> Feita</label>`}
        </div>
        <div class="form-rodape">
          <div>${nova ? '' : '<button type="button" class="btn btn-perigo" id="excluir-tarefa">Excluir</button>'}</div>
          <div class="dir"><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar</button></div>
        </div>
      </form>`;
    const f = $('form', j);
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    if ($('#excluir-tarefa', j)) $('#excluir-tarefa', j).addEventListener('click', async () => {
      if (UI.somenteLeitura) { alert(SEM_INTERNET); return; }
      if (!confirm(`Excluir a tarefa "${t.titulo}"?`)) return;
      j.close();
      if (await executar(() => S.excluirTarefa(t.id))) avisoDesfazer('Tarefa excluída.', () => S.salvarTarefa(t));
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const titulo = f.titulo.value.trim();
      if (!titulo) { alert('Escreva o que precisa ser feito.'); f.titulo.focus(); return; }
      const feita = f.feita ? f.feita.checked : false;
      const reg = { ...base, titulo, data: f.data.value || null, hora: f.hora.value || null, parceria_id: f.parceria_id.value || null,
        observacoes: f.observacoes.value.trim() || null, feita, feita_em: feita ? (base.feita_em || new Date().toISOString()) : null };
      if (await executar(() => S.salvarTarefa(reg), nova ? 'Tarefa criada.' : 'Tarefa salva.')) j.close();
    });
    j.showModal(); if (nova) f.titulo.focus();
  }

  // Um só "ouvinte" para todos os botões de ação, em qualquer tela ou janela.
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]'); if (!b) return;
    e.preventDefault();
    const j = $('#janela');
    if (j.open && j.contains(b) && ['abrir', 'tarefa', 'marca', 'direito'].includes(b.dataset.acao)) j.close();
    acao(b.dataset.acao, b.dataset.id);
  });
  document.addEventListener('click', (e) => {
    const k = e.target.closest('[data-numero]'); if (!k) return;
    listaDoNumero(k.dataset.numero, k.dataset.numeroPeriodo ? JSON.parse(k.dataset.numeroPeriodo) : UI.prefs.periodo);
  });

  Object.assign(UI, { plano, liberado, limite, AVISO_PLANO, temFase1, temFase3, temFase4, fotoParceria, pagsDe, contsDe, executar, avisoDesfazer, acao, abrirRecebimento, htmlPendencia, htmlPendenciasAgrupadas,
    htmlEvento, textoEvento, abrirLista, linhaParceria, listaDoNumero, abrirTarefa, SEM_INTERNET });
})(window.UI);
