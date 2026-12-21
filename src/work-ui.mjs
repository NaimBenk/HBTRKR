import { icon } from './icons.mjs';
import { equal } from './sync-model.mjs';
import { validEntry, timeText, asMinutes, offsetDate, weekday, payFactor, paySummary, occurs, overlaps } from './work.mjs';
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
const termsOf = ({name,rate,premium,from,until,doubleHoliday=false})=>({name,rate,premium,from,until,doubleHoliday});

export function createWorkUI({t,locale,today,id,notify,read,write,openDay,setAnchor,bindModeToggleSwipe}){
    let selectedJob = '', showAll = false, plan = 0;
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
        const holiday = field('Paye ×2 les jours fériés','checkbox','1',{required:false,checked:!!job?.doubleHoliday},true);
        fields.append(el('p','work-wide frost-muted',t('Les anciens pointages gardent leurs tarifs. La pause est déduite des heures normales en premier.')));
        show(()=>{
            if(!name.value.trim()) return job ? null : t('Nom requis');
            if(asMinutes(from.value)<=asMinutes(until.value)) return t('La plage majorée doit passer par minuit.');
            if(records('job').some(([other,item])=>other!==key && item.name.toLowerCase()===name.value.trim().toLowerCase())) return t('Ce nom est déjà utilisé.');
            selectedJob = key;
            return {type:'job',name:name.value.trim(),rate:Math.round(rate.valueAsNumber*100),premium:Math.round(premium.valueAsNumber*100),
                doubleHoliday:holiday.checked,from:asMinutes(from.value),until:asMinutes(until.value)};
        });
    }

    function editShift(date,key=id()){
        const old = read()[key], running = key==='running';
        const stale = running && old.date!==today() && (offsetDate(old.date,1)!==today() || minuteNow()>=old.start);
        const jobs = new Map(records('job'));
        if(!jobs.size && !old) return editJob();
        if(old) jobs.set(old.job,old.terms);
        const {field,fields,show} = editor(running?'Pointer la sortie':old?'Modifier le pointage':'Ajouter un pointage',key,old);
        const job = field('Emploi',choice(Array.from(jobs,([k,v])=>[k,v.name]),old?.job || (jobs.has(selectedJob) ? selectedJob : jobs.keys().next().value),t('Emploi')),null,{},true);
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
                duration(result.regular)+' × '+money(item.terms.rate)+' + '+duration(result.night)+' × '+money(item.terms.premium)+(payFactor(item)===2?' · '+holidayName(item.date)+' ×2':'');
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

    function tabs(label,items,selected,change){
        const group = el('div','mobile-mode-toggle work-tabs');
        group.setAttribute('role','group');
        group.setAttribute('aria-label',t(label));
        group.dataset.selectedMode = String(selected);
        for(const [key,name] of items){
            const item = action(name,null,null,'mobile-mode-option');
            item.dataset.mode = String(key);
            item.title = name;
            group.append(item);
        }
        bindModeToggleSwipe(group,change);
        return group;
    }

    function manageJobs(){
        const box = el('div','job-manager');
        const head = el('header','work-row');
        const title = el('h2','',t('Mes emplois'));
        title.id = 'workTitle';
        head.append(title,namedButton(t('Fermer'),()=>dialog.close(),'cross'));
        box.append(head);
        for(const [key,job] of records('job')){
            const item = action(job.name,()=>{ dialog.close(); editJob(key); },'edit','work-entry');
            item.append(el('small','',money(job.rate)+'/h · '+money(job.premium)+'/h'+(job.doubleHoliday?' · ×2':'')));
            box.append(item);
        }
        box.append(action(t('Nouvel emploi'),()=>{ dialog.close(); editJob(); },'add'));
        dialog.replaceChildren(box);
        dialog.showModal();
    }

    function report(name,period,days){
        const sheet = el('article','time-report');
        const title = el('h2','',t('Relevé d’heures'));
        title.id = 'workTitle';
        sheet.append(title,el('h3','',name+' · '+dateLabel(period+'-01',{month:'long',year:'numeric'})));
        const table = el('table');
        const line = (values,tag='td')=>{
            const row = table.insertRow();
            for(const value of values) row.append(el(tag,'',value));
        };
        line(['Date','Arrivée','Sortie','Pause','Total'].map(t),'th');
        const shifts = [];
        for(const [date,entries] of days){
            const label = dateLabel(date,{weekday:'short',day:'numeric'});
            if(!entries.length) line([label,'—','—','—','—']);
            for(const [,s] of entries){
                shifts.push(s);
                line([label+(payFactor(s)===2?' ×2':''),timeText(s.start),timeText(s.end)+(s.end<s.start?' +1':''),timeText(s.pause),timeText(paySummary([s]).total)]);
            }
        }
        const total = paySummary(shifts);
        sheet.append(table,el('strong','',t('Total')+' · '+duration(total.total)),
            el('p','',t('Heures normales')+' '+duration(total.regular)+' · '+t('Heures majorées')+' '+duration(total.night)));
        const tools = el('div','work-row report-tools');
        tools.append(namedButton(t('Fermer'),()=>dialog.close(),'cross'),
            action(t('Imprimer / PDF'),()=>{
                const copy = sheet.cloneNode(true);
                copy.removeAttribute('id');
                copy.querySelector('h2').removeAttribute('id');
                document.body.append(copy);
                dialog.close();
                window.print();
                copy.remove();
                dialog.showModal();
            }));
        if(navigator.share) tools.append(action(t('Partager'),async ()=>{
            try { await navigator.share({title:title.textContent,text:sheet.innerText}); }
            catch(err){ if(err.name!=='AbortError') notify(err.message,'error'); }
        }));
        dialog.replaceChildren(tools,sheet);
        dialog.showModal();
    }

    function renderPay(section,key,month){
        const jobs = records('job');
        const active = read().running;
        const period = key.slice(0,7);
        const rows = records('shift').filter(([,s])=>s.date.startsWith(period)).sort(sortByTime);
        const names = new Map(jobs.map(([k,v])=>[k,v.name]));
        for(const [,shift] of rows) if(!names.has(shift.job)) names.set(shift.job,shift.terms.name);
        if(!names.has(selectedJob) && !(selectedJob==='all' && names.size>1)) selectedJob = names.keys().next().value || '';
        if(!jobs.length) section.append(action(t('Nouvel emploi'),()=>editJob(),'add'));
        if(names.size){
            const choices = [...names];
            if(choices.length>1) choices.unshift(['all',t('Tous')]);
            const strip = el('div','job-strip');
            const selector = tabs('Emploi',choices,selectedJob,value=>{ selectedJob=value; refresh(); });
            selector.style.minWidth = Math.min(choices.length,3)*4+'rem';
            if(choices.length>3) selector.style.minWidth = choices.length*5.5+'rem';
            strip.append(selector);
            section.append(strip);
            requestAnimationFrame(()=>{
                if(!strip.isConnected || strip.scrollWidth<=strip.clientWidth) return;
                const current = selector.querySelector('[aria-pressed=true]');
                strip.scrollLeft = current.offsetLeft-(strip.clientWidth-current.clientWidth)/2;
            });
        }
        if(active){
            const stop = action(t('Pointer la sortie'),()=>editShift(active.date,'running'),'clock','app-button work-danger');
            const line = el('div','work-row');
            line.append(el('strong','',active.terms.name+' · '+dateLabel(active.date)+' · '+timeText(active.start)),stop);
            section.append(line);
        }
        if(!names.size){
            section.append(el('p','work-empty frost-muted',t('Ajoute un emploi et ses tarifs pour calculer ta paye.')));
            return;
        }
        const job = read()[selectedJob];
        if(job?.type==='job'){
            const controls = el('div','work-row work-actions');
            if(!active && (month ? period===today().slice(0,7) : key===today())){
                controls.append(action(t('Pointer l’arrivée'),async ()=>{
                    const problem = await change('running',undefined,{type:'running',entryId:id(),date:today(),start:minuteNow(),job:selectedJob,terms:termsOf(job)});
                    if(problem) notify(problem,'error');
                },'clock','app-button app-button--primary'));
            }
            controls.append(action(t('Ajouter un pointage'),()=>editShift(key),'add'));
            section.append(controls);
        }
        const filtered = rows.filter(([,s])=>selectedJob==='all' || s.job===selectedJob);
        const shifts = filtered.map(([,shift])=>shift);
        section.append(payCard(shifts,t('Paye estimée')+' · '+dateLabel(key,{month:'long',year:'numeric'})));
        const days = new Map();
        const count = new Date(+period.slice(0,4),+period.slice(5),0).getDate();
        for(let i=1;i<=count;i++){
            const date = period+'-'+String(i).padStart(2,'0');
            const entries = filtered.filter(([,s])=>s.date===date);
            if(entries.length || showAll) days.set(date,entries);
        }
        section.append(tabs('Pointages',[['all','Tous les jours'],['worked','Jours travaillés']].map(([k,v])=>[k,t(v)]),showAll?'all':'worked',value=>{showAll=value==='all'; refresh();}));
        if(selectedJob!=='all'){
            const share = action(t('Partager le relevé'),()=>report(names.get(selectedJob),period,days),'download');
            share.disabled = !shifts.length;
            section.append(share);
        }
        if(!days.size) section.append(el('p','work-empty frost-muted',t('Aucun pointage.')));
        for(const [date,entries] of days){
            if(!entries.length){
                const empty = action(dateLabel(date)+' · —',()=>editShift(date),null,'work-entry empty-shift');
                empty.disabled = !jobs.length || (selectedJob!=='all' && !job);
                section.append(empty);
            }
            for(const [entry,shift] of entries){
                const sum = paySummary([shift]);
                const row = action('',()=>editShift(shift.date,entry),null,'work-entry');
                row.append(el('strong','',dateLabel(date)+(selectedJob==='all'?' · '+shift.terms.name:'')+(payFactor(shift)===2?' · ×2':' ')),
                    el('bdi','',money(sum.pay)),el('small','',timeText(shift.start)+' – '+timeText(shift.end)+(shift.end<shift.start?' +1':'')+
                    (shift.pause?' · '+t('Pause (min)')+' '+shift.pause:'')),el('small','',duration(sum.total)));
                section.append(row);
            }
        }
    }

    function editSlot(date,key=id(),minute=540,finish=Math.min(1440,minute+60)){
        const old = read()[key];
        const {field,fields,show} = editor(old?'Modifier le créneau':'Ajouter un créneau',key,old);
        const name = field('Activité','text',old?.name || '',{maxLength:100,required:!old},true);
        const times = Array.from({length:97},(_,i)=>[String(i*15),timeText(i*15)]);
        const start = field('Début',choice(times.slice(0,-1),old?.start ?? minute,t('Début')));
        const end = field('Fin',choice(times.slice(1),old?.end ?? finish,t('Fin')));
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
        show(()=>{
            if(!name.value.trim()) return old ? null : t('Nom requis');
            if(!chosen.size) return t('Choisis au moins un jour.');
            const slot = {type:'slot',plan,name:name.value.trim(),date:old?.date || date,start:+start.value,end:+end.value,color,
                days:[...chosen].sort(),until:''};
            if(!validEntry(key,slot)) return t('Vérifie les horaires et les valeurs.');
            const clash = records('slot').find(([other,s])=>other!==key && overlaps(s,slot));
            if(clash) return t('Chevauchement')+' · '+clash[1].name;
            return slot;
        });
    }

    function bindRange(column,date,from,to){
        let drag;
        const minute = y=>{
            const rect = column.getBoundingClientRect();
            const value = from*60+(y-rect.top)*(to-from)*60/rect.height;
            return Math.max(from*60,Math.min(to*60,Math.round(value/15)*15));
        };
        function reset(){
            drag?.preview.remove();
            drag = null;
        }
        column.onpointerdown = event=>{
            if(event.target!==column || !event.isPrimary || event.button!==0) return;
            column.setPointerCapture(event.pointerId);
            const start = Math.min(to*60-15,minute(event.clientY));
            drag = {start,time:event.timeStamp,y:event.clientY,preview:el('div','range-preview'),id:event.pointerId};
        };
        column.onpointermove = event=>{
            if(drag?.id!==event.pointerId || Math.abs(event.clientY-drag.y)<5) return;
            if(event.pointerType==='touch' && !drag.preview.isConnected && event.timeStamp-drag.time<220){
                drag.scroll = column.closest('.schedule-scroll');
                drag.initial ??= drag.scroll.scrollTop;
            }
            if(drag.scroll){
                drag.scroll.scrollTop = drag.initial+drag.y-event.clientY;
                return;
            }
            const end = minute(event.clientY);
            if(end===drag.start) return;
            drag.low = Math.min(end,drag.start);
            drag.high = Math.max(end,drag.start);
            drag.preview.textContent = timeText(drag.low)+' – '+timeText(drag.high);
            drag.preview.style.top = (drag.low/60-from)*100/(to-from)+'%';
            drag.preview.style.height = (drag.high-drag.low)*100/60/(to-from)+'%';
            column.append(drag.preview);
        };
        column.onpointercancel = column.onlostpointercapture = reset;
        column.onpointerup = event=>{
            if(drag?.id!==event.pointerId) return;
            if(drag.scroll){ reset(); return; }
            const {start,low,high} = drag;
            reset();
            editSlot(date,id(),low ?? start,high);
        };
    }

    function renderSchedule(section,state){
        const {date,week,month} = state;
        const monday = offsetDate(date,-weekday(date));
        const dates = week ? Array.from({length:7},(_,i)=>offsetDate(monday,i)) : [date];
        section.append(tabs('Planning',[0,1,2].map(n=>[n,t('Planning')+' '+(n+1)]),plan,value=>{plan=Number(value); refresh();}));
        const slots = records('slot').filter(([,slot])=>(slot.plan ?? 0)===plan).sort(([,a],[,b])=>a.start-b.start);
        const toolbar = el('div','work-row');
        if(!month){
            toolbar.append(action(t(week?'Jour':'Semaine'),()=>{
                state.week=!week;
                section.refresh();
            },'calendar'));
        }
        toolbar.append(action(t('Ajouter un créneau'),()=>editSlot(date),'add','app-button app-button--primary'));
        section.append(toolbar);
        if(matchMedia('(pointer:coarse)').matches) section.append(el('small','frost-muted',t('Maintiens puis glisse pour choisir les horaires.')));
        if(week && month && slots.some(([,slot])=>slot.plan===undefined)){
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
            bindRange(column,key,from,to);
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
        const state = {date,week:true,month,period:date.slice(0,7)};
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
    return {panel,refresh,add,manageJobs};
}
