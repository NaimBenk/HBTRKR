import { yearCount } from './year-goals.mjs';
import { orderedNotes } from './notebook.mjs';
import { icon } from './icons.mjs';
import { move } from './motion.mjs';
import { prepareEpisode, renderEpisode } from './episode.mjs';

function el(tag,cls,text){
    const node = document.createElement(tag);
    if(cls) node.className = cls;
    if(text !== undefined) node.textContent = text;
    return node;
}
const pct = n=> n == null ? '—' : n+'%';
const ratio = row=> row.planned ? row.done+' / '+row.planned : '—';
const two = n=>String(n).padStart(2,'0');
const publicViews = ['overview','regularity','details'];
// Spread the rows evenly: a last page never holds a single leftover line.
const share = (rows,size)=>{
    const pages = Math.ceil(rows.length/size);
    return Array.from({length:pages},(_,i)=>rows.slice(Math.round(i*rows.length/pages),Math.round((i+1)*rows.length/pages)));
};

// Prefer a paragraph, sentence or word boundary. Retain all characters, including
// line breaks, and never split a grapheme in a long, unbroken word.
export function splitCopy(text,fits,locale){
    if(!text) return [text,''];
    const boundaries = [0];
    let probe = 256;
    // A long reflection can fill dozens of pages. Only segment as far as
    // the first oversized prefix, including the last grapheme in full.
    const enough = end=>{
        boundaries.push(end);
        if(end < probe) return false;
        probe *= 2;
        return !fits(text.slice(0,end));
    };
    if(Intl.Segmenter){
        for(const part of new Intl.Segmenter(locale,{granularity:'grapheme'}).segment(text)){
            if(enough(part.index+part.segment.length)) break;
        }
    } else {
        for(const char of text) if(enough(boundaries.at(-1)+char.length)) break;
    }
    let low = 1, high = boundaries.length-1;
    while(low < high){
        const mid = Math.ceil((low+high)/2);
        if(fits(text.slice(0,boundaries[mid]))) low = mid;
        else high = mid-1;
    }
    const limit = boundaries[low];
    if(limit >= text.length) return [text,''];
    const prefix = text.slice(0,limit);
    for(const pattern of [/\n+/gu,/[.!?؟。…]\s+/gu,/\s+/gu]){
        const last = Array.from(prefix.matchAll(pattern)).at(-1);
        if(!last) continue;
        const cut = last.index+last[0].length;
        if(cut >= limit*.65 && boundaries.includes(cut)) return [text.slice(0,cut),text.slice(cut)];
    }
    return [prefix,text.slice(limit)];
}

function meter(value){
    const track = el('div','stage-track');
    const fill = el('i');
    fill.style.width = (value || 0)+'%';
    track.append(fill);
    return track;
}

function scoreboard(body,source,stats,mode,t){
    const rhythm = mode === 'regularity';
    const original = source.querySelector('[data-view="'+mode+'"]');
    if(stats.future || !original){
        body.append(el('p','stage-empty',t(stats.future ? 'Cette période n’a pas encore commencé.' : 'Aucune habitude planifiée')));
        return;
    }
    body.classList.add('stage-board');
    const scores = original.querySelector('.recap-scores').cloneNode(true);
    const spotlight = original.querySelector('.recap-goals')?.cloneNode(true);
    if(spotlight){
        const more = spotlight.querySelector('.goal-more');
        if(more){
            spotlight.querySelector('.goal-lead h4').append(el('small','stage-goal-count',more.textContent));
            more.remove();
        }
        body.append(spotlight);
    }
    body.append(scores);
    const fig = original.querySelector('.recap-figure')?.cloneNode(true);
    if(fig){
        fig.querySelector('.recap-tooltip')?.remove();
        for(const col of fig.querySelectorAll('button')){
            const bar = el('div','recap-col');
            bar.setAttribute('role','img');
            bar.setAttribute('aria-label',col.getAttribute('aria-label'));
            bar.append(...col.childNodes);
            col.replaceWith(bar);
        }
        body.append(fig);
    }
    const takeaway = original.querySelector(rhythm ? '.recap-definition' : '.recap-notes');
    if(takeaway?.children.length) body.append(takeaway.cloneNode(true));
}

function details(stats,t,habitsOnly){
    const {goal,task,rows,annual} = stats;
    const sections = [];
    if(stats.yearGoals?.length) sections.push({title:stats.yearGoalsTitle,checks:true,rows:stats.yearGoals});
    if(!habitsOnly && goal.rows.length){
        sections.push({title:t(annual ? 'Objectifs mensuels':'Objectifs du mois'),rows:goal.rows.map(row=>({
            title:row.title, value:pct(row.percent), rate:row.percent, caption:row.planned ? ratio(row)+' '+t('validations') : t('À évaluer')
        }))});
    }
    if(rows.length){
        sections.push({title:t('Habitudes'),rows:rows.map(row=>({
            title:row.habit.name, value:pct(row.percent), rate:row.percent,
            caption:ratio(row)+'   ·   '+t('Série de validations')+' '+row.best, delta:row.delta
        }))});
    }
    if(!habitsOnly && task.planned){
        const counts = [['Fait',task.done],['Non fait',task.missed]];
        const items = counts.map(([key,n])=>({
            title:t(key), caption:n+' / '+task.planned, value:pct(Math.round(100*n/task.planned)),
            rate:100*n/task.planned, missed:key==='Non fait'
        }));
        if(task.priority.planned) items.push({title:t('Prioritaires terminées'),caption:ratio(task.priority),
            rate:task.priority.percent,value:pct(task.priority.percent)});
        sections.push({title:t('Tâches'),rows:items});
    }
    return sections;
}

// Same reading as the goals page: titles over their group, green once achieved.
function goalRows(body,rows,all){
    body.classList.add('stage-goals');
    const {done,total} = yearCount(all);
    const score = el('div','stage-goals-score');
    const value = el('strong','',String(done));
    value.append(el('small','','/'+total));
    score.append(value,meter(total ? 100*done/total : 0));
    const list = el('ol','');
    for(const {key,goal,group,depth} of rows){
        const item = el('li',group ? 'is-title' : goal.done ? 'is-done' : '');
        item.dataset.depth = depth;
        const name = el('span','',goal.text);
        name.dir = 'auto';
        item.append(name);
        if(group){
            const count = yearCount(all,key);
            if(count.total) item.append(el('bdi','',count.done+'/'+count.total));
        }
        list.append(item);
    }
    body.append(score,list);
}

function detailRows(body,rows,t){
    body.classList.add('stage-ranks');
    for(const row of rows){
        const item = el('article','stage-rank');
        const line = el('div','stage-rank-head');
        const name = el('bdi','',row.title);
        line.append(name);
        if(row.delta) line.append(el('bdi','recap-delta '+(row.delta < 0 ? 'is-down' : 'is-up'),
            (row.delta>0?'+':'')+row.delta+' '+t('pts')));
        line.append(el('strong','',row.value));
        item.classList.toggle('missed',!!row.missed);
        item.append(line,meter(row.rate),el('bdi','stage-caption',row.caption));
        body.append(item);
    }
}

// One month at a time. A reflection always begins on a fresh page.
function notebookSections(stats,notes,locale,t){
    const months = Object.keys(notes).filter(key=>key.startsWith(stats.period)).sort();
    const fmt = new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'});
    const sections = [];
    for(const key of months){
        const period = fmt.format(new Date(key+'-01'));
        let current, gap = false, number = 0;
        const children = new Set(notes[key].filter(note=>note.parentId).map(note=>note.id));
        for(const note of orderedNotes(notes[key])){
            if(!note.text.trim()){ gap = true; continue; }
            const reflection = note.kind === 'reflection';
            const heading = note.kind === 'separator';
            if(!current || heading || reflection || current.reflection){
                current = {period,reflection,rows:[]};
                sections.push(current);
                gap = false;
                number = 0;
                // A short heading names the slide instead of repeating « Notes ».
                if(heading && note.text.length <= 40){
                    current.title = note.text.trim();
                    continue;
                }
            }
            const child = !!note.parentId;
            const index = !heading && !child && !reflection ? two(++number) : '';
            current.rows.push({text:note.text,index,heading,child,grandchild:children.has(note.parentId),important:note.important,gap});
            gap = false;
            if(reflection) current.title = t('Réflexion');
        }
    }
    // A heading without a note keeps its own page.
    for(const section of sections) if(!section.rows.length){
        section.rows.push({text:section.title,index:'',heading:true});
        delete section.title;
    }
    return sections;
}

function noteRow(row){
    const node = el(row.heading ? 'h3' : 'div','stage-line');
    const text = el('span','stage-text',row.text);
    text.dir = 'auto';
    if(row.index) node.append(el('bdi','stage-index',row.index));
    for(const state of ['child','grandchild','important','gap','heading','continued']){
        if(row[state]) node.classList.add('is-'+state);
    }
    node.append(text);
    return {node,text};
}

// Measure in the actual stage font and aspect ratio. Only the current slide is
// mounted after pagination, so hidden pages never enter the exported image.
function notePages(section,build,locale){
    const bodies = [];
    let body;
    function next(){
        body = build(section.title,section.period);
        bodies.push(body);
        body.classList.add('stage-copy',section.reflection ? 'is-reflection' : 'is-list');
    }
    next();
    const fits = ()=>body.scrollHeight <= body.clientHeight+1;
    for(const original of section.rows){
        let row = original;
        while(row.text){
            const {node,text} = noteRow(row);
            body.append(node);
            if(fits()) break;
            // Keep a heading with at least the first line of its story.
            const afterHeading = body.childElementCount === 2 && body.firstElementChild.classList.contains('is-heading');
            if(body.childElementCount > 1 && !afterHeading){
                node.remove();
                next();
                continue;
            }
            if(body.childElementCount === 2){
                text.textContent = row.text.slice(0,65);
                if(!fits()){ node.remove(); next(); continue; }
            }
            const [part,rest] = splitCopy(row.text,part=>{ text.textContent=part; return fits(); },locale);
            text.textContent = part;
            if(!rest) break;
            row = {...row,text:rest,index:'',continued:true,gap:false};
            next();
        }
    }
    grow(bodies,[56,50,45,41,37]);
}

// Few words deserve a large type: take the biggest size every page of the section can hold.
function grow(bodies,sizes){
    const fits = body=>body.scrollHeight<=body.clientHeight+1 && body.scrollWidth<=body.clientWidth+1;
    for(const size of sizes){
        for(const body of bodies) body.style.fontSize = size+'px';
        if(bodies.every(fits)) return;
    }
    for(const body of bodies) body.style.fontSize = '';
}
export function createPresentation({root,host,tabs,t,locale,select,exit}){
    let episode;
    let shown = null;
    let stats, notes, pages = [], index = 0, portrait, idle, revision = 0, total = 0;
    const active = ()=>root.classList.contains('is-presenting');
    const card = root.querySelector('.summary-card');
    const controls = el('div','stage-controls no-export');
    const toolbar = root.querySelector('.summary-toolbar');
    const pager = el('div','stage-pager');
    const count = el('bdi','');
    count.setAttribute('aria-live','polite');
    const arrow = delta=>{
        const button = el('button',delta < 0 ? 'stage-prev':'stage-next');
        button.type = 'button';
        button.append(icon('next'));
        button.onclick = ()=>step(delta);
        return button;
    };
    const prev = arrow(-1), next = arrow(1);
    pager.append(prev,count,next);
    card.prepend(controls);
    controls.append(toolbar,tabs,pager);

    function showControls(show,hideLater=true){
        clearTimeout(idle);
        if(!show && active() && controls.contains(document.activeElement)) host.focus({preventScroll:true});
        root.classList.toggle('controls-visible',show);
        if(show && hideLater) idle = setTimeout(()=>showControls(false),2400);
    }
    function step(by){
        if(!active()) return;
        const target = index+by;
        if(target>=0 && target<pages.length){
            display(target,by);
            return;
        }
        if(episode) return;
        // Public statistics can be traversed without ever exposing notes.
        const modes = publicViews.indexOf(host.dataset.slide);
        const adjacent = modes>=0 && publicViews[modes+by];
        if(adjacent) select(adjacent,by<0);
    }
    function display(target,direction=0){
        index = Math.max(0,Math.min(pages.length-1,target));
        const page = pages[index];
        const mode = episode ? -1 : publicViews.indexOf(host.dataset.slide);
        prev.disabled = index===0 && mode<=0;
        next.disabled = index===pages.length-1 && (mode<0 || mode===publicViews.length-1);
        const number = index+1+Math.max(0,mode);
        count.textContent = number+' / '+total;
        page.querySelector('.stage-number').textContent = two(number)+' / '+two(total);
        page.style.setProperty('--progress',total>1 ? (number-1)/(total-1) : 1);
        host.querySelectorAll('.stage-sheet').forEach(child=>{if(child!==page) child.remove();});
        if(page.parentNode!==host) host.append(page);
        fit();
        if(!controls.contains(document.activeElement) || document.activeElement?.disabled) host.focus({preventScroll:true});
        // Replay the entrance on every visit; a data refresh keeps the slide still.
        page.classList.remove('is-entering');
        if(direction || !shown){
            void page.offsetWidth;
            page.classList.add('is-entering');
            page.style.setProperty('--from',Math.sign(direction)*(document.dir==='rtl' ? -1 : 1)*26+'px');
        }
        shown = page;
    }
    function fit(){
        const page = pages[index];
        if(!page || !active()) return;
        const width = portrait ? 720:1280, height = portrait ? 1280:720;
        const scale = Math.min(host.clientWidth/width,host.clientHeight/height);
        page.style.transform = 'translate(-50%, -50%) scale('+scale+')';
    }
    function render(target=0,direction=0){
        if(!active() || !stats || !host.clientWidth) return;
        const current = ++revision;
        const mode = episode ? 'episode' : host.dataset.slide;
        portrait = host.clientWidth < host.clientHeight;
        host.querySelector('.stage-sheet')?.remove();
        pages = [];
        const lang = locale();
        const format = options=>new Intl.DateTimeFormat(lang,{timeZone:'UTC',...options});
        const period = format(stats.annual ? {year:'numeric'} : {month:'long',year:'numeric'}).format(new Date(stats.start));
        const label = {overview:'Synthèse',regularity:'Régularité',details:'Détail',notes:'Notes',episode:'Épisode'}[mode];
        const range = format({day:'numeric',month:'short'});
        const partial = stats.current ? range.format(new Date(stats.start))+' – '+range.format(new Date(stats.end)) : '';
        function build(title,month){
            const page = el('section','stage-sheet stage-'+mode);
            page.classList.toggle('portrait',portrait);
            const head = el('header','stage-head');
            const eyebrow = el('div','stage-eyebrow');
            const brand = document.querySelector('#appTitle .brand-wordmark');
            if(brand) eyebrow.append(brand.cloneNode(true));
            eyebrow.append(el('span','stage-period',month || period));
            if(!month && partial) eyebrow.append(el('span','',partial));
            head.append(eyebrow,el('h2','',title || t(label)));
            const content = el('div','stage-content');
            const foot = el('footer','stage-foot');
            foot.append(el('span','',episode ? t(label)+' '+Number(stats.period.slice(5)) : t(stats.annual ? 'Bilan annuel' : 'Bilan mensuel')));
            // Reserve the counter height before measuring long notes.
            foot.append(el('i',''),el('bdi','stage-number','00 / 00'));
            page.append(head,content,foot);
            host.append(page);
            pages.push(page);
            return content;
        }
        const perPage = portrait ? 7 : 5;
        const perGoals = portrait ? 14 : 16;
        const sections = details(stats,t,!!episode);
        function addStatistics(view){
            if(view!=='details'){
                scoreboard(build(episode ? t(view==='overview'?'Synthèse':'Régularité') : undefined),host,stats,view,t);
                return;
            }
            for(const {title,rows,checks} of sections){
                for(const part of share(rows,checks ? perGoals : perPage)){
                    if(checks) goalRows(build(title),part,rows);
                    else detailRows(build(title),part,t);
                }
            }
        }
        if(episode){
            renderEpisode({stats,data:episode,locale:lang,t,period,build,
                statistics:()=>publicViews.forEach(addStatistics),
                sections:episode.includeNotes ? notebookSections(stats,notes,lang,t) : [],
                notes:section=>notePages(section,build,lang)});
            total=pages.length;
        } else if(mode==='notes'){
            for(const section of notebookSections(stats,notes,lang,t)) notePages(section,build,lang);
            total = pages.length || 1;
        } else {
            // The public report is one deck. Notes have an independent page count.
            total = 2+Math.max(1,sections.reduce((n,{rows,checks})=>n+Math.ceil(rows.length/(checks ? perGoals : perPage)),0));
            addStatistics(mode);
        }
        if(!pages.length) build().append(el('p','stage-empty',t(mode==='notes' ? 'Aucune note pour cette période.' : 'Aucune donnée pour cette période.')));
        for(const page of pages){
            const body = page.querySelector('.stage-content');
            if(body.classList.contains('stage-goals')) grow([body],portrait ? [34,30,27,24,21,18] : [38,34,30,27,24,21,18]);
            else if(body.classList.contains('stage-ranks')) grow([body],[42,38,34,30,27,25,23]);
            else if(body.classList.contains('episode-words')) grow([body],[104,92,80,70,60,52,45,38,32]);
            else if(body.classList.contains('episode-next')) grow([body],[84,74,64,56,48,42,36,30,25]);
            else if(body.classList.contains('episode-figures')) grow([body],[72,64,56,48,42,36,30]);
        }
        prev.setAttribute('aria-label',t('Page précédente'));
        next.setAttribute('aria-label',t('Page suivante'));
        display(target,direction);
        if(document.fonts.status==='loading') document.fonts.ready.then(()=>{
            if(active() && revision===current) render(index);
        });
    }

    new ResizeObserver(()=>{
        if(!active() || !host.clientWidth) return;
        if(portrait !== (host.clientWidth<host.clientHeight)) render(index);
        else fit();
    }).observe(host);
    root.addEventListener('keydown',event=>{
        if(!active() || event.altKey || event.ctrlKey || event.metaKey) return;
        if(event.key==='Tab'){ showControls(true,false); return; }
        if(event.key==='Escape'){
            event.stopPropagation();
            event.preventDefault();
            exit();
            return;
        }
        if(event.key.toLowerCase()==='h'){
            showControls(!root.classList.contains('controls-visible'),false);
            return;
        }
        if(event.defaultPrevented) return;
        const rtl = document.dir==='rtl' ? -1 : 1;
        const by = {ArrowLeft:-rtl,ArrowRight:rtl,PageDown:1,PageUp:-1}[event.key];
        if(by){ event.preventDefault(); step(by); }
    });
    controls.addEventListener('pointerenter',e=>{
        if(active() && e.pointerType==='mouse') showControls(true,false);
    });
    root.addEventListener('pointermove',event=>{
        if(active() && event.pointerType==='mouse') showControls(true,!controls.contains(event.target));
    },{passive:true});
    let start;
    host.addEventListener('pointerdown',event=>{
        if(active() && event.isPrimary && event.button===0) start={x:event.clientX,y:event.clientY,id:event.pointerId};
    });
    host.addEventListener('pointercancel',()=>{start=null;});
    host.addEventListener('pointerup',event=>{
        if(!active() || event.pointerId!==start?.id) return;
        const dx = start.x-event.clientX, dy = start.y-event.clientY;
        start=null;
        if(Math.abs(dx)>40 && Math.abs(dx)>Math.abs(dy)) step(Math.sign(dx)*(document.dir==='rtl'?-1:1));
        else if(Math.hypot(dx,dy)<10) showControls(!root.classList.contains('controls-visible'));
    });
    return {
        prepare(store,launch){
            const period = stats.period;
            prepareEpisode({period,...store,t,locale:locale(),
                hasNotes:notes[period]?.some(note=>note.text.trim()),
                launch(data){
                    if(stats.period!==period || root.classList.contains('hidden')) return;
                    episode=data;
                    root.classList.toggle('is-episode',!!episode);
                    launch();
                }});
        },
        update(data,notebook){
            stats=data;
            notes=notebook;
            if(active()) render(index);
        },
        show(last=false,direction=0){ shown = null; render(last ? Infinity : 0,direction); },
        start(){
            host.focus({preventScroll:true});
            showControls(false);
        },
        stop(){
            episode=null;
            shown=null;
            root.classList.remove('is-episode');
            revision++;
            showControls(false);
            host.querySelector('.stage-sheet')?.remove();
            pages=[];
            index=0;
        }
    };
}
