# Meu Universo UGC: auditoria e plano de evolução

Data: 14/12/2026. Nada foi alterado no app nem no banco durante esta auditoria.

---

## 1. Achado urgente: o banco está fora do ar

Toda chamada ao Supabase (`ooockaoyoliytpzxcwhv.supabase.co`) volta com **erro 526**. Isso acontece aqui e no navegador. O site abre a tela de login, mas **ninguém consegue entrar agora**.

**Causa mais provável:** no plano gratuito, o Supabase **pausa o projeto depois de 7 dias sem uso**. O último uso registrado foi em 26/11.

**Os dados não se perdem.** Um projeto pausado pode ser reativado. Para isso:
1. Entre em https://supabase.com/dashboard com a sua conta.
2. Abra o projeto do Meu Universo UGC.
3. Toque em **Restore project** e espere alguns minutos.

**Para não acontecer de novo**, há duas opções:
- uma rotina gratuita no GitHub que "visita" o banco 2 vezes por semana (recomendado agora);
- o plano Pro do Supabase (cerca de US$ 25/mês), que nunca pausa (faz sentido quando virar SaaS).

---

## 2. O que existe hoje

| Parte | Como está |
|---|---|
| Tecnologia | HTML + CSS + JavaScript puro, sem framework e sem etapa de "build". Publicado pelo GitHub Pages direto da branch `main`. |
| Arquivos | `index.html` · `css/estilo.css` (220 linhas) · `js/calc.js` (cálculos) · `js/store.js` (acesso aos dados) · `js/app.js` (todas as telas, 617 linhas) · `js/config.js` (endereço do Supabase) |
| Telas | Painel · Parcerias (cards e tabela) · Relatórios · Ajustes · formulário da parceria · login, criar conta, esqueci a senha, trocar senha |
| Banco | 3 tabelas: `perfis` (com campo `plano`), `parcerias`, `pagamentos` (recebimentos parciais) |
| Segurança | RLS ligado nas 3 tabelas e cada usuária só vê as próprias linhas. A tabela de pagamentos ainda confere se a parceria é da mesma dona. |
| Dados | A importação da planilha tinha **131 parcerias e 28 recebimentos**. Destas, 94 têm só o mês aproximado e nenhuma tinha data de entrega prevista. A conferência dos cálculos contra a planilha passa: "TUDO CONFERE". |
| Celular | Layout responsivo (um ponto de quebra em 760px) e barra de abas embaixo. Instala na tela inicial (manifest e ícones). |

### O que está bom e deve ser preservado
- **Cálculos isolados em `calc.js`**, em funções puras e testáveis. As 10 regras financeiras do seu pedido já estão implementadas ali, e é a melhor parte do sistema.
- **Camada de dados separada (`store.js`)**: as telas não falam direto com o banco. Isso facilita muito a evolução.
- **Estrutura multiusuária desde o início** (`user_id` + RLS).
- Login completo, backup, restauração e CSV.

### Problemas encontrados (em ordem de gravidade)

1. **Banco pausado** (acima).
2. **Salvar uma parceria não é uma operação única.** O app grava a parceria, depois **apaga todos os recebimentos dela** e depois insere de novo. Se a internet cair no meio, **os recebimentos daquela parceria podem sumir**.
3. **"Restaurar backup" e "Apagar tudo" têm o mesmo risco.** Primeiro apagam tudo e depois inserem, e os erros da parte de apagar nem são verificados.
4. **Brecha para o futuro SaaS:** a regra da tabela `perfis` deixa a própria usuária **mudar o campo `plano` para "pago"** pela API. Hoje não faz diferença, mas precisa ser fechada antes de existir plano pago.
5. **Qualquer pessoa pode criar conta** pelo botão "Criar conta". Ela não vê os seus dados (o RLS protege), mas ocupa o banco. Até virar SaaS, o ideal é desligar cadastros abertos.
6. **Sem atualização entre aparelhos.** O app só carrega os dados ao abrir. Se você mudar algo no computador, o celular só mostra depois de recarregar.
7. **Status único por parceria.** Uma campanha com 3 vídeos tem um só status e uma só data de entrega. Não dá para acompanhar cada vídeo.
8. **Indicadores não são clicáveis**, exceto os alertas.
9. **Sem "service worker"**: o app instalado não abre sem internet, e as atualizações dependem do truque `?v=6` nos arquivos.
10. **`app.js` concentra todas as telas.** Com os 15 módulos novos, ele precisa ser dividido em arquivos por tela, ainda sem precisar de build.
11. O repositório no GitHub é **público**. Os dados não ficam lá (a pasta `dados/` é ignorada), mas o código do futuro produto fica visível. Deixar privado e continuar no GitHub Pages exige plano pago do GitHub, então dá para decidir isso só na fase do SaaS.

### O que não consegui verificar (por causa do banco pausado)
- Se as tabelas e as regras RLS que estão no banco são iguais às de `supabase/schema.sql`.
- Quantas parcerias estão hoje na nuvem.
- As configurações de login (confirmação de e-mail e cadastro aberto).

Isso será verificado assim que o projeto for reativado.

---

## 3. Arquitetura proposta: "cadastro uma vez, tudo se atualiza"

**Decisão principal:** continuar com JavaScript puro + Supabase + GitHub Pages. Nada de recomeçar do zero nem trocar tecnologia. O que muda é a organização dos dados.

### 3.1. Uma fonte de verdade para cada coisa

| Tabela | Para que serve | Alimenta |
|---|---|---|
| `marcas` (nova) | Cadastro único da marca, contatos e etapa comercial | CRM, parcerias, rentabilidade |
| `parcerias` (existe) | O contrato: valores, formato, datas do produto e do pagamento | Painel, financeiro, relatórios |
| `pagamentos` (existe) | Cada dinheiro que entrou (parciais) | Financeiro, metas, painel |
| `conteudos` (nova) | **Cada vídeo, story ou foto, com etapa e datas próprias** (roteiro, gravação, edição, aprovação, entrega, publicação, horário, legenda, link) | Funil, calendário editorial, calendário, painel, tarefas |
| `tarefas` (nova) | Só as tarefas e os compromissos **criados por você** | Central de tarefas, calendário |
| `interacoes` (nova) | Histórico de conversas e follow-ups com a marca | CRM, tarefas |
| `direitos_uso` (nova) + renovações | Autorizações com prazo e vencimento | Alertas, calendário |
| `notas_fiscais` (nova) | Notas por parceria | Financeiro, pendências |
| `metas` (nova) | Meta por mês e por tipo | Metas, painel |
| `biblioteca` (nova) | Briefings, roteiros, referências, legendas e arquivos (Supabase Storage) | Parceria, marca |

### 3.2. Como evitar duplicidade
- **Pendências automáticas não são gravadas: são calculadas.** "Entregar vídeo 2 da marca X", "cobrar pagamento" e "confirmar chegada do produto" saem direto das datas e etapas, na hora. Quando você marca o vídeo como entregue, a pendência some sozinha. **É impossível duplicar** e nunca fica uma tarefa "órfã".
- Na tabela `tarefas` ficam só as tarefas manuais, como "responder marca" ou "fazer follow-up", que podem ser ligadas a uma parceria ou a uma marca.
- **O calendário também não guarda nada próprio.** Ele mostra as datas que já existem (produto, gravação, entrega, publicação, pagamento, follow-up, vencimento de direitos) mais as tarefas manuais. Mudou a data em um lugar, o calendário muda junto.
- **Cada número do painel vem de uma função de `calc.js` que devolve a lista, e não só o total.** Por isso tocar no número sempre abre exatamente os itens que formam aquele número.

### 3.3. Compatibilidade com o que existe
- O campo `parcerias.marca` (texto) continua existindo. `marca_id` é adicionado e preenchido automaticamente agrupando os nomes iguais, como o app já faz.
- O **status atual da parceria continua valendo**. Quando a parceria tem conteúdos detalhados, o status passa a ser sugerido pelo andamento deles, e você confirma com um toque. Os 9 status atuais encaixam nas 13 etapas do funil.
- `qtd_videos/stories/fotos` continuam valendo para o histórico. Para parcerias **em aberto**, a migração cria os conteúdos individuais. As finalizadas ficam como estão, para não inventar datas.
- Nenhuma coluna é apagada. Todas as migrações só **adicionam**.

### 3.4. Gravação segura e sincronização
1. Cada ação que mexe em mais de uma tabela vira **uma função no banco que grava tudo ou nada** (transação). Isso resolve os problemas 2 e 3.
2. O app só mostra "salvo" depois da confirmação do banco. Se der erro, aparece uma mensagem clara e a tela volta ao estado anterior.
3. Depois de salvar, o app recarrega só o que mudou e redesenha **todas** as áreas que usam aquele dado (estado central único).
4. **Supabase Realtime**: o que você muda no computador aparece no celular em segundos, sem recarregar. Ao voltar para o app, ele também confere se há novidades.

### 3.5. Ambiente de testes
- Um **segundo projeto Supabase só para testes** (o plano gratuito permite 2 projetos), com dados de exemplo. As migrações e os testes rodam lá primeiro e **nunca nos seus dados reais**.
- Cada fase é desenvolvida em uma branch separada. O GitHub Pages só recebe a fase quando ela estiver completa e testada (nada incompleto publicado).
- Testes automáticos: os cálculos (a conferência atual, ampliada), RLS com duas contas de teste (uma não pode ver nem alterar os dados da outra) e o fluxo completo do exemplo da seção 16 do seu pedido (parceria de R$ 800 → vídeo entregue → recebimento de R$ 400).

---

## 4. Plano em fases

### Fase 0: base segura (antes de qualquer tela nova)
- Reativar o Supabase (você) e criar a rotina que evita nova pausa.
- Conferir o banco real contra o `schema.sql` e contar os registros.
- Criar o projeto de testes.
- Corrigir os riscos: gravação em transação (parceria + recebimentos, restaurar, apagar tudo), bloquear a mudança de `plano` pela usuária e fechar cadastros abertos.
- Dividir `app.js` por telas, sem mudar nada visível.
- Service worker: o app abre sem internet (mostrando os últimos dados) e se atualiza sozinho.

### Fase 1: central de comando, tarefas, calendário e integração
- Tabelas `conteudos`, `tarefas` e `marcas` (básica), com migração segura dos dados atuais.
- **Nova página inicial**: resumo financeiro do mês, "O que preciso resolver" (atrasados, hoje, 7 dias, futuras), recebimentos previstos (com registrar pagamento ali mesmo), próximas publicações, produção por etapa e visão rápida do mês. **Todos os números clicáveis.**
- **Botões de ação rápida** com janelas pequenas: marcar recebido, entregue, publicado, produto chegou, concluir tarefa, adicionar link.
- **Central de tarefas** (criar, concluir, adiar, prioridade, vínculo com a parceria) mais as pendências automáticas.
- **Calendário** mensal, semanal e diário, com cores por tipo e filtros.
- Parceria com conteúdos individuais, novos campos (nome da campanha, contato, briefing, data de gravação e de aprovação) e a barra de progresso.
- Sincronização em tempo real entre aparelhos.

**O que foi feito na Fase 1 (dezembro de 2026):**
- Migração 002 (só acrescenta): tabelas `conteudos` e `tarefas` com RLS, gravação de parceria + recebimentos + conteúdos numa operação só, restaurar backup incluindo conteúdos e tarefas (backup antigo não apaga os novos) e tempo real.
- Página **Início**, **Agenda** (mês/semana/dia), **Tarefas** (manuais + automáticas), **Conteúdos** na parceria, ações de um toque com **Desfazer**, números clicáveis no Início e no Painel, sincronização entre aparelhos.
- Testes: `scripts/testar-banco.mjs` (25 testes do banco), `scripts/testar-calculos.mjs` (17 testes das regras; com os dados reais confere 40 períodos e que os números antigos não mudaram).
- Ficou para depois: tabela de marcas e contatos (vai junto do CRM, na Fase 3), prioridade e "adiar" nas tarefas, campos novos na parceria (nome da campanha, contato, briefing, data de aprovação) e o botão "adicionar link".

### Fase 2: calendário editorial, funil e financeiro
- Calendário editorial (por mês e semana) com status, legenda, horário e link.
- Funil de produção em quadro (arrastar no computador, botões no celular) e em lista.
- Financeiro completo: contratado, recebido, a receber, atrasado e permutas, mais previsão de caixa, histórico e valores por marca e por plataforma.

### Fase 3: CRM, biblioteca, direitos de uso e notas
- CRM com etapas, histórico de conversas e follow-ups, e o botão **"virar parceria"**, que aproveita os dados da negociação.
- Biblioteca com busca e upload de arquivos.
- Direitos de uso com alertas de vencimento e histórico de renovações (nunca assume uso ilimitado).
- Notas fiscais, com a lista de "campanhas sem nota".

### Fase 4: metas, rentabilidade e relatórios
- Metas mensais (meta, resultado, %, quanto falta, mês anterior) com gráficos.
- Rentabilidade por marca (ticket por vídeo, tempo médio de recebimento, recorrência).
- Novos relatórios: produção, publicações, marcas novas e recorrentes, conversão de propostas, entregas no prazo e desempenho por plataforma.
- Tutorial inicial, telas vazias explicativas e ajuda contextual.

### Fase 5: preparação SaaS e revisão final
- Planos (gratuito e pago) com limite de funções por plano, controlado no banco e não só na tela.
- Revisão de segurança completa (RLS em todas as tabelas e testes com várias contas).
- Otimização mobile e testes gerais.
- Decisão sobre repositório privado e plano Pro do Supabase.

---

## 5. O que preciso de você para começar
1. **Reativar o projeto no Supabase** (passo a passo na seção 1). Só você pode, porque precisa entrar na sua conta.
2. **Rodar os scripts SQL das migrações**: eu preparo cada arquivo e você cola no *SQL Editor* do Supabase, como foi feito com o `schema.sql`. Eu não peço nem uso as chaves secretas do banco.
3. **Criar o projeto de testes no Supabase** (te guio passo a passo).
4. Aprovar este plano, ou dizer o que mudar na ordem das fases.


## Fase 5: preparação para SaaS e revisão de segurança (migração 006)

- **Planos:** tabela `planos` (gratuito, pago/"Completo", fundadora) com `limites` e `recursos` em JSON; `perfis.plano` aponta para ela. A usuária só lê o próprio perfil e só muda o nome. Plano e assinatura mudam só pelo servidor.
- **Limites no banco:**
  - gatilho em `parcerias`, para a quantidade;
  - regra RLS em `metas`;
  - regra RLS em `biblioteca` (arquivo);
  - regra do storage, para envio na pasta.
- **Plano em vigor** (`plano_atual()`): "pago" com `assinatura_ate` vencida vale como gratuito, e nada é apagado.
- **App:** lê `meu_plano()`. Sem a migração, segue tudo liberado como antes. Mostra o plano em Ajustes e avisa o limite ao criar uma parceria. Esconde Metas e o envio de arquivo quando o plano não libera.
- **Revisão de segurança:**
  - RLS ligada em todas as tabelas, com regra em todas;
  - nenhuma permissão para anônimo;
  - funções novas só para usuárias logadas;
  - teste de isolamento por usuária em todas as tabelas com `user_id`.
- **Celular:**
  - campos com 16px, para o iPhone não dar zoom ao digitar;
  - botões de fechar e setas com 40px;
  - rentabilidade em cartões.
- **Ordem das migrações:** se 004 ou 005 forem rodadas de novo, rode a 006 depois.
- **Para cobrar no futuro:** basta um processo no servidor (ex.: webhook do meio de pagamento numa Edge Function) atualizar `perfis.plano` e `perfis.assinatura_ate`. O app e as regras já respeitam.
