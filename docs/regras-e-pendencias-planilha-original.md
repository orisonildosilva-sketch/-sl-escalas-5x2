# Regras e pendências da planilha original

Fonte: `Planilha_Escala_Sem_Limite_5x2_42h_Horarios.xlsx`.

## Período importado

16/12/2026 a 15/01/2027. O importador cria 27 colaboradores únicos e 837 marcações diárias. Wellington é um único colaborador com atuação em Supervisão e Vendas corporativas; a jornada não é somada duas vezes.

## Jornada e horários

- Referência geral: 42 horas semanais.
- Distribuição prevista nas orientações: quatro dias de 8 horas efetivas e um dia de 10 horas efetivas.
- Intervalo padrão importado: 60 minutos.
- Amanda (DP): 40 horas semanais, conforme a aba de jornadas.
- Os horários existentes na aba Horários por dia são preservados.
- Quando a planilha não define horário para uma marcação EXTRA ou para uma pessoa, o sistema mantém o horário vazio e sinaliza a pendência.

## Setores e rodízios

- Comercial usa escala própria e não participa do rodízio alternado geral.
- Financeiro: rodízio diário importado para os 31 dias.
- Equipe externa de Iguatu: horários/intervalos e cobertura de domingos/feriados requerem confirmação.
- Assaré: preservar a alternância de sábados descrita na planilha.
- Wellington: cadastro único compartilhado entre Supervisão e Vendas corporativas.

## Feriados

Para 25/12/2026 e 01/01/2027, a regra operacional definida pelo gestor é folga dos setores em dia útil, mantendo um plantonista do Financeiro conforme o rodízio. A proposta de escalar técnicos e Suporte nesses feriados não é aplicada automaticamente.

## Pendências identificadas

1. Foram encontradas 21 divergências: a aba Domingos e feriados indica pessoas para cobertura que aparecem como FOLGA no Calendário diário.
2. Algumas propostas de trabalho do Comercial aos domingos conflitam com a escala própria e as folgas do calendário.
3. A cobertura proposta para Natal e 1º de janeiro conflita com a regra de folga geral informada pelo gestor.
4. Amanda/DP: a orientação indica 40h, mas a aba Horários por dia inclui dias de 10h em algumas semanas, o que pode totalizar 42h. Corrigir e confirmar com DP antes de publicar.
5. Jessica tem horário individual pendente de confirmação.
6. Equipe externa de Iguatu precisa confirmar horários, intervalos e cobertura.
7. As marcações EXTRA do Financeiro em 25/12 e 01/01 não têm horário definido.

## Como liberar uma escala

1. Importar a planilha no ambiente DEV.
2. Revisar a grade diária e as observações.
3. Resolver os conflitos de cobertura de domingo/feriado.
4. Confirmar horários pendentes com os responsáveis e DP.
5. Conferir o resumo semanal de dias e horas.
6. Somente depois aprovar e publicar a escala.

A auditoria do sistema não substitui a conferência do DP, contador ou norma coletiva aplicável.
