import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto grid max-w-md justify-items-center gap-3 px-4 py-20 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <Button asChild>
        <Link href="/">All workflows</Link>
      </Button>
    </main>
  );
}
