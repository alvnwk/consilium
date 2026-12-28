// Cour de justice, sanctions, indicateurs, fiches pays et application sur téléphone.

// ---- Sanctions ----
const SANCTIONS = { embargo: t('Embargo'), suspension: t('Suspension du droit de vote') };
function sanctionList(sanctions) {
  return sanctions.length > 0 && h('div', { class: 'card crisis' }, h('span', { class: 'crisis-label' }, t('Sanctions en cours')), h('ul', { class: 'votes' }, sanctions.map((s) => h('li', {},
    h('a', { href: s.documentId > 0 ? `#/votes/${s.documentId}` : '#/sanctions' }, `${flag(delegationById(s.delegationId))} ${s.name} : ${SANCTIONS[s.type]}`), ` · ${t('jusqu’au {d}', { d: new Date(s.until).toLocaleDateString(LANG) })}`,
    can('votes') && bureauAction(t('Lever'), async () => { if (confirm(t('Lever cette sanction ?'))) { await api(`sanctions/${s.documentId}`, {}); await render(); } }, 'link')))));
}

function sanctionForm() {
  return me.delegations.length > 1 && h('details', { class: 'card' }, h('summary', {}, t('Proposer une sanction')),
    h('p', { class: 'meta' }, t('Ouvre un vote à la majorité qualifiée (deux tiers), sans la délégation visée. Un embargo lui interdit tout nouveau traité ; une suspension l’empêche de voter.')),
    withExample(form(t('Mettre aux voix'), [
      field(t('Délégation visée'), select('target', me.delegations.map((d) => [d.id, d.name]))),
      field(t('Sanction'), select('type', Object.entries(SANCTIONS))),
      field(t('Durée en jours'), input('days', { type: 'number', required: true, min: 1, max: 365, value: 14 })),
      field(t('Motif'), area('reason', { required: true, maxlength: 4000 })),
      deadlineInput(),
    ], async (data) => {
      const { id } = await api('sanctions', { ...Object.fromEntries(data), deadline: instant(data.get('deadline')) });
      location.hash = `#/votes/${id}`;
    }), { type: Object.keys(SANCTIONS)[0], days: 14, reason: t('Non-respect répété d’un traité en vigueur malgré les demandes des autres Parties.') }));
}

// Les délégations demandent, le Bureau décide.
const REQUEST_STATUS = { attente: t('En attente du Bureau'), acceptee: t('Sanction prononcée'), refusee: t('Demande rejetée') };

function requestForm() {
  const others = me.delegations.filter((d) => d.id !== me.user.delegationId);
  return others.length > 0 && h('details', { class: 'card' }, h('summary', {}, t('Demander une sanction')),
    h('p', { class: 'meta' }, t('Deux membres de votre délégation doivent être d’accord. La demande arrive au Bureau, qui décide.')),
    withExample(form(t('Envoyer au Bureau'), [
      field(t('Délégation visée'), select('target', others.map((d) => [d.id, d.name]))),
      field(t('Sanction'), select('type', Object.entries(SANCTIONS))),
      field(t('Durée demandée en jours'), input('days', { type: 'number', required: true, min: 1, max: 365, value: 14 })),
      field(t('Motif'), area('reason', { required: true, maxlength: 4000 })),
    ], async (data) => { await decide('sanction-requests', Object.fromEntries(data)); await render(); }),
    { type: Object.keys(SANCTIONS)[0], days: 14, reason: t('Non-respect répété d’un traité en vigueur malgré les demandes des autres Parties.') }));
}

function requestDecision(q) {
  const days = input('days', { type: 'number', required: true, min: 1, max: 365, value: q.days });
  return form(t('Rendre la décision'), [
    h('p', {}, reserved()),
    field(t('Décision'), select('accept', [['1', t('Prononcer la sanction')], ['0', t('Rejeter la demande')]])),
    field(t('Durée en jours'), days),
    field(t('Motifs'), area('ruling', { required: true, maxlength: 4000 })),
  ], async (data) => {
    if (!confirm(t('Rendre cette décision ? Elle est définitive.'))) return;
    await api(`sanction-requests/${q.id}`, { accept: data.get('accept') === '1', days: data.get('days'), ruling: data.get('ruling').trim() });
    await render();
  });
}

async function sanctionsView() {
  const heading = title(t('Sanctions'), t('Les délégations demandent, le Bureau décide.'));
  const requests = await api('sanction-requests').catch(() => null);
  if (!requests) return [heading, empty(t('Les demandes de sanction ne sont pas encore disponibles.'))];
  const seat = me.user.delegationId;
  const motions = seat ? (await api('motions')).filter((x) => x.action === 'sanction-request') : [];
  const delegationName = (id) => me.delegations.find((d) => d.id === id)?.name || '';
  return [
    heading,
    motionList(motions, ({ payload }) => t('demander : {s} contre {d}', { s: SANCTIONS[payload.type], d: delegationName(payload.target) })),
    sanctionList(await publicData('public_sanctions')),
    seat && requestForm(),
    h('h2', {}, can('votes') ? t('Demandes reçues') : t('Vos demandes')),
    requests.length ? requests.map((q) => h('article', { class: 'card' },
      h('div', { class: 'row' }, h('h3', {}, `${SANCTIONS[q.type]} : ${q.target}`), h('span', { class: 'tag' }, REQUEST_STATUS[q.status])),
      h('p', { class: 'meta' }, t('Demandée par {d}', { d: q.applicant }), ` · ${t('{n} jour(s)', { n: q.days })} · ${when(q.at)}`),
      h('p', { class: 'text' }, q.reason),
      q.ruling && h('div', {}, h('h4', {}, t('Décision du Bureau')), h('p', { class: 'text' }, q.ruling)),
      q.status === 'attente' && can('votes') && seat !== q.applicantId && seat !== q.targetId && requestDecision(q)))
      : empty(t('Aucune demande de sanction.')),
  ];
}

// ---- Cour de justice ----
const CASE_STATUS = { saisie: t('En cours'), violation: t('Violation constatée'), rejet: t('Plainte rejetée') };

// Le signalement se fait depuis la page du traité en vigueur.
function reportForm(treaty) {
  const others = treaty.parties.filter((p) => p.status === 'signe' && p.delegationId !== me.user.delegationId);
  return others.length > 0 && h('details', { class: 'card' }, h('summary', {}, t('Signaler une violation au Bureau')),
    h('p', { class: 'meta' }, t('Deux membres de votre délégation doivent être d’accord. Le Bureau lira le traité, même secret, et statuera.')),
    withExample(form(t('Saisir le Bureau'), [
      field(t('Délégation mise en cause'), select('accused', others.map((p) => [p.delegationId, p.name]))),
      field(t('Faits reprochés'), area('facts', { required: true, maxlength: 4000, rows: 5 })),
    ], async (data) => {
      await decide('cases', { treaty: treaty.id, accused: Number(data.get('accused')), facts: data.get('facts').trim() });
      await render();
    }), { facts: t('L’article 3 du traité prévoit des échanges chaque semestre. La Partie mise en cause les a suspendus sans préavis ni explication.') }));
}

async function courtView() {
  const heading = title(t('Cour de justice'), t('Les violations de traités signalées au Bureau, et ses décisions.'));
  const cases = await api('cases').catch(() => null);
  if (!cases) return [heading, empty(t('La Cour n’est pas encore disponible.'))];
  const seat = me.user.delegationId;
  const motions = seat ? (await api('motions')).filter((m) => m.action.startsWith('case-')) : [];
  const describe = ({ action: kind }) => (kind === 'case-report' ? t('signaler une violation de traité') : t('déposer cette défense'));
  const part = (label, text) => text && [h('h4', {}, label), h('p', { class: 'text' }, text)];

  return [
    heading,
    motionList(motions, describe),
    h('p', { class: 'notice' }, t('Pour saisir le Bureau, ouvrez un traité en vigueur puis « Signaler une violation ».')),
    cases.length ? cases.map((c) => {
      const defence = area('text', { required: true, maxlength: 4000 });
      const ruling = area('ruling', { required: true, maxlength: 4000 });
      return h('article', { class: 'card' }, h('div', { class: 'row' }, h('h3', {}, `${c.plaintiff} / ${c.accused}`), h('span', { class: 'tag' }, CASE_STATUS[c.status])),
        h('p', { class: 'meta' }, c.treaty.title, ` · ${when(c.at)}`),
        h('details', {}, h('summary', {}, t('Lire le traité')), treatyDocument(c.treaty)),
        part(t('Faits reprochés'), c.facts), part(t('Défense'), c.defence), part(t('Décision du Bureau'), c.ruling),
        c.status === 'saisie' && seat === c.accusedId && !c.defence && form(t('Déposer la défense'), [field(t('Défense'), defence)],
          async () => { await decide(`cases/${c.id}/defend`, { text: defence.value.trim() }); await render(); }),
        c.status === 'saisie' && can('votes') && seat !== c.accusedId && seat !== c.plaintiffId && form(t('Rendre la décision'), [
          h('p', {}, reserved()),
          field(t('Décision'), select('violation', [['1', t('Violation constatée')], ['0', t('Plainte rejetée')]])), field(t('Motifs'), ruling),
        ], async (data) => {
          if (!confirm(t('Rendre cette décision ? Elle est définitive.'))) return;
          await api(`cases/${c.id}/rule`, { violation: data.get('violation') === '1', ruling: ruling.value.trim() });
          await render();
        }));
    }) : empty(t('Aucune affaire.')),
  ];
}

// ---- Crises à choix ----
const effects = (o) => Object.entries(INDICATORS).filter(([k]) => o[k]).map(([k, label]) => `${label} ${o[k] > 0 ? '+' : ''}${o[k]}`).join(' · ') || t('Sans effet');

function dilemmaForm() {
  const option = (i) => h('fieldset', {}, h('legend', {}, t('Réponse {n}', { n: i })),
    field(t('Ce que fait la délégation'), input(`label${i}`, { maxlength: 200, required: i < 3 })),
    Object.entries(INDICATORS).map(([k, label]) => field(t('{i} (de -20 à +20)', { i: label }), input(`${k}${i}`, { type: 'number', min: -20, max: 20, value: 0 }))));
  return h('details', { class: 'card' }, h('summary', {}, t('Lancer une crise à choix')), withExample(form(t('Lancer'), [
    field(t('Titre'), input('title', { required: true, maxlength: 160 })),
    field(t('Situation'), area('body', { required: true, maxlength: 2000 })),
    option(1), option(2), option(3), deadlineInput(),
  ], async (data) => {
    const options = [1, 2, 3].map((i) => ({ label: data.get(`label${i}`).trim(), economie: Number(data.get(`economie${i}`)), reputation: Number(data.get(`reputation${i}`)), stabilite: Number(data.get(`stabilite${i}`)) }));
    await api('dilemmas', { title: data.get('title'), body: data.get('body'), options, deadline: instant(data.get('deadline')) });
    location.hash = '#/crises';
    toast(t('Crise lancée.'));
  }), { title: t('Afflux de réfugiés aux frontières'), body: t('Des milliers de personnes fuyant un conflit voisin se présentent à vos frontières. Que décide votre délégation ?'), label1: t('Les accueillir et financer des centres'), economie1: -10, reputation1: 10, label2: t('Fermer la frontière'), reputation2: -10, stabilite2: 5, label3: t('Demander une répartition entre délégations'), economie3: -5, reputation3: 5, stabilite3: -5 }));
}

async function crisesView() {
  const heading = title(t('Crises'), t('Une situation, plusieurs réponses : chaque choix a ses conséquences.'));
  const list = await api('dilemmas').catch(() => null);
  if (!list) return [heading, empty(t('Les crises à choix ne sont pas encore disponibles.'))];
  const seat = me.user.delegationId;
  const motions = seat ? (await api('motions')).filter((x) => x.action === 'dilemma-choose') : [];
  const label = (x) => list.find((d) => d.id === x.dilemma)?.options[x.option]?.label || '';
  return [
    heading,
    motionList(motions, ({ payload }) => t('choisir « {n} »', { n: label(payload) })),
    list.length ? list.map((d) => h('article', { class: 'card crisis' },
      h('div', { class: 'row' }, h('span', { class: 'crisis-label' }, d.closed ? t('Crise close') : t('À vous de choisir')), countdown(d)),
      h('h3', {}, d.title), h('p', { class: 'text' }, d.body),
      h('ol', { class: 'options' }, d.options.map((o, i) => h('li', { class: d.mine === i ? 'chosen' : '' }, h('strong', {}, o.label),
        o.economie !== undefined && h('div', { class: 'meta' }, effects(o)),
        d.mine === i && h('div', { class: 'meta' }, t('Choix de votre délégation')),
        d.closed && h('div', { class: 'meta' }, d.choices.filter((c) => c.option === i).map((c) => `${flag(delegationById(c.delegationId))} ${c.name}`).join(', ')),
        !d.closed && seat && d.mine == null && action(t('Choisir cette réponse'), async () => { await decide(`dilemmas/${d.id}/choose`, { option: i }); await render(); }, 'ghost')))),
      !d.closed && h('p', { class: 'meta' }, t('Le choix demande deux membres sur trois et il est définitif. Les effets sont révélés à la clôture.')),
      !d.closed && can('dossiers') && bureauAction(t('Clore la crise'), async () => { if (confirm(t('Clore cette crise et révéler les effets ?'))) { await api(`dilemmas/${d.id}/close`, {}); await render(); } }, 'link')))
      : empty(t('Aucune crise à choix pour le moment.')),
  ];
}

// ---- Renseignement ----
async function intelView() {
  const heading = title(t('Renseignement'), t('Trois opérations par saison pour découvrir les traités secrets des autres.'));
  if (!me.user.delegationId) return [heading, empty(t('Le renseignement est réservé aux délégations.'))];
  const data = await api('intel').catch(() => null);
  if (!data) return [heading, empty(t('Le renseignement n’est pas encore disponible.'))];
  const motions = (await api('motions')).filter((x) => x.action === 'intel-spy');
  const others = me.delegations.filter((d) => d.id !== me.user.delegationId);
  const outcome = (o) => `${o.found ? t('Un traité secret a été découvert.') : t('Rien n’a été trouvé.')} ${o.detected ? t('L’opération a été repérée.') : t('Personne ne l’a remarquée.')}`;
  return [
    heading,
    motionList(motions, ({ payload }) => t('espionner {d}', { d: delegationById(payload.target)?.name || '' })),
    h('section', { class: 'card' }, h('h2', {}, t('Opérations restantes : {n}', { n: data.left })),
      h('p', { class: 'meta' }, t('Environ six chances sur dix de trouver un traité secret, s’il y en a un, et quatre sur dix d’être repéré : votre réputation perd alors 5 points.')),
      data.left > 0 && others.length > 0 && form(t('Lancer l’opération'), [field(t('Délégation visée'), select('target', others.map((d) => [d.id, d.name])))], async (f) => {
        const result = await decide('intel', { target: Number(f.get('target')) });
        await render();
        if (!result?.pending) toast(outcome(result));
      })),
    data.caught.length > 0 && h('section', { class: 'card crisis' }, h('h2', {}, t('Espions démasqués')), h('ul', { class: 'votes' }, data.caught.map((c) => h('li', {}, `${flag(delegationById(c.spyId))} ${c.spy}`, h('div', { class: 'meta' }, when(c.at)))))),
    h('h2', {}, t('Vos opérations')),
    data.operations.length ? data.operations.map((o) => h('article', { class: 'card' }, h('h3', {}, `${flag(delegationById(o.targetId))} ${o.target}`), h('p', {}, outcome(o)), h('div', { class: 'meta' }, when(o.at)),
      o.treaty && h('details', {}, h('summary', {}, t('Lire le document intercepté')), treatyDocument(o.treaty))))
      : empty(t('Aucune opération.')),
  ];
}

// ---- Indicateurs ----
function adjustForm(delegations) {
  return h('details', { class: 'card' }, h('summary', {}, t('Ajuster un indicateur')), withExample(form(t('Appliquer'), [
      field(t('Délégation'), select('delegationId', delegations.map((d) => [d.id, d.name]))),
      field(t('Indicateur'), select('indicator', Object.entries(INDICATORS))),
      field(t('Variation (de -50 à +50)'), input('delta', { type: 'number', required: true, min: -50, max: 50 })),
      field(t('Raison (publique)'), input('reason', { required: true, maxlength: 300 })),
    ], async (d) => { await api('adjustments', Object.fromEntries(d)); location.hash = '#/indicateurs'; toast(t('Indicateur ajusté.')); }), { indicator: Object.keys(INDICATORS)[0], delta: 5, reason: t('Aide humanitaire saluée par l’Assemblée.') }));
}

const INDICATORS = { economie: t('Économie'), reputation: t('Réputation'), stabilite: t('Stabilité') };
async function indicatorsView() {
  const heading = title(t('Indicateurs'), t('L’économie, la réputation et la stabilité de chaque pays évoluent selon les décisions.'));
  const data = supa.configured ? await supa.open('public_indicators').catch(() => null) : null;
  if (!data) return [heading, empty(t('Les indicateurs ne sont pas encore disponibles.'))];
  const gauge = (value, label) => {
    const bar = h('span', { class: `gauge ${value < 35 ? 'low' : value > 65 ? 'high' : ''}` });
    bar.style.setProperty('width', `${value}%`);
    return h('div', { class: 'indicator' }, h('span', {}, label), h('span', { class: 'track' }, bar), h('strong', {}, String(value)));
  };
  return [
    heading,
    sanctionList(await publicData('public_sanctions')),
    data.delegations.length ? h('div', { class: 'board' }, data.delegations.map((d) => h('section', { class: 'card' },
      h('h2', {}, `${flag(d)} ${d.name}`), Object.entries(INDICATORS).map(([key, label]) => gauge(d[key], label)))))
      : empty(t('Aucune délégation.')),
    h('details', { class: 'card' }, h('summary', {}, t('Comment sont-ils calculés ?')), h('ul', {},
      h('li', {}, t('Chaque pays part de 50, sur 100. Seuls les faits publics comptent : les traités secrets et les alliances cachées n’y figurent pas.')),
      h('li', {}, t('Économie : +4 par traité public en vigueur, −15 sous embargo.')),
      h('li', {}, t('Réputation : +2 par position adoptée, +3 par traité, −8 par retrait, −15 par violation constatée, −10 par sanction.')),
      h('li', {}, t('Stabilité : +3 par alliance affichée, −5 par violation, −5 par sanction.')),
      h('li', {}, t('Crises à choix : les effets de la réponse choisie, une fois la crise close.')),
      h('li', {}, t('Espionnage repéré : −5 en réputation.')),
      h('li', {}, t('Le Bureau peut ajuster un indicateur, en donnant sa raison.')))),
    data.adjustments.length > 0 && h('section', { class: 'card' }, h('h2', {}, t('Ajustements du Bureau')), h('ul', { class: 'votes' }, data.adjustments.map((a) => h('li', {},
      `${a.name} · ${INDICATORS[a.indicator]} ${a.delta > 0 ? '+' : ''}${a.delta} : ${a.reason}`, h('div', { class: 'meta' }, when(a.at)))))),
  ];
}

// ---- Fiches pays (Archè) ----
function archeLink(iso, label) {
  const slugs = window.FICHES?.[iso];
  return slugs ? h('a', { href: `https://archepedia.eu/${LANG === 'en' ? slugs[1] : `fr/${slugs[0]}`}/`, target: '_blank', rel: 'noopener' }, label) : null;
}

async function countriesView() {
  const heading = title(t('Fiches pays'), t('Préparez votre rôle avec les fiches d’Archè : régime, gouvernement, partis, élections.'));
  const countries = await worldMap();
  const info = supa.configured ? await supa.open('public_map').catch(() => null) : null;
  const delegations = info?.delegations || [];
  const sheet = (d) => {
    const iso = countries.find((c) => c.c === d.country)?.a;
    return h('article', { class: 'card' }, h('h3', {}, `${flag(d)} ${d.name}`), archeLink(iso, t('Lire la fiche Archè')) || h('p', { class: 'meta' }, t('Pas encore de fiche.')));
  };
  const all = countries.filter((c) => window.FICHES?.[c.a]).sort((a, b) => countryName(a).localeCompare(countryName(b), LANG));
  return [
    heading,
    h('h2', {}, t('Les pays représentés')),
    delegations.length ? h('div', { class: 'board' }, delegations.map(sheet)) : empty(t('Aucune délégation.')),
    h('h2', {}, t('Tous les pays')),
    h('ul', { class: 'countries' }, all.map((c) => h('li', {}, archeLink(c.a, countryName(c))))),
  ];
}

// ---- Application sur téléphone ----
const bytes = (base64) => Uint8Array.from(atob(base64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64.length % 4)) % 4)), (c) => c.charCodeAt(0));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

async function notificationPanel() {
  const key = window.CONSILIUM.vapidPublicKey;
  const note = (text) => h('p', { class: 'notice' }, text);
  if (!key) return note(t('Les notifications ne sont pas encore activées par le Bureau.'));
  if (!me?.user) return note(t('Connectez-vous pour activer les notifications sur cet appareil.'));
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return note(t('Ce navigateur ne permet pas encore les notifications. Sur iPhone, installez d’abord Consilium sur l’écran d’accueil, puis ouvrez-le depuis son icône.'));
  const registration = await navigator.serviceWorker.ready;
  const current = await registration.pushManager.getSubscription();
  if (current) {
    return h('div', {}, note(t('Les notifications sont activées sur cet appareil.')), action(t('Désactiver'), async () => {
      await api('push/off', { endpoint: current.endpoint });
      await current.unsubscribe();
      await render();
    }, 'ghost'));
  }
  return action(t('Activer les notifications'), async () => {
    if (await Notification.requestPermission() !== 'granted') { toast(t('Autorisation refusée : changez-la dans les réglages de l’appareil.')); return; }
    const sub = (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })).toJSON();
    await api('push', { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth });
    await render();
  });
}

const INSTALL = {
  fr: [
    ['iPhone et iPad', ['Ouvrez consilium.escld.eu dans Safari.', 'Touchez le bouton Partager (le carré avec une flèche vers le haut).', 'Choisissez « Sur l’écran d’accueil », puis « Ajouter ».', 'Ouvrez Consilium depuis sa nouvelle icône, connectez-vous et revenez sur cette page pour activer les notifications (iOS 16.4 ou plus récent).']],
    ['Android', ['Ouvrez consilium.escld.eu dans Chrome.', 'Touchez le menu ⋮ en haut à droite.', 'Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».', 'Ouvrez Consilium, connectez-vous et activez les notifications ci-dessous.']],
    ['Ordinateur', ['Dans Chrome ou Edge : cliquez sur l’icône d’installation à droite de la barre d’adresse.', 'Dans Safari sur Mac : menu Fichier, puis « Ajouter au Dock ».']],
  ],
  en: [
    ['iPhone and iPad', ['Open consilium.escld.eu in Safari.', 'Tap the Share button (the square with an upward arrow).', 'Choose “Add to Home Screen”, then “Add”.', 'Open Consilium from its new icon, sign in and come back to this page to turn on notifications (iOS 16.4 or later).']],
    ['Android', ['Open consilium.escld.eu in Chrome.', 'Tap the ⋮ menu at the top right.', 'Choose “Install app” or “Add to Home screen”.', 'Open Consilium, sign in and turn on notifications below.']],
    ['Computer', ['In Chrome or Edge: click the install icon at the right of the address bar.', 'In Safari on Mac: File menu, then “Add to Dock”.']],
  ],
};
async function appView() {
  return [
    title(t('Application'), t('Installez Consilium sur votre téléphone et recevez les notifications.')),
    h('div', { class: 'board' }, INSTALL[LANG === 'en' ? 'en' : 'fr'].map(([device, steps]) => h('section', { class: 'card' }, h('h2', {}, device), h('ol', {}, steps.map((s) => h('li', {}, s)))))),
    h('section', { class: 'card' }, h('h2', {}, t('Notifications')),
      h('p', {}, t('Vote ouvert, message reçu, décision à approuver : une notification arrive sur l’appareil, avec parfois un quart d’heure de délai. L’activation se fait appareil par appareil.')),
      await notificationPanel()),
  ];
}
