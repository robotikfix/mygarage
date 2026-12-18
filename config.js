// Robotik MyGarage v3.0 configuration.
// Leave url/key empty to run fully offline (WhatsApp + saved documents still work).
// To switch on the Robotik Fix workshop inbox, paste the PUBLIC MyGarage Supabase URL and publishable/anon key.
// NEVER put a service-role key here. Never use the HQ, Fleet Cloud or Partner Cloud project.
window.MG_CONFIG = { email: 'robotikfix@gmail.com', url: '', key: '', whatsappNumber: '2348032516258', allowSignup: false, vapidPublicKey: '',
  // Robotik AI server (Ollama on the Robotik VPS), e.g. 'https://ai.example.com'. Empty = Ollama on the same computer only.
  // When set, also add the address to connect-src in index.html's Content-Security-Policy and deploy/vps (see robotik-fix-app deploy/ai-server/README.md).
  aiServer: '',
  // IMAGIN.studio customer key for real studio pictures of each make/model/colour (ask service@imagin.studio). Empty = built-in drawings.
  imaginKey: '',
  // Set to 'https://mygarage.robotikfix.com' ONLY in the old GitHub copy when owners should move. Empty = no move banner.
  moveTo: 'https://mygarage.robotikfix.com' };
