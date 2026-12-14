/* Tela Agenda: mês, semana e dia. Tudo que tem data no sistema aparece aqui sozinho
   (gravações, entregas, postagens, produtos, pagamentos, contratos) + as tarefas que você cria. */
(function (UI) {
  const C = window.Calc;
  const { $, $$, esc, salvarPrefs } = UI;

  const FILTROS = { tudo: null, producao: ['gravacao', 'entrega-conteudo', 'entrega', 'postagem'], dinheiro: ['pagamento', 'produto', 'contrato', 'direito'], tarefas: ['tarefa', 'followup'] };
  const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dt = (s) => new Date(s + 'T12:00:00');

  function estado() {
    const p = UI.prefs;
    if (!['mes', 'semana', 'dia'].includes(p.agVista)) p.agVista = window.innerWidth <= 760 ? 'semana' : 'mes';
    if (!p.agData) p.agData = C.hojeISO();
    if (!FILTROS.hasOwnProperty(p.agFiltro)) p.agFiltro = 'tudo';
    return p;
  }
  function eventos(inicio, fim) {
    const f = FILTROS[UI.prefs.agFiltro];
    return C.agenda(UI.dados, inicio, fim).filter((e) => !f || f.includes(e.tipo));
  }
  function inicioSemana(s) { const d = dt(s); d.setDate(d.getDate() - d.getDay()); return iso(d); }
  const nomeDia = (s) => { const t = dt(s).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); return t.charAt(0).toUpperCase() + t.slice(1); };

  function htmlDia(s, evs) {
    const hoje = C.hojeISO();
    return `<div class="ag-dia ${s === hoje ? 'hoje' : ''}">
      <div class="ag-dia-cab"><h4>${esc(nomeDia(s))}${s === hoje ? ' <span class="etq st-espera">hoje</span>' : ''}</h4><button type="button" class="btn-texto" data-nova-tarefa="${s}">+ tarefa</button></div>
      ${evs.length ? `<div class="lista-pend">${evs.map((e) => UI.htmlEvento(e)).join('')}</div>` : '<p class="ag-vazio">Nada marcado.</p>'}
    </div>`;
  }

  function telaAgenda() {
    const p = estado();
    const ref = dt(p.agData);
    let titulo, corpo;
    if (p.agVista === 'mes') {
      const ano = ref.getFullYear(), mes = ref.getMonth();
      const ini = iso(new Date(ano, mes, 1)), fim = iso(new Date(ano, mes + 1, 0));
      const gradeIni = inicioSemana(ini);
      const evs = eventos(gradeIni, iso(new Date(ano, mes + 1, 6)));
      const porDia = new Map(); evs.forEach((e) => { if (!porDia.has(e.data)) porDia.set(e.data, []); porDia.get(e.data).push(e); });
      titulo = ref.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
      let cel = ''; const d = dt(gradeIni);
      for (let i = 0; i < 42; i++) {
        const s = iso(d); const fora = d.getMonth() !== mes;
        if (i >= 35 && fora && d.getDay() === 0) break;
        const l = porDia.get(s) || [];
        cel += `<button type="button" class="ag-cel ${fora ? 'fora' : ''} ${s === C.hojeISO() ? 'hoje' : ''} ${s === p.agData ? 'sel' : ''}" data-dia="${s}" aria-label="${esc(nomeDia(s))}: ${l.length} itens">
          <span class="ag-num">${d.getDate()}</span>
          <span class="ag-evs">${l.slice(0, 3).map((e) => { const [t] = UI.textoEvento(e); return `<i class="ev-chip ${evCls(e)}">${esc(t)}${e.p && !['tarefa', 'followup'].includes(e.tipo) ? ' · ' + esc(e.p.marca) : ''}</i>`; }).join('')}${l.length > 3 ? `<i class="ev-mais">+${l.length - 3}</i>` : ''}</span>
        </button>`;
        d.setDate(d.getDate() + 1);
      }
      corpo = `<div class="ag-grade">${SEMANA.map((x) => `<div class="ag-sem">${x}</div>`).join('')}${cel}</div>
        ${htmlDia(p.agData, (porDia.get(p.agData) || []))}
        <p class="dica-peq">${resumoPeriodo(evs.filter((e) => e.data >= ini && e.data <= fim))}</p>`;
    } else if (p.agVista === 'semana') {
      const ini = inicioSemana(p.agData); const fim = C.addDias(ini, 6);
      const evs = eventos(ini, fim);
      titulo = `${dt(ini).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} a ${dt(fim).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })}`;
      corpo = [...Array(7)].map((_, i) => { const s = C.addDias(ini, i); return htmlDia(s, evs.filter((e) => e.data === s)); }).join('')
        + `<p class="dica-peq">${resumoPeriodo(evs)}</p>`;
    } else {
      const evs = eventos(p.agData, p.agData);
      titulo = dt(p.agData).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
      corpo = htmlDia(p.agData, evs);
    }
    return `
      <div class="cabecalho-secao">
        <div><h2>Agenda</h2><p class="dica">Tudo que tem data: produção, entregas, produtos, pagamentos e suas tarefas</p></div>
        <div class="controles">
          <div class="alternar" role="group" aria-label="Visualização">
            ${[['mes', 'Mês'], ['semana', 'Semana'], ['dia', 'Dia']].map(([v, t]) => `<button type="button" data-ag-vista="${v}" class="${p.agVista === v ? 'ativa' : ''}">${t}</button>`).join('')}
          </div>
          <select class="ctl" id="ag-filtro" aria-label="Mostrar">
            ${[['tudo', 'Tudo'], ['producao', 'Produção'], ['dinheiro', 'Dinheiro, produtos e direitos'], ['tarefas', 'Tarefas e follow-ups']].map(([v, t]) => `<option value="${v}" ${p.agFiltro === v ? 'selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="ag-nav">
        <button type="button" class="btn" data-ag-mover="-1" aria-label="Anterior">‹</button>
        <h3>${esc(titulo.charAt(0).toUpperCase() + titulo.slice(1))}</h3>
        <button type="button" class="btn" data-ag-mover="1" aria-label="Próximo">›</button>
        <button type="button" class="btn" id="ag-hoje">Hoje</button>
      </div>
      ${corpo}`;
  }
  function evCls(e) { return ({ tarefa: 'ev-tarefa', gravacao: 'ev-prod', 'entrega-conteudo': 'ev-prod', entrega: 'ev-prod', postagem: 'ev-post', produto: 'ev-produto', pagamento: 'ev-dinheiro', contrato: 'ev-contrato', followup: 'ev-tarefa', direito: 'ev-contrato' }[e.tipo] || '') + (e.feito ? ' feito' : ''); }
  function resumoPeriodo(evs) {
    const n = (f) => evs.filter(f).length;
    const partes = [
      [n((e) => e.tipo === 'gravacao' && !e.feito), 'gravação', 'gravações'],
      [n((e) => (e.tipo === 'entrega' || e.tipo === 'entrega-conteudo') && !e.feito), 'entrega', 'entregas'],
      [n((e) => e.tipo === 'postagem' && !e.feito), 'postagem', 'postagens'],
      [n((e) => e.tipo === 'pagamento' && !e.feito), 'pagamento previsto', 'pagamentos previstos'],
      [n((e) => e.tipo === 'tarefa' && !e.feito), 'tarefa', 'tarefas'],
    ].filter(([q]) => q).map(([q, s, pl]) => `${q} ${q === 1 ? s : pl}`);
    return partes.length ? 'Em aberto neste período: ' + partes.join(' · ') + '.' : 'Nada em aberto neste período.';
  }

  function ligarAgenda() {
    const p = UI.prefs;
    const mudar = () => { salvarPrefs(); UI.render(); };
    $$('[data-ag-vista]').forEach((b) => b.addEventListener('click', () => { p.agVista = b.dataset.agVista; mudar(); }));
    $('#ag-filtro').addEventListener('change', (e) => { p.agFiltro = e.target.value; mudar(); });
    $('#ag-hoje').addEventListener('click', () => { p.agData = C.hojeISO(); mudar(); });
    $$('[data-ag-mover]').forEach((b) => b.addEventListener('click', () => {
      const n = Number(b.dataset.agMover); const d = dt(p.agData);
      if (p.agVista === 'mes') { d.setDate(1); d.setMonth(d.getMonth() + n); }
      else d.setDate(d.getDate() + (p.agVista === 'semana' ? 7 * n : n));
      p.agData = iso(d); mudar();
    }));
    $$('[data-dia]').forEach((b) => b.addEventListener('click', () => { p.agData = b.dataset.dia; mudar(); }));
    $$('[data-nova-tarefa]').forEach((b) => b.addEventListener('click', () => UI.abrirTarefa(null, { data: b.dataset.novaTarefa })));
  }

  Object.assign(UI, { telaAgenda, ligarAgenda });
})(window.UI);
