"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useLocalRepository } from "@/data/repository-provider";

export function ClearLocalData({ onCleared }: { onCleared: () => void }) {
  const repository = useLocalRepository();
  const [open, setOpen] = useState(false);

  const clear = async () => {
    try {
      await repository.clear();
      toast.success("Local data cleared");
    } catch {
      toast.error("Could not clear the data in this browser.");
    }
    onCleared();
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button variant="link" size="sm" className="h-auto p-0">
          Clear local data
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Clear all local data?</AlertDialogTitle>
          <AlertDialogDescription>
            This deletes every workflow, published version and run saved in this browser. It cannot
            be undone, so export anything you want to keep first.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => void clear()}>
            Delete everything
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
