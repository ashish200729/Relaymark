"use client";

import { Switch } from "@/components/ui/checkbox";
import { panel } from "./intro";
import { useInstantSave } from "./use-save";
import { useWorkspace } from "./workspace/workspace";

export interface Connection {
  sourceId: string;
  destinationId: string;
  isConnected: boolean;
  // The other end, as seen from the page it is on.
  name: string;
  detail: string;
}

function ConnectionSwitch({ sourceId, destinationId, isConnected, name, detail }: Connection) {
  const { change } = useWorkspace();
  const [checked, setChecked] = useInstantSave(isConnected, async (next) => {
    const { failure } = await change("PUT", `/api/sources/${sourceId}/destinations/${destinationId}`, { isConnected: next });
    return failure;
  });
  return (
    <li className="border-t px-4 py-3 first:border-t-0 [&_label>span:first-child]:min-w-0 [&_label>span>span]:truncate">
      <Switch checked={checked} description={detail} label={name} onChange={setChecked} />
    </li>
  );
}

// Which sources go to which destinations, one switch for each pair.
export function ConnectionSwitches({ label, connections }: { label: string; connections: Connection[] }) {
  return (
    <ul aria-label={label} className={panel}>
      {connections.map((connection) => (
        <ConnectionSwitch key={`${connection.sourceId} ${connection.destinationId}`} {...connection} />
      ))}
    </ul>
  );
}
