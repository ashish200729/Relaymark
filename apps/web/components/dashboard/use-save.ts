"use client";

import { useRef, useState } from "react";
import type { ButtonState } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { explainFailure, type RequestFailure } from "@/lib/send-request";

type Save = () => Promise<RequestFailure | undefined>;

// For a form with a button. The failure is shown until the next try.
export function useSubmit() {
  const [state, setState] = useState<ButtonState>("idle");
  const [failure, setFailure] = useState<RequestFailure & { number: number }>();

  async function submit(save: Save): Promise<boolean> {
    if (state === "busy") return false;
    setState("busy");
    const problem = await save();
    setFailure((last) => problem && { ...problem, number: (last?.number ?? 0) + 1 });
    setState(problem ? "idle" : "done");
    return !problem;
  }

  return { state, failure, submit, reset: () => setState("idle") };
}

// For a control without a button, such as a switch. It shows the new value at
// once, and goes back to the saved one, saying why, when saving fails.
export function useInstantSave<Value>(saved: Value, save: (value: Value) => Promise<RequestFailure | undefined>) {
  const showToast = useToast();
  const [target, setTarget] = useState<{ value: Value }>();
  const turns = useRef(0);

  async function change(value: Value) {
    turns.current += 1;
    const turn = turns.current;
    setTarget({ value });
    const failure = await save(value);
    // A later change is still on its way.
    if (turn === turns.current) setTarget(undefined);
    if (!failure) return;
    const { title, advice } = explainFailure(failure);
    showToast({ title, description: advice, isProblem: true });
  }

  return [target ? target.value : saved, change] as const;
}
