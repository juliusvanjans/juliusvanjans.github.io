/**
 * Koko Player — Isolated Partner & Reseller Portal Controller
 * Zero access to owner payment settings, PayPal keys, or non-partner customers.
 */

const R_CFG = window.SITE_CONFIG || {};
const R_API = (R_CFG.apiBaseUrl || "http://localhost:8095").replace(/\/+$/, "");

let RESELLER_TOKEN = localStorage.getItem("vip_reseller_token") || "";
let RESELLER_DEVICES = [];
let RPM_MAC = "";
let RPM_MODE = "xtream";

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

document.addEventListener("DOMContentLoaded", () => {
  if (R_CFG.brandName) {
    document.querySelectorAll("[data-brand]").forEach(el => { el.textContent = R_CFG.brandName; });
  }
  if (RESELLER_TOKEN) {
    loadResellerDashboard();
  }
});

async function resFetch(path, options = {}) {
  const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
  if (RESELLER_TOKEN) headers["X-Reseller-Token"] = RESELLER_TOKEN;
  const res = await fetch(`${R_API}${path}`, Object.assign({}, options, { headers }));
  if (res.status === 401 && path !== "/api/v1/reseller/login") {
    resellerLogout();
    throw new Error("Session expired. Please sign in again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

async function resellerLogin() {
  const username = document.getElementById("res-login-user").value.trim();
  const password = document.getElementById("res-login-pass").value;
  const errEl = document.getElementById("res-login-err");
  const btn = document.getElementById("btn-res-login");
  errEl.style.display = "none";
  btn.disabled = true;
  btn.textContent = "Signing In...";

  try {
    const data = await resFetch("/api/v1/reseller/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    RESELLER_TOKEN = data.token;
    localStorage.setItem("vip_reseller_token", RESELLER_TOKEN);
    await loadResellerDashboard();
  } catch (e) {
    errEl.textContent = e.message || "Could not sign in.";
    errEl.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign In to Partner Dashboard";
  }
}

function resellerLogout() {
  RESELLER_TOKEN = "";
  localStorage.removeItem("vip_reseller_token");
  document.getElementById("res-dash-view").style.display = "none";
  document.getElementById("btn-res-logout").style.display = "none";
  document.getElementById("res-login-view").style.display = "block";
}

function buildReferralUrl(refCode) {
  const base = window.location.origin + window.location.pathname.replace(/reseller\.html$/i, "index.html");
  return `${base}?ref=${encodeURIComponent(refCode)}#pricing`;
}

function copyReferralLink() {
  const txt = document.getElementById("res-referral-url")?.textContent?.trim();
  if (txt) {
    navigator.clipboard?.writeText(txt).catch(() => {});
    alert("Referral link copied to clipboard!");
  }
}

async function loadResellerDashboard() {
  try {
    const data = await resFetch("/api/v1/reseller/dashboard");
    document.getElementById("res-login-view").style.display = "none";
    document.getElementById("res-dash-view").style.display = "block";
    document.getElementById("btn-res-logout").style.display = "inline-flex";

    const p = data.profile || {};
    const st = data.stats || {};
    document.getElementById("res-brand-title").textContent = p.brand_name || p.username;
    document.getElementById("res-comm-badge").textContent = `${p.commission_pct}%`;
    document.getElementById("res-comm-inline").textContent = `${p.commission_pct}%`;
    document.getElementById("res-ref-code-display").textContent = p.ref_code;
    document.getElementById("res-referral-url").textContent = buildReferralUrl(p.ref_code);

    document.getElementById("rk-credits").textContent = p.credits ?? 0;
    document.getElementById("rk-sales").textContent = st.referred_sales_count ?? 0;
    document.getElementById("rk-volume").textContent = `$${Number(st.referred_sales_volume || 0).toFixed(2)} total sales volume`;
    document.getElementById("rk-unpaid").textContent = `$${Number(st.commission_unpaid || 0).toFixed(2)}`;
    document.getElementById("rk-earned-paid").textContent = `Earned: $${Number(st.commission_earned || 0).toFixed(2)} • Paid: $${Number(st.commission_paid || 0).toFixed(2)}`;
    document.getElementById("rk-devices").textContent = st.managed_devices_count ?? 0;

    renderReferredOrders(data.referred_orders || []);
    RESELLER_DEVICES = data.devices || [];
    renderResellerDevices();
  } catch (e) {
    resellerLogout();
  }
}

function renderReferredOrders(orders) {
  const tbody = document.getElementById("res-tbody-orders");
  if (!orders.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="color:var(--muted); text-align:center; padding:22px;">No referred sales yet. Share your link above to start earning!</td></tr>`;
    return;
  }
  tbody.innerHTML = orders.map(o => `
    <tr>
      <td><strong style="font-family:Consolas,monospace;">${esc(o.order_code)}</strong></td>
      <td style="font-family:Consolas,monospace;">${esc(o.mac_masked)}</td>
      <td>${esc(o.plan === "lifetime" ? "Lifetime" : "1 Year")}</td>
      <td>$${Number(o.sale_amount || 0).toFixed(2)}</td>
      <td><strong style="color:#34d399;">+$${Number(o.commission_amount || 0).toFixed(2)}</strong> <span style="color:var(--muted); font-size:11px;">(${o.commission_pct}%)</span></td>
      <td style="color:var(--muted); font-size:12px;">${esc((o.completed_at || "").slice(0, 10))}</td>
    </tr>
  `).join("");
}

function renderResellerDevices() {
  const tbody = document.getElementById("res-tbody-devices");
  const q = (document.getElementById("res-device-search")?.value || "").trim().toLowerCase();
  const filtered = q
    ? RESELLER_DEVICES.filter(d => (d.mac_address || "").toLowerCase().includes(q) || (d.customer_name || "").toLowerCase().includes(q))
    : RESELLER_DEVICES;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="color:var(--muted); text-align:center; padding:22px;">No matching customer devices found.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(d => {
    const activeOk = d.lic_status === "active" && !d.expired;
    const badge = activeOk ? `<span class="pill-ok">Active</span>` : `<span class="pill-exp">${d.expired ? "Expired" : esc(d.lic_status)}</span>`;
    const expTxt = d.expires_at ? `${esc(d.expires_at.slice(0, 10))} (${d.days_remaining ?? 0}d)` : "Lifetime";
    return `
      <tr>
        <td style="font-family:Consolas,monospace; font-weight:700; color:#93c5fd;">${esc(d.mac_address)}</td>
        <td>${esc(d.customer_name || "—")}</td>
        <td>${badge}</td>
        <td>${expTxt}</td>
        <td>${d.playlist_count || 0} playlist(s)</td>
        <td>
          <button type="button" class="btn btn-secondary btn-sm" onclick="openResellerPlaylistModal('${esc(d.mac_address)}')">Manage Playlists</button>
        </td>
      </tr>
    `;
  }).join("");
}

function toggleResellerPreloadFields() {
  const mode = document.getElementById("ra-pl-type").value;
  document.getElementById("ra-pl-xtream").style.display = mode === "xtream" ? "block" : "none";
  document.getElementById("ra-pl-m3u").style.display = mode === "m3u" ? "block" : "none";
}

async function resellerActivateMac() {
  const errEl = document.getElementById("ra-err");
  const okEl = document.getElementById("ra-ok");
  const btn = document.getElementById("btn-ra-submit");
  errEl.style.display = "none";
  okEl.style.display = "none";

  const payload = {
    mac_address: document.getElementById("ra-mac").value.trim(),
    device_key: document.getElementById("ra-dkey").value.trim(),
    customer_name: document.getElementById("ra-customer").value.trim(),
    plan: document.getElementById("ra-plan").value,
    playlist_type: document.getElementById("ra-pl-type").value,
    server_url: document.getElementById("ra-server").value.trim(),
    playlist_username: document.getElementById("ra-user").value.trim(),
    playlist_password: document.getElementById("ra-pass").value.trim(),
    m3u_url: document.getElementById("ra-m3u").value.trim(),
  };

  btn.disabled = true;
  btn.textContent = "Activating...";
  try {
    const res = await resFetch("/api/v1/reseller/activate-mac", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    document.getElementById("ra-mac").value = "";
    document.getElementById("ra-dkey").value = "";
    document.getElementById("ra-customer").value = "";
    await loadResellerDashboard();
    okEl.textContent = `Activated MAC ${res.mac_address} (${res.plan === "lifetime" ? "Lifetime" : "1 Year"})! Credits remaining: ${res.credits_remaining}.`;
    okEl.style.display = "block";
  } catch (e) {
    errEl.textContent = e.message;
    errEl.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "Activate Customer MAC Now";
  }
}

// ==================== MANAGE CUSTOMER PLAYLISTS MODAL ====================
async function openResellerPlaylistModal(mac) {
  RPM_MAC = mac;
  document.getElementById("rpm-mac").textContent = mac;
  document.getElementById("rpm-msg").style.display = "none";
  document.getElementById("res-pl-modal").style.display = "flex";
  await refreshRpmList();
}

function closeResellerPlaylistModal() {
  document.getElementById("res-pl-modal").style.display = "none";
}

function setRpmMode(mode) {
  RPM_MODE = mode === "m3u" ? "m3u" : "xtream";
  document.getElementById("rpm-tab-xtream").classList.toggle("active", RPM_MODE === "xtream");
  document.getElementById("rpm-tab-m3u").classList.toggle("active", RPM_MODE === "m3u");
  document.getElementById("rpm-fields-xtream").style.display = RPM_MODE === "xtream" ? "block" : "none";
  document.getElementById("rpm-fields-m3u").style.display = RPM_MODE === "m3u" ? "block" : "none";
}

async function refreshRpmList() {
  const listEl = document.getElementById("rpm-list");
  listEl.innerHTML = `<div class="empty-note">Loading...</div>`;
  try {
    const data = await resFetch("/api/v1/reseller/playlists/list", {
      method: "POST",
      body: JSON.stringify({ mac_address: RPM_MAC }),
    });
    const pls = data.playlists || [];
    if (!pls.length) {
      listEl.innerHTML = `<div class="empty-note">No playlists pushed to this MAC yet.</div>`;
      return;
    }
    listEl.innerHTML = pls.map(p => {
      const ptype = (p.playlist_type || "xtream").toLowerCase();
      const badge = ptype === "m3u"
        ? `<span class="pl-badge pl-badge-m3u">M3U</span>`
        : `<span class="pl-badge pl-badge-xtream">XTREAM</span>`;
      const meta = ptype === "m3u" ? esc(p.m3u_url || p.server_url) : `${esc(p.server_url)} • ${esc(p.username)}`;
      return `
        <div class="pl-row">
          <div style="min-width:0; overflow:hidden;">
            ${badge}<strong>${esc(p.playlist_name)}</strong>
            <div class="pl-meta" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${meta}</div>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="deleteRpmPlaylist(${p.id})">Delete</button>
        </div>
      `;
    }).join("");
  } catch (e) {
    listEl.innerHTML = `<div class="alert-error">${esc(e.message)}</div>`;
  }
}

async function submitRpmPlaylist() {
  const msgEl = document.getElementById("rpm-msg");
  msgEl.style.display = "none";
  const payload = {
    mac_address: RPM_MAC,
    playlist_name: document.getElementById("rpm-name").value.trim(),
    playlist_type: RPM_MODE,
    server_url: document.getElementById("rpm-url").value.trim(),
    username: document.getElementById("rpm-user").value.trim(),
    password: document.getElementById("rpm-pass").value.trim(),
    m3u_url: document.getElementById("rpm-m3u").value.trim(),
  };
  try {
    await resFetch("/api/v1/reseller/playlists/add", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    document.getElementById("rpm-name").value = "";
    document.getElementById("rpm-url").value = "";
    document.getElementById("rpm-user").value = "";
    document.getElementById("rpm-pass").value = "";
    document.getElementById("rpm-m3u").value = "";
    await refreshRpmList();
    loadResellerDashboard();
  } catch (e) {
    msgEl.textContent = e.message;
    msgEl.style.display = "block";
  }
}

async function deleteRpmPlaylist(id) {
  if (!confirm("Remove this playlist from the customer's device?")) return;
  await resFetch("/api/v1/reseller/playlists/delete", {
    method: "POST",
    body: JSON.stringify({ mac_address: RPM_MAC, playlist_id: id }),
  });
  await refreshRpmList();
  loadResellerDashboard();
}
