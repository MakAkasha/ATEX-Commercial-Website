"use strict";

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");

const { splitTitle } = require("../server/utils/splitTitle");
const { getDefaultHomeContent, normalizeHomeContent } = require("../server/homeSchema");

describe("splitTitle", () => {
  it("splits at a colon, a pipe, or after a question mark", () => {
    assert.deepEqual(splitTitle("نظام DALI: لماذا أصبح الخيار الأول؟"), { main: "نظام DALI", sub: "لماذا أصبح الخيار الأول؟" });
    assert.deepEqual(splitTitle("المنازل الذكية | دليل شامل"), { main: "المنازل الذكية", sub: "دليل شامل" });
    assert.deepEqual(splitTitle("سلكي أم لاسلكي؟ اختر نظامك"), { main: "سلكي أم لاسلكي؟", sub: "اختر نظامك" });
  });

  it("leaves a title with nothing to split whole", () => {
    assert.deepEqual(splitTitle("لماذا المباني الذكية؟"), { main: "لماذا المباني الذكية؟", sub: "" });
    assert.deepEqual(splitTitle("الدوام 10:30 صباحاً"), { main: "الدوام 10:30 صباحاً", sub: "" });
    assert.deepEqual(splitTitle(null), { main: "", sub: "" });
  });
});

describe("home headings shortened in 2026-12", () => {
  it("moves a stored long default to the short wording and keeps admin edits", () => {
    const base = getDefaultHomeContent();
    const out = normalizeHomeContent({
      ...base,
      hero: { ...base.hero, title: "نصمم أنظمة المباني الذكية ونركّبها في المملكة" },
      platform: { ...base.platform, title: "عنوان حرره المدير" },
    });
    assert.equal(out.hero.title, base.hero.title);
    assert.equal(out.platform.title, "عنوان حرره المدير");
  });

  it("is stable when run twice", () => {
    const once = normalizeHomeContent(null);
    assert.deepEqual(normalizeHomeContent(once), once);
  });
});
