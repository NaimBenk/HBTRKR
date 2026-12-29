import { icon } from './icons.mjs';
import { askConfirm, dismissOutside, openPopup } from './dialog.mjs';
import { equal } from './sync-model.mjs';
import { editOccurrences, validEntry, timeText, asMinutes, offsetDate, weekday, holidayPercent, payPercent, paySummary, occurs, layoutSlots, moveSlot, scheduleShifts, moveTask, isEmoji, marks } from './work.mjs';
import { bindScheduleGestures, positionSlot } from './schedule-gestures.mjs';
import { cascade, enter } from './motion.mjs';
import { renderActions } from './selection.mjs';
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
    const node = symbol==='cross' ? action('',fn,null,'close-button') : action('',fn,symbol,'note-action');
    node.setAttribute('aria-label',title);
    node.title = title;
    return node;
}
function choice(options,value,label){
    const select = el('select','app-input');
    select.name = 'work-choice';
    select.setAttribute('aria-label',label);
    for(const [key,name] of options) select.add(new Option(name,key));
    select.value = value;
    return select;
}
const minuteNow = ()=>{
    const date = new Date();
    return date.getHours()*60+date.getMinutes();
};
// Marks keep a duration in reading order inside Arabic text.
const isolate = text => globalThis.document?.dir === 'rtl' ? '\u2066'+text+'\u2069' : text;
const duration = minutes => isolate(timeText(minutes).replace(':',' h '));
const sortByTime = ([,a],[,b])=>a.date.localeCompare(b.date) || a.start-b.start;
const termsOf = ({name,rate,premium,from,until,doubleHoliday=false,holidayPercent,hoursOnly=false})=>({name,rate,premium,from,until,doubleHoliday,hoursOnly,
    ...(doubleHoliday && holidayPercent ? {holidayPercent} : {})});

export function createWorkUI({t,locale,today,id,notify,read,write,preferences,savePreference,workScope,workFilter,sharePay,expandSchedule,placeWorkFilter,vertical,bindModeToggleSwipe,syncModeToggleVisual,prayers = () => [],tasks,onDate}){
    let selectedJob = '', showAll = false, plan = 0;
    const share = document.getElementById('menuReport');
    const records = type => Object.entries(read()).filter(([,entry])=>entry.type===type);
    const dateLabel = (key,options={weekday:'short',day:'numeric',month:'short'}) =>
        new Date(key+'T12:00:00').toLocaleDateString(locale(),options);
    const money = cents => (cents/100).toLocaleString(locale(),{style:'currency',currency:'EUR'});
    const times = percent => '×'+(percent/100).toLocaleString(locale(),{maximumFractionDigits:2});
    const error = () => t('Impossible d’enregistrer. Rouvre le formulaire pour réessayer.');
    const conflict = () => t('Modification sur un autre appareil. Rouvre le formulaire.');
    const dialog = el('dialog','glass work-dialog');
    dialog.setAttribute('aria-labelledby','workTitle');
    document.body.append(dialog);
    // Pressing beside a form that was changed keeps the change, as for tasks and notes.
    let touched = false;
    // Lists only say "change"; colours and days are buttons.
    for(const type of ['input','change']) dialog.addEventListener(type,()=>{ touched = true; });
    dialog.addEventListener('click',event=>{ if(event.target.closest('.slot-colors button,.slot-days button')) touched = true; });
    dialog.addEventListener('close',()=>{ touched = false; });
    dismissOutside(dialog,()=>{
        const form = dialog.querySelector('form.work-form');
        if(touched && form?.checkValidity()) form.requestSubmit();
        else dialog.close();
    });

    const tools=el('div','selection-tools glass-toolbar');
    tools.id='slotSelectionBar';
    tools.hidden=true;
    tools.setAttribute('role','group');
    document.querySelector('.mobile-day-mode').append(tools);
    let activeSelection;
    function clearSelection(){
        activeSelection?.reset();
        activeSelection=null;
        tools.hidden=true;
        tools.replaceChildren();
    }
    document.addEventListener('pointerdown',event=>{
        if(activeSelection && !activeSelection.wrap.contains(event.target) && !tools.contains(event.target) && !dialog.open) clearSelection();
    },true);
    document.addEventListener('keydown',event=>{
        if(event.key==='Escape' && activeSelection && !dialog.open) clearSelection();
    });

    const orderGroup = document.getElementById('jobOrder');
    function orderedJobs(){
        const ranks = new Map(preferences.jobOrder.map((key,i)=>[key,i]));
        return records('job').sort(([a],[b])=>(ranks.get(a) ?? ranks.size)-(ranks.get(b) ?? ranks.size));
    }
    function renderJobOrder(){
        const jobs = orderedJobs();
        orderGroup.parentElement.hidden = jobs.length<2;
        orderGroup.replaceChildren();
        if(jobs.length<2) return;
        jobs.forEach(([key,job],index)=>{
            const row = el('div');
            row.append(el('span','',job.name));
            for(const step of [-1,1]){
                const target = index+step;
                const move = namedButton(t(step<0?'Monter':'Descendre')+' · '+job.name,()=>{
                    const order = jobs.map(([id])=>id);
                    order.splice(index,1);
                    order.splice(target,0,key);
                    savePreference('jobOrder',order);
                    refresh();
                    const moved = orderGroup.children[target];
                    const preferred = moved.querySelector(step<0?'button:first-of-type':'button:last-of-type');
                    (preferred.disabled ? moved.querySelector('button:enabled') : preferred).focus({preventScroll:true});
                },step<0?'up':'down');
                move.disabled = target<0 || target>=jobs.length;
                row.append(move);
            }
            orderGroup.append(row);
        });
    }
    function refresh(){
        if(!document.getElementById('optionsPane').hidden) renderJobOrder();
        for(const section of document.querySelectorAll('#dayPage:not(.hidden) .work-panel')) section.refresh();
    }

    async function change(key,before,after,split){
        const work = {...read()};
        if(!equal(work[key],before)) return conflict();
        delete work[key];
        if(after){
            const destination = key==='running' && after.type==='shift' ? before.entryId : key;
            if(!validEntry(destination,after)) return t('Vérifie les horaires et les valeurs.');
            if(work[destination]) return conflict();
            work[destination] = after;
        }
        if(split){
            const extra=id();
            if(work[extra] || !validEntry(extra,split)) return error();
            work[extra]=split;
        }
        if(!await write(work)) return error();
        refresh();
        return '';
    }

    function editor(title,key,before,removable=true,store=value=>change(key,before,value)){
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
            const problem = await store(value);
            if(problem) message.textContent = problem;
            else dialog.close();
            save.disabled = false;
        }
        if(removable==='hours') footer.append(action(t('Retirer l’heure'),()=>commit(null),'trash','app-button work-danger'));
        else if(before && removable){
            const remove = action(t('Supprimer'),async ()=>{
                if(await askConfirm({title:t('Supprimer cet élément ?'),action:t('Supprimer'),cancel:t('Annuler')})) commit(null);
            },'trash','app-button work-danger');
            footer.append(remove);
        }
        footer.append(save);
        form.append(head,fields,message,footer);
        function field(label,type,value,attrs={},wide=false){
            const box = el('label',wide?'work-wide':'',t(label));
            const input = typeof type==='string' ? el('input','app-input') : type;
            if(typeof type==='string') Object.assign(input,{type,value,required:true},attrs);
            // A neutral name: Chrome asks for one, and must not take it for a person's.
            input.name = 'work-field-'+fields.children.length;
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
            openPopup(dialog);
            fields.querySelector('input,select,textarea')?.focus({preventScroll:true});
        }
        return {field,fields,show};
    }

    function editJob(key=id()){
        const job = read()[key];
        const {field,fields,show} = editor(job?'Modifier l’emploi':'Nouvel emploi',key,job);
        const name = field('Emploi','text',job?.name || '',{maxLength:100,required:!job},true);
        const limits = {required:false,min:0,max:99999.99,step:0.01};
        const rate = field('Tarif normal (€/h)','number',job && !job.hoursOnly ? job.rate/100 : '',limits);
        rate.placeholder = t('Facultatif');
        const premium = field('Tarif majoré (€/h)','number',job && !job.hoursOnly ? job.premium/100 : '',limits);
        const from = field('Majoration dès','time',timeText(job?.from ?? 1260));
        const until = field('Jusqu’à','time',timeText(job?.until ?? 0));
        const holiday = field('Majorer les jours fériés','checkbox','1',{required:false,checked:!!job?.doubleHoliday},true);
        const factor = field('Multiplicateur des jours fériés','number',(job?.holidayPercent ?? 200)/100,{required:false,min:1,max:10,step:0.01},true);
        factor.inputMode = 'decimal';
        const hint = el('p','work-wide frost-muted',t('Laisse le tarif vide pour suivre uniquement les horaires.'));
        fields.append(hint);
        fields.append(el('p','work-wide frost-muted',t('Les anciens pointages gardent leurs tarifs. La pause est déduite des heures normales en premier.')));
        const details = fields.lastElementChild;
        function updateRates(){
            const hoursOnly = rate.value==='';
            hint.hidden = !hoursOnly;
            details.hidden = hoursOnly;
            premium.placeholder = rate.value;
            for(const input of [premium,from,until,holiday]){
                input.disabled = input.parentElement.hidden = hoursOnly;
            }
            factor.disabled = factor.parentElement.hidden = hoursOnly || !holiday.checked;
        }
        rate.oninput = holiday.onchange = updateRates;
        updateRates();
        show(()=>{
            if(!name.value.trim()) return job ? null : t('Nom requis');
            const hoursOnly = rate.value==='';
            if(!hoursOnly && asMinutes(from.value)<=asMinutes(until.value)) return t('La plage majorée doit passer par minuit.');
            if(records('job').some(([other,item])=>other!==key && item.name.toLowerCase()===name.value.trim().toLowerCase())) return t('Ce nom est déjà utilisé.');
            selectedJob = key;
            const cents = hoursOnly ? 0 : Math.round(rate.valueAsNumber*100);
            const majored = !hoursOnly && holiday.checked;
            return {type:'job',name:name.value.trim(),hoursOnly,rate:cents,
                premium:hoursOnly || !premium.value ? cents : Math.round(premium.valueAsNumber*100),
                doubleHoliday:majored,...(majored ? {holidayPercent:Math.round((factor.valueAsNumber || 2)*100)} : {}),
                from:hoursOnly?1260:asMinutes(from.value),until:hoursOnly?0:asMinutes(until.value)};
        });
    }

    function editShift(date,key=id()){
        const old = read()[key], running = key==='running';
        const stale = running && old.date!==today() && (offsetDate(old.date,1)!==today() || minuteNow()>=old.start);
        const jobs = new Map(orderedJobs());
        if(!jobs.size && !old) return editJob();
        if(old) jobs.set(old.job,old.terms);
        const {field,fields,show} = editor(running?'Pointer la sortie':old?'Modifier le pointage':'Ajouter un pointage',key,old);
        const job = field('Emploi',choice(Array.from(jobs,([k,v])=>[k,v.name]),old?.job || (jobs.has(selectedJob) ? selectedJob : jobs.keys().next().value),t('Emploi')),null,{},true);
        const day = field('Date','date',old?.date || date,{},true);
        const start = field('Arrivée','time',timeText(old?.start ?? 540));
        const end = field('Sortie','time',stale ? '' : timeText(running ? minuteNow() : old?.end ?? 1020));
        const pause = field('Pause (min)','number',old?.pause || 0,{min:0,max:1439});
        // Offered only on a public holiday, for a job that pays more on those days.
        const majored = field('Jour férié','checkbox','1',{required:false,checked:old?.holiday !== false},true);
        const majoredLabel = majored.parentElement;
        function offerHoliday(){
            const percent = jobs.has(job.value) ? holidayPercent(jobs.get(job.value)) : 100;
            const name = percent !== 100 && holidayName(day.value);
            majoredLabel.hidden = !name;
            if(name) majoredLabel.firstChild.data = t('Jour férié')+' · '+t(name)+' · '+times(percent);
            return !!name;
        }
        if(old && !running && read()[old.job]){
            fields.append(action(t('Autre service ce jour'),()=>{ dialog.close(); editShift(old.date); },'add','app-button work-wide'));
        }
        const preview = el('output','work-preview');
        const detail = el('p','work-wide frost-muted');
        fields.append(preview,detail);
        function build(){
            if(!jobs.has(job.value)) return conflict();
            const terms = termsOf(jobs.get(job.value));
            const shift = {type:'shift',job:job.value,terms,date:day.value,start:asMinutes(start.value),
                end:asMinutes(end.value),pause:pause.valueAsNumber,...(offerHoliday() && !majored.checked ? {holiday:false} : {})};
            if(!validEntry('preview',shift)) return t('Vérifie les horaires et les valeurs.');
            return shift;
        }
        function estimate(){
            const item = build();
            if(typeof item==='string'){ preview.textContent='—'; detail.textContent=item; return; }
            const result = paySummary([item]);
            if(item.terms.hoursOnly || preferences.hideSalary){
                preview.textContent = duration(result.total);
                detail.textContent = item.end<item.start ? t('Sortie le lendemain') : '';
                return;
            }
            preview.textContent = duration(result.total)+' · '+money(result.pay);
            detail.textContent = (item.end<item.start?t('Sortie le lendemain')+' · ':'')+
                duration(result.regular)+' × '+money(item.terms.rate)+' + '+duration(result.night)+' × '+money(item.terms.premium)+(payPercent(item)!==100?' · '+t(holidayName(item.date))+' '+times(payPercent(item)):'');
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

    // A switch that offers the same choices stays in place: its bar can travel while the page is redrawn.
    function tabs(host,label,items,selected,change){
        const signature = JSON.stringify([label,items]), kept = host.firstElementChild;
        const pick = value=>{
            const place = key=>items.findIndex(([item])=>String(item)===String(key));
            const step = place(value)-place(selected);
            change(value);
            cascade(document.querySelector('#dayPage .work-panel'),Math.sign(step),vertical());
        };
        if(kept?.dataset.signature===signature){
            kept.pick = pick;
            return syncModeToggleVisual(kept,String(selected));
        }
        const group = el('div','mobile-mode-toggle work-tabs');
        group.setAttribute('role','group');
        group.setAttribute('aria-label',t(label));
        group.dataset.selectedMode = String(selected);
        group.dataset.signature = signature;
        const shown = marks(items.map(([,name])=>name));
        for(const [index,[key,name,symbol]] of items.entries()){
            const item = action('',null,null,'mobile-mode-option');
            const mark = el('b',!symbol && isEmoji(shown[index].mark) ? 'is-emoji' : '',symbol ? undefined : shown[index].mark);
            if(symbol) mark.append(icon(symbol));
            mark.setAttribute('aria-hidden','true');
            item.append(mark,el('span','',name));
            item.dataset.mode = String(key);
            item.title = name;
            if(!symbol) item.dataset.rest = shown[index].rest;
            group.append(item);
        }
        group.pick = pick;
        bindModeToggleSwipe(group,value=>group.pick(value),vertical);
        host.replaceChildren(group);
    }

    function scope(label,items,selected,change){
        workScope.hidden = items.length<2;
        if(workScope.hidden) workScope.replaceChildren();
        else tabs(workScope,label,items,selected,change);
    }

    function plans(){
        const used = new Set([0,...records('slot').map(([,s])=>s.plan ?? 0),...records('plan').map(([,s])=>s.plan)]);
        return [...used].sort().map(n=>[n,read()['plan-'+n]?.name || t('Planning')+' '+(n+1)]);
    }

    function managePlans(){
        const box = el('div','job-manager');
        const head = el('header','work-row');
        const title = el('h2','',t('Mes plannings'));
        title.id = 'workTitle';
        head.append(title,namedButton(t('Fermer'),()=>dialog.close(),'cross'));
        box.append(head);
        const choices = plans();
        function edit(n,label){
            dialog.close();
            const key = 'plan-'+n;
            const before = read()[key];
            const removable = n!==0 && !records('slot').some(([,slot])=>slot.plan===n);
            const {field,fields,show} = editor('Planning',key,before,removable);
            const name = field('Nom','text',label,{maxLength:40},true);
            if(!removable && n!==0) fields.append(el('small','work-wide frost-muted',t('Vide ce planning avant de le supprimer.')));
            show(()=>{
                const value = name.value.trim();
                if(!value) return t('Nom requis');
                if(plans().some(([index,text])=>index!==n && text.toLowerCase()===value.toLowerCase())) return t('Ce nom est déjà utilisé.');
                plan=n;
                return {type:'plan',plan:n,name:value};
            });
            name.select();
        }
        for(const [n,label] of choices) box.append(action(label,()=>edit(n,label),'edit','app-button'));
        const legacy = records('slot').filter(([,slot])=>slot.plan===undefined);
        if(legacy.length){
            const details = el('details','work-details');
            details.append(el('summary','',t('Anciens créneaux')));
            for(const [key,slot] of legacy){
                details.append(action(slot.name+' · '+slot.date,()=>{
                    dialog.close();
                    editSlot(slot.date,key);
                },'edit','app-button'));
            }
            box.append(details);
        }
        const free = [0,1,2].find(i=>!choices.some(([n])=>n===i));
        if(free!==undefined) box.append(action(t('Nouveau planning'),()=>edit(free,t('Planning')+' '+(free+1)),'add'));
        dialog.replaceChildren(box);
        openPopup(dialog);
    }

    function manageJobs(){
        const box = el('div','job-manager');
        const head = el('header','work-row');
        const title = el('h2','',t('Mes emplois'));
        title.id = 'workTitle';
        head.append(title,namedButton(t('Fermer'),()=>dialog.close(),'cross'));
        box.append(head);
        for(const [key,job] of orderedJobs()){
            const item = action(job.name,()=>{ dialog.close(); editJob(key); },'edit','work-entry');
            item.append(el('small','',job.hoursOnly?t('Horaires seuls'):money(job.rate)+'/h · '+money(job.premium)+'/h'+(holidayPercent(job)!==100?' · '+t('Jour férié')+' '+times(holidayPercent(job)):'')));
            box.append(item);
        }
        box.append(action(t('Nouvel emploi'),()=>{ dialog.close(); editJob(); },'add'));
        dialog.replaceChildren(box);
        openPopup(dialog);
    }

    const pauseText = ({pause})=>pause ? t('Pause')+' '+(pause < 60 ? isolate(pause)+' '+t('min') : duration(pause)) : '';
    function report(period,days,salary=false){
        const sheet = el('article','time-report');
        const title = el('h2','',dateLabel(period+'-01',{month:'long',year:'numeric'}));
        title.id = 'workTitle';
        const shifts = [...days].flatMap(([,entries])=>entries.map(([,shift])=>shift));
        const total = paySummary(shifts), worked = new Set(shifts.map(shift=>shift.date)).size;
        const count = worked+' '+t(worked > 1 ? 'jours travaillés' : 'jour travaillé');
        const lines = [title.textContent];

        // The figure that matters, large, then the days it comes from.
        const lead = el('div','report-lead');
        lead.append(el('span','',t(salary ? 'Salaire estimé' : 'Heures travaillées')),
            el('strong','',salary ? money(total.pay) : duration(total.total)),
            el('small','',salary ? duration(total.total)+' · '+count : count));
        lines.push(lead.children[0].textContent+' · '+lead.children[1].textContent,lead.children[2].textContent);
        sheet.append(lead);
        if(salary && shifts.some(shift=>shift.terms.hoursOnly)){
            const note = t('Les heures sans tarif sont exclues de la paye.');
            sheet.append(el('p','frost-muted',note));
            lines.push(note);
        }
        const table = el('table');
        const head = table.createTHead().insertRow();
        for(const label of ['Date','Horaires','Heures']){
            const cell = el('th','',t(label));
            cell.scope = 'col';
            head.append(cell);
        }
        const rows = table.createTBody();
        lines.push('');
        for(const shift of shifts){
            const row = rows.insertRow(), one = paySummary([shift]);
            const day = el('td','',dateLabel(shift.date,{weekday:'short',day:'numeric'}));
            if(payPercent(shift) !== 100) day.append(el('small','',t('Jour férié')+' '+times(payPercent(shift))));
            const hours = el('td');
            const range = isolate(timeText(shift.start)+' – '+timeText(shift.end)+(shift.end < shift.start ? ' +1' : ''));
            hours.append(el('bdi','',range));
            const pause = pauseText(shift);
            if(pause) hours.append(el('small','',pause));
            row.append(day,hours,el('td','',duration(one.total)));
            lines.push(dateLabel(shift.date,{weekday:'short',day:'numeric'})+' · '+range+(pause ? ' · '+pause : '')+' · '+duration(one.total));
        }
        sheet.append(table);

        const tools = el('header','report-tools');
        tools.append(title,namedButton(t('Fermer'),()=>dialog.close(),'cross'));
        const footer = el('footer','report-actions');
        // Mobile browsers can build the preview after print() has returned.
        // Keep a printable copy outside the scrolling modal until it closes.
        let printSheet;
        footer.append(action(t('Imprimer / PDF'),()=>{
            if(!printSheet){
                printSheet = sheet.cloneNode(true);
                const name = el('h2','',t(salary ? 'Relevé de salaire' : 'Relevé d’heures')+' · '+title.textContent);
                printSheet.prepend(name);
                document.body.append(printSheet);
                document.documentElement.classList.add('is-printing');
                dialog.addEventListener('close',()=>{
                    printSheet.remove();
                    document.documentElement.classList.remove('is-printing');
                },{once:true});
            }
            window.print();
        },'printer'));
        const text = lines.join('\n');
        if(navigator.share) footer.append(action(t('Partager'),async ()=>{
            try { await navigator.share({title:title.textContent,text}); }
            catch(err){ if(err.name!=='AbortError') notify(err.message,'error'); }
        },'share','app-button app-button--primary'));
        else footer.append(action(t('Copier'),async ()=>{
            try { await navigator.clipboard.writeText(text); notify(t('Copié')); }
            catch { window.getSelection().selectAllChildren(sheet); }
        },'copy','app-button app-button--primary'));
        dialog.replaceChildren(tools,sheet,footer);
        openPopup(dialog);
        dialog.scrollTop = 0;
    }

    function renderPay(section,key){
        const jobs = orderedJobs();
        const active = read().running;
        const period = key.slice(0,7);
        const rows = records('shift').filter(([,s])=>s.date.startsWith(period)).sort(sortByTime);
        const names = new Map(jobs.map(([k,v])=>[k,v.name]));
        for(const [,shift] of rows) if(!names.has(shift.job)) names.set(shift.job,shift.terms.name);
        if(!names.has(selectedJob)) selectedJob = names.keys().next().value || '';
        if(!jobs.length) section.append(action(t('Nouvel emploi'),()=>editJob(),'add'));
        scope('Emploi',[...names],selectedJob,value=>{ selectedJob=value; refresh(); });
        share.hidden = true;
        if(active){
            const stop = action(t('Pointer la sortie'),()=>editShift(active.date,'running'),'clock','app-button work-danger');
            const line = el('div','work-row');
            line.append(el('strong','',active.terms.name+' · '+dateLabel(active.date)+' · '+timeText(active.start)),stop);
            section.append(line);
        }
        if(!names.size){
            sharePay.remove();
            workFilter.replaceChildren();
            workFilter.hidden=true;
            section.append(el('p','work-empty frost-muted',t('Ajoute un emploi pour suivre tes horaires.')));
            return;
        }
        const job = read()[selectedJob];
        const filtered = rows.filter(([,s])=>s.job===selectedJob);
        const shifts = filtered.map(([,shift])=>shift);
        const paid = shifts.filter(s=>!s.terms.hoursOnly);
        const salary = shifts.length ? paid.length>0 : !job?.hoursOnly;
        const card = el('div','pay-card');
        const total = paySummary(shifts);
        // The column only shows initials: the card says whose pay it is.
        const owner = names.size>1 ? ' · '+names.get(selectedJob) : '';
        const amounts=[];
        const formatAmount=value=>preferences.hideSalary?'••••':money(value);
        function amount(tag,value){
            const node=el(tag,'',formatAmount(value));
            amounts.push([node,value]);
            return node;
        }
        if(salary){
            const toggle=action(t('Salaire'),null,null,'pay-visibility');
            function syncVisibility(){
                const hidden=preferences.hideSalary;
                toggle.title=t(hidden?'Afficher les montants':'Masquer les montants');
                toggle.setAttribute('aria-label',toggle.title);
                toggle.replaceChildren(el('span','',t('Salaire')+owner),icon(hidden?'eyeOff':'eye'));
            }
            card.onclick=event=>{
                if(sharePay.contains(event.target)) return;
                savePreference('hideSalary',!preferences.hideSalary);
                for(const [node,value] of amounts) node.textContent=formatAmount(value);
                syncVisibility();
            };
            syncVisibility();
            card.append(toggle,amount('strong',total.pay),el('bdi','',duration(total.total)));
        }
        else card.append(el('small','',t('Horaires seuls')+owner),el('strong','',duration(total.total)));
        if(salary && paid.length!==shifts.length) card.append(el('small','',t('Les heures sans tarif sont exclues de la paye.')));
        section.append(card);
        const grouped = new Map();
        for(const entry of filtered){
            const date=entry[1].date;
            if(!grouped.has(date)) grouped.set(date,[]);
            grouped.get(date).push(entry);
        }
        const days = new Map();
        const count = new Date(+period.slice(0,4),+period.slice(5),0).getDate();
        for(let i=1;i<=count;i++){
            const date = period+'-'+String(i).padStart(2,'0');
            const entries = grouped.get(date) || [];
            if(entries.length || showAll) days.set(date,entries);
        }
        tabs(workFilter,'Pointages',[['all',t('Tous les jours'),'calendar'],['worked',t('Jours travaillés'),'briefcase']],showAll?'all':'worked',value=>{showAll=value==='all'; refresh();});
        placeWorkFilter();
        sharePay.title = t(salary?'Partager le salaire':'Partager les horaires');
        sharePay.setAttribute('aria-label',sharePay.title);
        sharePay.disabled = !shifts.length;
        sharePay.onclick = ()=>report(period,days,salary);
        share.hidden = !shifts.length;
        share.onclick = ()=>report(period,days);
        if(!days.size){
            const empty = el('div','work-empty frost-muted');
            empty.append(el('p','',t('Aucun pointage.')),
                action(t('Afficher tous les jours'),()=>{ showAll=true; refresh(); section.querySelector('.empty-shift')?.focus(); }));
            section.append(empty);
        }
        for(const [date,entries] of days){
            if(!entries.length){
                const empty = action(dateLabel(date),()=>editShift(date),null,'work-entry empty-shift');
                empty.append(el('span','','—'));
                empty.disabled = !job;
                section.append(empty);
            }
            for(const [entry,shift] of entries){
                const sum = paySummary([shift]);
                const row = action('',()=>editShift(shift.date,entry),null,'work-entry');
                row.append(el('strong','',dateLabel(date)+(payPercent(shift)!==100?' · '+times(payPercent(shift)):' ')),
                    shift.terms.hoursOnly ? el('bdi') : amount('bdi',sum.pay),el('small','',isolate(timeText(shift.start)+' – '+timeText(shift.end)+(shift.end<shift.start?' +1':''))+
                    (shift.pause ? ' · '+pauseText(shift).replace(/ /g,'\u00a0') : '')),el('small','',duration(sum.total)));
                section.append(row);
            }
        }
    }

    function editSlot(date,key=id(),minute=540,finish=Math.min(1440,minute+60)){
        const old = read()[key];
        const {field,fields,show} = editor(old?'Modifier le créneau':'Ajouter un créneau',key,old);
        const name = field('Activité',el('textarea','app-input'),null,{},true);
        Object.assign(name,{rows:2,maxLength:100,required:!old,value:old?.name || ''});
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
            const toggle = action(dateLabel(key,{weekday:locale().startsWith('ar') ? 'narrow' : 'short'}).slice(0,2),()=>{
                if(chosen.has(i)) chosen.delete(i);
                else chosen.add(i);
                toggle.setAttribute('aria-pressed',String(chosen.has(i)));
            },null,'dayToggle');
            toggle.title = dateLabel(key,{weekday:'long'});
            toggle.setAttribute('aria-label',toggle.title);
            toggle.setAttribute('aria-pressed',String(chosen.has(i)));
            days.append(toggle);
        }
        show(()=>{
            if(!name.value.trim()) return old ? null : t('Nom requis');
            if(!chosen.size) return t('Choisis au moins un jour.');
            const slot = {type:'slot',plan:old ? old.plan ?? 0 : plan,name:name.value.trim(),date:old?.date || date,start:+start.value,end:+end.value,color,
                days:[...chosen].sort(),until:''};
            if(!validEntry(key,slot)) return t('Vérifie les horaires et les valeurs.');
            return slot;
        });
    }


    // The hours are those written in the task: they are changed there.
    function editTask({task}){
        const {field,fields,show} = editor('Modifier l’heure',task.id,task,'hours',time=>tasks.write(task,time));
        fields.append(el('p','work-wide work-task-name',task.name));
        const day = field('Date','date',task.date,{},true);
        const start = field('Début','time',timeText(task.start));
        const end = field('Fin','time',timeText(task.end));
        show(()=>{
            const time = {date:day.value,start:asMinutes(start.value),end:asMinutes(end.value)};
            return time.start===time.end ? t('Vérifie les horaires et les valeurs.') : time;
        });
    }

    async function moveActivity(key,slot,from,to,start,end){
        if(slot.type==='task'){
            const time=moveTask(slot,from,to,start,end), problem=time && await tasks.write(slot.task,time);
            if(problem) notify(problem,'error');
            return;
        }
        const [after,split]=moveSlot(slot,from,to,start,end);
        if(after===slot) return;
        const problem=await change(key,slot,after,split);
        if(problem) notify(problem,'error');
    }

    function updateTime(line=document.querySelector('#dayPage:not(.hidden) .schedule-now')){
        if(!line) return;
        const now=minuteNow();
        line.style.top=now/1440*100+'%';
        line.dateTime=line.textContent=timeText(now);
    }

    function renderSchedule(section,state,position){
        const {date,week} = state;
        const monday = offsetDate(date,-weekday(date));
        const dates = week ? Array.from({length:7},(_,i)=>offsetDate(monday,i)) : [date];
        const choices = plans();
        if(!choices.some(([n])=>n===plan)) plan=0;
        scope('Planning',choices,plan,value=>{ plan=Number(value); refresh(); });
        share.hidden = true;
        const slots = records('slot').filter(([,slot])=>(slot.plan ?? 0)===plan);
        document.getElementById('dayTitle').textContent = choices.length>1 ? choices.find(([n])=>n===plan)[1] : t('Planning');
        tabs(workFilter,'Planning',[['day',t('Jour'),'day'],['week',t('Semaine'),'week']],week?'week':'day',mode=>{
            state.week=mode==='week';
            section.refresh();
        });
        placeWorkFilter();
        const shifts=scheduleShifts(records('shift'),dates);
        const planned=tasks.read(dates);
        section.planned=JSON.stringify([...planned]);
        const now = today();
        // Weeks repeat until something has a date, or until another week is shown.
        const dated=!dates.includes(now) || dates.some(key=>shifts.get(key).length || planned.get(key).length);
        const columns = dates.map(key=>layoutSlots([
            ...slots.filter(([,slot])=>occurs(slot,key)),...shifts.get(key),...planned.get(key)
        ]));
        const wrap = el('div','schedule-scroll');
        clearSelection();
        const selected=new Map();
        const pickId=(key,date)=>key+'/'+date;
        function syncSelection(){
            if(!selected.size) return clearSelection();
            activeSelection={wrap,reset(){
                selected.clear();
                wrap.classList.remove('selecting');
                for(const node of wrap.querySelectorAll('.schedule-slot[aria-pressed=true]')) node.setAttribute('aria-pressed','false');
            }};
            wrap.classList.add('selecting');
            const first=selected.values().next().value;
            renderActions(tools,t,[
                ['edit','Modifier',()=>editSlot(first.date,first.key),selected.size!==1],
                ['move','Déplacer',()=>transfer(false)],
                ['duplicate','Dupliquer',()=>transfer(true)],
                ['trash','Supprimer la sélection',async ()=>{
                    if(await askConfirm({title:t('Supprimer la sélection')+' · '+selected.size,action:t('Supprimer'),cancel:t('Annuler')})) apply({plan,remove:true});
                }]
            ]);
            tools.setAttribute('aria-label',t('Actions sur la sélection')+' · '+selected.size);
            for(const item of wrap.querySelectorAll('.schedule-slot:not(.schedule-shift,.schedule-task)')){
                item.setAttribute('aria-pressed',String(selected.has(pickId(item.dataset.key,item.closest('.schedule-column').dataset.date))));
            }
        }
        function select(item,date){
            const key=item.dataset.key, token=pickId(key,date);
            if(selected.has(token)) selected.delete(token);
            else selected.set(token,{key,date});
            syncSelection();
        }
        const original=new Map(slots);
        async function apply(options){
            const work=read();
            if(!wrap.isConnected || [...selected.values()].some(({key})=>!equal(work[key],original.get(key))) ||
                !plans().some(([n])=>n===options.plan)) return notify(conflict());
            const next=editOccurrences(work,selected.values(),options,id);
            if(!next) return notify(t('Vérifie les horaires et les valeurs.'));
            if(!await write(next)) return notify(error());
            dialog.close();
            refresh();
            if(options.copy) notify(t('Sélection dupliquée'));
        }
        function transfer(copy){
            const first=selected.values().next().value;
            const start=original.get(first.key).start;
            const box=el('form','work-form');
            const title=el('h2','',t(copy?'Dupliquer':'Déplacer')+' · '+selected.size);
            title.id='workTitle';
            const head=el('header','work-row');
            head.append(title,namedButton(t('Fermer'),()=>dialog.close(),'cross'));
            const dest=choice(choices,copy ? choices.find(([n])=>n!==plan)?.[0] ?? plan : plan,t('Planning'));
            const day=choice(Array.from({length:7},(_,i)=>[i,dateLabel(offsetDate(monday,i),{weekday:'long'})]),weekday(first.date),t('Jour'));
            const time=el('input','app-input');
            time.type='time';
            time.name='work-start';
            time.required=true;
            time.step=900;
            time.value=timeText(start);
            time.setAttribute('aria-label',t('Arrivée'));
            const submit=el('button','app-button',t(copy?'Dupliquer':'Déplacer'));
            box.append(head,dest,el('small','frost-muted',original.get(first.key).name+' · '+t('Début du premier créneau sélectionné')),day,time,submit);
            box.onsubmit=event=>{
                event.preventDefault();
                apply({plan:+dest.value,days:+day.value-weekday(first.date),minutes:asMinutes(time.value)-start,copy});
            };
            dialog.replaceChildren(box);
            openPopup(dialog);
        }
        const grid = el('div',week?'schedule-grid week':'schedule-grid');
        const frame = el('div','schedule-frame');
        const scale = el('div','schedule-scale');
        const rail = el('div','schedule-rail');
        rail.append(scale);
        wrap.onscroll = ()=>{
            scale.style.transform='translateY('+-wrap.scrollTop+'px)';
            wrap.classList.toggle('fade-left',wrap.scrollLeft>1);
            wrap.classList.toggle('fade-right',wrap.scrollLeft+wrap.clientWidth<wrap.scrollWidth-1);
        };
        for(let h=0;h<24;h++) scale.append(el('span','',timeText(h*60)));
        // Said once: the name in the margin, one thread across the days, behind the activities.
        const threads = el('div','schedule-prayers');
        for(const {name,minutes} of prayers(dates.includes(now) ? now : dates[0])){
            const label = el('time','scale-prayer'), thread = el('i');
            label.dateTime = timeText(minutes);
            label.style.top = thread.style.top = minutes/1440*100+'%';
            threads.append(thread);
            label.append(el('b','',name),el('bdi','',timeText(minutes)));
            // The hour next to it steps aside.
            for(const hour of [Math.floor(minutes/60),Math.ceil(minutes/60)]){
                if(Math.abs(hour*60-minutes) < 19) scale.children[hour]?.classList.add('is-hidden');
            }
            scale.append(label);
        }
        if(threads.children.length) grid.append(threads);
        // Only crowded days need extra width. Other days retain their usual size.
        grid.style.gridTemplateColumns=columns.map(items=>{
            const lanes=Math.max(1,...items.map(item=>item.lanes));
            const width=lanes===1 ? 'var(--day-width)' : 'max(var(--day-width),'+lanes*4.25+'rem)';
            return 'minmax('+width+',1fr)';
        }).join(' ');
        dates.forEach((key,i)=>{
            const month = dated && key.slice(0,7)!==now.slice(0,7) && (!i || key.endsWith('-01')) ? 'short' : undefined;
            const named = dateLabel(key,{weekday:week?'short':'long',day:dated?'numeric':undefined,month});
            const header = action(named[0].toLocaleUpperCase()+named.slice(1),()=>{
                state.date=key;
                state.week=!week;
                section.refresh();
            },null,'schedule-date');
            header.style.gridColumn = i+1;
            const column = el('div','schedule-column');
            column.dataset.date=key;
            column.style.gridColumn = i+1;
            if(key===now){
                header.setAttribute('aria-current','date');
                const line=el('time','schedule-now');
                updateTime(line);
                column.append(line);
            }
            const add = action(t('Ajouter un créneau'),()=>editSlot(key),null,'schedule-key');
            add.setAttribute('aria-label',t('Ajouter un créneau')+' · '+dateLabel(key,{weekday:'long'}));
            column.append(add);
            for(const {key:entry,slot,lane,lanes} of columns[i]){
                const range = timeText(slot.start)+' – '+timeText(slot.end);
                const shift=slot.type==='shift', task=slot.type==='task';
                const item = action('',()=>shift ? editShift(slot.date,entry) : task ? editTask(slot) : editSlot(key,entry),null,'schedule-slot');
                item.dataset.key=task ? pickId(entry,key) : entry;
                if(task) original.set(item.dataset.key,slot);
                if(slot.plan!==undefined){
                    const edit=item.onclick;
                    item.onclick=event=>selected.size || event.shiftKey ? select(item,key) : edit();
                    item.onkeydown=event=>{
                        if(event.shiftKey && event.code==='Space'){event.preventDefault();select(item,key);}
                    };
                }
                if(shift) item.classList.add('schedule-shift');
                else if(task){
                    item.classList.add('schedule-task');
                    item.dataset.status=slot.status;
                }
                else item.dataset.tone = slot.color;
                positionSlot(item,slot.start,slot.end);
                item.style.setProperty('--lane',lane);
                item.style.setProperty('--lanes',lanes);
                item.title = (shift || task ? t(shift ? 'Travail' : 'Tâche')+' · '+dateLabel(key)+' · ' : '')+slot.name+' · '+range;
                item.setAttribute('aria-label',item.title);
                const label=el('strong','',slot.name);
                if(shift || task) label.prepend(icon(shift ? 'clock' : slot.status==='done' ? 'check' : 'list'));
                item.append(label,el('small','',range));
                if(!shift) for(const edge of ['start','end']){
                    // Midnight is where the block is cut, not where the task starts or ends.
                    if(task && slot[edge]%1440!==slot.task[edge]) continue;
                    const handle=el('span','slot-edge');
                    handle.dataset.edge=edge;
                    handle.setAttribute('aria-hidden','true');
                    item.append(handle);
                }
                column.append(item);
            }
            grid.append(header,column);
        });
        wrap.append(grid);
        bindScheduleGestures(wrap,{
            entries:original,select,
            move:(key,slot,from,to,start,end)=>{
                if(selected.has(pickId(key,from)) && end-start===slot.end-slot.start){
                    return apply({plan,days:weekday(to)-weekday(from),minutes:start-slot.start});
                }
                return moveActivity(key,slot,from,to,start,end);
            },
            create:(key,start,end)=>{
                if(selected.size){ selected.clear();syncSelection(); }
                else editSlot(key,id(),start,end);
            },
            changeDay:week ? null : step=>section.goTo(offsetDate(date,step))
        });
        frame.append(rail,wrap);
        if(columns.every(items=>!items.length)) section.append(el('p','schedule-hint tutorial-hint',t('Pour créer un créneau, touche une heure ou maintiens et fais glisser.')));
        section.append(frame);
        const column=grid.querySelectorAll('.schedule-column')[week?weekday(date):0];
        const visibleHeight=()=>wrap.clientHeight-grid.querySelector('.schedule-date').offsetHeight;
        function positionGrid(day,top){
            wrap.scrollTop=top;
            wrap.scrollLeft=day ? day.offsetLeft+day.offsetWidth/2-wrap.clientWidth/2 : position.left;
            wrap.onscroll();
        }
        function zoomButton(){
            const large=section.classList.contains('expanded');
            expandSchedule.setAttribute('aria-pressed',String(large));
            expandSchedule.title=t(large?'Réduire le planning':'Agrandir le planning');
            expandSchedule.setAttribute('aria-label',expandSchedule.title);
            expandSchedule.replaceChildren(icon(large?'collapseSchedule':'expand'));
        }
        zoomButton();
        expandSchedule.onclick=()=>{
            const minute=(wrap.scrollTop+visibleHeight()/2)*1440/column.offsetHeight;
            const middle=wrap.scrollLeft+wrap.clientWidth/2;
            const day=[...grid.querySelectorAll('.schedule-column')].find(item=>middle<item.offsetLeft+item.offsetWidth);
            savePreference('scheduleExpanded',section.classList.toggle('expanded'));
            zoomButton();
            positionGrid(day || column,minute*column.offsetHeight/1440-visibleHeight()/2);
        };
        requestAnimationFrame(()=>{
            if(!wrap.isConnected) return;
            const day=!position || (week && !position.week) ? column : null;
            // Open on a whole hour, its label clear of the day names.
            const hour=column.offsetHeight/24;
            positionGrid(day,position ? position.top : Math.floor((minuteNow()*hour/60-visibleHeight()/2)/hour)*hour-12);
        });
    }

    function panel(mode,date,entering){
        if(mode==='badging' && entering){
            // An empty month shows its days at once: they are where the first hours are typed.
            showAll = !records('shift').some(([,shift])=>shift.date.startsWith(date.slice(0,7)));
            if(!preferences.hideSalary) savePreference('hideSalary',true);
        }
        const section = el('section','work-panel '+mode);
        if(mode==='schedule' && preferences.scheduleExpanded) section.classList.add('expanded');
        const currentDay=today();
        const state = {date:mode==='schedule' ? date : currentDay,week:true,today:currentDay};
        section.centerToday = ()=>{
            state.date=today();
            section.refresh(true);
        };
        section.refresh = (recenter=false)=>{
            const current=today();
            if(state.date===state.today) state.date=current;
            state.today=current;
            const active=document.activeElement;
            const scope=[workFilter,workScope].find(node=>node.contains(active));
            const dayIndex=[...section.querySelectorAll('.schedule-date')].indexOf(active);
            const old = section.querySelector('.schedule-scroll');
            const position = old && !recenter && {top:old.scrollTop,left:old.scrollLeft,week:!!old.querySelector('.week')};
            section.replaceChildren();
            if(mode==='schedule'){
                renderSchedule(section,state,position);
                onDate(state.date,state.week);
            } else renderPay(section,date);
            if(scope) scope.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
            if(dayIndex>=0) section.querySelectorAll('.schedule-date')[state.week?weekday(state.date):0]?.focus({preventScroll:true});
        };
        section.goTo = key=>{
            const step=Math.sign(Date.parse(key)-Date.parse(state.date));
            state.date=key;
            section.refresh();
            enter(section.querySelector('.schedule-grid'),step);
        };
        section.refresh();
        return section;
    }
    const shownSchedule = ()=>document.querySelector('#dayPage:not(.hidden) .work-panel.schedule');
    // A task was changed elsewhere: draw again only if the planning says something else.
    function refreshTasks(){
        const section=shownSchedule();
        const dates=section && [...section.querySelectorAll('.schedule-column')].map(column=>column.dataset.date);
        if(dates?.length && JSON.stringify([...tasks.read(dates)])!==section.planned) section.refresh();
    }
    function centerToday(){
        document.querySelector('#dayPage .work-panel.schedule')?.centerToday();
    }
    return {panel,refresh,refreshTasks,goTo:key=>shownSchedule()?.goTo(key),manageJobs,managePlans,renderJobOrder,centerToday,updateTime,clearSelection};
}
