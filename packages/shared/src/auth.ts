import type { SetupStep } from "./setup.ts";

export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;

// The web app passes requests on to the API. It sends the visitor's address
// with them, and a secret that proves the address came from the web app.
export const CLIENT_IP_HEADER = "x-client-ip";
export const WEB_SECRET_HEADER = "x-web-secret";

// What the API tells the web app about the person who is signed in.
export interface User {
  email: string;
  setupStep: SetupStep;
}
