// ColabSign (colab/equipe, PRD-1111): the key behind /api/colab/v1 must belong to an
// administrator of the install (an API key acts as its owner).
import { apiError } from "../../src/lib/api/http.ts";
import { isAdminUser } from "../../src/lib/auth/admin.ts";
import { requireApiKey } from "../../src/lib/auth/api-key.ts";
import type { ApiKeyScope } from "../../src/lib/api-keys.ts";

export async function requireAdminApiKey(request: Request, scope: ApiKeyScope) {
  const principal = await requireApiKey(request, scope);

  if (principal instanceof Response) {
    return principal;
  }

  if (!(await isAdminUser(principal.user.id))) {
    return apiError(
      403,
      "forbidden",
      "Only an administrator's key can change the team.",
    );
  }

  return principal;
}
