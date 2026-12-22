// Tab Switching
function switchTab(event, tabId) {
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(panel => panel.classList.remove('active'));
  event.currentTarget.classList.add('active');
  document.getElementById(tabId).classList.add('active');
}

// Convert Image File to Base64
function toBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = error => reject(error);
  });
}

// Reusable AI ID Photo Scanner for both Student (Optional) and Staff Forms
async function handleIdPhotoScan(fileInput, previewImg, statusDiv, nameInput, regInput) {
  const file = fileInput.files[0];
  if (!file) return;

  // Show preview
  previewImg.src = URL.createObjectURL(file);
  previewImg.classList.remove('hidden');
  statusDiv.textContent = '⏳ Scanning ID photo with Gemini AI...';

  try {
    const base64Image = await toBase64(file);
    const response = await fetch('/api/scan-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: base64Image })
    });

    const data = await response.json();

    if (data.name) nameInput.value = data.name;
    if (data.regNo) regInput.value = data.regNo;

    if (data.name || data.regNo) {
      statusDiv.textContent = '✅ ID details extracted! Please verify below.';
    } else {
      statusDiv.textContent = '⚠️ Could not clearly read text. Please enter details manually.';
    }
  } catch (err) {
    console.error('AI Scan Error:', err);
    statusDiv.textContent = '⚠️ AI scan unavailable right now. Please type details manually.';
  }
}

// Attach Optional AI Scan to Student Form (#s-photo)
const sPhoto = document.getElementById('s-photo');
if (sPhoto) {
  sPhoto.addEventListener('change', () => {
    handleIdPhotoScan(
      sPhoto,
      document.getElementById('s-preview'),
      document.getElementById('s-scan-status'),
      document.getElementById('s-name'),
      document.getElementById('s-reg')
    );
  });
}

// Attach AI Scan to Staff / Security Form (#f-photo)
const fPhoto = document.getElementById('f-photo');
if (fPhoto) {
  fPhoto.addEventListener('change', () => {
    handleIdPhotoScan(
      fPhoto,
      document.getElementById('f-preview'),
      document.getElementById('f-scan-status'),
      document.getElementById('f-name'),
      document.getElementById('f-reg')
    );
  });
}

// Load Live Stats on Page Open
async function loadStats() {
  try {
    const res = await fetch('/api/stats');
    if (!res.ok) return;
    const stats = await res.json();
    document.getElementById('stat-lost').textContent = stats.lost ?? 0;
    document.getElementById('stat-found').textContent = stats.found ?? 0;
    document.getElementById('stat-matched').textContent = stats.matched ?? 0;
  } catch (e) {
    console.error('Stats load error:', e);
  }
}

// Student Form Submission
document.getElementById('lost-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const resultBox = document.getElementById('student-result');
  resultBox.innerHTML = '<p>Checking database & registering report...</p>';

  const payload = {
    name: document.getElementById('s-name').value.trim(),
    regNo: document.getElementById('s-reg').value.trim().toUpperCase(),
    email: document.getElementById('s-email').value.trim(),
    phone: document.getElementById('s-phone').value.trim(),
    location: document.getElementById('s-location').value.trim()
  };

  try {
    const res = await fetch('/api/report-lost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (data.matched) {
      resultBox.innerHTML = `
        <div class="alert-success">
          <strong>🎉 Good News! Your Student ID Has Been Found!</strong>
          <p>Collection Desk: <strong>${data.office || 'Campus Security Desk'}</strong></p>
          <p>Please carry your national ID or admission letter when collecting.</p>
        </div>`;
    } else {
      resultBox.innerHTML = `
        <div class="alert-info">
          <strong>✅ Lost ID Report Registered</strong>
          <p>We haven't logged your card yet, but you will receive an automated Email & WhatsApp alert at <strong>${payload.email}</strong> as soon as Security scans it.</p>
        </div>`;
    }
    loadStats();
  } catch (err) {
    resultBox.innerHTML = '<p class="error">❌ Error submitting report. Please try again.</p>';
  }
});

// Staff / Security Form Submission
document.getElementById('found-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const matchResults = document.getElementById('match-results');
  matchResults.innerHTML = '<p>Logging found ID and checking for student matches...</p>';

  const payload = {
    name: document.getElementById('f-name').value.trim(),
    regNo: document.getElementById('f-reg').value.trim().toUpperCase(),
    office: document.getElementById('f-office').value.trim()
  };

  try {
    const res = await fetch('/api/report-found', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (data.matched) {
      const cleanPhone = (data.studentPhone || '').replace(/^0/, '254').replace(/\+/g, '');
      const waText = encodeURIComponent(
        "Hello " + data.studentName + ", your Kibabii University Student ID (" + payload.regNo + ") has been recovered and is ready for collection at " + payload.office + "."
      );
      const waUrl = "https://wa.me"/+ cleanPhone + "?text=" + waText;
      const waLink = cleanPhone
        ? `<a href="${waUrl}" target="_blank" class="btn-whatsapp" style="display:inline-block;margin-top:8px;">📲 Send WhatsApp Alert Now</a>`
        : '';

      matchResults.innerHTML = `
        <div class="alert-success">
          <strong>✅ Match Found & Email Alert Sent!</strong>
          <p>Matched Student: <strong>${data.studentName}</strong> (${data.studentEmail})</p>
          ${waLink}
        </div>`;
    } else {
      matchResults.innerHTML = `
        <div class="alert-info">
          <strong>📥 Found ID Logged Successfully</strong>
          <p>No lost report matched <strong>${payload.regNo}</strong> yet. The student will be notified immediately once they check or report their ID.</p>
        </div>`;
    }
    document.getElementById('found-form').reset();
    document.getElementById('f-preview').classList.add('hidden');
    document.getElementById('f-scan-status').textContent = '';
    loadStats();
  } catch (err) {
    matchResults.innerHTML = '<p class="error">❌ Error logging found ID. Please check server connection.</p>';
  }
});

// Initialize stats on load
loadStats();
