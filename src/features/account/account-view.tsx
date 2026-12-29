"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { ListMessage } from "@/components/list-message";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "./auth-client";
import { SignInForm } from "./sign-in-form";

function Content() {
  const { data, error, isPending, refetch } = authClient.useSession();

  if (isPending) {
    return (
      <div role="status" aria-label="Loading account">
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (error?.status === 503) {
    return (
      <ListMessage
        title="Accounts are not set up"
        description="This server has no database. Everything stays in this browser."
      />
    );
  }
  if (error) {
    return (
      <ListMessage title="The server could not be reached" description="Your local work is safe.">
        <Button variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
      </ListMessage>
    );
  }
  if (!data) return <SignInForm />;

  const signOut = async () => {
    const { error: failed } = await authClient.signOut();
    if (failed) toast.error("Could not sign out. You are still signed in.");
  };
  return (
    <div className="grid justify-items-start gap-3">
      <p>
        Signed in as <strong>{data.user.email}</strong>
      </p>
      <Button variant="outline" onClick={() => void signOut()}>
        Sign out
      </Button>
    </div>
  );
}

export function AccountView() {
  return (
    <main className="mx-auto grid w-full max-w-sm content-start gap-6 px-4 py-10">
      <Button asChild variant="ghost" className="justify-self-start">
        <Link href="/">
          <ArrowLeft /> All workflows
        </Link>
      </Button>
      <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
      <p className="text-sm text-muted-foreground">
        Accounts are new: nothing is saved to the server yet. Your workflows stay in this browser,
        signed in or not.
      </p>
      <Content />
    </main>
  );
}
