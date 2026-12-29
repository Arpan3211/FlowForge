"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { AccountProvider } from "@/features/account/account-provider";
import { InterruptedRuns } from "@/features/run/interrupted-runs";

export function Providers({ children }: { children: ReactNode }) {
  return (
    // Follows the operating system's light or dark setting.
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <AccountProvider>
        {children}
        <InterruptedRuns />
      </AccountProvider>
      <Toaster />
    </ThemeProvider>
  );
}
