"use strict";

/**
 * Delivery of contact-form leads to the team inbox.
 *
 * The contact_submissions row is the queue. The route stores a lead as
 * 'pending' and answers the visitor; this module emails it and keeps retrying
 * until a channel ACCEPTS it. State lives in the database, so a restart or a
 * deploy in the middle of an outage loses nothing.
 *
 * Each attempt tries ATEX's own mail server first and FormSubmit second.
 *
 * Delivery is at-least-once: a channel that accepts a message but times out
 * before saying so causes a duplicate email. A duplicate is harmless, a missed
 * lead is not.
 */

const nodemailer = require("nodemailer");

// Lead attribution, in the order the columns were added in server/db.js.
// Click IDs are opaque advertising tokens; UTM values are campaign labels the
// marketer chose. Neither is personal data, and neither is ever echoed back to
// the browser or written into a URL this app generates.
const ATTRIBUTION_FIELDS = [
  "gclid",
  "wbraid",
  "gbraid",
  "fbclid",
  "ttclid",
  "msclkid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "landing_path",
  "referrer",
];

const SMTP_TIMEOUT_MS = 10 * 1000;
// FormSubmit was measured taking 51-72s to answer (2026-12-16). Cutting it off
// early would count an accepted email as failed and send it again.
const FORMSUBMIT_TIMEOUT_MS = 2 * 60 * 1000;
const POLL_INTERVAL_MS = 30 * 1000;
const BATCH_SIZE = 20;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
// Wait after the 1st, 2nd, ... failed attempt. Running out (about two days)
// marks the lead 'failed'.
const RETRY_DELAYS_MS = [MINUTE, 5 * MINUTE, 15 * MINUTE, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, 24 * HOUR];

function log(level, type, detail) {
  console.error(JSON.stringify({ ts: new Date().toISOString(), level, type, ...detail }));
}

function campaignOf(row) {
  return (
    ATTRIBUTION_FIELDS.filter((field) => row[field])
      .map((field) => `${field}=${row[field]}`)
      .join(" | ") || "direct"
  );
}

function createTransport(config) {
  if (!config.smtpHost) return null;
  return nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpPort === 465,
    // Never send the mailbox password over an unencrypted connection.
    requireTLS: Boolean(config.smtpUser),
    auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPass } : undefined,
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
  });
}

async function sendViaSmtp(transport, config, row) {
  await transport.sendMail({
    from: config.smtpFrom,
    to: config.contactEmailTo,
    subject: `ATEX Contact Form: ${row.name}`,
    text: [
      `Name: ${row.name}`,
      row.message,
      "",
      `Received: ${row.created_at} UTC`,
      `Campaign: ${campaignOf(row)}`,
      `Submission: #${row.id}`,
    ].join("\n"),
  });
}

async function sendViaFormSubmit(config, row) {
  const res = await fetch(`${config.formSubmitUrl}/${encodeURIComponent(config.contactEmailTo)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Referer: `${config.siteOrigin}/contact-us`,
    },
    signal: AbortSignal.timeout(FORMSUBMIT_TIMEOUT_MS),
    body: JSON.stringify({
      _subject: "ATEX Contact Form Submission",
      _template: "table",
      _captcha: "false",
      name: row.name,
      email: "no-reply@atex.sa",
      message: row.message,
      ip: row.ip,
      user_agent: row.user_agent,
      source: config.siteOrigin,
      campaign: campaignOf(row),
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  // FormSubmit also reports refusals with HTTP 200, so the body decides.
  const body = await res.json();
  if (String(body.success) !== "true") {
    throw new Error(`refused: ${String(body.message || "no reason given").slice(0, 200)}`);
  }
}

function createContactMailer({ db, config }) {
  const transport = createTransport(config);
  const channels = [
    ...(transport ? [["smtp", (row) => sendViaSmtp(transport, config, row)]] : []),
    ["formsubmit", (row) => sendViaFormSubmit(config, row)],
  ];

  async function deliver(row, now) {
    for (const [channel, send] of channels) {
      try {
        await send(row);
      } catch (err) {
        log("warn", "contact_email_forward_failed", {
          id: row.id,
          channel,
          attempt: row.email_attempts + 1,
          error: err.message,
        });
        continue;
      }
      db.prepare(
        "UPDATE contact_submissions SET email_status = 'sent', email_attempts = email_attempts + 1 WHERE id = ?"
      ).run(row.id);
      log("info", "contact_email_sent", { id: row.id, channel, attempt: row.email_attempts + 1 });
      return;
    }

    const delay = RETRY_DELAYS_MS[row.email_attempts];
    const gaveUp = delay === undefined;
    db.prepare(
      "UPDATE contact_submissions SET email_status = ?, email_attempts = email_attempts + 1, email_next_at = ? WHERE id = ?"
    ).run(gaveUp ? "failed" : "pending", gaveUp ? 0 : now + delay, row.id);
    if (gaveUp) log("error", "contact_email_gave_up", { id: row.id });
  }

  let running = null;

  async function drain(now) {
    const due = db
      .prepare(
        "SELECT * FROM contact_submissions WHERE email_status = 'pending' AND email_next_at <= ? ORDER BY id LIMIT ?"
      )
      .all(now, BATCH_SIZE);
    for (const row of due) await deliver(row, now);
  }

  /** Attempt every due lead. Overlapping calls share one pass, so no lead is sent twice. */
  function processDue(now = Date.now()) {
    if (!config.contactEmailForwardEnabled || !config.contactEmailTo) return Promise.resolve();
    if (!running) {
      running = drain(now)
        .catch((err) => log("error", "contact_email_queue_error", { error: err.message }))
        .finally(() => {
          running = null;
        });
    }
    return running;
  }

  function start() {
    if (config.smtpHost && (!config.smtpFrom || (config.smtpUser && !config.smtpPass))) {
      log("error", "contact_smtp_misconfigured", { hint: "SMTP_HOST needs SMTP_FROM or SMTP_USER, and SMTP_USER needs SMTP_PASS" });
    }
    processDue();
    setInterval(processDue, POLL_INTERVAL_MS).unref();
  }

  return { processDue, start };
}

module.exports = { createContactMailer, ATTRIBUTION_FIELDS, RETRY_DELAYS_MS };
