import { describe, expect, it } from "vitest";
import { nextBinding, type Binding, type SessionReport } from "./binding";

const ada = { id: "a", email: "ada@example.com" };
const bob = { id: "b", email: "bob@example.com" };
const report = (patch: Partial<SessionReport> = {}): SessionReport => ({
  pending: false,
  user: null,
  error: null,
  ...patch,
});
const asAda: Binding = { kind: "user", ...ada, expired: false };

describe("nextBinding", () => {
  it("waits for the first answer, then binds a user or a guest", () => {
    expect(nextBinding(null, report({ pending: true }), null)).toBeNull();
    expect(nextBinding(null, report(), null)).toEqual({ kind: "guest", unchecked: false });
    expect(nextBinding(null, report({ user: ada }), null)).toEqual(asAda);
    expect(nextBinding(asAda, report({ user: ada }), null)).toBe(asAda);
  });

  it("keeps the account when the session ends, and restores it", () => {
    const expired = nextBinding(asAda, report(), null)!;
    expect(expired).toEqual({ ...asAda, expired: true });
    expect(nextBinding(expired, report(), null)).toBe(expired);
    expect(nextBinding(expired, report({ user: ada }), null)).toEqual(asAda);
  });

  it("switches when someone else signs in", () => {
    expect(nextBinding(asAda, report({ user: bob }), null)).toMatchObject({ id: "b" });
    const expired = { ...asAda, expired: true };
    expect(nextBinding(expired, report({ user: bob }), null)).toMatchObject({ id: "b" });
  });

  it("changes nothing when the server cannot be asked", () => {
    const offline = report({ error: {} });
    expect(nextBinding(asAda, offline, null)).toBe(asAda);
    expect(nextBinding(asAda, report({ user: ada, error: {} }), null)).toBe(asAda);
    expect(nextBinding(null, offline, null)).toEqual({ kind: "guest", unchecked: true });
    expect(nextBinding(null, report({ error: { status: 503 } }), null)).toEqual({
      kind: "guest",
      unchecked: false,
    });
  });

  it("does not bring back a user who signed out, from a cached session", () => {
    const guest: Binding = { kind: "guest", unchecked: false };
    expect(nextBinding(guest, report({ user: ada }), "a")).toBe(guest);
    expect(nextBinding(guest, report({ user: bob }), "a")).toMatchObject({ id: "b" });
  });
});
