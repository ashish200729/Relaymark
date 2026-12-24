import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { explainFailure, type RequestFailure } from "@/lib/send-request";

// In place of something that could not be read.
export function LoadFailure({ failure, onRetry }: { failure: RequestFailure; onRetry: () => void }) {
  const { title, advice } = explainFailure(failure);
  return (
    <div role="alert">
      <EmptyState action={<Button onClick={onRetry}>Try again</Button>} title={title}>
        {advice}
      </EmptyState>
    </div>
  );
}
