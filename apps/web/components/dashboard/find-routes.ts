import type { Destination } from "@relaymark/shared";
import type { DashboardSource } from "./workspace/types";

// Where events of a source go right now: a disabled destination gets nothing.
export const getDestinationsFor = ({ destinationIds }: DashboardSource, destinations: Destination[]) =>
  destinations.filter(({ id, isEnabled }) => isEnabled && destinationIds.includes(id));

// The test apps that the playground sends to. Its sources go nowhere else.
export const getPlaygroundApps = (sources: DashboardSource[], destinations: Destination[]) =>
  destinations.filter(({ id }) => sources.some(({ isSimulated, destinationIds }) => isSimulated && destinationIds.includes(id)));

// The sources whose events arrive somewhere right now.
export const getSending = (sources: DashboardSource[], destinations: Destination[]) =>
  sources.filter((source) => source.isEnabled && getDestinationsFor(source, destinations).length > 0);
