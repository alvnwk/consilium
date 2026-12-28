// Liaison avec Supabase (comptes et fonctions de la base), sans bibliothèque externe.
const supa = (() => {
  const { supabaseUrl, supabaseAnonKey } = window.CONSILIUM;
  const KEY = 'consilium-escld-session';
  let session = JSON.parse(localStorage.getItem(KEY) || 'null');
  let refreshing = null;

  function keep(data) {
    session = data?.access_token
      ? { access: data.access_token, refresh: data.refresh_token, expires: Date.now() + (data.expires_in || 3600) * 1000 }
      : null;
    if (session) localStorage.setItem(KEY, JSON.stringify(session)); else localStorage.removeItem(KEY);
  }

  async function request(path, body, { method = 'POST', token } = {}) {
    const headers = { apikey: supabaseAnonKey, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(supabaseUrl + path, { method, headers, body: body && JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      // P0001 : message écrit par nos fonctions. msg / error_description : service des comptes.
      const message = (data?.code === 'P0001' && data.message) || data?.msg || data?.error_description || 'Le serveur a refusé la demande.';
      throw Object.assign(new Error(message), { status: res.status });
    }
    return data;
  }

  async function token() {
    if (session && session.expires - Date.now() < 60000) {
      refreshing ||= request('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh })
        .then(keep, (error) => { if (error.status < 500) keep(null); else throw error; })
        .finally(() => { refreshing = null; });
      await refreshing;
    }
    if (!session) throw Object.assign(new Error('Veuillez vous connecter.'), { status: 401 });
    return session.access;
  }

  const rpc = async (name, params = {}) => request(`/rest/v1/rpc/asm_${name}`, params, { token: await token() });

  return {
    configured: Boolean(supabaseUrl && supabaseAnonKey),
    signedIn: () => Boolean(session),
    rpc,
    // Lecture ouverte à tous (page Actualité), sans session.
    open: (name) => request(`/rest/v1/rpc/asm_${name}`, {}),
    async signIn(email, password) { keep(await request('/auth/v1/token?grant_type=password', { email, password })); },
    async signUp(email, password) {
      const data = await request('/auth/v1/signup', { email, password });
      keep(data);
      return Boolean(data.access_token); // faux : une confirmation par e-mail est attendue
    },
    async signOut() {
      try { await request('/auth/v1/logout', null, { token: await token() }); } catch { /* session déjà expirée */ }
      keep(null);
    },
    forget: () => keep(null),
    // Réglages publics du service des comptes (la confirmation des adresses est-elle active ?).
    settings: async () => (await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } })).json(),
    recover: (email) => request(`/auth/v1/recover?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, { email }),
    async newPassword(password) { await request('/auth/v1/user', { password }, { method: 'PUT', token: await token() }); },
    // Retour depuis un lien reçu par e-mail (confirmation ou mot de passe oublié) : les jetons arrivent après le « # ».
    takeRecovery() {
      const params = new URLSearchParams(location.hash.slice(1));
      const type = params.get('type');
      if (!['signup', 'recovery'].includes(type) || !params.get('access_token')) return false;
      keep(Object.fromEntries(params));
      history.replaceState(null, '', `${location.pathname}#/delegation`);
      return type === 'recovery';
    },
  };
})();

// Les pages demandent « documents », « debates/3 »… : on les traduit en fonctions de la base.
async function api(path, body) {
  const [name, id, sub] = path.split('/');
  const n = Number(id);
  const r = supa.rpc;
  switch (name) {
    case 'me': return r('me');
    case 'documents':
      if (!id) return body ? r('create_document', { p_title: body.title, p_body: body.body, p_delegations: body.delegationIds.map(Number), p_kind: body.kind || 'signature', p_deadline: body.deadline || null, p_rule: body.rule || 'simple', p_veto: (body.veto || []).map(Number) }) : r('documents_list');
      if (sub === 'close') return r('close_document', { p_document: n });
      if (sub === 'amend') return r('amend', { p_document: n, p_body: body.body });
      return r('vote', { p_document: n, p_choice: body.choice, p_reason: body.reason });
    case 'messages': return body ? r('send_message', { p_other: n, p_body: body.body }) : r('messages_list', { p_other: n });
    case 'debates':
      if (!id) return body ? r('create_debate', { p_title: body.title, p_body: body.body }) : r('debates_list');
      if (sub === 'close') return r('close_debate', { p_debate: n });
      if (sub === 'speeches') return r('speak', { p_debate: n, p_stance: body.stance || null, p_body: body.body });
      return r('debate', { p_debate: n });
    case 'resources':
      if (sub === 'file') return r('resource_file', { p_id: n });
      if (sub === 'delete') return r('delete_resource', { p_id: n });
      return body
        ? r('add_resource', { p_delegation: Number(body.delegationId) || null, p_title: body.title, p_body: body.body || '', p_url: body.url || '',
          p_file_name: body.file?.name || null, p_file_data: body.file?.data ?? null })
        : r('resources_list');
    case 'news':
      if (sub === 'close') return r('close_news', { p_news: n });
      if (sub === 'position') return r('propose', { p_news: n, p_stance: body.stance, p_body: body.body });
      return r('create_news', { p_title: body.title, p_summary: body.summary, p_url: body.url || '', p_source: body.source || '' });
    case 'positions': return r('approve', { p_position: n, p_version: body.version });
    case 'drafts': return r('drafts');
    case 'events':
      if (sub === 'close') return r('close_event', { p_event: n });
      return r('create_event', { p_title: body.title, p_body: body.body, p_country: body.country, p_deadline: body.deadline });
    case 'alliances':
      if (!id) return body ? r('create_alliance', { p_name: body.name, p_color: body.color }) : r('alliances_list');
      if (sub === 'invite') return r('invite_alliance', { p_alliance: n, p_delegation: Number(body.delegationId) });
      if (sub === 'answer') return r('answer_alliance', { p_alliance: n, p_accept: body.accept });
      if (sub === 'chat') return body ? r('alliance_say', { p_alliance: n, p_body: body.body }) : r('alliance_chat', { p_alliance: n });
      if (sub === 'show') return r('show_alliance', { p_alliance: n, p_shown: body.shown });
      return r('leave_alliance', { p_alliance: n });
    case 'motions': return id ? r('drop_motion', { p_motion: n }) : r('motions_list');
    case 'dashboard': return r('dashboard');
    case 'treaties':
      if (!id) return body ? r('propose_treaty', { p_title: body.title, p_object: body.object, p_preamble: body.preamble, p_commitments: body.commitments, p_months: body.months, p_parties: body.parties, p_public: body.public }) : r('treaties_list');
      if (sub === 'answer') return r('answer_treaty', { p_treaty: n, p_accept: body.accept });
      return r('denounce_treaty', { p_treaty: n });
    case 'team':
      if (id === 'read') return r('team_read');
      return body ? r('team_say', { p_body: body.body }) : r('team_chat');
    case 'dilemmas':
      if (!id) return body ? r('create_dilemma', { p_title: body.title, p_body: body.body, p_options: body.options, p_deadline: body.deadline }) : r('dilemmas_list');
      if (sub === 'close') return r('close_dilemma', { p_dilemma: n });
      return r('choose', { p_dilemma: n, p_option: body.option });
    case 'intel': return body ? r('spy', { p_target: body.target }) : r('intel_list');
    case 'export': return r('export');
    case 'sanction-requests':
      if (!id) return body ? r('request_sanction', { p_target: Number(body.target), p_type: body.type, p_days: Number(body.days), p_reason: body.reason }) : r('sanction_requests_list');
      return r('decide_sanction', { p_request: n, p_accept: body.accept, p_days: Number(body.days), p_ruling: body.ruling });
    case 'sanctions': return id ? r('lift_sanction', { p_document: n }) : r('create_sanction', { p_target: Number(body.target), p_type: body.type, p_days: Number(body.days), p_reason: body.reason, p_deadline: body.deadline });
    case 'cases':
      if (!id) return body ? r('report_violation', { p_treaty: body.treaty, p_accused: body.accused, p_facts: body.facts }) : r('cases_list');
      if (sub === 'defend') return r('defend', { p_case: n, p_text: body.text });
      return r('rule_case', { p_case: n, p_violation: body.violation, p_ruling: body.ruling });
    case 'adjustments': return r('adjust', { p_delegation: Number(body.delegationId), p_indicator: body.indicator, p_delta: Number(body.delta), p_reason: body.reason });
    case 'push': return id === 'off' ? r('push_unsubscribe', { p_endpoint: body.endpoint }) : r('push_subscribe', { p_endpoint: body.endpoint, p_p256dh: body.p256dh, p_auth: body.auth });
    case 'seasons':
      if (id) return r('season', { p_id: n });
      return body ? r('close_season', { p_name: body.name, p_confirm: body.confirm }) : r('seasons_list');
    case 'stats': return r('stats');
    case 'read': return r('mark_read', { p_other: n });
    case 'notify': return r('set_notify', { p_on: body.on });
    case 'admin': {
      if (!id) return r('admin');
      const kind = id;
      if (kind === 'allow') return r('allow', { p_email: body.email, p_delegation: Number(body.delegationId), p_role: body.role });
      if (kind === 'seat') return r('take_seat', { p_delegation: Number(body.delegationId) || null, p_role: body.role });
      if (kind === 'bureau') return r('set_bureau', { p_email: body.email, p_permissions: body.permissions });
      if (kind === 'style') return r('set_style', { p_email: body.email, p_emoji: body.emoji, p_title: body.title, p_color: body.color });
      if (kind === 'revoke') return r('revoke', { p_email: body.email });
      if (kind === 'country') return r('set_country', { p_delegation: Number(body.delegationId), p_country: body.country });
      if (kind === 'news-country') return r('set_news_country', { p_news: Number(body.newsId), p_country: body.country });
      if (kind === 'delete-delegation') return r('delete_delegation', { p_delegation: Number(body.delegationId) });
      return r('create_delegation', { p_name: body.name });
    }
    default: throw new Error(`Appel inconnu : ${path}`);
  }
}
