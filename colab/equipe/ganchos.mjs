// ColabSign: os pontos em que a Equipe do ColabOS (PRD-1111) entra no código
// do SignuDoc. Nada disto muda o git: colab/equipe/aplicar.mjs aplica na cópia
// que vai ser compilada (Docker) ou testada (CI). Se o upstream mudar um
// trecho, ou criar um arquivo onde o fork põe um, o build para e diz qual.
//
// - trocas: [trecho original, trecho novo, vezes] (como em colab/tema).
// - novos: arquivos que o fork cria; o caminho não pode existir no upstream.

export const trocas = {
  // Sem sessão para quem o ColabOS tirou da equipe (session-gate.ts). É o
  // único ponto em código do upstream: 1 import e 2 linhas.
  "src/lib/auth/server.ts": [
    [
      'import { recordSystemAuditEvent } from "../services/system-audit.ts";\n',
      'import { recordSystemAuditEvent } from "../services/system-audit.ts";\nimport { colabDatabaseHooks } from "../../../colab/equipe/session-gate.ts";\n',
    ],
    [
      "    baseURL,\n    database,\n    emailVerification: {\n",
      "    baseURL,\n    database,\n    // ColabSign (colab/equipe): sem sessão para quem saiu da equipe.\n    databaseHooks: colabDatabaseHooks,\n    emailVerification: {\n",
    ],
  ],
};

export const novos = {
  // Rotas da API da Equipe (chave de API de administrador).
  "src/app/api/colab/v1/people/route.ts":
    'export { GET, POST } from "../../../../../../colab/equipe/rotas/people.ts";\n',
  "src/app/api/colab/v1/people/[id]/route.ts":
    'export { DELETE } from "../../../../../../../colab/equipe/rotas/person.ts";\n',
  // A tabela de quem saiu, aplicada pelo migrate do app (db/migrate.mjs).
  "db/migrations/20261129120000_colab_removed_people.sql": {
    de: "colab/equipe/migrations/20261129120000_colab_removed_people.sql",
  },
};
