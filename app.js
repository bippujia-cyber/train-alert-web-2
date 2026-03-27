const els = {
  placeQuery: document.getElementById("placeQuery"),
  searchPlaceBtn: document.getElementById("searchPlaceBtn"),
  searchMeta: document.getElementById("searchMeta"),
  searchResults: document.getElementById("searchResults"),
  map: document.getElementById("map"),
  destLat: document.getElementById("destLat"),
  destLng: document.getElementById("destLng"),
  radiusMeters: document.getElementById("radiusMeters"),
  vibrateEnabled: document.getElementById("vibrateEnabled"),
  soundEnabled: document.getElementById("soundEnabled"),
  notificationEnabled: document.getElementById("notificationEnabled"),
  saveDestinationBtn: document.getElementById("saveDestinationBtn"),
  startBtn: document.getElementById("startBtn"),
  stopBtn: document.getElementById("stopBtn"),
  testAlertBtn: document.getElementById("testAlertBtn"),
  status: document.getElementById("status"),
  envChecklist: document.getElementById("envChecklist"),
  currentPos: document.getElementById("currentPos"),
  destinationPos: document.getElementById("destinationPos"),
  distanceText: document.getElementById("distanceText"),
  watchState: document.getElementById("watchState"),
};

const STORAGE_KEY = "train-alert-settings-v1";

const state = {
  destination: null,
  radiusMeters: 800,
  watchId: null,
  hasTriggered: false,
  mapReady: false,
  mapInstance: null,
  destMarker: null,
  currentMarker: null,
};

function setStatus(msg) {
  els.status.textContent = msg;
}

function fmtCoord(value) {
  return Number(value).toFixed(6);
}

function fmtMeters(meters) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function saveSettings() {
  const payload = {
    destination: state.destination,
    radiusMeters: Number(els.radiusMeters.value) || 800,
    vibrateEnabled: els.vibrateEnabled.checked,
    soundEnabled: els.soundEnabled.checked,
    notificationEnabled: els.notificationEnabled.checked,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function setDestination(dest, opts = {}) {
  state.destination = dest;
  if (dest) {
    els.destLat.value = String(dest.lat);
    els.destLng.value = String(dest.lng);
    els.destinationPos.textContent = `${fmtCoord(dest.lat)}, ${fmtCoord(dest.lng)}`;
    if (opts.statusMessage) setStatus(opts.statusMessage);
  } else {
    els.destinationPos.textContent = "-";
  }

  saveSettings();
  syncMapDestination();
}

function loadSettings() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    if (Number.isFinite(data.destination?.lat) && Number.isFinite(data.destination?.lng)) {
      setDestination({ lat: data.destination.lat, lng: data.destination.lng });
    }
    if (typeof data.radiusMeters === "number") {
      state.radiusMeters = data.radiusMeters;
      els.radiusMeters.value = String(data.radiusMeters);
    }
    els.vibrateEnabled.checked = data.vibrateEnabled !== false;
    els.soundEnabled.checked = data.soundEnabled !== false;
    els.notificationEnabled.checked = data.notificationEnabled !== false;
  } catch {
    // ignore broken localStorage value
  }
}

function parseDestination() {
  const lat = Number(els.destLat.value);
  const lng = Number(els.destLng.value);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function clearSearchResults() {
  els.searchResults.innerHTML = "";
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function geocodePlace(query) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("q", query);
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("limit", "8");

  const res = await fetch(url.toString(), {
    headers: {
      "Accept-Language": "ja",
    },
  });
  if (!res.ok) throw new Error(`検索失敗: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

function renderSearchResults(items) {
  clearSearchResults();
  if (!items.length) {
    els.searchMeta.textContent = "候補が見つかりませんでした。別のキーワードで試してください。";
    return;
  }
  els.searchMeta.textContent = `候補 ${items.length} 件（タップで目的地に設定）`;

  const frag = document.createDocumentFragment();
  for (const item of items) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    const title = item.display_name || "候補";
    const sub = `${fmtCoord(lat)}, ${fmtCoord(lng)}`;
    btn.innerHTML = `${escapeHtml(title)}<span class="sub">${escapeHtml(sub)}</span>`;
    btn.addEventListener("click", () => {
      setDestination({ lat, lng }, { statusMessage: "検索結果から目的地を設定しました" });
      flyToDestination();
    });
    li.appendChild(btn);
    frag.appendChild(li);
  }
  els.searchResults.appendChild(frag);
}

async function askNotificationPermissionIfNeeded() {
  if (!("Notification" in window)) return "unsupported";
  if (!els.notificationEnabled.checked) return "disabled";
  if (Notification.permission === "granted") return "granted";
  const result = await Notification.requestPermission();
  renderEnvChecklist();
  return result;
}

function playAlertSound() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  const ctx = new AudioContextClass();
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.value = 0.001;
  gain.connect(ctx.destination);

  const notes = [880, 988, 1047];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(gain);
    const start = now + i * 0.16;
    const end = start + 0.12;
    osc.start(start);
    osc.stop(end);
  });

  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
}

function triggerAlert(distanceMeters) {
  const distanceLabel = fmtMeters(distanceMeters);
  setStatus(`到着圏内です（${distanceLabel}）`);

  if (els.vibrateEnabled.checked && "vibrate" in navigator) {
    navigator.vibrate([300, 120, 300, 120, 600]);
  }

  if (els.soundEnabled.checked) {
    playAlertSound();
  }

  if (els.notificationEnabled.checked && "Notification" in window && Notification.permission === "granted") {
    new Notification("乗り過ごし防止アラート", {
      body: `目的地まで ${distanceLabel} です。降車の準備をしてください。`,
      tag: "train-stop-alert",
      renotify: true,
    });
  }
}

function onPosition(position) {
  const current = {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
  };

  els.currentPos.textContent = `${fmtCoord(current.lat)}, ${fmtCoord(current.lng)}`;
  syncMapCurrent(current);

  if (!state.destination) return;

  const distanceMeters = haversineMeters(
    current.lat,
    current.lng,
    state.destination.lat,
    state.destination.lng
  );
  els.distanceText.textContent = fmtMeters(distanceMeters);

  const threshold = Number(els.radiusMeters.value) || state.radiusMeters;
  if (distanceMeters <= threshold && !state.hasTriggered) {
    state.hasTriggered = true;
    triggerAlert(distanceMeters);
  }

  // Once user is far away again, allow re-trigger.
  if (distanceMeters > threshold * 1.3) {
    state.hasTriggered = false;
  }
}

function onPositionError(err) {
  setStatus(`位置取得エラー: ${err.message}`);
}

function stopWatch() {
  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
  els.watchState.textContent = "停止中";
  setStatus("監視を停止しました");
}

async function startWatch() {
  if (!("geolocation" in navigator)) {
    setStatus("このブラウザでは位置情報が使えません");
    return;
  }
  if (!state.destination) {
    setStatus("先に目的地を設定してください");
    return;
  }

  state.radiusMeters = Number(els.radiusMeters.value) || 800;
  state.hasTriggered = false;
  saveSettings();
  await askNotificationPermissionIfNeeded();

  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
  }

  state.watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, {
    enableHighAccuracy: true,
    maximumAge: 2000,
    timeout: 10000,
  });

  els.watchState.textContent = "監視中";
  setStatus("位置情報を監視しています");
}

function saveDestination() {
  const dest = parseDestination();
  if (!dest) {
    setStatus("目的地の緯度経度を正しく入力してください");
    return;
  }
  setDestination(dest, { statusMessage: "目的地を保存しました" });
  flyToDestination();
}

function testAlert() {
  triggerAlert(Number(els.radiusMeters.value) || 800);
}

function bindEvents() {
  els.saveDestinationBtn.addEventListener("click", saveDestination);
  els.startBtn.addEventListener("click", startWatch);
  els.stopBtn.addEventListener("click", stopWatch);
  els.testAlertBtn.addEventListener("click", testAlert);
  els.searchPlaceBtn.addEventListener("click", runPlaceSearch);
  els.placeQuery.addEventListener("keydown", (e) => {
    if (e.key === "Enter") runPlaceSearch();
  });

  els.radiusMeters.addEventListener("change", saveSettings);
  els.vibrateEnabled.addEventListener("change", saveSettings);
  els.soundEnabled.addEventListener("change", saveSettings);
  els.notificationEnabled.addEventListener("change", saveSettings);
}

async function runPlaceSearch() {
  const q = (els.placeQuery.value || "").trim();
  if (!q) {
    els.searchMeta.textContent = "検索キーワードを入力してください。";
    clearSearchResults();
    return;
  }
  els.searchMeta.textContent = "検索中…";
  clearSearchResults();
  try {
    const items = await geocodePlace(q);
    renderSearchResults(items);
  } catch (e) {
    els.searchMeta.textContent = "検索に失敗しました。通信状態を確認してください。";
  }
}

function initMap() {
  if (!els.map || typeof L === "undefined") return;

  const initial = state.destination || { lat: 35.681236, lng: 139.767125 };
  const map = L.map(els.map, { zoomControl: true }).setView([initial.lat, initial.lng], 14);
  state.mapInstance = map;

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  state.destMarker = L.marker([initial.lat, initial.lng], { draggable: true }).addTo(map);
  state.destMarker.on("dragend", () => {
    const p = state.destMarker.getLatLng();
    setDestination({ lat: p.lat, lng: p.lng }, { statusMessage: "ピン移動で目的地を設定しました" });
  });

  map.on("click", (e) => {
    setDestination({ lat: e.latlng.lat, lng: e.latlng.lng }, { statusMessage: "地図タップで目的地を設定しました" });
    flyToDestination();
  });

  state.mapReady = true;
  syncMapDestination();
}

function syncMapDestination() {
  if (!state.mapReady || !state.destination || !state.destMarker) return;
  state.destMarker.setLatLng([state.destination.lat, state.destination.lng]);
}

function syncMapCurrent(current) {
  if (!state.mapReady || !state.mapInstance) return;
  if (!state.currentMarker) {
    state.currentMarker = L.circleMarker([current.lat, current.lng], {
      radius: 6,
      color: "#38bdf8",
      weight: 2,
      fillColor: "#38bdf8",
      fillOpacity: 0.35,
    }).addTo(state.mapInstance);
  } else {
    state.currentMarker.setLatLng([current.lat, current.lng]);
  }
}

function flyToDestination() {
  if (!state.mapReady || !state.mapInstance || !state.destination) return;
  state.mapInstance.flyTo([state.destination.lat, state.destination.lng], Math.max(state.mapInstance.getZoom(), 14), {
    animate: true,
    duration: 0.8,
  });
}

function isStandaloneMode() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function buildEnvChecks() {
  const checks = [];
  checks.push({
    ok: window.isSecureContext,
    text: window.isSecureContext ? "HTTPSで開いています" : "HTTPSで開いてください（通知はHTTPS必須）",
  });
  checks.push({
    ok: isStandaloneMode(),
    text: isStandaloneMode()
      ? "ホーム画面アプリから起動中です"
      : "Safari共有メニューから「ホーム画面に追加」して起動してください",
  });
  checks.push({
    ok: "serviceWorker" in navigator,
    text: "serviceWorker" in navigator ? "Service Worker対応ブラウザです" : "Service Worker非対応です",
  });
  checks.push({
    ok: "Notification" in window,
    text: "Notification" in window ? `通知権限: ${Notification.permission}` : "Web通知非対応です",
  });
  checks.push({
    ok: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    text: "集中モード/消音時は通知音が抑制される場合があります",
  });
  return checks;
}

function renderEnvChecklist() {
  if (!els.envChecklist) return;
  const checks = buildEnvChecks();
  els.envChecklist.innerHTML = "";
  for (const item of checks) {
    const li = document.createElement("li");
    li.className = item.ok ? "ok" : "ng";
    li.textContent = `${item.ok ? "OK" : "要確認"}: ${item.text}`;
    els.envChecklist.appendChild(li);
  }
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  try {
    await navigator.serviceWorker.register("./service-worker.js");
  } catch {
    // SW registration failure does not block foreground alerts.
  } finally {
    renderEnvChecklist();
  }
}

loadSettings();
bindEvents();
initMap();
renderEnvChecklist();
registerServiceWorker();
