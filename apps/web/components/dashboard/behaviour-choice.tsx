"use client";

import type { Destination, TestAppBehaviour } from "@relaymark/shared";
import { Segmented } from "@/components/ui/segmented";
import { useInstantSave } from "./use-save";
import { useSamples } from "./workspace/samples";
import { useWorkspace } from "./workspace/workspace";

const options: { value: TestAppBehaviour; label: string; note: string }[] = [
  { value: "works", label: "Works", note: "Accepts every event at once." },
  { value: "slow", label: "Slow", note: "Takes 7 seconds to answer." },
  { value: "fails", label: "Fails", note: "Answers 500 to every event." },
  { value: "offline", label: "Offline", note: "Refuses to connect." },
];

// How a destination answers. For the test app this is saved. Any other one only
// pretends to in the playground, because we cannot tell a real app what to do.
export function BehaviourChoice({ destination }: { destination: Destination }) {
  const { change } = useWorkspace();
  const { behaviours, setBehaviour } = useSamples();
  const { id, name, url } = destination;
  const [value, setValue] = useInstantSave(behaviours[id] ?? "works", async (behaviour) => {
    if (url !== null) return void setBehaviour(id, behaviour);
    return (await change("PATCH", `/api/destinations/${id}`, { behaviour })).failure;
  });
  return (
    <>
      <Segmented isWide label={`How ${name} answers`} onChange={setValue} options={options} value={value} />
      <p className="mt-1.5 text-xs/5 text-muted-foreground">{options.find((option) => option.value === value)?.note}</p>
    </>
  );
}
