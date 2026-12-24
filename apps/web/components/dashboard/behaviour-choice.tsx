"use client";

import type { Destination, TestAppBehaviour } from "@relaymark/shared";
import { Segmented } from "@/components/ui/segmented";
import { useInstantSave } from "./use-save";
import { useWorkspace } from "./workspace/workspace";

const options: { value: TestAppBehaviour; label: string; note: string }[] = [
  { value: "works", label: "Works", note: "Answers 200 to every event." },
  { value: "slow", label: "Slow", note: "Answers after 15 seconds. Relaymark waits 10." },
  { value: "fails", label: "Fails", note: "Answers 500 to every event." },
  { value: "offline", label: "Offline", note: "Cuts the connection without an answer." },
];

// How a test app answers. It is saved at once, and counts from the next request.
export function BehaviourChoice({ destination }: { destination: Destination }) {
  const { change } = useWorkspace();
  const { id, name } = destination;
  const [value, setValue] = useInstantSave(
    destination.behaviour,
    async (behaviour) => (await change("PATCH", `/api/destinations/${id}`, { behaviour })).failure,
  );
  return (
    <>
      <Segmented isWide label={`How ${name} answers`} onChange={setValue} options={options} value={value} />
      <p className="mt-1.5 text-xs/5 text-muted-foreground">{options.find((option) => option.value === value)?.note}</p>
    </>
  );
}
