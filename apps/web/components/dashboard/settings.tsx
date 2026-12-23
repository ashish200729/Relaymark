"use client";

import { checkName, type Setup } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode, type SubmitEvent } from "react";
import { useSignOut } from "@/components/auth/use-sign-out";
import { Button, type ButtonState } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { explainFailure, sendRequest } from "@/lib/send-request";
import { getTheme, setTheme, subscribeToTheme } from "@/lib/theme";
import { Intro } from "./intro";
import { useWorkspace } from "./workspace/workspace";

const themes = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-4 border-t py-7 md:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] md:gap-10">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        <p className="mt-0.5 text-ui text-pretty text-muted-foreground">{note}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function ProjectName({ saved }: { saved: string }) {
  const router = useRouter();
  const showToast = useToast();
  const [name, setName] = useState(saved);
  const [error, setError] = useState<string>();
  const [state, setState] = useState<ButtonState>("idle");
  const typed = name.trim();

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "busy") return;
    const problem = checkName(typed);
    setError(problem);
    if (problem) return event.currentTarget.querySelector("input")?.focus();

    setState("busy");
    const { failure } = await sendRequest<Setup>("PUT", "/api/setup/project", { name: typed });
    setState(failure ? "idle" : "done");
    if (failure) {
      const { title, advice } = explainFailure(failure);
      return showToast({ title, description: advice });
    }
    // The sidebar shows the name too.
    router.refresh();
  }

  return (
    <form noValidate onSubmit={handleSubmit}>
      <Field error={error} label="Name">
        <div className="flex gap-2">
          <Input
            autoComplete="off"
            onChange={({ target }) => {
              setName(target.value);
              setState("idle");
              if (error) setError(checkName(target.value.trim()));
            }}
            value={name}
          />
          <Button busyLabel="Saving…" doneLabel="Saved" size="field" state={state} type="submit">
            Save
          </Button>
        </div>
      </Field>
    </form>
  );
}

export function Settings() {
  const { email, projectName } = useWorkspace();
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "light" as const);
  const signOut = useSignOut();

  return (
    <div>
      <div className="mb-9">
        <Intro title="Settings" />
      </div>
      <Section note="The name you see at the top of the sidebar." title="Project">
        <ProjectName saved={projectName} />
      </Section>
      <Section note="Kept in this browser only." title="Theme">
        <Segmented label="Theme" onChange={setTheme} options={themes} value={theme} />
      </Section>
      <Section note="You sign in with this email." title="Account">
        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0 truncate text-sm">{email}</p>
          <Button icon="signOut" onClick={signOut}>
            Sign out
          </Button>
        </div>
      </Section>
    </div>
  );
}
