# SL Escalas 5x2

Sistema web de gestão de escalas da Sem Limite Telecom.

## O que está implementado

- Cadastro de setores e colaboradores com jornada semanal individual.
- Criação de períodos de escala.
- Grade diária editável por colaborador e setor.
- Importação da planilha original de 16/12/2026 a 15/01/2027.
- Importação de 27 colaboradores únicos, 837 marcações, horários diários, 31 plantões financeiros e feriados.
- Consolidação do cadastro de Wellington entre Supervisão e Vendas corporativas.
- Jornada individual preservada no cadastro; referência de até 42h de 16/12/2026 a 15/12/2027 e até 40h a partir de 16/12/2027, sem sobrescrever jornadas contratuais menores.
- Comercial com escala própria, fora do rodízio geral.
- Gerador automático de calendário mensal de 16/12/2026 a 31/12/2027, com prévia consolidada dos 13 meses e confirmação em rascunho.
- Dois modelos de ciclo por colaborador: alternado por equipe (inícios escalonados) e individual (data de início cadastrada no perfil).
- Continuidade do ciclo na virada do mês, usando uma data-base global; os períodos mensais não reiniciam a contagem.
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

Na tela **Escalas**, o gerador monta os períodos mensais entre 16/12/2026 e 31/12/2027. A prévia percorre os meses em sequência, mas mantém o ciclo ancorado na data-base global, para que a virada do mês não reinicie a contagem. No modelo alternado, os inícios são distribuídos entre os colaboradores da equipe; no modelo individual, o ciclo depende da data informada no cadastro. Se a data individual estiver ausente, o sistema marca a jornada como pendente. Comercial e equipes com escala própria permanecem fora da alternância geral. O Financeiro recebe um plantonista por dia em anotação separada; feriados e horários sem confirmação continuam sinalizados. O sistema audita semanas completas, sequências de trabalho e repousos, mas não substitui a validação do DP.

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
