"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto grid max-w-md justify-items-center gap-3 px-4 py-20 text-center">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">
        Your saved workflows are not affected. Try again, or reload the page.
      </p>
      <Button onClick={() => retry()}>Try again</Button>
    </main>
  );
}
