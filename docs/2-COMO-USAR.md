# Como usar o app Meu Universo UGC

## As 4 abas

- **Painel:** resumo do período escolhido (mês, trimestre, semestre, ano ou tudo). Embaixo, em **Atenção**, aparecem as entregas e os pagamentos atrasados ou que vencem nos próximos 7 dias.
- **Parcerias:** todas as parcerias (o histórico). Busque pelo nome da marca e filtre por período, status ou formato. Escolha entre **Cards** e **Tabela**. Toque em uma parceria para ver ou editar.
- **Relatórios:** gráficos e rankings do período. No gráfico mensal, "Fechados" mostra o que foi combinado e "Recebidos" mostra o que de fato entrou.
- **Ajustes:** backup, restauração e exportação para planilha.

## Adicionar uma parceria

1. Toque em **ADICIONAR PARCERIA**.
2. Preencha marca, formato (Paga, Permuta ou Híbrida), data de fechamento, plataforma e status. Se a plataforma não estiver na lista, escolha **Outra…** e digite o nome.
3. Preencha o que vai entregar (vídeos, stories, fotos) e as datas.
4. Permuta: preencha o valor estimado do produto. Quando ele chegar, marque **O produto chegou** (ou preencha "Chegou em").
5. Cachê: preencha o **cachê contratado** e a data prevista de pagamento.
6. Toque em **Salvar**.

## Registrar um pagamento (inclusive parcial)

Abra a parceria → **+ Registrar recebimento** → confira o valor e a data → **Salvar**.
Dá para registrar vários recebimentos na mesma parceria (por exemplo, 50% antes e 50% depois). A caixa mostra **Contratado / Recebido / Falta**.

## Como o app conta

- **Recebido em dinheiro** = soma dos recebimentos registrados. É o seu **faturamento**.
- **Recebido em permutas** = valor dos produtos que **já chegaram**. Não é faturamento.
- **Total movimentado** = dinheiro + permutas recebidas.
- **A receber** = cachê que ainda falta + produtos que ainda não chegaram.
- **Cachês fechados** = tudo o que foi combinado em dinheiro. **Cachês pendentes** = a parte que ainda falta receber.
- Parceria **Cancelada** não entra nas contas.
- No filtro de período, cada coisa conta pela sua data: contratos pela data de fechamento, dinheiro pela data do recebimento e permuta pela data de chegada do produto.

## Dicas do dia a dia

- **Duplicar:** dentro de uma parceria, cria uma nova igual (bom para marcas recorrentes). Datas e recebimentos começam vazios.
- Ao abrir uma parceria, aparecem embaixo as **outras parcerias com a mesma marca**.
- Mude o **status** conforme avança: Fechada → Aguardando produto → Produto recebido → Em produção → Aguardando aprovação → Entregue → Aguardando pagamento → Finalizada.

## Backup (importante nesta etapa 1)

Por enquanto, os dados ficam **no navegador do aparelho**. Por isso:
- Faça **Ajustes → Baixar backup** toda semana e guarde o arquivo no Google Drive.
- Para usar os mesmos dados em outro aparelho, abra o app nele e use **Ajustes → Restaurar backup** com esse arquivo. Atenção: restaurar substitui o que estiver lá.
- Na etapa 2 (com conta no Supabase), os dados passam a ficar na nuvem e sincronizam sozinhos.

## Primeira vez: trazer os dados da planilha

**Ajustes → Restaurar backup** → escolha o arquivo `dados/importacao-planilha.json`.

## Instalar no celular como app

Abra o endereço do app no celular:
- **iPhone (Safari):** Compartilhar → **Adicionar à Tela de Início**.
- **Android (Chrome):** menu ⋮ → **Adicionar à tela inicial** (ou "Instalar app").
