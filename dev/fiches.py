# Relie chaque pays de la carte à sa fiche Archè (archepedia.eu). Relancer quand Archè ajoute des pays.
import json, re, unicodedata, urllib.request
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'consilium-build'}), timeout=30) as r:
        return r.read().decode('utf-8')
def plain(s):
    s = unicodedata.normalize('NFD', s.lower()).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')
pages = re.findall(r'<loc>https://archepedia\.eu/fr/([a-z0-9-]+)/</loc>', get('https://archepedia.eu/sitemap.xml'))
ALIASES = {'CN': 'chine', 'VN': 'vietnam', 'VA': 'vatican', 'CD': 'rdc', 'CG': 'congo', 'US': 'etats-unis', 'GB': 'royaume-uni', 'CZ': 'tchequie', 'MM': 'birmanie', 'CI': 'cote-d-ivoire', 'MK': 'macedoine-du-nord',
           'KR': 'coree-du-sud', 'KP': 'coree-du-nord', 'BA': 'bosnie-herzegovine', 'DO': 'republique-dominicaine', 'BY': 'bielorussie', 'EH': 'sahara-occidental'}
links, missing = {}, []
for c in json.load(open('docs/carte.json', encoding='utf-8')):
    iso = c['a']
    slug = ALIASES.get(iso) if ALIASES.get(iso) in pages else plain(c['n'])
    if slug not in pages:
        missing.append(c['n']); continue
    html = get(f'https://archepedia.eu/fr/{slug}/')
    en = re.search(r'hreflang="en" href="https://archepedia\.eu/([a-z0-9/-]+)/"', html)
    links[iso] = [slug, en.group(1) if en else slug]
open('docs/fiches.js', 'w', encoding='utf-8').write(
    '// Fiches pays d’Archè : code du pays -> adresses française et anglaise. Fichier produit par dev/fiches.py.\n'
    'window.FICHES = ' + json.dumps(links, ensure_ascii=False, separators=(',', ':'), sort_keys=True) + ';\n')
print(len(links), 'fiches ; sans fiche :', len(missing), ', '.join(missing))
