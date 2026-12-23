// Relaymark does not receive webhooks yet. This stands in for the first event
// from a source during setup, and the page says it is a sample. When receiving
// is built, replace the call to it and delete this file.
export const receiveSampleEvent = (): Promise<{ receivedAt: Date }> => Promise.resolve({ receivedAt: new Date() });
