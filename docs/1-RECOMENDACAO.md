# Qual ferramenta usar? Comparação e recomendação

## Resposta curta

**Recomendação: um app web próprio, ligado ao Supabase (banco de dados com login).**

- **Agora (etapa 1):** o app já está pronto e funciona no navegador do celular e do computador. Os dados ficam salvos no próprio aparelho, e dá para fazer e restaurar cópias de segurança.
- **Próximo passo (etapa 2):** criar uma conta gratuita no Supabase. Com ela, o app passa a ter login e os dados ficam na nuvem, iguais no celular e no computador.
- **Futuro (etapa 3):** outras criadoras criam conta própria e cada uma vê só os próprios dados. Depois dá para cobrar assinatura. A estrutura para isso já está pronta: cada registro tem um "dono" e o banco bloqueia o acesso de outras contas.

## Comparação

Notas de 1 a 5 (5 = melhor). Os preços são aproximados e mudam com o tempo, por isso confira no site antes de assinar.

| Critério | Notion | Airtable | Glide | Softr | **App próprio + Supabase** |
|---|---|---|---|---|---|
| Cara de app financeiro | 2 | 2 | 4 | 3 | **5** (do jeito que você quiser) |
| Uso no celular | 3 | 3 | 5 | 4 | **5** (instala na tela inicial) |
| Cálculos automáticos | 2 (fórmulas limitadas) | 4 | 3 | 3 | **5** (qualquer regra) |
| Banco de dados de verdade | 2 | 4 | 3 (usa planilha/tabela) | 3 (usa Airtable etc.) | **5** (PostgreSQL) |
| Várias usuárias, dados separados | 1 | 2 | 4 (planos pagos) | 4 (planos pagos) | **5** (regra no próprio banco) |
| Privacidade | 3 | 3 | 3 | 3 | **5** (você controla tudo) |
| Custo hoje | grátis | grátis com limites | grátis com limites | grátis com limites | **grátis** |
| Custo com muitas usuárias | sobe por pessoa | sobe por pessoa | sobe por usuária | sobe por usuária | **baixo** (plano pago do Supabase ~US$ 25/mês para milhares de contas) |
| Virar produto pago | 1 | 1 | 2 (marca e limites do Glide) | 3 | **5** (produto é seu, com sua marca) |
| Facilidade para montar | 5 | 4 | 4 | 4 | 2 (precisa de programação, que já foi feita) |

### Por que não as outras?

- **Notion:** ótimo para anotações, mas os painéis com números são fracos no celular. Ele também não separa os dados por usuária. Não serve para vender.
- **Airtable:** bom banco de dados, mas é cobrado por pessoa e foi feito para equipes, não para clientes. Vira caro rápido.
- **Glide:** é o mais rápido para ter "cara de app", mas você fica presa às regras e aos preços dele. Para vender a outras criadoras, o preço sobe conforme o número de usuárias, e o app fica com a marca do Glide.
- **Softr:** monta portais com login sobre o Airtable ou o Supabase. É um meio-termo, mas também cobra por usuária e limita o visual.
- **App próprio + Supabase:** dá mais trabalho para montar, e essa parte já foi feita. Em troca, tem o visual da sua marca, cálculos exatos do jeito que você definiu, login, dados separados por usuária e custo baixo. É a única opção que vira um produto seu de verdade.

## Como a etapa 3 já está prevista

- Arquivo `supabase/schema.sql`: cria as tabelas `parcerias` e `pagamentos`. Cada linha tem o campo `user_id` (dona do registro) e regras de segurança (RLS) que deixam cada usuária ver e editar **só o que é dela**.
- Arquivo `supabase/schema.sql` também tem a tabela `perfis` com o campo `plano` (gratuito/pago), pronta para assinatura no futuro (Stripe, Mercado Pago, etc.).
- O app usa uma "camada de armazenamento" (`js/store.js`): hoje grava no aparelho; ao configurar o Supabase, passa a gravar na nuvem, **sem refazer as telas nem os cálculos**.
