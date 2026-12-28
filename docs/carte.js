// Carte des décisions. Publique pour les positions adoptées ; les signatures demandent un compte.
const SVG = 'http://www.w3.org/2000/svg';
let world = null;
const mapState = { show: '', country: null, zoom: 'monde' };
const ZOOMS = { monde: '0 0 1000 501', europe: '420 70 250 160' };

async function worldMap() {
  world ||= await fetch('carte.json').then((res) => res.json());
  return world;
}

const countryName = (c) => (LANG === 'en' ? c.e : c.n);
const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const countryNamed = (countries, name) => countries.find((c) => [c.n, c.e].some((n) => plain(n) === plain(name)))?.c;
const countrySelect = (name, countries, value) => select(name, [['', t('Aucun pays')],
  ...[...countries].sort((a, b) => countryName(a).localeCompare(countryName(b), LANG)).map((c) => [c.c, countryName(c)])], value || '');

function shape(tag, attrs, tip) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (tip) {
    const title = document.createElementNS(SVG, 'title');
    title.textContent = tip;
    node.append(title);
  }
  return node;
}

async function mapView() {
  const member = Boolean(me?.user);
  const bureau = can('dossiers');
  const [events, shown, mine] = await Promise.all([publicData('public_events'), publicData('public_alliances'),
    me?.user?.delegationId ? api('alliances').catch(() => []) : []]);
  // Les alliances affichées, plus les vôtres, même cachées.
  const alliances = [...mine.filter((a) => a.status === 'membre').map((a) => ({ ...a, members: a.members.filter((m) => m.status === 'membre') })),
    ...shown.filter((a) => !mine.some((m) => m.id === a.id && m.status === 'membre'))];
  const [countries, info, dossiers, documents] = await Promise.all([
    worldMap(),
    supa.configured ? supa.open('public_map').catch(() => null) : null,
    supa.configured ? supa.open('public_news').catch(() => []) : [],
    member ? api('documents') : [],
  ]);
  const heading = title(t('La carte des décisions'), t('Qui représente quel pays, et comment chaque délégation s’est prononcée.'));
  if (!info) return [heading, empty(t('La carte n’est pas encore disponible.'))];

  const byCode = new Map(countries.map((c) => [c.c, c]));
  const holders = new Map(info.delegations.filter((d) => byCode.has(d.country)).map((d) => [d.country, d]));
  const box = h('div', {});
  const update = (changes) => { Object.assign(mapState, changes); draw(); };

  // État d'un pays représenté, selon ce que la carte affiche.
  function status(delegation, dossier, doc) {
    if (dossier) {
      const position = dossier.positions.find((p) => p.delegation === delegation.name);
      return position ? [position.stance, POSITIONS[position.stance]] : ['sans', t('Sans position')];
    }
    if (doc) {
      const party = doc.parties.find((p) => p.delegationId === delegation.id);
      const state = party && (party.decision || 'attente');
      return party ? [state, decisions(doc.kind)[state]] : ['hors', t('Non concerné')];
    }
    return ['represente', t('Représenté')];
  }

  function details(dossier, doc) {
    const c = byCode.get(mapState.country);
    if (!c) return h('p', { class: 'meta' }, t('Choisissez un pays coloré pour voir ses décisions.'));
    const delegation = holders.get(c.c);
    const about = dossiers.filter((n) => info.dossiers[n.id] === c.c);
    const positions = delegation ? dossiers.flatMap((n) => n.positions.filter((p) => p.delegation === delegation.name).map((p) => ({ ...p, news: n.title }))) : [];
    const signed = delegation ? documents.filter((d) => d.parties.some((p) => p.delegationId === delegation.id)) : [];
    return h('div', {},
      h('h2', {}, countryName(c)),
      delegation ? h('p', {}, h('strong', {}, t('Délégation : {d}', { d: delegation.name }))) : h('p', { class: 'meta' }, t('Aucune délégation ne représente ce pays.')),
      delegation && h('div', {}, h('h3', {}, t('Positions adoptées')),
        positions.length ? positions.map((p) => h('blockquote', { class: `position ${p.stance}` }, h('strong', {}, `${POSITIONS[p.stance]} · ${p.news}`), h('p', { class: 'text' }, p.body)))
          : h('p', { class: 'meta' }, t('Aucune position adoptée.'))),
      delegation && member && signed.length > 0 && h('div', {}, h('h3', {}, t('Signatures et votes')), h('ul', { class: 'votes' }, signed.map((d) => {
        const state = d.parties.find((p) => p.delegationId === delegation.id).decision || 'attente';
        return h('li', {}, h('span', { class: `dot ${state}` }), h('a', { href: `#/${pageOf(d.kind)}/${d.id}` }, d.title), ` ${decisions(d.kind)[state]}`);
      }))),
      delegation && !member && h('p', { class: 'meta' }, t('Les signatures sont visibles des membres connectés.')),
      about.length > 0 && h('div', {}, h('h3', {}, t('Dossiers sur ce pays')), h('ul', { class: 'votes' }, about.map((n) => h('li', {},
        h('button', { type: 'button', class: 'link', onclick: () => update({ show: `dossier:${n.id}` }) }, n.title))))),
    );
  }

  function draw() {
    const [kind, id] = mapState.show.split(':');
    const dossier = kind === 'dossier' ? dossiers.find((n) => n.id === Number(id)) : null;
    const doc = kind === 'doc' ? documents.find((d) => d.id === Number(id)) : null;
    const small = mapState.zoom === 'monde' ? 5 : 2;

    const alliance = kind === 'alliance' ? alliances.find((a) => a.id === Number(id)) : null;
    const view = select('show', [['', t('Les pays représentés')],
      ...alliances.map((a) => [`alliance:${a.id}`, t('Alliance : {t}', { t: a.name })]),
      ...dossiers.map((n) => [`dossier:${n.id}`, t('Dossier : {t}', { t: n.title })]),
      ...documents.map((d) => [`doc:${d.id}`, t(d.kind === 'vote' ? 'Vote : {t}' : 'Document : {t}', { t: d.title })])], mapState.show);
    view.addEventListener('change', () => update({ show: view.value }));

    const svg = shape('svg', { viewBox: ZOOMS[mapState.zoom], class: 'map', 'aria-label': t('Carte du monde') });
    const dots = [];
    for (const c of countries) {
      const delegation = holders.get(c.c);
      const [state, label] = delegation ? status(delegation, dossier, doc) : ['libre', ''];
      const tip = delegation ? `${countryName(c)} · ${delegation.name} : ${label}` : countryName(c);
      const cls = `land ${state}${mapState.country === c.c ? ' chosen' : ''}`;
      const path = shape('path', { d: c.d, class: cls }, tip);
      if (delegation && alliance?.members.some((m) => m.delegationId === delegation.id)) path.style.setProperty('fill', alliance.color);
      path.addEventListener('click', () => update({ country: c.c }));
      svg.append(path);
      if (delegation && c.t) dots.push([c, cls, tip]);
    }
    // Les très petits pays représentés reçoivent un point, sinon ils seraient invisibles.
    for (const [c, cls, tip] of dots) {
      const dot = shape('circle', { cx: c.x, cy: c.y, r: small, class: cls }, tip);
      dot.addEventListener('click', () => update({ country: c.c }));
      svg.append(dot);
    }
    // Repères des crises en cours.
    for (const event of events) {
      const c = byCode.get(event.country);
      if (!c || event.closed) continue;
      const mark = shape('circle', { cx: c.x, cy: c.y, r: small * 2.6, class: 'alert' }, event.title);
      mark.addEventListener('click', () => { location.hash = '#/actualite'; });
      svg.append(mark);
    }
    // Repères des dossiers ouverts.
    for (const n of dossiers) {
      const c = byCode.get(info.dossiers[n.id]);
      if (!c || (n.closed && n !== dossier)) continue;
      const pin = shape('circle', { cx: c.x, cy: c.y, r: small * 1.3, class: `pin${n === dossier ? ' chosen' : ''}` }, n.title);
      pin.addEventListener('click', () => update({ show: `dossier:${n.id}`, country: c.c }));
      svg.append(pin);
    }

    const legend = (dossier ? [...Object.entries(POSITIONS), ['sans', t('Sans position')]]
      : doc ? Object.entries(decisions(doc.kind))
        : [['represente', t('Représenté')]]).concat([['repere', t('Pays concerné par un dossier')]]);

    let concerned = null;
    if (bureau && dossier) {
      const where = countrySelect('country', countries, info.dossiers[dossier.id]);
      where.addEventListener('change', async () => {
        try {
          await api('admin/news-country', { newsId: dossier.id, country: where.value });
          if (where.value) info.dossiers[dossier.id] = where.value; else delete info.dossiers[dossier.id];
          toast(t('Pays enregistré.'));
          draw();
        } catch (error) { toast(error.message); }
      });
      concerned = field([t('Pays concerné'), ' ', reserved()], where);
    }

    const zoom = (key, label) => h('button', { type: 'button', class: mapState.zoom === key ? '' : 'ghost', 'aria-pressed': String(mapState.zoom === key), onclick: () => update({ zoom: key }) }, label);
    box.replaceChildren(
      h('div', { class: 'map-bar' }, field(t('Afficher'), view), concerned, h('div', { class: 'row start' }, zoom('monde', t('Monde')), zoom('europe', t('Europe')))),
      svg,
      h('ul', { class: 'legend' }, legend.map(([cls, label]) => h('li', {}, h('span', { class: `dot ${cls}` }), label))),
      h('div', { class: 'columns' },
        h('section', { class: 'card', 'aria-live': 'polite' }, details(dossier, doc),
          mapState.country && archeLink(countries.find((x) => x.c === mapState.country)?.a, t('Lire la fiche Archè'))),
        h('aside', {}, alliance && h('div', {}, h('h2', {}, alliance.name), h('p', {}, alliance.members.map((m) => m.name).join(', '))),
          h('h2', {}, t('Délégations')),
          holders.size ? h('ul', { class: 'votes' }, [...holders].map(([code, d]) => {
            const [state, label] = status(d, dossier, doc);
            return h('li', {}, h('span', { class: `dot ${state}` }),
              h('button', { type: 'button', class: 'link', onclick: () => update({ country: code }) }, d.name), dossier || doc ? ` ${label}` : '');
          })) : empty(t('Aucune délégation n’est encore placée sur la carte.')))),
    );
  }

  draw();
  return [heading, box];
}
