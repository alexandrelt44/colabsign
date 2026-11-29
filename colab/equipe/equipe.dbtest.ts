import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, before, beforeEach, test } from "node:test";

import type pg from "pg";

import type { createAppAuth as CreateAppAuth } from "../../src/lib/auth/server.ts";
import { createApiKey } from "../../src/lib/api-keys.ts";
import { replaceDbPoolForTests } from "../../src/lib/db/connection.ts";
import { openTestDatabase } from "../../src/lib/db/test-database.ts";
import { clearRateLimitStoreForTests } from "../../src/lib/security/rate-limit.ts";
import { invalidateSettingsCache, saveSettings } from "../../src/lib/settings.ts";
import { putColabPersonIn, takeColabPersonOut } from "./people.ts";

// ColabSign (colab/equipe, PRD-1111): ColabOS › Equipe against a real
// Postgres and the real Better Auth endpoints. The sign-in test fails if the
// upstream stops running the session hook that aplicar.mjs wires into
// src/lib/auth/server.ts. Run on a copy, after `node colab/equipe/aplicar.mjs`:
//   E2E_DATABASE_URL=… node --test --test-concurrency=1 colab/equipe/equipe.dbtest.ts

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/^next\/[a-z-]+$/.test(specifier)) {
      return nextResolve(`${specifier}.js`, context);
    }

    // The app routes import "@/lib/…" (tsconfig paths), which plain Node
    // does not know.
    if (specifier.startsWith("@/")) {
      return nextResolve(
        new URL(`../../src/${specifier.slice(2)}.ts`, import.meta.url).href,
        context,
      );
    }

    return nextResolve(specifier, context);
  },
});

const BASE_URL = "http://localhost:3997";
const PASSWORD = "a long enough passphrase";

let database: pg.Pool;
let replaced: pg.Pool | null = null;
let auth: ReturnType<typeof CreateAppAuth>;
let ownerId: string;

async function post(path: string, body: unknown) {
  const response = await auth.handler(
    new Request(`${BASE_URL}/api/auth${path}`, {
      body: JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        origin: BASE_URL,
        "x-forwarded-for": "203.0.113.7",
      },
      method: "POST",
    }),
  );

  return { status: response.status };
}

/** Someone with a password and a confirmed email, as after sign-up. */
async function personWithPassword(email: string) {
  const signedUp = await post("/sign-up/email", {
    email,
    name: "Pessoa de Teste",
    password: PASSWORD,
  });

  assert.equal(signedUp.status, 200);
  await database.query(
    `update "user" set "emailVerified" = true where email = $1`,
    [email],
  );
  const row = await database.query<{ id: string }>(
    `select id from "user" where email = $1`,
    [email],
  );

  return row.rows[0]!.id;
}

async function signIn(email: string) {
  clearRateLimitStoreForTests();
  return post("/sign-in/email", { email, password: PASSWORD });
}

async function sessionsOf(userId: string) {
  const r = await database.query<{ n: number }>(
    `select count(*)::int as n from session where "userId" = $1`,
    [userId],
  );

  return r.rows[0]!.n;
}

before(async () => {
  const server = readFileSync(
    new URL("../../src/lib/auth/server.ts", import.meta.url),
    "utf8",
  );

  assert.ok(
    server.includes("databaseHooks: colabDatabaseHooks"),
    "Rode node colab/equipe/aplicar.mjs (numa cópia) antes deste teste.",
  );
  database = await openTestDatabase();
  replaced = replaceDbPoolForTests(database);
  const { createAppAuth } = await import("../../src/lib/auth/server.ts");

  auth = createAppAuth({
    database,
    env: {
      APP_URL: BASE_URL,
      BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-for-better-auth-0123",
      BETTER_AUTH_URL: BASE_URL,
      EMAIL_DRIVER: "capture",
      NODE_ENV: "test",
    },
    includeNextCookies: false,
  });
});

beforeEach(async () => {
  await database.query(`truncate public."user" cascade`);
  await database.query("delete from public.system_audit_events");
  await database.query("delete from public.app_settings");
  await database.query("delete from public.rate_limits");
  clearRateLimitStoreForTests();
  invalidateSettingsCache();
  await saveSettings({ signupMode: "open" }, database);
  ownerId = randomUUID();
  await database.query(
    `insert into "user" (id, name, email, "emailVerified", role) values ($1, 'Dona', 'dona@exemplo.test', true, 'admin')`,
    [ownerId],
  );
});

after(async () => {
  await database.query(`truncate public."user" cascade`);
  await database.query("delete from public.system_audit_events");
  await database.query("delete from public.app_settings");
  replaceDbPoolForTests(replaced ?? database);
  await database.end();
});

test("someone taken out cannot sign in again until put back in (the hook in server.ts runs)", async () => {
  const id = await personWithPassword("pessoa@exemplo.test");

  assert.equal((await signIn("pessoa@exemplo.test")).status, 200);
  assert.equal(await sessionsOf(id), 1);

  const out = await takeColabPersonOut(ownerId, id, database);

  assert.deepEqual(out, {
    apiKeysRevoked: 0,
    previousRole: "user",
    sessionsEnded: 1,
  });
  assert.equal(await sessionsOf(id), 0);

  const refused = await signIn("pessoa@exemplo.test");

  assert.notEqual(refused.status, 200);
  assert.equal(await sessionsOf(id), 0);

  const back = await putColabPersonIn(
    ownerId,
    { email: "PESSOA@exemplo.test", name: null, role: "user" },
    database,
  );

  assert.equal(back.action, "reactivated");
  assert.equal(back.person.id, id);
  assert.equal(back.person.active, true);
  assert.equal((await signIn("pessoa@exemplo.test")).status, 200);
});

test("put in looks first: one account per email, verified and without a password", async () => {
  const first = await putColabPersonIn(
    ownerId,
    { email: "nova@exemplo.test", name: "Nova Pessoa", role: "user" },
    database,
  );

  assert.equal(first.action, "created");
  assert.equal(first.person.name, "Nova Pessoa");
  assert.equal(first.person.role, "user");
  assert.equal(first.person.signedInWithSso, false);

  const again = await putColabPersonIn(
    ownerId,
    { email: "Nova@Exemplo.test", name: "Outro Nome", role: "admin" },
    database,
  );

  assert.equal(again.action, "noop");
  assert.equal(again.person.id, first.person.id);
  // Someone already in keeps the role they have.
  assert.equal(again.person.role, "user");

  const rows = await database.query(
    `select "emailVerified", (select count(*)::int from account a where a."userId" = u.id) as accounts
     from "user" u where lower(email) = 'nova@exemplo.test'`,
  );

  assert.equal(rows.rowCount, 1);
  assert.equal(rows.rows[0].emailVerified, true);
  assert.equal(rows.rows[0].accounts, 0);
});

test("an administrator goes back to an ordinary account when taken out; nobody takes themselves out", async () => {
  const admin = await putColabPersonIn(
    ownerId,
    { email: "admin@exemplo.test", name: "Admin", role: "admin" },
    database,
  );

  assert.equal(admin.person.role, "admin");

  const out = await takeColabPersonOut(ownerId, admin.person.id, database);

  assert.equal(out.previousRole, "admin");

  const row = await database.query(`select role from "user" where id = $1`, [
    admin.person.id,
  ]);

  assert.equal(row.rows[0].role, "user");
  await assert.rejects(takeColabPersonOut(ownerId, ownerId, database), {
    statusCode: 409,
  });
  await assert.rejects(
    takeColabPersonOut(ownerId, admin.person.id, database),
    { statusCode: 404 },
  );
});

test("the routes: an administrator's key only; GET, POST and DELETE", async () => {
  const people = await import("./rotas/people.ts");
  const one = await import("./rotas/person.ts");
  const ownerKey = await createApiKey(
    { email: "dona@exemplo.test", userId: ownerId },
    { expiresInDays: null, name: "ColabOS (equipe)", scope: "write" },
    database,
  );
  // Only an administrator can make a key; this one is made while the person
  // is one, and the role then goes away underneath it.
  const memberId = await personWithPassword("membro@exemplo.test");
  await database.query(`update "user" set role = 'admin' where id = $1`, [
    memberId,
  ]);
  const memberKey = await createApiKey(
    { email: "membro@exemplo.test", userId: memberId },
    { expiresInDays: null, name: "Membro", scope: "write" },
    database,
  );
  await database.query(`update "user" set role = 'user' where id = $1`, [
    memberId,
  ]);
  const call = (key: string, method: string, path: string, body?: unknown) =>
    new Request(`${BASE_URL}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      method,
    });

  const refused = await people.POST(
    call(memberKey.key, "POST", "/api/colab/v1/people", {
      email: "x@exemplo.test",
    }),
  );

  // The app already refuses the key of someone who is no longer an
  // administrator (401); requireAdminApiKey would answer 403 otherwise.
  assert.ok([401, 403].includes(refused.status), String(refused.status));
  assert.equal(
    (await database.query(`select 1 from "user" where email = 'x@exemplo.test'`))
      .rowCount,
    0,
  );

  const created = await people.POST(
    call(ownerKey.key, "POST", "/api/colab/v1/people", {
      email: "rota@exemplo.test",
      name: "Pela Rota",
    }),
  );

  assert.equal(created.status, 201);

  const { person } = (await created.json()) as { person: { id: string } };
  const found = await people.GET(
    call(ownerKey.key, "GET", "/api/colab/v1/people?email=ROTA@exemplo.test"),
  );

  assert.equal(found.status, 200);
  assert.equal(
    (await people.GET(
      call(ownerKey.key, "GET", "/api/colab/v1/people?email=ninguem@exemplo.test"),
    )).status,
    404,
  );

  const removed = await one.DELETE(
    call(ownerKey.key, "DELETE", `/api/colab/v1/people/${person.id}`),
    { params: Promise.resolve({ id: person.id }) },
  );

  assert.equal(removed.status, 200);

  // The member's key is revoked when the member is taken out.
  const outMember = await one.DELETE(
    call(ownerKey.key, "DELETE", `/api/colab/v1/people/${memberId}`),
    { params: Promise.resolve({ id: memberId }) },
  );
  const body = (await outMember.json()) as { apiKeysRevoked: number };

  assert.equal(outMember.status, 200);
  assert.equal(body.apiKeysRevoked, 1);
  assert.equal(
    (await people.GET(
      call(memberKey.key, "GET", "/api/colab/v1/people?email=rota@exemplo.test"),
    )).status,
    401,
  );
});
