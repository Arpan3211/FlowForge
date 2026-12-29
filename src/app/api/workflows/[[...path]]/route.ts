import { createWorkflowsApi } from "@/server/api/workflows-api";
import { getAuth, type Auth } from "@/server/auth";

/** Rebuilt when the database connection is replaced. */
let api: { auth: Auth; handle: ReturnType<typeof createWorkflowsApi> } | undefined;

async function handle(request: Request): Promise<Response> {
  const auth = getAuth();
  if (!auth) {
    return Response.json(
      { code: "unavailable", message: "Accounts are not set up on this server." },
      { status: 503 },
    );
  }
  if (api?.auth !== auth) api = { auth, handle: createWorkflowsApi(auth) };
  return api.handle(request);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
