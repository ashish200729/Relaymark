"use client";

import type { Replay, ReplayPreview, ReplaySelection } from "@relaymark/shared";
import { usePathname } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { barPlace, RecoveryBar } from "@/components/events/recovery-bar";
import { useToast } from "@/components/ui/toast";
import { explainFailure, readData, sendRequest, type RequestFailure } from "@/lib/send-request";
import { LIVE_MS, useWhileVisible } from "@/lib/use-live";
import { ResendDialog, type Question } from "./resend-dialog";

const FOLLOW_MS = 1_000;
// Good news needs no one to put it away.
const GOOD_NEWS_MS = 6_000;

interface Replays {
  // The last one someone started, until they put it away.
  replay?: Replay;
  dismiss: () => void;
  // Asks first when it is more than one. Says whether it was sent.
  resend: (selection: ReplaySelection) => Promise<boolean>;
}

const ReplayContext = createContext<Replays | null>(null);

export function useReplays(): Replays {
  const replays = use(ReplayContext);
  if (!replays) throw new Error("useReplays needs a ReplayProvider above it");
  return replays;
}

const isOver = ({ waiting, retrying }: Replay) => waiting + retrying === 0;

// Lives above the pages, so someone can start a replay on one page and see how it
// goes on another. After a reload, it finds the one that is still busy.
export function ReplayProvider({ children }: { children: ReactNode }) {
  const showToast = useToast();
  const [replay, setReplay] = useState<Replay>();
  const [question, setQuestion] = useState<Question>();

  useEffect(() => {
    const stop = new AbortController();
    void readData<{ replay: Replay | null }>("/api/replays/latest", stop.signal).then((result) => {
      const latest = result.failure ? null : result.data.replay;
      if (!stop.signal.aborted && latest?.waiting) setReplay((current) => current ?? latest);
    });
    return () => stop.abort();
  }, []);

  useWhileVisible(
    async (signal) => {
      if (!replay) return "done";
      const result = await readData<Replay>(`/api/replays/${replay.id}`, signal);
      if (signal.aborted || result.failure) return;
      setReplay((current) => (current?.id === result.data.id ? result.data : current));
      if (isOver(result.data)) return "done";
    },
    replay?.waiting ? FOLLOW_MS : LIVE_MS,
    replay?.id,
  );

  const arrivedId = replay && replay.delivered === replay.total ? replay.id : undefined;
  useEffect(() => {
    if (!arrivedId) return;
    const timer = setTimeout(() => setReplay((current) => (current?.id === arrivedId ? undefined : current)), GOOD_NEWS_MS);
    return () => clearTimeout(timer);
  }, [arrivedId]);

  const send = useCallback(async (selection: ReplaySelection): Promise<RequestFailure | undefined> => {
    const result = await sendRequest<Replay>("POST", "/api/replays", { selection });
    if (result.failure) return result.failure;
    setReplay(result.data);
  }, []);

  const resend = useCallback(
    async (selection: ReplaySelection): Promise<boolean> => {
      const explain = (failure: RequestFailure) => {
        const { title, advice } = explainFailure(failure);
        showToast({ title, description: advice, isProblem: failure.code !== "nothing-to-send" });
        return false;
      };
      const sendNow = async () => {
        const failure = await send(selection);
        return failure ? explain(failure) : true;
      };
      if ("deliveryIds" in selection && selection.deliveryIds.length === 1) return sendNow();

      const result = await sendRequest<ReplayPreview>("POST", "/api/replays/preview", { selection });
      if (result.failure) return explain(result.failure);
      const { deliveries, disabled } = result.data;
      if (deliveries + disabled === 0) return explain({ code: "nothing-to-send" });
      if (deliveries === 1 && disabled === 0) return sendNow();
      return new Promise((resolve) => setQuestion({ selection, preview: result.data, onAnswer: resolve }));
    },
    [send, showToast],
  );

  const replays = useMemo(() => ({ replay, resend, dismiss: () => setReplay(undefined) }), [replay, resend]);
  return (
    <ReplayContext value={replays}>
      {children}
      <ResendDialog
        onClose={(isSent) => {
          question?.onAnswer(isSent);
          setQuestion(undefined);
        }}
        onSend={async (selection) => {
          const failure = await send(selection);
          // Someone or something was faster. There is nothing left to confirm.
          if (failure?.code !== "nothing-to-send") return failure;
          const { title, advice } = explainFailure(failure);
          showToast({ title, description: advice });
        }}
        question={question}
      />
    </ReplayContext>
  );
}

// How far the last replay is, on every page but the list of events: that one has
// the same bar for what is selected.
export function ReplayBar() {
  const { replay, dismiss } = useReplays();
  if (usePathname() === "/dashboard/events") return null;
  return (
    <div className={barPlace}>
      <RecoveryBar onDismiss={dismiss} replay={replay} />
    </div>
  );
}
