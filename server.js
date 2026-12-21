const express = require('express');
const path = require('path');

const app = express();

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use(express.static(path.join(__dirname, 'public')));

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
    const parts = [
      { text: prompt || 'Extract student ID details from this image.' }
    ];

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
    const url = 'https://' + host + '/v1beta/models/gemini-2.5-flash:generateContent?key=' + apiKey;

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

    const resultText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    res.json({ result: resultText });
  } catch (error) {
    console.error('AI Scan Error:', error);
    res.status(500).json({ error: 'Failed to process AI request.' });
  }
});

app.post('/api/notify-student', async (req, res) => {
  try {
    const { studentEmail, studentName, regNo, cardLocation } = req.body;
    if (!process.env.GAS_EMAIL_URL) return res.json({ message: "Verified locally!" });
    const r = await fetch(process.env.GAS_EMAIL_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: studentEmail, subject: `KIBU Student ID Found (${regNo})`, text: `Hello ${studentName},\n\nGood news! Your Kibabii University Student ID (${regNo}) has been found and verified at ${cardLocation || "the Security Office"}. Please visit the office with proof of identity to collect it.` }) });
    if (!r.ok) throw new Error("Email script failed");

    res.json({ message: `Email successfully sent to ${studentEmail}!` });
  } catch (error) {
    console.error('Email Error:', error);
    res.status(500).json({ message: 'Verified match, but failed to send email. Check Render email credentials.' });
  }
});

app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
