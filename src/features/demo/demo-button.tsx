"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRepository } from "@/data/repository-provider";
import { loadDemo } from "./load-demo";

export function DemoButton() {
  const repository = useRepository();
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { id, name } = await loadDemo(repository);
      toast.success(`Added “${name}”`, {
        description: "Open Runs to see both branches, a failure and a retry. All simulated.",
      });
      router.push(`/workflows/${id}`);
    } catch {
      setLoading(false);
      toast.error("Could not load the demo");
    }
  };

  return (
    <Button variant="outline" disabled={loading} onClick={() => void load()}>
      <Sparkles /> {loading ? "Loading demo…" : "Try the demo"}
    </Button>
  );
}
