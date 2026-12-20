const express = require('express');
const cors = require('cors');
const path = require('path');
const nodemailer = require('nodemailer');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/notify-student', async (req, res) => {
  const { studentEmail, studentName, regNo, cardLocation } = req.body;
  if (!studentEmail || !regNo) {
    return res.status(400).json({ error: 'Missing student email or registration number.' });
  }
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.log(`[SIMULATED EMAIL] To: ${studentEmail} | RegNo: ${regNo}`);
    return res.json({
      success: true,
      simulated: true,
      message: `Notification logged for ${studentEmail} (Configure EMAIL_USER & EMAIL_PASS in .env to send live emails).`
    });
  }
  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS }
    });
    await transporter.sendMail({
      from: `"Kibabii University Security - Lost & Found" <${process.env.EMAIL_USER}>`,
      to: studentEmail,
      subject: `Student ID Card Found & Verified (${regNo})`,
      text: `Hello ${studentName || 'Student'},\n\nA recovered Student ID card matching your report (${regNo}) has been reviewed and verified by Kibabii University Security Personnel.\n\nCollection Point: ${cardLocation || 'Main Security Office'}\nPlease carry proof of identity when collecting your card.\n\nRegards,\nKibabii University Lost & Found System`
    });
    res.json({ success: true, message: 'Email notification sent successfully.' });
  } catch (error) {
    console.error('Email error:', error);
    res.status(500).json({ error: 'Failed to send email notification.' });
  }
});
app.get('/api/ai-status', (req, res) => {
    res.json({ active: Boolean(process.env.GEMINI_API_KEY) });
    });

    app.post('/api/ai-scan', async (req, res) => {
      try {
          const apiKey = process.env.GEMINI_API_KEY;
              if (!apiKey) return res.status(400).json({ error: 'GEMINI_API_KEY missing' });

                  const { imageBase64, prompt } = req.body;
                      const parts = [{ text: prompt || 'Extract student full name and registration number from this KIBU student ID card as JSON: {"name":"","regNo":""}' }];
                          if (imageBase64) {
                                const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
                                      parts.push({ inline_data: { mime_type: 'image/jpeg', data: base64Data } });
                                          }

                                              const response = await fetch(
                                                    `https://googleapis.com{apiKey}`,
                                                          {
                                                                  method: 'POST',
                                                                          headers: { 'Content-Type': 'application/json' },
                                                                                  body: JSON.stringify({ contents: [{ parts }] })
                                                                                        }
                                                                                            );
                                                                                                const data = await response.json();
                                                                                                    res.json(data);
                                                                                                      } catch (err) {
                                                                                                          res.status(500).json({ error: err.message });
                                                                                                            }
                                                                                                            });
                                                                                                            
})
app.get('/{*splat}', (req, res) => {
  
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`KIBU Lost & Found Server running on port ${PORT}`);
});
