import { createWorkflowsApi } from "@/server/api/workflows-api";
import { getAuth } from "@/server/auth";

let api: ReturnType<typeof createWorkflowsApi> | undefined;

async function handle(request: Request): Promise<Response> {
  const auth = getAuth();
  if (!auth) {
    return Response.json(
      { code: "unavailable", message: "Accounts are not set up on this server." },
      { status: 503 },
    );
  }
  api ??= createWorkflowsApi(auth);
  return api(request);
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
