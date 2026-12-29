"use client";

import { User } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAccount } from "./account-provider";
import { authClient } from "./auth-client";

/** Nothing when the server has no accounts. */
export function AccountLink() {
  const { binding } = useAccount();
  const { error } = authClient.useSession();
  if (error?.status === 503) return null;
  return (
    <Button asChild variant="ghost">
      <Link href="/account">
        <User /> {binding.kind === "user" ? "Account" : "Sign in"}
      </Link>
    </Button>
  );
}
