# Meu Universo UGC: gestão de parcerias e finanças

App web (abre no celular e no computador) para controlar parcerias, cachês, permutas e entregas.

- `index.html`: o app (abra pelo navegador)
- `js/base.js` + `js/telas/*.js` + `js/app.js`: telas (uma por arquivo) e navegação · `js/calc.js`: cálculos · `js/store.js`: dados
- `sw.js`: guarda o app no aparelho (abre sem internet)
- `js/telas/inicio.js`, `agenda.js`, `tarefas.js`, `acoes.js`: Início, Agenda, Tarefas e as ações de um toque (Fase 1)
- `scripts/testar-calculos.mjs`: testes das regras de cálculo
- `docs/4-AUDITORIA-E-PLANO.md`: auditoria e plano de evolução por fases
- `supabase/migracoes/`: mudanças no banco, na ordem (rodar no SQL Editor)
- `scripts/testar-banco.mjs`: testes do banco num Postgres local · `scripts/foto-telas.js` + `scripts/dados-exemplo.mjs`: teste das telas com dados fictícios em `localhost/?modo=local`
- `docs/1-RECOMENDACAO.md`: comparação de ferramentas e recomendação
- `docs/2-COMO-USAR.md`: instruções de uso
- `docs/3-CONFERENCIA.md`: conferência dos números com a planilha e erros encontrados nela
- `dados/importacao-planilha.json`: dados reais da planilha, prontos para importar. **É privado: não publicar.**
- `scripts/importar_planilha.py`: gera o JSON a partir do .xlsx
- `scripts/conferir.js`: confere os cálculos contra a planilha
- `supabase/schema.sql`: banco com login e dados separados por usuária (etapas 2 e 3)
- `js/config.js`: onde se liga o Supabase (vazio = dados só no aparelho)
