// Alliances, événements de crise, journal de la semaine et pages légales.
const remaining = (deadline) => {
  const minutes = Math.round((new Date(deadline) - Date.now()) / 60000);
  if (minutes <= 0) return t('Délai dépassé');
  const d = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return d ? t('Clôture dans {d} j {h} h', { d, h: hours }) : t('Clôture dans {h} h {m} min', { h: hours, m: minutes % 60 });
};
const countdown = (item) => item.deadline && !item.closed && h('span', { class: 'tag deadline' }, remaining(item.deadline));
// La date saisie est celle de l'appareil ; la base reçoit l'instant exact.
const deadlineInput = () => field(t('Date limite (facultative)'), input('deadline', { type: 'datetime-local' }));
const instant = (value) => (value ? new Date(value).toISOString() : null);

async function publicData(name) {
  return supa.configured ? supa.open(name).catch(() => []) : [];
}

function eventList(events) {
  return events.filter((e) => !e.closed).map((e) => h('article', { class: 'card crisis' },
    h('div', { class: 'row' }, h('span', { class: 'crisis-label' }, t('Événement de crise')), countdown(e)),
    h('h3', {}, e.title), h('p', { class: 'text' }, e.body), h('div', { class: 'meta' }, when(e.at)),
    can('dossiers') && bureauAction(t('Clore l’événement'), async () => { if (confirm(t('Clore l’événement ?'))) { await api(`events/${e.id}/close`, {}); await render(); } }, 'link')));
}

async function eventForm() {
  const countries = await worldMap();
  return h('details', { class: 'card' }, h('summary', {}, t('Déclencher un événement de crise')), withExample(form(t('Déclencher'), [
    field(t('Titre'), input('title', { required: true, maxlength: 160 })),
    field(t('Situation'), area('body', { required: true, maxlength: 2000 })),
    field(t('Pays concerné'), countrySelect('country', countries)),
    deadlineInput(),
  ], async (data) => {
    await api('events', { ...Object.fromEntries(data), deadline: instant(data.get('deadline')) });
    location.hash = '#/actualite';
    toast(t('Événement déclenché.'));
  }), { title: t('Séisme majeur : appel à l’aide internationale'), body: t('Un séisme a frappé la capitale. Les délégations ont jusqu’à la date limite pour annoncer leur aide et ses conditions.') }));
}

// Envoie une décision de la délégation ; si elle attend un deuxième membre, on le dit.
async function decide(path, body) {
  const result = await api(path, body);
  if (result?.pending) toast(t('Enregistré : un deuxième membre de votre délégation doit approuver.'));
  return result;
}

// Les demandes en attente : un autre membre les approuve (même appel), ou n'importe qui les retire.
function motionList(motions, describe) {
  if (!motions.length) return null;
  const paths = { amend: (x) => [`documents/${x.document}/amend`, { body: x.body }], 'alliance-create': (x) => ['alliances', x],
    'alliance-invite': (x) => [`alliances/${x.alliance}/invite`, { delegationId: x.delegation }], 'alliance-answer': (x) => [`alliances/${x.alliance}/answer`, { accept: x.accept }],
    'treaty-propose': (x) => ['treaties', x], 'treaty-answer': (x) => [`treaties/${x.treaty}/answer`, { accept: x.accept }], 'treaty-denounce': (x) => [`treaties/${x.treaty}/denounce`, {}],
    'dilemma-choose': (x) => [`dilemmas/${x.dilemma}/choose`, { option: x.option }], 'intel-spy': (x) => ['intel', x],
    'sanction-request': (x) => ['sanction-requests', x],
    'case-report': (x) => ['cases', x], 'case-defend': (x) => [`cases/${x.case}/defend`, { text: x.text }],
    'alliance-show': (x) => [`alliances/${x.alliance}/show`, { shown: x.shown }], 'alliance-leave': (x) => [`alliances/${x.alliance}/leave`, {}] };
  return h('div', { class: 'card pending' }, h('h2', {}, t('En attente d’un deuxième accord')), motions.map((m) => h('div', { class: 'motion' },
    h('p', {}, who(m.author, m.role, myDelegation()), ` : ${describe(m)}`),
    m.action === 'amend' && h('p', { class: 'text quote' }, m.payload.body),
    h('div', { class: 'row start' },
      !m.mine && action(t('Approuver'), async () => { await decide(...paths[m.action](m.payload)); await render(); }),
      action(t('Retirer'), async () => { await api(`motions/${m.id}`, {}); await render(); }, 'ghost')))));
}

async function alliancesView(id) {
  const heading = title(t('Alliances'), t('Formez des groupes, et choisissez de les afficher ou de les cacher.'));
  if (!me.user.delegationId) return [heading, empty(t('Les alliances se forment entre délégations : il faut siéger pour en faire partie.'))];
  const [alliances, shown, motions] = await Promise.all([api('alliances'), publicData('public_alliances'), api('motions')]);
  const open = alliances.find((a) => a.id === Number(id) && a.status === 'membre');
  if (open) return allianceChatView(open);
  const run = (path, body) => async () => { await decide(path, body); await render(); };
  const allianceName = (id) => alliances.find((a) => a.id === id)?.name || '';
  const describe = ({ action: kind, payload: x }) => ({
    'alliance-create': () => t('créer l’alliance « {n} »', { n: x.name }),
    'alliance-invite': () => t('inviter {d} dans « {n} »', { d: delegationById(x.delegation)?.name || '', n: allianceName(x.alliance) }),
    'alliance-answer': () => t(x.accept ? 'rejoindre « {n} »' : 'refuser « {n} »', { n: allianceName(x.alliance) }),
    'alliance-show': () => t(x.shown ? 'afficher officiellement « {n} »' : 'cacher « {n} »', { n: allianceName(x.alliance) }),
    'alliance-leave': () => t('quitter « {n} »', { n: allianceName(x.alliance) }),
  })[kind]();
  const others = shown.filter((a) => !alliances.some((mine) => mine.id === a.id));
  const dot = (color) => { const node = h('span', { class: 'dot' }); node.style.setProperty('background', color); return node; };
  const names = (members) => h('ul', { class: 'votes' }, members.map((m) => h('li', {}, `${flag(delegationById(m.delegationId))} ${m.name}`,
    m.status === 'invitee' ? h('span', { class: 'meta' }, ` · ${t('invitée')}`) : m.shown === false ? h('span', { class: 'meta' }, ` · ${t('cachée')}`) : null)));

  return [
    heading,
    motionList(motions.filter((m) => m.action.startsWith('alliance-')), describe),
    h('div', { class: 'columns' },
      h('section', {}, h('h2', {}, t('Vos alliances')),
        alliances.length ? alliances.map((a) => {
          const free = me.delegations.filter((d) => !a.members.some((m) => m.delegationId === d.id));
          return h('article', { class: 'card' }, h('h3', {}, dot(a.color), a.name), names(a.members),
            a.status === 'invitee'
              ? h('div', { class: 'row start' }, action(t('Rejoindre l’alliance'), run(`alliances/${a.id}/answer`, { accept: true })),
                action(t('Refuser'), run(`alliances/${a.id}/answer`, { accept: false }), 'ghost'))
              : [h('p', {}, h('a', { class: 'button', href: `#/alliances/${a.id}` }, t('Ouvrir la discussion'))),
                h('p', { class: 'notice' }, a.shown ? t('Votre délégation affiche officiellement cette alliance.') : t('Votre délégation cache son appartenance à cette alliance.')),
                h('div', { class: 'row start' },
                  action(a.shown ? t('Cacher') : t('Afficher officiellement'), run(`alliances/${a.id}/show`, { shown: !a.shown })),
                  action(t('Quitter'), async () => { if (confirm(t('Quitter l’alliance « {n} » ?', { n: a.name }))) await run(`alliances/${a.id}/leave`, {})(); }, 'ghost')),
                free.length > 0 && form(t('Inviter'), [field(t('Inviter une délégation'), select('delegationId', free.map((d) => [d.id, d.name])))],
                  async (data) => { await decide(`alliances/${a.id}/invite`, { delegationId: Number(data.get('delegationId')) }); await render(); })]);
        }) : empty(t('Votre délégation ne fait partie d’aucune alliance.'))),
      h('aside', {},
        h('div', { class: 'card' }, h('h2', {}, t('Nouvelle alliance')),
          h('p', { class: 'meta' }, t('Elle reste cachée tant que vous ne l’affichez pas. Toute décision demande l’accord de deux membres sur trois.')),
          withExample(form(t('Créer'), [field(t('Nom'), input('name', { required: true, maxlength: 60 })), field(t('Couleur'), input('color', { type: 'color', value: '#b4571e' }))],
            async (data) => { await decide('alliances', { name: data.get('name').trim(), color: data.get('color') }); await render(); }), { name: t('Union pour la Méditerranée') })),
        h('h2', {}, t('Alliances officielles')),
        others.length ? others.map((a) => h('article', { class: 'card' }, h('h3', {}, dot(a.color), a.name), names(a.members)))
          : empty(t('Aucune autre alliance affichée.')))),
  ];
}

async function journalView() {
  const data = supa.configured ? await supa.open('public_journal').catch(() => null) : null;
  const heading = title(t('Journal de la semaine'), t('Positions, votes et crises des sept derniers jours.'));
  if (!data) return [heading, empty(t('Le journal n’est pas encore disponible.'))];
  const outcome = (r) => (r.kind === 'signature' ? t('{a} signé(s), {b} refus, {c} en attente', { a: r.yes, b: r.no, c: r.pending })
    : t('{a} pour, {b} contre, {x} abstention(s), {c} en attente', { a: r.yes, b: r.no, x: r.abstention, c: r.pending }));
  const treaties = await publicData('public_treaties');
  return [heading,
    treaties.length > 0 && h('div', {}, h('h2', {}, t('Traités publics en vigueur')), treaties.map((x) => h('details', { class: 'card' }, h('summary', {}, x.title), treatyDocument(x)))),
    h('h2', {}, t('Événements de crise')),
    data.events.length ? data.events.map((e) => h('article', { class: 'card' }, h('h3', {}, e.title), h('p', { class: 'text' }, e.body), h('div', { class: 'meta' }, when(e.at)))) : empty(t('Rien cette semaine.')),
    h('h2', {}, t('Votes et signatures')),
    data.results.length ? data.results.map((r) => h('article', { class: 'card' }, h('h3', {}, r.title), h('div', { class: 'meta' }, outcome(r)))) : empty(t('Rien cette semaine.')),
    h('h2', {}, t('Positions adoptées')),
    data.positions.length ? data.positions.map((p) => h('blockquote', { class: `position ${p.stance}` }, h('strong', {}, `${p.delegation} · ${POSITIONS[p.stance]} · ${p.news}`), h('p', { class: 'text' }, p.body))) : empty(t('Rien cette semaine.')),
  ];
}

// ---- Tableau de bord ----
// Ce qui attend une action de ce membre (les dossiers sans position sont proposés, pas comptés).
const todoCount = (d) => (d ? d.documents.filter((x) => !x.voted).length + d.motions.length + d.positions.length + d.invites.length + d.messages.length + (d.treaties?.length || 0) + (d.team ? 1 : 0) + (d.dilemmas?.length || 0) + (d.requests || 0) : 0);

async function dashboardView() {
  const heading = title(t('Tableau de bord'), t('Tout ce qui attend votre délégation.'));
  if (!me.user.delegationId) return [heading, empty(t('Le tableau de bord concerne les membres qui siègent dans une délégation.'))];
  const [data, events] = await Promise.all([api('dashboard').catch(() => null), publicData('public_events')]);
  if (!data) return [heading, empty(t('Le tableau de bord n’est pas encore disponible.'))];
  me.todo = data;
  menu('bord');
  const row = (href, label, extra) => h('li', {}, h('a', { href }, label), extra ? h('span', {}, ' ', extra) : null);
  const block2 = (name, rows2) => h('section', { class: 'card' }, h('h2', {}, `${name} (${rows2.length})`),
    rows2.length ? h('ul', { class: 'votes' }, rows2) : h('p', { class: 'meta' }, t('Rien en attente.')));
  const kinds = { signature: t('Document'), vote: t('Vote'), amendement: t('Amendement') };
  const target = (m) => (m.action === 'amend' ? `#/documents/${m.document}` : m.action.startsWith('treaty-') ? '#/traites' : m.action.startsWith('case-') ? '#/cour' : m.action.startsWith('dilemma-') ? '#/crises' : m.action.startsWith('intel-') ? '#/renseignement' : m.action.startsWith('sanction-') ? '#/sanctions' : '#/alliances');

  return [
    heading,
    eventList(events),
    h('div', { class: 'board' },
      block2(t('Votes et signatures'), data.documents.map((d) => row(`#/${pageOf(d.kind)}/${d.id}`, `${kinds[d.kind]} : ${d.title}`,
        [d.voted ? h('span', { class: 'meta' }, t('vous avez voté, en attente des autres')) : h('span', { class: 'tag' }, t('à voter')), countdown(d)]))),
      block2(t('Approbations'), [...data.motions.map((m) => row(target(m), m.action === 'amend' ? t('Un amendement à approuver') : m.action.startsWith('treaty-') ? t('Une décision sur un traité à approuver') : m.action.startsWith('case-') ? t('Une démarche devant la Cour à approuver') : m.action.startsWith('dilemma-') ? t('Un choix de crise à approuver') : m.action.startsWith('intel-') ? t('Une opération de renseignement à approuver') : m.action.startsWith('sanction-') ? t('Une demande de sanction à approuver') : t('Une décision d’alliance à approuver'))),
        ...data.positions.map((x) => row('#/actualite', t('Position à approuver : {t}', { t: x.title })))]),
      block2(t('Messages non lus'), [data.team > 0 && row('#/messages/equipe', t('Ma délégation (interne)'), h('span', { class: 'tag' }, String(data.team))), ...data.messages.map((m) => row(`#/messages/${m.fromId}`, `${flag(delegationById(m.fromId))} ${m.name}`, h('span', { class: 'tag' }, String(m.count))))].filter(Boolean)),
      block2(t('Demandes de sanction à trancher'), data.requests ? [row('#/sanctions', t('{n} demande(s) en attente', { n: data.requests }))] : []),
      block2(t('Crises à trancher'), (data.dilemmas || []).map((x) => row('#/crises', x.title))),
      block2(t('Traités à signer'), (data.treaties || []).map((x) => row(`#/traites/${x.id}`, x.title))),
      block2(t('Invitations'), data.invites.map((i) => row('#/alliances', i.name))),
      block2(t('Dossiers sans position'), data.dossiers.map((n) => row('#/actualite', n.title)))),
  ];
}

// ---- Logs et statistiques (Bureau disposant de tous les droits) ----
async function logsView() {
  const heading = title(t('Logs et statistiques'), t('L’activité de la simulation, réservée au Bureau.'));
  const data = await api('stats').catch(() => null);
  if (!data) return [heading, empty(t('Cette page est réservée au Bureau disposant de tous les droits.'))];
  const top = Math.max(1, ...data.days.map((d) => d.count));
  const table = (heads, rows2) => h('div', { class: 'table-scroll' }, h('table', { class: 'data' },
    h('thead', {}, h('tr', {}, heads.map((x) => h('th', {}, x)))), h('tbody', {}, rows2.map((r) => h('tr', {}, r.map((x) => h('td', {}, x)))))));
  const names = { delegations: t('Délégations'), members: t('Membres inscrits'), texts: t('Textes et votes'), positions: t('Positions adoptées'), messages: t('Messages'), speeches: t('Interventions'), resources: t('Ressources') };
  const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(LANG, { day: 'numeric', month: 'short' });

  return [
    heading,
    h('div', { class: 'figures' }, Object.entries(names).map(([key, label]) => h('div', { class: 'card' }, h('strong', {}, String(data.totals[key])), h('span', { class: 'meta' }, label)))),
    h('section', { class: 'card' }, h('h2', {}, t('Activité des 14 derniers jours')), h('div', { class: 'bars' }, data.days.map((d) => {
      const bar = h('span', { class: 'bar' });
      bar.style.setProperty('height', `${Math.round((d.count / top) * 90)}px`);
      return h('div', { title: `${day(d.day)} : ${d.count}` }, h('span', { class: 'meta' }, String(d.count)), bar, h('span', { class: 'meta' }, day(d.day)));
    }))),
    h('section', { class: 'card' }, h('h2', {}, t('Par délégation')), table(
      [t('Délégation'), t('Membres'), t('Décisions'), t('Positions'), t('Messages'), t('Interventions')],
      data.delegations.map((d) => [d.name, d.members, d.decisions, d.positions, d.messages, d.speeches].map(String)))),
    h('section', { class: 'card' }, h('h2', {}, t('Logs d’activité')),
      h('p', { class: 'meta' }, t('Les 300 derniers faits, conservés un an. Ni le contenu des messages, ni les votes individuels, ni les alliances cachées n’y figurent.')),
      data.logs.length ? table([t('Date'), t('Membre'), t('Délégation'), t('Action'), t('Détail')],
        data.logs.map((l) => [new Date(l.at).toLocaleString(LANG, { dateStyle: 'short', timeStyle: 'short' }), l.name || '—', l.delegation || '—', t(l.action), l.detail || '']))
        : h('p', {}, t('Rien pour le moment.'))),
  ];
}

// ---- Pages légales : même mise en page que les mentions d'escld.eu (titres, paragraphes, listes à puces) ----
// Un texte est un paragraphe ; un tableau est une liste, dont chaque ligne est « [mot en gras, suite] ».
const LEGAL = {
  fr: {
    mentions: ['Mentions légales', [
      ['Éditeur du site', 'Ce site est édité par l’European Student Council for Law and Diplomacy (ESCLD), association régie par la loi du 1er juillet 1901 et le décret du 16 août 1901.',
        [['Siège social : ', 'Le 1901 – Maison des associations,\n8 rue Germaine Tillion\n14000 Caen, France\n(Nous ne recevons pas de courrier postal.)'], ['Numéro RNA : ', 'W142019092'],
          ['Président et directeur de la publication : ', 'Alvin Nowakowski (contact@anowakowski.eu)'], ['Contact : ', 'contact@escld.eu']]],
      ['Hébergement', 'Le site est hébergé par GitHub, Inc. (GitHub Pages),\n88 Colin P. Kelly Jr. Street\nSan Francisco, CA 94107, États-Unis\nsupport.github.com/contact',
        'Les comptes et la base de données sont fournis par Supabase, Inc. Le nom de domaine escld.eu et la messagerie de l’association sont fournis par OVH SAS, 2 rue Kellermann, 59100 Roubaix, France, +33 9 72 10 10 07.'],
      ['La simulation', 'Le Consilium est une simulation étudiante. Les positions, votes et déclarations publiés n’engagent aucun État ni aucune institution. Le fil d’actualité reprend des titres d’ONU Info, avec un lien vers la source.'],
      ['Propriété intellectuelle', 'Sauf mention contraire, les textes, éléments graphiques, signes distinctifs et contenus créés spécifiquement pour ce site sont destinés à l’usage de l’ESCLD. Toute réutilisation doit respecter les droits applicables. Les marques, logos et contenus de tiers restent la propriété de leurs titulaires respectifs. Le fond de carte provient de Natural Earth (domaine public).'],
    ]],
    confidentialite: ['Confidentialité', [
      ['Responsable du traitement', 'L’ESCLD est responsable du traitement des données personnelles qu’elle reçoit par l’intermédiaire de ce site, conformément au Règlement général sur la protection des données (RGPD) et à la loi Informatique et Libertés.'],
      ['Données traitées', [['Compte. ', 'Adresse e-mail, mot de passe (conservé sous forme chiffrée par Supabase), nom affiché, délégation et rôle.'],
        ['Simulation. ', 'Les textes que vous publiez, vos votes, vos messages et les ressources que vous déposez.']],
        'Ces données servent à faire fonctionner la simulation pour les membres de l’association (exécution de l’adhésion) et à protéger les comptes. Les alertes par e-mail peuvent être coupées à tout moment dans « Ma délégation ». Si vous activez les notifications sur un appareil, son adresse technique de notification est conservée et l’envoi passe par le service du navigateur (Apple, Google, Mozilla ou Microsoft).'],
      ['Qui voit quoi', [['Public. ', 'Les noms des délégations et leurs pays, les positions adoptées, les alliances que les délégations choisissent d’afficher, les titres et résultats chiffrés du journal.'],
        ['Membres connectés. ', 'Les documents, signatures, votes et débats.'], ['Votre délégation. ', 'Elle seule lit ses votes internes, ses notes et sa discussion interne ; les messages sont lus par les deux délégations concernées.'],
        ['Bureau et technique. ', 'Le Bureau gère les accès ; les administrateurs techniques de la base peuvent accéder aux données pour la maintenance.']]],
      ['Prestataires', 'GitHub (hébergement et envoi des alertes), Supabase (comptes et données), OVH (messagerie). Certains sont établis hors de l’Union européenne. Les données ne sont jamais vendues ni utilisées à des fins publicitaires.'],
      ['Durée de conservation', 'Tant que votre compte existe. Vous pouvez le supprimer dans « Ma délégation » : les textes déjà publiés restent sans votre nom. Les alertes envoyées sont effacées après 30 jours, les logs d’activité (qui a fait quoi, lus par le Bureau) après un an. À la fin d’une saison, les résultats sont archivés (avec les noms des membres) et le reste de la simulation est effacé.'],
      ['Vos droits', 'Vous disposez d’un droit d’accès, de rectification, d’effacement, d’opposition, de limitation et de portabilité. Pour l’exercer, écrivez à contact@escld.eu. Vous pouvez aussi introduire une réclamation auprès de la CNIL (cnil.fr).'],
      ['Cookies et mesure d’audience', 'Ce site n’utilise aucun cookie publicitaire ni outil de mesure d’audience. Le navigateur garde seulement votre session, la langue et le mode jour ou nuit.'],
    ]],
  },
  en: {
    mentions: ['Legal notice', [
      ['Publisher', 'This site is published by the European Student Council for Law and Diplomacy (ESCLD), a French non-profit association (law of 1 July 1901 and decree of 16 August 1901).',
        [['Registered office: ', 'Le 1901 – Maison des associations,\n8 rue Germaine Tillion\n14000 Caen, France\n(We do not receive postal mail.)'], ['RNA number: ', 'W142019092'],
          ['President and publication director: ', 'Alvin Nowakowski (contact@anowakowski.eu)'], ['Contact: ', 'contact@escld.eu']]],
      ['Hosting', 'The site is hosted by GitHub, Inc. (GitHub Pages),\n88 Colin P. Kelly Jr. Street\nSan Francisco, CA 94107, USA\nsupport.github.com/contact',
        'Accounts and database are provided by Supabase, Inc. The escld.eu domain name and the association’s email are provided by OVH SAS, 2 rue Kellermann, 59100 Roubaix, France, +33 9 72 10 10 07.'],
      ['The simulation', 'Consilium is a student simulation. Published positions, votes and statements bind no State and no institution. The news wire reuses UN News headlines, with a link to the source.'],
      ['Intellectual property', 'Unless stated otherwise, the texts, graphics, distinctive signs and content created for this site are for ESCLD use. Any reuse must respect applicable rights. Third-party marks, logos and content remain the property of their owners. The base map comes from Natural Earth (public domain).'],
    ]],
    confidentialite: ['Privacy', [
      ['Controller', 'ESCLD is the controller of the personal data it receives through this site, under the General Data Protection Regulation (GDPR) and French data protection law.'],
      ['Data processed', [['Account. ', 'Email address, password (stored hashed by Supabase), display name, delegation and role.'],
        ['Simulation. ', 'The texts you publish, your votes, your messages and the resources you upload.']],
        'This data is used to run the simulation for members of the association (performance of membership) and to protect accounts. Email alerts can be switched off at any time under “My delegation”. If you turn on notifications on a device, its technical notification address is stored and delivery goes through the browser’s service (Apple, Google, Mozilla or Microsoft).'],
      ['Who sees what', [['Public. ', 'Delegation names and countries, adopted positions, alliances that delegations choose to show, titles and vote counts in the journal.'],
        ['Signed-in members. ', 'Documents, signatures, votes and debates.'], ['Your delegation. ', 'It alone reads its internal votes, notes and internal discussion; messages are read by the two delegations concerned.'],
        ['Board and technical staff. ', 'The Board manages access; technical administrators of the database may access data for maintenance.']]],
      ['Providers', 'GitHub (hosting and sending of alerts), Supabase (accounts and data), OVH (email). Some are established outside the European Union. Data is never sold or used for advertising.'],
      ['Retention', 'As long as your account exists. You can delete it under “My delegation”: texts already published remain without your name. Sent alerts are erased after 30 days, the activity log (who did what, read by the Board) after one year. At the end of a season, results are archived (with member names) and the rest of the simulation is erased.'],
      ['Your rights', 'You have rights of access, rectification, erasure, objection, restriction and portability. To exercise them, write to contact@escld.eu. You may also lodge a complaint with the CNIL (cnil.fr).'],
      ['Cookies and analytics', 'This site uses no advertising cookies and no analytics. The browser only keeps your session, language and day or night mode.'],
    ]],
  },
};

// Les adresses e-mail et les sites cités deviennent des liens.
const linked = (text) => text.split(/(contact@[a-z.]+\.eu|support\.github\.com\/contact|cnil\.fr)/).map((part, i) => {
  if (i % 2 === 0) return part;
  return h('a', part.includes('@') ? { href: `mailto:${part}` } : { href: `https://${part}`, target: '_blank', rel: 'noopener noreferrer' }, part);
});
const legalBlock = (block) => (Array.isArray(block)
  ? h('ul', {}, block.map(([strong, rest]) => h('li', {}, h('strong', {}, strong), h('span', { class: 'text' }, linked(rest)))))
  : h('p', { class: 'text' }, linked(block)));
const legalPage = (key) => () => {
  const [name, sections] = LEGAL[LANG === 'en' ? 'en' : 'fr'][key];
  return [
    h('section', { class: 'page-hero' }, h('div', { class: 'page-hero-inner' },
      h('div', { class: 'breadcrumb' }, h('a', { href: '#/' }, t('Accueil')), ` \u00a0 / \u00a0 ${name}`), h('h1', {}, name))),
    h('section', { class: 'section' }, h('div', { class: 'section-inner legal-copy' },
      // Des boutons plutôt que des liens « #… » : l'adresse sert déjà à choisir la page.
      key === 'aide' && h('nav', { class: 'card toc', 'aria-label': t('Sommaire') }, h('strong', {}, t('Sommaire')), h('ol', {}, sections.map(([head2], i) =>
        h('li', {}, h('button', { type: 'button', class: 'link', onclick: () => document.getElementById(`part-${i}`).scrollIntoView({ behavior: 'smooth' }) }, head2))))),
      sections.flatMap(([head2, ...blocks], i) => [h('h2', { id: `part-${i}` }, head2), ...blocks.map(legalBlock)]))),
  ];
};
