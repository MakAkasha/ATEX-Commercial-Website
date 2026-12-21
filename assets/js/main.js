/*
  main.js
*/

import autoAnimate from "@formkit/auto-animate";

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const DESKTOP_MOTION_MIN_WIDTH = 981;

function hasFinePointer() {
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

function isTouchLike() {
  return window.matchMedia("(hover: none), (pointer: coarse)").matches;
}

function getMotionContext() {
  const finePointer = hasFinePointer();
  const touchLike = isTouchLike();
  const desktopLike = window.innerWidth >= DESKTOP_MOTION_MIN_WIDTH;

  return {
    reduced: prefersReducedMotion,
    finePointer,
    touchLike,
    desktopLike,
    allowGsap: !prefersReducedMotion && !!window.gsap,
    allowTilt: !prefersReducedMotion && finePointer && desktopLike,
    allowAmbient: !prefersReducedMotion && finePointer && !touchLike && desktopLike,
  };
}

function qs(sel, root = document) {
  return root.querySelector(sel);
}

function qsa(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

function initNav() {
  const toggle = qs(".nav__toggle");
  const menu = qs("#navMenu");
  const backdrop = qs("[data-nav-backdrop]");
  if (!toggle || !menu) return;

  const syncNavTop = () => {
    const header = qs(".header");
    const topbar = qs(".topbar");
    const headerBottom = header ? header.getBoundingClientRect().bottom : 64;
    const top = Math.max(0, Math.round(headerBottom));
    document.documentElement.style.setProperty("--mobile-nav-top", `${top}px`);
  };

  const focusables = () => qsa("a.nav__link, .btn", menu);

  const close = () => {
    const focusInside = menu.contains(document.activeElement);
    menu.classList.remove("is-open");
    document.body.classList.remove("nav-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "فتح القائمة");
    if (focusInside) toggle.focus();
  };

  const open = () => {
    syncNavTop();
    menu.classList.add("is-open");
    document.body.classList.add("nav-open");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "إغلاق القائمة");
    const first = qs("a.nav__link", menu);
    if (first) first.focus();
  };

  toggle.addEventListener("click", () => {
    const expanded = toggle.getAttribute("aria-expanded") === "true";
    expanded ? close() : open();
  });

  // Close on link or portal CTA click (mobile)
  qsa("a.nav__link, .btn", menu).forEach((a) => a.addEventListener("click", close));

  // Focus trap while menu is open
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !menu.classList.contains("is-open")) return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  // Close on outside click
  document.addEventListener("click", (e) => {
    const isToggle = toggle.contains(e.target);
    const isMenu = menu.contains(e.target);
    const isBackdrop = backdrop && backdrop.contains(e.target);
    if (isBackdrop) return close();
    if (!isToggle && !isMenu) close();
  });

  // Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
}

function initHeaderMotion() {
  const header = qs(".header");
  const topbar = qs(".topbar");
  if (!header) return;

  const hasHeroVideo = !!qs(".heroVideo");
  document.body.classList.toggle("has-hero-video", hasHeroVideo);

  const syncOverlayTopbarHeight = () => {
    if (!hasHeroVideo || !topbar) return;
    const h = Math.max(0, Math.round(topbar.offsetHeight || 0));
    document.body.style.setProperty("--overlay-topbar-h", `${h}px`);
  };

  const onScroll = () => {
    const scrolled = (window.scrollY || 0) > 18;
    header.classList.toggle("is-scrolled", scrolled);
    if (topbar) topbar.classList.toggle("is-scrolled", scrolled);
  };

  syncOverlayTopbarHeight();
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", syncOverlayTopbarHeight);

  // Small nav-link entrance for a modern polished feel
  if (!prefersReducedMotion && window.gsap) {
    const links = qsa(".nav__menu .nav__link");
    if (links.length) {
      window.gsap.from(links, {
        y: -8,
        duration: 0.45,
        ease: "power2.out",
        stagger: 0.035,
        delay: 0.1,
      });
    }
  }
}

function initScrollSpy() {
  const routeLinks = qsa("a.nav__link[data-route]");
  const scrollLinks = qsa("a.nav__link[data-scrollspy]");

  // Route-based active state (for multi-page nav)
  if (routeLinks.length) {
    const currentPath = window.location.pathname.replace(/\/+$/, "") || "/";
    routeLinks.forEach((a) => {
      const href = (a.getAttribute("href") || "").replace(/\/+$/, "") || "/";
      const isActive = href === "/" ? currentPath === "/" : currentPath === href;
      a.classList.toggle("is-active", isActive);
      if (isActive) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  if (!scrollLinks.length) return;
  const sections = scrollLinks
    .map((a) => {
      const href = a.getAttribute("href") || "";
      const id = href.includes("#") ? href.split("#")[1] : "";
      const el = id ? document.getElementById(id) : null;
      return { a, id, el };
    })
    .filter((x) => x.el);

  if (!sections.length) return;

  const setActive = (id) => {
    scrollLinks.forEach((a) => a.classList.remove("is-active"));
    const match = sections.find((s) => s.id === id);
    if (match) match.a.classList.add("is-active");
  };

  const header = qs(".header");
  const rootMarginTop = header ? Math.max(40, header.offsetHeight + 16) : 90;
  const io = new IntersectionObserver(
    (entries) => {
      // Pick the most visible intersecting section
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => (b.intersectionRatio || 0) - (a.intersectionRatio || 0));
      if (visible[0]) setActive(visible[0].target.id);
    },
    {
      root: null,
      threshold: [0.25, 0.35, 0.5, 0.65],
      rootMargin: `-${rootMarginTop}px 0px -55% 0px`,
    }
  );
  sections.forEach((s) => io.observe(s.el));

  // Ensure an initial active
  const first = sections.find((s) => location.hash === `#${s.id}`) || sections[0];
  if (first) setActive(first.id);
}

function initMarquee() {
  const marquees = qsa("[data-marquee]");
  if (!marquees.length) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const setupMarquee = (root) => {
    const viewport = qs("[data-marquee-viewport]", root);
    const runner = qs("[data-marquee-runner]", root);
    const source = qs("[data-marquee-content]", root);
    const hasStaticClone = !!qs("[data-marquee-static-clone]", runner);
    if (!viewport || !runner || !source) return;

    // Remove generated clones before re-measuring
    qsa("[data-marquee-clone]", runner).forEach((node) => node.remove());

    root.classList.remove("is-static");

    const sourceWidth = source.scrollWidth || source.getBoundingClientRect().width;
    const viewportWidth = viewport.clientWidth || viewport.getBoundingClientRect().width;

    if (!sourceWidth || !viewportWidth) {
      root.classList.add("is-static");
      return;
    }

    // Keep cloning only when necessary until the runner is long enough to
    // cover viewport during the whole one-block travel.
    // Seamless condition when animating by sourceWidth:
    // runnerWidth >= viewportWidth + sourceWidth
    const minWidth = Math.max(viewportWidth + sourceWidth, sourceWidth * 2);
    const maxClones = 32;
    let cloneCount = 0;

    while (runner.scrollWidth < minWidth && cloneCount < maxClones) {
      const clone = source.cloneNode(true);
      clone.setAttribute("data-marquee-clone", "true");
      clone.setAttribute("aria-hidden", "true");
      runner.appendChild(clone);
      cloneCount += 1;
    }

    // If markup has no static duplicate and no generated clones were needed,
    // append one fallback clone to guarantee loop continuity.
    if (!hasStaticClone && cloneCount === 0) {
      const clone = source.cloneNode(true);
      clone.setAttribute("data-marquee-clone", "true");
      clone.setAttribute("aria-hidden", "true");
      runner.appendChild(clone);
    }

    // Pixel-distance animation: move exactly one source content width
    root.style.setProperty("--marquee-distance", `${sourceWidth.toFixed(3)}px`);

    // Optional dynamic duration based on px/s speed
    const pxPerSecond = Number(root.dataset.marqueeSpeed) || 90;
    const duration = Math.max(8, sourceWidth / pxPerSecond);
    root.style.setProperty("--marquee-duration", `${duration}s`);

    // Restart CSS animation after recalculation so new distance applies immediately
    runner.style.animation = "none";
    // Force reflow
    void runner.offsetWidth;
    runner.style.animation = "";

    if (reduceMotion) {
      root.classList.add("is-static");
    }
  };

  const rebuildAll = () => marquees.forEach(setupMarquee);

  // Initial build
  rebuildAll();

  // Rebuild after fonts load (important for accurate Arabic widths)
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(rebuildAll).catch(() => {});
  }

  // Rebuild on resize (debounced)
  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(rebuildAll, 120);
  });

  // Explicit hover pause class support
  marquees.forEach((root) => {
    root.addEventListener("mouseenter", () => root.classList.add("is-paused"));
    root.addEventListener("mouseleave", () => root.classList.remove("is-paused"));
    // Touch: hold a finger on the strip to pause it and read.
    root.addEventListener("touchstart", () => root.classList.add("is-paused"), { passive: true });
    root.addEventListener("touchend", () => root.classList.remove("is-paused"));
    root.addEventListener("touchcancel", () => root.classList.remove("is-paused"));
  });
}

function initFaq() {
  // Fallback behavior when GSAP isn't available.
  // If GSAP is present, we do a richer height animation inside initGsap().
  const motion = getMotionContext();
  if (motion.allowGsap && motion.finePointer) return;

  const items = qsa(".faq__item");
  if (!items.length) return;

  items.forEach((item) => {
    const btn = qs(".faq__q", item);
    const ans = qs(".faq__a", item);
    const icon = qs(".faq__icon", item);
    if (!btn || !ans) return;

    btn.addEventListener("click", () => {
      const isOpen = item.classList.contains("is-open");
      // close others
      items.forEach((x) => {
        if (x !== item) x.classList.remove("is-open");
        const xBtn = qs(".faq__q", x);
        if (xBtn) xBtn.setAttribute("aria-expanded", "false");
      });
      item.classList.toggle("is-open", !isOpen);
      btn.setAttribute("aria-expanded", item.classList.contains("is-open") ? "true" : "false");
      if (icon) icon.textContent = item.classList.contains("is-open") ? "–" : "+";
      if (item.classList.contains("is-open")) item.scrollIntoView({ block: "nearest" });
    });
  });
}

/* ------------------------------------------------------------------
   Lead attribution — ad click IDs + UTM, captured once per visitor.

   Storage is localStorage rather than a cookie on purpose: the value is
   only ever read by this file at submit time, the server never needs it
   on an ordinary request, and a cookie would be re-sent on every asset
   request for 90 days for no benefit. Every access is wrapped, because
   the accessor itself throws in a locked-down/private browser context —
   in that case the in-memory copy still covers the current page-view.

   90 days matches Google's offline-conversion import window: a click ID
   older than that can no longer be uploaded, so keeping it is pointless.
   ------------------------------------------------------------------ */
const ATTRIBUTION_KEY = "atex_attribution";
const ATTRIBUTION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const CLICK_ID_KEYS = ["gclid", "wbraid", "gbraid", "fbclid", "ttclid", "msclkid"];
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];

let attributionMemory = null;

function readAttribution() {
  if (attributionMemory) return attributionMemory;
  try {
    const raw = window.localStorage.getItem(ATTRIBUTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.ts || Date.now() - Number(parsed.ts) > ATTRIBUTION_TTL_MS) return null;
    attributionMemory = parsed;
    return parsed;
  } catch {
    return null;
  }
}

function writeAttribution(record) {
  attributionMemory = record;
  try {
    window.localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(record));
  } catch {
    // Storage blocked or full: the in-memory copy still serves this page-view.
  }
}

function initLeadAttribution() {
  const params = new URLSearchParams(window.location.search);
  const fresh = {};
  CLICK_ID_KEYS.concat(UTM_KEYS).forEach((key) => {
    const value = String(params.get(key) || "").trim().slice(0, 200);
    if (value) fresh[key] = value;
  });

  const stored = readAttribution();
  const storedHasClickId = !!stored && CLICK_ID_KEYS.some((key) => stored[key]);
  const freshHasClickId = CLICK_ID_KEYS.some((key) => fresh[key]);

  // First touch wins. An internal page view carries no parameters, so it can
  // never blank an existing record; the single exception is a stored record
  // with no click ID being upgraded by a real paid click arriving later.
  if (stored && (storedHasClickId || !freshHasClickId)) {
    attributionMemory = stored;
    return;
  }

  writeAttribution({
    ...fresh,
    landing_path: String(window.location.pathname || "").slice(0, 200),
    referrer: String(document.referrer || "").slice(0, 300),
    ts: Date.now(),
  });
}

/** The stored record minus its bookkeeping timestamp, for the form POST. */
function getAttributionPayload() {
  const stored = readAttribution();
  if (!stored) return null;
  const payload = {};
  CLICK_ID_KEYS.concat(UTM_KEYS, ["landing_path", "referrer"]).forEach((key) => {
    if (stored[key]) payload[key] = stored[key];
  });
  return Object.keys(payload).length ? payload : null;
}

/* ------------------------------------------------------------------
   Contact-link measurement + WhatsApp source tagging.
   ------------------------------------------------------------------ */

/** ATEX's own published numbers, in wa.me form (digits, no +). */
const CONTACT_NUMBERS = {
  966509330008: "sales",
  966579880885: "service",
};

/** 0509330008 / +966509330008 / 966509330008 all normalise to 966509330008. */
function normalizeContactNumber(value) {
  const digits = String(value || "").replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return "";
  return digits.startsWith("966") ? digits : "966" + digits;
}

function contactDept(number) {
  return CONTACT_NUMBERS[normalizeContactNumber(number)] || "other";
}

/** Uppercase alphanumeric token, for the WhatsApp reference code. */
function codeToken(value) {
  return String(value || "").replace(/[^A-Za-z0-9]+/g, "").toUpperCase().slice(0, 12);
}

/**
 * `ATX-<page>-<campaign>` — the whole point is that a customer reads it as a
 * product reference and leaves it in the message, so sales never has to ask
 * "where did you find us" and never has to type a code themselves.
 */
function buildWhatsappCode() {
  const attribution = readAttribution() || {};
  const segments = String(window.location.pathname || "").split("/").filter(Boolean);
  const page = codeToken(segments[segments.length - 1]) || "HOME";
  const source =
    codeToken(attribution.utm_campaign) ||
    codeToken(attribution.utm_source) ||
    (attribution.gclid || attribution.wbraid || attribution.gbraid ? "GADS" : "") ||
    (attribution.fbclid ? "META" : "") ||
    (attribution.ttclid ? "TTOK" : "") ||
    (attribution.msclkid ? "MSFT" : "") ||
    "WEB";
  return `ATX-${page}-${source}`;
}

/**
 * Builds a wa.me URL whose `text=` pre-fills the customer's composer with a
 * natural Arabic greeting and the reference code on its own last line.
 * Returns "" when there is no number to send to (the blog share link).
 */
function buildWhatsappUrl(number, baseText) {
  const digits = String(number || "").replace(/\D/g, "");
  if (digits.length < 6) return "";
  const greeting = String(baseText || "").trim() || "مرحباً، أرغب بالاستفسار عن حلول أتكس.";
  const text = `${greeting}\n[${buildWhatsappCode()}]`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Rewrites every wa.me link on the page to carry the tagged `text=`. */
function initWhatsappTagging() {
  qsa('a[href*="wa.me/"]').forEach((link) => {
    const href = link.getAttribute("href") || "";
    const match = href.match(/wa\.me\/(\d{6,})/);
    if (!match) return;
    if (href.includes("%5BATX-")) return;

    let existingText = "";
    try {
      existingText = new URL(href, window.location.origin).searchParams.get("text") || "";
    } catch {
      existingText = "";
    }

    const tagged = buildWhatsappUrl(match[1], existingText);
    if (tagged) link.setAttribute("href", tagged);
  });
}

// Google Ads matches conversions on a label, never on an event name, so each
// lead event also sends its conversion label (actions created 2026-09-16).
const ADS_CONVERSION_LABELS = {
  generate_lead: "AW-18298692550/P479COHzx_kcEMbHv5VE",
  contact_whatsapp: "AW-18298692550/_bFACOTzx_kcEMbHv5VE",
  contact_phone: "AW-18298692550/OPkuCOfzx_kcEMbHv5VE",
};

function sendAdsConversion(name) {
  const sendTo = ADS_CONVERSION_LABELS[name];
  if (sendTo) window.gtag("event", "conversion", { send_to: sendTo });
}

/** One push per contact click, to the dataLayer and to gtag when present. */
function pushContactEvent(name, params) {
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: name, ...params });
    if (typeof window.gtag === "function") {
      window.gtag("event", name, params);
      sendAdsConversion(name);
    }
  } catch {
    // Analytics must never block a contact click.
  }
}

function initContactLinkTracking() {
  document.addEventListener("click", (e) => {
    const link = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!link) return;
    const href = link.getAttribute("href") || "";

    if (/^tel:/i.test(href)) {
      const number = href.slice(4);
      pushContactEvent("contact_phone", {
        contact_dept: contactDept(number),
        contact_number: normalizeContactNumber(number),
        page_path: window.location.pathname,
      });
      return;
    }

    const waMatch = href.match(/wa\.me\/(\d{6,})/);
    if (waMatch) {
      pushContactEvent("contact_whatsapp", {
        contact_dept: contactDept(waMatch[1]),
        contact_number: normalizeContactNumber(waMatch[1]),
        page_path: window.location.pathname,
        wa_code: buildWhatsappCode(),
      });
    }
  });
}

function initContactForm() {
  const form = qs("#contactForm");
  if (!form) return;

  const note = qs("[data-contact-note]", form);
  const submitBtn = qs("[data-contact-submit]", form);
  const nameInput = qs('input[name="name"]', form);
  const companyNameInput = qs('input[name="companyName"]', form);
  const commercialRegisterInput = qs('input[name="commercialRegister"]', form);
  const whatsappInput = qs('input[name="whatsapp"]', form);
  const messageInput = qs('textarea[name="message"]', form);

  const inputs = [nameInput, companyNameInput, commercialRegisterInput, whatsappInput, messageInput].filter(Boolean);
  let resetWizard = () => {};
  // Returns true when Enter/submit should only advance to the next step.
  let advanceWizard = () => false;
  const iti =
    whatsappInput && window.intlTelInput
      ? window.intlTelInput(whatsappInput, {
          initialCountry: "sa",
          preferredCountries: ["sa", "ae", "kw", "bh", "qa", "om", "eg"],
          separateDialCode: true,
          nationalMode: true,
          autoPlaceholder: "aggressive",
          formatOnDisplay: true,
        })
      : null;

  const successPanel = qs("[data-contact-success]");
  const formHead = qs(".contactPage__formHead");

  const showSuccessPanel = () => {
    const st = document.getElementById("contactFormStatus");
    if (st) st.textContent = "استلمنا طلبك. يرد عليك فريقنا في نفس يوم العمل.";
    if (!successPanel) return;
    if (formHead) formHead.hidden = true;
    form.hidden = true;
    successPanel.hidden = false;
    successPanel.focus();
    successPanel.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "center",
    });
  };

  const hideSuccessPanel = () => {
    if (!successPanel) return;
    successPanel.hidden = true;
    form.hidden = false;
    if (formHead) formHead.hidden = false;
    form.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "center",
    });
  };

  const againBtn = qs("[data-contact-again]");
  if (againBtn) againBtn.addEventListener("click", hideSuccessPanel);

  const setNote = (text, type = "info") => {
    const st = document.getElementById("contactFormStatus");
    if (st) st.textContent = text;
    if (!note) return;
    note.textContent = text;
    note.classList.remove("is-error", "is-success", "is-info");
    note.classList.add(`is-${type}`);
  };

  const clearInputState = () => {
    inputs.forEach((el) => {
      el.classList.remove("is-invalid");
      el.setAttribute("aria-invalid", "false");
      const s = document.getElementById(el.id + "-error");
      if (s) s.textContent = "";
    });
  };

  const markInvalid = (el, msg) => {
    if (!el) return;
    el.classList.add("is-invalid");
    el.setAttribute("aria-invalid", "true");
    const s = document.getElementById(el.id + "-error");
    if (s && msg) s.textContent = msg;
    // Move focus to the field that needs fixing so keyboard and screen reader users land on it.
    try { el.focus({ preventScroll: false }); } catch { /* noop */ }
  };

  const cleanCommercialRegister = (value) => String(value || "").replace(/\s+/g, "").trim();

  const getWhatsappE164 = () => {
    if (!whatsappInput) return "";
    // intl-tel-input's getNumber() needs the (unloaded) utils module, so build
    // E164 directly from the selected dial code + typed national digits.
    const national = String(whatsappInput.value || "").replace(/\D/g, "").replace(/^0+/, "");
    if (!national) return "";
    let dial = "";
    if (iti && typeof iti.getSelectedCountryData === "function") {
      dial = String(iti.getSelectedCountryData()?.dialCode || "");
    }
    return "+" + dial + national;
  };

  const validate = () => {
    clearInputState();

    const name = String(nameInput?.value || "").trim();
    const companyName = String(companyNameInput?.value || "").trim();
    const commercialRegister = cleanCommercialRegister(commercialRegisterInput?.value || "");
    const whatsapp = getWhatsappE164();
    const message = String(messageInput?.value || "").trim();

    if (name.length < 2) {
      const msg = "يرجى إدخال اسم صحيح (حرفين على الأقل).";
      markInvalid(nameInput, msg);
      setNote(msg, "error");
      return null;
    }

    if (commercialRegister.length > 0 && commercialRegister.length < 5) {
      const msg = "يرجى إدخال رقم سجل تجاري صحيح.";
      markInvalid(commercialRegisterInput, msg);
      setNote(msg, "error");
      return null;
    }

    if (!whatsapp || !/^\+\d{8,16}$/.test(whatsapp)) {
      const msg = "يرجى إدخال رقم واتساب صحيح مع مفتاح الدولة.";
      markInvalid(whatsappInput, msg);
      setNote(msg, "error");
      return null;
    }

    if (message.length > 0 && message.length < 10) {
      const msg = "الرسالة قصيرة جدًا. يرجى إضافة تفاصيل أكثر.";
      markInvalid(messageInput, msg);
      setNote(msg, "error");
      return null;
    }

    return {
      name: name.slice(0, 120),
      companyName: companyName.slice(0, 160),
      commercialRegister: commercialRegister.slice(0, 80),
      whatsapp: whatsapp.slice(0, 20),
      message: message.slice(0, 3000),
      // Ad click IDs + UTM captured on first landing. Null when the visitor
      // arrived with no parameters and no stored record.
      attribution: getAttributionPayload(),
    };
  };

  const mapServerError = (code) => {
    switch (code) {
      case "MISSING_FIELDS":
        return "يرجى تعبئة جميع الحقول المطلوبة.";
      case "INVALID_NAME":
        return "الاسم المدخل غير صالح.";
      case "INVALID_COMPANY_NAME":
        return "اسم الشركة المدخل غير صالح.";
      case "INVALID_COMMERCIAL_REGISTER":
        return "رقم السجل التجاري غير صالح.";
      case "INVALID_WHATSAPP":
        return "رقم الواتساب غير صالح.";
      case "MESSAGE_TOO_SHORT":
        return "الرسالة قصيرة جدًا. يرجى إضافة تفاصيل أكثر.";
      default:
        return "تعذر إرسال النموذج حالياً. حاول مرة أخرى.";
    }
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitBtn?.disabled) return;
    // Enter inside an early step moves on instead of validating the whole form.
    if (advanceWizard()) return;

    const payload = validate();
    if (!payload) return;

    const originalBtnText = submitBtn ? submitBtn.textContent : "";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "جاري الإرسال...";
    }
    setNote("جاري إرسال طلبك...", "info");

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        let errorCode = "SERVER_ERROR";
        try {
          const data = await res.json();
          errorCode = data?.error || errorCode;
        } catch {
          // Keep default error
        }
        setNote(mapServerError(errorCode), "error");
        return;
      }

      // Notify analytics (GTM / GA4 / Google Ads) of the successful lead.
      // AJAX submit never navigates, so Google auto-detection can't see it —
      // fire an explicit event and let the conversion trigger on it.
      try {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ event: "contact_form_submit", form_id: "contactForm" });
        if (typeof window.gtag === "function") {
          window.gtag("event", "generate_lead", { form_id: "contactForm" });
          sendAdsConversion("generate_lead");
        }
      } catch {
        // Analytics must never block the success flow.
      }

      // Wizard steps that are off screen sit outside the form, so form.reset()
      // alone would leave their old values in place.
      const offscreenSteps = steps.filter((step) => !form.contains(step));
      if (offscreenSteps.length) {
        const scratch = document.createElement("form");
        scratch.append(...offscreenSteps);
        scratch.reset();
      }
      form.reset();
      if (iti && typeof iti.setCountry === "function") {
        iti.setCountry("sa");
      }
      clearInputState();
      resetWizard();
      setNote("نرد عليك في نفس يوم العمل.", "info");
      showSuccessPanel();
    } catch {
      setNote("تعذر الاتصال بالخادم حالياً. يرجى المحاولة لاحقاً.", "error");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText || "إرسال";
      }
    }
  });

  inputs.forEach((el) => {
    el.addEventListener("input", () => {
      el.classList.remove("is-invalid");
      el.setAttribute("aria-invalid", "false");
      const s = document.getElementById(el.id + "-error");
      if (s) s.textContent = "";
      if (note?.classList.contains("is-error")) {
        setNote("نرد عليك في نفس يوم العمل.", "info");
      }
    });
  });

  // --- Multi-step wizard ---
  const steps = Array.from(form.querySelectorAll(".formStep"));
  if (steps.length > 1) {
    const dots = Array.from(form.querySelectorAll("[data-step-dot]"));
    const fill = form.querySelector("[data-step-fill]");
    const prevBtn = form.querySelector("[data-step-prev]");
    const nextBtn = form.querySelector("[data-step-next]");
    const live = form.querySelector("[data-step-live]");
    const stepFocus = [nameInput, commercialRegisterInput, messageInput];
    let cur = 0;

    // Validate only the fields belonging to the given step; reuses shared rules.
    const validateStep = (i) => {
      clearInputState();
      if (i === 0) {
        const name = String(nameInput?.value || "").trim();
        if (name.length < 2) {
          const msg = "يرجى إدخال اسم صحيح (حرفين على الأقل).";
          markInvalid(nameInput, msg);
          setNote(msg, "error");
          return false;
        }
      } else if (i === 1) {
        const cr = cleanCommercialRegister(commercialRegisterInput?.value || "");
        if (cr.length > 0 && cr.length < 5) {
          const msg = "يرجى إدخال رقم سجل تجاري صحيح.";
          markInvalid(commercialRegisterInput, msg);
          setNote(msg, "error");
          return false;
        }
        const whatsapp = getWhatsappE164();
        if (!whatsapp || !/^\+\d{8,16}$/.test(whatsapp)) {
          const msg = "يرجى إدخال رقم واتساب صحيح مع مفتاح الدولة.";
          markInvalid(whatsappInput, msg);
          setNote(msg, "error");
          return false;
        }
      } else if (i === 2) {
        const message = String(messageInput?.value || "").trim();
        if (message.length > 0 && message.length < 10) {
          const msg = "الرسالة قصيرة جدًا. يرجى إضافة تفاصيل أكثر.";
          markInvalid(messageInput, msg);
          setNote(msg, "error");
          return false;
        }
      }
      return true;
    };

    // Only the current step lives inside the stage, so auto-animate fades the
    // old step out and the new one in. Field values are read from the stored
    // element references, so detached steps lose nothing.
    const stage = document.createElement("div");
    stage.className = "formSteps__stage";
    steps[0].before(stage);
    let stageAnimated = false;

    const render = (focus) => {
      steps.forEach((s, idx) => s.classList.toggle("is-active", idx === cur));
      stage.replaceChildren(steps[cur]);
      if (!stageAnimated) {
        stageAnimated = true;
        autoAnimate(stage, { duration: 260, easing: "ease-out" });
      }
      dots.forEach((d, idx) => {
        d.classList.toggle("is-active", idx === cur);
        d.classList.toggle("is-done", idx < cur);
        if (idx === cur) d.setAttribute("aria-current", "step");
        else d.removeAttribute("aria-current");
      });
      if (fill) fill.style.width = (cur / (steps.length - 1)) * 100 + "%";
      const last = cur === steps.length - 1;
      if (prevBtn) prevBtn.hidden = cur === 0;
      if (nextBtn) nextBtn.hidden = last;
      if (submitBtn) submitBtn.hidden = !last;
      if (live) live.textContent = `الخطوة ${cur + 1} من ${steps.length}`;
      if (focus && stepFocus[cur]) {
        try { stepFocus[cur].focus({ preventScroll: true }); } catch { /* noop */ }
      }
    };

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        if (!validateStep(cur)) return;
        if (cur < steps.length - 1) {
          cur += 1;
          render(true);
        }
      });
    }
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (cur > 0) {
          cur -= 1;
          render(true);
        }
      });
    }

    advanceWizard = () => {
      if (cur >= steps.length - 1) return false;
      if (validateStep(cur)) {
        cur += 1;
        render(true);
      }
      return true;
    };

    resetWizard = () => {
      cur = 0;
      render(false);
    };

    render(false);
  }
}

function initTilt() {
  // Micro-interaction without external libs.
  const motion = getMotionContext();
  if (!motion.allowTilt) return;

  const cards = qsa("[data-tilt]");
  if (!cards.length) return;

  cards.forEach((card) => {
    let raf = 0;
    let rect = null;
    let resetTimer = 0;
    const maxTilt = 4;

    const clearResetTimer = () => {
      if (!resetTimer) return;
      window.clearTimeout(resetTimer);
      resetTimer = 0;
    };

    const onEnter = () => {
      clearResetTimer();
      rect = card.getBoundingClientRect();
      card.style.willChange = "transform";
      card.style.transition = "transform 140ms ease-out";
    };

    const onMove = (e) => {
      if (!rect) rect = card.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      const rx = (0.5 - py) * maxTilt;
      const ry = (px - 0.5) * maxTilt;

      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translate3d(0,-1px,0)`;
      });
    };

    const reset = () => {
      cancelAnimationFrame(raf);
      clearResetTimer();
      rect = null;
      card.style.transition = "transform 220ms ease-out";
      card.style.transform = "perspective(900px) rotateX(0deg) rotateY(0deg) translate3d(0,0,0)";
      resetTimer = window.setTimeout(() => {
        card.style.transform = "";
        card.style.willChange = "";
      }, 220);
    };

    card.addEventListener("mouseenter", onEnter);
    card.addEventListener("mousemove", onMove);
    card.addEventListener("mouseleave", reset);
  });
}

const ARABIC_CHAR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

// Wraps WHOLE words (never letters: Arabic letters join, so a per-letter split
// would break the shapes) in inline-block spans, keeping a real space between
// them so the line still wraps naturally and the text reads in order. A run of
// consecutive non-Arabic words ("Smart Home") stays in one span, because
// separate inline-blocks would flip their order inside an RTL line. Returns []
// and leaves the element alone if it holds anything but plain text.
function splitWords(el) {
  if (!el || el.children.length) return [];
  const text = (el.textContent || "").trim();
  if (!text) return [];

  const groups = [];
  text.split(/\s+/).forEach((token) => {
    const last = groups[groups.length - 1];
    if (last !== undefined && !ARABIC_CHAR.test(token) && !ARABIC_CHAR.test(last)) {
      groups[groups.length - 1] = `${last} ${token}`;
      return;
    }
    groups.push(token);
  });

  el.textContent = "";
  return groups.map((group, i) => {
    if (i) el.appendChild(document.createTextNode(" "));
    const span = document.createElement("span");
    span.className = "motionWord";
    span.textContent = group;
    el.appendChild(span);
    return span;
  });
}

// HERO: the video layer settles from a slight zoom, the title arrives word by
// word and the rest of the copy follows; on scroll the video drifts at half
// speed while the copy lifts and fades. The scroll tweens are scrubbed, so
// scrolling back up replays them in reverse.
function initHeroMotion(gsap, hasScrollTrigger) {
  const hero = qs(".heroVideo");
  if (!hero) return;

  const media = qs(".heroVideo__media", hero);
  // The wrapper of .heroVideo__content: that element already carries a CSS
  // translateX, which a GSAP y-tween would freeze at its current value.
  const inner = qs(".heroVideo__inner", hero);

  if (media) gsap.fromTo(media, { scale: 1.15 }, { scale: 1, duration: 2.5, ease: "power2.out" });

  const words = splitWords(qs(".heroVideo__titleStatic", hero));
  const intro = gsap.timeline({ defaults: { ease: "power3.out" }, delay: 0.1 });
  if (words.length) {
    intro.from(
      words,
      { opacity: 0, y: 40, filter: "blur(10px)", duration: 0.9, stagger: 0.12, clearProps: "filter,opacity,transform" },
      0
    );
  }
  [
    [".heroVideo__kicker", 0.7],
    [".heroVideo__cycleWrap", 0.95],
    [".heroVideo__desc", 1.15],
    [".heroVideo__actions", 1.35],
  ].forEach(([selector, at]) => {
    const el = qs(selector, hero);
    if (el) intro.from(el, { opacity: 0, y: 24, duration: 0.7, clearProps: "opacity,transform" }, at);
  });

  if (!hasScrollTrigger) return;

  if (media) {
    gsap.to(media, {
      yPercent: 50,
      ease: "none",
      scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: 0.4 },
    });
  }
  if (inner) {
    gsap.to(inner, {
      y: -80,
      opacity: 0,
      ease: "none",
      scrollTrigger: { trigger: hero, start: "top top", end: "bottom 35%", scrub: 0.4 },
    });
  }
}

// HOME HEADINGS: each section's h2 reveals word by word, then the rest of the
// head (kicker, subheading) fades in just after. Opacity, translate and blur
// only: no overflow mask, which would clip Arabic dots.
function initHeadingReveals(gsap) {
  qsa(".section__head").forEach((head) => {
    const h2 = qs("h2", head);
    if (!h2) return;

    const words = splitWords(h2);
    const rest = Array.from(head.children).filter((child) => !child.contains(h2));
    const reveal = gsap.timeline({ scrollTrigger: { trigger: head, start: "top 85%", once: true } });

    reveal.from(words.length ? words : [h2], {
      opacity: 0,
      y: 36,
      filter: "blur(8px)",
      duration: 0.8,
      ease: "power3.out",
      stagger: 0.08,
      clearProps: "filter,opacity,transform",
    });
    if (rest.length) {
      reveal.from(
        rest,
        { opacity: 0, y: 16, duration: 0.6, ease: "power2.out", stagger: 0.08, clearProps: "opacity,transform" },
        ">-0.35"
      );
    }
  });
}

// HOME CARDS: the photo wipes in from the inline-start edge while it settles
// from a zoom, then the card text fades up. The photo layer reads --wipe and
// --zoom (see the motion block at the end of styles.css), whose CSS defaults
// mean fully visible, so no JS / reduced motion shows the finished card.
function initCardPhotoReveals(gsap) {
  const groups = [
    { cards: qsa("#solutions .solutionCard"), text: ".solutionCard__num, .solutionCard__body" },
    { cards: qsa("#industries .industriesShowcase__card"), text: ".industriesShowcase__index, h3" },
  ];

  groups.forEach(({ cards, text }) => {
    if (!cards.length) return;
    gsap.set(cards, { "--wipe": 1, "--zoom": 1.25 });
    gsap.set(
      cards.flatMap((card) => qsa(text, card)),
      { opacity: 0, y: 18 }
    );

    window.ScrollTrigger.batch(cards, {
      start: "top 88%",
      once: true,
      onEnter: (batch) => {
        gsap.to(batch, {
          "--wipe": 0,
          "--zoom": 1,
          duration: 1.2,
          ease: "power3.out",
          stagger: 0.12,
          clearProps: "--wipe,--zoom",
        });
        batch.forEach((card, i) => {
          gsap.to(qsa(text, card), {
            opacity: 1,
            y: 0,
            duration: 0.7,
            ease: "power2.out",
            delay: 0.75 + i * 0.12,
            clearProps: "opacity,transform",
          });
        });
      },
    });
  });
}

// PROCESS: an amber progress line grows along the rail as the section scrolls
// by (vertical on phones, horizontal from 1024px, like the rail itself), and
// each numbered marker pops once when the line reaches it. The line is the
// .processFlow::after pseudo-element, driven through --pf-progress.
function initProcessProgress(gsap) {
  const flow = qs("#process .processFlow");
  const markers = flow ? qsa(".processFlow__stepNo", flow) : [];
  if (!markers.length) return;

  const horizontalMq = window.matchMedia("(min-width: 1024px)");
  let reachedAt = [];
  const popped = new Set();

  // Where along the line (0..1) each marker sits, measured from the end the
  // line grows from, so the pop lands when the visible tip gets there.
  const measure = () => {
    const rect = flow.getBoundingClientRect();
    const horizontal = horizontalMq.matches;
    const rtl = getComputedStyle(flow).direction === "rtl";
    const length = horizontal ? rect.width : rect.height;
    const half = markers[0].offsetWidth / 2;
    reachedAt = markers.map((marker) => {
      const box = marker.getBoundingClientRect();
      const centre = horizontal ? box.left + box.width / 2 : box.top + box.height / 2;
      const along = horizontal ? (rtl ? rect.right - centre : centre - rect.left) : centre - rect.top;
      return Math.min(1, Math.max(0, (along - half) / Math.max(1, length - half * 2)));
    });
  };

  const popReached = (progress) => {
    if (progress <= 0.001) return;
    markers.forEach((marker, i) => {
      if (popped.has(i) || progress < reachedAt[i]) return;
      popped.add(i);
      gsap.to(marker, { "--pf-pop": 1, duration: 0.55, ease: "back.out(2.4)", clearProps: "--pf-pop" });
    });
  };

  gsap.set(markers, { "--pf-pop": 0.4 });
  gsap.fromTo(
    flow,
    { "--pf-progress": 0 },
    {
      "--pf-progress": 1,
      ease: "none",
      onUpdate() {
        popReached(this.progress());
      },
      scrollTrigger: {
        trigger: flow,
        start: () => (horizontalMq.matches ? "top 80%" : "top 70%"),
        end: () => (horizontalMq.matches ? "bottom 35%" : "bottom 60%"),
        scrub: 0.5,
        invalidateOnRefresh: true,
        onRefresh: measure,
      },
    }
  );
  measure();
}

function initGsap() {
  const motion = getMotionContext();

  // Seed final stat values so reduced-motion / no-GSAP users see real numbers, not 0.
  qsa(".stat").forEach((stat) => {
    const num = qs(".stat__num", stat);
    if (num) num.textContent = String(Number(stat.getAttribute("data-count") || "0"));
  });

  if (!motion.allowGsap) return;

  const gsap = window.gsap;
  const ambientMotion = motion.allowAmbient;
  const canUseScrollTrigger = !!window.ScrollTrigger;
  const withScrollTrigger = (config) => (canUseScrollTrigger ? { scrollTrigger: config } : {});

  gsap.defaults({ overwrite: "auto" });
  if (canUseScrollTrigger) {
    gsap.registerPlugin(window.ScrollTrigger);
    // Refresh once all media has settled to avoid trigger jitter.
    window.addEventListener("load", () => window.ScrollTrigger.refresh(), { once: true });
  }

  // Intro
  const heroCopyItems = qsa(".hero__copy > *, .solutionsPage__heroCopy > *, .subpage__head > *, .nf__content > *");
  const heroScenes = qsa(".hero__scene, .solutionsPage__heroMedia");
  if (heroCopyItems.length) {
    gsap.set(heroCopyItems, { opacity: 0, y: 22 });
    gsap.to(heroCopyItems, { opacity: 1, y: 0, duration: 0.55, ease: "power3.out", stagger: 0.05, delay: 0.05 });
  }
  if (heroScenes.length) {
    gsap.set(heroScenes, { opacity: 0, y: 22 });
    gsap.to(heroScenes, { opacity: 1, y: 0, duration: 0.65, ease: "power3.out", delay: 0.1 });
  }

  // Home only (the video hero exists nowhere else): bolder intro and scroll motion.
  // The heads and cards it takes over are left out of the generic reveal below.
  const isHome = !!qs(".heroVideo");
  initHeroMotion(gsap, canUseScrollTrigger);
  if (isHome && canUseScrollTrigger) {
    initHeadingReveals(gsap);
    initCardPhotoReveals(gsap);
    initProcessProgress(gsap);
  }
  const homeOwned = new Set(
    isHome && canUseScrollTrigger
      ? qsa(".section__head, #solutions .solutionCard, #industries .industriesShowcase__card")
      : []
  );

  // Ambient loops (desktop/fine pointer only)
  if (ambientMotion) {
    const orbA = qs(".orb--a");
    const orbB = qs(".orb--b");
    const orbC = qs(".orb--c");
    if (orbA) gsap.to(orbA, { y: 12, x: -6, duration: 6.8, yoyo: true, repeat: -1, ease: "sine.inOut" });
    if (orbB) gsap.to(orbB, { y: -14, x: 8, duration: 7.6, yoyo: true, repeat: -1, ease: "sine.inOut" });
    if (orbC) gsap.to(orbC, { y: 10, x: 6, duration: 6.2, yoyo: true, repeat: -1, ease: "sine.inOut" });
  }

  // Counters (stats)
  qsa(".stat").forEach((stat) => {
    const target = Number(stat.getAttribute("data-count") || "0");
    const num = qs(".stat__num", stat);
    if (!num) return;
    const obj = { v: 0 };
    gsap.to(obj, {
      v: target,
      duration: 1.4,
      ease: "power2.out",
      onUpdate: () => (num.textContent = String(Math.round(obj.v))),
      ...withScrollTrigger({
        trigger: stat,
        start: "top 85%",
        once: true,
      }),
    });
  });

  // Generic reveal (kept light for non-specialized blocks)
  const sections = qsa(".section");
  sections.forEach((sec) => {
    if (["process", "faq", "platform", "social-proof"].includes(sec.id)) return;
    const isWhySection = sec.id === "why";
    const items = (
      isWhySection
        ? qsa(".section__head, .whyKeypoints__item", sec)
        : qsa(".section__head, .grid > *, .industriesShowcase__grid > *, .finalCta__band, .banner, .cta, .footer", sec)
    ).filter((el) => !homeOwned.has(el));
    if (!items.length) return;

    gsap.from(items, {
      opacity: 0,
      y: 26,
      duration: 0.9,
      ease: "power3.out",
      stagger: 0.06,
      clearProps: "opacity,transform",
      ...withScrollTrigger({ trigger: sec, start: "top 78%", once: true }),
    });
  });

  // Trust strip: stagger + subtle scale
  const trustStrip = qs(".trustStrip");
  if (trustStrip) {
    const trustItems = qsa(".trustStrip__item", trustStrip);
    if (trustItems.length) {
      gsap.from(trustItems, {
        opacity: 0,
        scale: 0.9,
        y: 14,
        duration: 0.5,
        ease: "power2.out",
        stagger: 0.08,
        clearProps: "opacity,transform",
        ...withScrollTrigger({ trigger: trustStrip, start: "top 88%", once: true }),
      });
    }
  }

  // Platform panel: slide from left
  const platformPanel = qs(".platformSection__panel");
  if (platformPanel) {
    gsap.from(platformPanel, {
      opacity: 0,
      x: -28,
      duration: 0.8,
      ease: "power3.out",
      ...withScrollTrigger({ trigger: platformPanel, start: "top 82%", once: true }),
    });
  }

  // Subtle button hover pop
  if (motion.finePointer) {
    qsa(".btn, .chip").forEach((el) => {
      el.addEventListener("mouseenter", () => gsap.to(el, { scale: 1.015, duration: 0.16, ease: "power2.out" }));
      el.addEventListener("mouseleave", () => gsap.to(el, { scale: 1.0, duration: 0.2, ease: "power2.out" }));
    });
  }

  // WHY cards: depth stagger + soft floating loop
  const why = qs("#why");
  if (why) {
    const cards = qsa(".whyKeypoints__item", why);
    if (cards.length) {
      gsap.from(cards, {
        opacity: 0,
        y: 28,
        rotateX: 8,
        immediateRender: false,
        duration: 0.75,
        ease: "power3.out",
        stagger: 0.06,
        clearProps: "opacity,transform",
        ...withScrollTrigger({ trigger: why, start: "top 75%", once: true }),
      });
    }
  }

  // PROCESS: flow chart reveal + arrow pulse
  const process = qs("#process");
  const processFlow = process ? qs(".processFlow", process) : null;
  if (processFlow) {
    const items = qsa(".processFlow__item", processFlow);
    const arrows = qsa(".processFlow__arrow", processFlow);

    gsap.from(items, {
      immediateRender: false,
      opacity: 0,
      x: 14,
      y: 18,
      duration: 0.6,
      ease: "power2.out",
      stagger: 0.06,
      clearProps: "opacity,transform",
      ...withScrollTrigger({ trigger: processFlow, start: "top 75%", once: true }),
    });

    if (ambientMotion && arrows.length) {
      gsap.fromTo(
        arrows,
        { scale: 0.95, opacity: 0.75 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.45,
          stagger: 0.06,
          ease: "power2.out",
          ...withScrollTrigger({ trigger: processFlow, start: "top 82%", once: true }),
        }
      );
    }
  }

  // INTEGRATIONS: subtle parallax + glow in
  const integrations = qs("#integrations");
  if (integrations) {
    const marquee = qs(".marquee", integrations);
    if (marquee) {
      gsap.from(marquee, {
        opacity: 0,
        y: 12,
        duration: 0.55,
        ease: "power2.out",
        ...withScrollTrigger({ trigger: integrations, start: "top 80%", once: true }),
      });
    }

    const bg = qs(".section__head", integrations);
    if (bg && ambientMotion && canUseScrollTrigger) {
      gsap.to(bg, {
        y: -10,
        ease: "none",
        scrollTrigger: {
          trigger: integrations,
          start: "top bottom",
          end: "bottom top",
          scrub: 0.65,
        },
      });
    }
  }

  // FAQ: height animation + stagger on first view
  // Fall back to the .faq container on pages without a #faq id (e.g. solution/industry detail),
  // otherwise the GSAP path skips and initFaq() has already bailed on desktop → no handler binds.
  const faq = qs("#faq") || qs(".faq");
  if (faq && motion.finePointer) {
    const items = qsa(".faq__item", faq);
    if (items.length) {
      gsap.from(items, {
      opacity: 0,
        y: 18,
        duration: 0.7,
        ease: "power3.out",
        stagger: 0.06,
        ...withScrollTrigger({ trigger: faq, start: "top 78%", once: true }),
      });
    }

    const setFaqIcon = (item) => {
      const icon = qs(".faq__icon", item);
      if (icon) icon.textContent = item.classList.contains("is-open") ? "–" : "+";
    };

    const closeAnswer = (answer) => {
      gsap.killTweensOf(answer);
      const currentHeight = answer.offsetHeight || answer.scrollHeight || 0;
      gsap.fromTo(
        answer,
        { height: currentHeight, overflow: "hidden", display: "block" },
        { height: 0, duration: 0.28, ease: "power2.out" }
      );
    };

    const openAnswer = (answer) => {
      gsap.killTweensOf(answer);
      gsap.set(answer, { display: "block", overflow: "hidden" });
      gsap.fromTo(
        answer,
        { height: answer.offsetHeight || 0 },
        {
          height: answer.scrollHeight,
          duration: 0.32,
          ease: "power2.out",
          onComplete: () => gsap.set(answer, { height: "auto" }),
        }
      );
    };

    // Animate open/close with tween cancelation to avoid jitter on rapid taps/clicks.
    items.forEach((item) => {
      const btn = qs(".faq__q", item);
      const ans = qs(".faq__a", item);
      if (!btn || !ans) return;

      const initiallyOpen = item.classList.contains("is-open");
      gsap.set(ans, {
        height: initiallyOpen ? "auto" : 0,
        overflow: "hidden",
        display: "block",
      });
      setFaqIcon(item);

      btn.addEventListener("click", () => {
        const isOpen = item.classList.contains("is-open");

        // Close others (animated)
        items.forEach((x) => {
          if (x === item || !x.classList.contains("is-open")) return;
          x.classList.remove("is-open");
          const xBtn = qs(".faq__q", x);
          if (xBtn) xBtn.setAttribute("aria-expanded", "false");
          const a = qs(".faq__a", x);
          if (a) closeAnswer(a);
          setFaqIcon(x);
        });

        item.classList.toggle("is-open", !isOpen);
        btn.setAttribute("aria-expanded", item.classList.contains("is-open") ? "true" : "false");
        setFaqIcon(item);

        if (item.classList.contains("is-open")) {
          openAnswer(ans);
          return;
        }

        closeAnswer(ans);
      });
    });
  }
}

function initHeroVideoLazyLoad() {
  // Lazy load hero video and YouTube iframe after page is interactive
  const heroVideo = qs("#heroVideo");
  const heroYoutubeVideo = qs("#heroYoutubeVideo");

  if (!heroVideo && !heroYoutubeVideo) return;

  // The still image behind the hero stays visible until the player is actually
  // running; revealing it any earlier is what made the still read as a flash.
  const media = (heroVideo || heroYoutubeVideo).closest(".heroVideo__media");
  const reveal = () => media && media.classList.add("is-ready");

  const loadVideo = () => {
    // Load native video
    if (heroVideo) {
      const videoSrc = heroVideo.getAttribute("data-src");
      const sources = qsa("source", heroVideo);

      // Prefer <source> elements (lets the browser pick webm > mp4); fall back to a single src.
      let hasSource = false;
      sources.forEach((s) => {
        const ds = s.getAttribute("data-src");
        if (ds) {
          s.src = ds;
          hasSource = true;
        }
      });

      if (hasSource || videoSrc) {
        if (hasSource) {
          heroVideo.removeAttribute("src");
        } else {
          heroVideo.src = videoSrc;
        }
        heroVideo.load();

        // A paused first frame is still the right picture, so reduced motion
        // reveals on the first decoded frame rather than on playback.
        heroVideo.addEventListener("playing", reveal);
        heroVideo.addEventListener("loadeddata", () => {
          if (prefersReducedMotion) reveal();
        });

        heroVideo.addEventListener("loadedmetadata", () => {
          if (prefersReducedMotion) {
            heroVideo.pause();
            return;
          }
          // Auto-play may be blocked by browser policy
          heroVideo.play().catch(() => {});
        });
      }
    }

    // Load YouTube iframe
    if (heroYoutubeVideo) {
      // The src is rendered server-side so the request starts during HTML
      // parse; there is nothing to assign here. The player's own first frame is
      // black, which is exactly what sits behind it, so it is revealed on load
      // with no waiting.
      heroYoutubeVideo.addEventListener("load", reveal, { once: true });
      // If load has already fired before this script ran, nothing would reveal
      // it; the backstop costs nothing because black is what shows either way.
      setTimeout(reveal, 1500);
    }

  };

  // Started as soon as the DOM is ready. There used to be a further 300ms wait
  // "to ensure page content is rendered first", which only lengthened the time
  // the still was on screen — the player is a separate, lower-priority request
  // and does not compete with the page's own render.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadVideo);
  } else {
    loadVideo();
  }
}

// Homepage cards hand their photo URL over as data-bg-src instead of an
// inline --solution-bg / --industry-bg, so the browser does not fetch every
// card photo on arrival. Each grid gets its photos once it nears the viewport;
// the whole grid at once, because the sector row scrolls sideways and a
// per-card observer would leave off-screen cards blank mid-swipe.
function initLazyCardBackgrounds() {
  const cards = qsa("[data-bg-src]");
  if (!cards.length) return;

  const apply = (card) => {
    card.style.setProperty(card.dataset.bgVar, `url('${card.dataset.bgSrc}')`);
    card.removeAttribute("data-bg-src");
  };

  if (!("IntersectionObserver" in window)) {
    cards.forEach(apply);
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        qsa("[data-bg-src]", entry.target).forEach(apply);
      });
    },
    { rootMargin: "600px 0px" }
  );

  new Set(cards.map((card) => card.parentElement)).forEach((grid) => observer.observe(grid));
}

function initPlatformClock() {
  const el = qs("#platformClock");
  if (!el) return;
  const tick = () => {
    const d = new Date();
    el.textContent = d.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  };
  tick();
  setInterval(tick, 1000);
}

function initScrollProgress() {
  const el = qs("#scrollProgress");
  if (!el) return;

  const update = () => {
    const doc = document.documentElement;
    const scrollTop = window.scrollY || doc.scrollTop || 0;
    const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
    const pct = Math.min(100, Math.max(0, (scrollTop / scrollable) * 100));
    el.style.width = `${pct}%`;
  };

  // One layout read per frame instead of one per scroll event.
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };

  update();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
}

function initHeroWordCycle() {
  const words = qsa(".heroVideo__cycleWord");
  if (words.length < 2) return;
  if (prefersReducedMotion) return;
  let current = 0;
  setInterval(() => {
    words[current].classList.remove("is-visible");
    words[current].classList.add("is-leaving");
    const leaving = words[current];
    setTimeout(() => leaving.classList.remove("is-leaving"), 450);
    current = (current + 1) % words.length;
    words[current].classList.add("is-visible");
  }, 2800);
}

async function bootstrap() {
  // Must run before anything reads the record: the form payload and the
  // WhatsApp link rewrite both depend on it.
  initLeadAttribution();
  initWhatsappTagging();
  initContactLinkTracking();
  initHeroVideoLazyLoad();
  initLazyCardBackgrounds();
  initScrollProgress();
  initPlatformClock();
  initHeroWordCycle();
  initHeaderMotion();
  initNav();
  initFaq();
  initScrollSpy();
  initMarquee();
  initContactForm();

  initTilt();
  initGsap();

  if (window.ScrollTrigger) {
    window.setTimeout(() => window.ScrollTrigger.refresh(), 140);
  }
}

document.addEventListener("DOMContentLoaded", bootstrap);
