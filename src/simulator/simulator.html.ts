export const SIMULATOR_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Simulador WhatsApp — Repuestos Agent Core</title>
  <link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🔧</text></svg>" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0b141a;
      color: #e9edef;
      height: 100vh;
      display: grid;
      grid-template-columns: 1fr 400px;
    }
    @media (max-width: 900px) {
      body { grid-template-columns: 1fr; height: auto; min-height: 100vh; }
    }
    .chat-pane {
      display: flex;
      flex-direction: column;
      border-right: 1px solid #222e35;
      height: 100vh;
    }
    .chat-header {
      background: #202c33;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #222e35;
    }
    .chat-header h1 { font-size: 15px; font-weight: 600; }
    .chat-header span { font-size: 12px; color: #8696a0; }
    .btn {
      background: #00a884;
      color: #111b21;
      border: none;
      border-radius: 8px;
      padding: 7px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-sec {
      background: #2a3942;
      color: #e9edef;
    }
    .btn:disabled { opacity: 0.5; cursor: wait; }
    .messages {
      flex: 1;
      overflow-y: auto;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      background: #0b141a;
    }
    .bubble {
      max-width: 78%;
      padding: 9px 13px;
      border-radius: 10px;
      font-size: 14px;
      line-height: 1.45;
      white-space: pre-wrap;
    }
    .bubble.in {
      align-self: flex-end;
      background: #005c4b;
      color: #e9edef;
    }
    .bubble.out {
      align-self: flex-start;
      background: #202c33;
      color: #e9edef;
    }
    .bubble-meta {
      margin-top: 6px;
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: #8696a0;
    }
    .layer-pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 10px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .layer-REGEX { background: #064e3b; color: #6ee7b7; }
    .layer-VECTOR { background: #3b0764; color: #d8b4fe; }
    .layer-LLM { background: #78350f; color: #fcd34d; }
    .quick-prompts {
      padding: 8px 14px;
      background: #111b21;
      border-top: 1px solid #222e35;
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .chip {
      background: #202c33;
      color: #d1d7db;
      border: 1px solid #2a3942;
      border-radius: 14px;
      padding: 5px 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .chip:hover { border-color: #00a884; }
    .composer {
      background: #202c33;
      padding: 10px 14px;
      display: flex;
      gap: 10px;
    }
    .composer input {
      flex: 1;
      background: #2a3942;
      border: none;
      border-radius: 8px;
      padding: 10px 12px;
      color: #e9edef;
      font-size: 14px;
      outline: none;
    }
    .side-pane {
      background: #111b21;
      padding: 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .card {
      background: #202c33;
      border: 1px solid #2a3942;
      border-radius: 10px;
      padding: 12px;
    }
    .card h2 {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #00a884;
      margin-bottom: 8px;
    }
    .kv { font-size: 13px; color: #d1d7db; line-height: 1.5; word-break: break-word; }
    .seller-box {
      background: #182229;
      border-left: 3px solid #f59e0b;
      padding: 10px;
      border-radius: 6px;
      font-size: 12px;
      white-space: pre-wrap;
      color: #fde68a;
    }
    .item-row {
      font-size: 12px;
      padding: 6px 0;
      border-bottom: 1px solid #2a3942;
      color: #d1d7db;
    }
    .item-row:last-child { border-bottom: none; }
  </style>
</head>
<body>
  <div class="chat-pane">
    <div class="chat-header">
      <div>
        <h1>Repuestos Demo GBA — Mostrador IA (3 Capas)</h1>
        <span id="status-line">Estado: listo para probar</span>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-sec" id="reset-btn">Reiniciar chat</button>
      </div>
    </div>

    <div class="messages" id="messages">
      <div class="bubble out">Simulador activo (Regex -> Vector pgvector -> Gemini LLM). Probá los botones rápidos o escribí como cliente.</div>
    </div>

    <div class="quick-prompts">
      <button class="chip" data-text="Hola">⚡ Hola (Regex)</button>
      <button class="chip" data-text="¿Cómo estás?">⚡ ¿Cómo estás? (Regex)</button>
      <button class="chip" data-text="Bancame 5 min que le pregunto al mecánico">🧠 Espera / charla (Vector)</button>
      <button class="chip" data-text="Che, ¿cada cuántos km conviene cambiar las bujías?">🤖 Charla técnica sin venta (LLM)</button>
      <button class="chip" data-text="Armame un componente en React">🤖 Off-topic (LLM)</button>
      <button class="chip" data-text="Hola, tenés amortiguador delantero para Toyota Hilux 2018 2.8 4x4?">🔧 Amortiguador Hilux + Tope/Fuelle</button>
      <button class="chip" data-text="Tenés pastillas de freno para un Gol Trend?">🤖 Repuesto (LLM)</button>
      <button class="chip" data-text="Es 2017 motor 1.6 8v">🤖 Completar auto (LLM)</button>
      <button class="chip" data-text="Separáme las Fras-le que paso a la tarde">⚡ Confirmar compra (Regex)</button>
    </div>

    <div id="img-preview-bar" style="display:none;padding:6px 14px;background:#182229;border-top:1px solid #222e35;font-size:12px;color:#00a884;align-items:center;justify-content:space-between;">
      <span id="img-preview-name">📷 Imagen adjunta</span>
      <button type="button" id="clear-img-btn" class="btn btn-sec" style="padding:3px 8px;font-size:11px;">Quitar</button>
    </div>

    <form class="composer" id="form">
      <input id="img-input" type="file" accept="image/*" style="display:none;" />
      <button class="btn btn-sec" id="img-btn" type="button">📷 Foto</button>
      <input id="input" type="text" placeholder="Escribí un mensaje o adjuntá foto de repuesto/caja/cédula..." autocomplete="off" />
      <button class="btn" id="send-btn" type="submit">Enviar</button>
    </form>
  </div>

  <div class="side-pane">
    <div class="card">
      <h2>Enrutador Híbrido (3 Capas)</h2>
      <div class="kv" id="router-box">Esperando primer mensaje...</div>
    </div>

    <div class="card">
      <h2>Ficha Vehicular (Memoria)</h2>
      <div class="kv" id="vehicle-box">Sin datos todavía</div>
    </div>

    <div class="card">
      <h2>Diagnóstico Visual & Sugerencias</h2>
      <div class="kv" id="vision-box">Sin foto o sugerencias aún.</div>
    </div>

    <div class="card">
      <h2>Derivación al Vendedor</h2>
      <div id="seller-container" class="kv">Todavía no se derivó al mostrador.</div>
    </div>

    <div class="card">
      <h2>Catálogo Activo (<span id="cat-count">0</span>)</h2>
      <div style="margin-bottom:8px;">
        <div style="font-size:11px;color:#8696a0;margin-bottom:4px;">Excel #1 Productos (.xlsx)</div>
        <input id="excel-input" type="file" accept=".xlsx" style="font-size:12px;color:#8696a0;width:100%;" />
      </div>
      <div id="catalog-list"></div>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <h2 style="margin:0;">Excel #2: Info Empresa</h2>
        <a href="/api/simulador/company-info/template" style="font-size:11px;color:#00a884;text-decoration:none;">Descargar plantilla</a>
      </div>
      <div style="margin-bottom:8px;">
        <input id="company-excel-input" type="file" accept=".xlsx" style="font-size:12px;color:#8696a0;width:100%;" />
      </div>
      <div class="kv" id="company-info-box">Cargando datos del local...</div>
    </div>
  </div>

  <script>
    const messagesEl = document.getElementById('messages');
    const formEl = document.getElementById('form');
    const inputEl = document.getElementById('input');
    const sendBtn = document.getElementById('send-btn');
    const resetBtn = document.getElementById('reset-btn');
    const statusLine = document.getElementById('status-line');
    const routerBox = document.getElementById('router-box');
    const vehicleBox = document.getElementById('vehicle-box');
    const sellerContainer = document.getElementById('seller-container');
    const catCount = document.getElementById('cat-count');
    const catalogList = document.getElementById('catalog-list');
    const excelInput = document.getElementById('excel-input');
    const companyExcelInput = document.getElementById('company-excel-input');
    const companyInfoBox = document.getElementById('company-info-box');
    const visionBox = document.getElementById('vision-box');
    const imgInput = document.getElementById('img-input');
    const imgBtn = document.getElementById('img-btn');
    const imgPreviewBar = document.getElementById('img-preview-bar');
    const imgPreviewName = document.getElementById('img-preview-name');
    const clearImgBtn = document.getElementById('clear-img-btn');
    let pendingImage = null;

    const LAYER_LABEL = {
      REGEX: '⚡ Capa 1: REGEX',
      VECTOR: '🧠 Capa 2: VECTOR pgvector',
      LLM: '🤖 Capa 3: GEMINI LLM'
    };

    function addBubble(text, type, meta, imageDataUrl) {
      const div = document.createElement('div');
      div.className = 'bubble ' + type;
      if (imageDataUrl) {
        const img = document.createElement('img');
        img.src = imageDataUrl;
        img.style.maxWidth = '200px';
        img.style.borderRadius = '8px';
        img.style.display = 'block';
        img.style.marginBottom = text ? '6px' : '0';
        div.appendChild(img);
      }
      if (text) {
        const textNode = document.createElement('div');
        textNode.textContent = text;
        div.appendChild(textNode);
      }

      if (meta && meta.resolvedBy) {
        const metaEl = document.createElement('div');
        metaEl.className = 'bubble-meta';
        const pill = document.createElement('span');
        pill.className = 'layer-pill layer-' + meta.resolvedBy;
        pill.textContent = LAYER_LABEL[meta.resolvedBy] || meta.resolvedBy;
        metaEl.appendChild(pill);

        const info = document.createElement('span');
        const scoreStr = meta.confidence !== null && meta.confidence !== undefined
          ? ' · sim ' + Number(meta.confidence).toFixed(2)
          : '';
        info.textContent = meta.intent + scoreStr + ' · ' + meta.latencyMs + 'ms';
        metaEl.appendChild(info);
        div.appendChild(metaEl);
      }

      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    async function addTypingBubble(text, meta) {
      const div = document.createElement('div');
      div.className = 'bubble out';
      const textNode = document.createElement('div');
      textNode.textContent = '✍️ escribiendo...';
      textNode.style.color = '#8696a0';
      div.appendChild(textNode);
      messagesEl.appendChild(div);
      messagesEl.scrollTop = messagesEl.scrollHeight;

      await new Promise((r) => setTimeout(r, 420));
      textNode.style.color = '';
      textNode.textContent = '';

      const full = text || '';
      const step = Math.max(2, Math.ceil(full.length / 75));
      for (let i = 0; i < full.length; i += step) {
        textNode.textContent = full.slice(0, i + step);
        messagesEl.scrollTop = messagesEl.scrollHeight;
        await new Promise((r) => setTimeout(r, 22));
      }
      textNode.textContent = full;

      if (meta && meta.resolvedBy) {
        const metaEl = document.createElement('div');
        metaEl.className = 'bubble-meta';
        const pill = document.createElement('span');
        pill.className = 'layer-pill layer-' + meta.resolvedBy;
        pill.textContent = LAYER_LABEL[meta.resolvedBy] || meta.resolvedBy;
        metaEl.appendChild(pill);

        const info = document.createElement('span');
        const scoreStr = meta.confidence !== null && meta.confidence !== undefined
          ? ' · sim ' + Number(meta.confidence).toFixed(2)
          : '';
        info.textContent = meta.intent + scoreStr + ' · ' + meta.latencyMs + 'ms';
        metaEl.appendChild(info);
        div.appendChild(metaEl);
      }
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    async function loadCatalog() {
      const res = await fetch('/api/simulador/catalog');
      const data = await res.json();
      catCount.textContent = data.total ?? 0;
      catalogList.innerHTML = (data.items || []).map(it =>
        '<div class="item-row"><strong>' + it.sku + '</strong> · ' + it.rawDescription +
        '<br/><span style="color:#00a884">$' + Number(it.basePrice).toLocaleString('es-AR') + '</span>' +
        (it.partBrand ? ' · ' + it.partBrand : '') + '</div>'
      ).join('');
    }

    async function sendMessage(text) {
      const hasImg = Boolean(pendingImage);
      if (!text.trim() && !hasImg) return;
      const imgSnapshot = pendingImage;
      pendingImage = null;
      imgPreviewBar.style.display = 'none';
      imgInput.value = '';

      addBubble(text, 'in', null, imgSnapshot ? imgSnapshot.dataUrl : null);
      inputEl.value = '';
      sendBtn.disabled = true;
      statusLine.textContent = hasImg ? 'Analizando foto con Gemini Vision...' : 'Enrutando (Regex -> Vector -> LLM)...';

      try {
        const res = await fetch('/api/simulador/message', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            imageBase64: imgSnapshot ? imgSnapshot.base64 : undefined,
            imageMimeType: imgSnapshot ? imgSnapshot.mimetype : undefined
          })
        });
        const data = await res.json();
        if (data.error) {
          addBubble('Error: ' + (data.message || data.error), 'out');
        } else {
          await addTypingBubble(data.reply, data);
          statusLine.textContent = 'Capa: ' + data.resolvedBy + ' | Estado: ' + data.state + ' | ' + data.latencyMs + 'ms';

          routerBox.innerHTML =
            '<div>Capa: <span class="layer-pill layer-' + data.resolvedBy + '">' + (LAYER_LABEL[data.resolvedBy] || data.resolvedBy) + '</span></div>' +
            '<div>Intent: <b>' + (data.intent || '-') + '</b></div>' +
            '<div>Latencia: <b>' + data.latencyMs + ' ms</b></div>' +
            (data.confidence !== null && data.confidence !== undefined
              ? '<div>Similitud / Confianza: <b>' + Number(data.confidence).toFixed(4) + '</b></div>'
              : '') +
            (data.matchedPattern
              ? '<div style="margin-top:4px;font-size:11px;color:#8696a0;">Match: <code>' + data.matchedPattern + '</code></div>'
              : '');

          const v = data.vehicleContext || {};
          vehicleBox.innerHTML =
            '<div>Marca: <b>' + (v.brand || '-') + '</b></div>' +
            '<div>Modelo: <b>' + (v.model || '-') + '</b></div>' +
            '<div>Año: <b>' + (v.year || '-') + '</b></div>' +
            '<div>Motor: <b>' + (v.engine || '-') + '</b></div>' +
            '<div>Chasis/Pat: <b>' + (v.vinOrPlate || '-') + '</b></div>' +
            '<div>Pieza: <b>' + (v.part || '-') + '</b></div>';

          const rel = data.relatedMatches || [];
          const vis = data.visionInfo;
          let visHtml = '';
          if (vis) {
            visHtml += '<div>Tipo foto: <b>' + (vis.imageAnalysisType || '-') + '</b></div>';
            if (vis.detectedSkuOrOem) visHtml += '<div>Código detectado: <b>' + vis.detectedSkuOrOem + '</b></div>';
            if (vis.imageObservation) visHtml += '<div style="margin-top:4px;">' + vis.imageObservation + '</div>';
          }
          if (rel.length > 0) {
            visHtml += '<div style="margin-top:6px;color:#00a884;font-weight:600;">Sugerencias en stock (' + rel.length + '):</div>';
            visHtml += rel.map(r => '<div>• ' + r.rawDescription + ' ($' + Number(r.finalPrice).toLocaleString('es-AR') + ')</div>').join('');
          }
          visionBox.innerHTML = visHtml || 'Sin foto o sugerencias en este turno.';

          if (data.sellerNotification) {
            sellerContainer.innerHTML = '<div class="seller-box">' + data.sellerNotification + '</div>';
          }
        }
      } catch (err) {
        addBubble('Error de conexión con el servidor.', 'out');
      } finally {
        sendBtn.disabled = false;
        inputEl.focus();
      }
    }

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      sendMessage(inputEl.value);
    });

    document.querySelectorAll('.chip').forEach(btn => {
      btn.addEventListener('click', () => sendMessage(btn.dataset.text));
    });

    imgBtn.addEventListener('click', () => imgInput.click());
    clearImgBtn.addEventListener('click', () => {
      pendingImage = null;
      imgPreviewBar.style.display = 'none';
      imgInput.value = '';
    });
    imgInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result;
        pendingImage = { dataUrl, base64: dataUrl.split(',')[1], mimetype: file.type || 'image/jpeg' };
        imgPreviewName.textContent = '📷 ' + file.name;
        imgPreviewBar.style.display = 'flex';
      };
      reader.readAsDataURL(file);
    });

    resetBtn.addEventListener('click', async () => {
      await fetch('/api/simulador/reset', { method: 'POST' });
      messagesEl.innerHTML = '<div class="bubble out">Chat reiniciado. Listo para una nueva prueba.</div>';
      routerBox.textContent = 'Esperando primer mensaje...';
      vehicleBox.textContent = 'Sin datos todavía';
      visionBox.textContent = 'Sin foto o sugerencias aún.';
      sellerContainer.textContent = 'Todavía no se derivó al mostrador.';
      statusLine.textContent = 'Estado: reiniciado';
    });

    excelInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result.split(',')[1];
        statusLine.textContent = 'Procesando Excel...';
        const res = await fetch('/api/simulador/upload-excel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, base64 })
        });
        const data = await res.json();
        addBubble('Excel cargado: ' + data.processed + ' artículos sincronizados (' + data.skipped + ' omitidos).', 'out');
        statusLine.textContent = 'Catálogo actualizado';
        async function loadCompanyInfo() {
      try {
        const res = await fetch('/api/simulador/company-info');
        const info = await res.json();
        const extras = Array.isArray(info?.companyInfo?.extras) ? info.companyInfo.extras : [];
        companyInfoBox.innerHTML =
          '<div>Local: <b>' + (info.businessName || '-') + '</b></div>' +
          '<div>Horarios: <b>' + (info.businessHours || '-') + '</b></div>' +
          '<div>Pagos: <b>' + (info.paymentMethods || '-') + '</b></div>' +
          '<div>Envíos: <b>' + (info.shippingInfo || '-') + '</b></div>' +
          (extras.length > 0 ? '<div>Extras: <b>' + extras.map(e => e.topic).join(', ') + '</b></div>' : '');
      } catch {}
    }

    companyExcelInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result.split(',')[1];
        statusLine.textContent = 'Procesando Excel de empresa...';
        const res = await fetch('/api/simulador/upload-company-excel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, base64 })
        });
        const data = await res.json();
        if (!res.ok) {
          addBubble('Error en Excel de empresa: ' + (data.message || 'archivo inválido'), 'out');
          return;
        }
        addBubble(
          'Excel de empresa cargado: ' + data.updatedFields.length + ' campos principales y ' + data.extrasCount + ' reglas extra actualizadas.',
          'out'
        );
        statusLine.textContent = 'Info de empresa actualizada';
        loadCompanyInfo();
      };
      reader.readAsDataURL(file);
    });

    loadCatalog();
    loadCompanyInfo();
      };
      reader.readAsDataURL(file);
    });

    async function loadCompanyInfo() {
      try {
        const res = await fetch('/api/simulador/company-info');
        const info = await res.json();
        const extras = Array.isArray(info?.companyInfo?.extras) ? info.companyInfo.extras : [];
        companyInfoBox.innerHTML =
          '<div>Local: <b>' + (info.businessName || '-') + '</b></div>' +
          '<div>Horarios: <b>' + (info.businessHours || '-') + '</b></div>' +
          '<div>Pagos: <b>' + (info.paymentMethods || '-') + '</b></div>' +
          '<div>Envíos: <b>' + (info.shippingInfo || '-') + '</b></div>' +
          (extras.length > 0 ? '<div>Extras: <b>' + extras.map(e => e.topic).join(', ') + '</b></div>' : '');
      } catch {}
    }

    companyExcelInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result.split(',')[1];
        statusLine.textContent = 'Procesando Excel de empresa...';
        const res = await fetch('/api/simulador/upload-company-excel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, base64 })
        });
        const data = await res.json();
        if (!res.ok) {
          addBubble('Error en Excel de empresa: ' + (data.message || 'archivo inválido'), 'out');
          return;
        }
        addBubble(
          'Excel de empresa cargado: ' + data.updatedFields.length + ' campos principales y ' + data.extrasCount + ' reglas extra actualizadas.',
          'out'
        );
        statusLine.textContent = 'Info de empresa actualizada';
        loadCompanyInfo();
      };
      reader.readAsDataURL(file);
    });

    loadCatalog();
    loadCompanyInfo();
  </script>
</body>
</html>`;
