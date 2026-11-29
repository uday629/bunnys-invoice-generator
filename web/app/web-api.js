/* Browser version of the desktop bridge (window.api): same method names and
 * {ok, data | error} results, so the shared invoice screens run unchanged. */
(function () {
  'use strict';
  const V = window.Validate;
  const Calc = window.Calc;
  const { renderInvoice } = window.RenderInvoice;
  const TABLE = 'user_data';

  // Wording that differs from the offline desktop app.
  Object.assign(window.I18N.D.en, {
    privacy_text: 'Your data is saved in your online account so you can open it from any device. Other users cannot see it. See the Privacy page for details.',
    enc_on: 'Secure connection (HTTPS)',
    exported: 'In the print window, choose "Save as PDF"',
  });

  // Starting currency guessed from the browser's region; the user can change it in Settings.
  const REGION_CURRENCY = Object.fromEntries(('US:USD GB:GBP IN:INR BD:BDT PK:PKR LK:LKR NP:NPR CN:CNY JP:JPY KR:KRW HK:HKD TW:TWD SG:SGD MY:MYR ID:IDR PH:PHP TH:THB VN:VND AU:AUD NZ:NZD CA:CAD MX:MXN BR:BRL AR:ARS CL:CLP CO:COP PE:PEN '
    + 'DE:EUR FR:EUR ES:EUR IT:EUR NL:EUR BE:EUR AT:EUR PT:EUR IE:EUR FI:EUR GR:EUR CH:CHF SE:SEK NO:NOK DK:DKK PL:PLN CZ:CZK HU:HUF RO:RON BG:BGN UA:UAH RU:RUB TR:TRY IL:ILS AE:AED SA:SAR QA:QAR KW:KWD BH:BHD OM:OMR JO:JOD IQ:IQD EG:EGP MA:MAD DZ:DZD TN:TND NG:NGN KE:KES GH:GHS ZA:ZAR ET:ETB TZ:TZS UG:UGX').split(' ').map((p) => p.split(':')));
  const localCurrency = () => {
    for (const tag of navigator.languages || []) {
      const region = String(tag).split('-').find((part, i) => i > 0 && part.length === 2);
      if (region && REGION_CURRENCY[region.toUpperCase()]) return REGION_CURRENCY[region.toUpperCase()];
    }
    return 'USD';
  };

  const DEFAULTS = () => ({
    v: 1,
    settings: {
      language: 'en', currency: localCurrency(), customCurrencies: [],
      business: { name: '', email: '', phone: '', address: '', taxId: '', website: '', logo: '' },
      numberPrefix: 'INV-', nextNumber: 1, defaultTaxRate: 0, defaultDueDays: 14,
      defaultNotes: 'Thank you for your business!', defaultTerms: 'Payment is due by the due date shown above.',
      paymentDetails: '', template: 'modern',
    },
    clients: [], invoices: [],
  });

  const ALLOWED_EXTERNAL = new Set(['https://framelabmedia.odoo.com/', 'https://www.instagram.com/bunnysframelab/']);
  const nowIso = () => new Date().toISOString();
  const uid = () => {
    const b = crypto.getRandomValues(new Uint8Array(9));
    let s = ''; b.forEach((x) => { s += String.fromCharCode(x); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const withTotals = (inv) => Object.assign({}, inv, { totals: Calc.compute(inv), effectiveStatus: Calc.status(inv) });

  let sb = null;
  let userId = null;
  let doc = DEFAULTS();
  let queue = Promise.resolve();

  function normalize(raw) {
    const d = Object.assign(DEFAULTS(), raw && typeof raw === 'object' ? raw : {});
    d.settings = Object.assign(DEFAULTS().settings, d.settings);
    if (!Array.isArray(d.clients)) d.clients = [];
    if (!Array.isArray(d.invoices)) d.invoices = [];
    return d;
  }

  /** Serialise all writes; the row is only replaced after the server accepts it. */
  function mutate(fn) {
    const run = async () => {
      const next = JSON.parse(JSON.stringify(doc));
      const result = fn(next);
      const { error } = await sb.from(TABLE).upsert(
        { user_id: userId, data: next, updated_at: nowIso() },
        { onConflict: 'user_id' }
      );
      if (error) throw new Error('save failed');
      doc = next;
      return result;
    };
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  function fail(msg) { throw new V.ValidationError(msg); }

  async function handle(fn) {
    try { return { ok: true, data: await fn() }; } catch (err) {
      if (err instanceof V.ValidationError) return { ok: false, error: err.message };
      console.error('[error]', err && err.message ? err.message : 'internal');
      return { ok: false, error: 'Something went wrong. Please try again.' };
    }
  }

  function download(name, mime, text) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
    return { saved: true };
  }

  function printHtml(html) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals'); // no scripts inside the invoice
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;border:0';
    frame.srcdoc = html;
    frame.onload = () => {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally {
        setTimeout(() => frame.remove(), 60000);
      }
    };
    document.body.append(frame);
  }

  const findInvoice = (id) => {
    V.id(id, 'Invoice id');
    const inv = doc.invoices.find((x) => x.id === id);
    if (!inv) fail('Invoice not found');
    return inv;
  };

  const api = {
    info: () => handle(() => ({ version: 'web', platform: 'web', encrypted: true })),

    getState: () => handle(() => ({
      settings: doc.settings, clients: doc.clients, invoices: doc.invoices.map(withTotals),
    })),

    saveSettings: (s) => handle(() => mutate((d) => { d.settings = V.settings(s); return d.settings; })),

    saveClient: (c) => handle(() => mutate((d) => {
      const v = V.client(c);
      if (v.id) {
        const i = d.clients.findIndex((x) => x.id === v.id); if (i < 0) fail('Client not found');
        d.clients[i] = { ...d.clients[i], ...v, updatedAt: nowIso() }; return d.clients[i];
      }
      if (d.clients.length >= 5000) fail('Client limit reached');
      const n = { ...v, id: uid(), createdAt: nowIso() }; d.clients.push(n); return n;
    })),

    deleteClient: (id) => handle(() => mutate((d) => { V.id(id, 'Client id'); d.clients = d.clients.filter((c) => c.id !== id); return true; })),

    saveInvoice: (inv) => handle(() => mutate((d) => {
      const v = V.invoice(inv);
      if (v.id) {
        const i = d.invoices.findIndex((x) => x.id === v.id); if (i < 0) fail('Invoice not found');
        d.invoices[i] = { ...d.invoices[i], ...v, updatedAt: nowIso() }; return withTotals(d.invoices[i]);
      }
      if (d.invoices.length >= 50000) fail('Invoice limit reached');
      if (d.invoices.some((x) => x.number === v.number)) fail('Invoice number already exists');
      v.payments = v.payments.map((p) => ({ ...p, id: p.id || uid() }));
      const n = { ...v, id: uid(), createdAt: nowIso() }; d.invoices.push(n);
      const m = String(n.number).match(/(\d+)$/);
      if (m && n.number === d.settings.numberPrefix + m[1]) d.settings.nextNumber = Math.max(d.settings.nextNumber, parseInt(m[1], 10) + 1);
      return withTotals(n);
    })),

    deleteInvoice: (id) => handle(() => mutate((d) => { V.id(id, 'Invoice id'); d.invoices = d.invoices.filter((x) => x.id !== id); return true; })),

    invoiceHtml: (id) => handle(() => renderInvoice(findInvoice(id), doc.settings)),

    previewDraft: (inv) => handle(() => renderInvoice(V.invoice(inv), doc.settings)),

    exportPdf: (id) => handle(() => { printHtml(renderInvoice(findInvoice(id), doc.settings)); return { saved: true }; }),

    print: (id) => handle(() => { printHtml(renderInvoice(findInvoice(id), doc.settings)); return true; }),

    exportBackup: () => handle(() => download(`bunnys-backup-${nowIso().slice(0, 10)}.json`, 'application/json', JSON.stringify(doc, null, 2))),

    importBackup: () => new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'application/json,.json';
      input.onchange = () => {
        const file = input.files && input.files[0];
        if (!file) return resolve({ ok: true, data: { restored: false } });
        resolve(handle(async () => {
          if (file.size > 50 * 1024 * 1024) fail('Backup file is too large');
          let raw; try { raw = JSON.parse(await file.text()); } catch (_) { fail('Not a valid backup file'); }
          if (!raw || typeof raw !== 'object' || !Array.isArray(raw.invoices) || !Array.isArray(raw.clients)) fail('Not a valid backup file');
          const clean = DEFAULTS();
          clean.settings = V.settings(raw.settings);
          clean.clients = raw.clients.slice(0, 5000).map((c) => ({ ...V.client(c), id: V.id(c.id, 'Client id') }));
          clean.invoices = raw.invoices.slice(0, 50000).map((i) => ({ ...V.invoice(i), id: V.id(i.id, 'Invoice id'), createdAt: nowIso() }));
          await mutate((d) => { d.settings = clean.settings; d.clients = clean.clients; d.invoices = clean.invoices; });
          return { restored: true };
        }));
      };
      input.click();
    }),

    exportCsv: () => handle(() => {
      // Neutralise spreadsheet formula injection (CSV injection), same as the desktop app.
      const cell = (v) => { let s = String(v === undefined || v === null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
      const rows = [['Number', 'Client', 'Issue date', 'Due date', 'Status', 'Currency', 'Subtotal', 'Tax', 'Total', 'Paid', 'Balance']];
      doc.invoices.forEach((i) => { const t = Calc.compute(i); rows.push([i.number, i.client.name, i.issueDate, i.dueDate, Calc.status(i), i.currency, t.subtotal, t.tax, t.total, t.paid, t.balance]); });
      return download('bunnys-invoices.csv', 'text/csv;charset=utf-8', '﻿' + rows.map((x) => x.map(cell).join(',')).join('\r\n'));
    }),

    openExternal: (url) => {
      if (typeof url !== 'string' || !ALLOWED_EXTERNAL.has(url)) return;
      window.open(url, '_blank', 'noopener,noreferrer');
    },
  };

  /** Called by auth.js after sign-in: fetch this user's document (or start a fresh one). */
  async function load(client, id) {
    sb = client; userId = id;
    const { data, error } = await sb.from(TABLE).select('data').eq('user_id', id).maybeSingle();
    if (error) throw new Error('load failed');
    doc = normalize(data ? data.data : null);
    if (window.Calc && doc.settings.customCurrencies) Calc.setCustom(doc.settings.customCurrencies);
    window.api = Object.freeze(api);
  }

  window.WebData = Object.freeze({ load });
})();
