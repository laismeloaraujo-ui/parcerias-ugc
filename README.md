# Meu Universo UGC: gestão de parcerias e finanças

App web (abre no celular e no computador) para controlar parcerias, cachês, permutas e entregas.

- `index.html`: o app (abra pelo navegador)
- `docs/1-RECOMENDACAO.md`: comparação de ferramentas e recomendação
- `docs/2-COMO-USAR.md`: instruções de uso
- `docs/3-CONFERENCIA.md`: conferência dos números com a planilha e erros encontrados nela
- `dados/importacao-planilha.json`: dados reais da planilha, prontos para importar. **É privado: não publicar.**
- `scripts/importar_planilha.py`: gera o JSON a partir do .xlsx
- `scripts/conferir.js`: confere os cálculos contra a planilha
- `supabase/schema.sql`: banco com login e dados separados por usuária (etapas 2 e 3)
- `js/config.js`: onde se liga o Supabase (vazio = dados só no aparelho)
