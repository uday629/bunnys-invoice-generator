'use strict';
/* Assembles the public website into _site/. Only files listed here are published,
 * so database scripts, tests, desktop code and env files can never reach the site.
 * Usage: node scripts/build-site.js */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '_site');

const FILES = {
  'web/index.html': 'index.html',
  'web/site.css': 'site.css',
  'web/privacy.html': 'privacy.html',
  'web/terms.html': 'terms.html',
  'web/404.html': '404.html',
  'web/sitemap.xml': 'sitemap.xml',
  'web/logo.png': 'logo.png',
  'web/app/index.html': 'app/index.html',
  'web/app/app.css': 'app/app.css',
  'web/app/auth.js': 'app/auth.js',
  'web/app/web-api.js': 'app/web-api.js',
  'web/app/config.js': 'app/config.js',
  'web/app/vendor/supabase.umd.js': 'app/vendor/supabase.umd.js',
  'src/renderer/app.js': 'lib/app.js',
  'src/renderer/styles.css': 'lib/styles.css',
  'src/shared/calc.js': 'lib/calc.js',
  'src/shared/i18n.js': 'lib/i18n.js',
  'src/shared/validate.js': 'lib/validate.js',
  'src/main/render-invoice.js': 'lib/render-invoice.js',
};

fs.rmSync(OUT, { recursive: true, force: true });
for (const [from, to] of Object.entries(FILES)) {
  const dest = path.join(OUT, to);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(ROOT, from), dest);
}
fs.copyFileSync(path.join(ROOT, 'web/logo.png'), path.join(OUT, 'app/logo.png'));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

// Old address (/web/) forwards to the app, keeping any sign-in link parameters.
fs.mkdirSync(path.join(OUT, 'web'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'web', 'go.js'), "location.replace('../app/' + location.search + location.hash);\n");
fs.writeFileSync(path.join(OUT, 'web', 'index.html'), '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Moved</title><script src="go.js"></script><a href="../app/">Continue</a>\n');

console.log('built', Object.keys(FILES).length + 4, 'files into _site/');
