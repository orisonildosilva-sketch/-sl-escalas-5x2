# SL Escalas 5x2

Sistema web de gestão de escalas da Sem Limite Telecom.

## O que está implementado

- Cadastro de setores e colaboradores com jornada semanal individual.
- Criação de períodos de escala.
- Grade diária editável por colaborador e setor.
- Importação da planilha original de 16/12/2026 a 15/01/2027.
- Importação de 27 colaboradores únicos, 837 marcações, horários diários, 31 plantões financeiros e feriados.
- Consolidação do cadastro de Wellington entre Supervisão e Vendas corporativas.
- Jornada individual de 40h para Amanda/DP e referência de 42h para os demais, conforme a planilha.
- Comercial com escala própria, fora do rodízio geral.
- Gerador automático 5x2 com prévia, distribuição escalonada de folgas e confirmação em rascunho.
- Rodízio diário do Financeiro, feriados em folga (com um plantonista) e jornadas de 40h/42h.
- Auditoria de dias trabalhados e horas semanais.
- Validação de conflitos entre a cobertura proposta e o calendário principal.
- Registro de observações nos plantões e nas marcações EXTRA.

## Regras operacionais importadas

- Jornada geral de referência: 42h semanais, com 1h de intervalo e distribuição prevista de quatro dias de 8h efetivas e um dia de 10h efetivas.
- Comercial tem escala própria.
- 25/12/2026 e 01/01/2027: folga geral dos setores em dia útil, mantendo o plantonista do Financeiro indicado no rodízio.
- A proposta de cobertura aos domingos e feriados é confrontada com o calendário; divergências são exibidas e precisam de decisão do RH.
- Horários pendentes permanecem sinalizados; não são inventados pelo sistema.

## Geração automática

Na tela **Escalas**, o gerador sugere o próximo período a partir do último fim de escala. Ele distribui pares de folga consecutivos com alternância semanal por setor, mantém o Comercial em grupo próprio, aplica 8h efetivas por dia para jornadas de 40h e 4 dias de 8h + 1 dia de 10h para jornadas de 42h quando a semana tem cinco dias de trabalho. O Financeiro recebe um plantonista por dia; em feriados, os demais ficam de folga e o horário do plantão fica pendente para definição do RH. Horários sem confirmação (equipe externa de Iguatu e casos anotados no cadastro) não são inventados.

A geração primeiro mostra uma prévia e as exceções semanais. Só grava após confirmação explícita, sempre como **rascunho**. Feriados precisam estar cadastrados na aba **Feriados**; não há importação automática de feriados municipais/estaduais.

## Importação

Na tela **Escalas**, use **Importar planilha oficial 5x2**. A importação cria um período em rascunho e não deve ser considerada publicação definitiva antes da conferência do RH.

## Ambientes

- Desenvolvimento: Railway DEV.
- Produção: não configurada nem publicada; depende da validação do usuário e do RH.

## Segurança

Segredos ficam nas variáveis protegidas do Railway. Não inserir senhas, tokens ou credenciais no repositório.

## Validação trabalhista

A auditoria automática é uma ferramenta operacional. A escala precisa ser revisada pelo DP e confrontada com a legislação e a norma coletiva aplicável antes do uso oficial.
