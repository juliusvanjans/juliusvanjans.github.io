/**
 * Koko Player — Website Controller
 * Powers: IBO-Style MAC Playlist Portal, Email/Contact Message Form, and Real-Time Live Chat.
 */

const CFG = window.SITE_CONFIG || {};
const API = (CFG.apiBaseUrl || "http://localhost:8095").replace(/\/+$/, "");

let PORTAL_AUTH = null; // { mac_address, device_key }
let PORTAL_PL_MODE = "xtream"; // "xtream" | "m3u"
let CHAT_SESSION_ID = localStorage.getItem("vip_site_chat_sid") || "";
let CHAT_POLL_TIMER = null;

// Checkout & Referral State
let CHECKOUT_CFG = null;
let CHECKOUT_PLAN = "yearly";
let CHECKOUT_METHOD = "paypal";
let ACTIVE_REF_CODE = "";
let PAYPAL_SDK_LOADED_FOR = "";
let PAYPAL_BUTTONS_RENDERED = false;

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

document.addEventListener("DOMContentLoaded", () => {
  applySiteConfig();
  prefillMacFromQrUrl();
  restorePortalSession();
  initReferralAndCheckoutConfig();
  if (CHAT_SESSION_ID) {
    pollLiveChatMessages();
  }
});

async function restorePortalSession() {
  if (!document.getElementById("portal-login-box")) return;
  try {
    const saved = JSON.parse(localStorage.getItem("vip_portal_auth") || "null");
    if (!saved || !saved.mac_address || !saved.device_key) return;
    const res = await fetch(`${API}/api/v1/portal/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(saved),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      PORTAL_AUTH = { mac_address: data.mac_address, device_key: saved.device_key };
      renderPortalDashboard(data);
    }
  } catch (e) {}
}

function prefillMacFromQrUrl() {
  const params = new URLSearchParams(window.location.search);
  const mac = (params.get("mac") || "").trim().toUpperCase();
  const dkey = (params.get("dkey") || "").trim();
  if (!mac) return;
  const pMac = document.getElementById("portal-mac");
  const pKey = document.getElementById("portal-dkey");
  if (pMac) pMac.value = mac;
  if (pKey && dkey) pKey.value = dkey;
  if (pMac && pKey && dkey && typeof portalSignIn === "function") {
    portalSignIn();
  }

  const cMac = document.getElementById("co-mac");
  const cKey = document.getElementById("co-dkey");
  if (cMac) cMac.value = mac;
  if (cKey && dkey) cKey.value = dkey;

  if (document.getElementById("checkout-modal") && typeof openCheckoutModal === "function") {
    openCheckoutModal("yearly");
  }
}

function toggleMobileNav() {
  document.getElementById("nav-links")?.classList.toggle("open");
}

function applySiteConfig() {
  if (CFG.brandName) {
    document.querySelectorAll("[data-brand]").forEach(el => { el.textContent = CFG.brandName; });
    if (!document.title || document.title === "Koko Player") {
      document.title = `${CFG.brandName} — Smart Media Player & MAC Playlist Portal`;
    }
  }
  const emailLink = document.getElementById("contact-email-link");
  if (emailLink && CFG.supportEmail) {
    emailLink.textContent = CFG.supportEmail;
    emailLink.href = `mailto:${CFG.supportEmail}`;
  }
  if (CFG.whatsappUrl) {
    const row = document.getElementById("contact-whatsapp-row");
    const link = document.getElementById("contact-whatsapp-link");
    if (row && link) {
      row.style.display = "flex";
      link.href = CFG.whatsappUrl;
    }
  }
  if (CFG.telegramUrl) {
    const row = document.getElementById("contact-telegram-row");
    const link = document.getElementById("contact-telegram-link");
    if (row && link) {
      row.style.display = "flex";
      link.href = CFG.telegramUrl;
    }
  }
  const dlCode = document.getElementById("site-downloader-code");
  if (dlCode && CFG.downloaderCode) dlCode.textContent = CFG.downloaderCode;

  const dlWin = document.getElementById("link-dl-windows");
  if (dlWin && CFG.windowsDownloadUrl) dlWin.href = CFG.windowsDownloadUrl;

  const dlAnd = document.getElementById("link-dl-android");
  if (dlAnd) {
    if (CFG.androidApkUrl && CFG.androidApkUrl !== "#downloads") {
      dlAnd.href = CFG.androidApkUrl;
    } else {
      dlAnd.href = "javascript:void(0)";
      dlAnd.textContent = "Coming Soon";
      dlAnd.style.opacity = "0.65";
      dlAnd.style.pointerEvents = "none";
    }
  }

  const py = document.getElementById("price-yearly");
  if (py && CFG.yearlyPrice) py.textContent = CFG.yearlyPrice;

  const pl = document.getElementById("price-lifetime");
  if (pl && CFG.lifetimePrice) pl.textContent = CFG.lifetimePrice;
}

function copyDownloaderCode() {
  const code = document.getElementById("site-downloader-code")?.textContent?.trim();
  if (code) navigator.clipboard?.writeText(code).catch(() => {});
}

// ==================== IBO-STYLE MAC PLAYLIST PORTAL ====================
async function portalSignIn() {
  const mac = document.getElementById("portal-mac").value.trim();
  const dkey = document.getElementById("portal-dkey").value.trim();
  const errEl = document.getElementById("portal-login-err");
  const btn = document.getElementById("btn-portal-login");
  errEl.style.display = "none";

  btn.disabled = true;
  btn.textContent = "Checking Device...";

  try {
    const res = await fetch(`${API}/api/v1/portal/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mac_address: mac, device_key: dkey }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "Could not verify MAC Address & Device Key.");
    }

    PORTAL_AUTH = { mac_address: data.mac_address, device_key: dkey };
    try { localStorage.setItem("vip_portal_auth", JSON.stringify(PORTAL_AUTH)); } catch (e) {}
    renderPortalDashboard(data);
  } catch (e) {
    errEl.textContent = e.message || "Could not connect to License Server.";
    errEl.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign In to Device Portal";
  }
}

function renderPortalDashboard(data) {
  document.getElementById("portal-login-box").style.display = "none";
  document.getElementById("portal-dashboard-box").style.display = "block";
  document.getElementById("portal-active-mac").textContent = `MAC: ${data.mac_address}`;

  let statusHtml = "";
  if (data.activated) {
    const tag = data.is_trial ? "🎁 7-Day Free Trial" : "✅ Active License";
    const exp = data.expires_at ? `Expires: ${data.expires_at.slice(0, 10)} (${data.days_remaining ?? "?"}d left)` : "Lifetime";
    statusHtml = `<strong style="color:#34d399;">${tag}</strong> • ${esc(exp)}`;
  } else {
    const actUrl = `activate.html?mac=${encodeURIComponent(data.mac_address)}&dkey=${encodeURIComponent(PORTAL_AUTH?.device_key || "")}`;
    statusHtml = `<strong style="color:#fbbf24;">Not Activated Yet</strong> • Pre-load playlists below or <a href="${actUrl}" class="btn btn-primary btn-sm" style="margin-left:8px;padding:4px 12px;font-size:12px;">⚡ Pay / Activate</a>`;
  }
  document.getElementById("portal-active-status").innerHTML = statusHtml;
  renderPortalPlaylists(data.playlists || []);
}

function switchPortalPlMode(mode) {
  return setPortalPlaylistMode(mode);
}

function setPortalPlaylistMode(mode) {
  PORTAL_PL_MODE = mode === "m3u" ? "m3u" : "xtream";
  document.getElementById("portal-tab-xtream")?.classList.toggle("active", PORTAL_PL_MODE === "xtream");
  document.getElementById("portal-tab-m3u")?.classList.toggle("active", PORTAL_PL_MODE === "m3u");
  const xt = document.getElementById("portal-fields-xtream");
  const m3 = document.getElementById("portal-fields-m3u");
  if (xt) xt.style.display = PORTAL_PL_MODE === "xtream" ? "block" : "none";
  if (m3) m3.style.display = PORTAL_PL_MODE === "m3u" ? "block" : "none";
}

let PORTAL_PLAYLISTS = [];
let EDITING_PLAYLIST_ID = null;

function renderPortalPlaylists(playlists) {
  PORTAL_PLAYLISTS = Array.isArray(playlists) ? playlists : [];
  const listEl = document.getElementById("portal-playlist-list");
  if (PORTAL_PLAYLISTS.length === 0) {
    listEl.innerHTML = `<div class="empty-note">No playlists saved for this MAC yet. Add an Xtream Codes or M3U playlist on the right.</div>`;
    return;
  }

  listEl.innerHTML = PORTAL_PLAYLISTS.map(p => {
    const ptype = (p.playlist_type || (p.m3u_url ? "m3u" : "xtream")).toLowerCase();
    const badge = ptype === "m3u"
      ? `<span class="pl-badge pl-badge-m3u">M3U</span>`
      : `<span class="pl-badge pl-badge-xtream">XTREAM</span>`;
    const meta = ptype === "m3u"
      ? esc(p.m3u_url || p.server_url)
      : `${esc(p.server_url)} &bull; User: ${esc(p.username)} &bull; Pass: ${esc(p.password || "")}`;
    return `
      <div class="pl-row">
        <div style="min-width:0; flex:1;">
          ${badge}<strong>${esc(p.playlist_name)}</strong>
          <div class="pl-meta" style="word-break:break-all; white-space:normal;">${meta}</div>
        </div>
        <div style="display:flex; gap:6px; flex-shrink:0;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="portalEditPlaylist(${p.id})">Edit</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="portalDeletePlaylist(${p.id})">Delete</button>
        </div>
      </div>
    `;
  }).join("");
}

function portalEditPlaylist(id) {
  const p = PORTAL_PLAYLISTS.find(item => String(item.id) === String(id));
  if (!p) return;
  EDITING_PLAYLIST_ID = p.id;
  const ptype = (p.playlist_type || (p.m3u_url ? "m3u" : "xtream")).toLowerCase();
  setPortalPlaylistMode(ptype);
  const nameEl = document.getElementById("pl-name");
  if (nameEl) nameEl.value = p.playlist_name || "";
  if (ptype === "m3u") {
    const m3uEl = document.getElementById("pl-m3u-url");
    if (m3uEl) m3uEl.value = p.m3u_url || p.server_url || "";
  } else {
    const urlEl = document.getElementById("pl-url");
    const userEl = document.getElementById("pl-user");
    const passEl = document.getElementById("pl-pass");
    if (urlEl) urlEl.value = p.server_url || "";
    if (userEl) userEl.value = p.username || "";
    if (passEl) passEl.value = p.password || "";
  }
  const submitBtn = document.querySelector("#portal-dashboard-box button[type='submit']");
  if (submitBtn) submitBtn.textContent = "Save Changes";
  nameEl?.scrollIntoView({ behavior: "smooth", block: "center" });
}

function portalCancelEdit() {
  EDITING_PLAYLIST_ID = null;
  document.getElementById("pl-name").value = "";
  if (document.getElementById("pl-url")) document.getElementById("pl-url").value = "";
  if (document.getElementById("pl-user")) document.getElementById("pl-user").value = "";
  if (document.getElementById("pl-pass")) document.getElementById("pl-pass").value = "";
  if (document.getElementById("pl-m3u-url")) document.getElementById("pl-m3u-url").value = "";
  const submitBtn = document.querySelector("#portal-dashboard-box button[type='submit']");
  if (submitBtn) submitBtn.textContent = "+ Save Playlist to Device";
}

async function portalAddPlaylist(e) {
  if (e && typeof e.preventDefault === "function") e.preventDefault();
  if (!PORTAL_AUTH) return;
  const msgEl = document.getElementById("portal-pl-msg");
  msgEl.style.display = "none";

  const name = document.getElementById("pl-name").value.trim();
  const payload = {
    mac_address: PORTAL_AUTH.mac_address,
    device_key: PORTAL_AUTH.device_key,
    playlist_name: name || (PORTAL_PL_MODE === "m3u" ? "M3U Playlist" : "My Playlist"),
    playlist_type: PORTAL_PL_MODE,
  };

  if (PORTAL_PL_MODE === "m3u") {
    payload.m3u_url = (document.getElementById("pl-m3u-url")?.value || "").trim();
  } else {
    payload.server_url = document.getElementById("pl-url").value.trim();
    payload.username = document.getElementById("pl-user").value.trim();
    payload.password = document.getElementById("pl-pass").value.trim();
  }

  try {
    const res = await fetch(`${API}/api/v1/portal/playlists/add`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Could not save playlist.");

    if (EDITING_PLAYLIST_ID !== null) {
      await fetch(`${API}/api/v1/portal/playlists/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mac_address: PORTAL_AUTH.mac_address,
          device_key: PORTAL_AUTH.device_key,
          playlist_id: EDITING_PLAYLIST_ID,
        }),
      });
    }

    const wasEditing = EDITING_PLAYLIST_ID !== null;
    portalCancelEdit();
    msgEl.textContent = wasEditing
      ? "Playlist updated! Click Sync or restart Koko Player on your device to load it."
      : "Playlist saved! Click Sync or restart Koko Player on your device to load it.";
    msgEl.style.display = "block";
    await refreshPortalPlaylists();
  } catch (e) {
    msgEl.textContent = e.message;
    msgEl.style.display = "block";
  }
}

async function portalDeletePlaylist(id) {
  if (!PORTAL_AUTH || !confirm("Remove this playlist from your device?")) return;
  await fetch(`${API}/api/v1/portal/playlists/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mac_address: PORTAL_AUTH.mac_address,
      device_key: PORTAL_AUTH.device_key,
      playlist_id: id,
    }),
  });
  await refreshPortalPlaylists();
}

async function refreshPortalPlaylists() {
  if (!PORTAL_AUTH) return;
  const res = await fetch(`${API}/api/v1/portal/playlists/list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(PORTAL_AUTH),
  });
  const data = await res.json();
  renderPortalPlaylists(data.playlists || []);
}

function portalSignOut() {
  PORTAL_AUTH = null;
  try { localStorage.removeItem("vip_portal_auth"); } catch (e) {}
  document.getElementById("portal-dashboard-box").style.display = "none";
  document.getElementById("portal-login-box").style.display = "block";
}

// ==================== LEAVE AN EMAIL / CONTACT MESSAGE ====================
async function submitContactMessage() {
  const fb = document.getElementById("contact-feedback");
  const btn = document.getElementById("btn-contact-submit");
  fb.style.display = "none";
  btn.disabled = true;
  btn.textContent = "Sending...";

  const payload = {
    name: document.getElementById("c-name").value.trim(),
    email: document.getElementById("c-email").value.trim(),
    mac_address: document.getElementById("c-mac").value.trim(),
    subject: document.getElementById("c-subject").value,
    message: document.getElementById("c-message").value.trim(),
  };

  try {
    const res = await fetch(`${API}/api/v1/contact/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Could not send message.");

    document.getElementById("c-message").value = "";
    fb.textContent = data.message || "Message sent! We will reply to your email shortly.";
    fb.style.display = "block";
  } catch (e) {
    const mailto = `mailto:${encodeURIComponent(CFG.supportEmail || "support@yourdomain.com")}?subject=${encodeURIComponent(payload.subject)}&body=${encodeURIComponent(payload.message + (payload.mac_address ? "\nMAC: " + payload.mac_address : ""))}`;
    fb.innerHTML = `Could not reach server directly. <a href="${mailto}">Click here to send via your Email App</a>.`;
    fb.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "✉ Send Message";
  }
}

// ==================== FLOATING REAL-TIME LIVE CHAT ====================
function openLiveChat() {
  const w = document.getElementById("chat-widget");
  if (w) w.style.display = "flex";
  startChatPoller();
}

function toggleLiveChat() {
  const w = document.getElementById("chat-widget");
  if (!w) return;
  const opening = w.style.display === "none" || !w.style.display;
  w.style.display = opening ? "flex" : "none";
  if (opening) {
    startChatPoller();
    if (CHAT_SESSION_ID) pollLiveChatMessages();
  } else if (CHAT_POLL_TIMER) {
    clearInterval(CHAT_POLL_TIMER);
    CHAT_POLL_TIMER = null;
  }
}

function startChatPoller() {
  if (CHAT_POLL_TIMER) clearInterval(CHAT_POLL_TIMER);
  CHAT_POLL_TIMER = setInterval(() => {
    if (CHAT_SESSION_ID) pollLiveChatMessages();
  }, 3000);
}

async function sendLiveChatMessage() {
  const inp = document.getElementById("chat-input");
  const text = (inp ? inp.value : "").trim();
  if (!text) return;
  inp.value = "";

  const name = (document.getElementById("chat-visitor-name")?.value || "").trim() || "Visitor";
  const mac = (document.getElementById("chat-visitor-mac")?.value || "").trim();

  try {
    const res = await fetch(`${API}/api/v1/chat/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: CHAT_SESSION_ID,
        visitor_name: name,
        mac_address: mac,
        message: text,
      }),
    });
    const data = await res.json();
    if (data.ok && data.session_id) {
      CHAT_SESSION_ID = data.session_id;
      localStorage.setItem("vip_site_chat_sid", CHAT_SESSION_ID);
      renderChatMessages(data.messages || []);
      startChatPoller();
    }
  } catch (e) {
    appendLocalChatMsg("system", "Live chat server is currently offline. Please leave a message in the Contact section above.");
  }
}

async function pollLiveChatMessages() {
  if (!CHAT_SESSION_ID) return;
  try {
    const res = await fetch(`${API}/api/v1/chat/messages?session_id=${encodeURIComponent(CHAT_SESSION_ID)}`);
    const data = await res.json();
    if (Array.isArray(data.messages) && data.messages.length > 0) {
      renderChatMessages(data.messages);
    }
  } catch (e) {}
}

function renderChatMessages(msgs) {
  const box = document.getElementById("chat-messages");
  if (!box) return;
  box.innerHTML = msgs.map(m => `<div class="chat-msg ${esc(m.sender)}">${esc(m.message)}</div>`).join("");
  box.scrollTop = box.scrollHeight;
}

function appendLocalChatMsg(sender, text) {
  const box = document.getElementById("chat-messages");
  if (!box) return;
  const div = document.createElement("div");
  div.className = `chat-msg ${sender}`;
  div.textContent = text;
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

// ==================== CHECKOUT, PAYPAL & PARTNER REFERRAL TRACKING ====================
async function initReferralAndCheckoutConfig() {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlRef = (params.get("ref") || "").trim().toUpperCase();
    if (urlRef) {
      localStorage.setItem("vip_partner_ref", urlRef);
    }
    ACTIVE_REF_CODE = urlRef || localStorage.getItem("vip_partner_ref") || "";

    const res = await fetch(`${API}/api/v1/checkout/config?ref=${encodeURIComponent(ACTIVE_REF_CODE)}`);
    const data = await res.json();
    if (data && data.ok) {
      CHECKOUT_CFG = data;
      const py = `$${Number(data.price_yearly || 7.99).toFixed(2)}`;
      const pl = `$${Number(data.price_lifetime || 14.99).toFixed(2)}`;
      if (document.getElementById("price-yearly")) document.getElementById("price-yearly").textContent = py;
      if (document.getElementById("price-lifetime")) document.getElementById("price-lifetime").textContent = pl;
      if (document.getElementById("co-price-yearly")) document.getElementById("co-price-yearly").textContent = py;
      if (document.getElementById("co-price-lifetime")) document.getElementById("co-price-lifetime").textContent = pl;

      const merch = data.merchant_statement_name || "Parasyte Inn";
      ["footer-merchant-name", "co-merchant-name", "co-rec-merchant"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = merch;
      });

      if (data.crypto_network && document.getElementById("co-crypto-net")) {
        document.getElementById("co-crypto-net").textContent = data.crypto_network;
      }
      if (data.crypto_wallet && document.getElementById("co-crypto-addr")) {
        document.getElementById("co-crypto-addr").textContent = data.crypto_wallet;
      }

      const banner = document.getElementById("co-partner-banner");
      if (data.partner) {
        ACTIVE_REF_CODE = data.partner.ref_code;
      }
      if (banner) {
        banner.style.display = "none";
      }
    }
  } catch (e) {}
}

function openCheckoutModal(plan = "yearly") {
  document.getElementById("co-error").style.display = "none";
  document.getElementById("co-receipt-box").style.display = "none";
  document.getElementById("co-form-box").style.display = "block";

  if (PORTAL_AUTH) {
    const macEl = document.getElementById("co-mac");
    const dkEl = document.getElementById("co-dkey");
    if (macEl && !macEl.value.trim()) macEl.value = PORTAL_AUTH.mac_address || "";
    if (dkEl && !dkEl.value.trim()) dkEl.value = PORTAL_AUTH.device_key || "";
  }
  const refEl = document.getElementById("co-ref");
  if (refEl) {
    const refGroup = refEl.closest(".field-group") || refEl.parentElement;
    if (ACTIVE_REF_CODE) {
      refEl.value = "";
      if (refGroup) refGroup.style.display = "none";
    } else if (refGroup) {
      refGroup.style.display = "";
    }
  }

  selectCheckoutPlan(plan);
  setCheckoutMethod("paypal");
  document.getElementById("checkout-modal").style.display = "flex";
  preparePayPalOrDemoUI();
}

function closeCheckoutModal() {
  document.getElementById("checkout-modal").style.display = "none";
}

function selectCheckoutPlan(plan) {
  CHECKOUT_PLAN = plan === "lifetime" ? "lifetime" : "yearly";
  document.getElementById("co-plan-yearly")?.classList.toggle("active", CHECKOUT_PLAN === "yearly");
  document.getElementById("co-plan-lifetime")?.classList.toggle("active", CHECKOUT_PLAN === "lifetime");
}

function setCheckoutMethod(method) {
  CHECKOUT_METHOD = method === "crypto" ? "crypto" : "paypal";
  document.getElementById("co-tab-paypal")?.classList.toggle("active", CHECKOUT_METHOD === "paypal");
  document.getElementById("co-tab-crypto")?.classList.toggle("active", CHECKOUT_METHOD === "crypto");
  document.getElementById("co-method-paypal").style.display = CHECKOUT_METHOD === "paypal" ? "block" : "none";
  document.getElementById("co-method-crypto").style.display = CHECKOUT_METHOD === "crypto" ? "block" : "none";
  document.getElementById("co-error").style.display = "none";
}

function getCheckoutFields() {
  const mac = (document.getElementById("co-mac")?.value || "").trim();
  const dkey = (document.getElementById("co-dkey")?.value || "").trim();
  const email = (document.getElementById("co-email")?.value || "").trim();
  const ref = (document.getElementById("co-ref")?.value || ACTIVE_REF_CODE || "").trim().toUpperCase();
  return { mac_address: mac, device_key: dkey, customer_email: email, ref_code: ref, plan: CHECKOUT_PLAN };
}

function showCheckoutError(msg) {
  const errEl = document.getElementById("co-error");
  if (errEl) {
    errEl.textContent = msg;
    errEl.style.display = "block";
  }
}

function showCheckoutReceipt(res, isPending = false) {
  document.getElementById("co-form-box").style.display = "none";
  document.getElementById("co-receipt-box").style.display = "block";
  document.getElementById("co-rec-heading").textContent = isPending ? "Transfer Submitted!" : "MAC Activated Instantly!";
  document.getElementById("co-rec-sub").textContent = isPending
    ? (res.message || "Your MAC will unlock automatically as soon as your transfer is verified.")
    : "Open Koko Player on your device — your MAC is now unlocked!";
  document.getElementById("co-rec-order").textContent = res.order_code || "—";
  document.getElementById("co-rec-mac").textContent = res.mac_address || "—";
  document.getElementById("co-rec-key").textContent = res.license_key || (isPending ? "Pending Confirmation" : "Active");
  if (res.merchant_statement_name) {
    document.getElementById("co-rec-merchant").textContent = res.merchant_statement_name;
  }
}

async function preparePayPalOrDemoUI() {
  if (!CHECKOUT_CFG) {
    await initReferralAndCheckoutConfig();
  }
  const ppBox = document.getElementById("paypal-buttons-container");
  const demoBox = document.getElementById("co-demo-sandbox-box");

  if (CHECKOUT_CFG && CHECKOUT_CFG.paypal_configured && CHECKOUT_CFG.paypal_client_id) {
    if (demoBox) demoBox.style.display = "none";
    await ensurePayPalSdkAndButtons(CHECKOUT_CFG.paypal_client_id);
  } else {
    if (ppBox) ppBox.innerHTML = "";
    if (demoBox) demoBox.style.display = "block";
  }
}

function ensurePayPalSdkAndButtons(clientId) {
  return new Promise((resolve) => {
    if (window.paypal && PAYPAL_SDK_LOADED_FOR === clientId) {
      renderPayPalButtonsOnce();
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&intent=capture`;
    script.onload = () => {
      PAYPAL_SDK_LOADED_FOR = clientId;
      PAYPAL_BUTTONS_RENDERED = false;
      renderPayPalButtonsOnce();
      resolve();
    };
    script.onerror = () => {
      showCheckoutError("Could not load PayPal Checkout SDK. Please check your PayPal Client ID.");
      resolve();
    };
    document.head.appendChild(script);
  });
}

function renderPayPalButtonsOnce() {
  if (PAYPAL_BUTTONS_RENDERED || !window.paypal) return;
  const container = document.getElementById("paypal-buttons-container");
  if (!container) return;
  container.innerHTML = "";
  PAYPAL_BUTTONS_RENDERED = true;

  let currentOrderCode = "";
  window.paypal.Buttons({
    createOrder: async () => {
      document.getElementById("co-error").style.display = "none";
      const payload = getCheckoutFields();
      const res = await fetch(`${API}/api/v1/checkout/paypal/create-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showCheckoutError(data.error || "Could not create PayPal order.");
        throw new Error(data.error || "createOrder failed");
      }
      currentOrderCode = data.order_code;
      return data.paypal_order_id;
    },
    onApprove: async (data) => {
      const res = await fetch(`${API}/api/v1/checkout/paypal/capture-order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_code: currentOrderCode,
          paypal_order_id: data.orderID,
        }),
      });
      const cap = await res.json();
      if (!res.ok || !cap.ok) {
        showCheckoutError(cap.error || "Payment capture verification failed.");
        return;
      }
      showCheckoutReceipt(cap, false);
    },
    onError: (err) => {
      console.warn("PayPal error:", err);
    },
  }).render("#paypal-buttons-container");
}

async function runDemoSandboxPayment() {
  const btn = document.getElementById("btn-co-demo-pay");
  document.getElementById("co-error").style.display = "none";
  const payload = getCheckoutFields();
  if (!payload.mac_address) {
    showCheckoutError("Please enter your app MAC Address first.");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Processing Sandbox Payment...";
  try {
    const createRes = await fetch(`${API}/api/v1/checkout/paypal/create-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const created = await createRes.json();
    if (!createRes.ok || !created.ok) throw new Error(created.error || "Could not start order.");

    const capRes = await fetch(`${API}/api/v1/checkout/paypal/capture-order`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_code: created.order_code,
        paypal_order_id: created.paypal_order_id,
      }),
    });
    const captured = await capRes.json();
    if (!capRes.ok || !captured.ok) throw new Error(captured.error || "Could not capture order.");
    showCheckoutReceipt(captured, false);
  } catch (e) {
    showCheckoutError(e.message || "Payment test failed.");
  } finally {
    btn.disabled = false;
    btn.textContent = "💳 Pay & Auto-Activate MAC Now (Sandbox Test)";
  }
}

async function submitCryptoOrder() {
  const btn = document.getElementById("btn-co-crypto-submit");
  document.getElementById("co-error").style.display = "none";
  const payload = getCheckoutFields();
  payload.tx_hash = (document.getElementById("co-tx-hash")?.value || "").trim();

  btn.disabled = true;
  btn.textContent = "Submitting...";
  try {
    const res = await fetch(`${API}/api/v1/checkout/crypto/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Could not submit order.");
    document.getElementById("co-tx-hash").value = "";
    showCheckoutReceipt(data, true);
  } catch (e) {
    showCheckoutError(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Submit Transfer & Request Activation";
  }
}
