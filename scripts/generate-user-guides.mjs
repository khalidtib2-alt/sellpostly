import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir, mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const content = JSON.parse(await readFile(new URL('./user-guide-content.json', import.meta.url), 'utf8'));
const browser = process.env.GUIDE_CHROMIUM || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(existsSync);
if (!browser) throw new Error('Set GUIDE_CHROMIUM to a Chrome, Chromium or Edge executable.');
const temp = await mkdtemp(join(tmpdir(), 'sellpostly-guides-'));
const out = join(root, 'public', 'guides');
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

const illustrations = [
  '<rect x="8" y="8" width="49" height="37" rx="5"/><path d="M8 18h49M16 13h2m4 0h2m4 0h2M17 33h10m2-5h19m-19 8h16"/><circle cx="19" cy="27" r="2"/>',
  '<rect x="14" y="7" width="39" height="39" rx="6"/><path d="M22 17h22M22 24h22M22 31h15m6 8 4 4 11-12"/>',
  '<rect x="8" y="6" width="52" height="39" rx="5"/><circle cx="44" cy="19" r="4"/><path d="m13 37 13-12 10 9 6-4 12 9M13 12h4m-4 0v4m42-4h-4m4 0v4"/>',
  '<path d="M10 19h48l-6-11H16zM13 22v22h42V22M20 44V29h13v15m7-14h9v9h-9zM10 19q6 10 12 0 6 10 12 0 6 10 12 0 6 10 12 0"/>',
  '<rect x="11" y="6" width="48" height="39" rx="5"/><path d="M11 15h48m-32 7v13l12-6zM16 39h21m5 0h9"/>',
  '<rect x="8" y="6" width="52" height="39" rx="5"/><path d="M16 37h37M21 33v-8m9 8V20m9 13V24m9 9V16M16 15h9"/>',
];
const css = `
@page{size:A4;margin:0}*{box-sizing:border-box}
body{margin:0;color:#152f29;background:white;font:12pt/1.62 "Segoe UI",Arial,sans-serif;print-color-adjust:exact;-webkit-print-color-adjust:exact}
article{height:297mm;padding:18mm 18mm 15mm;break-after:page;display:flex;flex-direction:column;position:relative;background:linear-gradient(#e8f6ee 0 1.5mm,#fff 1.5mm)}
article:last-child{break-after:auto} header,footer{display:flex;justify-content:space-between;align-items:center}
header{border-bottom:1px solid #c6ded3;padding-bottom:3mm;font-weight:700;color:#155840}
header strong{font-size:17pt;letter-spacing:.3px}header span,footer{font-size:10pt}
h1{font-size:27pt;line-height:1.2;margin:8mm 0 2mm;color:#113e32}
.subtitle{margin:0 0 5mm;color:#42665b}
figure{margin:0 0 6mm;background:#123f34;border-radius:5mm;padding:4mm;display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}
.card{background:#eff9f2;color:#14392f;border-radius:3mm;text-align:center;min-height:28mm;padding:2mm 1mm;font-weight:650;font-size:10.5pt}
svg{display:block;margin:auto;width:17mm;height:12mm;stroke:#08704f;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round}
ol{list-style:none;margin:0;padding:0;display:grid;gap:3mm}
li{display:grid;grid-template-columns:10mm 1fr;gap:3mm;align-items:start}
li p{margin:0;background:#f5faf7;border:1px solid #dcece4;border-radius:3mm;padding:2.5mm 4mm}
.badge{display:grid;place-items:center;background:#08704f;color:white;border-radius:50%;width:9mm;height:9mm;font-weight:800;margin-top:2mm}
footer{border-top:1px solid #c6ded3;margin-top:auto;padding-top:3mm;color:#42665b}
a{color:inherit;text-decoration:none}
`;

function guide(language, [title, subtitle, step, sections]) {
  const pages = sections.map(([heading, labels, steps], index) => {
    const diagram = labels.split('|').map((label, panel) =>
      '<div class="card"><svg viewBox="0 0 68 53" aria-hidden="true">' + illustrations[(index + panel) % illustrations.length] +
      '</svg>' + escape(label) + '</div>').join('');
    return `<article><header><strong dir="ltr">SellPostly</strong><span>${escape(title)}</span></header>
    <h1>${escape(heading)}</h1><p class="subtitle">${escape(subtitle)}</p><figure>${diagram}</figure>
    <ol>${steps.map((value, i) => `<li><span class="badge" aria-label="${escape(step)} ${i + 1}">${i + 1}</span><p>${escape(value).replace(/(sellpostly\.com\/dashboard|\/(?:studio|shop|extension|lp)\b|SP-(?:PRO|B2B))/g, '<bdi>$1</bdi>')}</p></li>`).join('')}</ol>
    <footer><a dir="ltr" href="https://sellpostly.com">sellpostly.com</a><span dir="ltr">${index + 1} / ${sections.length}</span></footer></article>`;
  });
  return `<!doctype html><html lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><title>SellPostly | ${escape(title)}</title><style>${css}</style>${pages.join('')}</html>`;
}

function print(input, output, profile) {
  return new Promise((done, fail) => {
    const args = ['--headless','--disable-gpu','--disable-extensions','--no-first-run','--no-pdf-header-footer',
      '--user-data-dir=' + profile,'--print-to-pdf=' + output, pathToFileURL(input).href];
    if (process.env.GUIDE_CHROMIUM_NO_SANDBOX === '1') args.unshift('--no-sandbox');
    const child = spawn(browser, args, {windowsHide:true, stdio:'ignore'});
    child.once('error', fail);
    child.once('exit', code => code === 0 ? done() : fail(new Error('Chromium exited with code ' + code)));
  });
}

try {
  await mkdir(out,{recursive:true});
  for (const [language, data] of Object.entries(content)) {
    const input=join(temp,language+'.html'), output=join(out,'sellpostly-guide-'+language+'.pdf');
    await writeFile(input,guide(language,data));
    await print(input,output,join(temp,'profile-'+language));
    if ((await stat(output)).size < 1024) throw new Error('Empty PDF for ' + language);
    console.log(output);
  }
} finally {
  await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
