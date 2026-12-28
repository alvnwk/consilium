// Tout le contenu est inséré comme texte (jamais comme HTML).
const main = document.getElementById('main');
const nav = document.getElementById('nav');
const subnav = document.getElementById('subnav');
const subnavInner = document.getElementById('subnav-inner');
const membernav = document.getElementById('membernav');
const membernavInner = document.getElementById('membernav-inner');
const toggle = document.querySelector('.menu-toggle');
let me = null;
let poll = null;
let recovering = false;

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = tError(message);
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 4000);
}

const when = (at) => new Date(at).toLocaleString(LANG === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ROLES = { bureau: t('Bureau'), 'porte-parole': t('Conseiller politique'), emissaire: t('Conseiller diplomatique'), juriste: t('Conseiller juridique') };
const SEATS = [
  ['porte-parole', t('Conseiller politique'), t('Porte la voix de la délégation dans les débats et formule les déclarations.')],
  ['emissaire', t('Conseiller diplomatique'), t('Tient le lien avec les autres délégations : contacts, alliances, compromis.')],
  ['juriste', t('Conseiller juridique'), t('Étudie les textes soumis à la signature et vérifie leur solidité en droit.')],
];
const POSITIONS = { salue: t('Salue'), deplore: t('Déplore'), condamne: t('Condamne'), inquiete: t('S’inquiète de'), 'prend-acte': t('Prend acte de') };
const seatOptions = () => SEATS.map(([v, label]) => [v, label]);
const seatName = (role) => SEATS.find(([v]) => v === role)[1];
const STANCES = { pour: t('Pour'), contre: t('Contre'), neutre: t('Neutre'), presidence: t('Présidence') };
const DECISIONS = { signe: t('Signé'), refuse: t('Refusé'), attente: t('En attente') };
const CHOICES = { signe: t('Pour'), refuse: t('Contre'), abstention: t('Abstention'), attente: t('En attente') };
const decisions = (kind) => (kind === 'vote' || kind === 'amendement' ? CHOICES : DECISIONS);
const RULES = { simple: t('Majorité simple'), qualifiee: t('Majorité qualifiée (deux tiers)'), unanimite: t('Unanimité') };
const pageOf = (kind) => (kind === 'vote' ? 'votes' : 'documents');

// Drapeau d'une délégation (emoji tiré du code de son pays) ; drapeau blanc si elle n'est pas sur la carte.
const isoCode = (delegation) => world?.find((c) => c.c === delegation?.country)?.a;
function flag(delegation) {
  const code = isoCode(delegation);
  return code ? String.fromCodePoint(...[...code].map((letter) => 127397 + letter.charCodeAt(0))) : '🏳️';
}
// Chaque siège n'a qu'un titulaire : la personnalisation du Bureau se retrouve par délégation et rôle.
const styleOf = (role, delegation) => me?.styles?.find((s) => s.role === role && s.delegationId === delegation?.id);
const badge = (role, delegation) => (role === 'bureau' ? '🏛️' : styleOf(role, delegation)?.emoji || flag(delegation));
// Le rôle porte la couleur du pays, sauf choix du Bureau. Passée par style.setProperty, que la politique de sécurité autorise.
function roleName(role, delegation) {
  const style = styleOf(role, delegation);
  const node = h('span', { class: `role ${role === 'bureau' ? 'bureau' : ''}` }, style?.title || ROLES[role]);
  const color = role !== 'bureau' && (style?.color || COUNTRY_COLORS[isoCode(delegation)]);
  if (color) node.style.setProperty('--country', color);
  return node;
}
const delegationById = (id) => me?.delegations?.find((d) => d.id === id);
const delegationByName = (name) => me?.delegations?.find((d) => d.name === name);
// Chaque membre : drapeau de sa délégation, rôle dans la couleur du pays, puis son nom.
const who = (name, role, delegation) => h('span', { class: 'who' },
  h('span', { class: 'flag', title: delegation?.name || null }, badge(role, delegation)),
  role && roleName(role, delegation), h('strong', {}, name));
const isBureau = () => Boolean(me?.user && (me.user.bureau ?? me.user.role === 'bureau'));
// Droits du Bureau : liste vide (null) = tous.
const can = (permission) => isBureau() && (!me.user.permissions || me.user.permissions.includes(permission));
const isPresident = () => isBureau() && !me.user.permissions;
const PERMISSIONS = { delegations: t('Créer et supprimer des délégations'), acces: t('Gérer les accès des membres'), dossiers: t('Ouvrir et clore les dossiers d’actualité'),
  votes: t('Ouvrir et clore les votes et documents'), debats: t('Ouvrir et présider les débats'), ressources: t('Publier et retirer des ressources') };
const myDelegation = () => me.delegations.find((d) => d.id === me.user.delegationId);

const field = (label, input) => h('label', {}, h('span', {}, label), input);
const input = (name, props = {}) => h('input', { name, ...props });
const area = (name, props = {}) => h('textarea', { name, rows: 4, ...props });
const select = (name, options, value) => h('select', { name }, options.map(([v, label]) => h('option', { value: v, selected: String(v) === String(value) }, label)));
const empty = (message) => h('p', { class: 'empty' }, message);
const title = (text, sub) => h('section', { class: 'page-hero' }, h('div', { class: 'page-hero-inner' },
  h('div', { class: 'breadcrumb' }, h('a', { href: '#/' }, 'Consilium'), ` / ${text}`), h('h1', {}, text), sub && h('p', {}, sub)));

function form(button, fields, submit) {
  const send = h('button', { type: 'submit' }, button);
  const node = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      send.disabled = true;
      try { await submit(new FormData(node), node); } catch (error) { toast(error.message); }
      send.disabled = false;
    },
  }, fields, send);
  return node;
}

const action = (label, run, cls = '') => h('button', { type: 'button', class: cls, onclick: async () => { try { await run(); } catch (error) { toast(error.message); } } }, label);

// Ce que seul le Bureau peut faire est signalé sur le bouton, et annoncé aux autres en tête de page.
const reserved = () => h('span', { class: 'tag reserved' }, t('Réservé au Bureau'));
const bureauAction = (...args) => h('span', { class: 'bureau-action' }, action(...args), reserved());
const BUREAU_NOTES = {
  actualite: t('Seul le Bureau ouvre les dossiers et déclenche les événements de crise. Votre délégation y réagit.'),
  documents: t('Seul le Bureau soumet un document à signer et clôt la signature.'),
  votes: t('Seul le Bureau ouvre et clôt les votes. Pour demander une sanction, passez par la page Sanctions.'),
  debats: t('Seul le Bureau ouvre et clôt les débats. Votre délégation y prend la parole.'),
  crises: t('Seul le Bureau lance et clôt les crises. Votre délégation choisit sa réponse.'),
  indicateurs: t('Seul le Bureau peut ajuster un indicateur à la main.'),
  sanctions: t('Seul le Bureau prononce ou lève une sanction. Votre délégation peut en demander une.'),
  cour: t('Seul le Bureau rend les décisions de la Cour. Votre délégation la saisit depuis la page d’un traité en vigueur.'),
};

// Un exemple à lire, et à reprendre d'un clic, au-dessus de chaque formulaire qui lance quelque chose.
function withExample(node, values) {
  const lines = Object.entries(values).map(([name, value]) => {
    const control = node.elements[name];
    const group = control.closest('fieldset')?.querySelector('legend').textContent;
    const label = control.closest('label').querySelector('span').textContent;
    const shown = control.tagName === 'SELECT' ? [...control.options].find((o) => o.value === String(value))?.textContent : value;
    return h('p', { class: 'text' }, h('strong', {}, `${group ? `${group}, ` : ''}${label} : `), String(shown));
  });
  return [h('details', { class: 'example' }, h('summary', {}, t('Voir un exemple')), lines, action(t('Reprendre cet exemple'), () => {
    for (const [name, value] of Object.entries(values)) node.elements[name].value = value;
  }, 'ghost')), node];
}

// ---- Connexion, inscription, mot de passe ----
const PASSWORD = { type: 'password', required: true, minlength: 10, autocomplete: 'new-password' };

async function join(data) {
  const result = await supa.rpc('join', { p_name: data.get('name'), p_code: data.get('code') });
  if (result.error) throw new Error(result.error);
}

function authView() {
  let mode = 'login';
  const box = h('section', { class: 'auth card' });
  const go = (next) => { mode = next; draw(); };
  const link = (label, next) => h('button', { type: 'button', class: 'link', onclick: () => go(next) }, label);
  const email = () => field(t('Adresse e-mail'), input('email', { type: 'email', required: true, autocomplete: 'email' }));
  const draw = () => {
    if (mode === 'login') {
      box.replaceChildren(h('h2', {}, t('Se connecter')),
        form(t('Se connecter'), [email(), field(t('Mot de passe'), input('password', { type: 'password', required: true, autocomplete: 'current-password' }))], async (data) => {
          await supa.signIn(data.get('email'), data.get('password'));
          location.hash = '#/delegation';
          await start();
        }),
        h('p', { class: 'row' }, link(t('Créer un compte'), 'register'), link(t('Mot de passe oublié'), 'forgot')));
    } else if (mode === 'register') {
      box.replaceChildren(h('h2', {}, t('Créer mon compte')),
        form(t('Créer le compte'), [h('p', { class: 'meta' }, t('Utilisez l’adresse que vous avez donnée au Bureau.')), email(), field(t('Mot de passe (10 caractères au moins)'), input('password', PASSWORD))], async (data) => {
          if (!await supa.signUp(data.get('email'), data.get('password'))) {
            toast(t('Confirmez votre adresse depuis l’e-mail reçu, puis connectez-vous.'));
            return go('login');
          }
          await start(); // le nom et le code sont demandés à l'écran suivant
        }),
        link(t('J’ai déjà un compte'), 'login'));
    } else {
      box.replaceChildren(h('h2', {}, t('Mot de passe oublié')),
        form(t('Recevoir un lien'), [email()], async (data) => {
          await supa.recover(data.get('email'));
          toast(t('Si un compte existe à cette adresse, un lien vient d’être envoyé.'));
        }),
        link(t('Retour'), 'login'));
    }
  };
  draw();
  return box;
}

// Compte créé mais pas encore rattaché à une délégation.
function joinView() {
  return h('section', { class: 'auth card' },
    form(t('Rejoindre'), [
      field(t('Nom affiché'), input('name', { required: true, maxlength: 60, autocomplete: 'name' })),
      h('details', {}, h('summary', {}, t('Je suis membre du Bureau')), field(t('Code du Bureau'), input('code', { autocomplete: 'off' }))),
    ], async (data) => { await join(data); location.hash = '#/delegation'; await start(); }),
    h('p', { class: 'row' }, action(t('Se déconnecter'), leave, 'link'), action(t('Supprimer mon compte'), removeAccount, 'link')));
}

function passwordView() {
  return h('section', { class: 'auth card' },
    form(t('Enregistrer'), [field(t('Mot de passe (10 caractères au moins)'), input('password', PASSWORD))], async (data) => {
      await supa.newPassword(data.get('password'));
      recovering = false;
      toast(t('Mot de passe enregistré.'));
      await start();
    }));
}

async function leave() {
  await supa.signOut();
  me = null;
  location.hash = '#/';
  await render();
}

async function removeAccount() {
  if (!confirm(t('Supprimer définitivement votre compte ? Vos textes déjà publiés restent, sans votre nom.'))) return;
  await supa.rpc('delete_account');
  supa.forget();
  me = null;
  location.hash = '#/';
  await render();
  toast(t('Compte supprimé.'));
}

async function download(resource) {
  const file = await api(`resources/${resource.id}/file`);
  const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Accueil (public) ----
// Mêmes blocs que la page d'accueil d'escld.eu : intro bleue, puis « block » avec titre et lien.
const block = (cls, ...children) => h('section', { class: `block ${cls}` }, h('div', { class: 'block-inner' }, children));
const head = (text, href, link) => h('div', { class: 'block-head' }, h('h2', {}, text), href && h('a', { class: 'text-link', href }, link));
const facts = (rows) => h('dl', { class: 'key-facts' }, rows.map(([name, value]) => h('div', {}, h('dt', {}, name), h('dd', {}, value))));
const rows = (items) => h('ul', { class: 'council-list' }, items.map(([href, name, text]) => h('li', {}, h('a', { href }, h('strong', {}, name), h('span', {}, text)))));

async function welcomeView() {
  const dossiers = supa.configured ? await supa.open('public_news').catch(() => []) : [];
  const latest = dossiers[0];
  const crisis = (await publicData('public_events')).find((e) => !e.closed);
  const space = me?.user ? '#/delegation' : '#/connexion';
  return [
    h('section', { class: 'intro' }, h('div', { class: 'intro-inner' },
      h('div', {}, h('h1', {}, t('Consilium, la simulation diplomatique de l’ESCLD')),
        h('p', {}, t('Les membres de l’association représentent des délégations et réagissent à l’actualité internationale, comme dans une instance européenne : on débat, on négocie, on signe ou on refuse.')),
        h('p', { class: 'intro-motto' }, t('Du droit naissent les voix qui rapprochent les nations.')),
        h('div', { class: 'hero-actions' }, h('a', { class: 'button', href: '#/actualite' }, t('Suivre l’actualité')),
          h('a', { class: 'button button-outline', href: space }, me?.user ? t('Ma délégation') : t('Se connecter'))),
        h('p', { class: 'join-note' }, t('Vous devez avoir adhéré à l’association pour participer.'), ' ',
          h('a', { href: LANG === 'en' ? 'https://escld.eu/join/' : 'https://escld.eu/fr/join/' }, t('Adhérer')))),
      h('img', { src: 'logo-escld.svg', alt: t('Emblème de l’ESCLD'), width: 270, height: 270 }))),
    crisis && block('crisis-band', head(t('Événement de crise'), '#/actualite', t('Voir')), h('h3', {}, crisis.title), h('p', {}, crisis.body), countdown(crisis)),
    block('', head(t('Actualités'), '#/actualite', t('Toute l’actualité')), h('div', { class: 'news-grid' },
      h('article', { class: 'news-pub' },
        h('div', { class: 'news-meta' }, latest ? t('Dernier dossier ouvert') : t('Dossiers')),
        h('h3', {}, latest ? h('a', { href: '#/actualite' }, latest.title) : t('Aucun dossier ouvert pour le moment')),
        h('p', {}, latest ? latest.summary : t('Les événements soumis aux délégations seront annoncés ici.')),
        latest && h('p', { class: 'news-info' }, t('{n} position(s) adoptée(s)', { n: latest.positions.length }))),
      h('aside', { class: 'news-events' }, h('h3', {}, t('En temps réel')),
        h('p', {}, t('La simulation ne repose pas sur des scénarios inventés : le fil de l’actualité internationale est relevé toutes les heures.'))))),
    block('block-tint', h('div', { class: 'about-grid' },
      h('div', {}, h('h2', {}, t('Le projet')),
        h('p', {}, t('Le Bureau ouvre un dossier sur un événement international. Chaque délégation délibère, échange avec les autres, puis se prononce.')),
        h('p', {}, t('Face à une attaque des États-Unis sur Cuba, par exemple, une délégation peut publier une déclaration qui la déplore.')),
        h('a', { class: 'text-link', href: space }, t('Espace des délégations'))),
      facts([[t('Membres par délégation'), '3'], [t('Rôles'), t('À égalité')], [t('Pour engager la délégation'), t('2 voix sur 3')], [t('Actualité relevée'), t('Chaque heure')]]))),
    block('', head(t('Trois membres, à parts égales')),
      h('p', {}, t('Aucun ne dirige les autres : les rôles se distinguent par leur mission, pas par leur pouvoir.')),
      rows(SEATS.map(([, name, mission]) => [space, name, mission]))),
  ];
}

// ---- Actualité (publique ; les membres y prennent position) ----
async function newsView() {
  const member = Boolean(me?.user?.delegationId);
  const bureau = can('dossiers');
  const events = await publicData('public_events');
  const [dossiers, drafts, wire] = await Promise.all([
    supa.configured ? supa.open('public_news') : [],
    member ? api('drafts') : [],
    fetch('actualites.json', { cache: 'no-cache' }).then((res) => res.json()).catch(() => ({ items: [] })),
  ]);
  const openDossier = async (data) => { await api('news', data); await render(); toast(t('Dossier ouvert.')); };

  const positionPanel = (n) => {
    if (!member || n.closed || n.positions.some((p) => p.delegation === myDelegation().name)) return null;
    const draft = drafts.find((d) => d.newsId === n.id);
    const text = area('body', { required: true, maxlength: 1500, rows: 3 });
    if (draft) text.value = draft.body;
    return h('div', { class: 'draft' },
      draft && h('div', {}, h('p', { class: 'meta' }, who(draft.author, draft.role, myDelegation()), ` ${t('propose, en attente d’un deuxième accord')}`),
        h('p', { class: 'text' }, h('strong', {}, `${POSITIONS[draft.stance]} : `), draft.body),
        !draft.mine && action(t('Approuver et publier'), async () => {
          if (!confirm(t('Publier cette position au nom de votre délégation ? Elle sera définitive.'))) return;
          await api(`positions/${draft.id}`, { version: draft.version });
          await render();
        })),
      h('details', {}, h('summary', {}, draft ? t('Proposer un autre texte') : t('Proposer une position')), withExample(form(t('Proposer à ma délégation'), [
        field(t('Ma délégation…'), select('stance', Object.entries(POSITIONS), draft?.stance)),
        field(t('Déclaration'), text),
      ], async (data) => { await api(`news/${n.id}/position`, Object.fromEntries(data)); await render(); }), { stance: Object.keys(POSITIONS)[0], body: t('Notre délégation suit la situation avec attention, appelle à la retenue et se tient prête à contribuer à une solution négociée.') })));
  };

  return [
    title(t('Actualité'), t('Les dossiers ouverts aux délégations et le fil de l’actualité internationale.')),
    h('div', { class: 'columns' },
      h('section', {}, eventList(events), h('h2', {}, t('À l’ordre du jour')),
        dossiers.length ? dossiers.map((n) => h('article', { class: 'card dossier' },
          h('div', { class: 'row' }, h('span', { class: 'meta' }, when(n.at)), h('span', { class: 'tag' }, n.closed ? t('Clos') : t('Ouvert'))),
          h('h3', {}, n.title), h('p', { class: 'text' }, n.summary),
          n.url && h('p', {}, h('a', { href: n.url, target: '_blank', rel: 'noopener noreferrer' }, `${t('Lire la source')}${n.source ? ` : ${n.source}` : ''} ↗`)),
          n.positions.map((p) => h('blockquote', { class: `position ${p.stance}` }, h('strong', {}, `${delegationByName(p.delegation) ? `${flag(delegationByName(p.delegation))} ` : ''}${p.delegation} · ${POSITIONS[p.stance]}`), h('p', { class: 'text' }, p.body))),
          positionPanel(n),
          bureau && !n.closed && bureauAction(t('Clore le dossier'), async () => { if (confirm(t('Clore ce dossier ?'))) { await api(`news/${n.id}/close`, {}); await render(); } }, 'link'),
        )) : empty(t('Aucun dossier ouvert pour le moment.')),
        h('p', { class: 'meta' }, t('Positions prises dans le cadre d’une simulation étudiante : elles n’engagent aucun État.'))),
      h('aside', {}, h('h2', {}, t('Le fil'), bureau && reserved()),
        wire.items.length ? wire.items.map((item) => h('article', { class: 'wire' },
          h('div', { class: 'meta' }, when(item.at)),
          h('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer' }, item.title),
          bureau && action(t('Ouvrir un dossier'), async () => {
            if (confirm(t('Ouvrir le dossier « {t} » ?', { t: item.title }))) await openDossier({ title: item.title, summary: item.summary || item.title, url: item.url, source: wire.source });
          }, 'link'))) : empty(t('Le fil est indisponible.')),
        wire.source && h('p', { class: 'meta' }, t('Source : {s}. Relevé le {d}.', { s: wire.source, d: when(wire.updated) })))),
  ];
}

// ---- Ma délégation : ressources et membres ----
// Trois choses à faire pour commencer. Sur la page de la délégation, la carte reste jusqu'à « J'ai compris »
// (retenu sur cet appareil) ; la page Bienvenue la montre toujours.
function welcomeCard(dismissable = true) {
  const key = `consilium-bienvenue-${me.user.email || me.user.name}`;
  if (dismissable && localStorage.getItem(key)) return null;
  const steps = me.user.delegationId ? [
    ['#/aide', t('Lire le mode d’emploi'), t('La règle à retenir : toute décision de la délégation demande 2 voix sur 3.')],
    ['#/messages/equipe', t('Saluer votre délégation'), t('Un message dans la discussion interne, lue par vous trois seulement.')],
    ['#/bord', t('Voir ce qui vous attend'), t('Le tableau de bord réunit les votes, documents et messages en attente.')],
  ] : [
    ['#/aide', t('Lire le mode d’emploi'), t('Il décrit toutes les fonctions, y compris celles du Bureau.')],
    ['#/acces', t('Autoriser les membres'), t('Ajoutez leur adresse e-mail pour qu’ils puissent créer leur compte.')],
    ['#/rediger', t('Lancer la simulation'), t('Ouvrez un premier dossier ou une première crise.')],
  ];
  const card = h('section', { class: 'card welcome' }, h('h2', {}, t('Bienvenue, {n} !', { n: me.user.name })),
    h('p', {}, t('Trois choses à faire pour commencer :')),
    h('ol', {}, steps.map(([href, label, detail]) => h('li', {}, h('a', { href }, label), h('div', { class: 'meta' }, detail)))),
    dismissable && action(t('J’ai compris'), () => { localStorage.setItem(key, '1'); card.remove(); }, 'ghost'));
  return card;
}

function startView() {
  return [title(t('Bienvenue'), t('Par où commencer sur Consilium.')), welcomeCard(false)];
}

async function homeView() {
  const [resources, documents, motions] = await Promise.all([api('resources'), api('documents'), me.user.delegationId ? api('motions') : []]);
  const toApprove = motions.filter((m) => !m.mine);
  const delegation = myDelegation();
  const pending = documents.filter((d) => !d.closed && d.parties.some((p) => p.delegationId === me.user.delegationId && !p.decision));
  const waiting = pending.filter((d) => d.kind !== 'vote');
  const ballots = pending.filter((d) => d.kind === 'vote');
  const list = resources.map((r) => h('article', { class: 'card' },
    h('div', { class: 'row' }, h('h3', {}, r.title), h('span', { class: 'tag' }, r.delegation || t('Toutes les délégations'))),
    r.body && h('p', { class: 'text' }, r.body),
    r.url && h('p', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.url)),
    r.fileName && h('p', {}, action(t('Télécharger {f}', { f: r.fileName }), () => download(r), 'link')),
    h('div', { class: 'row meta' }, h('span', {}, who(r.author, r.role, delegationById(r.authorDelegationId)), ` ${when(r.at)}`),
      r.canDelete && action(t('Retirer'), async () => { if (confirm(t('Retirer « {t} » ?', { t: r.title }))) { await api(`resources/${r.id}/delete`, {}); await render(); } }, 'link')),
  ));

  const add = resourceForm();

  return [
    title(delegation ? `${flag(delegation)} ${t('Délégation : {d}', { d: delegation.name })}` : t('Bureau du Consilium'), `${me.user.name}, ${styleOf(me.user.role, delegation)?.title || ROLES[me.user.role]}`),
    welcomeCard(),
    toApprove.length > 0 && h('p', { class: 'notice' }, h('a', { href: toApprove[0].action === 'amend' ? `#/documents/${toApprove[0].payload.document}` : '#/alliances' }, t('{n} décision(s) attendent votre accord.', { n: toApprove.length }))),
    ballots.length > 0 && h('p', { class: 'notice' }, h('a', { href: '#/votes' }, t('{n} vote(s) attendent votre délégation.', { n: ballots.length }))),
    waiting.length > 0 && h('p', { class: 'notice' }, h('a', { href: '#/documents' }, t('{n} document(s) attendent la décision de votre délégation.', { n: waiting.length }))),
    h('div', { class: 'columns' },
      h('section', {}, delegation && h('p', {}, h('a', { class: 'button', href: '#/messages/equipe' }, t('Discuter avec ma délégation'))), h('h2', {}, t('Ressources')), list.length ? list : empty(t('Aucune ressource pour le moment.'))),
      h('aside', {},
        delegation && h('div', { class: 'card' }, h('h2', {}, t('La délégation')), h('ul', { class: 'seats' }, SEATS.map(([role, label, mission]) => {
          const holder = me.members.find((m) => m.role === role);
          return h('li', {}, h('span', { class: 'who' }, h('span', { class: 'flag' }, badge(role, delegation)), roleName(role, delegation), h('span', {}, holder ? holder.name : t('Siège libre'))), h('div', { class: 'meta' }, mission));
        })), h('p', { class: 'meta' }, t('Mêmes droits pour les trois. Signatures et prises de position : 2 voix sur 3.'))),
        h('details', { class: 'card' }, h('summary', {}, t('Ajouter une ressource')), add),
        h('p', {}, action(me.user.notify === false ? t('Recevoir les alertes par e-mail') : t('Couper les alertes par e-mail'), async () => {
          await api('notify', { on: me.user.notify === false });
          await start();
        }, 'link')),
        h('p', {}, action(t('Supprimer mon compte'), removeAccount, 'link')),
      ),
    ),
  ];
}

// ---- Documents ----
function hemicycle(parties, kind) {
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const labels = decisions(kind);
  const order = { signe: 0, abstention: 1, attente: 2, refuse: 3 };
  const seats = parties.map((p) => ({ ...p, state: p.decision || 'attente' })).sort((a, b) => order[a.state] - order[b.state]);
  const svg = make('svg', { viewBox: '-12 -14 424 229', class: 'hemicycle', role: 'img', 'aria-label': t('Hémicycle des décisions') });
  // Chaque délégation occupe une rangée de sièges le long d'un même rayon.
  seats.forEach((seat, i) => {
    const angle = Math.PI - (Math.PI * (i + 0.5)) / seats.length;
    for (const radius of [100, 135, 170]) {
      const circle = make('circle', { cx: 200 + radius * Math.cos(angle), cy: 200 - radius * Math.sin(angle), r: Math.min(13, (radius * 1.4) / seats.length), class: `seat ${seat.state}` });
      const tip = make('title', {});
      tip.textContent = `${seat.delegation} : ${labels[seat.state]}`;
      circle.append(tip);
      svg.append(circle);
    }
    const mark = make('text', { x: 200 + 196 * Math.cos(angle), y: 200 - 196 * Math.sin(angle) + 5, class: 'seat-flag' });
    mark.textContent = flag(delegationById(seat.delegationId));
    const name = make('title', {});
    name.textContent = `${seat.delegation} : ${labels[seat.state]}`;
    mark.append(name);
    svg.append(mark);
  });
  return svg;
}

async function documentsView(id, kind = 'signature') {
  const all = await api('documents');
  const vote = kind === 'vote';
  const documents = all.filter((d) => (d.kind || 'signature') === kind || (!vote && d.kind === 'amendement'));
  const page = pageOf(kind);
  const labels = decisions(kind);
  const states = vote ? ['signe', 'refuse', 'abstention', 'attente'] : ['signe', 'refuse', 'attente'];
  const count = (d, state) => d.parties.filter((p) => (p.decision || 'attente') === state).length;
  const tally = (d) => (vote ? t('{a} pour, {b} contre, {x} abstention(s), {c} en attente', { a: count(d, 'signe'), b: count(d, 'refuse'), x: count(d, 'abstention'), c: count(d, 'attente') })
    : t('{a} signé(s), {b} refus, {c} en attente', { a: count(d, 'signe'), b: count(d, 'refuse'), c: count(d, 'attente') }));
  const tallyVote = (d) => t('{a} pour, {b} contre, {x} abstention(s), {c} en attente', { a: count(d, 'signe'), b: count(d, 'refuse'), x: count(d, 'abstention'), c: count(d, 'attente') });


  if (!id) {
    return [
      vote ? title(t('Votes'), t('Les questions que la présidence met aux voix.')) : title(t('Documents'), t('Résolutions, traités et déclarations soumis à la signature.')),
      vote && sanctionList(await publicData('public_sanctions')),
      documents.length ? documents.map((d) => h('a', { class: 'card item', href: `#/${page}/${d.id}` }, h('h3', {}, d.title),
        h('div', { class: 'row meta' }, d.kind === 'amendement' ? tallyVote(d) : tally(d), d.outcome != null ? h('span', { class: 'tag' }, d.outcome ? t('Adopté') : t('Rejeté')) : d.closed ? h('span', { class: 'tag' }, d.kind === 'amendement' ? (d.adopted ? t('Adopté') : t('Rejeté')) : t('Clos')) : countdown(d))))
        : empty(vote ? t('Aucun vote pour le moment.') : t('Aucun document pour le moment.')),
    ];
  }

  const doc = documents.find((d) => d.id === Number(id));
  if (!doc) return empty(t('Document introuvable.'));
  if (doc.kind === 'amendement' && !vote) return ballotView(doc, all, 'amendement');
  return ballotView(doc, all, kind);
}

async function ballotView(doc, all, kind) {
  const amendment = kind === 'amendement';
  const vote = kind !== 'signature';
  const page = kind === 'vote' ? 'votes' : 'documents';
  const labels = vote ? CHOICES : DECISIONS;
  const states = vote ? ['signe', 'refuse', 'abstention', 'attente'] : ['signe', 'refuse', 'attente'];
  const count = (d, state) => d.parties.filter((p) => (p.decision || 'attente') === state).length;
  const amendments = all.filter((d) => d.parentId === doc.id);
  const pendingAmendment = amendments.find((d) => !d.closed);
  const motions = kind === 'signature' && me.user.delegationId ? (await api('motions')).filter((m) => m.action === 'amend' && m.payload.document === doc.id) : [];
  const mine = doc.parties.find((p) => p.delegationId === me.user.delegationId);
  const reason = area('reason', { rows: 3, maxlength: 1000 });
  const cast = async (choice) => {
    await api(`documents/${doc.id}/decision`, { choice, reason: reason.value });
    await render();
  };
  const ballots = doc.votes.length > 0 && h('ul', { class: 'votes' }, doc.votes.map((v) => h('li', {},
    h('span', { class: `dot ${v.choice}` }), who(v.author, v.role, myDelegation()), ` : ${labels[v.choice]}`)));
  let panel = null;
  if (mine?.decision) {
    panel = h('p', { class: 'notice' }, vote ? t('Votre délégation a voté : {c}.', { c: labels[mine.decision] })
      : t(mine.decision === 'signe' ? 'Votre délégation a signé ce document.' : 'Votre délégation a refusé de signer ce document.'));
  } else if (mine && !doc.closed && pendingAmendment) {
    panel = h('p', { class: 'notice' }, h('a', { href: `#/documents/${pendingAmendment.id}` }, t('Un amendement est en cours : la signature attend son résultat.')));
  } else if (mine && !doc.closed) {
    panel = h('div', { class: 'card' }, h('h2', {}, t('Vote de votre délégation')),
      h('p', { class: 'meta' }, t('Deux voix identiques sur trois engagent la délégation, définitivement. Vous pouvez changer votre vote avant.')),
      ballots, field(vote ? t('Explication de vote (facultative)') : t('Motif (obligatoire pour un refus)'), reason),
      h('div', { class: 'row start' }, vote
        ? [action(t('Pour'), () => cast('signe')), action(t('Contre'), () => cast('refuse'), 'danger'), action(t('Abstention'), () => cast('abstention'), 'ghost')]
        : [action(t('Voter pour signer'), () => cast('signe')), action(t('Voter pour refuser'), () => cast('refuse'), 'danger')]));
  }
  const close = vote ? t('Clore le vote') : t('Clore la signature');
  let propose = null;
  if (kind === 'signature' && mine && !doc.closed && !pendingAmendment && doc.parties.every((p) => !p.decision)) {
    const text = area('body', { required: true, rows: 10, maxlength: 20000 });
    text.value = doc.body;
    propose = h('details', { class: 'card' }, h('summary', {}, t('Proposer un amendement')),
      h('p', { class: 'meta' }, t('Modifiez le texte. S’il obtient plus de « pour » que de « contre », il remplace le document.')),
      form(t('Soumettre l’amendement'), [field(t('Texte amendé'), text)], async () => {
        const result = await decide(`documents/${doc.id}/amend`, { body: text.value.trim() });
        if (result.id) location.hash = `#/documents/${result.id}`; else await render();
      }));
  }

  return [
    h('p', {}, h('a', { href: amendment ? `#/documents/${doc.parentId}` : `#/${page}` }, amendment ? t('← Le document') : vote ? t('← Tous les votes') : t('← Tous les documents'))),
    title(doc.title, vote ? (doc.closed ? t('Vote clos') : t('Vote ouvert')) : (doc.closed ? t('Signature close') : t('Ouvert à la signature'))),
    h('div', { class: 'columns' },
      h('section', {}, countdown(doc) && h('p', {}, countdown(doc)),
        amendment && h('p', { class: 'notice' }, doc.closed ? (doc.adopted ? t('Amendement adopté : le texte a été remplacé.') : t('Amendement rejeté.')) : t('Texte proposé en remplacement. Adopté s’il a plus de « pour » que de « contre ».')),
        kind === 'vote' && h('p', { class: 'notice' }, t('Règle : {r}.', { r: RULES[doc.rule || 'simple'] }),
          doc.veto?.length ? ` ${t('Droit de veto : {d}.', { d: doc.veto.map((v) => delegationById(v)?.name).filter(Boolean).join(', ') })}` : ''),
        doc.outcome != null && h('p', { class: 'notice' }, h('strong', {}, doc.outcome ? t('Résultat : adopté.') : t('Résultat : rejeté.'))),
        h('article', { class: 'card paper text' }, doc.body), panel, motionList(motions, () => t('propose cet amendement')), propose,
        kind === 'signature' && amendments.length > 0 && h('div', { class: 'card' }, h('h2', {}, t('Amendements')), h('ul', { class: 'votes' }, amendments.map((d) => h('li', {},
          h('a', { href: `#/documents/${d.id}` }, d.title), ` ${d.closed ? (d.adopted ? t('Adopté') : t('Rejeté')) : t('En cours')}`))))),
      h('aside', {}, h('div', { class: 'card' }, h('h2', {}, t('Hémicycle')), hemicycle(doc.parties, amendment ? 'vote' : kind),
        h('ul', { class: 'legend' }, states.map((s) => h('li', {}, h('span', { class: `dot ${s}` }), `${labels[s]} : ${count(doc, s)}`))),
        h('ul', { class: 'votes' }, doc.parties.map((p) => h('li', {}, h('span', { class: `dot ${p.decision || 'attente'}` }), `${flag(delegationById(p.delegationId))} `, h('strong', {}, p.delegation), ` ${labels[p.decision || 'attente']}`,
          p.at && h('div', { class: 'meta' }, when(p.at)), p.reason && h('div', { class: 'text' }, p.reason)))),
        can('votes') && !doc.closed && bureauAction(close, async () => { if (confirm(vote ? t('Clore ce vote ?') : t('Clore la signature de ce document ?'))) { await api(`documents/${doc.id}/close`, {}); await render(); } }, 'ghost'),
      )),
    ),
  ];
}
const votesView = (id) => documentsView(id, 'vote');

// Actualise une liste toutes les 4 secondes sans toucher au formulaire en cours de saisie.
function live(container, load, draw) {
  let last = '';
  const refresh = async () => {
    const data = await load();
    const next = JSON.stringify(data);
    if (next === last) return;
    last = next;
    const nodes = draw(data);
    container.replaceChildren(...(nodes.length ? nodes : [empty(t('Rien pour le moment.'))]));
    container.scrollTop = container.scrollHeight;
  };
  poll = setInterval(() => refresh().catch(() => {}), 4000);
  return refresh;
}

// ---- Messages ----
async function messagesView(id) {
  if (!me.user.delegationId) return [title(t('Messages')), empty(t('Les messages sont privés entre délégations : le Bureau n’y a pas accès.'))];
  const others = me.delegations.filter((d) => d.id !== me.user.delegationId);
  const team = id === 'equipe';
  const other = others.find((d) => d.id === Number(id));
  const item = (href, current, label) => h('a', { href, 'aria-current': current ? 'page' : null }, label);
  const menu = h('nav', { class: 'card list', 'aria-label': t('Délégations') },
    item('#/messages/equipe', team, `${flag(myDelegation())} ${t('Ma délégation (interne)')}`),
    others.map((d) => item(`#/messages/${d.id}`, other?.id === d.id, `${flag(d)} ${d.name}`)));
  let thread = empty(t('Choisissez une conversation.'));
  if (team || other) {
    // La même fenêtre sert à la discussion interne et aux échanges entre délégations.
    const load = team
      ? async () => { const list = await api('team'); api('team/read', {}).catch(() => {}); return list; }
      : async () => { const list = await api(`messages/${other.id}`); api(`read/${other.id}`, {}).catch(() => {}); return list; };
    const box = h('div', { class: 'thread', 'aria-live': 'polite' });
    const refresh = live(box, load, (messages) => messages.map((m) => {
      const mine = team ? m.mine : m.fromId === me.user.delegationId;
      return h('div', { class: `message ${mine ? 'mine' : ''}` },
        h('div', { class: 'meta' }, who(m.author || t('Compte supprimé'), m.role, team || mine ? myDelegation() : other), ` ${when(m.at)}`), h('div', { class: 'text' }, m.body));
    }));
    thread = h('div', { class: 'card' }, h('h2', {}, team ? t('Discussion de votre délégation') : t('Échange avec : {d}', { d: other.name })),
      team && h('p', { class: 'meta' }, t('Seuls les membres de votre délégation la lisent.')), box,
      form(t('Envoyer'), [field(t('Message'), area('body', { required: true, maxlength: 4000, rows: 3 }))], async (data, node) => {
        await api(team ? 'team' : `messages/${other.id}`, { body: data.get('body') });
        node.reset();
        await refresh();
      }));
    await refresh();
  }
  return [title(t('Messages'), t('En interne avec votre délégation, ou d’une délégation à l’autre.')), h('div', { class: 'columns reverse' }, menu, h('section', {}, thread))];
}

// ---- Débats ----
async function debatesView(id) {
  if (!id) {
    const debates = await api('debates');
    return [
      title(t('Débats'), t('Les séances ouvertes par la présidence.')),
      debates.length ? debates.map((d) => h('a', { class: 'card item', href: `#/debats/${d.id}` }, h('h3', {}, d.title),
        h('div', { class: 'row meta' }, t('{n} intervention(s)', { n: d.count }), h('span', { class: 'tag' }, d.closed ? t('Clos') : t('En séance'))))) : empty(t('Aucun débat pour le moment.')),
    ];
  }
  const { debate } = await api(`debates/${id}`);
  const box = h('div', { class: 'thread tall', 'aria-live': 'polite' });
  const refresh = live(box, async () => (await api(`debates/${id}`)).speeches, (speeches) => speeches.map((s) => h('article', { class: `speech ${s.stance}` },
    h('div', { class: 'row' }, h('strong', {}, s.delegation ? `${flag(delegationByName(s.delegation))} ${s.delegation}` : t('Présidence')), h('span', { class: `tag ${s.stance}` }, STANCES[s.stance])),
    h('div', { class: 'text' }, s.body), h('div', { class: 'meta' }, who(s.author, s.delegation ? s.role : 'bureau', delegationByName(s.delegation)), ` ${when(s.at)}`))));
  await refresh();
  return [
    h('p', {}, h('a', { href: '#/debats' }, t('← Tous les débats'))),
    title(debate.title, debate.closed ? t('Débat clos') : t('En séance')),
    h('p', { class: 'card text' }, debate.body),
    box,
    !debate.closed && h('div', { class: 'card' }, form(t('Prendre la parole'), [
      me.user.delegationId && field(t('Position'), select('stance', [['pour', t('Pour')], ['contre', t('Contre')], ['neutre', t('Neutre')], can('debats') && ['presidence', t('Au titre de la présidence')]].filter(Boolean), 'neutre')),
      field(t('Intervention'), area('body', { required: true, maxlength: 4000 })),
    ].filter(Boolean), async (data, node) => {
      await api(`debates/${id}/speeches`, Object.fromEntries(data));
      node.querySelector('textarea').value = '';
      await refresh();
    })),
    can('debats') && !debate.closed && bureauAction(t('Clore le débat'), async () => { if (confirm(t('Clore ce débat ?'))) { await api(`debates/${id}/close`, {}); await render(); } }, 'ghost'),
  ];
}

// ---- Bureau ----
async function delegationsView() {
  const [data, countries] = await Promise.all([api('admin'), worldMap()]);
  const setCountry = async (delegationId, country) => api('admin/country', { delegationId, country });
  const where = countrySelect('country', countries);
  const name = input('name', { required: true, maxlength: 60 });
  // Si le nom est celui d'un pays, on le propose d'office sur la carte.
  name.addEventListener('input', () => { where.value = countryNamed(countries, name.value) || ''; });
  return [
    title(t('Délégations'), t('Réservé au Bureau.')),
    h('div', { class: 'card' }, h('h2', {}, t('Délégations')),
      data.delegations.length ? data.delegations.map((d) => {
        const choice = countrySelect('country', countries, d.country);
        choice.addEventListener('change', async () => {
          try { await setCountry(d.id, choice.value); d.country = choice.value; toast(t('Pays enregistré.')); }
          catch (error) { choice.value = d.country || ''; toast(error.message); }
        });
        const remove = action(t('Supprimer'), async () => {
          if (!confirm(t('Supprimer définitivement la délégation « {d} » ? Ses membres perdent leur accès ; ses messages, votes, positions et ressources sont effacés.', { d: d.name }))) return;
          await api('admin/delete-delegation', { delegationId: d.id });
          await start();
          toast(t('Délégation supprimée.'));
        }, 'danger');
        return h('div', { class: 'country-row' }, h('strong', {}, d.name), choice, remove);
      }) : empty(t('Aucune délégation pour le moment.'))),
    h('div', { class: 'card' }, h('h2', {}, t('Nouvelle délégation')),
      form(t('Créer la délégation'), [field(t('Nom'), name), field(t('Pays sur la carte'), where)], async () => {
        const created = name.value.trim();
        await api('admin/delegations', { name: created });
        if (where.value) {
          const { delegations } = await api('admin');
          await setCountry(delegations.find((d) => d.name === created).id, where.value).catch((error) => toast(error.message));
        }
        await start();
      })),
  ];
}

// Emoji, rôle et couleur d'un membre, réglés par le Bureau.
function customize(invite) {
  const delegation = delegationById(invite.delegationId);
  const color = input('color', { type: 'color', value: invite.color || COUNTRY_COLORS[isoCode(delegation)] || '#1a2747' });
  const own = input('own', { type: 'checkbox', checked: Boolean(invite.color) });
  color.addEventListener('input', () => { own.checked = true; });
  return h('details', { class: 'custom' }, h('summary', {}, t('Personnaliser')), form(t('Enregistrer'), [
    field(t('Emoji (vide : drapeau du pays)'), input('emoji', { maxlength: 8, value: invite.emoji || '', autocomplete: 'off' })),
    field(t('Siège'), select('role', seatOptions(), invite.role)),
    field(t('Intitulé du rôle (vide : celui du siège)'), input('title', { maxlength: 40, value: invite.title || '', autocomplete: 'off' })),
    h('label', { class: 'check' }, own, t('Choisir la couleur (sinon celle du pays)')),
    field(t('Couleur'), color),
  ], async (data) => {
    if (data.get('role') !== invite.role) await api('admin/allow', { email: invite.email, delegationId: invite.delegationId, role: data.get('role') });
    await api('admin/style', { email: invite.email, emoji: data.get('emoji'), title: data.get('title'), color: data.get('own') ? data.get('color') : '' });
    await start();
    toast(t('Membre personnalisé.'));
  }));
}

// Cases à cocher des droits ; « Tous les droits » permet aussi de nommer au Bureau.
function rights(granted, all) {
  const box = (value, label, checked) => h('label', { class: 'check' }, input('perm', { type: 'checkbox', value, checked }), label);
  return h('fieldset', {}, h('legend', {}, t('Droits')), box('tout', t('Tous les droits, dont nommer au Bureau'), all),
    Object.entries(PERMISSIONS).map(([key, label]) => box(key, label, !all && granted.includes(key))));
}

function bureauCard(data) {
  const save = async (email, permissions, message) => { await api('admin/bureau', { email, permissions }); await start(); toast(message); };
  const checked = (form) => {
    const list = form.getAll('perm');
    if (!list.length) throw new Error(t('Cochez au moins un droit.'));
    return list;
  };
  const others = data.invites.filter((i) => i.name && !data.bureau.some((b) => b.email.toLowerCase() === i.email));
  const who = select('email', others.map((i) => [i.email, `${i.name} (${i.email})`]));
  return h('div', { class: 'card' }, h('h2', {}, t('Membres du Bureau')),
    data.bureau.map((b) => h('div', { class: 'bureau-row' }, h('strong', {}, b.name), h('div', { class: 'meta' }, b.email),
      h('div', { class: 'meta' }, b.permissions ? b.permissions.map((p) => PERMISSIONS[p]).join(' · ') : t('Tous les droits')),
      !b.self && h('details', {}, h('summary', {}, t('Modifier les droits')),
        form(t('Enregistrer'), [rights(b.permissions || [], !b.permissions)], (f) => save(b.email, checked(f), t('Droits enregistrés.'))),
        action(t('Retirer du Bureau'), async () => { if (confirm(t('Retirer {n} du Bureau ?', { n: b.name }))) await save(b.email, [], t('Droits enregistrés.')); }, 'danger')))),
    others.length ? h('details', {}, h('summary', {}, t('Nommer au Bureau')),
      form(t('Nommer au Bureau'), [field(t('Membre inscrit'), who), rights([], false)], (f) => save(f.get('email'), checked(f), t('Membre nommé au Bureau.'))))
      : h('p', { class: 'meta' }, t('Pour nommer quelqu’un, il doit d’abord avoir créé son compte.')));
}

async function accessView() {
  const [data, settings] = await Promise.all([api('admin'), supa.settings().catch(() => null)]);
  const delegationName = (id) => data.delegations.find((d) => d.id === id)?.name;
  const where = select('delegationId', data.delegations.map((d) => [d.id, d.name]));
  return [
    title(t('Accès des membres'), t('Réservé au Bureau.')),
    settings?.mailer_autoconfirm && h('p', { class: 'notice' }, t('Attention : la confirmation des adresses est désactivée dans Supabase. N’importe qui pourrait s’inscrire avec l’adresse d’un membre. Activez « Confirm email ».')),
    data.delegations.length > 0 && h('div', { class: 'card' }, h('h2', {}, t('Ma place dans la simulation')),
      h('p', { class: 'meta' }, t('Vous gardez vos droits du Bureau et votez, écrivez et prenez position avec votre délégation. Tant que vous siégez, les notes réservées aux autres délégations vous sont masquées.')),
      form(t('Enregistrer'), [
        field(t('Délégation'), select('delegationId', [['', t('Je ne siège pas')], ...data.delegations.map((d) => [d.id, d.name])], me.user.delegationId || '')),
        field(t('Siège'), select('role', seatOptions(), me.user.delegationId ? me.user.role : 'porte-parole')),
      ], async (f) => { await api('admin/seat', Object.fromEntries(f)); await start(); toast(t('Votre place est enregistrée.')); })),
    isPresident() && data.bureau && bureauCard(data),
    can('acces') && (data.delegations.length ? h('div', { class: 'card' }, h('h2', {}, t('Autoriser un membre')),
      form(t('Autoriser cette adresse'), [
        field(t('Adresse e-mail'), input('email', { type: 'email', required: true, autocomplete: 'off' })),
        field(t('Délégation'), where),
        field(t('Rôle'), select('role', seatOptions())),
      ], async (f) => { await api('admin/allow', Object.fromEntries(f)); await render(); toast(t('Adresse autorisée.')); }))
      : h('p', { class: 'notice' }, h('a', { href: '#/delegations' }, t('Créez d’abord une délégation.')))),
    can('acces') && h('div', { class: 'card' }, h('h2', {}, t('Accès autorisés')),
      data.invites.length ? data.invites.map((i) => h('div', { class: 'member' },
        h('div', {}, who(i.name || t('Pas encore inscrit'), i.role, delegationById(i.delegationId)), h('div', { class: 'meta' }, i.email)),
        h('span', {}, delegationName(i.delegationId)), h('span', {}, seatName(i.role)),
        action(t('Retirer l’accès'), async () => { if (confirm(t('Retirer l’accès de {e} ?', { e: i.email }))) { await api('admin/revoke', { email: i.email }); await render(); } }, 'ghost'),
        customize(i),
      )) : empty(t('Aucune adresse autorisée.'))),
    data.bureauCode && h('p', { class: 'meta' }, t('Code réservé aux membres du Bureau : '), h('code', {}, data.bureauCode)),
    data.notifyToken && h('details', { class: 'card' }, h('summary', {}, t('Jeton des alertes e-mail')),
      h('p', { class: 'meta' }, t('À copier dans le secret GitHub NOTIFY_TOKEN. Ne le partagez pas.')), h('code', { class: 'token' }, data.notifyToken)),
  ];
}

function resourceForm() {
  return withExample(form(t('Ajouter'), [
    field(t('Titre'), input('title', { required: true, maxlength: 160 })),
    field(t('Description'), area('body')),
    field(t('Lien (facultatif)'), input('url', { type: 'url', placeholder: 'https://' })),
    field(t('Fichier (facultatif, 2 Mo au plus)'), input('file', { type: 'file' })),
    can('ressources') && field([t('Destinataire'), ' ', reserved()], select('delegationId', [['', t('Toutes les délégations')], ...me.delegations.map((d) => [d.id, d.name])])),
  ].filter(Boolean), async (data) => {
    const body = Object.fromEntries(data);
    const file = data.get('file');
    delete body.file;
    if (file?.size) {
      if (file.size > 2 * 1024 * 1024) throw new Error(t('Le fichier doit peser au plus 2 Mo.'));
      const url = await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(file); });
      body.file = { name: file.name, data: url.slice(url.indexOf(',') + 1) };
    }
    await api('resources', body);
    if (location.hash === '#/rediger') location.hash = '#/delegation'; else await render();
  }), { title: t('Note de position sur le climat'), body: t('Nos trois priorités, nos lignes rouges et les délégations à approcher avant le vote.') });
}

function documentForm(kind) {
  const vote = kind === 'vote';
  return me.delegations.length ? h('details', { class: 'card' }, h('summary', {}, vote ? t('Ouvrir un vote') : t('Nouveau document à signer')), withExample(form(vote ? t('Ouvrir le vote') : t('Soumettre aux délégations'), [
    field(t('Titre'), input('title', { required: true, maxlength: 160 })),
    field(vote ? t('Question soumise au vote') : t('Texte'), area('body', { required: true, rows: vote ? 4 : 10 })),
    h('fieldset', {}, h('legend', {}, t('Délégations concernées')), me.delegations.map((d) => h('label', { class: 'check' }, input('d', { type: 'checkbox', value: d.id, checked: true }), `${flag(d)} ${d.name}`))),
    vote && field(t('Règle d’adoption'), select('rule', Object.entries(RULES), 'simple')),
    vote && h('fieldset', {}, h('legend', {}, t('Droit de veto (facultatif)')), me.delegations.map((d) => h('label', { class: 'check' }, input('veto', { type: 'checkbox', value: d.id }), `${flag(d)} ${d.name}`))),
    deadlineInput(),
  ].filter(Boolean), async (data) => {
    const { id: created } = await api('documents', { title: data.get('title'), body: data.get('body'), delegationIds: data.getAll('d'), kind, deadline: instant(data.get('deadline')), rule: data.get('rule'), veto: data.getAll('veto') });
    location.hash = `#/${pageOf(kind)}/${created}`;
  }), { title: vote ? t('Résolution sur l’accès à l’eau potable') : t('Déclaration commune pour la paix'), body: vote ? t('L’Assemblée reconnaît l’accès à l’eau potable comme une priorité et invite chaque délégation à y consacrer un effort annuel. Adoptez-vous cette résolution ?') : t('Les délégations signataires s’engagent à régler leurs différends par la négociation et à renoncer à toute menace ou emploi de la force entre elles.') })) : h('p', { class: 'notice' }, h('a', { href: '#/delegations' }, t('Créez d’abord une délégation.')));
}

function debateForm() {
  return h('details', { class: 'card' }, h('summary', {}, t('Ouvrir un débat')), withExample(form(t('Ouvrir la séance'), [
        field(t('Sujet'), input('title', { required: true, maxlength: 160 })),
        field(t('Présentation'), area('body', { required: true })),
      ], async (data) => { const r = await api('debates', Object.fromEntries(data)); location.hash = `#/debats/${r.id}`; }), { title: t('Faut-il encadrer l’intelligence artificielle militaire ?'), body: t('Chaque délégation expose sa position puis répond aux autres. La séance porte sur les armes autonomes et le contrôle humain.') }));
}

function dossierForm() {
  return h('details', { class: 'card' }, h('summary', {}, t('Ouvrir un dossier')), withExample(form(t('Ouvrir'), [
          field(t('Titre'), input('title', { required: true, maxlength: 200 })),
          field(t('Résumé'), area('summary', { required: true, maxlength: 2000 })),
          field(t('Lien vers la source (facultatif)'), input('url', { type: 'url' })),
          field(t('Source'), input('source', { maxlength: 80 })),
        ], async (data) => { await api('news', Object.fromEntries(data)); location.hash = '#/actualite'; toast(t('Dossier ouvert.')); }), { title: t('Sécurité de la navigation en mer Rouge'), summary: t('Des navires marchands sont pris pour cible. Les délégations sont invitées à prendre position sur la protection des routes maritimes.') }));
}

// ---- Rédiger : tout ce que le Bureau peut créer, au même endroit ----
async function writeView() {
  const heading = title(t('Rédiger'), t('Réservé au Bureau. Chaque création apparaît ensuite sur sa page.'));
  if (!isBureau()) return [heading, h('p', { class: 'notice' }, t('Cette page est réservée au Bureau.'))];
  const part = (name, forms) => forms.some(Boolean) && h('section', {}, h('h2', {}, name), forms);
  const indicators = can('dossiers') && await publicData('public_indicators');
  return [
    heading,
    part(t('Actualité et crises'), can('dossiers') ? [dossierForm(), await eventForm(), dilemmaForm()] : []),
    part(t('Votes, documents et débats'), [can('votes') && documentForm('vote'), can('votes') && documentForm('signature'), can('debats') && debateForm()]),
    part(t('Sanctions et indicateurs'), [can('votes') && sanctionForm(), indicators?.delegations?.length > 0 && adjustForm(indicators.delegations)]),
    part(t('Ressources'), [can('ressources') && h('details', { class: 'card' }, h('summary', {}, t('Ajouter une ressource')), resourceForm())]),
  ];
}

const VIEWS = { bienvenue: startView, rediger: writeView, sanctions: sanctionsView, crises: crisesView, renseignement: intelView, cour: courtView, indicateurs: indicatorsView, pays: countriesView, application: appView, traites: treatiesView, saison: seasonView, logs: logsView, bord: dashboardView, alliances: alliancesView, journal: journalView, aide: legalPage('aide'), mentions: legalPage('mentions'), confidentialite: legalPage('confidentialite'), '': welcomeView, carte: mapView, actualite: newsView, delegation: homeView, documents: documentsView, votes: votesView, messages: messagesView, debats: debatesView, delegations: delegationsView, acces: accessView };
const PUBLIC = ['', 'indicateurs', 'pays', 'application', 'actualite', 'carte', 'journal', 'aide', 'mentions', 'confidentialite'];
let turn = 0;

// En-tête : les pages ouvertes à tous. Au-dessus, un bandeau pour les pages du Bureau, puis un pour celles des membres.
function menu(section) {
  const member = me?.user;
  const bureau = isBureau();
  const seated = Boolean(member?.delegationId);
  const link = ([key, label, count]) => h('a', { href: `#/${key}`, 'aria-current': key === section ? 'page' : null }, label,
    count > 0 && h('span', { class: 'badge' }, String(count)));
  const band = (node, inner, shown, name, links) => {
    node.hidden = !shown;
    inner.replaceChildren(...(shown ? [h('span', { class: 'sub-nav-label' }, name), ...links.filter(Boolean).map(link)] : []));
  };
  nav.replaceChildren(...[['', t('Accueil')], ['actualite', t('Actualité')], ['carte', t('Carte')], ['journal', t('Journal')], ['aide', t('Mode d’emploi')], ['application', t('Application mobile')]].map(link),
    member ? action(t('Se déconnecter'), leave) : h('a', { class: 'nav-cta', href: '#/connexion', 'aria-current': section === 'connexion' ? 'page' : null }, t('Se connecter')));
  const pages = [bureau && ['rediger', t('Rédiger')], can('delegations') && ['delegations', t('Délégations')], bureau && ['acces', t('Accès des membres')], bureau && !me.user.permissions && ['logs', t('Logs et stats')], bureau && !me.user.permissions && ['saison', t('Saisons')]].filter(Boolean);
  band(subnav, subnavInner, pages.length > 0, t('Bureau'), pages);
  band(membernav, membernavInner, Boolean(member), t('Membres'), [['bienvenue', t('Bienvenue')], seated && ['bord', t('Tableau de bord'), todoCount(me.todo)], ['delegation', seated ? t('Ma délégation') : t('Ressources')], ['documents', t('Documents')], ['traites', t('Traités')], ['cour', t('Cour')], ['sanctions', t('Sanctions')], ['crises', t('Crises')], seated && ['renseignement', t('Renseignement')], ['indicateurs', t('Indicateurs')], ['pays', t('Fiches pays')],
    ['votes', t('Votes')], (seated || !bureau) && ['messages', t('Messages')], seated && ['alliances', t('Alliances')], ['debats', t('Débats')]].filter(Boolean));
}

async function render() {
  clearInterval(poll);
  const current = ++turn;
  const [, section = '', id] = location.hash.split('/');
  menu(section);
  if (me?.user?.delegationId) {
    api('dashboard').then((data) => { if (me?.user && current === turn) { me.todo = data; menu(section); } }).catch(() => {});
  }
  nav.classList.remove('is-open');
  toggle.setAttribute('aria-expanded', 'false');
  // Les bandeaux de titre restent pleine largeur ; le reste va dans une section, comme sur escld.eu.
  const show = (content, wide) => {
    if (current !== turn) return;
    const nodes = [content].flat(Infinity).filter(Boolean);
    if (wide) return main.replaceChildren(...nodes);
    const banner = nodes.filter((n) => n.classList.contains('page-hero'));
    main.replaceChildren(...banner, h('div', { class: 'section page' }, h('div', { class: 'section-inner' }, nodes.filter((n) => !banner.includes(n)))));
  };
  // Les pages publiques s'affichent pour tout le monde ; les autres demandent un compte rattaché.
  if (recovering) return show([title(t('Nouveau mot de passe')), passwordView()]);
  if (!PUBLIC.includes(section)) {
    if (!supa.configured) return show(h('p', { class: 'notice' }, t('L’espace des délégations n’est pas encore ouvert.')));
    if (!me) return show([title(t('Espace des délégations'), t('Réservé aux membres de l’ESCLD inscrits dans une délégation.')), authView()]);
    if (!me.user) return show([title(t('Rejoindre ma délégation'), t('Votre adresse doit avoir été autorisée par le Bureau.')), joinView()]);
    if (section === 'connexion') { location.hash = '#/delegation'; return; }
  }
  try {
    const note = me?.user && !isBureau() && BUREAU_NOTES[section];
    const shortcut = isBureau() && ['actualite', 'documents', 'votes', 'debats', 'crises', 'indicateurs'].includes(section) && !id
      && h('p', {}, h('a', { class: 'button', href: '#/rediger' }, t('Rédiger (Bureau)')));
    show([note && h('p', { class: 'notice' }, note), shortcut, await (VIEWS[section] || welcomeView)(id)], ['', 'aide', 'mentions', 'confidentialite'].includes(section));
  } catch (error) {
    if (error.status === 401) { supa.forget(); me = null; await render(); } else toast(error.message);
  }
}

async function start() {
  me = null;
  if (supa.configured && supa.signedIn()) {
    // La carte fournit aussi les codes des pays, donc les drapeaux.
    try { [me] = await Promise.all([api('me'), worldMap()]); } catch (error) { if (error.status === 401) supa.forget(); else toast(error.message); }
  }
  await render();
}

// À chaque changement de page on recharge le profil : le Bureau peut avoir changé un rôle.
window.addEventListener('hashchange', async () => { await start(); window.scrollTo(0, 0); });
toggle.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(nav.classList.toggle('is-open'))));
// Refuser l'affichage dans le cadre d'un autre site (signature à l'insu du membre).
if (window.top === window.self) {
  recovering = supa.takeRecovery();
  start();
}
