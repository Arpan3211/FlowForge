"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { ListMessage } from "@/components/list-message";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useRepository } from "@/data/repository-provider";
import { useAccount } from "./account-provider";
import { authClient } from "./auth-client";
import { SignInForm } from "./sign-in-form";

function SignedIn({ email }: { email: string }) {
  const { signOut } = useAccount();
  const account = useRepository().account;
  /** Unsent changes found when asked to sign out. */
  const [unsent, setUnsent] = useState(0);

  const leave = async () => {
    if (!(await signOut())) toast.error("Could not sign out. You are still signed in.");
  };
  const ask = async () => {
    const count = (await account?.countUnsent().catch(() => 0)) ?? 0;
    if (count > 0) setUnsent(count);
    else await leave();
  };
  const discardAndLeave = async () => {
    await account?.discardAllUnsent();
    await leave();
  };

  return (
    <div className="grid justify-items-start gap-3">
      <p>
        Signed in as <strong>{email}</strong>
      </p>
      <Button variant="outline" onClick={() => void ask()}>
        Sign out
      </Button>
      <AlertDialog open={unsent > 0} onOpenChange={(open) => !open && setUnsent(0)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out with unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {unsent === 1 ? "1 change has" : `${unsent} changes have`} not reached your account.
              Kept ones stay in this browser, are shown to no one else, and are sent when you sign in
              again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void discardAndLeave()}>
              Delete them and sign out
            </AlertDialogAction>
            <AlertDialogAction onClick={() => void leave()}>Keep them and sign out</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Content() {
  const { binding } = useAccount();
  const { error, refetch } = authClient.useSession();

  if (error?.status === 503) {
    return (
      <ListMessage
        title="Accounts are not set up"
        description="This server has no database. Everything stays in this browser."
      />
    );
  }
  if (binding.kind === "user" && !binding.expired) return <SignedIn email={binding.email} />;
  if (error) {
    return (
      <ListMessage title="The server could not be reached" description="Your local work is safe.">
        <Button variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
      </ListMessage>
    );
  }
  return <SignInForm email={binding.kind === "user" ? binding.email : undefined} />;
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
        Signed in, your workflows are saved to your account. As a guest they stay in this browser.
        Runs are simulated either way.
      </p>
      <Content />
    </main>
  );
}
