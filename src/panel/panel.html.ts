export const PANEL_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Repuestos Agent Core — Panel Omnicanal</title>
  <link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🔧</text></svg>" />
  <script src="/socket.io/socket.io.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b141a; color: #e9edef; min-height: 100vh; }
    .hidden { display: none !important; }
    .auth-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .auth-card { width: 100%; max-width: 440px; background: #111b21; border: 1px solid #222e35; border-radius: 14px; padding: 24px; }
    .auth-tabs { display: flex; gap: 8px; margin-bottom: 18px; }
    .auth-tab { flex: 1; padding: 9px; border-radius: 8px; border: 1px solid #2a3942; background: #202c33; color: #8696a0; cursor: pointer; font-weight: 600; font-size: 13px; }
    .auth-tab.active { background: #00a884; color: #111b21; border-color: #00a884; }
    label { display: block; font-size: 12px; color: #8696a0; margin: 10px 0 4px; }
    input, select, textarea { width: 100%; background: #202c33; border: 1px solid #2a3942; border-radius: 8px; padding: 9px 11px; color: #e9edef; font-size: 13px; outline: none; }
    input:focus, select:focus, textarea:focus { border-color: #00a884; }
    .btn { background: #00a884; color: #111b21; border: none; border-radius: 8px; padding: 9px 14px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn-sec { background: #2a3942; color: #e9edef; }
    .btn-danger { background: #991b1b; color: #fecaca; }
    .btn:disabled { opacity: 0.5; cursor: wait; }
    .err { margin-top: 10px; color: #f87171; font-size: 12px; }
    .ok-msg { margin-top: 10px; color: #34d399; font-size: 12px; }

    .topbar { background: #202c33; border-bottom: 1px solid #222e35; padding: 12px 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .nav { display: flex; gap: 8px; flex-wrap: wrap; padding: 10px 18px; background: #111b21; border-bottom: 1px solid #222e35; }
    .nav-btn { background: #202c33; color: #aebac1; border: 1px solid #2a3942; border-radius: 8px; padding: 7px 13px; font-size: 13px; cursor: pointer; font-weight: 600; }
    .nav-btn.active { background: #00a884; color: #111b21; border-color: #00a884; }
    .main { padding: 18px; max-width: 1280px; margin: 0 auto; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    @media (max-width: 900px) { .grid-2 { grid-template-columns: 1fr; } }
    .card { background: #111b21; border: 1px solid #222e35; border-radius: 12px; padding: 16px; }
    .card h2 { font-size: 14px; color: #00a884; margin-bottom: 10px; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .pill { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 600; background: #202c33; color: #34d399; border: 1px solid #2a3942; }
    .list-item { padding: 10px; border-bottom: 1px solid #222e35; cursor: pointer; }
    .list-item:hover { background: #182229; }
    .list-item.selected { background: #202c33; border-left: 3px solid #00a884; }
    .chat-box { height: 360px; overflow-y: auto; background: #0b141a; border: 1px solid #222e35; border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
    .msg { max-width: 80%; padding: 8px 12px; border-radius: 8px; font-size: 13px; white-space: pre-wrap; }
    .msg.in { align-self: flex-start; background: #202c33; }
    .msg.out { align-self: flex-end; background: #005c4b; }
    .qr-img { max-width: 240px; border-radius: 10px; background: #fff; padding: 8px; margin-top: 10px; }
    .stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    .stat-box { background: #202c33; border-radius: 10px; padding: 12px; }
    .stat-val { font-size: 20px; font-weight: 700; color: #00a884; }
    .stat-lbl { font-size: 12px; color: #8696a0; }
    .bell-btn { position: relative; background: #2a3942; color: #e9edef; border: none; border-radius: 8px; padding: 7px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .bell-badge { background: #ef4444; color: #fff; border-radius: 999px; padding: 1px 6px; font-size: 11px; margin-left: 4px; }
    .purchase-banner { max-width: 1280px; margin: 14px auto 0; padding: 12px 16px; border-radius: 10px; background: #451a03; border: 1px solid #f59e0b; color: #fde68a; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .notif-drawer { max-width: 1280px; margin: 12px auto 0; background: #111b21; border: 1px solid #2a3942; border-radius: 10px; padding: 14px; max-height: 320px; overflow-y: auto; }
  </style>
</head>
<body>
  <div id="auth-view" class="auth-wrap">
    <div class="auth-card">
      <h1 style="font-size:18px;margin-bottom:4px;">Repuestos Agent Core</h1>
      <p style="font-size:12px;color:#8696a0;margin-bottom:14px;">Plataforma Omnicanal · Seguridad AppSec · Redis Bulk</p>
      <div class="auth-tabs">
        <button class="auth-tab active" id="tab-login-btn">Iniciar Sesión</button>
        <button class="auth-tab" id="tab-reg-btn">Registrar Local</button>
      </div>

      <form id="login-form">
        <label>Email</label>
        <input id="login-email" type="email" required placeholder="admin@repuestosdemo.com" />
        <label>Contraseña</label>
        <input id="login-pass" type="password" required placeholder="••••••••" />
        <button class="btn" style="width:100%;margin-top:14px;" type="submit">Entrar</button>
        <p style="font-size:11px;color:#8696a0;margin-top:10px;">Demo Admin: admin@repuestosdemo.com / AdminRepuestos2026!</p>
      </form>

      <form id="reg-form" class="hidden">
        <label>Nombre del Local / Casa de Repuestos</label>
        <input id="reg-biz" required placeholder="Repuestos El Guri" />
        <label>Tu Nombre Completo (Admin)</label>
        <input id="reg-name" required placeholder="Mauro Diaz" />
        <label>WhatsApp del Local (ej: 5491133231465)</label>
        <input id="reg-phone" required placeholder="5491133231465" />
        <label>Email</label>
        <input id="reg-email" type="email" required placeholder="tu@mail.com" />
        <label>Contraseña (mín. 8 caracteres)</label>
        <input id="reg-pass" type="password" minlength="8" required placeholder="••••••••" />
        <button class="btn" style="width:100%;margin-top:14px;" type="submit">Crear Local + Admin</button>
      </form>
      <div id="auth-msg" class="err"></div>
    </div>
  </div>

  <div id="app-view" class="hidden">
    <div class="topbar">
      <div>
        <strong id="hdr-biz">Local</strong>
        <span class="pill" id="hdr-role">ADMIN</span>
        <span style="font-size:12px;color:#8696a0;margin-left:6px;" id="hdr-user"></span>
      </div>
      <div class="row">
        <span class="pill" id="ws-pill" style="color:#8696a0;">WS: ...</span>
        <button class="bell-btn" id="notif-bell-btn">🔔 Alertas <span class="bell-badge hidden" id="notif-badge">0</span></button>
        <a href="/simulador" class="btn btn-sec" style="text-decoration:none;">Abrir Simulador</a>
        <button class="btn btn-sec" id="logout-btn">Salir</button>
      </div>
    </div>

    <div id="purchase-banner" class="purchase-banner hidden">
      <div id="purchase-banner-text" style="font-size:13px;line-height:1.4;"></div>
      <div class="row">
        <button class="btn" style="background:#f59e0b;color:#111b21;" id="claim-purchase-btn">Tomar Venta y Gestionar Cierre</button>
      </div>
    </div>

    <div id="notif-drawer" class="notif-drawer hidden">
      <div class="row" style="justify-content:space-between;margin-bottom:8px;">
        <strong style="font-size:13px;color:#00a884;">Notificaciones Persistentes (DB + WebSocket)</strong>
        <button class="btn btn-sec" id="read-all-btn">Marcar todas leídas</button>
      </div>
      <div id="notif-list"></div>
    </div>

    <div class="nav">
      <button class="nav-btn active" data-tab="inbox">1. Bandeja Omnicanal</button>
      <button class="nav-btn" data-tab="whatsapp">2. Mi WhatsApp en Vivo</button>
      <button class="nav-btn" data-tab="social">3. Instagram & Facebook</button>
      <button class="nav-btn" data-tab="team" id="nav-team-btn">4. Equipo (Vendedores)</button>
      <button class="nav-btn" data-tab="bulk">5. Excels (Productos + Empresa)</button>
    </div>

    <div class="main">
      <!-- TAB 1: INBOX -->
      <div id="tab-inbox" class="grid-2">
        <div class="card">
          <div class="row" style="justify-content:space-between;margin-bottom:8px;">
            <h2 style="margin:0;">Conversaciones</h2>
            <button class="btn btn-sec" id="refresh-conv-btn">Actualizar</button>
          </div>
          <div id="conv-list" style="max-height:430px;overflow-y:auto;"></div>
        </div>
        <div class="card">
          <div class="row" style="justify-content:space-between;margin-bottom:8px;">
            <h2 style="margin:0;" id="conv-title">Seleccioná un chat</h2>
            <div class="row">
              <button class="btn btn-sec hidden" id="download-ticket-btn" type="button">⬇ Descargar Ticket</button>
              <button class="btn btn-sec hidden" id="resume-bot-btn">Reactivar Bot</button>
            </div>
          </div>
          <div id="conv-ticket-box" class="hidden" style="background:#0b141a;border:1px solid #2a3942;border-radius:10px;padding:10px 12px;margin-bottom:10px;font-size:12px;line-height:1.5;"></div>
          <div id="conv-messages" class="chat-box"></div>
          <form id="reply-form" class="row">
            <input id="reply-input" placeholder="Responder como vendedor directo al cliente..." style="flex:1;" />
            <button class="btn" type="submit">Enviar</button>
          </form>
        </div>
      </div>

      <!-- TAB 2: WHATSAPP LIVE -->
      <div id="tab-whatsapp" class="grid-2 hidden">
        <div class="card">
          <h2>Vincular Mi WhatsApp (Evolution API)</h2>
          <div id="wa-status-info" style="font-size:13px;line-height:1.6;">Cargando...</div>
          <div class="row" style="margin-top:12px;">
            <button class="btn" id="wa-connect-btn">Generar QR / Conectar</button>
            <button class="btn btn-sec" id="wa-refresh-btn">Refrescar Estado</button>
            <button class="btn btn-danger hidden" id="wa-logout-btn">Desvincular</button>
          </div>
          <div id="wa-qr-box"></div>
          <hr style="border-color:#222e35;margin:14px 0;" />
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:#e9edef;">
            <input type="checkbox" id="self-test-chk" style="width:auto;" />
            <span>Modo Prueba desde mi propio WhatsApp (escribite en "Mensajes para mí" o usá #bot)</span>
          </label>
        </div>

        <div class="card">
          <h2>Enviar WhatsApp Directo de Prueba</h2>
          <form id="wa-test-form">
            <label>Número destino (con código país, ej: 5491133231465)</label>
            <input id="wa-test-phone" required placeholder="5491133231465" />
            <label>Mensaje</label>
            <textarea id="wa-test-text" rows="3" required>Hola! Prueba en vivo desde Repuestos Agent Core.</textarea>
            <button class="btn" style="margin-top:12px;" type="submit">Enviar WhatsApp Real</button>
          </form>
          <div id="wa-test-msg" class="ok-msg"></div>
        </div>
      </div>

      <!-- TAB 3: SOCIAL IG / FB -->
      <div id="tab-social" class="grid-2 hidden">
        <div class="card">
          <h2>Conectar Cuenta Instagram / Facebook (Por Usuario)</h2>
          <button class="btn btn-sec" id="meta-oauth-btn" style="width:100%;margin-bottom:12px;">Conectar con Login Oficial Meta (OAuth)</button>
          <form id="social-form">
            <label>Plataforma</label>
            <select id="soc-platform">
              <option value="INSTAGRAM">Instagram</option>
              <option value="FACEBOOK">Facebook</option>
            </select>
            <label>ID de Página / Cuenta IG (o @usuario)</label>
            <input id="soc-id" required placeholder="@repuestos.gba o 17841400000" />
            <label>Nombre visible</label>
            <input id="soc-name" placeholder="Instagram Oficial Repuestos" />
            <label>Email de la cuenta</label>
            <input id="soc-email" type="email" placeholder="redes@turepuesto.com" />
            <label>Contraseña (cifrada con AES-256-GCM en bóveda)</label>
            <input id="soc-pass" type="password" placeholder="••••••••" />
            <label>Page Access Token Meta (opcional para envío directo Graph API)</label>
            <input id="soc-token" placeholder="EAAB..." />
            <button class="btn" style="margin-top:12px;" type="submit">Guardar en Bóveda Cifrada</button>
          </form>
          <div id="social-msg" class="ok-msg"></div>
        </div>

        <div class="card">
          <h2>Cuentas Conectadas</h2>
          <div id="social-list"></div>
        </div>
      </div>

      <!-- TAB 4: TEAM -->
      <div id="tab-team" class="grid-2 hidden">
        <div class="card">
          <h2>Crear Usuario Vendedor</h2>
          <form id="user-form">
            <label>Nombre y Apellido</label>
            <input id="u-name" required placeholder="Carlos Vendedor" />
            <label>Email</label>
            <input id="u-email" type="email" required placeholder="carlos@turepuesto.com" />
            <label>Contraseña (mín. 8 caracteres)</label>
            <input id="u-pass" type="password" minlength="8" required />
            <label>WhatsApp del Vendedor</label>
            <input id="u-phone" placeholder="54911..." />
            <label>Rol</label>
            <select id="u-role">
              <option value="SELLER">Vendedor (SELLER)</option>
              <option value="ADMIN">Administrador (ADMIN)</option>
            </select>
            <button class="btn" style="margin-top:12px;" type="submit">Crear Usuario</button>
          </form>
          <div id="user-msg" class="ok-msg"></div>
        </div>

        <div class="card">
          <h2>Equipo del Local</h2>
          <div id="team-list"></div>
        </div>
      </div>

      <!-- TAB 5: BULK & METRICS -->
      <div id="tab-bulk" class="hidden">
        <div class="grid-2" style="margin-bottom:16px;">
          <div class="card">
            <h2>Excel #1: Productos / Catálogo (.xlsx Bulk SQL)</h2>
            <p style="font-size:12px;color:#8696a0;margin-bottom:10px;">Procesa miles de repuestos en lotes SQL de 1.000 registros vía cola BullMQ (SKU, Descripción, Marca, Precio, Stock).</p>
            <input id="bulk-excel-file" type="file" accept=".xlsx" />
            <div style="margin-top:12px;">
              <button class="btn btn-sec" id="seed-sample-btn" type="button">Cargar 16 Repuestos Demo (con Kits Complementarios)</button>
            </div>
            <div id="bulk-excel-msg" class="ok-msg"></div>
          </div>

          <div class="card">
            <div class="row" style="justify-content:space-between;margin-bottom:10px;">
              <h2 style="margin:0;">Excel #2: Info de la Empresa (.xlsx)</h2>
              <button class="btn btn-sec" id="download-company-tpl-btn" type="button">Descargar Plantilla</button>
            </div>
            <p style="font-size:12px;color:#8696a0;margin-bottom:10px;">Subí formas de pago, envíos, horarios, dirección, facturación, garantía o reglas del local (Col A: Tema, Col B: Detalle).</p>
            <input id="company-excel-file" type="file" accept=".xlsx" />
            <div id="company-excel-msg" class="ok-msg"></div>
            <div id="company-info-preview" style="margin-top:12px;font-size:12px;color:#aebac1;line-height:1.5;border-top:1px solid #222e35;padding-top:10px;"></div>
          </div>
        </div>

        <div class="card" style="margin-bottom:16px;">
          <div class="row" style="justify-content:space-between;margin-bottom:10px;">
            <h2 style="margin:0;">Dashboard Manual de Productos (<span id="cat-total-count">0</span>)</h2>
            <div class="row">
              <input id="cat-search-input" type="text" placeholder="Buscar SKU, repuesto o marca..." style="width:240px;" />
              <button class="btn btn-sec" id="cat-search-btn" type="button">Buscar</button>
              <button class="btn" id="toggle-new-prod-btn" type="button">+ Nuevo Producto</button>
            </div>
          </div>

          <form id="new-prod-form" class="hidden" style="background:#0b141a;border:1px solid #222e35;border-radius:10px;padding:12px;margin-bottom:12px;">
            <div class="grid-2" style="gap:10px;">
              <div><label>SKU / Código</label><input id="np-sku" placeholder="MON-334890" required /></div>
              <div><label>Marca</label><input id="np-brand" placeholder="Monroe" /></div>
              <div><label>Descripción</label><input id="np-desc" placeholder="AMORTIGUADOR DELANTERO HILUX 2.8" required /></div>
              <div class="row" style="gap:10px;">
                <div style="flex:1;"><label>Precio (\$)</label><input id="np-price" type="number" min="1" step="0.01" required /></div>
                <div style="flex:1;"><label>Stock</label><input id="np-stock" type="number" min="0" step="1" placeholder="5" /></div>
              </div>
            </div>
            <div class="row" style="margin-top:10px;justify-content:flex-end;">
              <button class="btn" type="submit">Guardar Producto</button>
            </div>
          </form>

          <div id="cat-crud-msg" class="ok-msg" style="margin-bottom:8px;"></div>
          <div id="cat-items-list"></div>
          <div class="row" style="justify-content:space-between;margin-top:10px;">
            <button class="btn btn-sec" id="cat-prev-btn" type="button">Anterior</button>
            <span id="cat-page-label" style="font-size:12px;color:#8696a0;">Página 1</span>
            <button class="btn btn-sec" id="cat-next-btn" type="button">Siguiente</button>
          </div>
        </div>

        <div class="card">
          <div class="row" style="justify-content:space-between;margin-bottom:10px;">
            <h2 style="margin:0;">Motor Redis Bulk & Seguridad</h2>
            <button class="btn btn-sec" id="refresh-metrics-btn">Refrescar</button>
          </div>
          <div id="metrics-box" class="stat-grid"></div>
        </div>
      </div>
    </div>
  </div>

  <script>
    let token = localStorage.getItem('rac_token') || '';
    let refreshingPromise = null;
    let currentUser = null;
    let selectedConvId = null;
    let socket = null;
    let notifications = [];
    let activePurchaseAlert = null;

    async function refreshAccessToken() {
      if (!refreshingPromise) {
        refreshingPromise = (async () => {
          const res = await fetch('/api/auth/refresh', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.accessToken) {
            throw new Error(data.message || 'Sesión expirada');
          }
          token = data.accessToken;
          localStorage.setItem('rac_token', token);
          return token;
        })().finally(() => {
          refreshingPromise = null;
        });
      }
      return refreshingPromise;
    }

    async function api(url, opts = {}, isRetry = false) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      if (token) headers['Authorization'] = 'Bearer ' + token;
      const res = await fetch(url, Object.assign({}, opts, { headers, credentials: 'same-origin' }));
      if (
        res.status === 401 &&
        !isRetry &&
        !url.includes('/api/auth/login') &&
        !url.includes('/api/auth/register') &&
        !url.includes('/api/auth/refresh')
      ) {
        try {
          await refreshAccessToken();
          return api(url, opts, true);
        } catch {}
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Error HTTP ' + res.status);
      return data;
    }

    function setElText(el, text) { el.textContent = text; }

    function showAuth() {
      document.getElementById('auth-view').classList.remove('hidden');
      document.getElementById('app-view').classList.add('hidden');
    }

    function showApp(user) {
      currentUser = user;
      document.getElementById('auth-view').classList.add('hidden');
      document.getElementById('app-view').classList.remove('hidden');
      setElText(document.getElementById('hdr-biz'), user.businessName);
      setElText(document.getElementById('hdr-role'), user.role);
      setElText(document.getElementById('hdr-user'), user.fullName + ' (' + user.email + ')');
      if (user.role === 'ADMIN') {
        document.getElementById('wa-logout-btn').classList.remove('hidden');
      }
      connectWebSocket();
      loadNotifications();
      loadConversations();
    }

    function playAlertBeep() {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        setTimeout(() => { osc.stop(); ctx.close(); }, 180);
      } catch {}
    }

    function renderNotifications() {
      const unread = notifications.filter((n) => !n.isRead);
      const badge = document.getElementById('notif-badge');
      badge.textContent = String(unread.length);
      badge.classList.toggle('hidden', unread.length === 0);

      activePurchaseAlert = unread.find((n) => n.type === 'PURCHASE_ALERT' && !n.claimedByUserId) || null;
      const banner = document.getElementById('purchase-banner');
      if (activePurchaseAlert) {
        banner.classList.remove('hidden');
        document.getElementById('purchase-banner-text').textContent =
          activePurchaseAlert.title + ' — ' + activePurchaseAlert.body;
      } else {
        banner.classList.add('hidden');
      }

      const list = document.getElementById('notif-list');
      list.innerHTML = '';
      if (notifications.length === 0) {
        list.textContent = 'Sin notificaciones por ahora.';
        return;
      }
      notifications.forEach((n) => {
        const row = document.createElement('div');
        row.className = 'list-item';
        row.style.opacity = n.isRead ? '0.6' : '1';
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.gap = '10px';

        const info = document.createElement('div');
        const t = document.createElement('div');
        t.style.fontWeight = '600';
        t.style.fontSize = '13px';
        t.textContent = n.title + (n.claimedByUserId ? ' (Tomada)' : '');
        const b = document.createElement('div');
        b.style.fontSize = '12px';
        b.style.color = '#8696a0';
        b.textContent = n.body;
        info.appendChild(t);
        info.appendChild(b);

        if (Array.isArray(n.metadata?.ticketItems) && n.metadata.ticketItems.length > 0) {
          const tk = document.createElement('div');
          tk.style.fontSize = '11px';
          tk.style.color = '#34d399';
          tk.style.marginTop = '4px';
          const itemsSummary = n.metadata.ticketItems
            .map((it) => it.qty + 'x ' + it.sku + ' ($' + Number(it.subtotal).toLocaleString('es-AR') + ')')
            .join(' · ');
          tk.textContent = '🧾 Ticket: ' + itemsSummary + ' | TOTAL: $' + Number(n.metadata.totalAmount || 0).toLocaleString('es-AR');
          info.appendChild(tk);
        }

        const actions = document.createElement('div');
        actions.className = 'row';
        if (Array.isArray(n.metadata?.ticketItems) && n.metadata.ticketItems.length > 0) {
          const dlBtn = document.createElement('button');
          dlBtn.className = 'btn btn-sec';
          dlBtn.textContent = '⬇ Ticket';
          dlBtn.onclick = () => downloadNotificationTicket(n.id);
          actions.appendChild(dlBtn);
        }
        if (n.type === 'PURCHASE_ALERT' && !n.claimedByUserId) {
          const claimBtn = document.createElement('button');
          claimBtn.className = 'btn';
          claimBtn.textContent = 'Tomar Venta';
          claimBtn.onclick = () => claimNotification(n.id, n.conversationId);
          actions.appendChild(claimBtn);
        } else if (n.conversationId) {
          const openBtn = document.createElement('button');
          openBtn.className = 'btn btn-sec';
          openBtn.textContent = 'Ver Chat';
          openBtn.onclick = async () => {
            if (!n.isRead) await api('/api/notifications/' + n.id + '/read', { method: 'PATCH' });
            await loadNotifications();
            document.getElementById('notif-drawer').classList.add('hidden');
            openConversation(n.conversationId);
          };
          actions.appendChild(openBtn);
        }

        row.appendChild(info);
        row.appendChild(actions);
        list.appendChild(row);
      });
    }

    async function downloadNotificationTicket(notifId) {
      const res = await fetch('/api/notifications/' + notifId + '/ticket', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        credentials: 'same-origin',
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const match = disp.match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = match ? match[1] : 'ticket_compra.txt';
      a.click();
      URL.revokeObjectURL(url);
    }

    async function loadNotifications() {
      try {
        const res = await api('/api/notifications');
        notifications = res.items || [];
        renderNotifications();
      } catch {}
    }

    async function claimNotification(id, convId) {
      await api('/api/notifications/' + id + '/claim', { method: 'POST' });
      await loadNotifications();
      if (convId) {
        document.querySelector('[data-tab="inbox"]').click();
        openConversation(convId);
      }
    }

    function connectWebSocket() {
      if (typeof io !== 'function') return;
      if (socket) { socket.disconnect(); }
      const pill = document.getElementById('ws-pill');
      socket = io('/ws', { auth: { token }, withCredentials: true });
      socket.on('connect', () => {
        pill.textContent = 'WS: En línea';
        pill.style.color = '#34d399';
      });
      socket.on('disconnect', async (reason) => {
        pill.textContent = 'WS: Reconectando...';
        pill.style.color = '#fbbf24';
        if (reason === 'io server disconnect') {
          try {
            await refreshAccessToken();
            socket.auth = { token };
            socket.connect();
          } catch {
            pill.textContent = 'WS: Sesión expirada';
            pill.style.color = '#f87171';
            showAuth();
          }
        }
      });
      socket.on('notifications:sync', (data) => {
        if (Array.isArray(data?.items)) {
          const byId = new Map(notifications.map((n) => [n.id, n]));
          data.items.forEach((n) => byId.set(n.id, n));
          notifications = Array.from(byId.values()).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          renderNotifications();
        }
      });
      socket.on('notification:new', (item) => {
        notifications = [item, ...notifications.filter((n) => n.id !== item.id)];
        renderNotifications();
      });
      socket.on('purchase:alert', () => {
        playAlertBeep();
      });
      socket.on('notification:claimed', () => {
        loadNotifications();
        loadConversations();
      });
      socket.on('conversation:updated', (ev) => {
        loadConversations();
        if (selectedConvId && ev?.conversationId === selectedConvId) {
          openConversation(selectedConvId);
        }
      });
    }

    document.getElementById('notif-bell-btn').onclick = () => {
      document.getElementById('notif-drawer').classList.toggle('hidden');
      loadNotifications();
    };
    document.getElementById('read-all-btn').onclick = async () => {
      await api('/api/notifications/read-all', { method: 'POST' });
      loadNotifications();
    };
    document.getElementById('claim-purchase-btn').onclick = () => {
      if (activePurchaseAlert) {
        claimNotification(activePurchaseAlert.id, activePurchaseAlert.conversationId);
      }
    };

    async function bootstrapSession() {
      try {
        const user = await api('/api/auth/me');
        showApp(user);
      } catch {
        try {
          const refreshed = await api('/api/auth/refresh', { method: 'POST' });
          token = refreshed.accessToken;
          localStorage.setItem('rac_token', token);
          showApp(refreshed.user);
        } catch {
          showAuth();
        }
      }
    }

    document.getElementById('tab-login-btn').onclick = () => {
      document.getElementById('tab-login-btn').classList.add('active');
      document.getElementById('tab-reg-btn').classList.remove('active');
      document.getElementById('login-form').classList.remove('hidden');
      document.getElementById('reg-form').classList.add('hidden');
    };
    document.getElementById('tab-reg-btn').onclick = () => {
      document.getElementById('tab-reg-btn').classList.add('active');
      document.getElementById('tab-login-btn').classList.remove('active');
      document.getElementById('reg-form').classList.remove('hidden');
      document.getElementById('login-form').classList.add('hidden');
    };

    document.getElementById('login-form').onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById('auth-msg');
      msg.textContent = '';
      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: document.getElementById('login-email').value,
            password: document.getElementById('login-pass').value,
          }),
        });
        token = res.accessToken;
        localStorage.setItem('rac_token', token);
        showApp(res.user);
      } catch (err) {
        msg.textContent = err.message;
      }
    };

    document.getElementById('reg-form').onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById('auth-msg');
      msg.textContent = '';
      try {
        const res = await api('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            businessName: document.getElementById('reg-biz').value,
            fullName: document.getElementById('reg-name').value,
            phone: document.getElementById('reg-phone').value,
            email: document.getElementById('reg-email').value,
            password: document.getElementById('reg-pass').value,
          }),
        });
        token = res.accessToken;
        localStorage.setItem('rac_token', token);
        showApp(res.user);
      } catch (err) {
        msg.textContent = err.message;
      }
    };

    document.getElementById('logout-btn').onclick = async () => {
      await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
      token = '';
      localStorage.removeItem('rac_token');
      showAuth();
    };

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        ['inbox', 'whatsapp', 'social', 'team', 'bulk'].forEach((t) => {
          document.getElementById('tab-' + t).classList.toggle('hidden', btn.dataset.tab !== t);
        });
        if (btn.dataset.tab === 'inbox') loadConversations();
        if (btn.dataset.tab === 'whatsapp') loadWaStatus();
        if (btn.dataset.tab === 'social') loadSocial();
        if (btn.dataset.tab === 'team') loadTeam();
        if (btn.dataset.tab === 'bulk') {
          loadMetrics();
          loadCompanyInfo();
          loadCatalogItems(1);
        }
      };
    });

    async function loadConversations() {
      const list = await api('/api/conversations');
      const container = document.getElementById('conv-list');
      container.innerHTML = '';
      list.forEach((c) => {
        const div = document.createElement('div');
        div.className = 'list-item' + (c.id === selectedConvId ? ' selected' : '');
        const title = document.createElement('div');
        title.style.fontWeight = '600';
        title.textContent = '[' + c.channel + '] ' + (c.customerName || c.customerPhone) + ' · ' + c.state;
        const preview = document.createElement('div');
        preview.style.fontSize = '12px';
        preview.style.color = '#8696a0';
        preview.textContent = c.messages?.[0]?.content || 'Sin mensajes';
        div.appendChild(title);
        div.appendChild(preview);
        div.onclick = () => openConversation(c.id);
        container.appendChild(div);
      });
    }

    async function openConversation(id) {
      selectedConvId = id;
      const data = await api('/api/conversations/' + id + '/messages');
      const c = data.conversation;
      const clientLabel = c.customerName ? c.customerName + ' (' + c.customerPhone + ')' : c.customerPhone;
      document.getElementById('conv-title').textContent =
        '[' + c.channel + '] ' + clientLabel + ' · ' + c.state;
      document.getElementById('download-ticket-btn').classList.remove('hidden');
      const resumeBtn = document.getElementById('resume-bot-btn');
      resumeBtn.classList.toggle('hidden', c.state !== 'HUMAN_TAKEOVER');

      const ticketBox = document.getElementById('conv-ticket-box');
      const v = c.vehicleContext || {};
      const quoted = Array.isArray(v.quotedItems) ? v.quotedItems : [];
      const missing = Array.isArray(v.missingParts) ? v.missingParts : [];
      const total = quoted.reduce((acc, it) => acc + Number(it.subtotal || 0), 0);
      const vehicleLine = [v.brand, v.model, v.year, v.engine, v.vinOrPlate].filter(Boolean).join(' · ') || 'A confirmar';

      ticketBox.innerHTML = '';
      const hdr = document.createElement('div');
      hdr.style.fontWeight = '700';
      hdr.style.color = '#00a884';
      hdr.textContent = '🧾 Ticket — Cliente: ' + (c.customerName || c.customerPhone) + ' | Auto: ' + vehicleLine;
      ticketBox.appendChild(hdr);

      if (quoted.length > 0) {
        quoted.forEach((it) => {
          const line = document.createElement('div');
          line.textContent =
            '• ' + it.qty + 'x ' + it.sku + ' · ' + it.rawDescription +
            (it.partBrand ? ' (' + it.partBrand + ')' : '') +
            (it.isSuggested ? ' [Sugerencia aceptada]' : '') +
            ' — $' + Number(it.unitPrice).toLocaleString('es-AR') + ' c/u = $' + Number(it.subtotal).toLocaleString('es-AR');
          ticketBox.appendChild(line);
        });
        const totEl = document.createElement('div');
        totEl.style.fontWeight = '700';
        totEl.style.color = '#34d399';
        totEl.style.marginTop = '4px';
        totEl.textContent = '💰 TOTAL ESTIMADO: $' + total.toLocaleString('es-AR');
        ticketBox.appendChild(totEl);
      } else {
        const emptyEl = document.createElement('div');
        emptyEl.style.color = '#8696a0';
        emptyEl.textContent = 'Sin productos cotizados todavía.';
        ticketBox.appendChild(emptyEl);
      }

      if (missing.length > 0) {
        const missEl = document.createElement('div');
        missEl.style.color = '#fbbf24';
        missEl.style.marginTop = '4px';
        missEl.textContent = '❌ Faltantes: ' + missing.join(', ');
        ticketBox.appendChild(missEl);
      }
      ticketBox.classList.remove('hidden');

      const box = document.getElementById('conv-messages');
      box.innerHTML = '';
      data.messages.forEach((m) => {
        const d = document.createElement('div');
        d.className = 'msg ' + (m.senderRole === 'CUSTOMER' ? 'in' : 'out');
        d.textContent = '[' + m.senderRole + '] ' + m.content;
        box.appendChild(d);
      });
      box.scrollTop = box.scrollHeight;
      loadConversations();
    }

    document.getElementById('download-ticket-btn').onclick = async () => {
      if (!selectedConvId) return;
      const res = await fetch('/api/conversations/' + selectedConvId + '/ticket', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        credentials: 'same-origin',
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') || '';
      const match = disp.match(/filename="([^"]+)"/);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = match ? match[1] : 'ticket_cliente.txt';
      a.click();
      URL.revokeObjectURL(url);
    };

    document.getElementById('refresh-conv-btn').onclick = loadConversations;
    document.getElementById('resume-bot-btn').onclick = async () => {
      if (!selectedConvId) return;
      await api('/api/conversations/' + selectedConvId + '/state', {
        method: 'PATCH',
        body: JSON.stringify({ state: 'COLLECTING_VEHICLE' }),
      });
      openConversation(selectedConvId);
    };

    document.getElementById('reply-form').onsubmit = async (e) => {
      e.preventDefault();
      if (!selectedConvId) return;
      const input = document.getElementById('reply-input');
      if (!input.value.trim()) return;
      await api('/api/conversations/' + selectedConvId + '/reply', {
        method: 'POST',
        body: JSON.stringify({ text: input.value.trim() }),
      });
      input.value = '';
      openConversation(selectedConvId);
    };

    async function loadWaStatus() {
      const s = await api('/api/channels/whatsapp/status');
      const info = document.getElementById('wa-status-info');
      info.textContent =
        'Instancia: ' + s.instanceName +
        ' | Estado: ' + s.state +
        ' | WhatsApp conectado: ' + (s.connectedWaPhone || 'Sin vincular');
      document.getElementById('self-test-chk').checked = Boolean(s.selfTestMode);
      if (s.connectedWaPhone && !document.getElementById('wa-test-phone').value) {
        document.getElementById('wa-test-phone').value = s.connectedWaPhone;
      }
      if (s.state === 'open') {
        document.getElementById('wa-qr-box').innerHTML = '';
      }
    }

    document.getElementById('wa-refresh-btn').onclick = loadWaStatus;
    document.getElementById('wa-connect-btn').onclick = async () => {
      const box = document.getElementById('wa-qr-box');
      box.textContent = 'Generando QR en Evolution API...';
      const res = await api('/api/channels/whatsapp/connect', { method: 'POST' });
      box.innerHTML = '';
      if (res.state === 'open') {
        box.textContent = 'WhatsApp conectado: ' + (res.ownerPhone || 'OK');
      } else if (res.qrBase64) {
        const img = document.createElement('img');
        img.className = 'qr-img';
        img.src = res.qrBase64;
        const p = document.createElement('p');
        p.style.fontSize = '12px';
        p.style.marginTop = '8px';
        p.textContent = 'Escaneá este QR con WhatsApp -> Dispositivos vinculados.';
        box.appendChild(img);
        box.appendChild(p);
      } else {
        box.textContent = 'Estado: ' + res.state + ' (volvé a tocar Refrescar Estado en 3s)';
      }
    };

    document.getElementById('wa-logout-btn').onclick = async () => {
      await api('/api/channels/whatsapp/logout', { method: 'POST' });
      loadWaStatus();
    };

    document.getElementById('self-test-chk').onchange = async (e) => {
      await api('/api/channels/whatsapp/settings', {
        method: 'PATCH',
        body: JSON.stringify({ selfTestMode: e.target.checked }),
      });
    };

    document.getElementById('wa-test-form').onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById('wa-test-msg');
      msg.textContent = 'Enviando...';
      try {
        const res = await api('/api/channels/whatsapp/send-test', {
          method: 'POST',
          body: JSON.stringify({
            toPhone: document.getElementById('wa-test-phone').value,
            text: document.getElementById('wa-test-text').value,
          }),
        });
        msg.textContent = 'Enviado OK a ' + res.toPhone;
      } catch (err) {
        msg.textContent = 'Error: ' + err.message;
      }
    };

    async function loadSocial() {
      const list = await api('/api/channels/social');
      const box = document.getElementById('social-list');
      box.innerHTML = '';
      if (list.length === 0) {
        box.textContent = 'Todavía no hay cuentas de Instagram o Facebook vinculadas.';
        return;
      }
      list.forEach((ch) => {
        const row = document.createElement('div');
        row.className = 'list-item';
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        const info = document.createElement('div');
        info.textContent =
          '[' + ch.platform + '] ' + ch.displayName +
          ' (' + ch.accountIdentifier + ') · ' + ch.authMethod +
          (ch.maskedEmail ? ' · ' + ch.maskedEmail : '') +
          (ch.connectedBy ? ' · Por: ' + ch.connectedBy.fullName : '');
        const del = document.createElement('button');
        del.className = 'btn btn-danger';
        del.textContent = 'Quitar';
        del.onclick = async () => {
          await api('/api/channels/social/' + ch.id, { method: 'DELETE' });
          loadSocial();
        };
        row.appendChild(info);
        row.appendChild(del);
        box.appendChild(row);
      });
    }

    document.getElementById('meta-oauth-btn').onclick = async () => {
      const res = await api('/api/channels/meta/oauth-url');
      if (res.configured && res.url) {
        window.location.href = res.url;
      } else {
        document.getElementById('social-msg').textContent = res.message || 'OAuth no configurado';
      }
    };

    document.getElementById('social-form').onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById('social-msg');
      msg.textContent = '';
      try {
        await api('/api/channels/social/connect', {
          method: 'POST',
          body: JSON.stringify({
            platform: document.getElementById('soc-platform').value,
            accountIdentifier: document.getElementById('soc-id').value,
            displayName: document.getElementById('soc-name').value || undefined,
            email: document.getElementById('soc-email').value || undefined,
            password: document.getElementById('soc-pass').value || undefined,
            accessToken: document.getElementById('soc-token').value || undefined,
          }),
        });
        document.getElementById('soc-pass').value = '';
        document.getElementById('soc-token').value = '';
        msg.textContent = 'Cuenta cifrada con AES-256-GCM y vinculada.';
        loadSocial();
      } catch (err) {
        msg.textContent = 'Error: ' + err.message;
      }
    };

    async function loadTeam() {
      const users = await api('/api/users');
      const box = document.getElementById('team-list');
      box.innerHTML = '';
      users.forEach((u) => {
        const row = document.createElement('div');
        row.className = 'list-item';
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        const info = document.createElement('div');
        info.textContent = u.fullName + ' (' + u.email + ') · ' + u.role + ' · ' + (u.active ? 'ACTIVO' : 'INACTIVO');
        row.appendChild(info);
        if (currentUser?.role === 'ADMIN' && u.id !== currentUser.id) {
          const toggle = document.createElement('button');
          toggle.className = 'btn ' + (u.active ? 'btn-danger' : 'btn-sec');
          toggle.textContent = u.active ? 'Desactivar' : 'Activar';
          toggle.onclick = async () => {
            await api('/api/users/' + u.id, {
              method: 'PATCH',
              body: JSON.stringify({ active: !u.active }),
            });
            loadTeam();
          };
          row.appendChild(toggle);
        }
        box.appendChild(row);
      });
    }

    document.getElementById('user-form').onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById('user-msg');
      msg.textContent = '';
      try {
        await api('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            fullName: document.getElementById('u-name').value,
            email: document.getElementById('u-email').value,
            password: document.getElementById('u-pass').value,
            whatsappPhone: document.getElementById('u-phone').value || undefined,
            role: document.getElementById('u-role').value,
          }),
        });
        msg.textContent = 'Usuario creado.';
        document.getElementById('user-form').reset();
        loadTeam();
      } catch (err) {
        msg.textContent = 'Error: ' + err.message;
      }
    };

    document.getElementById('bulk-excel-file').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result.split(',')[1];
        const res = await api('/api/channels/catalog/upload-excel', {
          method: 'POST',
          body: JSON.stringify({ base64, asyncQueue: true }),
        });
        document.getElementById('bulk-excel-msg').textContent =
          'Excel encolado en BullMQ (Job #' + res.jobId + ') para inserción bulk.';
        setTimeout(loadMetrics, 1500);
      };
      reader.readAsDataURL(file);
    };

    document.getElementById('seed-sample-btn').onclick = async () => {
      const res = await api('/api/channels/catalog/seed-sample', { method: 'POST' });
      document.getElementById('bulk-excel-msg').textContent =
        'Cargados ' + res.count + ' repuestos demo con kits complementarios en tu catálogo.';
      loadMetrics();
    };

    function renderCompanyInfoPreview(info) {
      const box = document.getElementById('company-info-preview');
      if (!info) { box.textContent = ''; return; }
      const extras = Array.isArray(info.companyInfo?.extras) ? info.companyInfo.extras : [];
      const lines = [
        '🏢 Local: ' + (info.businessName || '-'),
        '🕒 Horarios: ' + (info.businessHours || '-'),
        '📍 Dirección: ' + (info.address || '-'),
        '💳 Pagos: ' + (info.paymentMethods || '-'),
        '🚚 Envíos: ' + (info.shippingInfo || '-'),
      ];
      if (info.companyInfo?.invoiceInfo) lines.push('🧾 Facturación: ' + info.companyInfo.invoiceInfo);
      if (info.companyInfo?.warrantyInfo) lines.push('🔄 Garantía: ' + info.companyInfo.warrantyInfo);
      if (extras.length > 0) {
        lines.push('📌 Extras: ' + extras.map((e) => e.topic + ': ' + e.detail).join(' · '));
      }
      box.textContent = lines.join(' | ');
    }

    async function loadCompanyInfo() {
      try {
        const info = await api('/api/channels/company-info');
        renderCompanyInfoPreview(info);
      } catch {}
    }

    document.getElementById('download-company-tpl-btn').onclick = async () => {
      try {
        const res = await fetch('/api/channels/company-info/template', {
          headers: token ? { Authorization: 'Bearer ' + token } : {},
          credentials: 'same-origin',
        });
        if (!res.ok) throw new Error('Error descargando plantilla');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'plantilla_info_empresa.xlsx';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        document.getElementById('company-excel-msg').textContent = 'Error: ' + err.message;
      }
    };

    document.getElementById('company-excel-file').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const msg = document.getElementById('company-excel-msg');
      msg.textContent = 'Procesando Excel de empresa...';
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result.split(',')[1];
          const res = await api('/api/channels/company-info/upload-excel', {
            method: 'POST',
            body: JSON.stringify({ base64 }),
          });
          msg.textContent =
            'Info de empresa actualizada (' + res.updatedFields.length + ' campos principales, ' + res.extrasCount + ' extras).';
          renderCompanyInfoPreview(res.info);
        } catch (err) {
          msg.textContent = 'Error: ' + err.message;
        }
      };
      reader.readAsDataURL(file);
    };

    async function loadMetrics() {
      const m = await api('/api/system/metrics');
      const box = document.getElementById('metrics-box');
      box.innerHTML = '';
      const cards = [
        ['Redis', m.redis.status],
        ['Artículos Catálogo', m.tenantStats.catalogItems],
        ['Conversaciones', m.tenantStats.conversations],
        ['Usuarios Activos', m.tenantStats.activeUsers],
        ['Debounce Waiting', m.queues.agentDebounce.waiting + m.queues.agentDebounce.delayed],
        ['Outbound Active', m.queues.outboundDispatch.active + m.queues.outboundDispatch.waiting],
      ];
      cards.forEach(([lbl, val]) => {
        const d = document.createElement('div');
        d.className = 'stat-box';
        const v = document.createElement('div');
        v.className = 'stat-val';
        v.textContent = String(val);
        const l = document.createElement('div');
        l.className = 'stat-lbl';
        l.textContent = lbl;
        d.appendChild(v);
        d.appendChild(l);
        box.appendChild(d);
      });
    }
    document.getElementById('refresh-metrics-btn').onclick = loadMetrics;

    let catPage = 1;
    let catTotal = 0;
    const catLimit = 12;

    async function loadCatalogItems(page = catPage) {
      catPage = Math.max(1, page);
      const q = encodeURIComponent(document.getElementById('cat-search-input').value.trim());
      const res = await api('/api/channels/catalog/items?page=' + catPage + '&limit=' + catLimit + '&search=' + q);
      catTotal = res.total || 0;
      document.getElementById('cat-total-count').textContent = String(catTotal);
      const maxPage = Math.max(1, Math.ceil(catTotal / catLimit));
      document.getElementById('cat-page-label').textContent = 'Página ' + catPage + ' de ' + maxPage;
      document.getElementById('cat-prev-btn').disabled = catPage <= 1;
      document.getElementById('cat-next-btn').disabled = catPage >= maxPage;

      const list = document.getElementById('cat-items-list');
      list.innerHTML = '';
      if (!res.items || res.items.length === 0) {
        list.textContent = 'No hay productos cargados con ese filtro.';
        return;
      }

      res.items.forEach((it) => {
        const row = document.createElement('div');
        row.className = 'list-item';
        row.style.display = 'grid';
        row.style.gridTemplateColumns = '110px 1fr 120px 110px 85px auto';
        row.style.gap = '8px';
        row.style.alignItems = 'center';

        const skuEl = document.createElement('div');
        skuEl.style.fontWeight = '700';
        skuEl.style.fontSize = '12px';
        skuEl.style.color = '#00a884';
        skuEl.textContent = it.sku;

        const descIn = document.createElement('input');
        descIn.value = it.rawDescription;
        descIn.title = 'Descripción';

        const brandIn = document.createElement('input');
        brandIn.value = it.partBrand || '';
        brandIn.placeholder = 'Marca';

        const priceIn = document.createElement('input');
        priceIn.type = 'number';
        priceIn.min = '1';
        priceIn.step = '0.01';
        priceIn.value = String(it.basePrice);
        priceIn.title = 'Precio';

        const stockIn = document.createElement('input');
        stockIn.type = 'number';
        stockIn.min = '0';
        stockIn.step = '1';
        stockIn.value = it.stockQty !== null && it.stockQty !== undefined ? String(it.stockQty) : '';
        stockIn.placeholder = 'Stock';

        const actions = document.createElement('div');
        actions.className = 'row';
        const saveBtn = document.createElement('button');
        saveBtn.className = 'btn';
        saveBtn.textContent = 'Guardar';
        saveBtn.onclick = async () => {
          const msg = document.getElementById('cat-crud-msg');
          try {
            await api('/api/channels/catalog/items/' + it.id, {
              method: 'PATCH',
              body: JSON.stringify({
                rawDescription: descIn.value,
                partBrand: brandIn.value || null,
                basePrice: Number(priceIn.value),
                stockQty: stockIn.value === '' ? null : Number(stockIn.value),
              }),
            });
            msg.textContent = 'Actualizado ' + it.sku + ' ($' + Number(priceIn.value).toLocaleString('es-AR') + ').';
          } catch (err) {
            msg.textContent = 'Error: ' + err.message;
          }
        };

        const delBtn = document.createElement('button');
        delBtn.className = 'btn btn-danger';
        delBtn.textContent = 'X';
        delBtn.title = 'Eliminar';
        delBtn.onclick = async () => {
          await api('/api/channels/catalog/items/' + it.id, { method: 'DELETE' });
          document.getElementById('cat-crud-msg').textContent = 'Eliminado ' + it.sku + '.';
          loadCatalogItems(catPage);
        };

        actions.appendChild(saveBtn);
        actions.appendChild(delBtn);
        row.appendChild(skuEl);
        row.appendChild(descIn);
        row.appendChild(brandIn);
        row.appendChild(priceIn);
        row.appendChild(stockIn);
        row.appendChild(actions);
        list.appendChild(row);
      });
    }

    document.getElementById('cat-search-btn').onclick = () => loadCatalogItems(1);
    document.getElementById('cat-search-input').onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); loadCatalogItems(1); }
    };
    document.getElementById('cat-prev-btn').onclick = () => loadCatalogItems(catPage - 1);
    document.getElementById('cat-next-btn').onclick = () => loadCatalogItems(catPage + 1);
    document.getElementById('toggle-new-prod-btn').onclick = () => {
      document.getElementById('new-prod-form').classList.toggle('hidden');
    };
    document.getElementById('new-prod-form').onsubmit = async (e) => {
      e.preventDefault();
      const msg = document.getElementById('cat-crud-msg');
      try {
        const res = await api('/api/channels/catalog/items', {
          method: 'POST',
          body: JSON.stringify({
            sku: document.getElementById('np-sku').value,
            rawDescription: document.getElementById('np-desc').value,
            partBrand: document.getElementById('np-brand').value || null,
            basePrice: Number(document.getElementById('np-price').value),
            stockQty: document.getElementById('np-stock').value === '' ? null : Number(document.getElementById('np-stock').value),
          }),
        });
        msg.textContent = 'Producto guardado: ' + res.item.sku;
        document.getElementById('new-prod-form').reset();
        document.getElementById('new-prod-form').classList.add('hidden');
        loadCatalogItems(1);
        loadMetrics();
      } catch (err) {
        msg.textContent = 'Error: ' + err.message;
      }
    };

    bootstrapSession();
  </script>
</body>
</html>`;
