/* Painel, agenda, XP e ferramentas do Clube de Tecnologia. */
Object.assign(ICONS, {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  trophy: '<path d="M8 21h8m-4-4v4M7 4h10v7a5 5 0 0 1-10 0V4ZM7 6H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4"/>',
  spark: '<path d="M12 2 9 9 2 12l7 3 3 7 3-7 7-3-7-3-3-7ZM5 3v4M3 5h4m12 12v4m-2-2h4"/>',
  chart: '<path d="M4 4v16h16M8 15l4-5 4 2 4-6"/>',
  note: '<path d="M5 3h14v13l-5 5H5zM14 21v-5h5M8 8h8m-8 4h5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 4h2m4 0h2m-8 3h2"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8" cy="11" r="2"/><path d="M5 16a3 3 0 0 1 6 0m3-6h5m-5 4h4"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7A1 1 0 0 1 14.5 15H18c6 0 3-12-6-12Z"/><path d="M7.5 10h.01M10 7h.01m4 0h.01m3.5 3h.01"/>'
});
const CLUB_ZONE = 'Africa/Luanda';
const clubDate = new Intl.DateTimeFormat('en-CA', {timeZone: CLUB_ZONE, year:'numeric', month:'2-digit', day:'2-digit'});
const clubToday = () => Object.fromEntries(clubDate.formatToParts(new Date()).map(x => [x.type,x.value]));
function luandaInput(ms) { const d = new Date(Number(ms) + 3600e3); return d.toISOString().slice(0,16); }
function dateLabel(date, opts) { return new Intl.DateTimeFormat('pt-PT', {timeZone: CLUB_ZONE, ...opts}).format(new Date(`${date}T12:00:00Z`)); }
function eventTime(t) { return new Intl.DateTimeFormat('pt-PT', {timeZone: CLUB_ZONE, hour:'2-digit', minute:'2-digit'}).format(new Date(Number(t))); }
function eventFull(t) { return dateLabel(luandaInput(t).slice(0,10),{weekday:'long',day:'numeric',month:'long',year:'numeric'})+' · '+eventTime(t)+' (Luanda)'; }
const intPt = new Intl.NumberFormat('pt-PT');
const clubN = n => intPt.format(Number(n) || 0);
const clubSkeleton = '<div class="club-loading" role="status"><div class="spin"></div><span>A carregar...</span></div>';
const clubEmpty = t => `<div class="club-empty">${esc(t)}</div>`;
const clubChip = (icon,title,url) => `<a class="club-chip" href="${url}">${ic(icon)}${title}${ic('arrow','chip-arrow')}</a>`;
const clubHeader = (icon, label, title, desc) => `<div class="club-page-head"><span class="club-kicker">${ic(icon)} ${label}</span><h1>${title}</h1><p>${desc}</p></div>`;
const clubPanel = (icon, title, subtitle, content, action = '') => `<section class="club-panel"><div class="club-panel-head"><div class="club-pict">${ic(icon)}</div><div class="grow"><h2>${title}</h2><p>${subtitle}</p></div>${action}</div>${content}</section>`;

const clubAccents = {aqua:'Ciano IMTELC', violet:'Violeta', amber:'Âmbar', mint:'Verde-menta', rose:'Rosa'};
function setAccent(value, persist = false) {
  const accent = Object.hasOwn(clubAccents,value) ? value : 'aqua';
  document.documentElement.dataset.accent = accent;
  if (persist && App.user) { try {localStorage.setItem('cdt-accent:' + App.user.id, accent);} catch {} }
}
function initAccent() { let stored; if (App.user) {try {stored = localStorage.getItem('cdt-accent:' + App.user.id);} catch {}} setAccent(stored); }
function accentControls() {
  const selected = document.documentElement.dataset.accent || 'aqua';
  return `<section class="club-panel club-prefs"><div class="club-panel-head"><div class="club-pict">${ic('palette')}</div><div class="grow"><h2>Cor de destaque</h2><p>Escolhe o teu estilo neste dispositivo.</p></div></div><div class="club-swatches" role="group" aria-label="Cor de destaque">${Object.entries(clubAccents).map(([value,label])=>`<button class="club-swatch" data-accent-pick="${value}" aria-pressed="${selected===value}"><i class="sw-${value}" aria-hidden="true"></i>${label}</button>`).join('')}</div></section>`;
}
function bindAccents(root) { $$('[data-accent-pick]',root).forEach(b=>b.onclick=()=>{setAccent(b.dataset.accentPick,true); $$('[data-accent-pick]',root).forEach(x=>x.setAttribute('aria-pressed',x===b));}); }

const series = [['messages','Mensagens'], ['posts','Publicações'], ['comments','Comentários'], ['notes','Notas']];
function activityChart(days) {
  const top = Math.max(1,Math.ceil(Math.max(0,...days.flatMap(d=>series.map(([id])=>Number(d[id])||0)))/4))*4;
  const legend = `<div class="chart-legend">${series.map(([id,name])=>`<span><i class="chart-${id}"></i>${name}</span>`).join('')}</div>`;
  const bars = `<div class="club-chart" aria-hidden="true"><div class="chart-axis">${[top, top*.75, top*.5, top*.25, 0].map(n=>`<span>${clubN(n)}</span>`).join('')}</div><div class="chart-area"><div class="chart-grid"></div>${days.map(d=>`<div class="chart-day" title="${esc(dateLabel(d.date,{day:'numeric',month:'long'}))}: ${esc(series.map(([id,name])=>`${name}: ${clubN(d[id])}`).join(' · '))}"><div class="chart-bars">${series.map(([id])=>`<i class="chart-${id}" style="--value:${Math.max(0,Number(d[id])||0)*100/top}%"></i>`).join('')}</div><small>${esc(dateLabel(d.date,{weekday:'short'}).replace('.',''))}</small></div>`).join('')}</div></div>`;
  return legend+bars+`<details class="chart-values"><summary>Ver valores por dia</summary><div class="chart-table"><table><caption>Actividade pública nos últimos sete dias</caption><thead><tr><th scope="col">Dia</th>${series.map(([,n])=>`<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${days.map(d=>`<tr><th scope="row">${esc(dateLabel(d.date,{day:'numeric',month:'short'}))}</th>${series.map(([id])=>`<td>${clubN(d[id])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
}
function eventList(events) {
  if (!events.length) return clubEmpty('Sem eventos ou actividades marcados.');
  return `<div class="club-events">${events.map(ev=>`<a class="club-event" href="#/post/${encodeURIComponent(ev.id)}"><div class="club-event-date"><b>${esc(ev.date.slice(-2))}</b><small>${esc(dateLabel(ev.date,{month:'short'}).replace('.',''))}</small></div><div class="grow"><b>${esc(ev.title)}</b><small>${ev.type==='actividade'?'Actividade':'Evento'} · ${eventTime(ev.event_at)}${ev.location ? ' · '+esc(ev.location) : ''}</small></div>${ev.im?'<span class="club-event-going" title="Presença confirmada">✓</span>':''}${ic('arrow')}</a>`).join('')}</div>`;
}
function leaderList(leaders, full = false) {
  return leaders.length ? `<ol class="club-leaders">${leaders.map(u=>`<li><span class="club-place place-${Number(u.rank)}" aria-label="Lugar ${Number(u.rank)}">${Number(u.rank)}</span>${avatar(u,'sm')}<div class="grow"><b>${esc(u.name)}${u.id===App.user.id?' <em>tu</em>':''}</b><small>${full ? '@'+esc(u.username)+' · ' : ''}${clubN(u.days)} ${Number(u.days)===1?'dia activo':'dias activos'}</small></div><strong>${clubN(u.xp)} <small>XP</small></strong></li>`).join('')}</ol>` : clubEmpty('O ranking começa assim que houver participação.');
}
Views.painel = async function(el) {
  const name = esc((App.user.name || '').trim().split(/\s+/)[0]);
  el.innerHTML = `<div class="club-dash"><section class="club-hero"><div class="club-gridlines"></div><div class="club-hero-copy"><span class="club-kicker"><i></i> ESPAÇO DO CLUBE <span class="club-kicker-sep">/</span> IMTELC</span><h1>Olá, ${name}.</h1><p>Vê o que acontece no clube, acompanha a tua participação e organiza os próximos encontros.</p><div class="club-hero-actions"><a class="btn club-cta" href="#/chat">${ic('chat')} Abrir conversas</a><a class="btn ghost sm" href="#/cartao">${ic('qr')} O meu cartão</a></div></div><div class="club-crest" aria-hidden="true"><span></span><img src="/img/logo.png" alt="" width="144" height="144"></div></section><nav class="club-shortcuts" aria-label="Atalhos do painel">${clubChip('calendar','Agenda','#/agenda')}${clubChip('trophy','Ranking XP','#/ranking')}${clubChip('note','Publicações','#/inicio')}${clubChip('image','Galeria','#/galeria')}</nav><div id="club-dash-body">${clubSkeleton}</div></div>`;
  const target = $('#club-dash-body',el);
  const [dashboard,ranking] = await Promise.allSettled([GET('/api/club/dashboard'),GET('/api/club/ranking')]);
  if (!target.isConnected) return;
  if (dashboard.status==='rejected') { target.innerHTML = `<div class="err">${esc(dashboard.reason.message)}</div><button class="btn ghost" id="club-retry">Tentar novamente</button>`; $('#club-retry',target).onclick=()=>Views.painel(el); return; }
  const d = dashboard.value, r = ranking.status==='fulfilled' ? ranking.value : null;
  const stats = [['users','Membros activos',d.counts.members,`${clubN(d.counts.online)} online`], ['chat','Mensagens hoje',d.counts.channel_messages_today,'Nos canais do clube'], ['calendar','Eventos publicados',d.counts.events,'Consulta a agenda'], ['note','Notas de hoje',d.counts.notes_today,'Apenas texto']];
  target.innerHTML = `<div class="club-overview">${stats.map(([icon,title,n,label])=>`<article class="club-stat"><div class="club-pict">${ic(icon)}</div><div><span>${title}</span><b ${icon==='note'?`data-note-total="${Number(n)||0}"`: ''}>${clubN(n)}</b><small>${label}</small></div></article>`).join('')}</div><div class="club-dash-grid"><div class="club-stack">${clubPanel('chart','Actividade do clube','Últimos 7 dias · apenas participação pública',activityChart(d.activity))}${clubPanel('note','Nota do dia','Uma nota de texto por membro · dia de Luanda','<div id="club-notes">'+clubSkeleton+'</div>')}</div><div class="club-stack">${clubPanel('calendar','A seguir','Eventos e actividades · hora de Luanda',eventList(d.upcoming.slice(0,4)),'<a class="club-inline" href="#/agenda">Agenda</a>')}${clubPanel('trophy','Ranking XP','Participação no clube',r?leaderList(r.leaders.slice(0,4)):clubEmpty('Ranking indisponível.'),'<a class="club-inline" href="#/ranking">Ver todos</a>')}${clubPanel('bell','Últimos anúncios','Informações do clube',d.announcements.length ? `<div class="club-events">${d.announcements.slice(0,4).map(a=>`<a class="club-event" href="#/post/${encodeURIComponent(a.id)}"><span class="grow"><b>${esc(a.title)}</b><small>${a.pinned?'Fixado · ':''}${ago(a.created_at)}</small></span>${ic('arrow')}</a>`).join('')}</div>` : clubEmpty('Ainda não há anúncios.'))}</div></div>`;
  loadNotes($('#club-notes',target));
};
async function loadNotes(target) {
  try {
    const d = await GET('/api/club/notes'); if (!target.isConnected) return;
    target.innerHTML = `<form class="club-note-form"><label class="field"><span>${d.mine?'Editar a tua nota':'Partilha a tua nota'}</span><textarea class="in" maxlength="500" required placeholder="O que estás a aprender ou a construir hoje?">${esc(d.mine?.body || '')}</textarea></label><div class="row"><span class="grow xs mut" data-count></span><button type="submit" class="btn sm">${d.mine?'Actualizar':'Partilhar'}</button></div></form><div class="club-note-list"></div><button type="button" class="btn ghost sm club-more-notes" ${d.more?'':'hidden'}>Ver mais notas</button>`;
    const form = $('form',target), area = $('textarea',form), btn = $('button',form), list = $('.club-note-list',target), more = $('.club-more-notes',target);
    const count = ()=>$('[data-count]',form).textContent = area.value.length+' / 500 caracteres'; area.oninput=count; count();
    const append = notes=>list.insertAdjacentHTML('beforeend',notes.map(n=>`<article>${avatar({id:n.user_id,name:n.name,avatar:n.avatar},'sm')}<div class="grow"><b>${esc(n.name)}</b><small>@${esc(n.username)}</small><p>${esc(n.body)}</p></div></article>`).join(''));
    append(d.notes); if (!d.notes.length) list.innerHTML = clubEmpty('Ainda não há notas hoje.');
    let offset = d.next_offset;
    more.onclick=async()=>{btnBusy(more,true);try{const p=await GET('/api/club/notes?offset='+offset);if(p.date!==d.date){await loadNotes(target);return;}append(p.notes);offset=p.next_offset;more.hidden=!p.more;}catch(e){toast(e.message,'bad');}finally{btnBusy(more,false);}};
    form.onsubmit=async e=>{e.preventDefault(); if(!area.value.trim())return toast('Escreve uma nota de texto.','bad');btnBusy(btn,true);try{await PUT('/api/club/notes',{body:area.value.trim(),date:d.date});toast('Nota partilhada.','ok');await loadNotes(target);const count=$('[data-note-total]');if(count&&!d.mine){count.dataset.noteTotal=Number(count.dataset.noteTotal)+1;count.textContent=clubN(count.dataset.noteTotal);}}catch(err){toast(err.message,'bad');if(err.status===409){const text=area.value;await loadNotes(target);const field=$('textarea',target);if(field){field.value=text;field.oninput();field.focus();}}else btnBusy(btn,false);}};
  } catch(e) { if(target.isConnected)target.innerHTML=`<div class="err">${esc(e.message)}</div><button class="btn ghost sm">Tentar novamente</button>`, $('button',target).onclick=()=>loadNotes(target); }
}

Views.agenda = function(el) {
  const now = clubToday(), today = `${now.year}-${now.month}-${now.day}`;
  let year=Number(now.year), month=Number(now.month), selected=today, inFlight=0;
  el.innerHTML=clubHeader('calendar','AGENDA DO CLUBE','Calendário','Eventos e actividades publicados no portal. As horas são de Luanda.')+(isEditor()?`<button class="btn sm club-add-event" type="button">${ic('plus')} Agendar evento</button>`:'')+'<div class="club-calendar-wrap"><div class="club-panel club-calendar"><div class="club-calendar-top"><button class="ibtn" data-prev aria-label="Mês anterior">‹</button><div class="grow"><h2></h2><button class="club-inline" data-today>Voltar a hoje</button></div><button class="ibtn" data-next aria-label="Próximo mês">›</button></div><div class="club-calendar-body"></div></div><div class="club-panel club-day-panel" aria-live="polite"></div></div>';
  const body=$('.club-calendar-body',el), detail=$('.club-day-panel',el), head=$('.club-calendar-top h2',el);
  function step(n){const dt=new Date(Date.UTC(year,month-1+n,1));const nextY=dt.getUTCFullYear(); if(nextY<1900||nextY>2100)return;year=nextY;month=dt.getUTCMonth()+1;selected=null;load();}
  $('[data-prev]',el).onclick=()=>step(-1); $('[data-next]',el).onclick=()=>step(1); $('[data-today]',el).onclick=()=>{year=Number(now.year);month=Number(now.month);selected=today;load();};
  const add=$('.club-add-event',el); if(add) add.onclick=()=>openComposer(null,{type:'evento',date:selected||`${year}-${p2(month)}-01`,onSaved(post){if(post.event_at){selected=luandaInput(post.event_at).slice(0,10);[year,month]=selected.split('-').map(Number);}load();}});
  async function load(){
    const id=++inFlight, ym=`${year}-${p2(month)}`;
    head.textContent=dateLabel(ym+'-01',{month:'long',year:'numeric'});body.innerHTML=clubSkeleton;detail.innerHTML='';
    try{
      const {events,more}=await GET('/api/club/calendar?month='+ym);if(!body.isConnected||id!==inFlight)return;
      const byDay=new Map(); for(const ev of events){if(!byDay.has(ev.date))byDay.set(ev.date,[]);byDay.get(ev.date).push(ev);}
      const offset=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7, days=new Date(Date.UTC(year,month,0)).getUTCDate();
      body.innerHTML=`<div class="club-cal-grid">${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(d=>`<span class="club-week">${d}</span>`).join('')}${'<span class="club-cal-blank" aria-hidden="true"></span>'.repeat(offset)}${Array.from({length:days},(_,i)=>{const day=ym+'-'+p2(i+1), count=byDay.get(day)?.length||0; return `<button class="club-day ${day===today?'is-today':''}" data-day="${day}" aria-pressed="${day===selected}" aria-label="${esc(dateLabel(day,{day:'numeric',month:'long'}))}${count?', '+count+(count===1?' compromisso':' compromissos'):''}" ${day===today?'aria-current="date"':''}>${i+1}${count?`<i aria-hidden="true"></i><small>${count}</small>`:''}</button>`;}).join('')}</div>${more?'<p class="xs mut">Existem mais compromissos deste mês em Publicações.</p>':''}`;
      function showDay(){const list=selected ? byDay.get(selected)||[] : events;detail.innerHTML=`<div class="club-panel-head"><div class="club-pict">${ic('calendar')}</div><div class="grow"><h2>${selected?esc(dateLabel(selected,{day:'numeric',month:'long'})):'Neste mês'}</h2><p>${clubN(list.length)} ${list.length===1?'compromisso':'compromissos'}</p></div>${selected?'<button class="club-inline" data-all>Todo o mês</button>':''}</div>${eventList(list)}`;const all=$('[data-all]',detail);if(all)all.onclick=()=>choose(null);}
      function choose(day){selected=day;$$('[data-day]',body).forEach(b=>b.setAttribute('aria-pressed',b.dataset.day===day));showDay();}
      body.onclick=e=>{const b=e.target.closest('[data-day]');if(b)choose(b.dataset.day);};showDay();
    }catch(e){if(!body.isConnected||id!==inFlight)return;body.innerHTML=`<div class="err">${esc(e.message)}</div><button class="btn ghost sm">Tentar novamente</button>`;$('button',body).onclick=load;}
  }
  return load();
};

Views.ranking = async function(el){
  el.innerHTML=clubHeader('trophy','PARTICIPAÇÃO','Ranking XP','Acompanha a tua participação e conhece os membros mais activos.')+`<div id="club-ranking">${clubSkeleton}</div>`;
  const box=$('#club-ranking',el);
  try{const r=await GET('/api/club/ranking');if(!box.isConnected)return;
    box.innerHTML=`<section class="club-xp"><div class="club-pict">${ic('spark')}</div><div class="grow"><h2>O teu progresso</h2><p>${clubN(r.xp_per_day)} XP por dia com pelo menos uma publicação, comentário, mensagem num canal ou nota. Conversas privadas não contam.</p></div><div class="club-xp-score"><strong>${clubN(r.me?.xp)} <small>XP</small></strong><span>${r.me?.rank ? 'Lugar '+clubN(r.me.rank) : 'Ainda sem posição'}</span></div></section>${clubPanel('trophy','Classificação do clube','Ordenada por dias de participação',leaderList(r.leaders,true))}`;
  }catch(e){if(box.isConnected)box.innerHTML=`<div class="err">${esc(e.message)}</div>`;}
};

function showAvatar(u, anchor) { if (!u.avatar) return; const src='/api/files/'+encodeURIComponent(u.avatar), sh=openSheet(`<h3>${esc(u.name)}</h3><div class="club-avatar-preview"><img src="${src}" alt="Foto de perfil de ${esc(u.name)}"></div>`,{onClose:()=>anchor?.focus()}); $('.club-avatar-preview img',sh.el).onerror=e=>{e.target.parentElement.textContent='Foto de perfil indisponível.';}; }
function cardIdentity(u){return `<div class="club-card-id">${avatar(u,'lg')}<div class="grow"><h2>${esc(u.name)}</h2><p>@${esc(u.username)}</p><span>${esc(u.cargo||roleLabel(u.role))}</span></div></div>`;}
Views.cartao = async function(el){
  el.innerHTML=clubHeader('card','IDENTIFICAÇÃO','Cartão de membro','Apresenta o QR para outro membro aprovado confirmar a tua ligação ao clube.')+`<div id="club-card-box">${clubSkeleton}</div>`;
  const box=$('#club-card-box',el);
  try{const {token,member}=await POST('/api/club/card');if(!box.isConnected)return;const url=`${location.origin}/#/verificar/${encodeURIComponent(token)}`;
    box.innerHTML=`<div class="club-id-layout"><section class="club-id-card"><header><img src="/img/logo.png" alt="" width="52" height="52"><div><b>Clube de Tecnologia</b><small>IMTELC · CARTÃO DE MEMBRO</small></div></header>${cardIdentity(member)}<div class="club-id-qr"><canvas role="img" aria-label="QR para validar este cartão"></canvas><div><b>Validar cartão</b><p>Requer uma sessão de membro aprovada.</p></div></div></section><section class="club-panel club-id-info"><h2>Como validar</h2><ol><li>Mostra o código ao membro que te vai identificar.</li><li>Ele lê o QR e entra no portal, se ainda não tiver sessão.</li><li>O portal confirma se o teu cartão é válido.</li></ol><button type="button" class="btn ghost sm" data-copy>${ic('share')} Copiar ligação de validação</button><a class="club-inline" href="#/perfil">Voltar ao perfil</a></section></div>`;
    QR.draw($('canvas',box),url,{square:true,size:512,fg:'#07111f'});
    $('[data-copy]',box).onclick=async()=>{try{await navigator.clipboard.writeText(url);toast('Ligação copiada.','ok');}catch{const s=openSheet(`<h3>Ligação de validação</h3><input class="in" aria-label="Ligação de validação" readonly value="${esc(url)}">`);$('input',s.el).select();}};
  }catch(e){if(box.isConnected)box.innerHTML=`<div class="err">${esc(e.message)}</div>`;}
};
Views.verificar = async function(el,token){
  el.innerHTML=clubHeader('shield','CARTÃO DE MEMBRO','Validar cartão','Verificação de identidade dentro do portal.')+`<div id="club-verify">${clubSkeleton}</div>`;
  const box=$('#club-verify',el);
  try{if(!token)throw Error('Não foi indicado um cartão.');const r=await GET('/api/club/card/'+encodeURIComponent(token));if(!box.isConnected)return;if(!r.valid)throw Error('Cartão inválido.');box.innerHTML=`<section class="club-panel club-verify-card"><span class="club-verified">✓ Cartão confirmado</span>${cardIdentity(r.member)}</section>`;}catch(e){if(box.isConnected)box.innerHTML=`<div class="err">${esc(e.message)}</div>`;}
};

let quickSearch = null;
const normalizeQuick = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function openQuickSearch(){
  if(!App.user||App.user.status!=='active')return;
  if(quickSearch){$('input',quickSearch.el).focus();return;}
  const previous=document.activeElement;
  const s=openSheet(`<div class="club-command"><h3>Pesquisa rápida</h3><label class="search">${ic('search')}<input class="in" type="search" aria-label="Procurar páginas, membros e conversas" placeholder="Páginas, membros, conversas…" autocomplete="off"></label><div class="club-command-results" aria-live="polite"></div><div class="club-command-keys"><span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span></div></div>`,{cls:'club-command-sheet',ov:'club-command-overlay',noGrab:true,onClose:()=>{quickSearch=null; if(previous?.isConnected)previous.focus();}});
  quickSearch=s;const input=$('input',s.el), results=$('.club-command-results',s.el);let chosen=0, shown=[], members=[], rooms=[];
  const pages=[['Painel','dashboard','painel','gráficos actividade notas hoje'],['Agenda','calendar','agenda','calendário eventos compromissos'],['Conversas','chat','chat','chat mensagem bot assistente ajuda'],['Ranking XP','trophy','ranking','participação classificação pontos'],['Cartão de membro','card','cartao','QR identificação'],['Publicações','note','inicio','anúncios notícias feed'],['Galeria','image','galeria','fotos imagens'],['Membros','users','membros','colegas utilizadores'],['Perfil e cor de destaque','user','perfil','preferências aparência cores tema'],['Convidar','qr','convite','partilhar convite'],...(isAdmin()?[['Administração','shield','admin','csv exportação gestão']]:[])].map(([title,icon,hash,keys])=>({title,icon,hash,keys,kind:'Página'}));
  function activate(i){const item=shown[i];if(!item)return;s.close();if(item.member){App.users[item.member.id]=item.member;showMember(item.member.id);}else location.hash='#/'+item.hash;}
  function highlight(scroll=false){$$('[data-cr]',results).forEach((b,i)=>{b.classList.toggle('selected',i===chosen);if(i===chosen&&scroll)b.scrollIntoView({block:'nearest'});});}
  function draw(){
    const terms=normalizeQuick(input.value).trim().split(/\s+/).filter(Boolean);
    const score=item=>{const label=normalizeQuick(item.title), text=label+' '+normalizeQuick(item.keys);return terms.every(t=>text.includes(t))?(label.startsWith(terms.join(' '))?2:1):0;};
    shown=terms.length?[...pages,...rooms,...members].map(i=>[i,score(i)]).filter(([,v])=>v).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([i])=>i):pages;
    chosen=Math.min(Math.max(0,chosen),Math.max(0,shown.length-1));
    results.innerHTML=shown.length?shown.map((x,i)=>`<button type="button" data-cr="${i}"><span class="club-pict">${x.member?avatar(x.member,'sm'):ic(x.icon)}</span><span class="grow">${esc(x.title)}<small>${esc(x.kind)}${x.member?' · @'+esc(x.member.username):''}</small></span>${ic('arrow')}</button>`).join(''):clubEmpty('Sem resultados para a tua pesquisa.');highlight();
  }
  input.oninput=()=>{chosen=0;draw();}; results.onclick=e=>{const b=e.target.closest('[data-cr]');if(b)activate(Number(b.dataset.cr));};
  s.el.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(shown.length){chosen=(chosen+(e.key==='ArrowDown'?1:shown.length-1))%shown.length;highlight(true);}}else if(e.key==='Enter'&&e.target===input){e.preventDefault();activate(chosen);}});
  draw();input.focus();
  Promise.allSettled([GET('/api/users'),GET('/api/rooms')]).then(([userResult,roomResult])=>{if(quickSearch!==s)return;
    const users=userResult.value?.users || [], byID=new Map(users.map(u=>[u.id,u]));
    members=users.map(u=>({title:u.name,keys:'@'+u.username+' '+(u.turma||''),kind:'Membro',member:u}));
    rooms=(roomResult.value?.rooms||[]).filter(r=>!r.archived&&!r.removed).map(r=>({title:r.kind==='dm'?byID.get(r.peer)?.name||'Mensagem directa':r.name,icon:'chat',kind:'Conversa',hash:'chat/'+encodeURIComponent(r.id),keys:[r.description,byID.get(r.peer)?.username].filter(Boolean).join(' ')}));draw();
  });
}
addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'&&App.user?.status==='active'){e.preventDefault();openQuickSearch();}});
