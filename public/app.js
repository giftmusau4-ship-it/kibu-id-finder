let net = null;
let lostReports = JSON.parse(localStorage.getItem('kibu_lost') || '[]');
let foundCards = JSON.parse(localStorage.getItem('kibu_found') || '[]');
let auditLogs = JSON.parse(localStorage.getItem('kibu_logs') || '[]');

async function initAI() {
  const statusEl = document.getElementById('ai-status');
  try {
    net = await mobilenet.load();
    statusEl.textContent = 'AI Visual Matcher Ready (TensorFlow.js)';
    statusEl.classList.add('ready');
  } catch (err) {
    statusEl.textContent = 'AI Offline (Text Matching Active)';
  }
}
initAI();

function switchTab(e, tabId) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(tabId).classList.add('active');
  e.target.classList.add('active');
  renderAll();
}

function logAction(action) {
  auditLogs.unshift({ time: new Date().toLocaleString(), action });
  localStorage.setItem('kibu_logs', JSON.stringify(auditLogs));
}

function readImage(fileInput, previewId) {
  return new Promise((resolve) => {
    const file = fileInput.files[0];
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = document.getElementById(previewId);
      img.src = e.target.result;
      img.classList.remove('hidden');
      resolve(e.target.result);
    };
    reader.readAsDataURL(file);
  });
}

document.getElementById('s-photo').addEventListener('change', () => readImage(document.getElementById('s-photo'), 's-preview'));
document.getElementById('f-photo').addEventListener('change', () => readImage(document.getElementById('f-photo'), 'f-preview'));

async function getEmbedding(dataUrl) {
  if (!net || !dataUrl) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.src = dataUrl;
    img.onload = () => {
      const activation = net.infer(img, true);
      const arr = Array.from(activation.dataSync());
      activation.dispose();
      resolve(arr);
    };
  });
}

function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

document.getElementById('lost-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const photo = await readImage(document.getElementById('s-photo'), 's-preview');
  const embedding = await getEmbedding(photo);

  const report = {
    id: 'LOST-' + Date.now(),
    name: document.getElementById('s-name').value.trim(),
    regNo: document.getElementById('s-reg').value.trim().toUpperCase(),
    email: document.getElementById('s-email').value.trim(),
    location: document.getElementById('s-location').value.trim(),
    photo,
    embedding,
    status: 'Lost'
  };

  lostReports.unshift(report);
  localStorage.setItem('kibu_lost', JSON.stringify(lostReports));
  logAction(`Student reported lost ID: ${report.regNo} (${report.name})`);
  e.target.reset();
  document.getElementById('s-preview').classList.add('hidden');
  alert('Lost ID report saved!');
  renderAll();
});

document.getElementById('found-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const photo = await readImage(document.getElementById('f-photo'), 'f-preview');
  const embedding = await getEmbedding(photo);

  const found = {
    id: 'FOUND-' + Date.now(),
    name: document.getElementById('f-name').value.trim(),
    regNo: document.getElementById('f-reg').value.trim().toUpperCase(),
    office: document.getElementById('f-office').value.trim(),
    photo,
    embedding
  };

  foundCards.unshift(found);
  localStorage.setItem('kibu_found', JSON.stringify(foundCards));
  logAction(`Security logged found ID: ${found.regNo} at ${found.office}`);
  runMatching(found);
});

function runMatching(foundCard) {
  const resultsEl = document.getElementById('match-results');
  if (lostReports.length === 0) {
    resultsEl.innerHTML = '<p>No lost reports submitted yet to compare against.</p>';
    return;
  }

  const ranked = lostReports.map(lost => {
    let textScore = 0;
    if (lost.regNo === foundCard.regNo) textScore += 60;
    if (lost.name.toLowerCase() === foundCard.name.toLowerCase()) textScore += 20;

    let visualSim = cosineSimilarity(lost.embedding, foundCard.embedding);
    let visualScore = Math.max(0, Math.round(visualSim * 20));
    let totalScore = Math.min(100, textScore + visualScore);

    return { lost, totalScore, visualPct: Math.round(visualSim * 100) };
  }).sort((a, b) => b.totalScore - a.totalScore);

  resultsEl.innerHTML = ranked.map(item => `
    <div class="item-card">
      <div class="score-pill">Overall Match: ${item.totalScore}% (Visual AI: ${item.visualPct}%)</div>
      <p><strong>Student:</strong> ${item.lost.name} (${item.lost.regNo})</p>
      <p><strong>Email:</strong> ${item.lost.email} | <strong>Status:</strong> ${item.lost.status}</p>
      ${item.lost.photo ? `<img src="${item.lost.photo}" alt="Lost ID"/>` : ''}
      <button class="btn verify" onclick="verifyAndNotify('${item.lost.id}', '${foundCard.office}')">Verify Match & Notify Student</button>
    </div>
  `).join('');
}

async function verifyAndNotify(lostId, office) {
  const report = lostReports.find(r => r.id === lostId);
  if (!report) return;

  report.status = 'Verified & Notified';
  localStorage.setItem('kibu_lost', JSON.stringify(lostReports));
  logAction(`Security verified match & notified ${report.email} (${report.regNo})`);

  try {
    const res = await fetch('/api/notify-student', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentEmail: report.email,
        studentName: report.name,
        regNo: report.regNo,
        cardLocation: office
      })
    });
    const data = await res.json();
    alert(data.message || 'Student notified!');
  } catch (err) {
    alert('Verified locally! (Server offline)');
  }
  renderAll();
}

function renderAll() {
  document.getElementById('lost-list').innerHTML = '<h3>Recent Lost Reports</h3>' + lostReports.map(r => `
    <div class="item-card">
      <strong>${r.name}</strong> (${r.regNo}) — <em>${r.status}</em><br/>
      <small>Last seen: ${r.location || 'N/A'}</small>
    </div>
  `).join('');

  const recovered = lostReports.filter(r => r.status.includes('Verified')).length;
  document.getElementById('stats-box').innerHTML = `
    <div class="stat-box">Lost<br/>${lostReports.length}</div>
    <div class="stat-box">Found<br/>${foundCards.length}</div>
    <div class="stat-box">Matched<br/>${recovered}</div>
  `;

  document.getElementById('audit-logs').innerHTML = auditLogs.map(l => `
    <div class="item-card"><small>${l.time}</small><br/>${l.action}</div>
  `).join('');
}
renderAll();
