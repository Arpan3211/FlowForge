"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { RepositoryProvider } from "@/data/repository-provider";
import { InterruptedRuns } from "@/features/run/interrupted-runs";

export function Providers({ children }: { children: ReactNode }) {
  return (
    // Follows the operating system's light or dark setting.
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <RepositoryProvider>
        {children}
        <InterruptedRuns />
        <Toaster />
      </RepositoryProvider>
    </ThemeProvider>
  );
}
