"use strict";

/**
 * Splits a long article title into a short headline and a subtitle, for display
 * only: the stored title, <title> and structured data keep the full text.
 *
 *   "نظام DALI للإضاءة الذكية: لماذا أصبح الخيار الأول؟"
 *     -> { main: "نظام DALI للإضاءة الذكية", sub: "لماذا أصبح الخيار الأول؟" }
 *
 * Splits at the first ":" or "|" followed by a space, or after a "؟" that has
 * more text behind it. A title with none of these is returned whole.
 */
function splitTitle(title) {
  const full = String(title || "").trim();
  const match = /^(.+?)(?:\s*[:|]\s+|(?<=؟)\s+)(.+)$/s.exec(full);
  return match ? { main: match[1].trim(), sub: match[2].trim() } : { main: full, sub: "" };
}

module.exports = { splitTitle };
