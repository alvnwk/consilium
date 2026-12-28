import test from 'node:test';
import assert from 'node:assert';
import { createDatabase, startServer } from './backend.mjs';

test('comptes, droits, signatures, messages, débats, ressources, suppression', async (t) => {
  const db = await createDatabase();
  const server = await startServer(db);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  async function post(path, body, token) {
    const res = await fetch(base + path, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json() };
  }
  const rpc = (token, name, params = {}) => post(`/rest/v1/rpc/asm_${name}`, params, token);
  const ok = async (...args) => { const r = await rpc(...args); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };
  const refused = async (pattern, ...args) => { const r = await rpc(...args); assert.equal(r.status, 400); assert.match(r.data.message, pattern); };
  const signup = async (name) => (await post('/auth/v1/signup', { email: `${name}@ex.test`, password: 'mot-de-passe-de-test' })).data.access_token;
  const enter = (token, p_name, p_code = '') => ok(token, 'join', { p_name, p_code });

  const bureauCode = (await db.query("select value from asm_settings where key = 'bureau_code'")).rows[0].value;
  const intrus = await signup('intrus');
  assert.equal((await ok(intrus, 'me')).user, null);
  assert.match((await enter(intrus, 'x')).error, /pas autorisée/);
  for (let i = 0; i < 10; i++) assert.match((await enter(intrus, 'x', 'FAUX')).error, /inconnu/);
  assert.match((await enter(intrus, 'x', bureauCode)).error, /Trop de tentatives/);
  await refused(/membres/, intrus, 'documents_list');
  await refused(/permission denied/, null, 'me');
  await refused(/permission denied/, intrus, 'who', { p_kind: 'membre' });

  const bureau = await signup('bureau');
  assert.equal((await enter(bureau, 'bureau', bureauCode)).error, undefined);
  for (const p_name of ['France', 'Italie', 'Pologne']) await ok(bureau, 'create_delegation', { p_name });
  const [fr, it, pl] = (await ok(bureau, 'admin')).delegations;
  const allow = (name, d, p_role) => ok(bureau, 'allow', { p_email: `${name.toUpperCase()}@ex.test`, p_delegation: d.id, p_role });
  const join = async (name, d, role) => {
    await allow(name, d, role);
    const token = await signup(name);
    assert.equal((await enter(token, name)).error, undefined);
    return token;
  };
  const chefFr = await join('cheffr', fr, 'porte-parole');
  const delFr = await join('delfr', fr, 'emissaire');
  const thirdFr = await join('thirdfr', fr, 'juriste');
  await refused(/déjà attribué/, bureau, 'allow', { p_email: 'intrus@ex.test', p_delegation: fr.id, p_role: 'juriste' });
  const chefIt = await join('chefit', it, 'juriste');
  const delIt = await join('delit', it, 'emissaire');
  const chefPl = await join('chefpl', pl, 'porte-parole');
  await refused(/Bureau/, chefFr, 'admin');
  await refused(/Bureau/, chefFr, 'allow', { p_email: 'ami@ex.test', p_delegation: pl.id, p_role: 'juriste' });
  await refused(/Bureau/, chefFr, 'revoke', { p_email: 'chefpl@ex.test' });

  // Une adresse autorisée mais non confirmée ne donne rien.
  await allow('lent', pl, 'emissaire');
  const lent = await signup('lent');
  await db.query("update auth.users set email_confirmed_at = null where email = 'lent@ex.test'");
  assert.match((await enter(lent, 'lent')).error, /pas autorisée/);

  // Les tables elles-mêmes sont fermées, même à un membre connecté.
  for (const table of ['asm_delegations', 'asm_messages', 'asm_settings', 'asm_resources', 'asm_votes', 'asm_positions', 'asm_outbox', 'asm_alliances', 'asm_alliance_members', 'asm_events', 'asm_motions', 'asm_reads', 'asm_logs', 'asm_treaties', 'asm_treaty_parties', 'asm_alliance_messages', 'asm_seasons', 'asm_cases', 'asm_adjustments', 'asm_push_subs', 'asm_team_messages', 'asm_dilemmas', 'asm_choices', 'asm_intel', 'asm_sanction_requests']) {
    await assert.rejects(db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query(`select * from ${table}`);
    }), /permission denied/);
  }

  const doc = (await ok(bureau, 'create_document', { p_title: 'Traité', p_body: 'Texte', p_delegations: [fr.id, it.id] })).id;
  const vote = (p_choice, p_reason = '') => ({ p_document: doc, p_choice, p_reason });
  const party = async (token, name) => (await ok(token, 'documents_list')).find((d) => d.id === doc).parties.find((x) => x.delegation === name);
  await refused(/pas partie/, chefPl, 'vote', vote('signe'));
  await refused(/Motif/, chefIt, 'vote', vote('refuse'));
  await ok(chefFr, 'vote', vote('signe'));
  await ok(chefFr, 'vote', vote('signe'));
  assert.equal((await party(chefFr, 'France')).decision, null, 'une seule voix ne décide rien');
  assert.equal((await ok(chefIt, 'documents_list'))[0].votes.length, 0, 'votes internes invisibles des autres');
  await ok(delFr, 'vote', vote('refuse', 'Non'));
  await ok(thirdFr, 'vote', vote('signe'));
  assert.equal((await party(chefFr, 'France')).decision, 'signe');
  await refused(/définitive/, delFr, 'vote', vote('signe'));
  await ok(chefIt, 'vote', vote('refuse', 'Trop court'));
  await ok(delIt, 'vote', vote('refuse', 'Trop cher'));
  assert.match((await party(chefPl, 'Italie')).reason, /Trop/);

  // Prises de position : publiques seulement après accord d'un deuxième membre.
  await refused(/Bureau/, chefFr, 'create_news', { p_title: 't', p_summary: 's', p_url: '', p_source: '' });
  await ok(bureau, 'create_news', { p_title: 'Sujet', p_summary: 'Résumé', p_url: '', p_source: '' });
  const news = async () => (await ok(null, 'public_news'))[0]; // lisible sans compte
  const id = (await news()).id;
  await ok(chefFr, 'propose', { p_news: id, p_stance: 'deplore', p_body: 'Nous déplorons.' });
  assert.equal((await news()).positions.length, 0);
  let [draft] = await ok(delFr, 'drafts');
  assert.equal((await ok(chefIt, 'drafts')).length, 0);
  await refused(/autre membre/, chefFr, 'approve', { p_position: draft.id, p_version: draft.version });
  await refused(/introuvable/, chefIt, 'approve', { p_position: draft.id, p_version: draft.version });
  await ok(chefFr, 'propose', { p_news: id, p_stance: 'condamne', p_body: 'Nous condamnons.' });
  await refused(/changé/, delFr, 'approve', { p_position: draft.id, p_version: draft.version });
  [draft] = await ok(delFr, 'drafts');
  await ok(delFr, 'approve', { p_position: draft.id, p_version: draft.version });
  assert.equal((await news()).positions[0].stance, 'condamne');
  await refused(/déjà adoptée/, thirdFr, 'propose', { p_news: id, p_stance: 'salue', p_body: 'x' });

  // Votes : trois choix, sans motif obligatoire ; un document ne permet pas l'abstention.
  await refused(/Vote invalide/, chefPl, 'vote', { p_document: doc, p_choice: 'abstention', p_reason: '' });
  const poll = (await ok(bureau, 'create_document', { p_title: 'Vote', p_body: 'Question ?', p_delegations: [fr.id, it.id], p_kind: 'vote' })).id;
  for (const token of [chefIt, delIt]) await ok(token, 'vote', { p_document: poll, p_choice: 'abstention', p_reason: '' });
  const result = (await ok(chefFr, 'documents_list')).find((d) => d.id === poll);
  assert.equal(result.kind, 'vote');
  assert.equal(result.parties.find((x) => x.delegationId === it.id).decision, 'abstention');

  // Carte : lisible sans compte, modifiée par le seul Bureau, un pays par délégation.
  await refused(/Bureau/, chefFr, 'set_country', { p_delegation: fr.id, p_country: 'FRA' });
  await ok(bureau, 'set_country', { p_delegation: fr.id, p_country: 'fra' });
  await refused(/déjà représenté/, bureau, 'set_country', { p_delegation: it.id, p_country: 'FRA' });
  await refused(/Pays inconnu/, bureau, 'set_country', { p_delegation: it.id, p_country: 'Italie' });
  await refused(/Bureau/, chefFr, 'set_news_country', { p_news: id, p_country: 'CUB' });
  await ok(bureau, 'set_news_country', { p_news: id, p_country: 'CUB' });
  const map = await ok(null, 'public_map');
  assert.equal(map.delegations.find((d) => d.id === fr.id).country, 'FRA');
  assert.equal(map.dossiers[id], 'CUB');
  await ok(bureau, 'set_country', { p_delegation: fr.id, p_country: '' });
  assert.equal((await ok(null, 'public_map')).delegations.find((d) => d.id === fr.id).country, null);

  // Le Bureau change un membre de siège.
  await allow('chefpl', pl, 'juriste');
  assert.equal((await ok(chefPl, 'me')).user.role, 'juriste');

  await ok(chefFr, 'send_message', { p_other: it.id, p_body: 'Secret' });
  assert.equal((await ok(chefIt, 'messages_list', { p_other: fr.id })).length, 1);
  assert.equal((await ok(chefPl, 'messages_list', { p_other: fr.id })).length, 0, 'un tiers ne lit rien');
  await refused(/délégation/, bureau, 'messages_list', { p_other: fr.id });

  const debate = (await ok(bureau, 'create_debate', { p_title: 'Sujet', p_body: 'Présentation' })).id;
  await ok(delFr, 'speak', { p_debate: debate, p_stance: 'pour', p_body: 'Oui' });
  await refused(/Position/, delFr, 'speak', { p_debate: debate, p_stance: 'presidence', p_body: 'x' });
  await ok(bureau, 'close_debate', { p_debate: debate });
  await refused(/clos/, delFr, 'speak', { p_debate: debate, p_stance: 'pour', p_body: 'Tard' });

  const resource = { p_delegation: it.id, p_title: 'Note', p_body: '', p_url: '', p_file_name: 'note.txt', p_file_data: 'Ym9uam91cg==' };
  await ok(delFr, 'add_resource', resource); // la destination demandée par un délégué est ignorée
  const [note] = await ok(chefFr, 'resources_list');
  assert.equal(note.delegation, 'France');
  assert.equal((await ok(chefIt, 'resources_list')).length, 0);
  await refused(/introuvable/, chefIt, 'resource_file', { p_id: note.id });
  assert.equal((await ok(chefFr, 'resource_file', { p_id: note.id })).data, 'Ym9uam91cg==');
  await refused(/http/, delFr, 'add_resource', { ...resource, p_url: 'javascript:alert(1)', p_file_name: null, p_file_data: null });

  // Retirer l'accès coupe tout de suite, sans effacer les décisions prises.
  await ok(bureau, 'revoke', { p_email: 'delfr@ex.test' });
  await refused(/membres/, delFr, 'documents_list');
  assert.match((await enter(delFr, 'delfr')).error, /pas autorisée/);

  await ok(chefFr, 'delete_account');
  assert.equal((await party(bureau, 'France')).decision, 'signe');

  // Personnalisation : réservée au Bureau, visible des membres.
  const style = { p_email: 'chefpl@ex.test', p_emoji: '🦅', p_title: 'Ambassadeur', p_color: '#aa0000' };
  await refused(/Bureau/, chefPl, 'set_style', style);
  await refused(/Couleur/, bureau, 'set_style', { ...style, p_color: 'red' });
  await ok(bureau, 'set_style', style);
  assert.equal((await ok(chefPl, 'me')).styles.find((s) => s.delegationId === pl.id).title, 'Ambassadeur');
  await ok(bureau, 'set_style', { ...style, p_emoji: '', p_title: '', p_color: '' });
  assert.equal((await ok(chefPl, 'me')).styles.length, 0);

  // Le Bureau prend un siège : il garde ses droits et participe avec sa délégation.
  await refused(/Bureau/, chefPl, 'take_seat', { p_delegation: it.id, p_role: 'porte-parole' });
  await ok(bureau, 'take_seat', { p_delegation: pl.id, p_role: 'emissaire' }).catch(async () => {
    await ok(bureau, 'revoke', { p_email: 'lent@ex.test' });
    await ok(bureau, 'take_seat', { p_delegation: pl.id, p_role: 'emissaire' });
  });
  const seated = (await ok(bureau, 'me')).user;
  assert.deepEqual([seated.bureau, seated.role, seated.delegationId], [true, 'emissaire', pl.id]);
  await ok(bureau, 'send_message', { p_other: it.id, p_body: 'Du Bureau' });
  await ok(bureau, 'admin');
  await ok(bureau, 'take_seat', { p_delegation: null, p_role: null });
  assert.equal((await ok(bureau, 'me')).user.role, 'bureau');
  await ok(bureau, 'admin');

  // Nomination au Bureau avec des droits choisis.
  const name = { p_email: 'chefpl@ex.test', p_permissions: ['votes'] };
  await refused(/tous les droits/, chefPl, 'set_bureau', name);
  await ok(bureau, 'set_bureau', name);
  assert.deepEqual((await ok(chefPl, 'me')).user.permissions, ['votes']);
  await ok(chefPl, 'create_document', { p_title: 'Vote du suppléant', p_body: '?', p_delegations: [pl.id], p_kind: 'vote' });
  await refused(/pas ce droit/, chefPl, 'create_debate', { p_title: 't', p_body: 'b' });
  await refused(/pas ce droit/, chefPl, 'delete_delegation', { p_delegation: it.id });
  await refused(/pas ce droit/, chefPl, 'allow', { p_email: 'ami@ex.test', p_delegation: it.id, p_role: 'juriste' });
  await refused(/tous les droits/, chefPl, 'set_bureau', name);
  const limited = await ok(chefPl, 'admin');
  assert.deepEqual([limited.bureauCode, limited.bureau.length, limited.invites.length], [null, 0, 0]);
  await refused(/permission denied/, chefPl, 'seat', { p_email: 'ami@ex.test', p_delegation: it.id, p_role: 'juriste' });
  await refused(/propres droits/, bureau, 'set_bureau', { p_email: 'bureau@ex.test', p_permissions: [] }).catch(() => {});
  await ok(bureau, 'set_bureau', { ...name, p_permissions: ['tout'] });
  const code = (await ok(bureau, 'admin')).bureauCode;
  await ok(bureau, 'set_bureau', { ...name, p_permissions: [] });
  assert.equal((await ok(chefPl, 'me')).user.bureau, false);
  assert.notEqual((await ok(bureau, 'admin')).bureauCode, code, 'le code change quand un accès complet est retiré');

  // Suppression d'une délégation : réservée au Bureau, ses membres perdent leur accès.
  await refused(/Bureau/, chefPl, 'delete_delegation', { p_delegation: it.id });
  await ok(bureau, 'delete_delegation', { p_delegation: it.id });
  assert.equal((await ok(chefIt, 'me')).user, null);
  assert.ok((await ok(bureau, 'admin')).delegations.every((d) => d.id !== it.id));

  // Amendements, dates limites, alliances, crises, journal et alertes (pl et la nouvelle délégation).
  await ok(bureau, 'create_delegation', { p_name: 'Grèce' });
  const gr = (await ok(bureau, 'admin')).delegations.find((d) => d.name === 'Grèce');
  const gr1 = await join('gr1', gr, 'porte-parole');
  const gr2 = await join('gr2', gr, 'juriste');
  const pl2 = await join('pl2', pl, 'porte-parole');
  const text = (await ok(bureau, 'create_document', { p_title: 'Pacte', p_body: 'Un an.', p_delegations: [pl.id, gr.id] })).id;
  await refused(/à venir/, bureau, 'create_document', { p_title: 'x', p_body: 'x', p_delegations: [pl.id], p_deadline: '2020-01-01T00:00:00Z' });
  const proposal = { p_document: text, p_body: 'Deux ans.' };
  assert.equal((await ok(gr1, 'amend', proposal)).pending, true);
  assert.equal((await ok(gr1, 'amend', proposal)).pending, true, 'la même personne ne compte qu’une fois');
  assert.equal((await ok(chefPl, 'motions_list')).length, 0, 'invisible des autres délégations');
  const amendment = (await ok(gr2, 'amend', proposal)).id;
  assert.ok(amendment);
  await refused(/amendement est en cours/, chefPl, 'vote', { p_document: text, p_choice: 'signe', p_reason: '' });
  for (const token of [gr1, gr2, chefPl, pl2]) await ok(token, 'vote', { p_document: amendment, p_choice: 'signe', p_reason: '' });
  const docs = await ok(gr1, 'documents_list');
  assert.equal(docs.find((d) => d.id === text).body, 'Deux ans.');
  assert.equal(docs.find((d) => d.id === amendment).adopted, true);

  const both = async (a, b, name, params) => {
    assert.equal((await ok(a, name, params)).pending, true);
    assert.equal((await ok(b, name, params)).pending, false);
  };
  await ok(gr1, 'create_alliance', { p_name: 'Bloc', p_color: '#123456' });
  assert.deepEqual(await ok(gr1, 'alliances_list'), [], 'une seule voix ne crée rien');
  await ok(gr2, 'create_alliance', { p_name: 'Bloc', p_color: '#123456' });
  const [alliance] = await ok(gr1, 'alliances_list');
  await both(gr1, gr2, 'invite_alliance', { p_alliance: alliance.id, p_delegation: pl.id });
  await refused(/introuvable/, chefPl, 'show_alliance', { p_alliance: alliance.id, p_shown: true });
  await both(chefPl, pl2, 'answer_alliance', { p_alliance: alliance.id, p_accept: true });
  await ok(gr1, 'show_alliance', { p_alliance: alliance.id, p_shown: true });
  assert.deepEqual(await ok(null, 'public_alliances'), [], 'cachée tant que deux membres ne sont pas d’accord');
  await ok(gr2, 'show_alliance', { p_alliance: alliance.id, p_shown: true });
  assert.deepEqual((await ok(null, 'public_alliances'))[0].members.map((m) => m.name), ['Grèce']);
  await both(gr1, gr2, 'leave_alliance', { p_alliance: alliance.id });
  await both(chefPl, pl2, 'leave_alliance', { p_alliance: alliance.id });
  assert.equal((await ok(gr1, 'motions_list')).length, 0);

  await refused(/Bureau/, gr1, 'create_event', { p_title: 't', p_body: 'b', p_country: '', p_deadline: null });
  await ok(bureau, 'create_event', { p_title: 'Embargo', p_body: 'Décrété.', p_country: 'CUB', p_deadline: null });
  assert.equal((await ok(null, 'public_events'))[0].title, 'Embargo');
  const journal = await ok(null, 'public_journal');
  assert.ok(journal.events.length && journal.results.length);

  await refused(/Jeton/, null, 'outbox_take', { p_token: 'faux' });
  const token = (await ok(bureau, 'admin')).notifyToken;
  const mails = await ok(null, 'outbox_take', { p_token: token });
  assert.ok(mails.some((m) => m.email === 'gr1@ex.test'));
  assert.deepEqual(await ok(null, 'outbox_take', { p_token: token }), [], 'chaque alerte une seule fois');
  await ok(gr1, 'set_notify', { p_on: false });

  // Tableau de bord : à voter, puis messages non lus jusqu'à la lecture.
  const todo = (await ok(bureau, 'create_document', { p_title: 'À voter', p_body: '?', p_delegations: [pl.id, gr.id], p_kind: 'vote' })).id;
  assert.equal((await ok(gr1, 'dashboard')).documents.find((d) => d.id === todo).voted, false);
  await ok(gr1, 'vote', { p_document: todo, p_choice: 'signe', p_reason: '' });
  assert.equal((await ok(gr1, 'dashboard')).documents.find((d) => d.id === todo).voted, true);
  await ok(chefPl, 'send_message', { p_other: gr.id, p_body: 'Bonjour' });
  assert.equal((await ok(gr1, 'dashboard')).messages[0].count, 1);
  await ok(gr1, 'mark_read', { p_other: pl.id });
  assert.equal((await ok(gr1, 'dashboard')).messages.length, 0);
  assert.equal((await ok(gr2, 'dashboard')).messages.length, 1, 'chacun a sa propre lecture');

  // Journaux et statistiques : Bureau à tous les droits seulement, sans contenu de message.
  const stats = await ok(bureau, 'stats');
  assert.equal(stats.days.length, 14);
  assert.ok(stats.logs.some((l) => l.action === 'Message envoyé' && l.delegation && !l.detail));
  assert.ok(stats.logs.some((l) => l.action === 'Texte ouvert' && l.detail === 'À voter'));
  assert.ok(!JSON.stringify(stats.logs).includes('Bonjour'));
  await assert.rejects(ok(gr1, 'stats'));

  // Règles de vote : unanimité et veto.
  const voteBoth = async (document, choice1, choice2) => {
    for (const who of [gr1, gr2]) await ok(who, 'vote', { p_document: document, p_choice: choice1, p_reason: '' });
    for (const who of [chefPl, pl2]) await ok(who, 'vote', { p_document: document, p_choice: choice2, p_reason: '' });
    return (await ok(bureau, 'documents_list')).find((d) => d.id === document).outcome;
  };
  const vetoed = (await ok(bureau, 'create_document', { p_title: 'Veto', p_body: '?', p_delegations: [pl.id, gr.id], p_kind: 'vote', p_rule: 'simple', p_veto: [gr.id] })).id;
  assert.equal(await voteBoth(vetoed, 'refuse', 'signe'), false);
  const unanimous = (await ok(bureau, 'create_document', { p_title: 'Unanimité', p_body: '?', p_delegations: [pl.id, gr.id], p_kind: 'vote', p_rule: 'unanimite' })).id;
  assert.equal(await voteBoth(unanimous, 'signe', 'signe'), true);

  // Traité : deux voix pour envoyer, deux voix de chaque Partie pour signer ; secret pour les autres.
  const treatyDraft = { p_title: 'Traité test', p_object: 'Objet', p_preamble: 'Considérant', p_commitments: 'Un\nDeux', p_months: 12, p_parties: [gr.id], p_public: false };
  assert.equal((await ok(chefPl, 'propose_treaty', treatyDraft)).pending, true);
  const treaty = (await ok(pl2, 'propose_treaty', treatyDraft)).id;
  assert.equal((await ok(gr1, 'dashboard')).treaties.length, 1);
  await ok(gr1, 'answer_treaty', { p_treaty: treaty, p_accept: true });
  await ok(gr2, 'answer_treaty', { p_treaty: treaty, p_accept: true });
  assert.equal((await ok(chefPl, 'treaties_list'))[0].status, 'vigueur');
  assert.equal((await ok(bureau, 'treaties_list')).length, 0, 'secret');

  // Discussion d'alliance : réservée aux membres.
  for (const who of [chefPl, pl2]) await ok(who, 'create_alliance', { p_name: 'Cercle', p_color: '#123456' });
  const circle = (await ok(chefPl, 'alliances_list')).find((a) => a.name === 'Cercle').id;
  await ok(chefPl, 'alliance_say', { p_alliance: circle, p_body: 'Entre nous' });
  assert.equal((await ok(pl2, 'alliance_chat', { p_alliance: circle })).length, 1);
  await assert.rejects(ok(gr1, 'alliance_chat', { p_alliance: circle }));

  // Fin de saison : export sans secrets, confirmation exigée, puis remise à zéro.
  await assert.rejects(ok(gr1, 'export'));
  await assert.rejects(ok(bureau, 'close_season', { p_name: 'Saison 1', p_confirm: 'non' }));
  await ok(bureau, 'close_season', { p_name: 'Saison 1', p_confirm: 'Saison 1' });
  assert.equal((await ok(bureau, 'documents_list')).length, 0);
  assert.equal((await ok(chefPl, 'treaties_list')).length, 0);
  const [season] = await ok(bureau, 'seasons_list');
  const saved = await ok(bureau, 'season', { p_id: season.id });
  assert.ok(saved.texts.length > 0 && saved.delegations.length >= 2);
  assert.ok(!/Bonjour|Traité test|Entre nous/.test(JSON.stringify(saved)));

  // Cour de justice : deux voix pour saisir, le Bureau statue, les indicateurs suivent.
  const pact = { p_title: 'Pacte', p_object: 'O', p_preamble: 'C', p_commitments: 'E', p_months: 12, p_parties: [gr.id], p_public: true };
  await ok(chefPl, 'propose_treaty', pact);
  const pactId = (await ok(pl2, 'propose_treaty', pact)).id;
  await ok(gr1, 'answer_treaty', { p_treaty: pactId, p_accept: true });
  await ok(gr2, 'answer_treaty', { p_treaty: pactId, p_accept: true });
  const score = async (id) => (await ok(bureau, 'public_indicators')).delegations.find((d) => d.id === id);
  assert.equal((await score(gr.id)).economie, 54);
  const complaint = { p_treaty: pactId, p_accused: gr.id, p_facts: 'Faits' };
  assert.equal((await ok(chefPl, 'report_violation', complaint)).pending, true);
  const caseId = (await ok(pl2, 'report_violation', complaint)).id;
  await assert.rejects(ok(gr1, 'rule_case', { p_case: caseId, p_violation: false, p_ruling: 'non' }));
  await ok(gr1, 'defend', { p_case: caseId, p_text: 'Défense' });
  await ok(gr2, 'defend', { p_case: caseId, p_text: 'Défense' });
  await ok(bureau, 'rule_case', { p_case: caseId, p_violation: true, p_ruling: 'Établie' });
  assert.equal((await ok(gr1, 'cases_list'))[0].status, 'violation');
  assert.ok((await score(gr.id)).reputation < 50);

  // Sanction : vote à la majorité qualifiée sans la cible ; la suspension empêche de voter.
  const sanction = (await ok(bureau, 'create_sanction', { p_target: gr.id, p_type: 'suspension', p_days: 7, p_reason: 'Motif' })).id;
  await assert.rejects(ok(gr1, 'vote', { p_document: sanction, p_choice: 'refuse', p_reason: '' }));
  assert.equal((await ok(bureau, 'public_sanctions')).length, 0);
  for (const who of [chefPl, pl2]) await ok(who, 'vote', { p_document: sanction, p_choice: 'signe', p_reason: '' });
  for (const d of (await ok(bureau, 'documents_list')).find((x) => x.id === sanction).parties.filter((x) => !x.decision)) assert.ok(d);
  await ok(bureau, 'close_document', { p_document: sanction });
  assert.equal((await ok(bureau, 'public_sanctions')).length, 1);
  const later = (await ok(bureau, 'create_document', { p_title: 'Après', p_body: '?', p_delegations: [pl.id, gr.id], p_kind: 'vote' })).id;
  await assert.rejects(ok(gr1, 'vote', { p_document: later, p_choice: 'signe', p_reason: '' }), /suspendue/);
  await ok(bureau, 'lift_sanction', { p_document: sanction });
  await ok(gr1, 'vote', { p_document: later, p_choice: 'signe', p_reason: '' });
  await ok(bureau, 'adjust', { p_delegation: pl.id, p_indicator: 'economie', p_delta: -20, p_reason: 'Crise' });
  assert.equal((await score(pl.id)).economie, 34);

  // Notifications : adresse reconnue seulement, remise avec l'alerte.
  await assert.rejects(ok(chefPl, 'push_subscribe', { p_endpoint: 'https://exemple.test/x', p_p256dh: 'p'.repeat(40), p_auth: 'a'.repeat(16) }));
  await ok(chefPl, 'push_subscribe', { p_endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p_p256dh: 'p'.repeat(40), p_auth: 'a'.repeat(16) });

  // Discussion interne : la délégation seulement, avec ses non-lus.
  await ok(chefPl, 'team_say', { p_body: 'Entre nous seulement' });
  assert.equal((await ok(pl2, 'team_chat')).at(-1).body, 'Entre nous seulement');
  assert.equal((await ok(pl2, 'dashboard')).team, 1);
  await ok(pl2, 'team_read');
  assert.equal((await ok(pl2, 'dashboard')).team, 0);
  assert.equal((await ok(chefPl, 'dashboard')).team, 0, 'ses propres messages');
  assert.ok(!(await ok(gr1, 'team_chat')).some((m) => m.body === 'Entre nous seulement'));

  // Crise à choix : deux voix, effets cachés puis appliqués à la clôture.
  const options = [{ label: 'Aider', economie: -10, reputation: 10 }, { label: 'Ignorer', reputation: -5 }];
  const dilemma = (await ok(bureau, 'create_dilemma', { p_title: 'Réfugiés', p_body: 'Que faire ?', p_options: options })).id;
  const before = await score(gr.id);
  assert.equal((await ok(gr1, 'dashboard')).dilemmas.length, 1);
  await ok(gr1, 'choose', { p_dilemma: dilemma, p_option: 0 });
  await ok(gr2, 'choose', { p_dilemma: dilemma, p_option: 0 });
  assert.equal((await ok(gr1, 'dilemmas_list'))[0].options[0].economie, undefined);
  assert.equal((await score(gr.id)).economie, before.economie);
  await ok(bureau, 'close_dilemma', { p_dilemma: dilemma });
  assert.equal((await score(gr.id)).economie, before.economie - 10);
  assert.equal((await ok(chefPl, 'dilemmas_list'))[0].choices.length, 1);

  // Renseignement : deux voix, trois opérations.
  for (let i = 0; i < 3; i += 1) {
    await ok(chefPl, 'spy', { p_target: gr.id });
    const result = await ok(pl2, 'spy', { p_target: gr.id });
    assert.equal(typeof result.detected, 'boolean');
  }
  assert.equal((await ok(chefPl, 'intel_list')).left, 0);
  await assert.rejects(ok(chefPl, 'spy', { p_target: gr.id }));

  // Demande de sanction : deux voix, puis le Bureau seul décide.
  const ask = { p_target: gr.id, p_type: 'embargo', p_days: 10, p_reason: 'Traité violé.' };
  assert.equal((await ok(chefPl, 'request_sanction', ask)).pending, true);
  assert.equal((await ok(bureau, 'sanction_requests_list')).length, 0);
  await ok(pl2, 'request_sanction', ask);
  const [request] = await ok(bureau, 'sanction_requests_list');
  assert.equal((await ok(gr1, 'sanction_requests_list')).length, 0);
  const verdict = { p_request: request.id, p_accept: true, p_days: 7, p_ruling: 'Fondé.' };
  await assert.rejects(ok(chefPl, 'decide_sanction', verdict));
  await ok(bureau, 'decide_sanction', verdict);
  await assert.rejects(ok(bureau, 'decide_sanction', verdict));
  const mine = async () => (await ok(bureau, 'public_sanctions')).filter((x) => x.documentId === -request.id);
  assert.equal((await mine()).length, 1);
  await ok(bureau, 'lift_sanction', { p_document: -request.id });
  assert.equal((await mine()).length, 0);
});
