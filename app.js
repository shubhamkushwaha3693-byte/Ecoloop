/* EcoLoop MVP
 * Frontend demo mode: data and wallet are stored in this browser's localStorage.
 * Real multi-device deposits require the Supabase schema and policies in /supabase.
 */

const STORAGE = {
  profile: 'ecoloop_profile_v1',
  bag: 'ecoloop_deposit_bag_v1',
  deposits: 'ecoloop_deposits_v1',
  wallet: 'ecoloop_wallet_v1',
  transactions: 'ecoloop_transactions_v1'
};

const POINT_RATES = { PET: 10, HDPE: 12, Paper: 6, Aluminium: 18, Glass: 5, Multilayer: 2 };
const DEMO_REWARDS = [
  { id: 'seed-kit', title: 'Community seed kit', description: 'A sample eco-reward concept', points: 120, icon: '✿' },
  { id: 'refill-pass', title: 'Refill station pass', description: 'Illustrative partner reward', points: 250, icon: '♧' },
  { id: 'green-badge', title: 'Green contributor badge', description: 'Digital demo badge', points: 80, icon: '✳' }
];

let products = [];
let centres = [];
let currentProduct = null;
let scannerControls = null;
let staffScannerControls = null;
let map = null;
let mapMarkers = [];
let activeMaterialFilter = 'all';
let pendingReviewToken = null;
let toastTimer = null;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const readStore = (key, fallback) => {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) : fallback; }
  catch (error) { console.warn(`Could not read ${key}`, error); return fallback; }
};
const writeStore = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const profile = () => readStore(STORAGE.profile, { name: 'Eco User' });
const deposits = () => readStore(STORAGE.deposits, []);
const bag = () => readStore(STORAGE.bag, []);
const wallet = () => readStore(STORAGE.wallet, { points: 0, totalWeight: 0, carbonEstimate: 0, verifiedDeposits: 0 });
const transactions = () => readStore(STORAGE.transactions, []);

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}

function setStatus(element, message, kind = '') {
  if (!element) return;
  element.textContent = message;
  element.className = `inline-status ${kind}`.trim();
}

function setPage(page) {
  const names = { dashboard: 'Overview', scan: 'Scan product', centres: 'Collection centres', wallet: 'Rewards wallet', staff: 'Centre staff' };
  $$('.page-section').forEach(section => section.classList.toggle('active', section.id === `page-${page}`));
  $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.page === page));
  $('#pageCrumb').textContent = names[page] || 'Overview';
  $('#topbarTitle').textContent = ({
    dashboard: 'Good for the planet. Good for you.',
    scan: 'Understand the packaging before you dispose.',
    centres: 'Find a place that accepts the material.',
    wallet: 'Your verified actions, reflected in points.',
    staff: 'Verify deposits with care and consistency.'
  })[page] || 'EcoLoop';
  $('#sidebar').classList.remove('open');
  if (page === 'centres') setTimeout(initMap, 80);
  if (page === 'wallet') renderWallet();
  if (page === 'staff') renderStaffHistory();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function navigateFrom(target) {
  const page = target?.dataset?.go;
  if (page) setPage(page);
}

async function loadData() {
  try {
    const [productResponse, centreResponse] = await Promise.all([
      fetch('data/products.json'), fetch('data/centres.json')
    ]);
    if (!productResponse.ok || !centreResponse.ok) throw new Error('Could not load local demo data.');
    products = await productResponse.json();
    centres = await centreResponse.json();
  } catch (error) {
    console.error(error);
    setStatus($('#scanStatus'), 'Local demo data could not load. Run this project with Live Server, not by opening the file directly.', 'error');
    products = [];
    centres = [];
  }
  renderDemoProductButtons();
  renderCentres();
}

function renderProfile() {
  const name = profile().name || 'Eco User';
  $('#profileName').textContent = name;
  $('.avatar').textContent = name.trim().charAt(0).toUpperCase() || 'U';
  $('#userNameInput').value = name;
}

function renderDemoProductButtons() {
  $('#demoProductButtons').innerHTML = products.map(product => `
    <button class="demo-chip" data-demo-code="${esc(product.barcode)}">${esc(product.material)} · ${esc(product.name.replace('Demo ', '').split(' · ')[0])}</button>
  `).join('');
}

function updateDashboard() {
  const currentWallet = wallet();
  $('#statPoints').textContent = currentWallet.points.toLocaleString('en-IN');
  $('#statDeposits').textContent = currentWallet.verifiedDeposits;
  $('#statWeight').textContent = Number(currentWallet.totalWeight || 0).toFixed(2);
  $('#statCarbon').textContent = Number(currentWallet.carbonEstimate || 0).toFixed(2);
  renderRecentActivity();
}

function renderRecentActivity() {
  const list = transactions().slice(0, 4);
  $('#recentActivity').innerHTML = list.length ? list.map(tx => `
    <div class="activity-item"><span class="activity-icon">${tx.type === 'redeem' ? '◇' : '♻'}</span><div class="activity-info"><strong>${esc(tx.title)}</strong><small>${esc(new Date(tx.createdAt).toLocaleString())}</small></div><span class="activity-points">${tx.points > 0 ? '+' : ''}${tx.points} pts</span></div>
  `).join('') : `<div class="empty-state compact"><span>↻</span><strong>No activity yet</strong><p>Your verified deposits will appear here.</p></div>`;
}

function materialLabel(material) {
  return ({ PET: 'PET plastic', HDPE: 'HDPE plastic', Paper: 'Paper / cardboard', Aluminium: 'Aluminium', Glass: 'Glass', Multilayer: 'Multilayer packaging' })[material] || 'Unknown material';
}

function calculateDemoCarbon(product) {
  if (!product || !Number.isFinite(Number(product.weightGrams)) || !Number.isFinite(Number(product.carbonFactor))) return null;
  // The factor is intentionally illustrative sample data, not a sourced LCA factor.
  return (Number(product.weightGrams) / 1000) * Number(product.carbonFactor);
}

function scoreGuidance(product) {
  if (product.recyclabilityScore === null || product.recyclabilityScore === undefined) {
    return { score: null, label: 'Not enough packaging data', note: 'We do not have enough verified packaging information to score this item.' };
  }
  return {
    score: Number(product.recyclabilityScore),
    label: product.recyclabilityLabel || 'Indicative material score',
    note: 'This score is illustrative/rule-based. Actual recyclability depends on local collection, sorting and processing facilities.'
  };
}

async function lookupProduct(barcode) {
  const cleanCode = String(barcode || '').replace(/\s/g, '');
  if (!/^\d{8,14}$/.test(cleanCode)) {
    showToast('Enter a valid 8–14 digit barcode.');
    return;
  }
  const local = products.find(product => product.barcode === cleanCode);
  if (local) {
    currentProduct = { ...local, source: 'EcoLoop local sample catalogue', isDemo: true };
    renderProductResult(currentProduct);
    return;
  }

  setStatus($('#scanStatus'), 'Product not in the local sample catalogue. Checking Open Food Facts…');
  $('#productResult').classList.add('hidden');
  try {
    const fields = 'code,product_name,brands,quantity,packaging,packaging_tags,packaging_text,image_url';
    const response = await fetch(`https://world.openfoodfacts.org/api/v3/product/${encodeURIComponent(cleanCode)}.json?fields=${fields}`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Product lookup returned HTTP ${response.status}`);
    const payload = await response.json();
    const item = payload.product;
    if (!item || payload.status === 'failure') throw new Error('Product not found in Open Food Facts.');
    const packagingText = [item.packaging, item.packaging_text, ...(item.packaging_tags || [])].filter(Boolean).join(' ').toLowerCase();
    const material = inferMaterial(packagingText);
    currentProduct = {
      barcode: cleanCode,
      name: item.product_name || 'Unnamed product',
      brand: item.brands || 'Brand not listed',
      category: item.quantity || 'Product details from Open Food Facts',
      packaging: item.packaging || item.packaging_text || 'Packaging information not provided',
      material,
      recyclabilityScore: null,
      recyclabilityLabel: 'Not rated — packaging data needs verification',
      weightGrams: null,
      carbonFactor: null,
      dataConfidence: material === 'Unknown' ? 'Packaging material not identified' : 'Material inferred from public product text',
      notes: 'Confirm the physical packaging and local collection instructions. No carbon estimate is available because packaging weight and a verified life-cycle factor are missing.',
      image: item.image_url || null,
      source: 'Open Food Facts API',
      isDemo: false
    };
    if (material !== 'Unknown') {
      currentProduct.notes = `Packaging text suggests ${material}. This is a preliminary text-based classification, not a verified packaging inspection. ${currentProduct.notes}`;
    }
    renderProductResult(currentProduct);
    setStatus($('#scanStatus'), 'Product lookup completed. Review the data confidence before relying on it.', 'success');
  } catch (error) {
    console.warn(error);
    currentProduct = {
      barcode: cleanCode,
      name: 'Product not found',
      brand: 'No matching record',
      category: 'Unknown product',
      packaging: 'Packaging information unavailable',
      material: 'Unknown',
      recyclabilityScore: null,
      weightGrams: null,
      carbonFactor: null,
      dataConfidence: 'No product data found',
      notes: 'This barcode was not found in the local demo catalogue or the external product database. Add verified product details before calculating packaging impact.',
      source: 'No source found',
      isDemo: false
    };
    renderProductResult(currentProduct);
    setStatus($('#scanStatus'), 'No product record found. Try a demo product or another barcode.', 'error');
  }
}

function inferMaterial(text) {
  if (!text) return 'Unknown';
  if (/multilayer|composite|laminated|tetra.?pak|plastic.*aluminium|aluminium.*plastic/.test(text)) return 'Multilayer';
  if (/pet|polyethylene terephthalate/.test(text)) return 'PET';
  if (/hdpe|high density polyethylene/.test(text)) return 'HDPE';
  if (/aluminium|aluminum|metal can/.test(text)) return 'Aluminium';
  if (/glass/.test(text)) return 'Glass';
  if (/paper|cardboard|paperboard|carton/.test(text)) return 'Paper';
  return 'Unknown';
}

function renderProductResult(product) {
  const scoring = scoreGuidance(product);
  const carbon = calculateDemoCarbon(product);
  const scoreMarkup = scoring.score === null
    ? `<div class="score-badge" style="background:#f1f3f1;color:#687a70"><strong>—</strong><small>NOT RATED</small></div>`
    : `<div class="score-badge"><strong>${esc(scoring.score)}</strong><small>ECO INDICATOR</small></div>`;
  const carbonText = carbon === null ? 'Not available' : `${carbon.toFixed(4)} kg CO₂e*`;
  const dataTag = product.isDemo ? 'ILLUSTRATIVE SAMPLE' : 'EXTERNAL PRODUCT RECORD';
  $('#productResult').innerHTML = `
    <article class="panel">
      <div class="panel-heading"><div><div class="eyebrow">PRODUCT REPORT · ${esc(dataTag)}</div><div class="product-summary"><div class="product-thumb">${product.image ? `<img src="${esc(product.image)}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:12px">` : '♻'}</div><div><h3>${esc(product.name)}</h3><p>${esc(product.brand)} · Barcode ${esc(product.barcode)}</p></div></div></div>${scoreMarkup}</div>
      <div class="data-grid"><div class="data-cell"><small>Packaging material</small><strong>${esc(materialLabel(product.material))}</strong></div><div class="data-cell"><small>Packaging weight</small><strong>${product.weightGrams == null ? 'Not provided' : `${esc(product.weightGrams)} g`}</strong></div><div class="data-cell"><small>Carbon estimate</small><strong>${esc(carbonText)}</strong></div></div>
      <div class="data-grid"><div class="data-cell"><small>Recyclability guidance</small><strong>${esc(scoring.label)}</strong></div><div class="data-cell"><small>Data source</small><strong>${esc(product.source)}</strong></div><div class="data-cell"><small>Data confidence</small><strong>${esc(product.dataConfidence || 'Unknown')}</strong></div></div>
      <p class="result-footnote">${esc(product.notes || scoring.note)} ${carbon !== null ? 'Carbon value uses an illustrative demo factor and is not a life-cycle assessment.' : ''}</p>
      <p class="result-footnote">*No disposal guarantee: acceptance depends on local collection and processing. Confirm directly with a verified centre.</p>
      <div class="result-actions"><button class="btn btn-primary" id="addToBagBtn" ${product.material === 'Unknown' ? 'disabled' : ''}>＋ Add to deposit bag</button><button class="btn btn-outline" data-go="centres">Find material collection points</button></div>
      <div id="depositPassResult" class="hidden"></div>
    </article>`;
  $('#productResult').classList.remove('hidden');
  $('#addToBagBtn')?.addEventListener('click', () => addProductToBag(product));
  $('#productResult').querySelector('[data-go="centres"]')?.addEventListener('click', () => setPage('centres'));
  setStatus($('#scanStatus'), product.isDemo ? 'Loaded from the local illustrative demo catalogue.' : 'Loaded external product details. Incomplete fields have not been invented.', 'success');
  $('#productResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function addProductToBag(product) {
  if (!product || !product.material || product.material === 'Unknown') return;
  const items = bag();
  const existing = items.find(item => item.barcode === product.barcode);
  if (existing) existing.quantity += 1;
  else items.push({ barcode: product.barcode, name: product.name, material: product.material, quantity: 1 });
  writeStore(STORAGE.bag, items);
  const pass = $('#depositPassResult');
  pass.classList.remove('hidden');
  pass.innerHTML = `<div class="notice-banner" style="margin-top:14px"><span class="notice-icon">✓</span><div><strong>Added to your deposit bag</strong><p>${items.reduce((sum, item) => sum + item.quantity, 0)} item(s) ready. Points are not awarded for scanning. They are awarded only after the collection centre confirms accepted weight.</p><button class="text-btn" id="createDepositPassBtn" style="padding:8px 0 0">Create one-time deposit pass →</button></div></div><div id="newPassCard" class="hidden"></div>`;
  $('#createDepositPassBtn').addEventListener('click', createDepositPass);
  showToast('Added to deposit bag. Create a pass when ready.');
}

function createDepositPass() {
  const items = bag();
  if (!items.length) return showToast('Your deposit bag is empty.');
  const token = `EC-${crypto.randomUUID ? crypto.randomUUID().slice(0, 8).toUpperCase() : Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const record = { token, status: 'pending', items, createdAt: new Date().toISOString(), acceptedWeightKg: null, pointsAwarded: 0, materialAccepted: null };
  const all = deposits();
  all.unshift(record);
  writeStore(STORAGE.deposits, all);
  writeStore(STORAGE.bag, []);
  const container = $('#newPassCard');
  container.classList.remove('hidden');
  container.innerHTML = `<div style="margin-top:13px;padding:16px;border:1px solid #dce9df;border-radius:11px;background:#fbfefb;display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div id="depositQr" style="background:#fff;padding:8px;border:1px solid #e4ece6;border-radius:8px"></div><div style="flex:1;min-width:170px"><div class="eyebrow">ONE-TIME DEPOSIT TOKEN</div><strong style="font:800 18px Manrope;letter-spacing:.05em">${esc(token)}</strong><p style="font-size:9px;color:#74877c;line-height:1.5">Show this QR to centre staff. This demo token works only in this browser.</p><button class="btn btn-outline" id="copyDepositToken">Copy token</button><button class="btn btn-primary" id="goStaffBtn">Open staff view →</button></div></div>`;
  if (window.QRCode) new QRCode($('#depositQr'), { text: `ECOLOOP-DEPOSIT:${token}`, width: 116, height: 116, colorDark: '#14392c', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
  else $('#depositQr').textContent = token;
  $('#copyDepositToken').addEventListener('click', async () => { try { await navigator.clipboard.writeText(`ECOLOOP-DEPOSIT:${token}`); showToast('Deposit token copied.'); } catch { showToast(`Token: ${token}`); } });
  $('#goStaffBtn').addEventListener('click', () => setPage('staff'));
  renderStaffHistory();
  showToast('One-time deposit pass created.');
}

function initMap() {
  const mapElement = $('#centreMap');
  if (!mapElement || !window.L) {
    if (mapElement) mapElement.innerHTML = '<div style="padding:25px;color:#71877a;font-size:12px">Map library could not load. Check your internet connection.</div>';
    return;
  }
  if (!map) {
    map = L.map(mapElement, { scrollWheelZoom: false }).setView([26.9124, 75.7873], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
  }
  map.invalidateSize();
  mapMarkers.forEach(marker => marker.remove());
  mapMarkers = [];
  const visible = activeMaterialFilter === 'all' ? centres : centres.filter(centre => centre.accepts.includes(activeMaterialFilter));
  visible.forEach(centre => {
    const marker = L.marker([centre.lat, centre.lng]).addTo(map).bindPopup(`<strong>${esc(centre.name)}</strong><br><small>Sample location · Not verified</small>`);
    mapMarkers.push(marker);
  });
  renderCentres();
}

function renderCentres() {
  const visible = activeMaterialFilter === 'all' ? centres : centres.filter(centre => centre.accepts.includes(activeMaterialFilter));
  $('#centreCount').textContent = `${visible.length} illustrative sample location(s)`;
  $('#centreList').innerHTML = visible.map(centre => `
    <article class="centre-card"><div class="centre-card-top"><strong>${esc(centre.name)}</strong><small>NOT VERIFIED</small></div><p>${esc(centre.address)}<br />${esc(centre.hours)}</p><div class="material-tags">${centre.accepts.map(material => `<span class="material-tag">${esc(material)}</span>`).join('')}</div><button type="button" data-centre-locate="${esc(centre.id)}">Show on map ↗</button></article>
  `).join('') || '<div class="empty-state compact"><strong>No sample centre matches</strong><p>Try another material filter.</p></div>';
  $$('#centreList [data-centre-locate]').forEach(button => button.addEventListener('click', () => {
    const centre = centres.find(item => item.id === button.dataset.centreLocate);
    if (centre && map) { map.setView([centre.lat, centre.lng], 15); const marker = mapMarkers.find(item => { const latlng = item.getLatLng(); return latlng.lat === centre.lat && latlng.lng === centre.lng; }); marker?.openPopup(); }
  }));
}

function haversineKm(aLat, aLng, bLat, bLng) {
  const radians = value => value * Math.PI / 180;
  const dLat = radians(bLat - aLat), dLng = radians(bLng - aLng);
  const part = Math.sin(dLat / 2) ** 2 + Math.cos(radians(aLat)) * Math.cos(radians(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(part), Math.sqrt(1 - part));
}

function requestUserLocation() {
  if (!navigator.geolocation) return showToast('Location is not supported by this browser.');
  showToast('Requesting your location permission…');
  navigator.geolocation.getCurrentPosition(position => {
    const { latitude, longitude } = position.coords;
    if (map) map.setView([latitude, longitude], 13);
    const list = $('#centreList');
    const visible = activeMaterialFilter === 'all' ? centres : centres.filter(centre => centre.accepts.includes(activeMaterialFilter));
    const sorted = visible.map(centre => ({ ...centre, distance: haversineKm(latitude, longitude, centre.lat, centre.lng) })).sort((a, b) => a.distance - b.distance);
    list.innerHTML = sorted.map(centre => `<article class="centre-card"><div class="centre-card-top"><strong>${esc(centre.name)}</strong><small>${centre.distance.toFixed(1)} km · SAMPLE</small></div><p>${esc(centre.address)}<br />${esc(centre.hours)}</p><div class="material-tags">${centre.accepts.map(material => `<span class="material-tag">${esc(material)}</span>`).join('')}</div></article>`).join('');
    showToast('Sorted sample locations by straight-line distance.');
  }, error => showToast(error.code === 1 ? 'Location permission was denied.' : 'Could not read your location.'), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
}

function renderWallet() {
  const current = wallet();
  $('#walletBalance').textContent = current.points.toLocaleString('en-IN');
  const tx = transactions();
  $('#walletTransactions').innerHTML = tx.length ? tx.map(item => `<div class="transaction-item"><span class="activity-icon">${item.type === 'redeem' ? '◇' : '♻'}</span><div class="activity-info"><strong>${esc(item.title)}</strong><small>${esc(new Date(item.createdAt).toLocaleString())}</small></div><span class="tx-amount ${item.points < 0 ? 'negative' : ''}">${item.points > 0 ? '+' : ''}${item.points} pts</span></div>`).join('') : '<div class="empty-state compact"><span>◇</span><strong>No transactions yet</strong><p>Verified deposits and redemptions will show here.</p></div>';
  $('#rewardsList').innerHTML = DEMO_REWARDS.map(reward => `<div class="reward-card"><span class="reward-art">${reward.icon}</span><div class="reward-info"><strong>${esc(reward.title)}</strong><small>${esc(reward.description)} · ${reward.points} points</small></div><button data-reward="${reward.id}" ${current.points < reward.points ? 'disabled' : ''}>Redeem</button></div>`).join('');
  $$('#rewardsList [data-reward]').forEach(button => button.addEventListener('click', () => redeemReward(button.dataset.reward)));
}

function redeemReward(rewardId) {
  const reward = DEMO_REWARDS.find(item => item.id === rewardId);
  const current = wallet();
  if (!reward || current.points < reward.points) return showToast('Not enough points for this sample reward.');
  if (!confirm(`Redeem ${reward.points} points for "${reward.title}"? This is a demo coupon only.`)) return;
  current.points -= reward.points;
  writeStore(STORAGE.wallet, current);
  const all = transactions();
  all.unshift({ type: 'redeem', title: `Redeemed: ${reward.title}`, points: -reward.points, createdAt: new Date().toISOString() });
  writeStore(STORAGE.transactions, all);
  renderWallet(); updateDashboard(); showToast('Sample reward redeemed. No real coupon was issued.');
}

function parseDepositToken(raw) {
  const value = String(raw || '').trim();
  if (value.startsWith('ECOLOOP-DEPOSIT:')) return value.slice('ECOLOOP-DEPOSIT:'.length).trim();
  if (value.startsWith('{')) {
    try { const parsed = JSON.parse(value); return parsed.token || ''; } catch { return ''; }
  }
  return value;
}

function findDeposit(raw) {
  const token = parseDepositToken(raw);
  const record = deposits().find(item => item.token === token);
  if (!record) {
    pendingReviewToken = null;
    $('#depositReview').classList.add('hidden');
    setStatus($('#staffStatus'), 'Deposit not found in this browser. A separate device needs the Supabase backend configured.', 'error');
    return;
  }
  if (record.status !== 'pending') {
    pendingReviewToken = null;
    $('#depositReview').classList.add('hidden');
    setStatus($('#staffStatus'), `This deposit is already ${record.status}. A token can be approved only once.`, 'error');
    return;
  }
  pendingReviewToken = token;
  $('#depositReview').classList.remove('hidden');
  $('#depositReviewDetails').innerHTML = `<div class="deposit-details-grid"><div class="deposit-detail"><small>Deposit token</small><strong>${esc(record.token)}</strong></div><div class="deposit-detail"><small>Items listed</small><strong>${record.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)}</strong></div><div class="deposit-detail"><small>Created</small><strong>${esc(new Date(record.createdAt).toLocaleString())}</strong></div></div><div style="margin-top:13px;font-size:9px;color:#647b6d"><strong>Declared items:</strong> ${record.items.map(item => `${esc(item.name)} (${esc(item.material)} × ${esc(item.quantity)})`).join(', ')}</div>`;
  $('#acceptedMaterial').value = record.items[0]?.material || 'PET';
  setStatus($('#staffStatus'), 'Pending deposit found. Inspect the material and enter the actual accepted weight.', 'success');
  $('#depositReview').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function approveDeposit(event) {
  event.preventDefault();
  if (!pendingReviewToken) return;
  const weight = Number($('#acceptedWeight').value);
  const material = $('#acceptedMaterial').value;
  if (!Number.isFinite(weight) || weight <= 0 || weight > 100) return setStatus($('#approvalStatus'), 'Enter an accepted weight between 0.01 kg and 100 kg.', 'error');
  const all = deposits();
  const record = all.find(item => item.token === pendingReviewToken);
  if (!record || record.status !== 'pending') return setStatus($('#approvalStatus'), 'This deposit is no longer pending.', 'error');
  const points = Math.max(1, Math.floor(weight * (POINT_RATES[material] || 1)));
  // Illustrative demo carbon factors only; they are not LCA-certified values.
  const demoAvoidanceFactor = { PET: 1.2, HDPE: 1.1, Paper: 0.5, Aluminium: 5.0, Glass: 0.25, Multilayer: 0.1 }[material] || 0;
  const carbon = weight * demoAvoidanceFactor;
  record.status = 'verified';
  record.materialAccepted = material;
  record.acceptedWeightKg = weight;
  record.pointsAwarded = points;
  record.verifiedAt = new Date().toISOString();
  record.carbonEstimate = carbon;
  writeStore(STORAGE.deposits, all);
  const current = wallet();
  current.points += points;
  current.totalWeight = Number(current.totalWeight || 0) + weight;
  current.verifiedDeposits += 1;
  current.carbonEstimate = Number(current.carbonEstimate || 0) + carbon;
  writeStore(STORAGE.wallet, current);
  const tx = transactions();
  tx.unshift({ type: 'deposit', title: `${materialLabel(material)} deposit verified`, points, createdAt: new Date().toISOString(), weight });
  writeStore(STORAGE.transactions, tx);
  pendingReviewToken = null;
  $('#depositReview').classList.add('hidden');
  $('#approveDepositForm').reset();
  setStatus($('#staffStatus'), `Deposit approved. ${points} demo points were credited to this browser's wallet.`, 'success');
  setStatus($('#approvalStatus'), '');
  renderStaffHistory(); renderWallet(); updateDashboard();
  showToast(`${points} demo points credited.`);
}

function renderStaffHistory() {
  const records = deposits();
  $('#staffDepositList').innerHTML = records.length ? `<table class="deposit-table"><thead><tr><th>TOKEN</th><th>ITEMS</th><th>STATUS</th><th>POINTS</th><th>WEIGHT</th></tr></thead><tbody>${records.map(record => `<tr><td>${esc(record.token)}</td><td>${record.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)}</td><td><span class="status-chip ${record.status === 'pending' ? 'pending' : ''}">${esc(record.status.toUpperCase())}</span></td><td>${record.pointsAwarded || 0}</td><td>${record.acceptedWeightKg == null ? '—' : `${Number(record.acceptedWeightKg).toFixed(2)} kg`}</td></tr>`).join('')}</tbody></table>` : '<div class="empty-state compact"><strong>No deposits yet</strong><p>Create a deposit pass from the Scan product page.</p></div>';
}

async function startProductScanner() {
  const status = $('#scanStatus');
  if (!navigator.mediaDevices?.getUserMedia) return setStatus(status, 'Camera access requires HTTPS or localhost and a supported browser.', 'error');
  if (!window.ZXingBrowser?.BrowserMultiFormatReader) return setStatus(status, 'Barcode library did not load. Check your internet connection and refresh.', 'error');
  try {
    $('#startScanBtn').disabled = true;
    setStatus(status, 'Starting camera. Allow permission in the browser prompt…');
    const reader = new ZXingBrowser.BrowserMultiFormatReader();
    const video = $('#scanVideo');
    scannerControls = await reader.decodeFromVideoDevice(undefined, video, (result, error) => {
      if (result) {
        const text = result.getText();
        stopProductScanner();
        $('#barcodeInput').value = text;
        lookupProduct(text);
      }
    });
    video.style.display = 'block';
    $('#cameraPlaceholder').style.display = 'none';
    $('#startScanBtn').disabled = false;
    $('#stopScanBtn').disabled = false;
    setStatus(status, 'Camera is active. Align the barcode inside the frame.', 'success');
  } catch (error) {
    console.error(error);
    $('#startScanBtn').disabled = false;
    setStatus(status, error.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access in browser settings.' : 'Could not start the camera. Check permissions and close other camera apps.', 'error');
  }
}

function stopProductScanner() {
  try { scannerControls?.stop(); } catch (error) { console.warn(error); }
  scannerControls = null;
  $('#scanVideo').pause?.();
  $('#scanVideo').style.display = 'none';
  $('#cameraPlaceholder').style.display = 'flex';
  $('#startScanBtn').disabled = false;
  $('#stopScanBtn').disabled = true;
}

async function startStaffScanner() {
  if (!navigator.mediaDevices?.getUserMedia) return setStatus($('#staffStatus'), 'Camera needs HTTPS or localhost.', 'error');
  if (!window.ZXingBrowser?.BrowserQRCodeReader) return setStatus($('#staffStatus'), 'QR library did not load. Check internet and refresh.', 'error');
  try {
    $('#startStaffScanBtn').disabled = true;
    const reader = new ZXingBrowser.BrowserQRCodeReader();
    staffScannerControls = await reader.decodeFromVideoDevice(undefined, $('#staffVideo'), result => {
      if (result) {
        const text = result.getText();
        stopStaffScanner();
        $('#tokenInput').value = text;
        findDeposit(text);
      }
    });
    $('#staffVideo').style.display = 'block';
    $('#staffCameraPlaceholder').style.display = 'none';
    $('#stopStaffScanBtn').disabled = false;
    $('#startStaffScanBtn').disabled = false;
    setStatus($('#staffStatus'), 'QR camera active. Scan a pending EcoLoop deposit pass.', 'success');
  } catch (error) {
    console.error(error);
    $('#startStaffScanBtn').disabled = false;
    setStatus($('#staffStatus'), error.name === 'NotAllowedError' ? 'Camera permission denied.' : 'Could not start QR camera. Check permissions.', 'error');
  }
}

function stopStaffScanner() {
  try { staffScannerControls?.stop(); } catch (error) { console.warn(error); }
  staffScannerControls = null;
  $('#staffVideo').pause?.();
  $('#staffVideo').style.display = 'none';
  $('#staffCameraPlaceholder').style.display = 'flex';
  $('#startStaffScanBtn').disabled = false;
  $('#stopStaffScanBtn').disabled = true;
}

function bindEvents() {
  $$('.nav-item').forEach(button => button.addEventListener('click', () => setPage(button.dataset.page)));
  $$('[data-go]').forEach(button => button.addEventListener('click', () => navigateFrom(button)));
  $('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#profileBtn').addEventListener('click', () => $('#profileModal').classList.remove('hidden'));
  $('#closeProfileModal').addEventListener('click', () => $('#profileModal').classList.add('hidden'));
  $('#profileModal').addEventListener('click', event => { if (event.target.id === 'profileModal') $('#profileModal').classList.add('hidden'); });
  $('#profileForm').addEventListener('submit', event => {
    event.preventDefault();
    const name = $('#userNameInput').value.trim() || 'Eco User';
    writeStore(STORAGE.profile, { name }); renderProfile(); $('#profileModal').classList.add('hidden'); showToast('Demo profile saved.');
  });
  $('#barcodeForm').addEventListener('submit', event => { event.preventDefault(); lookupProduct($('#barcodeInput').value); });
  $('#demoProductButtons').addEventListener('click', event => {
    const button = event.target.closest('[data-demo-code]');
    if (button) { $('#barcodeInput').value = button.dataset.demoCode; lookupProduct(button.dataset.demoCode); }
  });
  $('#startScanBtn').addEventListener('click', startProductScanner);
  $('#stopScanBtn').addEventListener('click', stopProductScanner);
  $('#materialFilters').addEventListener('click', event => {
    const button = event.target.closest('[data-material]');
    if (!button) return;
    activeMaterialFilter = button.dataset.material;
    $$('#materialFilters .filter-pill').forEach(pill => pill.classList.toggle('active', pill === button));
    renderCentres();
    if (map) initMap();
  });
  $('#useLocationBtn').addEventListener('click', requestUserLocation);
  $('#startStaffScanBtn').addEventListener('click', startStaffScanner);
  $('#stopStaffScanBtn').addEventListener('click', stopStaffScanner);
  $('#tokenForm').addEventListener('submit', event => { event.preventDefault(); findDeposit($('#tokenInput').value); });
  $('#approveDepositForm').addEventListener('submit', approveDeposit);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stopProductScanner(); stopStaffScanner(); } });
  window.addEventListener('beforeunload', () => { stopProductScanner(); stopStaffScanner(); });
}

async function init() {
  bindEvents();
  renderProfile();
  updateDashboard();
  renderWallet();
  renderStaffHistory();
  await loadData();
}

document.addEventListener('DOMContentLoaded', init);
