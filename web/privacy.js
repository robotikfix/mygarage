// Fills the contact address from config.js (kept in one place).
(() => { const e = (window.MG_CONFIG || {}).email; if (!e) return; document.querySelectorAll('.mg-email').forEach(s => { const a = document.createElement('a'); a.href = 'mailto:' + e; a.textContent = e; s.replaceWith(a); }); })();
