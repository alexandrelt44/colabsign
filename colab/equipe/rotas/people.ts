// ColabSign (colab/equipe, PRD-1111): ColabOS › Equipe looks for a person and puts them in
// (COLABSIGN.md, "Equipe do ColabOS"; src/lib/colab/people.ts).
//
// GET  ?email=…  → 200 the person, or 404
// POST {email, name?, role?: "admin" | "user"} → 201 created, 200 noop or
//      reactivated (someone taken out before). Looks first: never a second
//      account for the same email.
import { apiError, apiJson } from "../../../src/lib/api/http.ts";
import { withRateLimitHeaders } from "../../../src/lib/auth/api-key.ts";
import { requireAdminApiKey } from "../http.ts";
import {
  findColabPersonByEmail,
  normalizeEmail,
  PeopleError,
  putColabPersonIn,
} from "../people.ts";
import { logRouteError } from "../../../src/lib/security/logging.ts";
import { getRequestClient, getRequestPathname } from "../../../src/lib/security/request.ts";

export async function GET(request: Request) {
  try {
    const principal = await requireAdminApiKey(request, "read");

    if (principal instanceof Response) {
      return principal;
    }

    const email = normalizeEmail(new URL(request.url).searchParams.get("email"));

    if (!email) {
      return apiError(400, "invalid_request", "Give a valid email.");
    }

    const person = await findColabPersonByEmail(email);

    return withRateLimitHeaders(
      person
        ? apiJson({ person })
        : apiError(404, "not_found", "No account has this email."),
      principal.rateLimit,
    );
  } catch (error) {
    return failed(request, error);
  }
}

export async function POST(request: Request) {
  try {
    const principal = await requireAdminApiKey(request, "write");

    if (principal instanceof Response) {
      return principal;
    }

    const body = (await request.json().catch(() => null)) as {
      email?: unknown;
      name?: unknown;
      role?: unknown;
    } | null;
    const email = normalizeEmail(body?.email);
    const role = body?.role ?? "user";
    const name =
      typeof body?.name === "string" ? body.name.trim().slice(0, 120) : null;

    if (!email || (role !== "admin" && role !== "user")) {
      return apiError(
        400,
        "invalid_request",
        "Give a valid email and a role of admin or user.",
      );
    }

    const result = await putColabPersonIn(
      principal.user.id,
      { email, name, role },
      undefined,
      getRequestClient(request.headers),
    );

    return withRateLimitHeaders(
      apiJson(result, { status: result.action === "created" ? 201 : 200 }),
      principal.rateLimit,
    );
  } catch (error) {
    return failed(request, error);
  }
}

function failed(request: Request, error: unknown) {
  if (error instanceof PeopleError) {
    return apiError(
      error.statusCode === 404 ? 404 : 409,
      error.statusCode === 404 ? "not_found" : "wrong_state",
      error.message,
    );
  }

  logRouteError(error, {
    category: "colab_people_failure",
    message: "Unexpected failure in a ColabOS team request.",
    path: getRequestPathname(request),
  });

  return apiError(
    500,
    "internal_error",
    "Something went wrong on the install. Try again later.",
  );
}
