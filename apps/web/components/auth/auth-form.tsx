"use client";

import { PASSWORD_MIN_LENGTH } from "@relaymark/shared";
import Link from "next/link";
import { useState, type ChangeEvent, type FocusEvent, type SubmitEvent } from "react";
import { Button, type ButtonState } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input, PasswordInput } from "@/components/ui/field";
import { Reveal } from "@/components/ui/reveal";
import { explainFailure, sendRequest, type RequestFailure } from "@/lib/send-request";
import { checkEmail, checkPassword, type AuthMode } from "./check-credentials";

const copy = {
  "sign-in": {
    action: "Sign in",
    busy: "Signing in…",
    done: "Signed in",
    passwordAutoComplete: "current-password",
    passwordHint: undefined,
  },
  "sign-up": {
    action: "Create account",
    busy: "Creating account…",
    done: "Account created",
    passwordAutoComplete: "new-password",
    passwordHint: `At least ${PASSWORD_MIN_LENGTH} characters. A few unrelated words are easy to remember.`,
  },
};

const link = "rounded-sm font-medium text-foreground underline decoration-control underline-offset-4 hover:decoration-foreground";

function FailureAlert({ failure }: { failure: RequestFailure }) {
  switch (failure.code) {
    case "wrong-credentials":
      return (
        <Alert title="That email or password is incorrect" tone="attention">
          Check both and try again.
        </Alert>
      );
    case "email-taken":
      return (
        <Alert title="This email already has an account" tone="attention">
          <Link className={link} href="/sign-in">
            Sign in instead
          </Link>
        </Alert>
      );
    default: {
      const { title, advice } = explainFailure(failure);
      return (
        <Alert title={title} tone="attention">
          {advice}
        </Alert>
      );
    }
  }
}

export function AuthForm({ mode }: { mode: AuthMode }) {
  const { action, busy, done, passwordAutoComplete, passwordHint } = copy[mode];
  const [state, setState] = useState<ButtonState>("idle");
  const [emailError, setEmailError] = useState<string>();
  const [passwordError, setPasswordError] = useState<string>();
  const [failure, setFailure] = useState<RequestFailure>();
  const [tries, setTries] = useState(0);

  // A field is checked when someone leaves it, and after that on every key, so
  // the message goes away the moment it is fixed.
  function recheckEmail({ target, type }: FocusEvent<HTMLInputElement> | ChangeEvent<HTMLInputElement>) {
    if (type === "blur" ? target.value : emailError) setEmailError(checkEmail(target.value.trim()));
  }

  function recheckPassword({ target, type }: FocusEvent<HTMLInputElement> | ChangeEvent<HTMLInputElement>) {
    if (type === "blur" ? target.value : passwordError) setPasswordError(checkPassword(target.value, mode));
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "idle") return;

    const form = event.currentTarget;
    const focus = (name: string) => form.querySelector<HTMLInputElement>(`[name=${name}]`)?.focus();
    const data = new FormData(form);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));

    const wrongEmail = checkEmail(email);
    const wrongPassword = checkPassword(password, mode);
    setEmailError(wrongEmail);
    setPasswordError(wrongPassword);
    if (wrongEmail || wrongPassword) {
      setFailure(undefined);
      return focus(wrongEmail ? "email" : "password");
    }

    // The last message stays until there is an answer, so the form holds still.
    setState("busy");
    const refused = await sendRequest(`/api/auth/${mode}/email`, { email, password });
    if (!refused) {
      setState("done");
      // A full page load, so nothing from before signing in is left in memory.
      window.location.replace("/dashboard");
      return;
    }

    setState("idle");
    setTries(tries + 1);
    const isLeaked = refused.code === "leaked-password";
    setFailure(isLeaked ? undefined : refused);
    if (isLeaked) {
      setPasswordError("This password has appeared in a data breach. Choose another.");
    }
    focus(refused.code === "email-taken" ? "email" : "password");
  }

  // "post" matters only if the form is sent before this script has loaded: it
  // keeps the password out of the address bar.
  return (
    <form method="post" noValidate onSubmit={handleSubmit}>
      <Reveal>
        {failure && (
          <div className="pb-6 transition-opacity delay-120 duration-300 ease-out starting:opacity-0">
            {/* A new key for each try, so screen readers announce a repeated message. */}
            <FailureAlert failure={failure} key={tries} />
          </div>
        )}
      </Reveal>
      <div className="flex flex-col gap-5">
        <Field error={emailError} label="Email">
          <Input
            autoCapitalize="none"
            autoComplete="email"
            className="h-11!"
            inputMode="email"
            name="email"
            onBlur={recheckEmail}
            onChange={recheckEmail}
            required
            spellCheck={false}
            type="email"
          />
        </Field>
        <Field error={passwordError} hint={passwordHint} label="Password">
          <PasswordInput
            autoComplete={passwordAutoComplete}
            className="h-11!"
            name="password"
            onBlur={recheckPassword}
            onChange={recheckPassword}
            required
          />
        </Field>
        <Button busyLabel={busy} className="mt-1 w-full" doneLabel={done} size="lg" state={state} type="submit" variant="primary">
          {action}
        </Button>
      </div>
    </form>
  );
}
