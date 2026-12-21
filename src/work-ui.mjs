import { icon } from './icons.mjs';
import { equal } from './sync-model.mjs';
import { validEntry, timeText, asMinutes, offsetDate, weekday, paySummary, occurs, overlaps } from './work.mjs';
import { holidayName } from './holidays.mjs';

function el(tag,css,text){
    const node = document.createElement(tag);
    if(css) node.className = css;
    if(text!==undefined) node.textContent = text;
    return node;
}
function action(text,fn,symbol,css='app-button'){
    const node = el('button',css);
    node.type = 'button';
    if(symbol) node.append(icon(symbol));
    if(text) node.append(text);
    node.onclick = fn;
    return node;
}
function namedButton(title,fn,symbol){
    const node = action('',fn,symbol,'note-action');
    node.setAttribute('aria-label',title);
    node.title = title;
    return node;
}
function choice(options,value,label){
    const select = el('select','app-input');
    select.setAttribute('aria-label',label);
    for(const [key,name] of options) select.add(new Option(name,key));
    select.value = value;
    return select;
}
const minuteNow = ()=>{
    const date = new Date();
    return date.getHours()*60+date.getMinutes();
};
const duration = minutes => timeText(minutes).replace(':',' h ');
const sortByTime = ([,a],[,b])=>a.date.localeCompare(b.date) || a.start-b.start;
const termsOf = ({name,rate,premium,from,until})=>({name,rate,premium,from,until});

export function createWorkUI({t,locale,today,id,notify,read,write,openDay,setAnchor}){
    let selectedJob = '';
    const records = type => Object.entries(read()).filter(([,entry])=>entry.type===type);
    const dateLabel = (key,options={weekday:'short',day:'numeric',month:'short'}) =>
        new Date(key+'T12:00:00').toLocaleDateString(locale(),options);
    const money = cents => (cents/100).toLocaleString(locale(),{style:'currency',currency:'EUR'});
    const error = () => t('Impossible d’enregistrer. Rouvre le formulaire pour réessayer.');
    const conflict = () => t('Modification sur un autre appareil. Rouvre le formulaire.');
    const dialog = el('dialog','glass work-dialog');
    dialog.setAttribute('aria-labelledby','workTitle');
    document.body.append(dialog);

    function refresh(){
        for(const section of document.querySelectorAll('.work-panel')) section.refresh();
    }

    async function change(key,before,after){
        const work = {...read()};
        if(!equal(work[key],before)) return conflict();
        delete work[key];
        if(after){
            const destination = key==='running' && after.type==='shift' ? before.entryId : key;
            if(!validEntry(destination,after)) return t('Vérifie les horaires et les valeurs.');
            if(work[destination]) return conflict();
            work[destination] = after;
        }
        if(!await write(work)) return error();
        refresh();
        return '';
    }

    function editor(title,key,before){
        const form = el('form','work-form');
        const head = el('header','work-row');
        const heading = el('h2','',t(title));
        heading.id = 'workTitle';
        head.append(heading,namedButton(t('Fermer'),()=>dialog.close(),'cross'));
        const fields = el('div','work-fields');
        const message = el('p','work-error');
        message.setAttribute('role','alert');
        const footer = el('footer','work-row');
        const save = action(t('Enregistrer'),null,'check','app-button app-button--primary');
        save.type = 'submit';
        async function commit(value){
            if(save.disabled) return;
            save.disabled = true;
            const problem = await change(key,before,value);
            if(problem) message.textContent = problem;
            else dialog.close();
            save.disabled = false;
        }
        if(before){
            const remove = action(t('Supprimer'),()=>{
                if(window.confirm(t('Supprimer cet élément ?'))) commit(null);
            },'trash','app-button work-danger');
            footer.append(remove);
        }
        footer.append(save);
        form.append(head,fields,message,footer);
        function field(label,type,value,attrs={},wide=false){
            const box = el('label',wide?'work-wide':'',t(label));
            const input = typeof type==='string' ? el('input','app-input') : type;
            if(typeof type==='string') Object.assign(input,{type,value,required:true},attrs);
            box.append(input);
            fields.append(box);
            return input;
        }
        function show(build){
            form.onsubmit = event=>{
                event.preventDefault();
                const value = build();
                if(typeof value==='string') message.textContent = value;
                else commit(value);
            };
            dialog.replaceChildren(form);
            dialog.showModal();
            fields.querySelector('input,select')?.focus({preventScroll:true});
        }
        return {field,fields,show};
    }

    function editJob(key=id()){
        const job = read()[key];
        const {field,fields,show} = editor(job?'Modifier l’emploi':'Nouvel emploi',key,job);
        const name = field('Emploi','text',job?.name || '',{maxLength:100,required:!job},true);
        const limits = {min:0,max:99999.99,step:0.01};
        const rate = field('Tarif normal (€/h)','number',job ? job.rate/100 : '',limits);
        const premium = field('Tarif majoré (€/h)','number',job ? job.premium/100 : '',limits);
        const from = field('Majoration dès','time',timeText(job?.from ?? 1260));
        const until = field('Jusqu’à','time',timeText(job?.until ?? 0));
        fields.append(el('p','work-wide frost-muted',t('Les anciens pointages gardent leurs tarifs. La pause est déduite des heures normales en premier.')));
        show(()=>{
            if(!name.value.trim()) return job ? null : t('Nom requis');
            if(asMinutes(from.value)<=asMinutes(until.value)) return t('La plage majorée doit passer par minuit.');
            if(records('job').some(([other,item])=>other!==key && item.name.toLowerCase()===name.value.trim().toLowerCase())) return t('Ce nom est déjà utilisé.');
            selectedJob = key;
            return {type:'job',name:name.value.trim(),rate:Math.round(rate.valueAsNumber*100),premium:Math.round(premium.valueAsNumber*100),
                from:asMinutes(from.value),until:asMinutes(until.value)};
        });
    }

    function editShift(date,key=id()){
        const old = read()[key], running = key==='running';
        const stale = running && old.date!==today() && (offsetDate(old.date,1)!==today() || minuteNow()>=old.start);
        const jobs = new Map(records('job'));
        if(!jobs.size && !old) return editJob();
        if(old) jobs.set(old.job,old.terms);
        const {field,fields,show} = editor(running?'Pointer la sortie':old?'Modifier le pointage':'Ajouter un pointage',key,old);
        const job = field('Emploi',choice(Array.from(jobs,([k,v])=>[k,v.name]),old?.job || selectedJob || jobs.keys().next().value,t('Emploi')),null,{},true);
        const day = field('Date','date',old?.date || date,{},true);
        const start = field('Arrivée','time',timeText(old?.start ?? 540));
        const end = field('Sortie','time',stale ? '' : timeText(running ? minuteNow() : old?.end ?? 1020));
        const pause = field('Pause (min)','number',old?.pause || 0,{min:0,max:1439});
        const preview = el('output','work-preview');
        const detail = el('p','work-wide frost-muted');
        fields.append(preview,detail);
        function build(){
            if(!jobs.has(job.value)) return conflict();
            const terms = termsOf(jobs.get(job.value));
            const shift = {type:'shift',job:job.value,terms,date:day.value,start:asMinutes(start.value),
                end:asMinutes(end.value),pause:pause.valueAsNumber};
            if(!validEntry('preview',shift)) return t('Vérifie les horaires et les valeurs.');
            return shift;
        }
        function estimate(){
            const item = build();
            if(typeof item==='string'){ preview.textContent='—'; detail.textContent=item; return; }
            const result = paySummary([item]);
            preview.textContent = duration(result.total)+' · '+money(result.pay);
            detail.textContent = (item.end<item.start?t('Sortie le lendemain')+' · ':'')+
                duration(result.regular)+' × '+money(item.terms.rate)+' + '+duration(result.night)+' × '+money(item.terms.premium);
        }
        fields.oninput = estimate;
        estimate();
        show(()=>{
            const item = build();
            if(typeof item==='string') return item;
            if(job.value!==old?.job && !equal(jobs.get(job.value),read()[job.value])) return conflict();
            selectedJob = job.value;
            return item;
        });
    }

    function payCard(shifts,caption){
        const total = paySummary(shifts);
        const card = el('div','pay-card');
        card.append(el('small','',caption),el('strong','',money(total.pay)),el('bdi','',duration(total.total)));
        for(const [label,minutes,amount] of [['Heures normales',total.regular,total.basePay],['Heures majorées',total.night,total.nightPay]]){
            const row = el('div','work-row');
            row.append(el('span','',t(label)),el('bdi','',duration(minutes)),el('bdi','',money(amount)));
            card.append(row);
        }
        return card;
    }

    function renderPay(section,key,month){
        const jobs = records('job');
        const active = read().running;
        if(!jobs.some(([k])=>k===selectedJob)) selectedJob = jobs[0]?.[0] || '';
        const toolbar = el('div','work-row work-jobs');
        if(jobs.length){
            const select = choice(jobs.map(([k,v])=>[k,v.name]),selectedJob,t('Emploi'));
            select.onchange = ()=>{ selectedJob=select.value; refresh(); };
            toolbar.append(select,namedButton(t('Modifier l’emploi'),()=>editJob(selectedJob),'edit'));
        }
        toolbar.append(action(t('Nouvel emploi'),()=>editJob(),'add'));
        section.append(toolbar);
        if(active){
            const stop = action(t('Pointer la sortie'),()=>editShift(active.date,'running'),'clock','app-button work-danger');
            const line = el('div','work-row');
            line.append(el('strong','',active.terms.name+' · '+dateLabel(active.date)+' · '+timeText(active.start)),stop);
            section.append(line);
        }
        if(jobs.length){
            const job = read()[selectedJob];
            const terms = el('p','work-rate frost-muted',money(job.rate)+'/h · '+timeText(job.from)+' – '+timeText(job.until)+' · '+money(job.premium)+'/h');
            const controls = el('div','work-row work-actions');
            if(!active && (month ? key.slice(0,7)===today().slice(0,7) : key===today())){
                controls.append(action(t('Pointer l’arrivée'),async ()=>{
                    const problem = await change('running',undefined,{type:'running',entryId:id(),date:today(),start:minuteNow(),job:selectedJob,terms:termsOf(job)});
                    if(problem) notify(problem,'error');
                },'clock','app-button app-button--primary'));
            }
            controls.append(action(t('Ajouter un pointage'),()=>editShift(key),'add'));
            section.append(terms,controls);
        }
        const period = key.slice(0,7);
        const rows = records('shift').filter(([,s])=>s.date.startsWith(period)).sort(sortByTime);
        if(!jobs.length && !rows.length && !active){
            section.append(el('p','work-empty frost-muted',t('Ajoute un emploi et ses tarifs pour calculer ta paye.')));
            return;
        }
        const shifts = rows.map(([,shift])=>shift);
        section.append(payCard(shifts,t('Paye estimée')+' · '+dateLabel(key,{month:'long',year:'numeric'})));
        const groups = new Map();
        for(const shift of shifts){
            if(!groups.has(shift.job)) groups.set(shift.job,[]);
            groups.get(shift.job).push(shift);
        }
        if(groups.size>1) for(const [job,list] of groups){
            const details = el('details','work-details');
            const sum = paySummary(list);
            details.append(el('summary','',(read()[job]?.name || list.at(-1).terms.name)+' · '+duration(sum.total)+' · '+money(sum.pay)),
                payCard(list,t('Paye estimée')));
            section.append(details);
        }
        const visible = rows.filter(([,s])=>month || s.date===key);
        section.append(el('h3','work-heading',month?t('Pointages'):dateLabel(key)+' · '+money(paySummary(visible.map(([,s])=>s)).pay)));
        if(!visible.length) section.append(el('p','work-empty frost-muted',t('Aucun pointage.')));
        for(const [entry,shift] of visible){
            const sum = paySummary([shift]);
            const row = action('',()=>editShift(shift.date,entry),null,'work-entry');
            row.append(el('strong','',(month?dateLabel(shift.date)+' · ':'')+shift.terms.name),
                el('bdi','',money(sum.pay)),el('small','',timeText(shift.start)+' – '+timeText(shift.end)+(shift.end<shift.start?' +1':'')+
                (shift.pause?' · '+t('Pause (min)')+' '+shift.pause:'')),el('small','',duration(sum.total)));
            section.append(row);
        }
    }

    function editSlot(date,key=id(),minute=540){
        const old = read()[key];
        const {field,fields,show} = editor(old?'Modifier le créneau':'Ajouter un créneau',key,old);
        const name = field('Activité','text',old?.name || '',{maxLength:100,required:!old},true);
        const day = field('Date','date',old?.date || date,{},true);
        const times = Array.from({length:97},(_,i)=>[String(i*15),timeText(i*15)]);
        const start = field('Début',choice(times.slice(0,-1),old?.start ?? minute,t('Début')));
        const end = field('Fin',choice(times.slice(1),old?.end ?? Math.min(1440,minute+60),t('Fin')));
        start.onchange = ()=>{ if(+end.value<=+start.value) end.value=Math.min(1440,+start.value+60); };
        const colors = el('div','work-wide slot-colors');
        fields.append(colors);
        let color = old?.color ?? 0;
        function setColor(index){
            color = index;
            [...colors.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
        }
        for(const [i,key] of ['Bleu','Vert','Violet','Orange','Rouge','Gris'].entries()){
            const item = namedButton(t(key),()=>setColor(i),'check');
            item.dataset.tone = i;
            colors.append(item);
        }
        setColor(color);
        const repeat = field('Chaque semaine','checkbox','1',{required:false,checked:!!old?.days.length},true);
        const days = el('div','work-wide slot-days');
        fields.append(days);
        const chosen = new Set(old?.days.length ? old.days : [weekday(date)]);
        for(let i=0;i<7;i++){
            const key = offsetDate('2026-01-05',i);
            const toggle = action(dateLabel(key,{weekday:'narrow'}),()=>{
                if(chosen.has(i)) chosen.delete(i);
                else chosen.add(i);
                toggle.setAttribute('aria-pressed',String(chosen.has(i)));
            },null,'');
            toggle.title = dateLabel(key,{weekday:'long'});
            toggle.setAttribute('aria-label',toggle.title);
            toggle.setAttribute('aria-pressed',String(chosen.has(i)));
            days.append(toggle);
        }
        const until = field('Fin de répétition (facultatif)','date',old?.until || '',{required:false},true);
        const hint = el('p','work-wide frost-muted',t('La série commence à la date choisie. Les modifications concernent toute la série.'));
        fields.append(hint);
        repeat.onchange = ()=>{ days.hidden=until.parentElement.hidden=hint.hidden=!repeat.checked; };
        repeat.onchange();
        show(()=>{
            if(!name.value.trim()) return old ? null : t('Nom requis');
            if(repeat.checked && !chosen.size) return t('Choisis au moins un jour.');
            const slot = {type:'slot',name:name.value.trim(),date:day.value,start:+start.value,end:+end.value,color,
                days:repeat.checked?[...chosen].sort():[],until:repeat.checked?until.value:''};
            if(!validEntry(key,slot) || (slot.until && !overlaps(slot,slot))) return t('Vérifie les horaires et les valeurs.');
            const clash = records('slot').find(([other,s])=>other!==key && overlaps(s,slot));
            if(clash) return t('Chevauchement')+' · '+clash[1].name;
            return slot;
        });
    }

    function renderSchedule(section,state){
        const {date,week,month} = state;
        const monday = offsetDate(date,-weekday(date));
        const dates = week ? Array.from({length:7},(_,i)=>offsetDate(monday,i)) : [date];
        const slots = records('slot').sort(([,a],[,b])=>a.start-b.start);
        const toolbar = el('div','work-row');
        if(!month){
            toolbar.append(action(t(week?'Jour':'Semaine'),()=>{
                state.week=!week;
                section.refresh();
            },'calendar'));
        }
        toolbar.append(action(t('Ajouter un créneau'),()=>editSlot(date),'add','app-button app-button--primary'));
        section.append(toolbar);
        if(week && month){
            const navigation = el('div','work-row week-nav');
            const move = direction=>{
                const next = offsetDate(monday,direction*7);
                const first = state.period+'-01';
                state.date = next<first ? first : next;
                setAnchor(state.date);
                section.refresh();
            };
            const prev = namedButton(t('Semaine précédente'),()=>move(-1),'next');
            const next = namedButton(t('Semaine suivante'),()=>move(1),'next');
            prev.disabled = monday.slice(0,7)!==state.period || monday.endsWith('-01');
            next.disabled = offsetDate(monday,7).slice(0,7)!==state.period;
            navigation.append(prev,el('strong','',dateLabel(monday,{day:'numeric',month:'short'})+' – '+dateLabel(dates[6],{day:'numeric',month:'short'})),next);
            section.append(navigation);
        }
        const columns = dates.map(key=>slots.filter(([,slot])=>occurs(slot,key)));
        const shown = columns.flat();
        const from = Math.min(4,...shown.map(([,slot])=>Math.floor(slot.start/60)));
        const to = Math.max(23,...shown.map(([,slot])=>Math.ceil(slot.end/60)));
        const wrap = el('div','schedule-scroll');
        const grid = el('div',week?'schedule-grid week':'schedule-grid');
        grid.style.setProperty('--hours',to-from);
        const scale = el('div','schedule-scale');
        grid.append(el('div','schedule-corner'),scale);
        for(let h=from;h<to;h++) scale.append(el('span','',timeText(h*60)));
        const now = today();
        dates.forEach((key,i)=>{
            const header = action(dateLabel(key,{weekday:'short',day:'numeric'}),()=>openDay('schedule',key),null,'schedule-date');
            if(holidayName(key)){
                header.append(icon('flag'));
                header.title = holidayName(key);
            }
            if(key===now) header.setAttribute('aria-current','date');
            header.style.gridColumn = i+2;
            const column = el('div','schedule-column');
            column.style.gridColumn = i+2;
            column.onclick = event=>{
                if(event.target!==column) return;
                const ratio = (event.clientY-column.getBoundingClientRect().top)/column.clientHeight;
                editSlot(key,id(),Math.min(to*60-15,from*60+Math.floor(ratio*(to-from)*4)*15));
            };
            for(const [entry,slot] of columns[i]){
                const range = timeText(slot.start)+' – '+timeText(slot.end);
                const item = action('',()=>editSlot(key,entry),null,'schedule-slot');
                item.dataset.tone = slot.color;
                item.style.top = (slot.start-from*60)*100/((to-from)*60)+'%';
                item.style.height = (slot.end-slot.start)*100/((to-from)*60)+'%';
                item.title = slot.name+' · '+range;
                item.setAttribute('aria-label',item.title);
                item.append(el('strong','',slot.name),el('small','',range));
                if(slot.end-slot.start<45) item.classList.add('short');
                column.append(item);
            }
            grid.append(header,column);
        });
        wrap.append(grid);
        section.append(wrap);
        // Measure after insertion. Start near the first activity, including on a phone.
        requestAnimationFrame(()=>{
            if(!wrap.isConnected) return;
            const column = grid.querySelectorAll('.schedule-column')[weekday(date)] || grid.querySelector('.schedule-column');
            if(week && !wrap.scrollLeft){
                const rtl = document.documentElement.dir==='rtl' ? -1 : 1;
                wrap.scrollLeft = rtl*Math.max(0,(weekday(date)+.5)*column.offsetWidth-wrap.clientWidth/2);
            }
            if(!wrap.scrollTop && shown.length){
                const first = Math.min(...shown.map(([,slot])=>slot.start));
                wrap.scrollTop = Math.max(0,(first/60-from-.5)*column.clientHeight/(to-from));
            }
        });
    }

    function panel(mode,date,month){
        const section = el('section','work-panel '+mode);
        const state = {date,week:month,month,period:date.slice(0,7)};
        section.refresh = ()=>{
            const old = section.querySelector('.schedule-scroll');
            section.replaceChildren();
            if(mode==='schedule'){
                renderSchedule(section,state);
                const grid = section.querySelector('.schedule-scroll');
                grid.scrollTop = old?.scrollTop || 0;
                if(old && old.querySelector('.week') && state.week) grid.scrollLeft = old.scrollLeft;
            } else renderPay(section,date,month);
        };
        section.refresh();
        return section;
    }
    function add(mode,date){
        if(mode==='schedule') editSlot(date);
        else editShift(date);
    }
    return {panel,refresh,add};
}
