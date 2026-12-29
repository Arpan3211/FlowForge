"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "./auth-client";

interface Props {
  email?: string | undefined;
  /** Stays on the current screen instead of going home. */
  onSignedIn?: () => void;
}

export function SignInForm({ email: known, onSignedIn }: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    setBusy(true);
    setError(null);
    try {
      const { error: refused } = creating
        ? // The name is required by Better Auth; FlowForge does not use it.
          await authClient.signUp.email({ email, password, name: email })
        : await authClient.signIn.email({ email, password });
      if (refused) {
        setError(
          refused.status === 429
            ? "Too many attempts. Try again later."
            : (refused.message ?? "That did not work."),
        );
      } else {
        toast.success(`Signed in as ${email}`);
        // Replaced, so that Back does not return to the form.
        if (onSignedIn) onSignedIn();
        else router.replace("/");
      }
    } catch {
      setError("The server could not be reached.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-4">
      <h2 className="font-medium">{creating ? "Create an account" : "Sign in"}</h2>
      <div className="grid gap-1">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" defaultValue={known} required />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          required
          minLength={creating ? 12 : undefined}
          maxLength={128}
          aria-describedby={creating ? "password-help" : undefined}
        />
        {creating && (
          <p id="password-help" className="text-xs text-muted-foreground">
            At least 12 characters. There is no password reset yet, so keep it safe.
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {creating ? "Create account" : "Sign in"}
      </Button>
      <Button
        type="button"
        variant="link"
        onClick={() => {
          setCreating(!creating);
          setError(null);
        }}
      >
        {creating ? "I already have an account" : "Create an account"}
      </Button>
    </form>
  );
}
