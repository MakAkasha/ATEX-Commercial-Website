"use strict";

/**
 * Technical SEO contract, checked against every URL the sitemap advertises:
 * the sitemap lists articles with a lastmod, every listed page answers 200 with
 * one h1, an absolute canonical (query string never included), an absolute
 * og:image, lang/dir, and JSON-LD that parses and carries its required fields.
 */

const assert = require("node:assert/strict");
const { describe, it, before, after } = require("node:test");

const { startServer } = require("./helpers/server");
const { SITE_ORIGIN } = require("../server/config");

const ADMIN_USERNAME = "test-admin";
const ADMIN_PASSWORD = "test-admin-password-9f2c";
const sameOrigin = (srv, extra = {}) => ({ ...extra, headers: { origin: srv.origin } });

const meta = (html, re) => (html.match(re) || [])[1] || "";

function jsonLdNodes(html) {
  const nodes = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const json = JSON.parse(m[1]);
    nodes.push(...[].concat(json["@graph"] || json));
  }
  return nodes;
}

describe("technical SEO across every sitemap URL", () => {
  let srv;
  let entries = [];

  before(async () => {
    srv = await startServer({
      label: "seo-technical",
      env: {
        DEFAULT_ADMIN_ENABLED: "true",
        DEFAULT_ADMIN_USERNAME: ADMIN_USERNAME,
        DEFAULT_ADMIN_PASSWORD: ADMIN_PASSWORD,
      },
    });
    // A fresh database has no articles, so publish one to put in the sitemap.
    const login = await srv.post("/api/auth/login", { username: ADMIN_USERNAME, password: ADMIN_PASSWORD }, sameOrigin(srv, { jar: true }));
    assert.equal(login.status, 200, "admin login failed");
    const created = await srv.post(
      "/api/posts",
      { slug: "seo-sitemap-post", title: "مقال اختبار السيو", excerpt: "ملخص.", content_html: "<h2>مقدمة</h2><p>نص.</p>", tags: ["أتمتة"], published: true },
      sameOrigin(srv, { jar: true })
    );
    assert.equal(created.status, 200, "seeding the post failed");
    const xml = await (await srv.get("/sitemap.xml")).text();
    entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
      loc: meta(m[1], /<loc>([^<]+)<\/loc>/),
      lastmod: meta(m[1], /<lastmod>([^<]+)<\/lastmod>/),
    }));
  });

  after(async () => {
    await srv.stop();
  });

  it("lists solutions, sectors and articles, each with a valid lastmod", () => {
    const locs = entries.map((e) => e.loc);
    assert.ok(locs.some((l) => l.startsWith(`${SITE_ORIGIN}/solutions/`)), "no solution page listed");
    assert.ok(locs.some((l) => l.startsWith(`${SITE_ORIGIN}/industries/`)), "no sector page listed");
    assert.ok(locs.some((l) => l.startsWith(`${SITE_ORIGIN}/blog/`)), "no article listed");
    for (const e of entries) {
      assert.ok(Number.isFinite(Date.parse(e.lastmod)), `${e.loc} has no valid lastmod (got "${e.lastmod}")`);
    }
  });

  it("never lists private or non-indexable paths", () => {
    for (const e of entries) {
      assert.ok(!/\/(admin|api)(\/|$)|admin-login|thank|404/.test(e.loc), `${e.loc} must not be in the sitemap`);
    }
  });

  it("every listed page is 200 with one h1, absolute canonical and og:image, lang=ar dir=rtl", async () => {
    for (const e of entries) {
      const path = e.loc.slice(SITE_ORIGIN.length) || "/";
      const res = await srv.get(path);
      assert.equal(res.status, 200, `${path} status`);
      const html = await res.text();
      assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${path} must have exactly one h1`);
      assert.equal(meta(html, /rel="canonical" href="([^"]*)"/), e.loc, `${path} canonical`);
      assert.match(meta(html, /property="og:image" content="([^"]*)"/), /^https?:\/\//, `${path} og:image must be absolute`);
      assert.match(html, /<html[^>]*lang="ar"[^>]*dir="rtl"|<html[^>]*dir="rtl"[^>]*lang="ar"/, `${path} lang/dir`);
      assert.ok(meta(html, /<title>([^<]+)/).length > 0, `${path} title`);
      assert.ok(meta(html, /name="description" content="([^"]+)"/).length > 0, `${path} description`);
    }
  });

  it("every JSON-LD block parses and carries the fields its type requires", async () => {
    for (const e of entries) {
      const path = e.loc.slice(SITE_ORIGIN.length) || "/";
      const html = await (await srv.get(path)).text();
      for (const node of jsonLdNodes(html)) {
        assert.ok(node["@type"], `${path}: node without @type`);
        if (node["@type"] === "BlogPosting") {
          for (const k of ["headline", "image", "datePublished", "dateModified", "author", "publisher"]) {
            assert.ok(node[k], `${path}: BlogPosting missing ${k}`);
          }
          assert.ok(node.publisher.name && node.publisher.logo?.url, `${path}: publisher needs name + logo`);
          assert.ok(!/\.svg($|\?)/i.test(node.publisher.logo.url), `${path}: publisher logo must be raster`);
        }
        if (node["@type"] === "BreadcrumbList") {
          assert.ok(node.itemListElement.length >= 2, `${path}: breadcrumb too short`);
          for (const li of node.itemListElement) assert.match(li.item, /^https?:\/\//, `${path}: breadcrumb item must be absolute`);
        }
        if (node["@type"] === "Service") assert.ok(node.name && node.provider?.name, `${path}: Service needs name + provider`);
        if (node["@type"] === "LocalBusiness") {
          for (const k of ["name", "logo", "address", "contactPoint"]) assert.ok(node[k], `${path}: LocalBusiness missing ${k}`);
        }
      }
    }
  });

  it("canonical drops tracking and pagination query strings", async () => {
    for (const [path, expected] of [
      ["/?utm_source=x&gclid=1", `${SITE_ORIGIN}/`],
      ["/blog?page=2", `${SITE_ORIGIN}/blog`],
      ["/solutions?ref=a", `${SITE_ORIGIN}/solutions`],
    ]) {
      const html = await (await srv.get(path)).text();
      assert.equal(meta(html, /rel="canonical" href="([^"]*)"/), expected, path);
    }
  });

  it("static pages that pass no image still emit an absolute og:image", async () => {
    for (const path of ["/contact-us", "/privacy", "/terms"]) {
      const html = await (await srv.get(path)).text();
      assert.equal(meta(html, /property="og:image" content="([^"]*)"/).startsWith(`${SITE_ORIGIN}/`), true, path);
    }
  });

  it("unknown URLs are a real 404 marked noindex", async () => {
    for (const path of ["/no-such-page", "/blog/no-such-post", "/solutions/no-such", "/industries/no-such"]) {
      const res = await srv.get(path);
      assert.equal(res.status, 404, path);
      assert.match(await res.text(), /name="robots" content="noindex/, path);
    }
  });
});

describe("image size reader", () => {
  const path = require("node:path");
  const { readImageSize } = require("../server/utils/responsiveImage");
  const asset = (rel) => path.join(__dirname, "..", "assets", rel);

  it("reads WebP and PNG dimensions from the file header", () => {
    assert.deepEqual(readImageSize(asset("solutions/smart-building.webp")), { width: 1620, height: 1080 });
    assert.deepEqual(readImageSize(asset("favicon-512.png")), { width: 512, height: 512 });
  });

  it("returns null for SVG and missing files instead of guessing", () => {
    assert.equal(readImageSize(asset("ATEX-logo.svg")), null);
    assert.equal(readImageSize(asset("no-such-file.png")), null);
  });
});
