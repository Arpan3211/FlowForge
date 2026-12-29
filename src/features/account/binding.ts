/**
 * Which account a tab is working in. Once a tab is bound to a user it stays so
 * until someone else signs in or that user signs out: an expired session keeps
 * the screen and asks again.
 */
export type Binding =
  | { kind: "guest"; /** The server could not say who is here. */ unchecked: boolean }
  | { kind: "user"; id: string; email: string; expired: boolean };

export interface SessionReport {
  pending: boolean;
  user: { id: string; email: string } | null;
  error: { status?: number | undefined } | null;
}

const GUEST: Binding = { kind: "guest", unchecked: false };
const UNCHECKED: Binding = { kind: "guest", unchecked: true };

/**
 * The next binding, the same object when nothing changes. `left` is a user who
 * signed out, and whom a cached session must not bring back.
 */
export function nextBinding(
  bound: Binding | null,
  session: SessionReport,
  left: string | null,
): Binding | null {
  const user = session.user && session.user.id !== left ? session.user : null;
  if (user) {
    const same = bound?.kind === "user" && bound.id === user.id;
    if (same && !bound.expired && !session.error) return bound;
    if (same && session.error) return bound;
    return { kind: "user", id: user.id, email: user.email, expired: false };
  }
  if (session.pending) return bound;
  if (session.error) {
    // 503: this server has no accounts.
    if (session.error.status === 503) return GUEST;
    return bound ?? UNCHECKED;
  }
  if (session.user) return bound ?? GUEST;
  if (bound?.kind !== "user") return GUEST;
  return bound.expired ? bound : { ...bound, expired: true };
}
