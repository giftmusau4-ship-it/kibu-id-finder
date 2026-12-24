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

// Get Time-Based Greeting in Africa/Nairobi (EAT)
function getNairobiGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi',
      hour: '2-digit',
      hour12: false
    }).format(new Date())
  );

  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// Build WhatsApp Notification URL with Nairobi Greeting
function buildWhatsAppLink(phone, studentName, regNumber, pickupLocation) {
  const greeting = getNairobiGreeting();

  let cleanPhone = String(phone || '').replace(/\D/g, '');
  if (cleanPhone.startsWith('0')) {
    cleanPhone = '254' + cleanPhone.slice(1);
  } else if (cleanPhone.startsWith('7') || cleanPhone.startsWith('1')) {
    cleanPhone = '254' + cleanPhone;
  }

  if (!cleanPhone) return '';

  const name = studentName || 'Student';
  const reg = regNumber || 'your ID';
  const location = pickupLocation || 'the Security Desk';

  const message = `${greeting} ${name}, your Kibabii University Student ID (${reg}) has been recovered and is ready for collection at ${location}.`;
  return 'https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(message);
}

// Check Backend AI Status
async function checkAiStatus() {
  const badge = document.getElementById('ai-status');
  if (!badge) return;
  try {
    const res = await fetch('/api/ai-status');
    const data = await res.json();
    badge.textContent = data.online ? 'System Online (AI Ready)' : 'System Online';
  } catch (e) {
    badge.textContent = 'System Online';
  }
}

// Reusable AI ID Photo Scanner connected to /api/ai-scan
async function handleIdPhotoScan(fileInput, previewImg, statusDiv, nameInput, regInput) {
  const file = fileInput.files[0];
  if (!file) return;

  if (previewImg) {
    previewImg.src = URL.createObjectURL(file);
    previewImg.classList.remove('hidden');
  }
  if (statusDiv) {
    statusDiv.textContent = '⏳ Scanning ID photo with Gemini AI...';
  }

  try {
    const base64Image = await toBase64(file);

    const response = await fetch('/api/ai-scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: base64Image,
        mimeType: file.type || 'image/jpeg'
      })
    });

    const data = await response.json();
    if (!response.ok) {
      if (statusDiv) statusDiv.textContent = `⚠️ Server Error: ${data.error || response.statusText}`;
      return;
    }

    if (data.name && nameInput) nameInput.value = data.name.trim();
    if (data.reg && regInput) regInput.value = data.reg.trim().toUpperCase();

    if (statusDiv) {
      statusDiv.textContent = (data.name || data.reg)
        ? '✅ ID details extracted! Please verify below.'
        : '⚠️ Could not find name or reg number. Please type manually.';
    }
  } catch (err) {
    console.error('AI Scan Error:', err);
    if (statusDiv) statusDiv.textContent = `⚠️ Scan failed (${err.message}). Please type details manually.`;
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
    const lostEl = document.getElementById('stat-lost');
    const foundEl = document.getElementById('stat-found');
    const matchedEl = document.getElementById('stat-matched');
    if (lostEl) lostEl.textContent = stats.lostCount ?? stats.lost ?? 0;
    if (foundEl) foundEl.textContent = stats.foundCount ?? stats.found ?? 0;
    if (matchedEl) matchedEl.textContent = stats.matchedCount ?? stats.matched ?? 0;
  } catch (e) {
    console.error('Stats load error:', e);
  }
}
// Student Form Submission (/api/student-check + /api/report-lost)
const lostForm = document.getElementById('lost-form');
if (lostForm) {
  lostForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const resultBox = document.getElementById('student-result');
    resultBox.textContent = 'Checking database & registering report...';

    const name = document.getElementById('s-name').value.trim();
    const reg = document.getElementById('s-reg').value.trim().toUpperCase();
    const email = document.getElementById('s-email').value.trim();
    const phone = document.getElementById('s-phone').value.trim();
    const location = document.getElementById('s-location').value.trim();

    try {
      const checkRes = await fetch('/api/student-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, reg })
      });
      const checkData = await checkRes.json();

      if (checkData.found && checkData.record) {
        resultBox.innerHTML = [
          '<div class="alert-success">',
          '<strong>🎉 Good News! Your Student ID Has Been Found!</strong>',
          `<p>Collection Desk: <strong>${checkData.record.office || 'Campus Security Desk'}</strong></p>`,
          '<p>Please carry your national ID or admission letter when collecting.</p>',
          '</div>'
        ].join('');
        loadStats();
        return;
      }

      const saveRes = await fetch('/api/report-lost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, reg, email, phone, location })
      });
      const saveData = await saveRes.json();

      if (saveData.success) {
        resultBox.innerHTML = [
          '<div class="alert-info">',
          '<strong>✅ Lost ID Report Registered</strong>',
          `<p>We haven't logged your card yet, but you will receive an automated Email &amp; WhatsApp alert at <strong>${email}</strong> as soon as Security scans it.</p>`,
          '</div>'
        ].join('');
      } else {
        resultBox.textContent = '❌ ' + (saveData.error || saveData.message || 'Invalid registration number format (e.g. BCR/0041/24).');
      }
      loadStats();
    } catch (err) {
      resultBox.textContent = '❌ Error submitting report. Please try again.';
    }
  });
}

// Staff / Security Form Submission (/api/log-found)
const foundForm = document.getElementById('found-form');
if (foundForm) {
  foundForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const originalText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Logging ID & Checking Matches...';

    const matchResults = document.getElementById('match-results');
    matchResults.textContent = 'Logging found ID and checking for student matches...';
    matchResults.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    const name = document.getElementById('f-name').value.trim();
    const reg = document.getElementById('f-reg').value.trim().toUpperCase();
    const office = document.getElementById('f-office').value.trim();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch('/api/log-found', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-staff-password': window.staffPassword || localStorage.getItem('staffPassword') || ''
        },
        signal: controller.signal,
        body: JSON.stringify({ name, reg, office })
      });
      const data = await res.json();

      if (data.matchedStudent) {
        const student = data.matchedStudent;
        const waUrl = buildWhatsAppLink(student.phone, student.name, reg, office);
        const waLink = waUrl
          ? `<a href="${waUrl}" target="_blank" class="btn-whatsapp" style="display:inline-block;margin-top:8px;">📲 Send WhatsApp Alert Now</a>`
          : '';

        matchResults.innerHTML = [
          '<div class="alert-success">',
          '<strong>✅ Match Found &amp; Email Alert Sent!</strong>',
          `<p>Matched Student: <strong>${student.name}</strong> (${student.email})</p>`,
          waLink,
          '</div>'
        ].join('');
        foundForm.reset();
        const fPrev = document.getElementById('f-preview');
        const fStat = document.getElementById('f-scan-status');
        if (fPrev) fPrev.classList.add('hidden');
        if (fStat) fStat.textContent = '';
      } else if (data.success) {
        matchResults.innerHTML = [
          '<div class="alert-info">',
          '<strong>📥 Found ID Logged Successfully</strong>',
          `<p>No lost report matched <strong>${reg}</strong> yet. The student will be notified immediately once they check or report their ID.</p>`,
          '</div>'
        ].join('');
        foundForm.reset();
        const fPrev = document.getElementById('f-preview');
        const fStat = document.getElementById('f-scan-status');
        if (fPrev) fPrev.classList.add('hidden');
        if (fStat) fStat.textContent = '';
      } else {
        matchResults.textContent = '❌ ' + (data.error || data.message || 'Unauthorized staff access.');
      }

      matchResults.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      loadStats();
    } catch (err) {
      if (err.name === 'AbortError') {
        matchResults.textContent = '⏳ Server took too long to wake up. Tap the button again now that it is awake.';
      } else {
        matchResults.textContent = '❌ Error logging found ID. Please check server connection.';
      }
    } finally {
      clearTimeout(timeoutId);
      submitBtn.disabled = false;
      submitBtn.textContent = originalText;
    }
  });
}

// Initialize on load
checkAiStatus();
loadStats();

document.addEventListener('DOMContentLoaded', () => {
  const box = document.getElementById('studentGreeting');
  const nameEl = document.getElementById('s-name');
  const formEl = document.getElementById('lost-form');
  const saved = localStorage.getItem('kibuStudentName');
  if (saved && box) {
    box.textContent = `Welcome back, ${saved}!`;
    box.style.display = 'block';
  }
  const save = () => {
    if (nameEl && nameEl.value.trim()) localStorage.setItem('kibuStudentName', nameEl.value.trim());
  };
  if (nameEl) nameEl.addEventListener('change', save);
  if (formEl) formEl.addEventListener('submit', save);
});

// Quick Status Check by Registration Number
const quickCheckBtn = document.getElementById('quick-check-btn');
const quickRegInput = document.getElementById('quick-reg');
const quickResult = document.getElementById('quick-check-result');

if (quickCheckBtn && quickRegInput && quickResult) {
  const runQuickCheck = async () => {
    const reg = quickRegInput.value.trim();
    if (!reg) {
      quickResult.textContent = 'Please enter your registration number first.';
      return;
    }
    quickResult.textContent = 'Checking campus records...';
    try {
      const res = await fetch('/api/student-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reg })
      });
      const data = await res.json();
      if (data.found && data.record) {
        quickResult.innerHTML = [
          '<div style="background:#dcfce7;color:#14532d;padding:10px;border-radius:6px;border-left:4px solid #16a34a;">',
          `<strong>✅ ID Found!</strong> Ready for pickup at <strong>${data.record.office}</strong> (Reg: ${data.record.reg}).`,
          '</div>'
        ].join('');
      } else {
        const regField = document.getElementById('s-reg');
        if (regField && !regField.value) regField.value = reg.toUpperCase();
        quickResult.innerHTML = [
          '<div style="background:#fef3c7;color:#78350f;padding:10px;border-radius:6px;border-left:4px solid #d97706;">',
          '<strong>⏳ Not logged yet.</strong> Fill out the alert form below so we notify you via Email &amp; WhatsApp as soon as it is found.',
          '</div>'
        ].join('');
      }
    } catch (err) {
      quickResult.textContent = 'Connection error. Please try again.';
    }
  };

  quickCheckBtn.addEventListener('click', runQuickCheck);
  quickRegInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runQuickCheck();
    }
  });
}

// Optional Rear Camera Scan for Staff / Security Desk
function openCameraFor(targetInputId) {
  const cam = document.createElement('input');
  cam.type = 'file';
  cam.accept = 'image/*';
  cam.capture = 'environment';
  cam.onchange = () => {
    const target = document.getElementById(targetInputId);
    if (target && cam.files && cam.files[0]) {
      const dt = new DataTransfer();
      dt.items.add(cam.files[0]);
      target.files = dt.files;
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };
  cam.click();
}

