import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const page = (title: string, body: string, css = '') => `<!doctype html><html lang="nl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="icon" href="data:,">
<style>body{font:16px/1.5 sans-serif;margin:1rem;color:#222;background:#fff}button,input{font:inherit;padding:.5rem}.sr{min-height:1.5rem}${css}</style></head><body>${body}</body></html>`;
const PIXEL = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"%3E%3Crect width="80" height="80" fill="teal"/%3E%3C/svg%3E'.replace(/"/g, "'");

const good: Record<string, string> = {
  '/product': page('Theepot', `<main><h1>Theepot</h1><img src="${PIXEL}" alt="Groene theepot">
<button id="add">In winkelwagen</button><p class="sr" role="status" id="msg"></p><a id="cart" href="checkout">Naar gegevens</a></main>
<script>document.getElementById('add').onclick=()=>{document.getElementById('msg').textContent='Theepot toegevoegd'}</script>`),
  '/checkout': page('Gegevens', `<main><h1>Gegevens</h1><form><p><label for="email">E-mailadres</label><br><input id="email" type="email" autocomplete="email"></p>
<button id="pay" type="button">Bestelling plaatsen</button></form></main>`),
};
// Every mistake here matches a common problem in the ACM report.
const bad: Record<string, string> = {
  '/product': page('Theepot', `<main><h1>Theepot</h1><img src="${PIXEL}">
<div id="size" class="option" onclick="this.textContent='Groot gekozen'">Maat groot</div><p class="deal">1+1 gratis</p>
<button id="add">In winkelwagen</button><button id="icon"><svg width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="8"/></svg></button>
<button aria-label="Kies levermoment">Bezorgdatum kiezen</button>
<p class="sr" id="msg"></p><a id="cart" href="checkout">Naar gegevens</a></main>
<script>document.getElementById('add').onclick=()=>{document.getElementById('msg').textContent='Theepot toegevoegd'}</script>`,
    '.option{cursor:pointer;border:1px solid #222;width:8rem}.deal{color:#fff;background:#fd0}#add:focus{outline:none}'),
  '/checkout': page('Gegevens', `<main><h1>Gegevens</h1><form><input id="email" type="email"><div class="wide">Bezorgopties</div>
<button id="pay" type="button">Bestelling plaatsen</button></form></main>`, '.wide{width:700px;border:1px solid #222}'),
};

export async function startDemoShop(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const [, variant, name] = (req.url ?? '').split('/');
    const html = (variant === 'good' ? good : variant === 'bad' ? bad : {})[`/${name}`];
    res.writeHead(html ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(html ?? 'Not found');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }),
  };
}

export const demoJourney = (baseUrl: string, variant: 'good' | 'bad') => ({
  name: `Demo ${variant}`, baseUrl, permission: 'own-site',
  steps: [
    { action: 'goto', path: `/${variant}/product` },
    { action: 'checkpoint', name: 'Productpagina' },
    { action: 'click', selector: '#add', expectStatus: true },
    { action: 'click', selector: '#cart' },
    { action: 'fill', selector: '#email', value: 'test@example.com' },
    { action: 'checkpoint', name: 'Gegevens' },
  ],
});
