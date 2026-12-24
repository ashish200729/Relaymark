import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { explainFailure, type RequestFailure } from "@/lib/send-request";

interface RetryProps {
  failure: RequestFailure;
  onRetry: () => void;
  size?: "sm";
}

// The way out of a failure. Trying again does not help someone who is signed out.
export function RetryButton({ failure, onRetry, size }: RetryProps) {
  return failure.code === "not-signed-in" ? (
    <ButtonLink href="/sign-in" size={size}>
      Sign in
    </ButtonLink>
  ) : (
    <Button onClick={onRetry} size={size}>
      Try again
    </Button>
  );
}

// In place of something that could not be read.
export function LoadFailure({ failure, onRetry }: { failure: RequestFailure; onRetry: () => void }) {
  const { title, advice } = explainFailure(failure);
  return (
    <div role="alert">
      <EmptyState action={<RetryButton failure={failure} onRetry={onRetry} />} title={title}>
        {advice}
      </EmptyState>
    </div>
  );
}
