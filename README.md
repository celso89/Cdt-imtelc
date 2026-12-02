# Clube de Tecnologia IMTELC — portal

Node 22, sem dependências. Base de dados: Neon (Postgres) via `DATABASE_URL`.

## Pôr no ar (GitHub + Render + Neon)
1. Cria um repositório no GitHub e envia todos os ficheiros desta pasta (sem a pasta `cdt-imtelc` por fora: `server.js` e `render.yaml` ficam na raiz).
2. No Neon, copia a *connection string* (formato `postgresql://...`).
3. Render → New → Blueprint (ou Web Service) → escolhe o repositório. Nome: `cdt-imtelc`.
4. Variáveis: `DATABASE_URL` = a string do Neon; `SESSION_SECRET` = texto aleatório longo (o Blueprint gera sozinho).
5. Abre o link e cria a primeira conta: ela é a administradora.

Nunca publiques a `DATABASE_URL` no GitHub.
