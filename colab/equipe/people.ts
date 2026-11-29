// ColabSign (colab/equipe, PRD-1111): the accounts ColabOS › Equipe puts in and takes out
// (COLABSIGN.md, "Equipe do ColabOS"). Used by /api/colab/v1/people (rotas/).
//
// - Put in: looks for the account by email first. A new person gets an
//   account with a verified email and no password, so their first sign-in
//   with the ColabAuth button lands in it (src/lib/auth/sso.ts links a
//   verified email to the account that has it). Someone taken out before is let back in.
// - Take out: the account and its envelopes stay. Its sessions end, its API
//   keys are revoked, an administrator goes back to an ordinary account (the
//   last administrator cannot be taken out), and session-gate.ts refuses any
//   new session.
import { randomBytes } from "node:crypto";

import { revokeApiKeysForUser } from "../../src/lib/api-keys.ts";
import {
  type DbExecutor,
  type DbPool,
  getDb,
  queryOne,
  withTransaction,
} from "../../src/lib/db/connection.ts";
import { PeopleError, ROLE_CHANGE_LOCK_ID, setPersonRole } from "../../src/lib/people.ts";
import type { RequestClient } from "../../src/lib/security/request.ts";
import { recordSystemAuditEvent } from "../../src/lib/services/system-audit.ts";

export type ColabRole = "admin" | "user";

export type ColabPerson = {
  active: boolean;
  email: string;
  id: string;
  name: string;
  role: ColabRole;
  /** Has signed in with the ColabAuth button at least once. */
  signedInWithSso: boolean;
};

const PERSON_SQL = `
  SELECT u.id, u.email, u.name, u.role,
         NOT EXISTS (SELECT 1 FROM colab_removed_people r WHERE r.user_id = u.id) AS active,
         EXISTS (SELECT 1 FROM account a WHERE a."userId" = u.id AND a."providerId" = 'sso') AS "signedInWithSso"
  FROM "user" u
`;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const email = value.trim().toLowerCase();

  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

export async function findColabPersonByEmail(
  email: string,
  database: DbExecutor = getDb(),
): Promise<ColabPerson | null> {
  return queryOne<ColabPerson>(
    database,
    `${PERSON_SQL} WHERE lower(u.email) = $1`,
    [email.toLowerCase()],
  );
}

export async function findColabPerson(
  id: string,
  database: DbExecutor = getDb(),
): Promise<ColabPerson | null> {
  return queryOne<ColabPerson>(database, `${PERSON_SQL} WHERE u.id = $1`, [
    id,
  ]);
}

export type PutInResult = {
  action: "created" | "reactivated" | "noop";
  person: ColabPerson;
};

/** Better Auth ids: 32 url-safe characters. */
function newUserId() {
  return randomBytes(24).toString("base64url");
}

export async function putColabPersonIn(
  actingUserId: string,
  input: { email: string; name: string | null; role: ColabRole },
  database: DbPool = getDb(),
  client: RequestClient = {},
): Promise<PutInResult> {
  const result = await withTransaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [ROLE_CHANGE_LOCK_ID]);

    const existing = await findColabPersonByEmail(input.email, tx);

    if (!existing) {
      const id = newUserId();

      await tx.query(
        `INSERT INTO "user" (id, name, email, "emailVerified", role)
         VALUES ($1, $2, $3, true, 'user')`,
        [id, input.name?.trim() || input.email.split("@")[0], input.email],
      );

      return { action: "created" as const, id };
    }

    if (!existing.active) {
      await tx.query(`DELETE FROM colab_removed_people WHERE user_id = $1`, [
        existing.id,
      ]);

      return { action: "reactivated" as const, id: existing.id };
    }

    return { action: "noop" as const, id: existing.id };
  }, database);

  // The role goes through the app's own rule (setPersonRole), after the
  // account exists. Someone already in keeps the role they have.
  if (result.action !== "noop" && input.role === "admin") {
    await setPersonRole(actingUserId, result.id, "admin", database, client);
  }

  const person = await findColabPerson(result.id, database);

  if (!person) {
    throw new PeopleError("That account no longer exists.", 404);
  }

  return { action: result.action, person };
}

export type TakeOutResult = {
  apiKeysRevoked: number;
  previousRole: ColabRole;
  sessionsEnded: number;
};

export async function takeColabPersonOut(
  actingUserId: string,
  targetUserId: string,
  database: DbPool = getDb(),
  client: RequestClient = {},
): Promise<TakeOutResult> {
  if (actingUserId === targetUserId) {
    throw new PeopleError("You cannot take yourself out.", 409);
  }

  const target = await findColabPerson(targetUserId, database);

  if (!target || !target.active) {
    throw new PeopleError("This person is not in the team.", 404);
  }

  // An administrator goes back to an ordinary account first; the app's own
  // rule refuses the last administrator and hands the records over.
  if (target.role === "admin") {
    await setPersonRole(actingUserId, targetUserId, "user", database, client);
  }

  return withTransaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock($1)", [ROLE_CHANGE_LOCK_ID]);

    const actor = await queryOne<{ email: string }>(
      tx,
      `SELECT email FROM "user" WHERE id = $1`,
      [actingUserId],
    );

    await tx.query(
      `INSERT INTO colab_removed_people (user_id, removed_at, removed_by, previous_role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO NOTHING`,
      [targetUserId, Date.now(), actingUserId, target.role],
    );

    const sessions = await tx.query(`DELETE FROM session WHERE "userId" = $1`, [
      targetUserId,
    ]);
    const apiKeysRevoked = await revokeApiKeysForUser(
      targetUserId,
      "colabos_removed",
      tx,
      { email: actor?.email ?? null, userId: actingUserId },
    );

    await recordSystemAuditEvent(
      {
        actorEmail: actor?.email ?? null,
        actorUserId: actingUserId,
        event: "sessions_revoked",
        metadata: { reason: "colabos_removed", previousRole: target.role },
        targetUserId,
        ...client,
      },
      tx,
    );

    return {
      apiKeysRevoked,
      previousRole: target.role,
      sessionsEnded: sessions.rowCount ?? 0,
    };
  }, database);
}

export { PeopleError };
