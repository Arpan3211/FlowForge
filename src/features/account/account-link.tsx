"use client";

import { User } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { authClient } from "./auth-client";

/** Nothing when the server has no accounts. */
export function AccountLink() {
  const { data, error, isPending } = authClient.useSession();
  if (isPending || error?.status === 503) return null;
  return (
    <Button asChild variant="ghost">
      <Link href="/account">
        <User /> {data ? "Account" : "Sign in"}
      </Link>
    </Button>
  );
}
