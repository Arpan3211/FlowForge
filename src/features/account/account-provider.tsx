"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AccountRepository } from "@/data/account/account-repository";
import { Outbox } from "@/data/account/outbox";
import { HttpWorkflowRepository } from "@/data/http/http-repository";
import { RepositoryProvider } from "@/data/repository-provider";
import { forgetClipboard } from "@/features/editor/store";
import { forgetRawRuns } from "@/features/run/use-run";
import { RESUME_EVENT } from "@/lib/resume";
import { authClient } from "./auth-client";
import { nextBinding, type Binding } from "./binding";
import { SignInForm } from "./sign-in-form";

interface Account {
  binding: Binding;
  /** False when signing out did not work. */
  signOut(): Promise<boolean>;
}

export const AccountContext = createContext<Account | null>(null);

export function useAccount(): Account {
  const account = useContext(AccountContext);
  if (!account) throw new Error("AccountProvider is missing");
  return account;
}

const CHANNEL = "flowforge-account";

export function AccountProvider({ children }: { children: ReactNode }) {
  const { data, error, isPending, refetch } = authClient.useSession();
  const [binding, setBinding] = useState<Binding | null>(null);
  const [left, setLeft] = useState<string | null>(null);
  const router = useRouter();

  const user = data?.user ?? null;
  // A sign-out is over once the session agrees.
  if (left && !user && !isPending) setLeft(null);
  const next = nextBinding(binding, { pending: isPending, user, error }, left);
  if (next !== binding) setBinding(next);

  const userId = binding?.kind === "user" ? binding.id : null;
  const expired = binding?.kind === "user" && binding.expired;

  /** Where a refused request says that the session needs checking. */
  const [refusals] = useState(() => new EventTarget());
  useEffect(() => {
    const check = () => void refetch();
    refusals.addEventListener("refused", check);
    return () => refusals.removeEventListener("refused", check);
  }, [refusals, refetch]);

  const [outbox] = useState(() => new Outbox());
  const account = useMemo(() => {
    if (!userId) return undefined;
    const server = new HttpWorkflowRepository({
      userId,
      onSignedOut: () => refusals.dispatchEvent(new Event("refused")),
    });
    return new AccountRepository(userId, server, outbox);
  }, [userId, outbox, refusals]);

  /**
   * A change of account: nothing of the old one stays on screen or in memory,
   * and an open workflow belongs to the storage being left.
   */
  const previous = useRef<string | null | undefined>(undefined);
  const bound = binding !== null;
  useEffect(() => {
    if (!bound) return;
    const before = previous.current;
    previous.current = userId;
    if (before === undefined || before === userId) return;
    if (before) {
      forgetClipboard();
      forgetRawRuns();
    }
    if (before || window.location.pathname.startsWith("/workflows/")) router.replace("/");
  }, [bound, userId, router]);

  const wasExpired = useRef(false);
  useEffect(() => {
    if (wasExpired.current && !expired && userId) window.dispatchEvent(new Event(RESUME_EVENT));
    wasExpired.current = expired;
  }, [expired, userId]);

  const leave = useCallback((id: string) => {
    setLeft(id);
    setBinding({ kind: "guest", unchecked: false });
    void refetch();
  }, [refetch]);

  // Signing out in one tab takes this account off every other tab.
  useEffect(() => {
    if (!userId || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<{ signedOut?: string }>) => {
      if (event.data.signedOut !== userId) return;
      leave(userId);
      toast.info("You signed out in another tab");
    };
    return () => channel.close();
  }, [userId, leave]);

  const signOut = useCallback(async () => {
    const { error: failed } = await authClient.signOut();
    if (failed) return false;
    if (userId) {
      const channel = new BroadcastChannel(CHANNEL);
      channel.postMessage({ signedOut: userId });
      channel.close();
      leave(userId);
    }
    return true;
  }, [userId, leave]);

  const value = useMemo(
    () => (binding ? { binding, signOut } : null),
    [binding, signOut],
  );

  if (!value) {
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        Loading FlowForge…
      </p>
    );
  }
  return (
    <AccountContext value={value}>
      {/* Keyed by account, so no screen carries over from one to another. */}
      <RepositoryProvider key={userId ?? "guest"} account={account}>
        {children}
      </RepositoryProvider>
      {value.binding.kind === "user" && value.binding.expired && (
        <SessionEnded email={value.binding.email} />
      )}
    </AccountContext>
  );
}

/** Asks to sign in again over the current screen, which stays as it is. */
function SessionEnded({ email }: { email: string }) {
  const [open, setOpen] = useState(true);
  // The account page has its own form.
  const onAccountPage = usePathname() === "/account";
  if (onAccountPage) return null;
  return (
    <>
      <div
        role="alert"
        className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-3 border-t bg-background px-3 py-2 text-sm"
      >
        <p>Your session ended. Changes are kept in this browser until you sign in.</p>
        <Button size="sm" onClick={() => setOpen(true)}>
          Sign in
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sign in again</DialogTitle>
            <DialogDescription>
              Your session ended. What is on screen stays, and is sent once you sign in.
            </DialogDescription>
          </DialogHeader>
          <SignInForm email={email} onSignedIn={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
