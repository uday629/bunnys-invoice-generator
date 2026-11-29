/* Sign-in gate: sign up / log in / password reset, the download screen,
 * then it loads the signed-in user's data and starts the invoice app. */
(function () {
  'use strict';
  // GitHub Pages cannot send frame-ancestors headers, so refuse to run inside a frame.
  if (window.top !== window.self) { document.body.textContent = 'Open this page directly.'; return; }

  const CFG = window.BIG_CONFIG || {};
  const root = document.getElementById('app');
  const REL = 'https://github.com/uday629/bunnys-invoice-generator/releases';
  const FILES = REL + '/download/v1.0.0/';
  const DOWNLOADS = [
    { os: 'win', name: 'Windows', note: 'Windows 10 / 11, 64-bit (.exe)', file: 'Bunnys-Invoice-Generator-Setup-1.0.0.exe' },
    { os: 'mac', name: 'macOS, Apple Silicon', note: 'M1 and newer (.dmg)', file: 'Bunnys-Invoice-Generator-1.0.0-arm64.dmg' },
    { os: 'mac', name: 'macOS, Intel', note: 'Older Intel Macs (.dmg)', file: 'Bunnys-Invoice-Generator-1.0.0-x64.dmg' },
  ];
  const NEXT_KEY = 'big_next';
  const appUrl = location.origin + location.pathname;

  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) { /* storage blocked */ } },
  };
  const next = new URLSearchParams(location.search).get('next');
  if (next === 'download') store.set(NEXT_KEY, 'download');
  if (next === 'start') store.set(NEXT_KEY, '');
  // Read the URL fragment before the auth library consumes it.
  const hash = new URLSearchParams(location.hash.slice(1));
  let recovering = hash.get('type') === 'recovery';
  const linkError = hash.get('error_description') ? 'That email link is invalid or has expired. Log in, or request a new one.' : '';

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return n;
  }
  const linkBtn = (text, onclick) => el('button', { class: 'link', type: 'button', onclick }, text);
  const msgBox = (text) => el('p', { class: 'msg', role: 'alert' }, text || '');
  const emailInput = () => el('input', { id: 'email', name: 'email', type: 'email', required: true, autocomplete: 'email', maxlength: 254, placeholder: 'you@example.com' });
  const passInput = (isNew) => el('input', { id: 'password', name: 'password', type: 'password', required: true, minlength: isNew ? 8 : null, maxlength: 72, autocomplete: isNew ? 'new-password' : 'current-password' });
  const field = (label, input) => el('div', { class: 'field' }, el('label', { for: input.id }, label), input);
  const showPass = (input) => el('label', { class: 'check' }, el('input', { type: 'checkbox', onchange: (e) => { input.type = e.target.checked ? 'text' : 'password'; } }), 'Show password');
  const submitBtn = (text) => el('button', { class: 'btn primary full', type: 'submit' }, text);

  function screen(title, sub, children, wide) {
    root.className = '';
    document.title = title + ' - Bunnys Invoice Generator';
    root.replaceChildren(el('main', { class: 'auth' + (wide ? ' wide' : '') },
      el('a', { class: 'home', href: '../' }, el('img', { src: 'logo.png', alt: '' }), 'Bunnys Invoice Generator'),
      el('div', { class: 'card' }, el('h1', {}, title), sub ? el('p', { class: 'sub' }, sub) : null, ...children)));
  }

  /** Wrap a form submit: block double clicks and never leave the button stuck. */
  function onSubmit(msg, fn) {
    return async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]');
      btn.disabled = true; msg.textContent = '';
      try { await fn(); } catch (_) { msg.textContent = 'Could not connect. Check your internet and try again.'; }
      btn.disabled = false;
    };
  }

  let client = null;
  let user = null;
  let entered = false;
  let googleOn = false;
  let view = 'login';

  function googleBlock(msg) {
    if (!googleOn) return null;
    return el('div', {}, el('button', { class: 'btn full', type: 'button', onclick: async () => {
      const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl } });
      if (error) msg.textContent = error.message;
    } }, 'Continue with Google'), el('div', { class: 'or' }, 'or use your email'));
  }

  function showLogin(notice) {
    view = 'login';
    const msg = msgBox(notice);
    const email = emailInput();
    const pass = passInput(false);
    const resend = el('div', {});
    const form = el('form', { onsubmit: onSubmit(msg, async () => {
      resend.replaceChildren();
      const { error } = await client.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      if (!error) return;
      if (/not confirmed/i.test(error.message)) {
        msg.textContent = 'Please confirm your email first. Check your inbox and spam folder.';
        resend.replaceChildren(linkBtn('Send the confirmation email again', async () => {
          const r = await client.auth.resend({ type: 'signup', email: email.value.trim(), options: { emailRedirectTo: appUrl } });
          msg.textContent = r.error ? r.error.message : 'Confirmation email sent.';
        }));
      } else msg.textContent = error.message;
    }) }, field('Email', email), field('Password', pass), showPass(pass), submitBtn('Log in'));
    screen('Log in', store.get(NEXT_KEY) === 'download' ? 'Log in to download the desktop app.' : 'Welcome back.', [
      googleBlock(msg), form,
      el('div', { class: 'links' }, linkBtn('New here? Create a free account', () => showSignup()), linkBtn('Forgot password?', showForgot)),
      msg, resend]);
  }

  function showSignup() {
    view = 'signup';
    const msg = msgBox();
    const email = emailInput();
    const pass = passInput(true);
    const news = el('input', { type: 'checkbox' });
    const form = el('form', { onsubmit: onSubmit(msg, async () => {
      if (pass.value.length < 8) { msg.textContent = 'Use at least 8 characters for your password.'; return; }
      const { data, error } = await client.auth.signUp({
        email: email.value.trim(), password: pass.value,
        options: { emailRedirectTo: appUrl, data: { marketing_opt_in: news.checked } },
      });
      if (error) { msg.textContent = error.message; return; }
      if (!data.session) showLogin('Almost done. If this email is new, we sent a confirmation link. Click it, then log in.');
    }) }, field('Email', email), field('Password (8 or more characters)', pass), showPass(pass),
      el('label', { class: 'check' }, news, 'Email me product news from Bunnys Framelab (optional)'),
      submitBtn('Create free account'));
    screen('Start free', 'Only an email and a password.', [
      googleBlock(msg), form,
      el('div', { class: 'links' }, linkBtn('I already have an account', () => showLogin())),
      el('p', { class: 'fine' }, 'By creating an account you agree to the ', el('a', { href: '../terms.html', target: '_blank' }, 'Terms'), ' and ', el('a', { href: '../privacy.html', target: '_blank' }, 'Privacy Policy'), '.'),
      msg]);
  }

  function showForgot() {
    view = 'forgot';
    const msg = msgBox();
    const email = emailInput();
    const form = el('form', { onsubmit: onSubmit(msg, async () => {
      const { error } = await client.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: appUrl });
      msg.textContent = error ? error.message : 'If that email has an account, a reset link has been sent.';
    }) }, field('Email', email), submitBtn('Send reset link'));
    screen('Reset password', 'We will email you a link.', [form, el('div', { class: 'links' }, linkBtn('Back to log in', () => showLogin())), msg]);
  }

  function showRecovery() {
    view = 'recovery';
    const msg = msgBox();
    const pass = passInput(true);
    const form = el('form', { onsubmit: onSubmit(msg, async () => {
      if (pass.value.length < 8) { msg.textContent = 'Use at least 8 characters for your password.'; return; }
      const { error } = await client.auth.updateUser({ password: pass.value });
      if (error) { msg.textContent = error.message; return; }
      recovering = false;
      await client.auth.signOut();
      showLogin('Password updated. Log in with your new password.');
    }) }, field('New password (8 or more characters)', pass), showPass(pass), submitBtn('Save password'));
    screen('Set a new password', '', [form, msg]);
  }

  function downloadList() {
    const ua = navigator.userAgent;
    const mine = /Windows/.test(ua) ? 'win' : /Macintosh/.test(ua) ? 'mac' : '';
    return el('div', {},
      DOWNLOADS.map((d) => el('div', { class: 'dl' + (d.os === mine ? ' suggested' : '') },
        el('div', {}, el('b', {}, d.name), el('small', {}, d.note)),
        el('a', { class: 'btn primary', href: FILES + d.file, rel: 'noopener' }, 'Download'))),
      el('p', { class: 'fine' }, 'The desktop app works offline and keeps data on your computer. It does not sync with this website. The installers are not code-signed yet, so your system may show a warning. ',
        el('a', { href: REL + '/latest', target: '_blank', rel: 'noopener' }, 'Release notes and checksums')));
  }

  function showDownloadScreen() {
    screen('Download the desktop app', 'Choose your computer.', [downloadList(),
      el('button', { class: 'btn full', type: 'button', onclick: () => { store.set(NEXT_KEY, ''); history.replaceState(null, '', appUrl); startApp(); } }, 'Open the online invoice generator'),
      el('div', { class: 'links' }, linkBtn('Log out', logOut))], true);
  }

  function downloadModal() {
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const bg = el('div', { class: 'modal-bg', onclick: (e) => { if (e.target === bg) close(); } },
      el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Download the desktop app' },
        el('h2', {}, 'Download the desktop app'), downloadList(),
        el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: close }, 'Close'))));
    document.addEventListener('keydown', onKey);
    document.body.append(bg);
  }

  async function logOut() {
    store.set(NEXT_KEY, '');
    try { await client.auth.signOut(); } finally { location.replace('../'); }
  }

  async function startApp() {
    root.className = '';
    root.replaceChildren(el('main', { class: 'auth' }, el('div', { class: 'skeleton' })));
    try {
      await window.WebData.load(client, user.id);
    } catch (_) {
      screen('Could not load your data', 'Check your internet connection and reload the page.', [
        el('button', { class: 'btn primary full', type: 'button', onclick: () => location.reload() }, 'Reload'),
        el('div', { class: 'links' }, linkBtn('Log out', logOut))]);
      return;
    }
    document.title = 'Bunnys Invoice Generator';
    document.body.append(el('div', { class: 'top-actions' },
      el('button', { class: 'btn sm', type: 'button', onclick: downloadModal }, 'Download'),
      el('button', { class: 'btn sm', type: 'button', onclick: logOut }, 'Log out')));
    root.className = 'app';
    root.replaceChildren();
    document.body.append(el('script', { src: '../lib/app.js?v=a7a51319b1' }));
  }

  function enter(sessionUser) {
    if (entered) return;
    entered = true;
    user = sessionUser;
    if (store.get(NEXT_KEY) === 'download') showDownloadScreen(); else startApp();
  }

  if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY || !window.supabase) {
    screen('Temporarily unavailable', 'Please try again later.', []);
    return;
  }

  client = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recovering = true;
    if (recovering) { if (session && view !== 'recovery') showRecovery(); return; }
    if (session) { enter(session.user); return; }
    if (event === 'INITIAL_SESSION') { if (next === 'start') showSignup(); else showLogin(linkError); }
  });

  // Show the Google button only when that provider is switched on for the project.
  fetch(CFG.SUPABASE_URL + '/auth/v1/settings', { headers: { apikey: CFG.SUPABASE_ANON_KEY } })
    .then((r) => r.json())
    .then((s) => {
      googleOn = !!(s && s.external && s.external.google);
      const typed = root.querySelector('input[type=email]');
      if (googleOn && !entered && !(typed && typed.value)) { if (view === 'signup') showSignup(); else if (view === 'login') showLogin(linkError); }
    })
    .catch(() => {});
})();
