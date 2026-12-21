let aiOnline = false;
let lostReports = JSON.parse(localStorage.getItem('kibu_lost') || '[]');
let foundCards = JSON.parse(localStorage.getItem('kibu_found') || '[]');
let auditLogs = JSON.parse(localStorage.getItem('kibu_logs') || '[]');

async function initAI() {
  const statusEl = document.getElementById('ai-status');
  try {
    const res = await fetch('/api/ai-status');
    const data = await res.json();
    if (data.online) {
      aiOnline = true;
      statusEl.textContent = 'Gemini AI Online (Vision + Text Matching Active)';
      statusEl.classList.add('ready');
    } else {
      statusEl.textContent = 'AI Offline (Text Matching Active)';
    }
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

async function scanIDWithGemini(imageBase64) {
  if (!aiOnline || !imageBase64) return;
  const statusEl = document.getElementById('ai-status');
  const prevText = statusEl.textContent;
  statusEl.textContent = 'Gemini AI Scanning ID Card...';
  try {
    const res = await fetch('/api/ai-scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64,
        prompt: 'Extract the student Full Name and Registration Number from this Kibabii University student ID card. Reply strictly in JSON format like {"name":"John Doe","regNo":"BIT/0001/22"}. If unreadable, leave values empty.'
      })
    });
    const data = await res.json();
    if (data.result) {
      const cleaned = data.result.replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(cleaned);
      if (parsed.name && !document.getElementById('f-name').value) {
        document.getElementById('f-name').value = parsed.name;
      }
      if (parsed.regNo && !document.getElementById('f-reg').value) {
        document.getElementById('f-reg').value = parsed.regNo.toUpperCase();
      }
      logAction(`Gemini AI extracted ID details: ${parsed.name || 'Unknown'} (${parsed.regNo || 'No Reg'})`);
    }
  } catch (err) {
    console.error('Gemini scan parse error:', err);
  } finally {
    statusEl.textContent = prevText;
  }
}

document.getElementById('s-photo').addEventListener('change', () => {
  readImage(document.getElementById('s-photo'), 's-preview');
});

document.getElementById('f-photo').addEventListener('change', async () => {
  const dataUrl = await readImage(document.getElementById('f-photo'), 'f-preview');
  await scanIDWithGemini(dataUrl);
});

document.getElementById('lost-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const photo = await readImage(document.getElementById('s-photo'), 's-preview');

  const report = {
    id: 'LOST-' + Date.now(),
    name: document.getElementById('s-name').value.trim(),
    regNo: document.getElementById('s-reg').value.trim().toUpperCase(),
    email: document.getElementById('s-email').value.trim(),
    location: document.getElementById('s-location').value.trim(),
    photo,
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

  const found = {
    id: 'FOUND-' + Date.now(),
    name: document.getElementById('f-name').value.trim(),
    regNo: document.getElementById('f-reg').value.trim().toUpperCase(),
    office: document.getElementById('f-office').value.trim(),
    photo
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
    if (lost.regNo === foundCard.regNo) textScore += 65;
    if (lost.name.toLowerCase() === foundCard.name.toLowerCase()) textScore += 35;

    const totalScore = Math.min(100, textScore);
    return { lost, totalScore };
  }).sort((a, b) => b.totalScore - a.totalScore);

  resultsEl.innerHTML = ranked.map(item => `
    <div class="item-card">
      <div class="score-pill">Overall Match: ${item.totalScore}%</div>
      <p><strong>Student:</strong> ${item.lost.name} (${item.lost.regNo})</p>
      <p><strong>Email:</strong> ${item.lost.email} | <strong>Status:</strong> ${item.lost.status}</p>
      ${item.lost.photo ? `<img src="${item.lost.photo}" alt="Lost ID"/>` : ''}
      <button class="btn verify" onclick="verifyAndNotify('${item.lost.id}', '${foundCard.office}')">Verify & Notify Student</button>
    </div>
  `).join('');
}

async function verifyAndNotify(lostId, office) {
  const report = lostReports.find(r => r.id === lostId);
  if (!report) return;

  report.status = 'Verified & Notified';
  localStorage.setItem('kibu_lost', JSON.stringify(lostReports));
  logAction(`Security verified match & notified ${report.email} (${report.regNo}) at ${office}`);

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
    alert('Verified locally!');
  }
  renderAll();
}

function renderAll() {
  document.getElementById('lost-list').innerHTML = '<h3>Recent Lost Reports</h3>' + lostReports.map(r => `
    <div class="item-card">
      <strong>${r.name}</strong> (${r.regNo}) - <em>${r.status}</em><br/>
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
