import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { isPublicAddress } from "../src/lib/public-address.ts";
import { createSendEvent } from "../src/services/send-event.ts";

async function startServer(context: TestContext, answer: RequestListener): Promise<string> {
  const server = createServer(answer).listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/webhooks`;
}

const send = createSendEvent({ isAllowed: () => true, timeoutMs: 200 });
const sendSafely = createSendEvent({ timeoutMs: 200 });

test("an event is sent as JSON, and the answer comes back", async (context) => {
  let received = "";
  const url = await startServer(context, (request, response) => {
    request.on("data", (chunk) => (received += String(chunk)));
    request.on("end", () => response.writeHead(201).end("sav\0ed ✓"));
  });
  const { result } = await send(url, { type: "relaymark.test" });
  assert.deepEqual(result, { kind: "response", status: 201, body: "saved ✓" });
  assert.equal(received, '{"type":"relaymark.test"}');
});

test("a redirect is reported, not followed", async (context) => {
  let requests = 0;
  const url = await startServer(context, (_, response) => {
    requests += 1;
    response.writeHead(302, { location: "/elsewhere" }).end();
  });
  assert.deepEqual((await send(url, {})).result, { kind: "response", status: 302, body: "" });
  assert.equal(requests, 1);
});

test("only the start of a very long answer is read", { timeout: 5_000 }, async (context) => {
  const url = await startServer(context, (_, response) => {
    const write = () => {
      while (!response.destroyed && response.write("x".repeat(1_000)));
    };
    response.on("drain", write);
    write();
  });
  const { result } = await send(url, {});
  assert.ok(result.kind === "response");
  assert.equal(result.body.length, 4_096);
});

test("no answer in time is a result, whether it never starts or never ends", async (context) => {
  const silent = await startServer(context, () => {});
  const endless = await startServer(context, (_, response) => void response.write("..."));
  for (const url of [silent, endless]) {
    const { result, durationMs } = await send(url, {});
    assert.equal(result.kind, "no-response");
    assert.ok(durationMs >= 190 && durationMs < 1_000, String(durationMs));
    assert.match(result.kind === "no-response" ? result.reason : "", /^No answer within/);
  }
});

test("a server that is down is a result", async () => {
  const { result } = await send("http://127.0.0.1:1/", {});
  assert.deepEqual(result, { kind: "no-response", reason: "It refused the connection" });
});

test("a name or a number that leads to a private network is refused before connecting", async (context) => {
  let requests = 0;
  const url = await startServer(context, (_, response) => {
    requests += 1;
    response.end();
  });
  const hosts = ["localhost", "127.0.0.1", "127.0.0.1.", "2130706433", "0x7f.1", "[::ffff:127.0.0.1]", "[::1]", "169.254.169.254"];
  for (const host of hosts) {
    const { result } = await sendSafely(url.replace("127.0.0.1", host), {});
    assert.deepEqual(result, { kind: "no-response", reason: "This address leads to a private network" }, host);
  }
  assert.equal(requests, 0);
});

test("only addresses on the open internet count as public", () => {
  for (const address of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) assert.ok(isPublicAddress(address), address);
  const hidden = ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"];
  const hiddenIPv6 = ["::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1", "2002:7f00:1::"];
  for (const address of [...hidden, ...hiddenIPv6]) assert.ok(!isPublicAddress(address), address);
});
