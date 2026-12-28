// Tout le contenu est inséré comme texte (jamais comme HTML).
const main = document.getElementById('main');
const nav = document.getElementById('nav');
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
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 4000);
}

const when = (at) => new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const ROLES = { bureau: 'Bureau', 'porte-parole': 'Porte-parole', emissaire: 'Émissaire', juriste: 'Juriste' };
const SEATS = [
  ['porte-parole', 'Porte-parole', 'Porte la voix de la délégation dans les débats et formule les déclarations.'],
  ['emissaire', 'Émissaire', 'Tient le lien avec les autres délégations : contacts, alliances, compromis.'],
  ['juriste', 'Juriste', 'Étudie les textes soumis à la signature et vérifie leur solidité en droit.'],
];
const POSITIONS = { salue: 'Salue', deplore: 'Déplore', condamne: 'Condamne', inquiete: 'S’inquiète de', 'prend-acte': 'Prend acte de' };
const seatOptions = () => SEATS.map(([v, label]) => [v, label]);
const STANCES = { pour: 'Pour', contre: 'Contre', neutre: 'Neutre', presidence: 'Présidence' };
const DECISIONS = { signe: 'Signé', refuse: 'Refusé', attente: 'En attente' };
const isBureau = () => me.user.role === 'bureau';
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

// ---- Connexion, inscription, mot de passe ----
const PASSWORD = { type: 'password', required: true, minlength: 10, autocomplete: 'new-password' };

async function join(data) {
  const result = await supa.rpc('join', { p_name: data.get('name'), p_code: data.get('code'), p_role: data.get('role') });
  if (result.error) throw new Error(result.error);
}

function authView() {
  let mode = 'login';
  const box = h('section', { class: 'auth card' });
  const go = (next) => { mode = next; draw(); };
  const link = (label, next) => h('button', { type: 'button', class: 'link', onclick: () => go(next) }, label);
  const email = () => field('Adresse e-mail', input('email', { type: 'email', required: true, autocomplete: 'email' }));
  const draw = () => {
    if (mode === 'login') {
      box.replaceChildren(h('h2', {}, 'Se connecter'),
        form('Se connecter', [email(), field('Mot de passe', input('password', { type: 'password', required: true, autocomplete: 'current-password' }))], async (data) => {
          await supa.signIn(data.get('email'), data.get('password'));
          location.hash = '#/delegation';
          await start();
        }),
        h('p', { class: 'row' }, link('Créer un compte', 'register'), link('Mot de passe oublié', 'forgot')));
    } else if (mode === 'register') {
      box.replaceChildren(h('h2', {}, 'Créer mon compte'),
        form('Créer le compte', [email(), field('Mot de passe (10 caractères au moins)', input('password', PASSWORD))], async (data) => {
          if (!await supa.signUp(data.get('email'), data.get('password'))) {
            toast('Confirmez votre adresse depuis l’e-mail reçu, puis connectez-vous.');
            return go('login');
          }
          await start(); // le nom et le code sont demandés à l'écran suivant
        }),
        link('J’ai déjà un compte', 'login'));
    } else {
      box.replaceChildren(h('h2', {}, 'Mot de passe oublié'),
        form('Recevoir un lien', [email()], async (data) => {
          await supa.recover(data.get('email'));
          toast('Si un compte existe à cette adresse, un lien vient d’être envoyé.');
        }),
        link('Retour', 'login'));
    }
  };
  draw();
  return box;
}

// Compte créé mais pas encore rattaché à une délégation.
function joinView() {
  return h('section', { class: 'auth card' },
    form('Rejoindre', [
      field('Nom affiché', input('name', { required: true, maxlength: 60, autocomplete: 'name' })),
      field('Code d’inscription remis par le Bureau', input('code', { required: true, autocomplete: 'off' })),
      field('Mon rôle dans la délégation', select('role', seatOptions())),
    ], async (data) => { await join(data); location.hash = '#/delegation'; await start(); }),
    h('p', { class: 'row' }, action('Se déconnecter', leave, 'link'), action('Supprimer mon compte', removeAccount, 'link')));
}

function passwordView() {
  return h('section', { class: 'auth card' },
    form('Enregistrer', [field('Mot de passe (10 caractères au moins)', input('password', PASSWORD))], async (data) => {
      await supa.newPassword(data.get('password'));
      recovering = false;
      toast('Mot de passe enregistré.');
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
  if (!confirm('Supprimer définitivement votre compte ? Vos textes déjà publiés restent, sans votre nom.')) return;
  await supa.rpc('delete_account');
  supa.forget();
  me = null;
  location.hash = '#/';
  await render();
  toast('Compte supprimé.');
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
  const space = me?.user ? '#/delegation' : '#/connexion';
  return [
    h('section', { class: 'intro' }, h('div', { class: 'intro-inner' },
      h('div', {}, h('h1', {}, 'Consilium, la simulation diplomatique de l’ESCLD'),
        h('p', {}, 'Les membres de l’association représentent des délégations et réagissent à l’actualité internationale, comme dans une instance européenne : on débat, on négocie, on signe ou on refuse.'),
        h('p', { class: 'intro-motto' }, 'Du droit naissent les voix qui rapprochent les nations.'),
        h('div', { class: 'hero-actions' }, h('a', { class: 'button', href: '#/actualite' }, 'Suivre l’actualité'),
          h('a', { class: 'button button-outline', href: space }, me?.user ? 'Ma délégation' : 'Se connecter'))),
      h('img', { src: 'logo-escld.svg', alt: 'Emblème de l’ESCLD', width: 270, height: 270 }))),
    block('', head('Actualités', '#/actualite', 'Toute l’actualité'), h('div', { class: 'news-grid' },
      h('article', { class: 'news-pub' },
        h('div', { class: 'news-meta' }, latest ? 'Dernier dossier ouvert' : 'Dossiers'),
        h('h3', {}, latest ? h('a', { href: '#/actualite' }, latest.title) : 'Aucun dossier ouvert pour le moment'),
        h('p', {}, latest ? latest.summary : 'Les événements soumis aux délégations seront annoncés ici.'),
        latest && h('p', { class: 'news-info' }, `${latest.positions.length} position(s) adoptée(s)`)),
      h('aside', { class: 'news-events' }, h('h3', {}, 'En temps réel'),
        h('p', {}, 'La simulation ne repose pas sur des scénarios inventés : le fil de l’actualité internationale est relevé toutes les heures.')))),
    block('block-tint', h('div', { class: 'about-grid' },
      h('div', {}, h('h2', {}, 'Le projet'),
        h('p', {}, 'Le Bureau ouvre un dossier sur un événement international. Chaque délégation délibère, échange avec les autres, puis se prononce.'),
        h('p', {}, 'Face à une attaque des États-Unis sur Cuba, par exemple, une délégation peut publier une déclaration qui la déplore.'),
        h('a', { class: 'text-link', href: space }, 'Espace des délégations')),
      facts([['Membres par délégation', '3'], ['Rôles', 'À égalité'], ['Pour engager la délégation', '2 voix sur 3'], ['Actualité relevée', 'Chaque heure']]))),
    block('', head('Trois membres, à parts égales'),
      h('p', {}, 'Aucun ne dirige les autres : les rôles se distinguent par leur mission, pas par leur pouvoir.'),
      rows(SEATS.map(([, name, mission]) => [space, name, mission]))),
  ];
}

// ---- Actualité (publique ; les membres y prennent position) ----
async function newsView() {
  const member = Boolean(me?.user?.delegationId);
  const bureau = me?.user?.role === 'bureau';
  const [dossiers, drafts, wire] = await Promise.all([
    supa.configured ? supa.open('public_news') : [],
    member ? api('drafts') : [],
    fetch('actualites.json', { cache: 'no-cache' }).then((res) => res.json()).catch(() => ({ items: [] })),
  ]);
  const openDossier = async (data) => { await api('news', data); await render(); toast('Dossier ouvert.'); };

  const positionPanel = (n) => {
    if (!member || n.closed || n.positions.some((p) => p.delegation === myDelegation().name)) return null;
    const draft = drafts.find((d) => d.newsId === n.id);
    const text = area('body', { required: true, maxlength: 1500, rows: 3 });
    if (draft) text.value = draft.body;
    return h('div', { class: 'draft' },
      draft && h('div', {}, h('p', { class: 'meta' }, `Proposition de ${draft.author}, en attente d’un deuxième accord`),
        h('p', { class: 'text' }, h('strong', {}, `${POSITIONS[draft.stance]} : `), draft.body),
        !draft.mine && action('Approuver et publier', async () => {
          if (!confirm('Publier cette position au nom de votre délégation ? Elle sera définitive.')) return;
          await api(`positions/${draft.id}`, { version: draft.version });
          await render();
        })),
      h('details', {}, h('summary', {}, draft ? 'Proposer un autre texte' : 'Proposer une position'), form('Proposer à ma délégation', [
        field('Ma délégation…', select('stance', Object.entries(POSITIONS), draft?.stance)),
        field('Déclaration', text),
      ], async (data) => { await api(`news/${n.id}/position`, Object.fromEntries(data)); await render(); })));
  };

  return [
    title('Actualité', 'Les dossiers ouverts aux délégations et le fil de l’actualité internationale.'),
    h('div', { class: 'columns' },
      h('section', {}, h('h2', {}, 'À l’ordre du jour'),
        bureau && h('details', { class: 'card' }, h('summary', {}, 'Ouvrir un dossier'), form('Ouvrir', [
          field('Titre', input('title', { required: true, maxlength: 200 })),
          field('Résumé', area('summary', { required: true, maxlength: 2000 })),
          field('Lien vers la source (facultatif)', input('url', { type: 'url' })),
          field('Source', input('source', { maxlength: 80 })),
        ], (data) => openDossier(Object.fromEntries(data)))),
        dossiers.length ? dossiers.map((n) => h('article', { class: 'card dossier' },
          h('div', { class: 'row' }, h('span', { class: 'meta' }, when(n.at)), h('span', { class: 'tag' }, n.closed ? 'Clos' : 'Ouvert')),
          h('h3', {}, n.title), h('p', { class: 'text' }, n.summary),
          n.url && h('p', {}, h('a', { href: n.url, target: '_blank', rel: 'noopener noreferrer' }, `Lire la source${n.source ? ` : ${n.source}` : ''} ↗`)),
          n.positions.map((p) => h('blockquote', { class: `position ${p.stance}` }, h('strong', {}, `${p.delegation} · ${POSITIONS[p.stance]}`), h('p', { class: 'text' }, p.body))),
          positionPanel(n),
          bureau && !n.closed && action('Clore le dossier', async () => { if (confirm('Clore ce dossier ?')) { await api(`news/${n.id}/close`, {}); await render(); } }, 'link'),
        )) : empty('Aucun dossier ouvert pour le moment.'),
        h('p', { class: 'meta' }, 'Positions prises dans le cadre d’une simulation étudiante : elles n’engagent aucun État.')),
      h('aside', {}, h('h2', {}, 'Le fil'),
        wire.items.length ? wire.items.map((item) => h('article', { class: 'wire' },
          h('div', { class: 'meta' }, when(item.at)),
          h('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer' }, item.title),
          bureau && action('Ouvrir un dossier', async () => {
            if (confirm(`Ouvrir le dossier « ${item.title} » ?`)) await openDossier({ title: item.title, summary: item.summary || item.title, url: item.url, source: wire.source });
          }, 'link'))) : empty('Le fil est indisponible.'),
        wire.source && h('p', { class: 'meta' }, `Source : ${wire.source}. Relevé le ${when(wire.updated)}.`))),
  ];
}

// ---- Ma délégation : ressources et membres ----
async function homeView() {
  const [resources, documents] = await Promise.all([api('resources'), api('documents')]);
  const delegation = myDelegation();
  const waiting = documents.filter((d) => !d.closed && d.parties.some((p) => p.delegationId === me.user.delegationId && !p.decision));
  const list = resources.map((r) => h('article', { class: 'card' },
    h('div', { class: 'row' }, h('h3', {}, r.title), h('span', { class: 'tag' }, r.delegation || 'Toutes les délégations')),
    r.body && h('p', { class: 'text' }, r.body),
    r.url && h('p', {}, h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.url)),
    r.fileName && h('p', {}, action(`Télécharger ${r.fileName}`, () => download(r), 'link')),
    h('div', { class: 'row meta' }, `${r.author}, ${when(r.at)}`,
      r.canDelete && action('Retirer', async () => { if (confirm(`Retirer « ${r.title} » ?`)) { await api(`resources/${r.id}/delete`, {}); await render(); } }, 'link')),
  ));

  const add = form('Ajouter', [
    field('Titre', input('title', { required: true, maxlength: 160 })),
    field('Description', area('body')),
    field('Lien (facultatif)', input('url', { type: 'url', placeholder: 'https://' })),
    field('Fichier (facultatif, 2 Mo au plus)', input('file', { type: 'file' })),
    isBureau() && field('Destinataire', select('delegationId', [['', 'Toutes les délégations'], ...me.delegations.map((d) => [d.id, d.name])])),
  ].filter(Boolean), async (data) => {
    const body = Object.fromEntries(data);
    const file = data.get('file');
    delete body.file;
    if (file?.size) {
      if (file.size > 2 * 1024 * 1024) throw new Error('Le fichier doit peser au plus 2 Mo.');
      const url = await new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(file); });
      body.file = { name: file.name, data: url.slice(url.indexOf(',') + 1) };
    }
    await api('resources', body);
    await render();
  });

  return [
    title(delegation ? `Délégation : ${delegation.name}` : 'Bureau du Consilium', `${me.user.name}, ${ROLES[me.user.role]}`),
    waiting.length > 0 && h('p', { class: 'notice' }, h('a', { href: '#/documents' }, `${waiting.length} document(s) attendent la décision de votre délégation.`)),
    h('div', { class: 'columns' },
      h('section', {}, h('h2', {}, 'Ressources'), list.length ? list : empty('Aucune ressource pour le moment.')),
      h('aside', {},
        delegation && h('div', { class: 'card' }, h('h2', {}, 'La délégation'), h('ul', { class: 'seats' }, SEATS.map(([role, label, mission]) => {
          const holder = me.members.find((m) => m.role === role);
          return h('li', {}, h('strong', {}, label), h('span', {}, holder ? holder.name : 'Siège libre'), h('div', { class: 'meta' }, mission));
        })), h('p', { class: 'meta' }, 'Mêmes droits pour les trois. Signatures et prises de position : 2 voix sur 3.')),
        h('details', { class: 'card' }, h('summary', {}, 'Ajouter une ressource'), add),
        h('p', {}, action('Supprimer mon compte', removeAccount, 'link')),
      ),
    ),
  ];
}

// ---- Documents ----
function hemicycle(parties) {
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const order = { signe: 0, attente: 1, refuse: 2 };
  const seats = parties.map((p) => ({ ...p, state: p.decision || 'attente' })).sort((a, b) => order[a.state] - order[b.state]);
  const svg = make('svg', { viewBox: '0 0 400 215', class: 'hemicycle', role: 'img', 'aria-label': 'Hémicycle des décisions' });
  // Chaque délégation occupe une rangée de sièges le long d'un même rayon.
  seats.forEach((seat, i) => {
    const angle = Math.PI - (Math.PI * (i + 0.5)) / seats.length;
    for (const radius of [100, 135, 170]) {
      const circle = make('circle', { cx: 200 + radius * Math.cos(angle), cy: 200 - radius * Math.sin(angle), r: Math.min(13, (radius * 1.4) / seats.length), class: `seat ${seat.state}` });
      const tip = make('title', {});
      tip.textContent = `${seat.delegation} : ${DECISIONS[seat.state]}`;
      circle.append(tip);
      svg.append(circle);
    }
  });
  return svg;
}

async function documentsView(id) {
  const documents = await api('documents');
  const newDoc = isBureau() && h('details', { class: 'card' }, h('summary', {}, 'Nouveau document à signer'), form('Soumettre aux délégations', [
    field('Titre', input('title', { required: true, maxlength: 160 })),
    field('Texte', area('body', { required: true, rows: 10 })),
    h('fieldset', {}, h('legend', {}, 'Délégations concernées'), me.delegations.map((d) => h('label', { class: 'check' }, input('d', { type: 'checkbox', value: d.id, checked: true }), d.name))),
  ], async (data) => {
    const { id: created } = await api('documents', { title: data.get('title'), body: data.get('body'), delegationIds: data.getAll('d') });
    location.hash = `#/documents/${created}`;
  }));

  if (!id) {
    return [
      title('Documents', 'Résolutions, traités et déclarations soumis à la signature.'),
      newDoc,
      documents.length ? documents.map((d) => {
        const count = (state) => d.parties.filter((p) => (p.decision || 'attente') === state).length;
        return h('a', { class: 'card item', href: `#/documents/${d.id}` }, h('h3', {}, d.title),
          h('div', { class: 'row meta' }, `${count('signe')} signé(s), ${count('refuse')} refus, ${count('attente')} en attente`, d.closed ? h('span', { class: 'tag' }, 'Clos') : null));
      }) : empty('Aucun document pour le moment.'),
    ];
  }

  const doc = documents.find((d) => d.id === Number(id));
  if (!doc) return empty('Document introuvable.');
  const mine = doc.parties.find((p) => p.delegationId === me.user.delegationId);
  const reason = area('reason', { rows: 3, maxlength: 1000 });
  const vote = async (choice) => {
    await api(`documents/${doc.id}/decision`, { choice, reason: reason.value });
    await render();
  };
  const ballots = doc.votes.length > 0 && h('ul', { class: 'votes' }, doc.votes.map((v) => h('li', {},
    h('span', { class: `dot ${v.choice}` }), h('strong', {}, v.author), v.choice === 'signe' ? ' vote pour la signature' : ' vote pour le refus')));
  let panel = null;
  if (mine?.decision) panel = h('p', { class: 'notice' }, `Votre délégation a ${mine.decision === 'signe' ? 'signé' : 'refusé de signer'} ce document.`);
  else if (mine && !doc.closed) {
    panel = h('div', { class: 'card' }, h('h2', {}, 'Vote de votre délégation'),
      h('p', { class: 'meta' }, 'Deux voix identiques sur trois engagent la délégation, définitivement. Vous pouvez changer votre vote avant.'),
      ballots, field('Motif (obligatoire pour un refus)', reason),
      h('div', { class: 'row start' }, action('Voter pour signer', () => vote('signe')), action('Voter pour refuser', () => vote('refuse'), 'danger')));
  }

  return [
    h('p', {}, h('a', { href: '#/documents' }, '← Tous les documents')),
    title(doc.title, doc.closed ? 'Signature close' : 'Ouvert à la signature'),
    h('div', { class: 'columns' },
      h('section', {}, h('article', { class: 'card paper text' }, doc.body), panel),
      h('aside', {}, h('div', { class: 'card' }, h('h2', {}, 'Hémicycle'), hemicycle(doc.parties),
        h('ul', { class: 'votes' }, doc.parties.map((p) => h('li', {}, h('span', { class: `dot ${p.decision || 'attente'}` }), h('strong', {}, p.delegation), ` ${DECISIONS[p.decision || 'attente']}`,
          p.at && h('div', { class: 'meta' }, when(p.at)), p.reason && h('div', { class: 'text' }, p.reason))))),
        isBureau() && !doc.closed && action('Clore la signature', async () => { if (confirm('Clore la signature de ce document ?')) { await api(`documents/${doc.id}/close`, {}); await render(); } }, 'ghost'),
      ),
    ),
  ];
}

// Actualise une liste toutes les 4 secondes sans toucher au formulaire en cours de saisie.
function live(container, load, draw) {
  let last = '';
  const refresh = async () => {
    const data = await load();
    const next = JSON.stringify(data);
    if (next === last) return;
    last = next;
    const nodes = draw(data);
    container.replaceChildren(...(nodes.length ? nodes : [empty('Rien pour le moment.')]));
    container.scrollTop = container.scrollHeight;
  };
  poll = setInterval(() => refresh().catch(() => {}), 4000);
  return refresh;
}

// ---- Messages ----
async function messagesView(id) {
  if (!me.user.delegationId) return [title('Messages'), empty('Les messages sont privés entre délégations : le Bureau n’y a pas accès.')];
  const others = me.delegations.filter((d) => d.id !== me.user.delegationId);
  const other = others.find((d) => d.id === Number(id));
  const menu = h('nav', { class: 'card list', 'aria-label': 'Délégations' }, others.map((d) => h('a', { href: `#/messages/${d.id}`, 'aria-current': other?.id === d.id ? 'page' : null }, d.name)));
  let thread = empty('Choisissez une délégation à qui écrire.');
  if (other) {
    const box = h('div', { class: 'thread', 'aria-live': 'polite' });
    const refresh = live(box, () => api(`messages/${other.id}`), (messages) => messages.map((m) => h('div', { class: `message ${m.fromId === me.user.delegationId ? 'mine' : ''}` },
      h('div', { class: 'meta' }, `${m.author}, ${when(m.at)}`), h('div', { class: 'text' }, m.body))));
    thread = h('div', { class: 'card' }, h('h2', {}, `Échange avec : ${other.name}`), box,
      form('Envoyer', [field('Message', area('body', { required: true, maxlength: 4000, rows: 3 }))], async (data, node) => {
        await api(`messages/${other.id}`, { body: data.get('body') });
        node.reset();
        await refresh();
      }));
    await refresh();
  }
  return [title('Messages', 'Diplomatie de couloir : seuls les membres des deux délégations lisent l’échange.'), h('div', { class: 'columns reverse' }, menu, h('section', {}, thread))];
}

// ---- Débats ----
async function debatesView(id) {
  if (!id) {
    const debates = await api('debates');
    return [
      title('Débats', 'Les séances ouvertes par la présidence.'),
      isBureau() && h('details', { class: 'card' }, h('summary', {}, 'Ouvrir un débat'), form('Ouvrir la séance', [
        field('Sujet', input('title', { required: true, maxlength: 160 })),
        field('Présentation', area('body', { required: true })),
      ], async (data) => { const r = await api('debates', Object.fromEntries(data)); location.hash = `#/debats/${r.id}`; })),
      debates.length ? debates.map((d) => h('a', { class: 'card item', href: `#/debats/${d.id}` }, h('h3', {}, d.title),
        h('div', { class: 'row meta' }, `${d.count} intervention(s)`, h('span', { class: 'tag' }, d.closed ? 'Clos' : 'En séance')))) : empty('Aucun débat pour le moment.'),
    ];
  }
  const { debate } = await api(`debates/${id}`);
  const box = h('div', { class: 'thread tall', 'aria-live': 'polite' });
  const refresh = live(box, async () => (await api(`debates/${id}`)).speeches, (speeches) => speeches.map((s) => h('article', { class: `speech ${s.stance}` },
    h('div', { class: 'row' }, h('strong', {}, s.delegation || 'Présidence'), h('span', { class: `tag ${s.stance}` }, STANCES[s.stance])),
    h('div', { class: 'text' }, s.body), h('div', { class: 'meta' }, `${s.author}, ${when(s.at)}`))));
  await refresh();
  return [
    h('p', {}, h('a', { href: '#/debats' }, '← Tous les débats')),
    title(debate.title, debate.closed ? 'Débat clos' : 'En séance'),
    h('p', { class: 'card text' }, debate.body),
    box,
    !debate.closed && h('div', { class: 'card' }, form('Prendre la parole', [
      !isBureau() && field('Position', select('stance', [['pour', 'Pour'], ['contre', 'Contre'], ['neutre', 'Neutre']], 'neutre')),
      field('Intervention', area('body', { required: true, maxlength: 4000 })),
    ].filter(Boolean), async (data, node) => {
      await api(`debates/${id}/speeches`, Object.fromEntries(data));
      node.querySelector('textarea').value = '';
      await refresh();
    })),
    isBureau() && !debate.closed && action('Clore le débat', async () => { if (confirm('Clore ce débat ?')) { await api(`debates/${id}/close`, {}); await render(); } }, 'ghost'),
  ];
}

// ---- Bureau ----
async function bureauView() {
  const data = await api('admin');
  return [
    title('Bureau', 'Délégations, codes d’inscription et rôles.'),
    h('div', { class: 'card' }, h('h2', {}, 'Délégations'),
      h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Délégation'), h('th', {}, 'Code d’inscription'), h('th', {}))),
        h('tbody', {}, data.delegations.map((d) => h('tr', {}, h('td', {}, d.name), h('td', {}, h('code', {}, d.code)),
          h('td', {}, action('Nouveau code', async () => { if (confirm(`Changer le code de ${d.name} ? L’ancien ne fonctionnera plus.`)) { await api(`admin/delegations/${d.id}/code`, {}); await render(); } }, 'link')))))),
      form('Créer la délégation', [field('Nom', input('name', { required: true, maxlength: 60 }))], async (f) => { await api('admin/delegations', Object.fromEntries(f)); await start(); }),
      h('p', { class: 'meta' }, 'Code réservé aux membres du Bureau : ', h('code', {}, data.bureauCode))),
    h('div', { class: 'card' }, h('h2', {}, 'Membres'), data.users.filter((u) => u.role !== 'bureau').map((u) => {
      const where = select('delegationId', data.delegations.map((d) => [d.id, d.name]), u.delegationId);
      const role = select('role', seatOptions(), u.role);
      where.setAttribute('aria-label', `Délégation de ${u.name}`);
      role.setAttribute('aria-label', `Rôle de ${u.name}`);
      return h('div', { class: 'member' }, h('div', {}, u.name, h('div', { class: 'meta' }, u.email)), where, role,
        action('Enregistrer', async () => { await api(`admin/users/${u.id}`, { delegationId: where.value, role: role.value }); toast('Enregistré.'); await render(); }, 'ghost'));
    })),
  ];
}

const VIEWS = { '': welcomeView, actualite: newsView, delegation: homeView, documents: documentsView, messages: messagesView, debats: debatesView, bureau: bureauView };
const PUBLIC = ['', 'actualite'];
let turn = 0;

function menu(section) {
  const member = me?.user;
  const links = [['', 'Accueil'], ['actualite', 'Actualité'],
    member && ['delegation', member.role === 'bureau' ? 'Le Bureau' : 'Ma délégation'], member && ['documents', 'Documents'],
    member && ['messages', 'Messages'], member && ['debats', 'Débats'], member?.role === 'bureau' && ['bureau', 'Gestion']].filter(Boolean);
  nav.replaceChildren(...links.map(([key, label]) => h('a', { href: `#/${key}`, 'aria-current': key === section ? 'page' : null }, label)),
    member ? action('Se déconnecter', leave) : h('a', { class: 'nav-cta', href: '#/connexion', 'aria-current': section === 'connexion' ? 'page' : null }, 'Se connecter'));
}

async function render() {
  clearInterval(poll);
  const current = ++turn;
  const [, section = '', id] = location.hash.split('/');
  menu(section);
  nav.classList.remove('is-open');
  toggle.setAttribute('aria-expanded', 'false');
  // Les bandeaux de titre restent pleine largeur ; le reste va dans une section, comme sur escld.eu.
  const show = (content, wide) => {
    if (current !== turn) return;
    const nodes = [content].flat().filter(Boolean);
    if (wide) return main.replaceChildren(...nodes);
    const banner = nodes.filter((n) => n.classList.contains('page-hero'));
    main.replaceChildren(...banner, h('div', { class: 'section page' }, h('div', { class: 'section-inner' }, nodes.filter((n) => !banner.includes(n)))));
  };
  // Les pages publiques s'affichent pour tout le monde ; les autres demandent un compte rattaché.
  if (recovering) return show([title('Nouveau mot de passe'), passwordView()]);
  if (!PUBLIC.includes(section)) {
    if (!supa.configured) return show(h('p', { class: 'notice' }, 'L’espace des délégations n’est pas encore ouvert.'));
    if (!me) return show([title('Espace des délégations', 'Réservé aux membres de l’ESCLD inscrits dans une délégation.'), authView()]);
    if (!me.user) return show([title('Rejoindre ma délégation', 'Avec le code remis par le Bureau.'), joinView()]);
    if (section === 'connexion') { location.hash = '#/delegation'; return; }
  }
  try {
    show(await (VIEWS[section] || welcomeView)(id), section === '');
  } catch (error) {
    if (error.status === 401) { supa.forget(); me = null; await render(); } else toast(error.message);
  }
}

async function start() {
  me = null;
  if (supa.configured && supa.signedIn()) {
    try { me = await api('me'); } catch (error) { if (error.status === 401) supa.forget(); else toast(error.message); }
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
