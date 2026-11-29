// ColabSign (colab/equipe, PRD-1111): someone ColabOS took out of the team gets no new
// session, however they sign in (SSO, password, two factor). Wired into the
// Better Auth options in src/lib/auth/server.ts at build time
// (aplicar.mjs); equipe.dbtest.ts signs in through the real endpoints, so it
// fails if the upstream stops running this hook.
import { type DbExecutor, getDb, queryOne } from "../../src/lib/db/connection.ts";

export async function isColabRemoved(
  userId: string,
  database: DbExecutor = getDb(),
): Promise<boolean> {
  const row = await queryOne<{ userId: string }>(
    database,
    `SELECT user_id AS "userId" FROM colab_removed_people WHERE user_id = $1`,
    [userId],
  );

  return row !== null;
}

export const colabDatabaseHooks = {
  session: {
    create: {
      // Returning false stops Better Auth from creating the session.
      before: async (session: { userId: string }) =>
        (await isColabRemoved(session.userId)) ? false : undefined,
    },
  },
};
