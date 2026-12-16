"use strict";

/**
 * server/contactMailer.js — lead emails survive outages.
 *
 * NO EXTERNAL REQUESTS: both channels point at servers this file starts on
 * 127.0.0.1, so real SMTP and HTTP conversations run without leaving the machine.
 */

const assert = require("node:assert/strict");
const http = require("node:http");
const net = require("node:net");
const { describe, it, before, after, beforeEach } = require("node:test");
const Database = require("better-sqlite3");

const { createContactMailer, ATTRIBUTION_FIELDS, RETRY_DELAYS_MS } = require("../server/contactMailer");
const { startServer } = require("./helpers/server");

const listen = (server) =>
  new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));

/** Just enough SMTP to accept a message, or refuse every sender. */
async function startSmtp() {
  const state = { mode: "ok", messages: [] };
  const server = net.createServer((socket) => {
    let data = null;
    socket.on("error", () => {});
    socket.write("220 test\r\n");
    socket.on("data", (chunk) => {
      for (const line of chunk.toString("utf8").split("\r\n")) {
        if (data !== null) {
          if (line === ".") {
            state.messages.push(data);
            data = null;
            socket.write("250 queued\r\n");
          } else data += `${line}\n`;
        } else if (/^(EHLO|HELO|RCPT)/.test(line)) socket.write("250 ok\r\n");
        else if (/^MAIL/.test(line)) socket.write(state.mode === "ok" ? "250 ok\r\n" : "451 try later\r\n");
        else if (/^DATA/.test(line)) {
          data = "";
          socket.write("354 go\r\n");
        } else if (/^QUIT/.test(line)) socket.end("221 bye\r\n");
      }
    });
  });
  const port = await listen(server);
  return { state, port, stop: () => new Promise((r) => server.close(r)) };
}

/** FormSubmit stand-in. Modes: ok, refused (HTTP 200 + success:"false"), down (HTTP 521). */
async function startForm() {
  const state = { mode: "ok", requests: [] };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      state.requests.push({ url: req.url, referer: req.headers.referer, body: JSON.parse(raw) });
      res.statusCode = state.mode === "down" ? 521 : 200;
      res.end(JSON.stringify({ success: state.mode === "ok" ? "true" : "false", message: "x" }));
    });
  });
  const port = await listen(server);
  const stop = () => {
    server.closeAllConnections();
    return new Promise((r) => server.close(r));
  };
  return { state, url: `http://127.0.0.1:${port}/ajax`, stop };
}

describe("contact mailer", () => {
  let smtp;
  let form;
  let db;
  let config;
  const row = () => db.prepare("SELECT * FROM contact_submissions WHERE id = 1").get();
  const mailer = (over = {}) => createContactMailer({ db, config: { ...config, ...over } });

  before(async () => {
    smtp = await startSmtp();
    form = await startForm();
  });

  after(async () => {
    await smtp.stop();
    await form.stop();
  });

  beforeEach(() => {
    Object.assign(smtp.state, { mode: "ok", messages: [] });
    Object.assign(form.state, { mode: "ok", requests: [] });
    config = {
      contactEmailForwardEnabled: true,
      contactEmailTo: "team@example.test",
      formSubmitUrl: form.url,
      siteOrigin: "https://atex.sa",
      smtpHost: "127.0.0.1",
      smtpPort: smtp.port,
      smtpUser: "",
      smtpPass: "",
      smtpFrom: "web@example.test",
    };
    db = new Database(":memory:");
    db.exec(`CREATE TABLE contact_submissions (
      id INTEGER PRIMARY KEY, name TEXT, message TEXT, ip TEXT, user_agent TEXT,
      created_at TEXT DEFAULT (datetime('now')), email_status TEXT,
      email_attempts INTEGER DEFAULT 0, email_next_at INTEGER DEFAULT 0,
      ${ATTRIBUTION_FIELDS.map((f) => `${f} TEXT DEFAULT ''`).join(", ")})`);
    db.prepare(
      "INSERT INTO contact_submissions (name, message, email_status, utm_source) VALUES ('Test Hotel', 'WhatsApp: +966500000001', 'pending', 'google')"
    ).run();
  });

  it("sends through SMTP and leaves FormSubmit alone", async () => {
    await mailer().processDue();
    assert.equal(row().email_status, "sent");
    assert.equal(smtp.state.messages.length, 1);
    assert.match(smtp.state.messages[0], /Test Hotel/);
    assert.match(smtp.state.messages[0], /\+966500000001/);
    assert.match(smtp.state.messages[0], /utm_source=3D?google|utm_source=google/);
    assert.equal(form.state.requests.length, 0);
  });

  it("falls back to FormSubmit when SMTP refuses", async () => {
    smtp.state.mode = "refuse";
    await mailer().processDue();
    assert.equal(row().email_status, "sent");
    assert.equal(form.state.requests.length, 1);
    assert.equal(form.state.requests[0].url, "/ajax/team%40example.test");
    assert.equal(form.state.requests[0].referer, "https://atex.sa/contact-us");
    assert.equal(form.state.requests[0].body.campaign, "utm_source=google");
  });

  it("uses FormSubmit alone when no mail server is configured", async () => {
    await mailer({ smtpHost: "" }).processDue();
    assert.equal(row().email_status, "sent");
    assert.equal(smtp.state.messages.length, 0);
    assert.equal(form.state.requests.length, 1);
  });

  it("treats a FormSubmit HTTP 200 refusal as a failure", async () => {
    form.state.mode = "refused";
    await mailer({ smtpHost: "" }).processDue();
    assert.equal(row().email_status, "pending");
    assert.equal(row().email_attempts, 1);
  });

  it("retries after an outage, not before the wait is over, even from a new process", async () => {
    smtp.state.mode = "refuse";
    form.state.mode = "down";
    const t0 = Date.now();
    await mailer().processDue(t0);
    assert.equal(row().email_status, "pending");

    smtp.state.mode = "ok";
    await mailer().processDue(t0 + RETRY_DELAYS_MS[0] - 1);
    assert.equal(smtp.state.messages.length, 0);

    await mailer().processDue(t0 + RETRY_DELAYS_MS[0]);
    assert.equal(row().email_status, "sent");
    assert.equal(smtp.state.messages.length, 1);
  });

  it("gives up only after every retry, marking the lead failed", async () => {
    smtp.state.mode = "refuse";
    form.state.mode = "down";
    let now = Date.now();
    for (const delay of RETRY_DELAYS_MS) {
      await mailer().processDue(now);
      assert.equal(row().email_status, "pending");
      now += delay;
    }
    await mailer().processDue(now);
    assert.equal(row().email_status, "failed");
  });

  it("overlapping passes send one email", async () => {
    const m = mailer();
    await Promise.all([m.processDue(), m.processDue(), m.processDue()]);
    assert.equal(smtp.state.messages.length, 1);
  });

  it("never emails rows that predate the queue, or when forwarding is off", async () => {
    await mailer({ contactEmailForwardEnabled: false }).processDue();
    db.prepare("UPDATE contact_submissions SET email_status = ''").run();
    await mailer().processDue();
    assert.equal(smtp.state.messages.length + form.state.requests.length, 0);
  });
});

describe("POST /api/contact with a mail server", () => {
  let smtp;
  let form;
  let srv;

  before(async () => {
    smtp = await startSmtp();
    form = await startForm();
    srv = await startServer({
      label: "contactmail",
      env: {
        CONTACT_EMAIL_FORWARD_ENABLED: "true",
        CONTACT_EMAIL_TO: "team@example.test",
        CONTACT_FORMSUBMIT_URL: form.url,
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(smtp.port),
        SMTP_USER: "",
        SMTP_FROM: "web@example.test",
      },
    });
  });

  after(async () => {
    await srv.stop();
    await smtp.stop();
    await form.stop();
  });

  it("stores the lead, answers, and emails it", async () => {
    const res = await srv.post(
      "/api/contact",
      { name: "Test Hotel", whatsapp: "+966500000010", message: "Long enough test message." },
      { headers: { origin: srv.origin } }
    );
    assert.deepEqual(await res.json(), { ok: true, email_queued: true });

    const db = new Database(srv.dbPath, { readonly: true });
    try {
      const status = () => db.prepare("SELECT email_status s FROM contact_submissions").get().s;
      for (let i = 0; i < 50 && status() !== "sent"; i += 1) await new Promise((r) => setTimeout(r, 100));
      assert.equal(status(), "sent");
    } finally {
      db.close();
    }
    assert.equal(smtp.state.messages.length, 1);
  });
});
