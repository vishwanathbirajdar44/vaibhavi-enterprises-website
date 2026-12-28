// Vaibhavi Enterprises — website script (final plan 2026-12-26)
// 1) Deploy apps-script/Code.gs in your Google Sheet (see README.md)
// 2) Paste the Web App URL below. Until then, the form sends the
//    enquiry through WhatsApp so no lead is lost.
// ===== OWNER CONFIG (only these two values to fill) =====
const SHEETS_ENDPOINT = "https://script.google.com/macros/s/AKfycbzKXuEqocW7GL88sktOaBwkjBQeITEG88PcxWlLI5TD1FzRvk3qGZDx8EKTs6P8mxhk/exec";
const GA4_ID = "G-5VFE0LJ4X2";
const WHATSAPP_NUMBER = "919272383895";

// --- Phone cleaning: accept +91 / 91 / 0 prefixes, spaces, dashes ---
// Returns clean 10-digit Indian mobile (starts 6-9) or null.
function cleanPhone(raw) {
  let d = String(raw || "").replace(/[\s\-()]/g, "");
  if (d.startsWith("+91")) d = d.slice(3);
  else if (d.startsWith("0091")) d = d.slice(4);
  else if (/^91\d{10}$/.test(d)) d = d.slice(2);
  else if (/^0\d{10}$/.test(d)) d = d.slice(1);
  if (!/^\d+$/.test(d)) return null;
  if (/^91\d{8}$/.test(d)) return null; // ambiguous truncated +91 number, ask to re-enter
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
// --- Sheet formula-injection guard (client side; Code.gs repeats it) ---
function sanitizeCell(v) {
  const t = String(v == null ? "" : v);
  return /^[=+\-@\t\r]/.test(t) ? "'" + t : t;
}
window.Vaibhavi = { cleanPhone, sanitizeCell };

// --- GA4: loads only when owner supplies a real Measurement ID ---
window.dataLayer = window.dataLayer || [];
if (/^G-[A-Z0-9]{6,}$/.test(GA4_ID)) {
  const g = document.createElement("script");
  g.async = true;
  g.src = "https://www.googletagmanager.com/gtag/js?id=" + GA4_ID;
  document.head.appendChild(g);
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", GA4_ID);
}

// --- Tracking hooks: call / WhatsApp / book / form taps, per page ---
// Events push to window.dataLayer and to GA4 (gtag) when GA4_ID is set above.
function track(action, detail) {
  const event = { event: "lead_action", action, detail: detail || "", page: window.location.pathname };
  window.dataLayer.push(event);
  if (window.gtag) window.gtag("event", action, { detail: event.detail, page: event.page });
  document.dispatchEvent(new CustomEvent("vaibhavi:lead", { detail: event }));
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-track]");
  if (el) track(el.dataset.track, el.textContent.trim().slice(0, 60));
});

// Mobile menu
const menuToggle = document.getElementById("menuToggle");
const navLinks = document.getElementById("navLinks");
if (menuToggle && navLinks) {
  menuToggle.addEventListener("click", () => navLinks.classList.toggle("active"));
  navLinks.querySelectorAll("a").forEach(a =>
    a.addEventListener("click", () => navLinks.classList.remove("active")));
}

// Hero: fixed headline/buttons, photos cross-fade. Slides 2-3 lazy-loaded.
(function () {
  const media = document.getElementById("heroMedia");
  if (!media) return;
  const imgs = [...media.querySelectorAll("img")];
  const dotsBox = document.getElementById("heroDots");
  let index = 0, timer = null, startX = null;
  imgs.forEach((img, i) => {
    img.classList.toggle("active", i === 0);
    const dot = document.createElement("button");
    dot.setAttribute("aria-label", "Show photo " + (i + 1));
    dot.addEventListener("click", () => { go(i); restart(); });
    dotsBox.appendChild(dot);
  });
  function go(i) {
    index = (i + imgs.length) % imgs.length;
    imgs.forEach((img, j) => img.classList.toggle("active", j === index));
    [...dotsBox.children].forEach((d, j) => d.classList.toggle("active", j === index));
  }
  function restart() { clearInterval(timer); timer = setInterval(() => go(index + 1), 4500); }
  media.addEventListener("touchstart", e => { startX = e.touches[0].clientX; }, { passive: true });
  media.addEventListener("touchend", e => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 45) go(index + (dx < 0 ? 1 : -1));
    startX = null; restart();
  }, { passive: true });
  go(0); restart();
})();

// Booking form: name, phone, appliance, area/pincode + optional issue
// -> Google Sheets (+ WhatsApp option). Inline pincode validation.
const form = document.getElementById("bookingForm");
if (form) {
  const served = JSON.parse(form.dataset.pincodes || "[]");
  const areaInput = form.querySelector("[name=area]");
  const pinMsg = document.getElementById("pincodeMsg");
  function checkPincode() {
    const m = String(areaInput.value || "").match(/\b\d{6}\b/);
    if (!m) { pinMsg.textContent = ""; pinMsg.className = "pincode-msg"; return; }
    if (served.includes(m[0])) {
      pinMsg.textContent = "✓ Yes, we serve your area (" + m[0] + ").";
      pinMsg.className = "pincode-msg ok";
    } else {
      pinMsg.textContent = "We'll call to confirm if we serve your area (" + m[0] + "). You can still submit.";
      pinMsg.className = "pincode-msg warn";
    }
  }
  areaInput.addEventListener("input", checkPincode);
  checkPincode();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = document.getElementById("formStatus");
    const data = Object.fromEntries(new FormData(form).entries());
    if (data.company) return; // honeypot: silently drop bots
    delete data.company;

    const phone = cleanPhone(data.phone);
    if (!data.name || !phone || !data.appliance || !data.area) {
      track("form_error", "invalid");
      status.textContent = "Please fill your name, a valid 10-digit mobile number, appliance and area/pincode.";
      status.className = "form-status err";
      return;
    }
    data.phone = phone;
    data.name = sanitizeCell(data.name);
    data.appliance = sanitizeCell(data.appliance);
    data.area = sanitizeCell(data.area);
    data.issue = sanitizeCell(String(data.issue || "").trim().slice(0, 200));
    const pinMatch = String(data.area).match(/\b\d{6}\b/);
    data.pincode = pinMatch ? pinMatch[0] : "";
    data.source = "Website";
    data.page = window.location.pathname;

    const waText =
      `Hello Vaibhavi Enterprises, I want to book a service.\n` +
      `Name: ${data.name}\nPhone: ${data.phone}\nAppliance: ${data.appliance}\nArea/Pincode: ${data.area}` +
      (data.issue ? `\nIssue: ${data.issue}` : "");
    const waUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waText)}`;

    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    status.className = "form-status";
    status.textContent = "Sending your request…";

    if (!SHEETS_ENDPOINT) {
      status.innerHTML =
        `WhatsApp is opening with your details filled in. <strong>Please press Send in WhatsApp</strong> — ` +
        `your request reaches us only after you press Send. ` +
        `<a href="${waUrl}" target="_blank" rel="noopener">Tap here if WhatsApp does not open</a>.`;
      status.className = "form-status ok";
      window.open(waUrl, "_blank");
      button.disabled = false;
      return;
    }
    try {
      // text/plain avoids CORS preflight; Apps Script returns JSON {ok:true/false}.
      const res = await fetch(SHEETS_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(data),
      });
      const out = await res.json().catch(() => null);
      if (!res.ok || !out || out.ok !== true) throw new Error("Sheet save failed");
      status.innerHTML =
        `Thank you, ${data.name}. Your service request has been received. ` +
        `Our team will call you to confirm your visit time. <a href="${waUrl}" target="_blank" rel="noopener">Continue on WhatsApp</a>`;
      status.className = "form-status ok";
      track("form_submit", data.appliance);
      form.reset(); checkPincode();
    } catch (err) {
      track("form_error", data.appliance);
      status.innerHTML =
        `Could not send the form. Please <a href="${waUrl}" target="_blank" rel="noopener">send it on WhatsApp</a> ` +
        `or call <a href="tel:+919272383895">9272383895</a>.`;
      status.className = "form-status err";
    } finally {
      button.disabled = false;
    }
  });
}


