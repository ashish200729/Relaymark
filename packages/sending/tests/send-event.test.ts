import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { isPublicAddress } from "../src/public-address.ts";
import { createSendEvent, type Outgoing } from "../src/send-event.ts";

async function startServer(context: TestContext, answer: RequestListener): Promise<string> {
  const server = createServer(answer).listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/webhooks`;
}

const event: Outgoing = { headers: { "content-type": "application/json" }, body: Buffer.from('{"type":"relaymark.test"}') };
const send = createSendEvent({ isAllowed: () => true, timeoutMs: 200 });
const sendSafely = createSendEvent({ timeoutMs: 200 });

test("an event is sent byte for byte, and the answer comes back", async (context) => {
  const chunks: Buffer[] = [];
  let received: IncomingHttpHeaders = {};
  const url = await startServer(context, (request, response) => {
    received = request.headers;
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => response.writeHead(201).end("sav\0ed ✓"));
  });
  // Neither text nor JSON.
  const body = Buffer.from([0, 255, 13, 10, 128]);
  const { result } = await send(url, { headers: { "x-shopify-topic": "orders/create" }, body });
  assert.deepEqual(result, { kind: "response", status: 201, body: "saved ✓" });
  assert.deepEqual(Buffer.concat(chunks), body);
  assert.equal(received["x-shopify-topic"], "orders/create");
  assert.equal(received["user-agent"], "Relaymark/1.0");
});

test("a redirect is reported, not followed", async (context) => {
  let requests = 0;
  const url = await startServer(context, (_, response) => {
    requests += 1;
    response.writeHead(302, { location: "/elsewhere" }).end();
  });
  assert.deepEqual((await send(url, event)).result, { kind: "response", status: 302, body: "" });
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
  const { result } = await send(url, event);
  assert.ok(result.kind === "response");
  assert.equal(result.body.length, 4_096);
});

test("no answer in time is a result, whether it never starts or never ends", async (context) => {
  const silent = await startServer(context, () => {});
  const endless = await startServer(context, (_, response) => void response.write("..."));
  for (const url of [silent, endless]) {
    const { result, durationMs } = await send(url, event);
    assert.equal(result.kind, "no-response");
    assert.ok(durationMs >= 190 && durationMs < 1_000, String(durationMs));
    assert.match(result.kind === "no-response" ? result.reason : "", /^No answer within/);
  }
});

test("an app that switches to another protocol is a result", { timeout: 5_000 }, async (context) => {
  const url = await startServer(context, ({ socket }) => {
    socket.write("HTTP/1.1 101 Switching Protocols\r\nconnection: upgrade\r\nupgrade: websocket\r\n\r\n");
  });
  assert.deepEqual((await send(url, event)).result, { kind: "response", status: 101, body: "" });
});

test("a server that is down is a result", async () => {
  const { result } = await send("http://127.0.0.1:1/", event);
  assert.deepEqual(result, { kind: "no-response", reason: "It refused the connection" });
});

test("a header that cannot be sent is a result", async (context) => {
  const url = await startServer(context, (_, response) => void response.end());
  const { result } = await send(url, { ...event, headers: { "x-note": "two\nlines" } });
  assert.equal(result.kind, "no-response");
});

test("how long to wait is read as seconds or as a date", async (context) => {
  let retryAfter = "";
  const url = await startServer(context, (_, response) => void response.writeHead(503, { "retry-after": retryAfter }).end());
  const ask = async (value: string) => {
    retryAfter = value;
    return (await send(url, event)).retryAfterSeconds;
  };
  assert.equal(await ask("120"), 120);
  const inAMinute = await ask(new Date(Date.now() + 60_000).toUTCString());
  assert.ok(inAMinute && inAMinute > 55 && inAMinute <= 60, String(inAMinute));
  assert.equal(await ask("soon"), undefined);
  assert.equal(await ask("0"), undefined);
});

test("a name or a number that leads to a private network is refused before connecting", async (context) => {
  let requests = 0;
  const url = await startServer(context, (_, response) => {
    requests += 1;
    response.end();
  });
  const hosts = ["localhost", "127.0.0.1", "127.0.0.1.", "2130706433", "0x7f.1", "[::ffff:127.0.0.1]", "[::1]", "169.254.169.254"];
  for (const host of hosts) {
    const { result } = await sendSafely(url.replace("127.0.0.1", host), event);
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
