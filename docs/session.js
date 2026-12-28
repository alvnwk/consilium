// Traités sur modèle, discussions d'alliance, sauvegarde et fin de saison.

// ---- Traités ----
// Le texte fixe du modèle : tous les traités ont la même forme, les délégations n'en remplissent que les blancs.
const TREATY = {
  fr: {
    head: 'Traité de simulation · sans valeur juridique', between: 'Les Parties, représentées par leurs délégations : {p}.', preamble: 'Préambule',
    open: 'Les Parties au présent Traité, ci-après dénommées « les Parties »,', charter: 'Réaffirmant leur attachement aux buts et aux principes de la Charte des Nations Unies et à l’égalité souveraine des États,',
    agreed: 'Sont convenues de ce qui suit :', article: 'Article {n}', first: 'Article premier', blank: '………………………………',
    a1: 'Objet', a2: 'Engagements', a3: 'Bonne foi', t3: 'Les Parties exécutent de bonne foi les engagements contractés au titre du présent Traité (pacta sunt servanda).',
    a4: 'Règlement des différends', t4: 'Tout différend relatif à l’interprétation ou à l’application du présent Traité est réglé par la négociation. À défaut d’accord, il est porté devant le Bureau du Consilium.',
    a5: 'Entrée en vigueur', t5: 'Le présent Traité entre en vigueur à la date à laquelle toutes les Parties l’ont signé, chacune par l’accord de deux de ses membres.',
    a6: 'Durée et dénonciation', t6: 'Le présent Traité est conclu pour une durée de {n} mois. Toute Partie peut s’en retirer à tout moment par notification aux autres Parties ; il devient caduc s’il ne lie plus au moins deux Parties.',
    a7: 'Publicité', open7: 'Le présent Traité est rendu public.', secret7: 'Le présent Traité est confidentiel : il n’est communiqué qu’aux Parties.',
    signatures: 'En foi de quoi, les délégations soussignées ont signé le présent Traité.', signed: 'Signé le {d}', attente: 'En attente de signature', refuse: 'A refusé de signer', retire: 'S’est retirée',
    sample: { title: 'Traité de coopération universitaire et de mobilité étudiante', object: 'Le présent Traité a pour objet de renforcer la coopération entre les Parties dans l’enseignement supérieur et de faciliter la mobilité de leurs étudiants.',
      preamble: 'Considérant que la mobilité étudiante contribue à la compréhension mutuelle entre les peuples,\nSoucieuses de garantir aux étudiants en mobilité une protection effective,\nDésireuses de développer des programmes communs de formation,',
      commitments: 'Reconnaître mutuellement les périodes d’études effectuées sur le territoire d’une autre Partie.\nAccorder aux étudiants des autres Parties l’accès à la protection sociale étudiante dans les mêmes conditions qu’à leurs ressortissants.\nRéunir une commission conjointe de suivi au moins une fois tous les six mois.', months: 24 },
  },
  en: {
    head: 'Simulation treaty · no legal value', between: 'The Parties, represented by their delegations: {p}.', preamble: 'Preamble',
    open: 'The Parties to this Treaty, hereinafter referred to as “the Parties”,', charter: 'Reaffirming their commitment to the purposes and principles of the Charter of the United Nations and to the sovereign equality of States,',
    agreed: 'Have agreed as follows:', article: 'Article {n}', first: 'Article 1', blank: '………………………………',
    a1: 'Object', a2: 'Undertakings', a3: 'Good faith', t3: 'The Parties shall perform in good faith the undertakings made under this Treaty (pacta sunt servanda).',
    a4: 'Settlement of disputes', t4: 'Any dispute concerning the interpretation or application of this Treaty shall be settled by negotiation. Failing agreement, it shall be brought before the Board of the Consilium.',
    a5: 'Entry into force', t5: 'This Treaty shall enter into force on the date on which all Parties have signed it, each with the approval of two of its members.',
    a6: 'Duration and withdrawal', t6: 'This Treaty is concluded for a period of {n} months. Any Party may withdraw at any time by notifying the others; it lapses if it no longer binds at least two Parties.',
    a7: 'Publicity', open7: 'This Treaty is made public.', secret7: 'This Treaty is confidential and is communicated to the Parties only.',
    signatures: 'In witness whereof, the undersigned delegations have signed this Treaty.', signed: 'Signed on {d}', attente: 'Awaiting signature', refuse: 'Refused to sign', retire: 'Withdrew',
    sample: { title: 'Treaty on university cooperation and student mobility', object: 'The object of this Treaty is to strengthen cooperation between the Parties in higher education and to facilitate the mobility of their students.',
      preamble: 'Considering that student mobility contributes to mutual understanding between peoples,\nMindful of the need to guarantee effective protection to students abroad,\nDesiring to develop joint study programmes,',
      commitments: 'To recognise periods of study completed in the territory of another Party.\nTo grant students of the other Parties access to student social protection on the same terms as their own nationals.\nTo convene a joint monitoring committee at least once every six months.', months: 24 },
  },
};
const model = () => TREATY[LANG === 'en' ? 'en' : 'fr'];
const TREATY_STATUS = { propose: t('Proposé'), vigueur: t('En vigueur'), rejete: t('Rejeté'), caduc: t('Caduc'), expire: t('Expiré') };
const lines = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);

// Le document, identique pour tous : brouillon (parties sans statut) ou traité enregistré.
function treatyDocument(x) {
  const m = model();
  const names = x.parties.map((p) => p.name);
  const list = names.length ? names.join(', ') : m.blank;
  const article = (n, name, ...body) => [h('h4', {}, `${n === 1 ? m.first : m.article.replace('{n}', n)} · ${name}`), ...body];
  return h('article', { class: 'card treaty' },
    h('p', { class: 'treaty-head' }, m.head), h('h3', {}, x.title || m.blank), h('p', { class: 'treaty-parties' }, m.between.replace('{p}', list)),
    h('h4', {}, m.preamble), h('p', {}, m.open), h('p', {}, m.charter), lines(x.preamble).length ? lines(x.preamble).map((l) => h('p', {}, l)) : h('p', {}, m.blank), h('p', {}, m.agreed),
    article(1, m.a1, h('p', { class: 'text' }, x.object || m.blank)),
    article(2, m.a2, h('ol', {}, (lines(x.commitments).length ? lines(x.commitments) : [m.blank]).map((l) => h('li', {}, l)))),
    article(3, m.a3, h('p', {}, m.t3)), article(4, m.a4, h('p', {}, m.t4)), article(5, m.a5, h('p', {}, m.t5)),
    article(6, m.a6, h('p', {}, m.t6.replace('{n}', x.months || '…'))), article(7, m.a7, h('p', {}, x.public ? m.open7 : m.secret7)),
    h('p', { class: 'treaty-end' }, m.signatures),
    h('div', { class: 'signatures' }, x.parties.map((p) => h('div', {}, h('strong', {}, `${flag(delegationById(p.delegationId))} ${p.name}`),
      h('span', {}, p.status === 'signe' ? m.signed.replace('{d}', new Date(p.at).toLocaleDateString(LANG)) : m[p.status] || m.attente)))));
}

function treatyForm() {
  const m = model();
  const others = me.delegations.filter((d) => d.id !== me.user.delegationId);
  const preview = h('div', {});
  const draft = (data) => ({ title: data.get('title').trim(), object: data.get('object').trim(), preamble: data.get('preamble'), commitments: data.get('commitments'),
    months: Number(data.get('months')) || 0, public: data.get('public') === '1',
    parties: [myDelegation(), ...others.filter((d) => data.getAll('party').includes(String(d.id)))].map((d) => ({ delegationId: d.id, name: d.name })) });
  const node = form(t('Signer et envoyer'), [
    field(t('Intitulé du traité'), input('title', { required: true, maxlength: 160, placeholder: m.sample.title })),
    h('fieldset', {}, h('legend', {}, t('Autres Parties')), others.map((d) => h('label', { class: 'check' }, input('party', { type: 'checkbox', value: d.id }), `${flag(d)} ${d.name}`))),
    field(t('Considérants (un par ligne)'), area('preamble', { required: true, maxlength: 3000, rows: 4, placeholder: m.sample.preamble })),
    field(t('Objet (article premier)'), area('object', { required: true, maxlength: 2000, rows: 3, placeholder: m.sample.object })),
    field(t('Engagements (un par ligne)'), area('commitments', { required: true, maxlength: 6000, rows: 5, placeholder: m.sample.commitments })),
    field(t('Durée en mois'), input('months', { type: 'number', required: true, min: 1, max: 60, value: 12 })),
    field(t('Publicité'), select('public', [['1', t('Traité public')], ['0', t('Traité secret')]], '1')),
  ], async (data) => {
    const x = draft(data);
    await decide('treaties', { ...x, parties: data.getAll('party').map(Number) });
    await render();
  });
  const update = () => preview.replaceChildren(treatyDocument(draft(new FormData(node))));
  node.addEventListener('input', update);
  update();
  const sample = { ...m.sample, public: true, parties: [{ name: 'France' }, { name: LANG === 'en' ? 'Italy' : 'Italie' }] };
  return [
    h('details', { class: 'card' }, h('summary', {}, t('Lire un exemple de traité rempli')), treatyDocument(sample)),
    others.length > 0 && h('details', { class: 'card' }, h('summary', {}, t('Rédiger un traité')),
      h('p', { class: 'meta' }, t('Remplissez le modèle. Il faut l’accord de deux membres sur trois pour l’envoyer, puis celui de chaque autre Partie.')),
      action(t('Préremplir avec l’exemple'), () => {
        for (const [key, value] of Object.entries(m.sample)) node.elements[key].value = value;
        update();
      }, 'ghost'),
      node, h('h3', {}, t('Aperçu')), preview),
  ];
}

async function treatiesView(id) {
  const all = await api('treaties').catch(() => null);
  const heading = title(t('Traités'), t('Des engagements rédigés par les délégations, sur un modèle commun.'));
  if (!all) return [heading, empty(t('Les traités ne sont pas encore disponibles.'))];
  const seat = me.user.delegationId;
  const motions = seat ? (await api('motions')).filter((m) => m.action.startsWith('treaty-')) : [];
  const describe = ({ action: kind, payload: x }) => {
    const name = x.title || all.find((tr) => tr.id === x.treaty)?.title || '';
    if (kind === 'treaty-propose') return t('envoyer le traité « {n} »', { n: name });
    if (kind === 'treaty-denounce') return t('se retirer du traité « {n} »', { n: name });
    return t(x.accept ? 'signer le traité « {n} »' : 'refuser le traité « {n} »', { n: name });
  };
  const run = (path, body) => async () => { await decide(path, body); await render(); };
  const one = all.find((x) => x.id === Number(id));

  if (one) {
    const mine = one.parties.find((p) => p.delegationId === seat);
    return [
      h('p', {}, h('a', { href: '#/traites' }, t('← Tous les traités'))),
      title(one.title, TREATY_STATUS[one.status]),
      motionList(motions.filter((m) => m.payload.treaty === one.id), describe),
      treatyDocument(one),
      mine?.status === 'signe' && one.status === 'vigueur' && reportForm(one),
      mine?.status === 'attente' && one.status === 'propose' && h('div', { class: 'row start' },
        action(t('Signer le traité'), run(`treaties/${one.id}/answer`, { accept: true })), action(t('Refuser'), run(`treaties/${one.id}/answer`, { accept: false }), 'danger')),
      mine?.status === 'signe' && ['propose', 'vigueur'].includes(one.status) && action(one.status === 'propose' ? t('Retirer la proposition') : t('Se retirer du traité'),
        async () => { if (confirm(t('Se retirer de ce traité ?'))) await run(`treaties/${one.id}/denounce`, {})(); }, 'ghost'),
    ];
  }
  return [
    heading,
    motionList(motions, describe),
    seat && treatyForm(),
    all.length ? all.map((x) => h('a', { class: 'card item', href: `#/traites/${x.id}` }, h('h3', {}, x.title),
      h('div', { class: 'row meta' }, `${x.parties.map((p) => p.name).join(', ')} · ${x.public ? t('Traité public') : t('Traité secret')}`, h('span', { class: 'tag' }, TREATY_STATUS[x.status]))))
      : empty(t('Aucun traité pour le moment.')),
  ];
}

// ---- Discussion d'alliance ----
async function allianceChatView(alliance) {
  const box = h('div', { class: 'thread tall', 'aria-live': 'polite' });
  const refresh = live(box, () => api(`alliances/${alliance.id}/chat`), (messages) => messages.map((m) => h('div', { class: `message ${m.delegationId === me.user.delegationId ? 'mine' : ''}` },
    h('div', { class: 'meta' }, who(m.author || t('Compte supprimé'), m.role, delegationById(m.delegationId)), ` ${when(m.at)}`), h('div', { class: 'text' }, m.body))));
  await refresh();
  return [
    h('p', {}, h('a', { href: '#/alliances' }, t('← Toutes les alliances'))),
    title(alliance.name, t('Discussion réservée aux membres de l’alliance.')),
    h('div', { class: 'card' }, box, form(t('Envoyer'), [field(t('Message'), area('body', { required: true, maxlength: 4000, rows: 3 }))], async (data, node) => {
      await api(`alliances/${alliance.id}/chat`, { body: data.get('body') });
      node.reset();
      await refresh();
    })),
  ];
}

// ---- Sauvegarde et fin de saison ----
function saveFile(name, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Un rapport lisible, à ouvrir dans le navigateur puis à imprimer en PDF si besoin.
function report(name, d) {
  const section = (label, items) => h('section', {}, h('h2', {}, label), items.length ? items : h('p', {}, '—'));
  const verdict = (x) => (x.outcome === true ? t('Adopté') : x.outcome === false ? t('Rejeté') : '');
  const labels = (kind, decision) => decisions(kind)[decision || 'attente'];
  const body = h('body', {}, h('h1', {}, `Consilium · ${name}`), h('p', {}, new Date(d.exportedAt).toLocaleString(LANG)),
    section(t('Délégations'), d.delegations.map((g) => h('p', {}, h('strong', {}, g.name), ` : ${g.members.map((m) => `${m.name} (${ROLES[m.role] || m.role})`).join(', ')}`))),
    section(t('Votes et signatures'), d.texts.map((x) => h('div', {}, h('h3', {}, `${x.title} ${verdict(x)}`), h('p', {}, x.body),
      h('ul', {}, (x.parties || []).map((p) => h('li', {}, `${p.delegation} : ${labels(x.kind, p.decision)}${p.reason ? ` (${p.reason})` : ''}`)))))),
    section(t('Positions adoptées'), d.positions.map((p) => h('p', {}, h('strong', {}, `${p.delegation} · ${POSITIONS[p.stance]} · ${p.news}`), h('br'), p.body))),
    section(t('Traités'), d.treaties.map((x) => treatyDocument(x))),
    section(t('Alliances officielles'), d.alliances.map((a) => h('p', {}, h('strong', {}, a.name), ` : ${(a.members || []).join(', ')}`))),
    section(t('Débats'), d.debates.map((x) => h('div', {}, h('h3', {}, x.title), x.speeches.map((s) => h('p', {}, h('strong', {}, `${s.delegation || t('Présidence')} : `), s.body))))),
    section(t('Événements de crise'), d.events.map((e) => h('p', {}, h('strong', {}, e.title), ` : ${e.body}`))),
    section(t('Crises'), (d.dilemmas || []).map((x) => h('p', {}, h('strong', {}, x.title), ` : ${x.choices.map((c) => `${c.name} (${c.choice})`).join(', ')}`))),
    section(t('Sanctions'), (d.sanctionRequests || []).map((x) => h('p', {}, h('strong', {}, `${x.applicant} → ${x.target}`), ` : ${x.status === 'acceptee' ? t('Sanction prononcée') : x.status === 'refusee' ? t('Demande rejetée') : t('En attente du Bureau')}`))),
    section(t('Cour de justice'), (d.cases || []).map((c) => h('p', {}, h('strong', {}, `${c.plaintiff} / ${c.accused} : ${CASE_STATUS[c.status]}`), h('br'), c.ruling))),
    section(t('Indicateurs'), (d.indicators || []).map((x) => h('p', {}, h('strong', {}, x.name), ` : ${Object.entries(INDICATORS).map(([k, label]) => `${label} ${x[k]}`).join(', ')}`))));
  const style = 'body{font-family:Georgia,serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.6;color:#1b2440}h1,h2{border-bottom:2px solid #b8934a;padding-bottom:6px}.signatures{display:flex;gap:30px;flex-wrap:wrap}.signatures div{display:flex;flex-direction:column}';
  return `<!doctype html><html lang="${LANG}"><head><meta charset="utf-8"><title>Consilium</title><style>${style}</style></head>${body.outerHTML}</html>`;
}

async function seasonView() {
  const heading = title(t('Saisons'), t('Sauvegarder les résultats, archiver et repartir à zéro.'));
  const seasons = await api('seasons').catch(() => null);
  if (!seasons) return [heading, empty(t('Cette page est réservée au Bureau disposant de tous les droits.'))];
  const slug = (name) => `consilium-${name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-')}`;
  const exports = (name, load) => h('div', { class: 'row start' },
    action(t('Télécharger le rapport'), async () => saveFile(`${slug(name)}.html`, 'text/html', report(name, await load()))),
    action(t('Télécharger les données (JSON)'), async () => saveFile(`${slug(name)}.json`, 'application/json', JSON.stringify(await load(), null, 2)), 'ghost'));

  return [
    heading,
    h('section', { class: 'card' }, h('h2', {}, t('Saison en cours')),
      h('p', { class: 'meta' }, t('L’export contient les résultats : ni adresses e-mail, ni messages, ni traités secrets, ni alliances cachées.')),
      exports(t('Saison en cours'), () => api('export'))),
    h('section', { class: 'card' }, h('h2', {}, t('Terminer la saison')),
      h('p', {}, t('Les résultats sont archivés, puis les textes, votes, positions, dossiers, messages, débats, alliances, traités, crises et ressources des délégations sont effacés définitivement. Les comptes, délégations, accès et ressources communes restent.')),
      form(t('Archiver et repartir à zéro'), [
        field(t('Nom de la saison'), input('name', { required: true, maxlength: 80 })),
        field(t('Recopiez ce nom pour confirmer'), input('confirm', { required: true, maxlength: 80, autocomplete: 'off' })),
      ], async (data, node) => {
        if (!confirm(t('Effacer définitivement la simulation en cours ?'))) return;
        await api('seasons', { name: data.get('name'), confirm: data.get('confirm') });
        node.reset();
        await render();
        toast(t('Saison archivée.'));
      })),
    h('h2', {}, t('Saisons archivées')),
    seasons.length ? seasons.map((s) => h('article', { class: 'card' }, h('h3', {}, s.name), h('div', { class: 'meta' }, when(s.at)), exports(s.name, () => api(`seasons/${s.id}`))))
      : empty(t('Aucune saison archivée.')),
  ];
}
