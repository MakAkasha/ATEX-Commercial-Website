const express = require("express");
const rateLimit = require("express-rate-limit");
const { getDb } = require("../db");
const { getConfig } = require("../config");
const { nonEmptyString } = require("../utils/safe");
const { createContactMailer, ATTRIBUTION_FIELDS } = require("../contactMailer");

const router = express.Router();
const config = getConfig();

const contactLimiter = rateLimit({
  windowMs: config.contactRateLimitWindowMs,
  limit: config.contactRateLimitLimit,
  standardHeaders: true,
  legacyHeaders: false,
});

function isValidWhatsapp(value) {
  return /^\+\d{8,16}$/.test(String(value || "").trim());
}

function isValidCommercialRegister(value) {
  return /^[0-9A-Za-z\-]{5,40}$/.test(String(value || "").trim());
}

function normalizeText(value, maxLen) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

/**
 * A rejected value is stored as '' rather than 400-ing the submission: a lead
 * is worth more than a well-formed tracking token, and a malformed one is
 * simply unusable for an offline conversion upload anyway.
 */
function normalizeAttribution(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  return ATTRIBUTION_FIELDS.map((field) => {
    const value = String(source[field] || "").replace(/\s+/g, "").trim().slice(0, 300);
    if (!value) return "";
    if (field === "referrer") return /^https?:\/\/[^\s]+$/i.test(value) ? value : "";
    if (field === "landing_path") return /^\/[\w\-./]*$/.test(value) ? value : "";
    return /^[\w.\-~%]+$/.test(value) ? value : "";
  });
}

const mailer = createContactMailer({ db: getDb(), config });

router.post("/", contactLimiter, (req, res) => {
  const name = normalizeText(nonEmptyString(req.body?.name) || "", 120);
  const companyName = normalizeText(nonEmptyString(req.body?.companyName) || "", 160);
  const commercialRegister = normalizeText(nonEmptyString(req.body?.commercialRegister) || "", 80).replace(/\s+/g, "");
  const whatsapp = normalizeText(nonEmptyString(req.body?.whatsapp) || "", 20);
  const message = normalizeText(nonEmptyString(req.body?.message) || "", 3000);

  if (!name || !whatsapp) {
    return res.status(400).json({ error: "MISSING_FIELDS" });
  }
  if (name.length < 2) {
    return res.status(400).json({ error: "INVALID_NAME" });
  }
  if (companyName && companyName.length < 2) {
    return res.status(400).json({ error: "INVALID_COMPANY_NAME" });
  }
  if (commercialRegister && !isValidCommercialRegister(commercialRegister)) {
    return res.status(400).json({ error: "INVALID_COMMERCIAL_REGISTER" });
  }
  if (!isValidWhatsapp(whatsapp)) {
    return res.status(400).json({ error: "INVALID_WHATSAPP" });
  }
  if (message && message.length < 10) {
    return res.status(400).json({ error: "MESSAGE_TOO_SHORT" });
  }

  const db = getDb();
  const ip = String(req.ip || "");
  const userAgent = String(req.headers["user-agent"] || "");

  const normalizedMessage = [
    `Company: ${companyName}`,
    `Commercial Register: ${commercialRegister}`,
    `WhatsApp: ${whatsapp}`,
    "",
    message,
  ].join("\n");

  const attribution = normalizeAttribution(req.body?.attribution);

  const emailQueued = Boolean(config.contactEmailForwardEnabled && config.contactEmailTo);

  db.prepare(
    `INSERT INTO contact_submissions (name, email, message, ip, user_agent, email_status, ${ATTRIBUTION_FIELDS.join(", ")})
     VALUES (?, ?, ?, ?, ?, ?, ${ATTRIBUTION_FIELDS.map(() => "?").join(", ")})`
  ).run(name, whatsapp, normalizedMessage, ip, userAgent, emailQueued ? "pending" : "", ...attribution);

  // Not awaited: the lead is stored, so a slow mail server must not hold up the visitor.
  mailer.processDue();

  return res.json({ ok: true, email_queued: emailQueued });
});

module.exports = router;
module.exports.startContactMailer = mailer.start;
