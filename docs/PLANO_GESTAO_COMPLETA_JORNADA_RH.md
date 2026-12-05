# SL Escalas 5x2 — Expansão para Gestão Completa de Jornada e RH

## Objetivo
Evoluir o sistema existente, sem substituir a aplicação nem alterar produção diretamente. A implementação deve ser feita nesta branch, validada no DEV/Railway e entregue por Pull Request.

## Regras operacionais obrigatórias
- Escala 5x2: duas folgas por ciclo semanal e no máximo cinco dias consecutivos de trabalho.
- Setores independentes: Financeiro (4 colaboradores), Suporte (6) e Técnica Externa Reversa (4).
- Suporte: cobertura mínima de duas pessoas aos domingos.
- Técnica Externa Reversa: cobertura mínima de dois técnicos aos domingos; posições 1–4 e rodízio são exclusivos deste setor.
- Financeiro: uma pessoa escalada por dia, inclusive domingos e feriados; não usa posição 1–4.
- Financeiro e Suporte usam modelos fixos semanais; não podem receber modelos weekend_2x2.
- Preservar histórico, auditoria e dados já cadastrados. Não apagar ou recriar escalas existentes.
- Toda geração deve oferecer prévia, apontar conflitos e exigir confirmação antes de gravar.
- Não publicar alterações em produção sem validação e autorização explícita.

## Módulos a implementar

### 1. Escalas (aperfeiçoar o módulo atual)
- Calendário mensal e visão por setor/colaborador.
- Edição de horário e posição com validação por setor.
- Troca de folgas/turnos com fluxo de solicitação, aprovação e histórico.
- Regras de cobertura, máximo de cinco dias consecutivos e rodízio de domingos/feriados.
- Rascunho, publicação, bloqueio após fechamento e reabertura auditada.
- Exportação Excel/PDF por setor e consolidado.

### 2. Ponto digital
- Marcações de entrada, início/fim de intervalo e saída.
- Registro de origem, data/hora do servidor, dispositivo e justificativa de ajuste.
- Fluxo de correção: colaborador solicita, gestor/RH aprova; nunca sobrescrever marcação original.
- Espelho de ponto diário e mensal, com trilha de auditoria.
- Tratamento de marcações ímpares, duplicadas, faltantes e jornada atravessando meia-noite.
- Não usar geolocalização ou biometria sem decisão expressa e análise de privacidade.

### 3. Apuração e banco de horas
- Apurar horas previstas versus realizadas usando a escala publicada.
- Regras configuráveis para tolerância, adicional e compensação, sem fixar percentuais legais no código.
- Créditos, débitos, compensações, saldo por período e extrato individual.
- Fechamento mensal com bloqueio e reabertura auditada.
- Exportação de espelho e banco de horas.

### 4. Colaboradores e estrutura
- Cadastro funcional, setor, cargo, jornada contratual, data de admissão e status.
- Histórico de alterações de setor, horário, vínculo e gestor.
- Permissões por perfil: administrador, RH, gestor de setor e colaborador.
- Colaborador visualiza apenas seus próprios dados; gestor vê seu setor; RH/admin conforme permissão.

### 5. Ausências e solicitações
- Solicitações de férias, folgas, ajustes de ponto e justificativas.
- Registro de atestados/afastamentos com acesso restrito ao RH.
- Aprovação/reprovação com motivo, responsável e data.
- Reflexo nas escalas sem apagar as marcações originais.

### 6. Painel e relatórios
- Presença, atrasos, faltas, horas extras, saldo de banco e cobertura de escala.
- Alertas de falta de cobertura, marcações pendentes e jornadas inconsistentes.
- Relatórios por colaborador, setor e competência.
- Exportação CSV/XLSX/PDF.

## Modelo de dados proposto (PostgreSQL)
Criar migrações versionadas e idempotentes, sem concentrar novas alterações destrutivas no init:
- `time_punches`: colaborador, tipo (entrada/intervalo_inicio/intervalo_fim/saida), timestamp do servidor, origem, dispositivo, status e vínculo opcional com escala.
- `time_adjustment_requests`: marcação original, valor solicitado, motivo, solicitante, aprovador, decisão e timestamps.
- `time_period_closures`: competência, setor opcional, estado, fechamento/reabertura e responsáveis.
- `time_bank_entries`: colaborador, competência, tipo, minutos (+/-), origem, descrição e aprovador.
- `absence_requests`: colaborador, tipo, datas, motivo, status, aprovador e observação restrita.
- `employee_history`: alterações funcionais com valores anterior/novo, autor e data.
- `approval_events`: trilha imutável de decisões.
- `role_scopes`: escopo de acesso por setor/colaborador, se necessário à autorização atual.

Adicionar índices por colaborador/data, competência, status e setor. Usar chaves estrangeiras, checks e transações.

## Segurança, privacidade e conformidade
- Minimização de dados e acesso por necessidade.
- Atestados e informações potencialmente sensíveis com acesso restrito.
- Logs de auditoria para consultas/alterações administrativas relevantes.
- Retenção e descarte configuráveis conforme política da empresa.
- Revisar o enquadramento do controle eletrônico de jornada perante CLT e Portaria MTP 671/2021 antes de usar como registro oficial. Não anunciar conformidade legal automática.
- Não armazenar senha em texto puro; manter autenticação e cookies seguros.

## Plano de execução e aceite
1. Auditar as telas, APIs e schema existentes; registrar cobertura de testes.
2. Corrigir e testar regras atuais de escalas, associações, setores e posições.
3. Implementar permissões e cadastro/histórico de colaboradores.
4. Implementar ponto digital e fluxo de ajustes.
5. Implementar apuração, banco de horas e fechamento.
6. Implementar ausências/aprovações.
7. Implementar painel, relatórios e exportações.
8. Testar ponta a ponta com dados de teste no DEV.
9. Abrir PR com migrações, testes, screenshots e instruções de deploy.

## Critérios mínimos de aceite
- Financeiro/Suporte nunca mostram nem salvam posição 1–4.
- Apenas Técnica Externa Reversa pode usar o rodízio weekend_2x2.
- Letícia e demais colaboradores podem ter modelo/horário alterados sem travamento indevido.
- Gerador não permite mais de cinco dias consecutivos e sinaliza cobertura dominical insuficiente.
- Marcações de ponto não podem ser alteradas sem solicitação e auditoria.
- Apuração reproduzível e conciliável com escala publicada.
- Fechamentos impedem edição comum; reabertura exige permissão e justificativa.
- Nenhuma mudança é aplicada em produção durante desenvolvimento/testes.
