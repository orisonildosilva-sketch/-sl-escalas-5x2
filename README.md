# SL Escalas 5x2

Sistema web de gestão de escalas 5x2 da Sem Limite Telecom.

## Objetivo

Centralizar equipes, colaboradores, jornadas, folgas, feriados, escalas, trocas de plantão e auditoria.

## Ambientes

- Desenvolvimento: Railway DEV com PostgreSQL separado.
- Produção: será criada somente após validação e autorização.

## Regras importantes

- A escala 5x2 deve respeitar a jornada semanal e os intervalos aplicáveis.
- As folgas das equipes operacionais devem ser alternadas para manter cobertura.
- O setor Comercial terá programação própria, sem alternância automática de finais de semana.
- Wellington deve possuir um único cadastro, mesmo atuando em mais de uma frente.
- Trocas de escala precisam validar cobertura, descanso e limites de jornada antes da aprovação.
- Feriados devem seguir a regra operacional definida pela empresa e ser validados pelo DP e pela norma coletiva aplicável.

## Segurança

Não inserir dados reais de colaboradores, senhas ou credenciais no repositório de desenvolvimento. Segredos ficam nas variáveis protegidas do ambiente de hospedagem.

## Status

Repositório conectado. Próxima etapa: adicionar a aplicação e realizar testes no ambiente DEV.
