/* Base das telas: utilidades, estado compartilhado (UI.dados, UI.prefs), seletor de período,
   etiquetas e gráficos. Cada tela fica em js/telas/ e conversa pelo objeto window.UI. */
window.UI = window.UI || {};
(function (UI) {
  const C = window.Calc;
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
  UI.dados = { parcerias: [], pagamentos: [], conteudos: [], tarefas: [], marcas: [], interacoes: [], direitos_uso: [], notas_fiscais: [], biblioteca: [], metas: [] };
  UI.prefs = lerPrefs();
  function lerPrefs() {
    const base = { aba: 'inicio', periodo: { tipo: 'ano', ano: new Date().getFullYear(), n: 1 }, vista: 'cards', status: 'todos', formato: 'todos', busca: '', relModo: 'contratado' };
    try {
      const p = { ...base, ...JSON.parse(localStorage.getItem('gestao-ugc:prefs') || '{}'), busca: '' };
      // Fase 1: na primeira vez, o app abre na nova tela Início.
      if (!p.v2) { p.v2 = true; p.aba = 'inicio'; }
      return p;
    } catch { return base; }
  }
  function salvarPrefs() { try { const { busca, ...p } = UI.prefs; localStorage.setItem('gestao-ugc:prefs', JSON.stringify(p)); } catch { /* sem armazenamento */ } }

  function aviso(msg) { const a = $('#aviso'); a.textContent = msg; a.classList.add('mostrar'); clearTimeout(aviso.t); aviso.t = setTimeout(() => a.classList.remove('mostrar'), 2600); }

  /* ---------- seletor de período ---------- */
  function anosDisponiveis() {
    const anos = new Set([new Date().getFullYear()]);
    UI.dados.parcerias.forEach((p) => p.data_fechamento && anos.add(Number(p.data_fechamento.slice(0, 4))));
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
    const p = UI.prefs.periodo;
    const tipos = [['mes', 'Mês'], ['trimestre', 'Trimestre'], ['semestre', 'Semestre'], ['ano', 'Ano'], ['tudo', 'Tudo']];
    const ops = p.tipo === 'tudo' ? '' : `<select class="ctl" data-periodo="valor" aria-label="Qual período">${opcoesPeriodo(p.tipo).map((o) => `<option value="${o.v}" ${o.v === `${p.ano}-${p.n}` ? 'selected' : ''}>${o.t}</option>`).join('')}</select>`;
    return `<div class="controles"><select class="ctl" data-periodo="tipo" aria-label="Tipo de período">${tipos.map(([v, t]) => `<option value="${v}" ${p.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select>${ops}</div>`;
  }
  function ligarPeriodo(raiz) {
    $$('[data-periodo]', raiz).forEach((el) => el.addEventListener('change', () => {
      const p = UI.prefs.periodo;
      if (el.dataset.periodo === 'tipo') {
        p.tipo = el.value;
        const hoje = new Date(); p.ano = p.ano || hoje.getFullYear();
        const m = hoje.getMonth() + 1;
        p.n = { mes: m, trimestre: Math.ceil(m / 3), semestre: Math.ceil(m / 6), ano: 1 }[p.tipo] || 1;
        if (p.ano !== hoje.getFullYear()) p.n = { mes: 12, trimestre: 4, semestre: 2, ano: 1 }[p.tipo] || 1;
      } else { const [a, n] = el.value.split('-').map(Number); p.ano = a; p.n = n; }
      salvarPrefs(); UI.render();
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


  Object.assign(UI, { $, $$, esc, brl, brlCurto, dataBR, numOuNulo, numCampo, aviso, salvarPrefs, PLATAFORMAS_PADRAO,
    htmlPeriodo, ligarPeriodo, etqFormato, etqStatus, etqAlertas, alertasDe, graficoBarras, ligarDicas });
})(window.UI);
