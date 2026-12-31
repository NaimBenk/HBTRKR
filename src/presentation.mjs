import { yearCount, yearRows } from './year-goals.mjs';
import { flaggedNotes, orderedNotes } from './notebook.mjs';
import { icon } from './icons.mjs';
import { capital, lookBack, prepareEpisode, yearEpisode, renderMonth, renderYear, renderNext } from './episode.mjs';

function el(tag,cls,text){
    const node = document.createElement(tag);
    if(cls) node.className = cls;
    if(text !== undefined) node.textContent = text;
    return node;
}
const pct = n=> n == null ? '—' : n+'%';
// Digits and signs keep their order inside an Arabic sentence.
const ltr = text=>'\u2066'+text+'\u2069';
const two = n=>String(n).padStart(2,'0');
// Spread the rows evenly: a last page never holds a single leftover line.
const cut = (rows,pages)=>Array.from({length:pages},(_,i)=>rows.slice(Math.round(i*rows.length/pages),Math.round((i+1)*rows.length/pages)));
const share = (rows,size)=>cut(rows,Math.ceil(rows.length/size));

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

// One rate, how it moved, and the shape of the period. Nothing else to read aloud.
function scoreboard(body,source,stats,t){
    const original = source.querySelector('[data-view=overview]');
    const figure = original?.querySelector('.recap-figure');
    if(stats.future || !figure){
        body.append(el('p','stage-empty',t(stats.future ? 'Cette période n’a pas encore commencé.' : 'Aucune habitude planifiée')));
        return;
    }
    body.classList.add('stage-board');
    const lead = el('div','stage-lead');
    lead.append(el('span','',t('Habitudes réalisées')),el('strong','',pct(stats.percent)));
    if(stats.delta!=null) lead.append(change(stats.delta,t));
    lead.append(el('p','',stats.perfect+' '+t('jours complets')));
    if(stats.longest>1) lead.append(el('p','',t('Meilleure série')+' · '+stats.longest));
    const chart = figure.cloneNode(true);
    chart.querySelector('.recap-tooltip')?.remove();
    for(const col of chart.querySelectorAll('button')){
        const bar = el('div','recap-col');
        bar.setAttribute('role','img');
        bar.setAttribute('aria-label',col.getAttribute('aria-label'));
        bar.append(...col.childNodes);
        col.replaceWith(bar);
    }
    body.append(lead,chart);
}
const change = (delta,t)=>el('bdi','recap-delta '+(delta<0 ? 'is-down' : delta>0 ? 'is-up' : ''),ltr((delta>0 ? '+' : '')+delta)+' '+t('pts'));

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

// A band per group: something to talk from, nothing to read out.
function lookBackRows(body,rows,t){
    body.classList.add('stage-look');
    let list, last;
    for(const {group,text,months} of rows){
        if(group!==last){
            const band = el('section','is-'+group.kind), head = el('header','');
            head.append(el('strong','',String(group.list.length)),el('h3','',t(group.title)));
            list = el('ul','');
            band.append(head,list);
            body.append(band);
            last = group;
        }
        const item = el('li',''), name = el('span','',text);
        name.dir = 'auto';
        item.append(icon(group.kind==='missed' ? 'cross' : 'check'),name);
        if(months) item.append(el('small','',t('3 mois')));
        list.append(item);
    }
}

// From the strongest to the weakest: the last lines are the ones to talk about.
function habitRows(body,rows,annual,months,t){
    body.classList.add('stage-ranks');
    body.classList.toggle('is-year',annual);
    for(const row of rows){
        const item = el('article','stage-rank');
        const line = el('div','stage-rank-head');
        line.append(el('bdi','',row.habit.name));
        if(row.delta) line.append(change(row.delta,t));
        line.append(el('strong','',pct(row.percent)));
        item.classList.toggle('is-falling',row.delta<=-10);
        item.append(line);
        if(annual){
            const year = el('div','stage-months');
            row.months.forEach((month,index)=>{
                const cell = el('div',month.planned ? '' : 'is-empty'), bar = el('i','');
                bar.style.height = Math.max(3,month.percent || 0)+'%';
                bar.style.setProperty('--level',(month.percent || 0)/100);
                const track = el('div','stage-month-bar');
                track.append(bar);
                cell.append(el('bdi','',month.planned ? String(month.percent) : '—'),track,el('span','',months[index]));
                year.append(cell);
            });
            item.append(year);
        } else {
            const track = meter(row.percent);
            if(row.previous?.planned){
                const mark = el('b','');
                mark.style.insetInlineStart = row.previous.percent+'%';
                track.append(mark);
            }
            item.append(track);
        }
        body.append(item);
    }
}
// The flagged notes of the year, by pages of eighteen at most: half a year when it fits.
export function yearMoments(year,notes){
    const pages = [];
    let page, half, room;
    for(const [month,list] of flaggedNotes(notes,year)){
        const texts = list.map(note=>note.text.trim());
        while(texts.length){
            const side = Number(month.slice(5))>6;
            if(!page || side!==half || room<Math.min(3,texts.length)){ pages.push(page = []); half = side; room = 18; }
            const part = texts.splice(0,room);
            page.push([month,part]);
            room -= part.length;
        }
    }
    return pages;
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
const sections = new WeakMap();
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
    // The pages of a section share one size, found when the first of them is shown.
    for(const body of bodies) sections.set(body,bodies);
}

// The type sizes of each kind of page, from the largest down.
const scales = {
    'stage-copy':[56,50,45,41,37],
    'stage-goals':[38,34,30,27,24,21],
    'stage-look':[46,42,38,34,30,27,24],
    'stage-ranks':[42,38,34,30,27,25,23,20,18],
    'episode-words':[104,92,80,70,60,52,45,38,32],
    'episode-next':[84,74,64,56,48,42,36,30,25],
    'episode-figures':[72,64,56,48,42,36,30],
    'episode-back':[92,82,72,64,56,48,42,36,30],
    'episode-moments':[40,36,32,28,25,22,19],
    'episode-moods':[46,42,38,34,30,27,24,21]
};
const sizesOf = body=>scales[Object.keys(scales).find(kind=>body.classList.contains(kind))];

// Few words deserve a large type: take the biggest size every page of the section can hold.
const holds = body=>body.scrollHeight<=body.clientHeight+1 && body.scrollWidth<=body.clientWidth+1
    // A row that is only given a share of the page lets its words run over the next one.
    && [...body.querySelectorAll('.stage-rank,.stage-rank-head')].every(box=>box.scrollHeight<=box.clientHeight+1 && box.scrollWidth<=box.clientWidth+1)
    && [...body.querySelectorAll('.episode-figure,.episode-figure > strong')].every(box=>box.scrollWidth<=box.clientWidth+1 && box.scrollHeight<=box.clientHeight+(box.matches('strong') ? 20 : 1));
function grow(bodies,sizes){
    for(const size of sizes){
        for(const body of bodies) body.style.fontSize = size+'px';
        if(bodies.every(holds)) return;
    }
    for(const body of bodies) body.style.fontSize = '';
}
// One deck for every report. `deck` says what it holds: the notes alone, a month with
// what was typed for the show, a year, or December followed by its year.
export function createPresentation({root,host,tabs,t,locale,mark,exit}){
    let deck = {};
    let shown = null;
    let stats, notes, pages = [], index = 0, portrait, idle, ahead, revision = 0;
    const active = ()=>root.classList.contains('is-presenting');
    const card = root.querySelector('.summary-card');
    const controls = el('div','stage-controls no-export');
    const toolbar = root.querySelector('.summary-toolbar');
    const pager = el('div','stage-pager');
    const count = el('bdi','');
    const arrow = delta=>{
        const button = el('button',delta < 0 ? 'stage-prev':'stage-next');
        button.type = 'button';
        button.append(icon('next'));
        button.onclick = ()=>step(delta);
        return button;
    };
    const prev = arrow(-1), next = arrow(1);
    pager.append(prev,count,next);
    // Outside the controls: hidden buttons are never read out.
    const status = el('p','sr-only');
    status.setAttribute('role','status');
    card.prepend(controls,status);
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
        if(target>=0 && target<pages.length) display(target,by);
    }
    // The tabs are the chapters of the deck. In December, stay in the part on screen.
    function jump(chapter){
        const current = pages[index];
        const inside = pages.filter(page=>page.dataset.chapter===chapter);
        const page = inside.find(page=>page.dataset.part===current?.dataset.part) || inside[0];
        if(page && page!==current) display(pages.indexOf(page),pages.indexOf(page)-index);
    }
    function display(target,direction=0){
        index = Math.max(0,Math.min(pages.length-1,target));
        const page = pages[index];
        const total = pages.length, number = index+1;
        prev.disabled = index===0;
        next.disabled = number===total;
        mark(page.dataset.chapter);
        count.textContent = number+' / '+total;
        status.textContent = page.querySelector('h2').textContent+', '+count.textContent;
        page.querySelector('.stage-number').textContent = two(number)+' / '+two(total);
        page.style.setProperty('--progress',total>1 ? (number-1)/(total-1) : 1);
        host.querySelectorAll('.stage-sheet').forEach(child=>{if(child!==page) child.remove();});
        if(page.parentNode!==host) host.append(page);
        size(page);
        // A weight met for the first time was measured with another font: compose again once it is there.
        const current = revision;
        if(document.fonts.status==='loading') document.fonts.ready.then(()=>{
            if(active() && revision===current) render(index);
        });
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
        prepare(pages[index+1],current);
    }
    // The next page finds its type size while this one is read: turning it is immediate.
    function prepare(page,current){
        clearTimeout(ahead);
        if(!page || page.dataset.sized) return;
        ahead = setTimeout(()=>{
            if(!active() || revision!==current || page.parentNode) return;
            host.append(page);
            size(page);
            void page.offsetHeight;
            page.remove();
        },900);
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
        revision++;
        portrait = host.clientWidth < host.clientHeight;
        host.querySelector('.stage-sheet')?.remove();
        pages = [];
        const lang = locale();
        const format = options=>new Intl.DateTimeFormat(lang,{timeZone:'UTC',...options});
        const range = format({day:'numeric',month:'short'});
        const finale = !!deck.year;
        let part, chapter = '';
        function open(stats,source){
            part = {stats,source,
                period:format(stats.annual ? {year:'numeric'} : {month:'long',year:'numeric'}).format(new Date(stats.start)),
                partial:stats.current ? range.format(new Date(stats.start))+' – '+range.format(new Date(stats.end)) : ''};
        }
        const footer = finale || !stats.annual ? t('Épisode')+' '+Number((deck.month || stats.period).slice(5)) : t('Bilan annuel');
        function build(title,month){
            const page = el('section','stage-sheet');
            page.dataset.chapter = chapter;
            page.dataset.part = part.stats.period;
            page.classList.toggle('portrait',portrait);
            const head = el('header','stage-head');
            const eyebrow = el('div','stage-eyebrow');
            const brand = document.querySelector('#appTitle .brand-wordmark');
            if(brand) eyebrow.append(brand.cloneNode(true));
            eyebrow.append(el('span','stage-period',capital(month || part.period,lang)));
            if(!month && part.partial) eyebrow.append(el('span','',part.partial));
            head.append(eyebrow,el('h2','',title));
            const content = el('div','stage-content');
            const foot = el('footer','stage-foot');
            // Reserve the counter height before measuring long notes.
            foot.append(el('span','',footer),el('i',''),el('bdi','stage-number','00 / 00'));
            page.append(head,content,foot);
            // Only the page being composed is in the document: the others cost no layout.
            pages.at(-1)?.remove();
            host.append(page);
            pages.push(page);
            return content;
        }
        // As few pages as the length of the lines allows, at a size still read from afar.
        function fitted(title,rows,fill){
            if(!rows.length) return;
            const compose = (body,part)=>{
                body.replaceChildren();
                fill(body,part);
                body.style.fontSize = sizesOf(body).at(-1)+'px';
                return holds(body);
            };
            const first = build(title);
            let count = 1;
            while(count<rows.length && !cut(rows,count).every(part=>compose(first,part))) count++;
            const bodies = cut(rows,count).map((part,index)=>{
                const body = index ? build(title) : first;
                compose(body,part);
                return body;
            });
            for(const body of bodies) sections.set(body,bodies);
        }
        const goalPages = (title,rows)=>fitted(title,rows,(body,part)=>goalRows(body,part,rows));
        // December shows both: the year always names itself.
        const titled = name=>t(name)+(part.stats.annual ? ' '+part.stats.period : '');
        function statistics(views){
            const {stats,source} = part;
            for(const view of views){
                chapter = view==='overview' ? view : 'details';
                if(view==='overview') scoreboard(build(titled('Synthèse')),source,stats,t);
                else if(view==='goals'){
                    if(stats.yearGoals?.length) goalPages(stats.yearGoalsTitle,stats.yearGoals);
                } else {
                    const rows = [...stats.rows].sort((a,b)=>b.percent-a.percent);
                    const initial = format({month:'narrow'}), months = Array.from({length:12},(_,index)=>initial.format(new Date(Date.UTC(2026,index,1))));
                    for(const page of share(rows,stats.annual ? (portrait ? 5 : 4) : portrait ? 8 : 6)) habitRows(build(titled('Habitudes')),page,stats.annual,months,t);
                }
            }
            chapter = '';
        }
        // The facts are told first; the reflections come after the pictures.
        function notePart(reflections){
            chapter = 'notes';
            for(const section of notebookSections(stats,notes,lang,t).filter(section=>reflections===undefined || !!section.reflection===reflections)) notePages({...section,title:section.title || t('Notes')},build,lang);
            chapter = '';
        }
        function yearPart(stats,source){
            open(stats,source);
            const history = deck.history(), next = String(Number(stats.period)+1);
            renderYear({stats,data:deck.data,history,moments:yearMoments(stats.period,notes),locale:lang,t,finale,build,statistics});
            // The goals first, reached or not, then what nobody had planned.
            const rows = lookBack(stats,history[stats.period]).flatMap(group=>group.list.map(item=>({...item,group})));
            const look = (body,part)=>lookBackRows(body,part,t);
            fitted(t('Objectifs')+' '+stats.period,rows.filter(({group})=>group.kind!=='extra'),look);
            fitted(t('Avec le recul')+' · '+stats.period,rows.filter(({group})=>group.kind==='extra'),look);
            const ahead = yearRows(deck.yearGoals?.() || {},next);
            if(ahead.length) goalPages(t('Objectifs')+' '+next,ahead);
        }
        open(stats,host);
        if(deck.notesOnly) notePart();
        else if(stats.annual){
            // The same pages as the end of December, down to the first step of January.
            yearPart(stats,host);
            if(deck.data.goals.length) renderNext({data:deck.data,t,build});
        }
        else {
            const month = part;
            renderMonth({stats,data:{...deck.data,history:deck.history()},locale:lang,t,period:part.period,finale,build,statistics,
                notes:reflections=>{ if(deck.data.includeNotes) notePart(reflections); }});
            if(finale) yearPart(deck.year.stats,deck.year.source);
            part = month;
            renderNext({data:deck.data,t,build});
        }
        if(!pages.length) build(t('Notes')).append(el('p','stage-empty',t('Aucune note pour cette période.')));
        // A tab without a page has nothing to open.
        const chapters = new Set(pages.map(page=>page.dataset.chapter));
        for(const tab of tabs.children) tab.hidden = !chapters.has(tab.dataset.mode);
        root.classList.toggle('one-chapter',[...tabs.children].filter(tab=>!tab.hidden).length<2);
        prev.setAttribute('aria-label',t('Page précédente'));
        next.setAttribute('aria-label',t('Page suivante'));
        display(target,direction);
    }
    // The largest type each kind of page can hold, found when the page is first shown.
    function size(page){
        if(page.dataset.sized) return;
        page.dataset.sized = 'true';
        const body = page.querySelector('.stage-content'), sizes = sizesOf(body);
        if(!sizes) return;
        // Compared side by side, then only the page on screen stays.
        const section = sections.get(body) || [body], sheets = section.map(body=>body.parentElement);
        for(const sheet of sheets) if(sheet!==page) host.append(sheet);
        grow(section,sizes);
        for(const sheet of sheets){
            sheet.dataset.sized = 'true';
            if(sheet!==page) sheet.remove();
        }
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
        async prepare(store,launch){
            const period = stats.period;
            if(stats.annual){
                const data = await yearEpisode({period,...store,locale:locale()});
                if(stats.period===period && !root.classList.contains('hidden')) launch({data,history:store.read,yearGoals:store.yearGoals});
                return;
            }
            prepareEpisode({period,...store,t,locale:locale(),
                hasNotes:notes[period]?.some(note=>note.text.trim()),
                launch(data){
                    if(stats.period!==period || root.classList.contains('hidden')) return store.cover(false);
                    launch({data,month:period,history:store.read,yearGoals:store.yearGoals,annual:period.endsWith('-12') && store.annual});
                }});
        },
        update(data,notebook){
            stats=data;
            notes=notebook;
            if(!active()) return;
            if(deck.annual) deck.year=deck.annual();
            render(index);
        },
        show(content){
            deck = {...content,year:content.annual ? content.annual() : null};
            shown = null;
            render();
        },
        jump,
        start(){
            host.focus({preventScroll:true});
            showControls(false);
        },
        stop(){
            for(const {url} of [...(deck.data?.photos || []),...(deck.data?.yearPhotos || [])]) URL.revokeObjectURL(url);
            deck={};
            shown=null;
            status.textContent='';
            root.classList.remove('one-chapter');
            for(const tab of tabs.children) tab.hidden=false;
            revision++;
            showControls(false);
            host.querySelector('.stage-sheet')?.remove();
            pages=[];
            index=0;
        }
    };
}
