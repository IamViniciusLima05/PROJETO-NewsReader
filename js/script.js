/* NewsReader — Hacker News (Algolia) + Spaceflight News, com cache e reserva offline */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const banco = {
  ler(k, padrao) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? padrao; } catch { return padrao; } },
  salvar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } }
};
const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const urlSegura = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

const FONTES = {
  tech: { nome: 'Tecnologia', origem: 'Hacker News', url: (p) => `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=20&page=${p}`,
    mapear: (j) => j.hits.filter((h) => h.title).map((h) => ({ id: 'hn' + h.objectID, fonte: 'tech', titulo: h.title, link: urlSegura(h.url) || `https://news.ycombinator.com/item?id=${h.objectID}`, discussao: `https://news.ycombinator.com/item?id=${h.objectID}`, site: h.url ? new URL(h.url).hostname.replace(/^www\./, '') : 'news.ycombinator.com', em: h.created_at_i * 1000, pontos: h.points, comentarios: h.num_comments, img: null, resumo: '' })),
    temMais: (j, p) => p + 1 < j.nbPages },
  espaco: { nome: 'Espaço', origem: 'Spaceflight News', url: (p) => `https://api.spaceflightnewsapi.net/v4/articles/?limit=20&offset=${p * 20}`,
    mapear: (j) => j.results.map((a) => ({ id: 'sf' + a.id, fonte: 'espaco', titulo: a.title, link: urlSegura(a.url), site: a.news_site, em: Date.parse(a.published_at), img: urlSegura(a.image_url), resumo: a.summary })),
    temMais: (j) => !!j.next }
};
let aba = 'tudo', busca = '', itens = { tech: [], espaco: [] }, pagina = { tech: 0, espaco: 0 }, mais = { tech: true, espaco: true }, situacao = {};
let salvos = banco.ler('nr_salvos', []), lidas = new Set(banco.ler('nr_lidas', []));
let tema = banco.ler('nr_tema', matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro');

/* ---------- Busca de dados ---------- */
async function buscarJSON(url, ms = 8000) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { signal: ctrl.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); }
}
async function carregar(fonte, proxima = false) {
  const f = FONTES[fonte], p = proxima ? pagina[fonte] + 1 : 0;
  try {
    const j = await buscarJSON(f.url(p)), novos = f.mapear(j);
    itens[fonte] = proxima ? [...itens[fonte], ...novos.filter((n) => !itens[fonte].some((x) => x.id === n.id))] : novos;
    pagina[fonte] = p; mais[fonte] = f.temMais(j, p);
    situacao[fonte] = { ok: true, em: Date.now() };
    if (!proxima) banco.salvar('nr_cache_' + fonte, { em: Date.now(), itens: novos });
  } catch {
    if (proxima) { toast('Não foi possível carregar mais agora'); return; }
    const cache = banco.ler('nr_cache_' + fonte, null);
    if (cache?.itens?.length) { itens[fonte] = cache.itens; situacao[fonte] = { ok: false, cache: cache.em }; }
    else { itens[fonte] = OFFLINE.filter((o) => o.fonte === fonte).map((o, i) => ({ id: `off-${fonte}-${i}`, fonte, titulo: o.titulo, resumo: o.resumo, link: null, site: o.site || 'exemplo offline', em: Date.now() - o.horas * 36e5, pontos: o.pontos, comentarios: o.comentarios, img: null, exemplo: true })); situacao[fonte] = { ok: false, exemplo: true }; }
    mais[fonte] = false;
  }
}
async function carregarTudo() {
  $('#estado').className = 'estado'; $('#estado').textContent = 'Carregando notícias…'; esqueleto();
  await Promise.all(Object.keys(FONTES).map((f) => carregar(f)));
  render();
}

/* ---------- Tela ---------- */
function relativo(t) {
  const m = Math.round((Date.now() - t) / 6e4);
  if (m < 1) return 'agora'; if (m < 60) return `há ${m} min`; const h = Math.round(m / 60); if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24); return d === 1 ? 'ontem' : d < 7 ? `há ${d} dias` : new Date(t).toLocaleDateString('pt-BR');
}
function gradiente(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `linear-gradient(135deg, hsl(${h} 55% 45%), hsl(${(h + 50) % 360} 60% 30%))`; }
const marcar = (t) => (busca ? escapar(t).replace(new RegExp(busca.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (x) => `<mark>${x}</mark>`) : escapar(t));
function imgHtml(n) { return n.img ? `<div class="img" style="--g:url('${escapar(n.img)}') center / cover no-repeat, ${gradiente(n.site + n.titulo)}" aria-hidden="true"></div>` : `<div class="img sem" style="--g:${gradiente(n.site + n.titulo)}" data-letra="${escapar((n.site[0] || '?').toUpperCase())}"></div>`; }
function metaHtml(n) {
  return `<div class="meta"><span class="fonte-tag">${FONTES[n.fonte].nome}</span><span>${escapar(n.site)}</span><span>${relativo(n.em)}</span>${n.pontos != null ? `<span>▲ ${n.pontos}</span>` : ''}${n.exemplo ? '<span>· exemplo offline</span>' : ''}</div>`;
}
function acoesHtml(n) {
  const s = salvos.some((x) => x.id === n.id);
  return `<div class="acoes"><button data-salvar="${n.id}" aria-pressed="${s}">${s ? '★ Salva' : '☆ Salvar'}</button>${n.discussao ? `<a href="${escapar(n.discussao)}" target="_blank" rel="noopener">💬 ${n.comentarios ?? 0}</a>` : ''}<button data-compartilhar="${n.id}" aria-label="Compartilhar">↗</button></div>`;
}
const linkTitulo = (n, tag, cls = '') => (n.link ? `<${tag} class="${cls}"><a class="titulo-link" href="${escapar(n.link)}" target="_blank" rel="noopener" data-ler="${n.id}">${marcar(n.titulo)}</a></${tag}>` : `<${tag} class="${cls}">${marcar(n.titulo)}</${tag}>`);
function lista() {
  let l = aba === 'salvos' ? salvos : aba === 'tudo' ? [...itens.tech.slice(0, 15), ...itens.espaco.slice(0, 15), ...itens.tech.slice(15), ...itens.espaco.slice(15)] : itens[aba];
  if (aba === 'tudo') l = [...l].sort((a, b) => b.em - a.em);
  if (busca) { const q = busca.toLowerCase(); l = l.filter((n) => (n.titulo + ' ' + (n.resumo || '') + ' ' + n.site).toLowerCase().includes(q)); }
  return l;
}
function render() {
  $('#fontes').innerHTML = [['tudo', 'Tudo'], ['tech', 'Tecnologia'], ['espaco', 'Espaço'], ['salvos', 'Salvos']].map(([k, n]) => `<button role="tab" data-aba="${k}" aria-selected="${aba === k}">${n}${k === 'salvos' && salvos.length ? `<small>${salvos.length}</small>` : ''}</button>`).join('');
  const l = lista(), comDestaque = aba !== 'salvos' && !busca && l.length > 4;
  const dest = comDestaque ? [l.find((n) => n.img) || l[0]] : [];
  const lado = comDestaque ? l.filter((n) => n !== dest[0]).slice(0, 3) : [];
  const resto = l.filter((n) => !dest.includes(n) && !lado.includes(n));
  $('#destaque').innerHTML = comDestaque ? `<article class="principal">${imgHtml(dest[0])}<div class="corpo">${metaHtml(dest[0])}${linkTitulo(dest[0], 'h2')}<p>${escapar(dest[0].resumo || `Leia a matéria completa em ${dest[0].site}.`)}</p>${acoesHtml(dest[0])}</div></article>
    <div class="lateral-dest">${lado.map((n) => `<article>${metaHtml(n)}${linkTitulo(n, 'h3')}${acoesHtml(n)}</article>`).join('')}</div>` : '';
  $('#noticias').innerHTML = resto.map((n) => `<li class="${lidas.has(n.id) ? 'lida' : ''}"><div>${metaHtml(n)}${linkTitulo(n, 'h3')}${n.resumo ? `<p>${marcar(n.resumo)}</p>` : ''}${acoesHtml(n)}</div>${imgHtml(n)}</li>`).join('')
    || (comDestaque ? '' : `<li class="vazio">${aba === 'salvos' ? 'Nenhuma notícia salva. Toque em ☆ para guardar para depois.' : busca ? `Nada encontrado para "${escapar(busca)}".` : 'Sem notícias por aqui.'}</li>`);
  $('#mais').hidden = !(aba === 'tudo' ? mais.tech || mais.espaco : aba === 'salvos' ? false : mais[aba]) || !!busca;
  // situação da conexão
  const fs = aba === 'tudo' ? Object.keys(FONTES) : aba === 'salvos' ? [] : [aba];
  const off = fs.filter((f) => situacao[f] && !situacao[f].ok);
  const el = $('#estado');
  if (off.length) {
    el.className = 'estado offline';
    el.textContent = off.some((f) => situacao[f].exemplo) ? '📴 Sem conexão com as fontes — mostrando notícias de exemplo.' : `📴 Sem conexão — mostrando as notícias salvas às ${new Date(Math.min(...off.map((f) => situacao[f].cache))).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`;
  } else { el.className = 'estado'; el.textContent = fs.length && situacao[fs[0]]?.em ? `Atualizado às ${new Date(situacao[fs[0]].em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · ${l.length} notícias` : `${l.length} notícias`; }
}
function esqueleto() { $('#destaque').innerHTML = ''; $('#noticias').innerHTML = Array.from({ length: 6 }, () => '<li><div><div class="esqueleto" style="width:40%"></div><div class="esqueleto" style="height:20px"></div><div class="esqueleto" style="width:80%"></div></div><div class="img"></div></li>').join(''); }

/* ---------- Eventos ---------- */
document.addEventListener('click', async (e) => {
  const tab = e.target.closest('[data-aba]'); if (tab) { aba = tab.dataset.aba; render(); scrollTo({ top: 0 }); return; }
  const sv = e.target.closest('[data-salvar]');
  if (sv) {
    const id = sv.dataset.salvar, n = [...itens.tech, ...itens.espaco, ...salvos].find((x) => x.id === id);
    if (salvos.some((x) => x.id === id)) { salvos = salvos.filter((x) => x.id !== id); toast('Removida dos salvos'); } else { salvos.unshift(n); toast('Salva para ler depois ★'); }
    banco.salvar('nr_salvos', salvos.slice(0, 100)); render(); return;
  }
  const cp = e.target.closest('[data-compartilhar]');
  if (cp) {
    const n = [...itens.tech, ...itens.espaco, ...salvos].find((x) => x.id === cp.dataset.compartilhar); const url = n.link || '';
    try { if (navigator.share && url) await navigator.share({ title: n.titulo, url }); else { await navigator.clipboard.writeText(`${n.titulo}${url ? ' — ' + url : ''}`); toast('Link copiado'); } } catch { /* cancelado */ }
    return;
  }
  const lk = e.target.closest('[data-ler]'); if (lk) { lidas.add(lk.dataset.ler); banco.salvar('nr_lidas', [...lidas].slice(-300)); setTimeout(render, 300); }
});
$('#busca').addEventListener('input', (e) => { busca = e.target.value.trim(); render(); });
$('#atualizar').addEventListener('click', carregarTudo);
$('#mais').addEventListener('click', async () => { $('#mais').disabled = true; $('#mais').textContent = 'Carregando…'; await Promise.all((aba === 'tudo' ? Object.keys(FONTES) : [aba]).filter((f) => mais[f]).map((f) => carregar(f, true))); $('#mais').disabled = false; $('#mais').textContent = 'Carregar mais'; render(); });
$('#tema').addEventListener('click', () => { tema = tema === 'escuro' ? 'claro' : 'escuro'; banco.salvar('nr_tema', tema); aplicarTema(); });
function aplicarTema() { document.body.classList.toggle('escuro', tema === 'escuro'); $('#tema').textContent = tema === 'escuro' ? '☀️' : '🌙'; }
addEventListener('online', () => { toast('Conexão voltou — atualizando'); carregarTudo(); });
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2200); }

const hojeTxt = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
$('#hoje').textContent = hojeTxt.charAt(0).toUpperCase() + hojeTxt.slice(1);
aplicarTema(); carregarTudo();
