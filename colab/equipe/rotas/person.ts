// ColabSign (colab/equipe, PRD-1111): ColabOS › Equipe takes a person out (COLABSIGN.md,
// "Equipe do ColabOS"; src/lib/colab/people.ts). The account and its
// envelopes stay; sessions end, API keys are revoked, no new sign-in.
//
// DELETE → 200 {previousRole, sessionsEnded, apiKeysRevoked}; 404 not in the
// team (also when already taken out); 409 the last administrator, or the
// key's own account.
import { apiError, apiJson } from "../../../src/lib/api/http.ts";
import { withRateLimitHeaders } from "../../../src/lib/auth/api-key.ts";
import { requireAdminApiKey } from "../http.ts";
import { PeopleError, takeColabPersonOut } from "../people.ts";
import { logRouteError } from "../../../src/lib/security/logging.ts";
import { getRequestClient, getRequestPathname } from "../../../src/lib/security/request.ts";

type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Context) {
  try {
    const principal = await requireAdminApiKey(request, "write");

    if (principal instanceof Response) {
      return principal;
    }

    const { id } = await context.params;
    const result = await takeColabPersonOut(
      principal.user.id,
      id,
      undefined,
      getRequestClient(request.headers),
    );

    return withRateLimitHeaders(
      apiJson({ removed: true, ...result }),
      principal.rateLimit,
    );
  } catch (error) {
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
}
