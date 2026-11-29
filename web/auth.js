/* Login gate for the web build. Shows sign-in / sign-up / password reset,
 * loads the signed-in user's data, then starts the shared renderer (src/renderer/app.js). */
(function () {
  'use strict';
  const CFG = window.BIG_CONFIG || {};
  const root = document.getElementById('app');
  const configured = !!CFG.SUPABASE_URL && !!CFG.SUPABASE_ANON_KEY
    && !/YOUR-/.test(CFG.SUPABASE_URL + CFG.SUPABASE_ANON_KEY);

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
  const field = (label, input) => el('div', { class: 'field' }, el('label', { for: input.id }, label), input);
  const input = (id, type, extra) => el('input', Object.assign({ id, name: id, type, required: true, autocomplete: id === 'password' ? 'current-password' : id }, extra || {}));
  const msgBox = () => el('p', { class: 'muted', role: 'alert', style: 'min-height:1.5em' });

  function screen(title, children) {
    root.className = ''; // the 'app' grid is only for the sidebar layout
    root.replaceChildren(el('div', { class: 'main' },
      el('div', { class: 'card', style: 'max-width:420px;margin:48px auto' }, el('h1', { class: 'grad-text' }, title), ...children)));
  }
  const busy = (btn, on) => { btn.disabled = on; };

  let client = null;
  let entered = false;

  function setupMissing() {
    screen('Setup needed', [
      el('p', { class: 'muted' }, 'This web build is not connected to a Supabase project yet. Fill in web/config.js and create the table (see web/README.md).'),
    ]);
  }

  function showLogin(notice) {
    const msg = msgBox();
    if (notice) msg.textContent = notice;
    const email = input('email', 'email', { placeholder: 'you@example.com' });
    const pass = input('password', 'password', { minlength: 8 });
    const form = el('form', { novalidate: false, onsubmit: async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]'); busy(btn, true); msg.textContent = '';
      const { error } = await client.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      busy(btn, false);
      if (error) msg.textContent = error.message;
    } },
      field('Email', email), field('Password', pass),
      el('div', { class: 'chips' }, el('button', { class: 'btn primary', type: 'submit' }, 'Log in')));
    const signup = el('button', { class: 'btn', type: 'button', onclick: () => showSignup() }, 'Create account');
    const forgot = el('button', { class: 'btn', type: 'button', onclick: () => showForgot() }, 'Forgot password?');
    screen('Log in', [form, el('div', { class: 'chips', style: 'margin-top:12px' }, signup, forgot), msg]);
  }

  function showSignup() {
    const msg = msgBox();
    const email = input('email', 'email', { placeholder: 'you@example.com' });
    const pass = input('password', 'password', { minlength: 8, autocomplete: 'new-password' });
    const form = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (pass.value.length < 8) { msg.textContent = 'Password must be at least 8 characters.'; return; }
      const btn = form.querySelector('button[type=submit]'); busy(btn, true); msg.textContent = '';
      const { data, error } = await client.auth.signUp({ email: email.value.trim(), password: pass.value });
      busy(btn, false);
      if (error) { msg.textContent = error.message; return; }
      if (!data.session) { showLogin('Account created. Check your email to confirm, then log in.'); return; }
      // Session returned immediately (email confirmation disabled): the auth listener opens the app.
    } },
      field('Email', email), field('Password (min 8 characters)', pass),
      el('div', { class: 'chips' }, el('button', { class: 'btn primary', type: 'submit' }, 'Create account')));
    screen('Create account', [form, el('div', { class: 'chips', style: 'margin-top:12px' }, el('button', { class: 'btn', type: 'button', onclick: () => showLogin() }, 'Back to log in')), msg]);
  }

  function showForgot() {
    const msg = msgBox();
    const email = input('email', 'email', { placeholder: 'you@example.com' });
    const form = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]'); busy(btn, true);
      const redirectTo = location.href.split('#')[0].split('?')[0];
      const { error } = await client.auth.resetPasswordForEmail(email.value.trim(), { redirectTo });
      busy(btn, false);
      msg.textContent = error ? error.message : 'If that email has an account, a reset link has been sent.';
    } },
      field('Email', email),
      el('div', { class: 'chips' }, el('button', { class: 'btn primary', type: 'submit' }, 'Send reset link')));
    screen('Reset password', [form, el('div', { class: 'chips', style: 'margin-top:12px' }, el('button', { class: 'btn', type: 'button', onclick: () => showLogin() }, 'Back to log in')), msg]);
  }

  function showRecovery() {
    const msg = msgBox();
    const pass = input('password', 'password', { minlength: 8, autocomplete: 'new-password' });
    const form = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (pass.value.length < 8) { msg.textContent = 'Password must be at least 8 characters.'; return; }
      const btn = form.querySelector('button[type=submit]'); busy(btn, true);
      const { error } = await client.auth.updateUser({ password: pass.value });
      busy(btn, false);
      if (error) { msg.textContent = error.message; return; }
      await client.auth.signOut();
      showLogin('Password updated. Log in with your new password.');
    } },
      field('New password (min 8 characters)', pass),
      el('div', { class: 'chips' }, el('button', { class: 'btn primary', type: 'submit' }, 'Save password')));
    screen('Set new password', [form, msg]);
  }

  async function enterApp(user) {
    if (entered) return;
    entered = true;
    root.replaceChildren(el('div', { class: 'main' }, el('div', { class: 'skeleton' })));
    try {
      await window.WebData.load(client, user.id);
    } catch (_) {
      entered = false;
      screen('Could not load your data', [
        el('p', { class: 'muted' }, 'Check the Supabase setup (table user_data and its policies) and try again.'),
        el('button', { class: 'btn', onclick: () => client.auth.signOut().then(() => location.reload()) }, 'Log out'),
      ]);
      return;
    }
    const logout = el('button', { class: 'btn sm', style: 'position:fixed;left:12px;bottom:12px;z-index:50', type: 'button',
      onclick: async () => { await client.auth.signOut(); location.reload(); } }, 'Log out');
    document.body.append(logout);
    root.className = 'app';
    root.replaceChildren();
    const s = document.createElement('script');
    s.src = '../src/renderer/app.js';
    document.body.append(s);
  }

  if (!configured || !window.supabase) { setupMissing(); return; }

  client = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') { showRecovery(); return; }
    if (session) { enterApp(session.user); return; }
    if (event === 'INITIAL_SESSION') showLogin();
  });
})();
