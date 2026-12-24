const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage
let lostReports = [];
let foundRecords = [];
let matchedCount = 0;

// Kenyan Time Greeting Helper (Africa/Nairobi)
function getKenyanGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Nairobi',
      hour: 'numeric',
      hour12: false,
    }).format(new Date())
  );

  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// Check AI Status
app.get('/api/ai-status', (req, res) => {
  res.json({
    online: Boolean(process.env.GEMINI_API_KEY),
    model: 'gemini-3.5-flash-lite'
  });
});

// AI Scan ID Photo Endpoint
app.post('/api/ai-scan', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'No image provided' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ error: 'GEMINI_API_KEY not configured on server' });
    }

    const base64Data = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const host = ['generativelanguage', 'googleapis', 'com'].join('.');
    const endpoint = `https://${host}/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;

    const apiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: base64Data
                }
              },
              {
                text: 'Extract the student full name and Kibabii University registration number from this ID card. Return ONLY valid JSON in this exact format: {"name": "STUDENT NAME", "reg": "REG/NUMBER/YR"}. If not found, leave values as empty strings.'
              }
            ]
          }
        ]
      })
    });

    const data = await apiRes.json();

    if (!apiRes.ok) {
      const apiErrMsg = data?.error?.message || `Gemini API HTTP ${apiRes.status}`;
      console.error('Gemini API error:', apiErrMsg);
      return res.status(apiRes.status).json({ error: apiErrMsg });
    }

    const rawText = (data?.candidates?.[0]?.content?.parts?.[0]?.text || '')
      .replace(/```json|```/g, '')
      .trim();

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return res.status(500).json({ error: 'AI returned invalid JSON format' });
    }

    const parsed = JSON.parse(jsonMatch[0]);

    res.json({
      success: true,
      name: (parsed.name || '').trim(),
      reg: (parsed.reg || '').trim().toUpperCase()
    });
  } catch (err) {
    console.error('AI Scan error:', err);
    res.status(500).json({ error: err.message || 'Failed to scan ID card image' });
  }
});

// Dashboard Stats Endpoint
app.get('/api/stats', (req, res) => {
  res.json({
    lostCount: lostReports.length,
    foundCount: foundRecords.length,
    matchedCount
  });
});

// Student Check Status Endpoint
app.post('/api/student-check', (req, res) => {
  const { reg } = req.body;
  if (!reg) {
    return res.status(400).json({ error: 'Registration number is required' });
  }

  const cleanReg = reg.trim().toUpperCase();
  const found = foundRecords.find((item) => item.reg === cleanReg);

  if (found) {
    return res.json({ found: true, record: found });
  }
  res.json({ found: false });
});

// Report Lost ID Endpoint
app.post('/api/report-lost', (req, res) => {
  const { name, reg, email, phone } = req.body;
  if (!name || !reg || !email) {
    return res.status(400).json({ error: 'Name, registration number, and email are required' });
  }

  const cleanReg = reg.trim().toUpperCase();
  const existingIndex = lostReports.findIndex((r) => r.reg === cleanReg);

  const report = {
    name: name.trim(),
    reg: cleanReg,
    email: email.trim(),
    phone: (phone || '').trim(),
    date: new Date().toISOString()
  };

  if (existingIndex >= 0) {
    lostReports[existingIndex] = report;
  } else {
    lostReports.push(report);
  }

  const alreadyFound = foundRecords.find((f) => f.reg === cleanReg);
  res.json({
    success: true,
    alreadyFound: Boolean(alreadyFound),
    record: alreadyFound || null
  });
});

// Staff Login Verification Endpoint
app.post('/api/staff-login', (req, res) => {
  const password = req.body.password || req.headers['x-staff-password'];
  const validPassword = process.env.STAFF_PASSWORD || 'kibu2025';

  if (password === validPassword) {
    return res.json({ success: true });
  }
  res.status(401).json({ error: 'Invalid staff password' });
});

// Staff Log Found ID Endpoint
app.post('/api/log-found', (req, res) => {
  const password = req.headers['x-staff-password'];
  const validPassword = process.env.STAFF_PASSWORD || 'kibu2025';

  if (password !== validPassword) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { name, reg, office } = req.body;
  if (!reg || !office) {
    return res.status(400).json({ error: 'Registration number and pickup office are required' });
  }

  const cleanReg = reg.trim().toUpperCase();
  const foundEntry = {
    name: (name || 'Student').trim(),
    reg: cleanReg,
    office: office.trim(),
    date: new Date().toISOString()
  };

  foundRecords.push(foundEntry);

  const matchedStudent = lostReports.find((r) => r.reg === cleanReg);

  if (matchedStudent) {
    matchedCount++;
  }

  // Respond immediately so the button never freezes
  res.json({ success: true, matchedStudent: matchedStudent || null });

  // Send email notification in the background
  const GAS_EMAIL_URL = process.env.GAS_EMAIL_URL;
  if (matchedStudent && GAS_EMAIL_URL) {
    const greeting = getKenyanGreeting();
    const plainMessage = `${greeting} ${matchedStudent.name},\n\nGood news! Your Kibabii University Student ID (${cleanReg}) has been found and handed over to: ${foundEntry.office}.\n\nPlease visit the office with a valid verification document to collect it.\n\nRegards,\nKIBU Lost & Found Office`;

    const htmlTemplate = [
      '<div style="font-family: Arial, sans-serif; max-width: 520px; margin: auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">',
      '  <div style="background: #0B2545; color: #ffffff; padding: 18px 20px; border-bottom: 4px solid #D4AF37;">',
      '    <h2 style="margin: 0; font-size: 18px;">KIBU ID Finder</h2>',
      '    <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1;">Kibabii University Lost &amp; Found Notification</p>',
      '  </div>',
      '  <div style="padding: 20px; color: #1e293b; line-height: 1.5;">',
      `    <p style="margin-top: 0;"><strong>${greeting} ${matchedStudent.name},</strong></p>`,
      '    <p>Good news! Your Kibabii University Student ID has been recovered and logged at the security desk.</p>',
      '    <div style="background: #f8fafc; border-left: 4px solid #D4AF37; padding: 12px 15px; margin: 16px 0; border-radius: 4px;">',
      `      <p style="margin: 4px 0;"><strong>Registration No:</strong> ${cleanReg}</p>`,
      `      <p style="margin: 4px 0;"><strong>Pickup Office:</strong> ${foundEntry.office}</p>`,
      '      <p style="margin: 4px 0;"><strong>Status:</strong> Ready for Collection</p>',
      '    </div>',
      '    <p style="font-size: 14px;"><strong>What to bring:</strong> Please carry your National ID, Admission Letter, or log in to your Student Portal at the desk to verify your identity.</p>',
      '    <p style="margin-bottom: 0; font-size: 13px; color: #64748b;">Regards,<br><strong>KIBU Lost &amp; Found Office</strong></p>',
      '  </div>',
      '</div>'
    ].join('');

    fetch(GAS_EMAIL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        to: matchedStudent.email,
        subject: 'KIBU ID Found: ' + cleanReg,
        body: plainMessage,
        message: plainMessage,
        htmlBody: htmlTemplate
      })
    }).catch((err) => console.error('Email webhook error:', err));
  }
});

// Express 5 Catch-all Route
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
