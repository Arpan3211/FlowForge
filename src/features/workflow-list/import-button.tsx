"use client";

import { Upload } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";

export function ImportButton({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <Button variant="outline" onClick={() => input.current?.click()}>
        <Upload /> Import
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        aria-label="Workflow file to import"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Reset so choosing the same file again fires another change.
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}
