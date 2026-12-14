/* Telas do app. Usa Calc (cálculos) e Store (armazenamento). */
(function () {
  const C = window.Calc;
  const S = window.Store;
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const brl = (v) => fmtBRL.format(v || 0);
  const brlCurto = (v) => (Math.abs(v) >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl(v));
  const dataBR = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  const numOuNulo = (v) => { if (v === '' || v == null) return null; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : null; };
  const numCampo = (v) => { if (v === '' || v == null) return null; const n = Number(v); return isFinite(n) ? n : null; };

  const PLATAFORMAS_PADRAO = ['Instagram', 'TikTok', 'Noovid', 'MIS', 'Conty', 'Yougroup', 'Insight'];

  /* ---------- estado ---------- */
  let dados = { parcerias: [], pagamentos: [] };
  const prefs = lerPrefs();
  function lerPrefs() {
    const base = { aba: 'painel', periodo: { tipo: 'ano', ano: new Date().getFullYear(), n: 1 }, vista: 'cards', status: 'todos', formato: 'todos', busca: '', relModo: 'contratado' };
    try { return { ...base, ...JSON.parse(localStorage.getItem('gestao-ugc:prefs') || '{}'), busca: '' }; } catch { return base; }
  }
  function salvarPrefs() { try { const { busca, ...p } = prefs; localStorage.setItem('gestao-ugc:prefs', JSON.stringify(p)); } catch { /* sem armazenamento */ } }

  function aviso(msg) { const a = $('#aviso'); a.textContent = msg; a.classList.add('mostrar'); clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove('mostrar'), 2600); }

  /* ---------- seletor de período ---------- */
  function anosDisponiveis() {
    const anos = new Set([new Date().getFullYear()]);
    dados.parcerias.forEach((p) => p.data_fechamento && anos.add(Number(p.data_fechamento.slice(0, 4))));
    return [...anos].sort((a, b) => b - a);
  }
  function opcoesPeriodo(tipo) {
    const out = []; const nomesMes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    for (const ano of anosDisponiveis()) {
      if (tipo === 'mes') for (let m = 12; m >= 1; m--) out.push({ v: `${ano}-${m}`, t: `${nomesMes[m - 1]}/${ano}` });
      if (tipo === 'trimestre') for (let t = 4; t >= 1; t--) out.push({ v: `${ano}-${t}`, t: `${t}º trimestre ${ano}` });
      if (tipo === 'semestre') for (let t = 2; t >= 1; t--) out.push({ v: `${ano}-${t}`, t: `${t}º semestre ${ano}` });
      if (tipo === 'ano') out.push({ v: `${ano}-1`, t: String(ano) });
    }
    return out;
  }
  function htmlPeriodo() {
    const p = prefs.periodo;
    const tipos = [['mes', 'Mês'], ['trimestre', 'Trimestre'], ['semestre', 'Semestre'], ['ano', 'Ano'], ['tudo', 'Tudo']];
    const ops = p.tipo === 'tudo' ? '' : `<select class="ctl" data-periodo="valor" aria-label="Qual período">${opcoesPeriodo(p.tipo).map((o) => `<option value="${o.v}" ${o.v === `${p.ano}-${p.n}` ? 'selected' : ''}>${o.t}</option>`).join('')}</select>`;
    return `<div class="controles"><select class="ctl" data-periodo="tipo" aria-label="Tipo de período">${tipos.map(([v, t]) => `<option value="${v}" ${p.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select>${ops}</div>`;
  }
  function ligarPeriodo(raiz) {
    $$('[data-periodo]', raiz).forEach((el) => el.addEventListener('change', () => {
      const p = prefs.periodo;
      if (el.dataset.periodo === 'tipo') {
        p.tipo = el.value;
        const hoje = new Date(); p.ano = p.ano || hoje.getFullYear();
        const m = hoje.getMonth() + 1;
        p.n = { mes: m, trimestre: Math.ceil(m / 3), semestre: Math.ceil(m / 6), ano: 1 }[p.tipo] || 1;
        if (p.ano !== hoje.getFullYear()) p.n = { mes: 12, trimestre: 4, semestre: 2, ano: 1 }[p.tipo] || 1;
      } else { const [a, n] = el.value.split('-').map(Number); p.ano = a; p.n = n; }
      salvarPrefs(); render();
    }));
  }

  /* ---------- etiquetas ---------- */
  const etqFormato = (f) => (C.FORMATOS[f] ? `<span class="etq ${f}">${C.FORMATOS[f]}</span>` : '<span class="etq">Formato?</span>');
  function etqStatus(p) {
    const cls = p.status === 'Finalizada' ? 'st-final' : p.status === 'Cancelada' ? 'st-cancel' : ['Aguardando pagamento', 'Aguardando produto', 'Aguardando aprovação'].includes(p.status) ? 'st-espera' : '';
    return `<span class="etq ${cls}">${esc(p.status)}</span>`;
  }
  function alertasDe(p, lista) { return lista.filter((a) => a.p.id === p.id); }
  function etqAlertas(p, lista) {
    return alertasDe(p, lista).map((a) => {
      const o = { entrega: 'Entrega', pagamento: 'Pagamento', produto: 'Produto' }[a.tipo];
      if (a.nivel === 'atrasado') return `<span class="etq st-atraso">⚠ ${o} atrasado</span>`;
      if (a.nivel === 'proximo') return `<span class="etq st-espera">◷ ${o} ${dataBR(a.data).slice(0, 5)}</span>`;
      return '<span class="etq">◷ Pagamento sem data</span>';
    }).join('');
  }

  /* ---------- PAINEL ---------- */
  function telaPainel() {
    const r = C.resumo(dados.parcerias, dados.pagamentos, prefs.periodo);
    const f = r.financeiro, pr = r.producao;
    const al = C.alertas(dados.parcerias, dados.pagamentos);
    const semDados = !dados.parcerias.length;
    return `
      <div class="cabecalho-secao">
        <div><h2>Painel</h2><p class="dica">${esc(C.rotuloPeriodo(prefs.periodo))}</p></div>
        ${htmlPeriodo()}
      </div>
      ${semDados ? `<div class="caixa-info"><h3>Nenhuma parceria ainda</h3><p>Para trazer os dados da sua planilha, vá em <b>Ajustes → Restaurar backup</b> e escolha o arquivo <b>importacao-planilha.json</b>. Ou toque em <b>ADICIONAR PARCERIA</b>.</p></div>` : ''}
      <div class="grade-kpi">
        <div class="kpi destaque"><div class="rot">Total movimentado</div><div class="val num">${brl(f.totalMovimentado)}</div><div class="det">dinheiro + permutas recebidas</div></div>
        <div class="kpi"><div class="rot"><span class="ponto" style="background:var(--serie-cache)"></span>Recebido em dinheiro</div><div class="val num">${brl(f.recebidoDinheiro)}</div><div class="det">é o seu faturamento</div></div>
        <div class="kpi azul"><div class="rot"><span class="ponto" style="background:var(--serie-permuta)"></span>Recebido em permutas</div><div class="val num">${brl(f.recebidoPermuta)}</div><div class="det">produtos que chegaram · não é faturamento</div></div>
        <div class="kpi manteiga"><div class="rot">A receber</div><div class="val num">${brl(f.aReceber)}</div><div class="det">${brl(f.cachesPendentes)} em cachês + ${brl(f.permutaPendente)} em produtos</div></div>
        <div class="kpi"><div class="rot">Cachês fechados</div><div class="val num">${brl(f.cachesFechados)}</div><div class="det">${f.qtdCachesFechados} parcerias com cachê</div></div>
        <div class="kpi"><div class="rot">Cachês pendentes</div><div class="val num">${brl(f.cachesPendentes)}</div><div class="det">${f.qtdCachesPendentes} ainda não pagas (ou pagas em parte)</div></div>
      </div>
      <h3 class="secao-titulo">Produção</h3>
      <div class="grade-prod">
        ${[['Parcerias', pr.parcerias], ['Marcas', pr.marcas], ['Vídeos', pr.videos], ['Stories', pr.stories], ['Fotos', pr.fotos], ['Entregas pendentes', pr.entregasPendentes], ['Entregas feitas', pr.entregasFinalizadas]]
          .map(([t, v]) => `<div class="kpi"><div class="rot">${t}</div><div class="val num">${v}</div></div>`).join('')}
      </div>
      <h3 class="secao-titulo">Atenção</h3>
      <div class="lista-alertas">${al.length ? al.map(htmlAlerta).join('') : '<div class="vazio">Nada atrasado nem vencendo nos próximos 7 dias.</div>'}</div>
      <p class="dica" style="font-size:12px;color:var(--tinta-3);margin-top:20px">Como o período é contado: contratos e produção pela data de fechamento; dinheiro pela data do recebimento; permuta pela data em que o produto chegou. Os alertas olham todas as parcerias, de qualquer período.</p>`;
  }
  function htmlAlerta(a) {
    const nomes = { entrega: 'Entrega', pagamento: 'Pagamento', produto: 'Chegada do produto' };
    let det;
    if (a.nivel === 'atrasado') det = `${nomes[a.tipo]} atrasado desde ${dataBR(a.data)}`;
    else if (a.nivel === 'proximo') det = `${nomes[a.tipo]} previsto para ${dataBR(a.data)}`;
    else det = 'Entregue, mas sem data prevista de pagamento';
    if (a.valor) det += ` · ${brl(a.valor)}`;
    const ic = a.nivel === 'atrasado' ? '!' : a.nivel === 'proximo' ? '◷' : '?';
    return `<button class="alerta ${a.nivel}" data-abrir="${a.p.id}"><span class="ic" aria-hidden="true">${ic}</span><span class="tx"><b>${esc(a.p.marca)}</b><span>${esc(det)}</span></span></button>`;
  }

  /* ---------- PARCERIAS ---------- */
  function filtrar() {
    const iv = C.intervalo(prefs.periodo);
    const q = C.chaveMarca(prefs.busca);
    return dados.parcerias.filter((p) => {
      if (!C.dentro(p.data_fechamento, iv)) return false;
      if (q && !C.chaveMarca(p.marca).includes(q)) return false;
      if (prefs.formato !== 'todos' && p.formato !== prefs.formato) return false;
      if (prefs.status === 'abertas') { if (['Finalizada', 'Cancelada'].includes(p.status)) return false; }
      else if (prefs.status !== 'todos' && p.status !== prefs.status) return false;
      return true;
    }).sort((a, b) => b.data_fechamento.localeCompare(a.data_fechamento) || a.marca.localeCompare(b.marca));
  }
  function telaParcerias() {
    return `
      <div class="cabecalho-secao">
        <div><h2>Parcerias</h2><p class="dica">Histórico completo · toque em uma parceria para ver ou editar</p></div>
        ${htmlPeriodo()}
      </div>
      <div class="controles" style="margin-bottom:10px">
        <input class="ctl busca" type="search" id="busca" placeholder="Buscar marca…" value="${esc(prefs.busca)}" aria-label="Buscar marca">
        <select class="ctl" id="f-status" aria-label="Status">
          <option value="todos">Todos os status</option><option value="abertas" ${prefs.status === 'abertas' ? 'selected' : ''}>Em aberto</option>
          ${C.STATUS.map((s) => `<option ${prefs.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <select class="ctl" id="f-formato" aria-label="Formato">
          <option value="todos">Todos os formatos</option>
          ${Object.entries(C.FORMATOS).map(([k, v]) => `<option value="${k}" ${prefs.formato === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
        <div class="alternar" role="group" aria-label="Visualização">
          <button data-vista="cards" class="${prefs.vista === 'cards' ? 'ativa' : ''}">Cards</button>
          <button data-vista="tabela" class="${prefs.vista === 'tabela' ? 'ativa' : ''}">Tabela</button>
        </div>
      </div>
      <div id="lista"></div>`;
  }
  function renderLista() {
    const el = $('#lista'); if (!el) return;
    const lista = filtrar();
    const idx = C.indexarPagamentos(dados.pagamentos);
    const al = C.alertas(dados.parcerias, dados.pagamentos);
    const tot = lista.reduce((t, p) => { t.c += C.contratado(p); t.r += C.recebidoDe(p, idx); t.s += C.saldoDe(p, idx); t.pr += C.temProduto(p) ? (p.valor_produto || 0) : 0; t.v += p.qtd_videos || 0; t.st += p.qtd_stories || 0; t.f += p.qtd_fotos || 0; return t; }, { c: 0, r: 0, s: 0, pr: 0, v: 0, st: 0, f: 0 });
    const resumo = `<p class="resumo-lista">${lista.length} parceria${lista.length === 1 ? '' : 's'} · cachê ${brl(tot.c)} · recebido ${brl(tot.r)} · produtos ${brl(tot.pr)}</p>`;
    if (!lista.length) { el.innerHTML = resumo + '<div class="vazio">Nenhuma parceria com esses filtros.</div>'; return; }
    if (prefs.vista === 'cards') {
      el.innerHTML = resumo + `<div class="grade-cards">${lista.map((p) => `
        <button class="card" data-abrir="${p.id}">
          <div class="l1"><div><h3>${esc(p.marca)}</h3><div class="meta">${dataBR(p.data_fechamento)}${p.data_aproximada ? ' (aprox.)' : ''} · ${esc(p.plataforma || 'Plataforma?')}${p.recorrencia === 'recorrente' ? ' · recorrente' : ''}</div></div>${etqFormato(p.formato)}</div>
          <div class="etqs">${etqStatus(p)}${etqAlertas(p, al)}</div>
          <div class="vals num">
            <div><small>Cachê</small><b>${C.temCache(p) ? brl(p.cache_contratado) : '—'}</b></div>
            <div><small>Recebido</small><b>${C.temCache(p) ? brl(C.recebidoDe(p, idx)) : '—'}</b></div>
            <div><small>Produto</small><b>${C.temProduto(p) ? brl(p.valor_produto) : '—'}</b></div>
          </div>
        </button>`).join('')}</div>`;
    } else {
      el.innerHTML = resumo + `<div class="tabela-wrap"><table>
        <thead><tr><th>Fechamento</th><th>Marca</th><th>Formato</th><th>Plataforma</th><th>Status</th><th class="dir">Víd.</th><th class="dir">Stor.</th><th class="dir">Fotos</th><th class="dir">Cachê</th><th class="dir">Recebido</th><th class="dir">A receber</th><th class="dir">Produto</th><th>Pagto. previsto</th></tr></thead>
        <tbody>${lista.map((p) => `<tr data-abrir="${p.id}">
          <td class="num">${dataBR(p.data_fechamento)}${p.data_aproximada ? '*' : ''}</td><td><b>${esc(p.marca)}</b></td><td>${etqFormato(p.formato)}</td><td>${esc(p.plataforma || '—')}</td>
          <td>${etqStatus(p)} ${etqAlertas(p, al)}</td><td class="dir num">${p.qtd_videos ?? ''}</td><td class="dir num">${p.qtd_stories ?? ''}</td><td class="dir num">${p.qtd_fotos ?? ''}</td>
          <td class="dir num">${C.temCache(p) ? brl(p.cache_contratado) : ''}</td><td class="dir num">${C.temCache(p) ? brl(C.recebidoDe(p, idx)) : ''}</td><td class="dir num">${C.saldoDe(p, idx) ? brl(C.saldoDe(p, idx)) : ''}</td>
          <td class="dir num">${C.temProduto(p) ? brl(p.valor_produto) : ''}</td><td class="num">${dataBR(p.pagamento_previsto)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="5">Total (${lista.length})</td><td class="dir num">${tot.v}</td><td class="dir num">${tot.st}</td><td class="dir num">${tot.f}</td><td class="dir num">${brl(tot.c)}</td><td class="dir num">${brl(tot.r)}</td><td class="dir num">${brl(tot.s)}</td><td class="dir num">${brl(tot.pr)}</td><td></td></tr></tfoot>
      </table></div><p class="dica" style="font-size:12px;color:var(--tinta-3)">* data aproximada: a planilha só tinha o mês.</p>`;
    }
  }
  function ligarParcerias() {
    $('#busca').addEventListener('input', (e) => { prefs.busca = e.target.value; renderLista(); });
    $('#f-status').addEventListener('change', (e) => { prefs.status = e.target.value; salvarPrefs(); renderLista(); });
    $('#f-formato').addEventListener('change', (e) => { prefs.formato = e.target.value; salvarPrefs(); renderLista(); });
    $$('[data-vista]').forEach((b) => b.addEventListener('click', () => { prefs.vista = b.dataset.vista; salvarPrefs(); $$('[data-vista]').forEach((x) => x.classList.toggle('ativa', x === b)); renderLista(); }));
    renderLista();
  }

  /* ---------- gráficos (SVG simples, com dica ao passar o dedo/mouse) ---------- */
  function graficoBarras(categorias, series, { altura = 220, largura = 640, formato = brlCurto, formatoDica = brl } = {}) {
    const L = window.innerWidth <= 760 ? Math.min(largura, 380) : largura, H = altura, mE = 52, mB = 26, mT = 10;
    const max = Math.max(1, ...series.flatMap((s) => s.valores));
    const passo = escalaBonita(max);
    const topo = Math.ceil(max / passo) * passo;
    const y = (v) => mT + (H - mT - mB) * (1 - v / topo);
    const larguraGrupo = (L - mE) / Math.max(1, categorias.length);
    const nS = series.length; const gap = 2;
    const lb = Math.min(36, (larguraGrupo * 0.7 - gap * (nS - 1)) / nS);
    let g = '';
    for (let v = 0; v <= topo + 1e-9; v += passo) g += `<line class="grade" x1="${mE}" x2="${L}" y1="${y(v)}" y2="${y(v)}"/><text class="eixo" x="${mE - 8}" y="${y(v) + 4}" text-anchor="end">${esc(formato(v))}</text>`;
    categorias.forEach((cat, i) => {
      const x0 = mE + i * larguraGrupo + (larguraGrupo - (lb * nS + gap * (nS - 1))) / 2;
      const dica = `<b>${esc(cat)}</b><br>${series.map((ss) => `${esc(ss.nome)}: ${esc(formatoDica(ss.valores[i]))}`).join('<br>')}`;
      series.forEach((s, j) => {
        const v = s.valores[i]; const h = Math.max(0, y(0) - y(v)); const x = x0 + j * (lb + gap);
        if (v > 0) g += `<path class="barra" d="${barraArredondada(x, y(v), lb, h)}" fill="${s.cor}"/>`;
      });
      g += `<rect x="${mE + i * larguraGrupo}" y="${mT}" width="${larguraGrupo}" height="${H - mT - mB}" fill="transparent" data-dica="${esc(dica)}"/>`;
      g += `<text class="eixo" x="${mE + i * larguraGrupo + larguraGrupo / 2}" y="${H - 8}" text-anchor="middle">${esc(cat)}</text>`;
    });
    return `<div class="grafico"><svg viewBox="0 0 ${L} ${H}" role="img">${g}</svg></div>`;
  }
  function barraArredondada(x, y, w, h) { const r = Math.min(4, h, w / 2); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; }
  function escalaBonita(max) { const bruto = max / 4; const p = Math.pow(10, Math.floor(Math.log10(bruto))); const f = bruto / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }
  function ligarDicas() {
    const d = $('#dica-flutuante') || Object.assign(document.body.appendChild(document.createElement('div')), { id: 'dica-flutuante', className: 'dica-flutuante' });
    $$('[data-dica]').forEach((el) => {
      const mostrar = (e) => { d.innerHTML = el.dataset.dica; d.style.display = 'block'; const t = e.touches ? e.touches[0] : e; d.style.left = Math.min(t.clientX + 12, innerWidth - 250) + 'px'; d.style.top = (t.clientY - 10 - d.offsetHeight) + 'px'; };
      el.addEventListener('mousemove', mostrar); el.addEventListener('touchstart', mostrar, { passive: true });
      el.addEventListener('mouseleave', () => (d.style.display = 'none'));
    });
    document.addEventListener('touchstart', (e) => { if (!e.target.closest('[data-dica]')) d.style.display = 'none'; }, { passive: true });
  }

  /* ---------- RELATÓRIOS ---------- */
  function telaRelatorios() {
    const r = C.relatorios(dados.parcerias, dados.pagamentos, prefs.periodo);
    const m = r.mensal;
    const contratado = prefs.relModo === 'contratado';
    const sCache = { nome: contratado ? 'Cachês fechados' : 'Dinheiro recebido', cor: 'var(--serie-cache)', valores: m.map((x) => (contratado ? x.cacheContratado : x.dinheiroRecebido)) };
    const sPerm = { nome: contratado ? 'Permutas fechadas' : 'Permutas recebidas', cor: 'var(--serie-permuta)', valores: m.map((x) => (contratado ? x.permutaContratada : x.permutaRecebida)) };
    const cats = m.map((x) => x.rotulo);
    const maxPlat = Math.max(1, ...r.plataformas.map((x) => x.qtd));
    const maxMarca = Math.max(1, ...r.marcas.map((x) => x.total));
    const totFmt = r.porFormato.reduce((s, x) => s + x.qtd, 0) || 1;
    return `
      <div class="cabecalho-secao">
        <div><h2>Relatórios</h2><p class="dica">${esc(C.rotuloPeriodo(prefs.periodo))}</p></div>
        ${htmlPeriodo()}
      </div>
      <div class="grade-rel">
        <section class="painel largo">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:start">
            <div><h3>Evolução mensal: cachês e permutas</h3><p class="dica">${contratado ? 'Pelo mês de fechamento da parceria.' : 'Pelo mês em que o dinheiro entrou / o produto chegou.'} Permuta não é faturamento.</p></div>
            <div class="alternar" role="group"><button data-rel="contratado" class="${contratado ? 'ativa' : ''}">Fechados</button><button data-rel="recebido" class="${!contratado ? 'ativa' : ''}">Recebidos</button></div>
          </div>
          <div class="legenda"><span><i class="ponto" style="background:var(--serie-cache)"></i>${sCache.nome}</span><span><i class="ponto" style="background:var(--serie-permuta)"></i>${sPerm.nome}</span></div>
          ${m.length ? graficoBarras(cats, [sCache, sPerm]) : '<div class="vazio">Sem dados no período.</div>'}
          <details style="margin-top:8px"><summary class="btn-texto">Ver em tabela</summary>
            <div class="tabela-wrap" style="margin-top:8px"><table class="mini-tabela"><thead><tr><th>Mês</th><th class="dir">Parcerias</th><th class="dir">Cachês fechados</th><th class="dir">Dinheiro recebido</th><th class="dir">Permutas fechadas</th><th class="dir">Permutas recebidas</th></tr></thead>
            <tbody>${m.map((x) => `<tr><td>${x.rotulo}</td><td class="dir num">${x.parcerias}</td><td class="dir num">${brl(x.cacheContratado)}</td><td class="dir num">${brl(x.dinheiroRecebido)}</td><td class="dir num">${brl(x.permutaContratada)}</td><td class="dir num">${brl(x.permutaRecebida)}</td></tr>`).join('')}</tbody></table></div>
          </details>
        </section>
        <section class="painel">
          <h3>Parcerias por mês</h3><p class="dica">Pelo mês de fechamento.</p>
          ${m.length ? graficoBarras(cats, [{ nome: 'Parcerias', cor: 'var(--vinho)', valores: m.map((x) => x.parcerias) }], { altura: 210, largura: 380, formato: (v) => String(Math.round(v)), formatoDica: (v) => `${v}` }) : '<div class="vazio">Sem dados.</div>'}
        </section>
        <section class="painel">
          <h3>Pagas × permutas</h3><p class="dica">Quantidade e valores fechados no período.</p>
          <div style="display:flex;height:12px;border-radius:6px;overflow:hidden;gap:2px;margin:6px 0 12px">
            ${r.porFormato.filter((x) => x.qtd).map((x) => `<div title="${x.rotulo}: ${x.qtd}" style="flex:${x.qtd};background:${{ paga: 'var(--serie-cache)', permuta: 'var(--serie-permuta)', hibrida: '#C9A227' }[x.formato]}"></div>`).join('')}
          </div>
          <table class="mini-tabela"><thead><tr><th>Formato</th><th class="dir">Qtd.</th><th class="dir">%</th><th class="dir">Cachê</th><th class="dir">Produtos</th></tr></thead>
          <tbody>${r.porFormato.map((x) => `<tr><td>${etqFormato(x.formato)}</td><td class="dir num">${x.qtd}</td><td class="dir num">${Math.round((x.qtd / totFmt) * 100)}%</td><td class="dir num">${brl(x.cache)}</td><td class="dir num">${brl(x.produto)}</td></tr>`).join('')}
          ${r.semFormato ? `<tr><td>Sem formato</td><td class="dir num">${r.semFormato}</td><td colspan="3"></td></tr>` : ''}</tbody></table>
        </section>
        <section class="painel">
          <h3>Ticket médio das pagas</h3><p class="dica">Média do cachê nas parcerias pagas e híbridas.</p>
          <div class="numero-grande num">${brl(r.ticketMedio)}</div><p class="dica">${r.qtdPagas} parcerias com cachê</p>
          <h3 style="margin-top:16px">Entregas</h3>
          <div class="grade-prod" style="grid-template-columns:1fr 1fr;margin-top:8px">
            <div class="kpi"><div class="rot">Realizadas</div><div class="val num">${r.entregasRealizadas}</div></div>
            <div class="kpi"><div class="rot">Pendentes</div><div class="val num">${r.entregasPendentes}</div></div>
          </div>
        </section>
        <section class="painel">
          <h3>Ranking de plataformas</h3><p class="dica">Por número de parcerias.</p>
          <ol class="ranking">${r.plataformas.slice(0, 10).map((x, i) => `<li><span class="pos">${i + 1}</span><div><b>${esc(x.nome)}</b> <small>· ${brl(x.cache)} cachê · ${brl(x.produto)} produtos</small><div class="barra-h" style="width:${(x.qtd / maxPlat) * 100}%"></div></div><span class="num">${x.qtd}</span></li>`).join('') || '<li>Sem dados.</li>'}</ol>
        </section>
        <section class="painel">
          <h3>Ranking de marcas</h3><p class="dica">Por valor total (cachê + produtos).</p>
          <ol class="ranking">${r.marcas.slice(0, 10).map((x, i) => `<li><span class="pos">${i + 1}</span><div><b>${esc(x.nome)}</b> <small>· ${x.qtd} parceria${x.qtd > 1 ? 's' : ''}</small><div class="barra-h vinho" style="width:${(x.total / maxMarca) * 100}%"></div></div><span class="num">${brl(x.total)}</span></li>`).join('') || '<li>Sem dados.</li>'}</ol>
        </section>
        <section class="painel">
          <h3>Valores pendentes</h3><p class="dica">Cachês que ainda faltam receber · total ${brl(r.totalPendente)}</p>
          ${r.pendentesValor.length ? `<table class="mini-tabela"><thead><tr><th>Marca</th><th>Previsto</th><th class="dir">Falta</th></tr></thead><tbody>${r.pendentesValor.map((x) => `<tr data-abrir="${x.id}" style="cursor:pointer"><td>${esc(x.marca)}</td><td class="num">${dataBR(x.previsto)}</td><td class="dir num">${brl(x.saldo)}</td></tr>`).join('')}</tbody></table>` : '<div class="vazio">Nada pendente.</div>'}
        </section>
      </div>`;
  }

  /* ---------- AJUSTES ---------- */
  function telaAjustes() {
    const nuvem = S.modo === 'nuvem';
    return `
      <div class="cabecalho-secao"><div><h2>Ajustes</h2><p class="dica">Backup, importação e conta</p></div></div>
      <div class="caixa-info">
        <h3>Onde estão seus dados</h3>
        <p>${nuvem ? 'Na nuvem (Supabase), ligados à sua conta. Só você vê.' : 'Neste aparelho, dentro do navegador. Ninguém mais vê. Se limpar os dados do navegador ou trocar de aparelho, eles somem: faça backups.'}</p>
        <p>${dados.parcerias.length} parcerias e ${dados.pagamentos.length} recebimentos cadastrados.</p>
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
      ${nuvem ? '<div class="caixa-info"><h3>Conta</h3><p id="conta-email"></p><div class="controles"><button class="btn" id="trocar-senha">Trocar senha</button><button class="btn" id="sair">Sair</button></div></div>' : ''}
      <div class="caixa-info">
        <h3>Apagar tudo</h3><p>Remove todas as parcerias e recebimentos deste app. Faça um backup antes.</p>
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
    $('#exportar').addEventListener('click', () => baixar(`parcerias-backup-${hoje}.json`, JSON.stringify({ app: 'gestao-ugc', versao: 1, exportado_em: new Date().toISOString(), ...dados }, null, 1), 'application/json'));
    $('#exportar-csv').addEventListener('click', () => {
      const idx = C.indexarPagamentos(dados.pagamentos);
      const cols = ['marca', 'formato', 'data_fechamento', 'plataforma', 'qtd_videos', 'qtd_stories', 'qtd_fotos', 'produto_prevista', 'produto_efetiva', 'entrega_prevista', 'entrega_efetiva', 'pagamento_previsto', 'valor_produto', 'cache_contratado', 'recorrencia', 'status', 'cupom', 'link', 'observacoes'];
      const cel = (v) => { if (v == null) return ''; const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const linhas = [cols.concat(['recebido', 'a_receber']).join(';')].concat(dados.parcerias.map((p) => cols.map((c) => cel(p[c])).concat([cel(C.recebidoDe(p, idx)), cel(C.saldoDe(p, idx))]).join(';')));
      baixar(`parcerias-${hoje}.csv`, '﻿' + linhas.join('\n'), 'text/csv;charset=utf-8');
    });
    $('#importar').addEventListener('change', async (e) => {
      const arq = e.target.files[0]; if (!arq) return;
      try {
        const d = JSON.parse(await arq.text());
        if (!Array.isArray(d.parcerias) || !Array.isArray(d.pagamentos)) throw new Error('Arquivo não é um backup deste app.');
        if (!confirm(`Restaurar ${d.parcerias.length} parcerias e ${d.pagamentos.length} recebimentos?\n\nIsso substitui os ${dados.parcerias.length} registros atuais.`)) return;
        await S.substituirTudo(d); await recarregar(); aviso('Backup restaurado.'); render();
      } catch (err) { alert('Não foi possível restaurar: ' + err.message); }
      e.target.value = '';
    });
    $('#apagar').addEventListener('click', async () => {
      if (!confirm('Apagar TODAS as parcerias e recebimentos? Não dá para desfazer (a não ser com um backup).')) return;
      try { await S.substituirTudo({ parcerias: [], pagamentos: [] }); await recarregar(); aviso('Dados apagados.'); render(); }
      catch (err) { alert('Não foi possível apagar. Nada foi alterado.\n\n' + err.message); }
    });
    if ($('#sair')) { S.usuaria().then((u) => { $('#conta-email').textContent = u ? `Conectada como ${u.email}` : ''; }); $('#sair').addEventListener('click', async () => { await S.sair(); location.reload(); }); $('#trocar-senha').addEventListener('click', telaNovaSenha); }
  }

  /* ---------- FORMULÁRIO ---------- */
  function plataformasConhecidas() {
    const s = new Set(PLATAFORMAS_PADRAO);
    dados.parcerias.forEach((p) => p.plataforma && s.add(p.plataforma));
    return [...PLATAFORMAS_PADRAO, ...[...s].filter((x) => !PLATAFORMAS_PADRAO.includes(x)).sort((a, b) => a.localeCompare(b))];
  }
  function abrirFormulario(p, { copia = false } = {}) {
    const novo = !p || copia;
    const base = p ? { ...p } : { status: 'Fechada', recorrencia: 'novo', data_fechamento: C.hojeISO() };
    if (copia) Object.assign(base, { id: null, created_at: null, recorrencia: 'recorrente', status: 'Fechada', data_fechamento: C.hojeISO(), data_aproximada: null, produto_prevista: null, produto_efetiva: null, produto_recebido: false, entrega_prevista: null, entrega_efetiva: null, pagamento_previsto: null, origem: null, observacoes: null });
    const pags = novo ? [] : dados.pagamentos.filter((g) => g.parceria_id === p.id).map((g) => ({ ...g }));
    const plats = plataformasConhecidas();
    const platOutra = base.plataforma && !plats.includes(base.plataforma);
    const v = (k) => esc(base[k] ?? '');
    const historico = p ? dados.parcerias.filter((x) => x.id !== p.id && C.chaveMarca(x.marca) === C.chaveMarca(p.marca)).sort((a, b) => b.data_fechamento.localeCompare(a.data_fechamento)) : [];
    const j = $('#janela');
    j.innerHTML = `
      <form class="form" method="dialog" novalidate>
        <div class="form-topo"><h2>${novo ? 'Nova parceria' : esc(base.marca)}</h2><button type="button" class="fechar" data-fechar aria-label="Fechar">×</button></div>
        <div class="form-corpo">
          <fieldset><legend>Parceria</legend>
            <div class="linha-campos">
              <label style="grid-column:1/-1">Marca *<input name="marca" required value="${v('marca')}" list="lista-marcas" autocomplete="off"></label>
              <datalist id="lista-marcas">${[...new Set(dados.parcerias.map((x) => x.marca.trim()))].sort().map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
            </div>
            <div class="formato-opcoes" role="radiogroup" aria-label="Formato" style="margin-bottom:10px">
              ${Object.entries(C.FORMATOS).map(([k, t]) => `<label><input type="radio" name="formato" value="${k}" ${base.formato === k ? 'checked' : ''}>${t}</label>`).join('')}
            </div>
            <div class="linha-campos">
              <label>Data de fechamento *<input type="date" name="data_fechamento" required value="${v('data_fechamento')}"></label>
              <label>Plataforma<select name="plataforma_sel">
                <option value="">—</option>${plats.map((x) => `<option ${(base.plataforma === x) ? 'selected' : ''}>${esc(x)}</option>`).join('')}<option value="__outra" ${platOutra ? 'selected' : ''}>Outra…</option></select></label>
              <label data-outra ${platOutra ? '' : 'hidden'}>Qual plataforma?<input name="plataforma_outra" value="${platOutra ? v('plataforma') : ''}"></label>
              <label>Recorrência<select name="recorrencia"><option value="novo" ${base.recorrencia === 'novo' ? 'selected' : ''}>Nova</option><option value="recorrente" ${base.recorrencia === 'recorrente' ? 'selected' : ''}>Recorrente</option></select></label>
              <label>Status<select name="status">${C.STATUS.map((s) => `<option ${base.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
            </div>
            ${base.data_aproximada ? `<p class="nota">Data aproximada: na planilha estava "${esc(base.data_aproximada)}". Se souber o dia certo, corrija acima.</p>` : ''}
          </fieldset>
          <fieldset><legend>O que entregar</legend>
            <div class="linha-campos" style="grid-template-columns:repeat(3,1fr)">
              <label>Vídeos<input type="number" min="0" inputmode="numeric" name="qtd_videos" value="${v('qtd_videos')}"></label>
              <label>Stories<input type="number" min="0" inputmode="numeric" name="qtd_stories" value="${v('qtd_stories')}"></label>
              <label>Fotos<input type="number" min="0" inputmode="numeric" name="qtd_fotos" value="${v('qtd_fotos')}"></label>
            </div>
            <div class="linha-campos">
              <label>Entrega prevista<input type="date" name="entrega_prevista" value="${v('entrega_prevista')}"></label>
              <label>Entrega feita em<input type="date" name="entrega_efetiva" value="${v('entrega_efetiva')}"></label>
            </div>
          </fieldset>
          <fieldset data-bloco="produto"><legend>Produto (permuta)</legend>
            <div class="linha-campos">
              <label>Valor estimado do produto (R$)<input type="number" step="0.01" min="0" inputmode="decimal" name="valor_produto" value="${v('valor_produto')}"></label>
              <label>Chegada prevista<input type="date" name="produto_prevista" value="${v('produto_prevista')}"></label>
              <label>Chegou em<input type="date" name="produto_efetiva" value="${v('produto_efetiva')}"></label>
              <label class="check"><input type="checkbox" name="produto_recebido" ${base.produto_recebido || base.produto_efetiva ? 'checked' : ''}> O produto chegou</label>
            </div>
            <p class="nota">A permuta só entra como recebida quando o produto chega. Ela nunca conta como faturamento.</p>
          </fieldset>
          <fieldset data-bloco="cache"><legend>Cachê (dinheiro)</legend>
            <div class="linha-campos">
              <label>Cachê contratado (R$)<input type="number" step="0.01" min="0" inputmode="decimal" name="cache_contratado" value="${v('cache_contratado')}"></label>
              <label>Pagamento previsto<input type="date" name="pagamento_previsto" value="${v('pagamento_previsto')}"></label>
            </div>
            <div class="saldo-box num" id="saldo-box"></div>
            <div style="font-size:13px;color:var(--tinta-2);font-weight:600;margin-bottom:6px">Recebimentos (pode ter vários)</div>
            <div class="pags" id="pags"></div>
            <button type="button" class="btn" id="add-pag">+ Registrar recebimento</button>
          </fieldset>
          <fieldset style="border-bottom:0"><legend>Outros</legend>
            <div class="linha-campos">
              <label>Cupom<input name="cupom" value="${v('cupom')}"></label>
              <label>Link<input type="url" name="link" value="${v('link')}" placeholder="https://"></label>
            </div>
            <label>Observações<textarea name="observacoes">${v('observacoes')}</textarea></label>
            ${base.origem ? `<p class="nota" style="margin-top:8px">Origem: ${esc(base.origem)}</p>` : ''}
            ${base.link ? `<p><a href="${esc(base.link)}" target="_blank" rel="noopener">Abrir link ↗</a></p>` : ''}
            ${historico.length ? `<div class="historico-marca"><b>Outras parcerias com ${esc(base.marca)}:</b><ul>${historico.map((h) => `<li><a href="#" data-trocar="${h.id}">${dataBR(h.data_fechamento)}</a> · ${C.FORMATOS[h.formato] || '—'} · ${esc(h.status)}${C.temCache(h) ? ' · ' + brl(h.cache_contratado) : ''}</li>`).join('')}</ul></div>` : ''}
          </fieldset>
        </div>
        <div class="form-rodape">
          <div>${novo ? '' : '<button type="button" class="btn btn-perigo" id="excluir">Excluir</button>'}</div>
          <div class="dir">${novo ? '' : '<button type="button" class="btn" id="duplicar">Duplicar</button>'}<button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn btn-principal">Salvar</button></div>
        </div>
      </form>`;
    const f = $('form', j);
    const pagsEl = $('#pags', j);
    function desenharPags() {
      pagsEl.innerHTML = pags.map((g, i) => `
        <div class="pag-linha">
          <label>Valor (R$)<input type="number" step="0.01" min="0" inputmode="decimal" data-pag="${i}" data-k="valor" value="${g.valor ?? ''}"></label>
          <label>Data<input type="date" data-pag="${i}" data-k="data" value="${g.data ?? ''}"></label>
          <label class="obs">Observação<input data-pag="${i}" data-k="observacao" value="${esc(g.observacao ?? '')}"></label>
          <button type="button" class="rm" data-rm="${i}" aria-label="Remover recebimento">×</button>
        </div>`).join('') || '<div class="nota" style="margin:0">Nenhum recebimento registrado.</div>';
      atualizarSaldo();
    }
    function atualizarSaldo() {
      const cache = numCampo(f.cache_contratado.value) || 0;
      const rec = pags.reduce((s, g) => s + (numCampo(g.valor) || 0), 0);
      $('#saldo-box', j).innerHTML = `<div>Contratado<b>${brl(cache)}</b></div><div>Recebido<b>${brl(rec)}</b></div><div>Falta<b>${brl(Math.max(0, cache - rec))}</b></div>`;
    }
    function ajustarBlocos() {
      const fm = (f.querySelector('[name=formato]:checked') || {}).value;
      $('[data-bloco=produto]', j).hidden = fm === 'paga';
      $('[data-bloco=cache]', j).hidden = fm === 'permuta';
    }
    pagsEl.addEventListener('input', (e) => { const i = e.target.dataset.pag; if (i != null) { pags[i][e.target.dataset.k] = e.target.value; atualizarSaldo(); } });
    pagsEl.addEventListener('click', (e) => { const i = e.target.dataset.rm; if (i != null) { pags.splice(Number(i), 1); desenharPags(); } });
    $('#add-pag', j).addEventListener('click', () => {
      const cache = numCampo(f.cache_contratado.value) || 0; const rec = pags.reduce((s, g) => s + (numCampo(g.valor) || 0), 0);
      pags.push({ valor: cache > rec ? Math.round((cache - rec) * 100) / 100 : '', data: C.hojeISO(), observacao: '' }); desenharPags();
    });
    f.cache_contratado.addEventListener('input', atualizarSaldo);
    $$('[name=formato]', f).forEach((r) => r.addEventListener('change', ajustarBlocos));
    f.plataforma_sel.addEventListener('change', () => { $('[data-outra]', j).hidden = f.plataforma_sel.value !== '__outra'; });
    f.produto_efetiva.addEventListener('change', () => { if (f.produto_efetiva.value) f.produto_recebido.checked = true; });
    $$('[data-fechar]', j).forEach((b) => b.addEventListener('click', () => j.close()));
    $$('[data-trocar]', j).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); abrirFormulario(dados.parcerias.find((x) => x.id === a.dataset.trocar)); }));
    if ($('#duplicar', j)) $('#duplicar', j).addEventListener('click', () => abrirFormulario(p, { copia: true }));
    if ($('#excluir', j)) $('#excluir', j).addEventListener('click', async () => {
      if (!confirm(`Excluir a parceria com ${p.marca} e os recebimentos dela?`)) return;
      await S.excluirParceria(p.id); await recarregar(); j.close(); aviso('Parceria excluída.'); render();
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formato = (f.querySelector('[name=formato]:checked') || {}).value || null;
      const marca = f.marca.value.trim();
      if (!marca) { alert('Preencha a marca.'); f.marca.focus(); return; }
      if (!formato) { alert('Escolha o formato: paga, permuta ou híbrida.'); return; }
      if (!f.data_fechamento.value) { alert('Preencha a data de fechamento.'); return; }
      const plataforma = f.plataforma_sel.value === '__outra' ? f.plataforma_outra.value.trim() || null : f.plataforma_sel.value || null;
      const pagsValidos = pags.map((g) => ({ ...g, valor: numCampo(g.valor), data: g.data || null, observacao: (g.observacao || '').trim() || null })).filter((g) => g.valor > 0);
      if (formato === 'permuta' && pagsValidos.length && !confirm('Esta parceria é permuta, mas tem recebimentos em dinheiro. Salvar mesmo assim?')) return;
      const reg = {
        ...base, marca, formato, plataforma,
        data_fechamento: f.data_fechamento.value,
        data_aproximada: base.data_aproximada && f.data_fechamento.value === p?.data_fechamento ? base.data_aproximada : null,
        qtd_videos: numCampo(f.qtd_videos.value), qtd_stories: numCampo(f.qtd_stories.value), qtd_fotos: numCampo(f.qtd_fotos.value),
        entrega_prevista: f.entrega_prevista.value || null, entrega_efetiva: f.entrega_efetiva.value || null,
        valor_produto: formato === 'paga' ? null : numCampo(f.valor_produto.value),
        produto_prevista: f.produto_prevista.value || null, produto_efetiva: f.produto_efetiva.value || null,
        produto_recebido: formato !== 'paga' && (f.produto_recebido.checked || !!f.produto_efetiva.value),
        cache_contratado: formato === 'permuta' ? null : numCampo(f.cache_contratado.value),
        pagamento_previsto: f.pagamento_previsto.value || null,
        recorrencia: f.recorrencia.value, status: f.status.value,
        cupom: f.cupom.value.trim() || null, link: f.link.value.trim() || null, observacoes: f.observacoes.value.trim() || null,
      };
      try {
        await S.salvarParceria(reg, formato === 'permuta' ? [] : pagsValidos);
        await recarregar(); j.close(); aviso(novo ? 'Parceria adicionada.' : 'Alterações salvas.'); render();
      } catch (err) { alert('Não foi possível salvar: ' + err.message); }
    });
    desenharPags(); ajustarBlocos();
    if (!j.open) j.showModal();
    $('.form-corpo', j).scrollTop = 0;
  }

  /* ---------- navegação ---------- */
  const TELAS = { painel: [telaPainel], parcerias: [telaParcerias, ligarParcerias], relatorios: [telaRelatorios], ajustes: [telaAjustes, ligarAjustes] };
  function render() {
    const [tela, ligar] = TELAS[prefs.aba] || TELAS.painel;
    const el = $('#conteudo'); el.innerHTML = tela();
    ligarPeriodo(el);
    if (ligar) ligar();
    $$('[data-aba]').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === prefs.aba));
    $$('[data-rel]', el).forEach((b) => b.addEventListener('click', () => { prefs.relModo = b.dataset.rel; salvarPrefs(); render(); }));
    ligarDicas();
  }
  document.addEventListener('click', (e) => {
    const ab = e.target.closest('[data-abrir]');
    if (ab && !e.target.closest('dialog')) { const p = dados.parcerias.find((x) => x.id === ab.dataset.abrir); if (p) abrirFormulario(p); }
  });
  $$('[data-aba]').forEach((b) => b.addEventListener('click', () => { prefs.aba = b.dataset.aba; salvarPrefs(); render(); scrollTo(0, 0); }));
  $('#btn-adicionar').addEventListener('click', () => abrirFormulario(null));

  async function recarregar() { dados = await S.carregar(); }

  // Lido antes do Supabase limpar o endereço: o link do e-mail de "esqueci a senha" chega com type=recovery.
  const HASH_INICIAL = location.hash;
  const VEIO_DO_LINK_DE_SENHA = HASH_INICIAL.includes('type=recovery');
  const LINK_EXPIRADO = /error_code=otp_expired|error=access_denied/.test(HASH_INICIAL);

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

  (async function iniciar() {
    try {
      const logada = await S.iniciar();
      if (S.modo === 'nuvem' && VEIO_DO_LINK_DE_SENHA && logada) return telaNovaSenha();
      if (S.modo === 'nuvem' && !logada) return telaLogin(LINK_EXPIRADO ? 'Esse link expirou ou já foi usado. Toque em "Esqueci minha senha" para receber outro.' : '');
      await recarregar();
      if (S.modo === 'nuvem') {
        const u = await S.usuaria(); if (u) $('#sub-usuaria').textContent = u.email;
        // Primeira vez na nuvem: oferece enviar os dados que já estavam guardados neste aparelho.
        let local = null;
        try { local = JSON.parse(localStorage.getItem('gestao-ugc:v1') || 'null'); } catch { /* sem dados locais */ }
        if (!dados.parcerias.length && local && local.parcerias && local.parcerias.length &&
            confirm(`Encontrei ${local.parcerias.length} parcerias salvas neste aparelho.\n\nEnviar todas para a sua conta? Assim elas aparecem em qualquer aparelho.`)) {
          await S.substituirTudo(local); await recarregar(); aviso('Dados enviados para a sua conta.');
        }
      }
    } catch (err) { $('#conteudo').innerHTML = `<div class="caixa-info"><h3>Não foi possível abrir os dados</h3><p>${esc(err.message)}</p></div>`; return; }
    render();
  })();
})();
