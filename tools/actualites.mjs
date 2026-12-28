// Relève le fil d'ONU Info et l'écrit dans docs/actualites.json (lancé chaque heure par GitHub Actions).
import { readFile, writeFile } from 'node:fs/promises';

const FEED = 'https://news.un.org/feed/subscribe/fr/news/all/rss.xml';
const OUT = new URL('../docs/actualites.json', import.meta.url);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? all;
  return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
});
// Deux passes : certains textes du flux sont encodés deux fois.
const clean = (s = '') => decode(decode(s.replace(/<!\[CDATA\[|\]\]>/g, '')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const tag = (xml, name) => clean(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml)?.[1]);

const res = await fetch(FEED);
if (!res.ok) throw new Error(`Flux indisponible : ${res.status}`);
const items = [...(await res.text()).matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 15).map(([, xml]) => ({
  title: tag(xml, 'title'), url: tag(xml, 'link'), summary: tag(xml, 'description').slice(0, 600), at: Date.parse(tag(xml, 'pubDate')) || null,
})).filter((i) => i.title && i.url.startsWith('https://news.un.org/'));
if (!items.length) throw new Error('Flux vide ou illisible.');

const previous = await readFile(OUT, 'utf8').then(JSON.parse).catch(() => null);
if (JSON.stringify(previous?.items) !== JSON.stringify(items)) {
  await writeFile(OUT, JSON.stringify({ source: 'ONU Info', updated: Date.now(), items }, null, 1));
}
