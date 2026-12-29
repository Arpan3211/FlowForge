import { getAuth } from "@/server/auth";

async function handle(request: Request): Promise<Response> {
  const auth = getAuth();
  if (!auth) {
    return Response.json({ message: "Accounts are not set up on this server." }, { status: 503 });
  }
  return auth.handle(request);
}

export { handle as GET, handle as POST };
