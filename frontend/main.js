
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import "./style.css";

const $ = (s) => document.querySelector(s);
const state = { lang: localStorage.getItem("lang") || "ru", items: [], timer: null, seen: new Set(), running:false, scanning:false };
const dict = {
 ru: {
  title:"GIFTS HUNTER", subtitle:"Мульти-маркетплейс мониторинг Telegram NFT gifts",
  dashboard:"Мониторинг", settings:"Подключения", max:"Максимальная цена", interval:"Интервал проверки",
  source:"Источники", all:"Агрегатор Swift Gifts (TON)", portals:"Portals напрямую (GRAM)",
  api:"Swift Gifts API key", portalsKey:"Portals Partner API key", save:"Сохранить настройки",
  search:"Найти сейчас", start:"Запустить мониторинг", stop:"Остановить", status:"Статус",
  price:"Цена, TON", collection:"Подарок / коллекция", market:"Маркетплейс", traits:"Атрибуты",
  link:"Открыть", results:"Найденные предложения", empty:"Пока нет объявлений. Добавь API-ключ и запусти поиск.",
  ready:"Готово", searching:"Ищу объявления…", saved:"Настройки сохранены", running:"Мониторинг активен",
  stopped:"Мониторинг остановлен", newTitle:"Найден новый дешёвый подарок", keyHelp:"Ключи API получаются у соответствующих площадок. Не отправляй их никому.",
  apiNeeded:"Выбери один или оба источника. Лимит цены считается в валюте выбранного источника: TON для агрегатора, GRAM для Portals.",
  sources:"Агрегатор может отдавать MRKT, Portals, Swift и on-chain рынки — состав зависит от доступности провайдеров. Tonnel теперь часть MRKT. Portals API напрямую показывает цены в GRAM.",
  partial:"Часть площадок может временно не отвечать; статус partial показывается в диагностике.",
  test:"Проверить подключение", noKey:"Нет API-ключа", threshold:"Порог уведомлений",
  note:"Без MTProto и без входа в Telegram в программе. Покупки не автоматизируются. Кнопка открытия ведёт на страницу лота; наличие ссылки зависит от площадки.",
  diagnostic:"Диагностика", count:"Объявлений", cheapest:"Самая низкая цена", alerts:"Ниже порога",
  sourceSwift:"Swift Gifts агрегатор", sourcePortals:"Portals напрямую", sourceAll:"Все рынки агрегатора",
  searchErr:"Ошибка поиска", noResults:"Нет результатов по текущему фильтру", copy:"Скопировать"
 },
 en: {
  title:"GIFTS HUNTER", subtitle:"Multi-marketplace Telegram NFT gifts monitor",
  dashboard:"Monitor", settings:"Connections", max:"Maximum price", interval:"Scan interval",
  source:"Sources", all:"Swift Gifts aggregator (TON)", portals:"Portals direct (GRAM)",
  api:"Swift Gifts API key", portalsKey:"Portals Partner API key", save:"Save settings",
  search:"Search now", start:"Start monitoring", stop:"Stop", status:"Status",
  price:"Price, TON", collection:"Gift / collection", market:"Marketplace", traits:"Attributes",
  link:"Open", results:"Listings", empty:"No listings yet. Add an API key and run a search.",
  ready:"Ready", searching:"Searching listings…", saved:"Settings saved", running:"Monitoring active",
  stopped:"Monitoring stopped", newTitle:"New cheap gift found", keyHelp:"Get API keys from the relevant marketplaces. Never share them.",
  apiNeeded:"Use one or both sources. The maximum-price filter uses the selected source currency: TON for the aggregator, GRAM for Portals.",
  sources:"The aggregator may expose MRKT, Portals, Swift and on-chain markets, subject to provider availability. Tonnel is now part of MRKT. Direct Portals API prices are in GRAM.",
  partial:"Some marketplaces may temporarily fail; partial status is shown in diagnostics.",
  test:"Test connection", noKey:"API key missing", threshold:"Alert threshold",
  note:"No MTProto or Telegram login in the app. Purchases are not automated. Open links go to a listing page when supplied by the marketplace.",
  diagnostic:"Diagnostics", count:"Listings", cheapest:"Lowest price", alerts:"Below threshold",
  sourceSwift:"Swift Gifts aggregator", sourcePortals:"Portals direct", sourceAll:"All aggregator markets",
  searchErr:"Search error", noResults:"No results for the current filter", copy:"Copy"
 }
};
const t = (k) => dict[state.lang][k] || k;

function renderShell(){
 $("#app").innerHTML = `
 <div class="ambient a1"></div><div class="ambient a2"></div>
 <main class="shell">
  <header class="topbar glass">
   <div class="brand"><div class="brand-icon">✦</div><div><div class="brand-name">TELEGRAM <span>GIFTS HUNTER</span></div><div class="brand-sub">GLASS EDITION · NFT MARKET INTELLIGENCE</div></div></div>
   <div class="top-actions"><span class="live-dot"></span><span id="topStatus">OFFLINE</span><button class="lang" id="langBtn">RU / EN</button></div>
  </header>
  <nav class="tabs"><button class="tab active" data-tab="monitor">◈ <span data-i="dashboard"></span></button><button class="tab" data-tab="settings">⚙ <span data-i="settings"></span></button></nav>
  <section id="monitorView">
   <div class="hero"><div><div class="eyebrow">MARKET SCANNER / 01</div><h1 data-i="title"></h1><p data-i="subtitle"></p></div><div class="hero-chip"><span class="pulse"></span> <span id="heroStatus">IDLE</span></div></div>
   <div class="control-grid glass">
    <label><span data-i="max"></span><div class="input-wrap"><input id="maxPrice" type="number" min="0" step="0.01" value="10"><b>TON</b></div></label>
    <label><span data-i="interval"></span><div class="input-wrap"><input id="interval" type="number" min="15" max="3600" step="5" value="30"><b>SEC</b></div></label>
    <label class="source-select"><span data-i="source"></span><select id="source"><option value="all" data-i="sourceAll"></option><option value="portals" data-i="sourcePortals"></option></select></label>
    <div class="actions"><button class="btn primary" id="searchBtn">⌕ <span data-i="search"></span></button><button class="btn success" id="startBtn">▶ <span data-i="start"></span></button><button class="btn danger hidden" id="stopBtn">■ <span data-i="stop"></span></button></div>
   </div>
   <div class="stats">
    <div class="stat glass"><small data-i="count"></small><strong id="countStat">—</strong><em>LIVE SNAPSHOT</em></div>
    <div class="stat glass"><small data-i="cheapest"></small><strong id="cheapStat">—</strong><em>TON</em></div>
    <div class="stat glass"><small data-i="alerts"></small><strong id="alertStat">—</strong><em>PRICE FILTER</em></div>
   </div>
   <div class="section-head"><div><div class="eyebrow">LIVE FEED / 02</div><h2 data-i="results"></h2></div><div class="feed-meta" id="lastScan">—</div></div>
   <div id="listings" class="listing-grid"><div class="empty glass" data-i="empty"></div></div>
   <div class="diagnostics glass"><div class="diag-title">◉ <span data-i="diagnostic"></span></div><div id="diagText">—</div></div>
  </section>
  <section id="settingsView" class="hidden">
   <div class="hero"><div><div class="eyebrow">CONFIGURATION / 03</div><h1 data-i="settings"></h1><p data-i="keyHelp"></p></div></div>
   <div class="settings-card glass">
    <div class="settings-note" data-i="apiNeeded"></div>
    <label><span data-i="api"></span><input id="swiftKey" type="password" placeholder="X-API-KEY"></label>
    <label><span data-i="portalsKey"></span><input id="portalsKey" type="password" placeholder="partners …"></label>
    <div class="hint" data-i="sources"></div>
    <div class="hint" data-i="partial"></div>
    <button class="btn primary" id="saveBtn">✓ <span data-i="save"></span></button>
    <div class="hint" data-i="note"></div>
    <button class="btn ghost" id="testBtn">◎ <span data-i="test"></span></button>
    <div id="settingsStatus" class="status-text"></div>
   </div>
  </section>
  <footer><span>TELEGRAM GIFTS HUNTER <b>0.4.0</b></span><span>RUST CORE · TAURI 2 · NO MTProto</span></footer>
 </main>`;
 applyLanguage();
}

function applyLanguage(){
 document.documentElement.lang = state.lang;
 document.querySelectorAll("[data-i]").forEach(el => el.textContent = t(el.dataset.i));
 $("#langBtn").textContent = state.lang === "ru" ? "RU / EN" : "EN / RU";
}
function updatePriceUnit(){
 const unit = $("#source")?.value === "portals" ? "GRAM" : "TON";
 const el = $("#priceUnit");
 if (el) el.textContent = unit;
 const priceLabel = document.querySelector('[data-i="max"]');
 if (priceLabel) priceLabel.textContent = `${t("max")} (${unit})`;
}
function setStatus(text, online=false){
 $("#topStatus").textContent = online ? "MONITORING" : "READY";
 $("#heroStatus").textContent = text;
}
async function loadSettings(){
 try {
  const s = await invoke("get_settings");
  $("#swiftKey").value = s.swift_api_key || "";
  $("#portalsKey").value = s.portals_api_key || "";
  $("#maxPrice").value = s.max_price ?? 10;
  $("#interval").value = s.interval_seconds ?? 30;
 } catch(e) { console.error(e); }
}
async function saveSettings(){
 const s = {
  swift_api_key: $("#swiftKey").value.trim(),
  portals_api_key: $("#portalsKey").value.trim(),
  max_price: Number($("#maxPrice").value || 0),
  interval_seconds: Math.max(15, Number($("#interval").value || 30))
 };
 await invoke("save_settings", { settings:s });
 $("#settingsStatus").textContent = t("saved");
}
function priceOf(x){
 const raw = x.price ?? x.totalPrice ?? x.normalized?.price;
 const n = typeof raw === "string" ? Number(raw.replace(",", ".")) : Number(raw);
 return Number.isFinite(n) ? n : Number.POSITIVE_INFINITY;
}
function currencyOf(x){ return String(x.currency || x.currency_code || "TON").toUpperCase(); }
function idOf(x){ return String(x.giftId || x.id || x.slug || `${x.provider}-${x.number}-${priceOf(x)}`); }
function escapeHtml(v){ return String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function attributesText(a){
 if(!a) return "";
 if(Array.isArray(a)) return a.map(x => `${x.type||x.name||""}: ${x.value||""}`).join(" · ");
 return Object.entries(a).map(([k,v])=>`${k}: ${v?.value ?? v}`).join(" · ");
}
function renderListings(items){
 const box = $("#listings");
 if(!items.length){ box.innerHTML = `<div class="empty glass">${t("noResults")}</div>`; return; }
 box.innerHTML = items.map(x => {
  const price = priceOf(x);
  const title = x.title || x.name || x.slug || "Telegram Gift";
  const provider = String(x.provider || x.market || "telegram").toUpperCase();
  const link = x.webapp_url || x.link || (x.slug ? `https://t.me/nft/${x.slug}` : "https://t.me");
  const image = x.photo_url || x.source_image_url || "";
  const attr = attributesText(x.attributes);
  return `<article class="listing glass">
   <div class="listing-art">${image ? `<img src="${escapeHtml(image)}" loading="lazy" onerror="this.style.display='none'">` : `<span>✦</span>`}</div>
   <div class="listing-body"><div class="listing-top"><span class="provider">${escapeHtml(provider)}</span><span class="price">${Number.isFinite(price) ? price.toFixed(3) : "—"} <small>${escapeHtml(currency)}</small></span></div>
   <h3>${escapeHtml(title)} ${x.number ? `<small>#${escapeHtml(x.number)}</small>` : ""}</h3>
   <p>${escapeHtml(attr || "Collectible Telegram gift")}</p>
   <div class="listing-bottom"><span>${escapeHtml(x.slug || x.giftId || "")}</span><button class="open-btn" data-link="${encodeURIComponent(link)}">${t("link")} ↗</button></div></div>
  </article>`;
 }).join("");
 box.querySelectorAll(".open-btn").forEach(btn => btn.addEventListener("click", async () => {
  await openUrl(decodeURIComponent(btn.dataset.link));
 }));
}
async function scan({notifyNew=false}={}){
 if (state.scanning) return;
 state.scanning = true;
 const max = Number($("#maxPrice").value || 0);
 setStatus(t("searching"));
 $("#searchBtn").disabled = true;
 try{
  await saveSettings();
  const res = await invoke("search_gifts", { maxPrice:max, source:$("#source").value });
  const items = (res.items || []).filter(x => Number.isFinite(priceOf(x))).sort((a,b)=>priceOf(a)-priceOf(b));
  const below = items.filter(x => max <= 0 || priceOf(x) <= max);
  if(notifyNew){
   let permission = await isPermissionGranted();
   if(!permission) permission = (await requestPermission()) === "granted";
   for(const item of below){
    const id = idOf(item);
    if(!state.seen.has(id)){
     state.seen.add(id);
     if(permission) sendNotification({title:t("newTitle"), body:`${item.title || item.slug || "Gift"} — ${priceOf(item).toFixed(3)} ${currencyOf(item)}`});
    }
   }
  } else {
   items.forEach(x=>state.seen.add(idOf(x)));
  }
  state.items = items;
  renderListings(items);
  $("#countStat").textContent = items.length;
  $("#cheapStat").textContent = items.length ? `${priceOf(items[0]).toFixed(3)} ${currencyOf(items[0])}` : "—";
  $("#alertStat").textContent = below.length;
  $("#lastScan").textContent = new Date().toLocaleTimeString();
  $("#diagText").textContent = `${res.diagnostics || "Sources queried: " + (res.sources || "Swift Gifts aggregator")}`;
  setStatus(t("ready"), state.running);
 }catch(e){
  $("#diagText").textContent = `${t("searchErr")}: ${String(e)}`;
  setStatus("ERROR");
 }finally{ $("#searchBtn").disabled = false; state.scanning = false; }
}
function startMonitor(){
 if(state.running) return;
 state.running = true;
 $("#startBtn").classList.add("hidden"); $("#stopBtn").classList.remove("hidden");
 setStatus(t("running"), true);
 scan({notifyNew:false});
 state.timer = setInterval(()=>scan({notifyNew:true}), Math.max(15,Number($("#interval").value||30))*1000);
}
function stopMonitor(){
 state.running = false; clearInterval(state.timer); state.timer = null;
 $("#startBtn").classList.remove("hidden"); $("#stopBtn").classList.add("hidden");
 setStatus(t("stopped"));
}
function bind(){
 $("#langBtn").onclick=()=>{state.lang=state.lang==="ru"?"en":"ru";localStorage.setItem("lang",state.lang);applyLanguage();renderListings(state.items);};
 document.querySelectorAll(".tab").forEach(btn=>btn.onclick=()=>{
  document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===btn));
  $("#monitorView").classList.toggle("hidden",btn.dataset.tab!=="monitor");
  $("#settingsView").classList.toggle("hidden",btn.dataset.tab!=="settings");
 });
 $("#saveBtn").onclick=saveSettings;
 $("#searchBtn").onclick=()=>scan();
 $("#startBtn").onclick=startMonitor;
 $("#stopBtn").onclick=stopMonitor;
 $("#source").onchange=updatePriceUnit;
 $("#testBtn").onclick=async()=>{
  try { const r=await invoke("test_connections"); $("#settingsStatus").textContent=r; }
  catch(e){$("#settingsStatus").textContent=String(e);}
 };
}
renderShell(); bind(); loadSettings();
