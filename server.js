const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const STAFF_PASSWORD = process.env.STAFF_PASSWORD || 'KIBU-2026';
const GAS_EMAIL_URL = process.env.GAS_EMAIL_URL;

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage (persists while UptimeRobot keeps Render awake)
const lostReports = new Array();
const foundRecords = new Array();
let matchedCount = 0;

function isValidKibuReg(reg) {
  return /^[A-Z]{2,5}\/\d{3,5}\/\d{2,4}$/i.test((reg || '').trim());
}

// 1. AI Status & Gemini ID Scan (Preserved from your existing setup)
app.get('/api/ai-status', (req, res) => {
  res.json({ online: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/ai-scan', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(400).json({ error: 'GEMINI_API_KEY is not set on the server.' });
    }

    const { imageBase64, prompt } = req.body;
    const parts = new Array();
    parts.push({ text: prompt || 'Extract student ID details from this image.' });

    if (imageBase64) {
      const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
      parts.push({
        inline_data: {
          mime_type: 'image/jpeg',
          data: base64Data
        }
      });
    }

    const host = ['generativelanguage', 'googleapis', 'com'].join('.');
    const url = 'https://' + host + '/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + apiKey;
    
    

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || 'Gemini API error'
      });
    }

    const resultText = data.candidates?.at(0)?.content?.parts?.at(0)?.text || '';
    res.json({ result: resultText });
  } catch (error) {
    console.error('AI Scan Error:', error);
    res.status(500).json({ error: 'Failed to process AI request.' });
  }
});

// 2. Public Stats
app.get('/api/stats', (req, res) => {
  res.json({
    lost: lostReports.length,
    found: foundRecords.length,
    matched: matchedCount
  });
});

// 3. Student Verification & ID Lookup
app.post('/api/student-check', (req, res) => {
  const { name, reg } = req.body;
  const cleanReg = (reg || '').trim().toUpperCase();
  const cleanName = (name || '').trim().toLowerCase();

  if (!isValidKibuReg(cleanReg) || cleanName.length < 3) {
    return res.status(400).json({ found: false, message: 'Invalid student credentials.' });
  }

  const firstWord = cleanName.split(' ').at(0);
  const match = foundRecords.find(item => {
    return item.reg === cleanReg && item.name.toLowerCase().includes(firstWord);
  });

  if (match) {
    return res.json({ found: true, record: match });
  }
  return res.json({ found: false });
});

// 4. Save Student Email + WhatsApp Alert
app.post('/api/report-lost', (req, res) => {
  const { name, reg, email, phone, location } = req.body;
  const cleanReg = (reg || '').trim().toUpperCase();

  if (!isValidKibuReg(cleanReg) || !email || !phone) {
    return res.status(400).json({ success: false, message: 'Missing required details.' });
  }

  const existingIndex = lostReports.findIndex(r => r.reg === cleanReg);
  const entry = {
    name: name.trim(),
    reg: cleanReg,
    email: email.trim(),
    phone: phone.trim(),
    location: (location || '').trim()
  };

  if (existingIndex >= 0) {
    lostReports.splice(existingIndex, 1, entry);
  } else {
    lostReports.push(entry);
  }

  res.json({ success: true });
});

// 5. Staff Password Verification
app.post('/api/staff-login', (req, res) => {
  const { password } = req.body;
  if (password && password === STAFF_PASSWORD) {
    return res.json({ success: true });
  }
  return res.status(401).json({ success: false, message: 'Invalid staff password.' });
});

// 6. Staff Logs Found ID & Triggers Automated Email + WhatsApp Link
app.post('/api/log-found', async (req, res) => {
  const staffAuth = req.headers['x-staff-password'];
  if (staffAuth !== STAFF_PASSWORD) {
    return res.status(403).json({ success: false, message: 'Unauthorized staff access.' });
  }

  const { name, reg, office } = req.body;
  const cleanReg = (reg || '').trim().toUpperCase();

  const foundEntry = {
    name: name.trim(),
    reg: cleanReg,
    office: office.trim(),
    date: new Date().toISOString()
  };
  foundRecords.push(foundEntry);

  const matchedStudent = lostReports.find(r => r.reg === cleanReg);

  if (matchedStudent) {
    matchedCount++;

    if (GAS_EMAIL_URL) {
      try {
        await fetch(GAS_EMAIL_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                   body: JSON.stringify({
            to: matchedStudent.email,
            subject: 'KIBU ID Found: ' + cleanReg,
            body: getKenyanGreeting() + ' ' + matchedStudent.name + ',\n\nGood news! Your Kibabii University Student ID (' + cleanReg + ') has been found and handed over to: ' + foundEntry.office + '.\n\nPlease visit the office with a valid verification document to collect it.\n\nRegards,\nKIBU Lost & Found Office',
            message: getKenyanGreeting() + ' ' + matchedStudent.name + ',\n\nGood news! Your Kibabii University Student ID (' + cleanReg + ') has been found and handed over to: ' + foundEntry.office + '.\n\nPlease visit the office with a valid verification document to collect it.\n\nRegards,\nKIBU Lost & Found Office'
          })
 
        });
      } catch (err) {
        console.error('Email webhook error:', err);
      }
    }
  }

  res.json({ success: true, matchedStudent: matchedStudent || null });
});

// Express 5 Catch-all Route
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
function getKenyanGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Nairobi",
      hour: "numeric",
      hour12: false,
    }).format(new Date())
  );

  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}
