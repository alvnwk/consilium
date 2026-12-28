// Comptes et contenus d'exemple pour l'aperçu local uniquement.
const PASSWORD = 'demo-escld-2027';

export async function seed(db, url) {
  async function post(path, body, token) {
    const res = await fetch(url + path, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
    const data = await res.json();
    if (!res.ok || data?.error) throw new Error(`${path} : ${data.message || data.error || data.msg}`);
    return data;
  }
  const rpc = (token, name, params = {}) => post(`/rest/v1/rpc/asm_${name}`, params, token);
  async function register(email, name, p_code = '') {
    const { access_token: token } = await post('/auth/v1/signup', { email, password: PASSWORD });
    await rpc(token, 'join', { p_name: name, p_code });
    return token;
  }

  const { rows } = await db.query("select value from asm_settings where key = 'bureau_code'");
  const bureau = await register('bureau@demo.test', 'Présidence', rows[0].value);
  for (const name of ['Allemagne', 'Espagne', 'France', 'Italie', 'Pologne']) await rpc(bureau, 'create_delegation', { p_name: name });
  const { delegations } = await rpc(bureau, 'admin');
  const codes = { Allemagne: 'DEU', Espagne: 'ESP', France: 'FRA', Italie: 'ITA', Pologne: 'POL' };
  for (const d of delegations) await rpc(bureau, 'set_country', { p_delegation: d.id, p_country: codes[d.name] });
  const chefs = {};
  const second = {};
  for (const d of delegations) {
    const [first, other] = [`${d.name.toLowerCase()}@demo.test`, `${d.name.toLowerCase()}2@demo.test`];
    await rpc(bureau, 'allow', { p_email: first, p_delegation: d.id, p_role: 'porte-parole' });
    await rpc(bureau, 'allow', { p_email: other, p_delegation: d.id, p_role: 'juriste' });
    chefs[d.name] = await register(first, `Conseiller politique ${d.name}`);
    second[d.name] = await register(other, `Conseiller juridique ${d.name}`);
  }
  const id = (name) => delegations.find((d) => d.name === name).id;

  const doc = await rpc(bureau, 'create_document', {
    p_title: 'Résolution sur la protection des étudiants européens',
    p_body: 'Le Conseil,\n\nconsidérant la mobilité croissante des étudiants en Europe,\n\n1. invite les États à reconnaître mutuellement les cartes étudiantes ;\n2. propose la création d’un guichet unique d’information ;\n3. demande un rapport d’application dans un délai d’un an.',
    p_delegations: delegations.map((d) => d.id),
  });
  for (const token of [chefs.Italie, second.Italie]) await rpc(token, 'vote', { p_document: doc.id, p_choice: 'signe', p_reason: '' });
  for (const token of [chefs.Pologne, second.Pologne]) await rpc(token, 'vote', { p_document: doc.id, p_choice: 'refuse', p_reason: 'Le délai d’un an nous paraît irréaliste.' });

  const poll = await rpc(bureau, 'create_document', { p_title: 'Élargissement du Conseil', p_body: 'Faut-il ouvrir le Conseil à de nouvelles délégations ?', p_delegations: delegations.map((d) => d.id), p_kind: 'vote' });
  for (const [name, choice] of [['France', 'signe'], ['Italie', 'signe'], ['Pologne', 'refuse'], ['Allemagne', 'abstention']]) {
    for (const token of [chefs[name], second[name]]) await rpc(token, 'vote', { p_document: poll.id, p_choice: choice, p_reason: '' });
  }

  await rpc(bureau, 'create_news', { p_title: 'Attaque des États-Unis sur Cuba', p_summary: 'Dossier d’exemple. Quelle position votre délégation adopte-t-elle ?', p_url: '', p_source: '' });
  const [dossier] = await rpc(bureau, 'public_news');
  await rpc(bureau, 'set_news_country', { p_news: dossier.id, p_country: 'CUB' });
  await rpc(chefs.Espagne, 'propose', { p_news: dossier.id, p_stance: 'deplore', p_body: 'La délégation déplore cette attaque et appelle à la retenue.' });
  const [draft] = await rpc(second.Espagne, 'drafts');
  await rpc(second.Espagne, 'approve', { p_position: draft.id, p_version: draft.version });
  await rpc(chefs.France, 'propose', { p_news: dossier.id, p_stance: 'inquiete', p_body: 'La délégation exprime sa vive inquiétude.' });

  const debate = await rpc(bureau, 'create_debate', { p_title: 'Faut-il une carte étudiante européenne ?', p_body: 'Séance ouverte. Chaque délégation indique sa position puis argumente.' });
  await rpc(chefs.Italie, 'speak', { p_debate: debate.id, p_stance: 'pour', p_body: 'La mobilité ne doit pas s’arrêter aux guichets.' });
  await rpc(chefs.Pologne, 'speak', { p_debate: debate.id, p_stance: 'contre', p_body: 'Le coût de mise en place doit d’abord être chiffré.' });
  await rpc(chefs.Allemagne, 'send_message', { p_other: id('France'), p_body: 'Seriez-vous prêts à soutenir un amendement portant le délai à deux ans ?' });

  const resource = (p_delegation, p_title, p_body) => rpc(bureau, 'add_resource', { p_delegation, p_title, p_body, p_url: '', p_file_name: null, p_file_data: null });
  await resource(null, 'Règlement intérieur de la séance', 'Temps de parole : deux minutes. On s’adresse à la présidence.');
  await resource(id('France'), 'Note de position (confidentielle)', 'Priorité : la reconnaissance mutuelle. Ligne rouge : aucun financement non chiffré.');
}
