import { dismissOutside, openPopup, afterClose } from './dialog.mjs';
import { shiftMonth } from './monthly-goals.mjs';
import { icon } from './icons.mjs';

// The form follows the running order of the show.
const chapters = [
    ['Mental',[['mood','État d’esprit'],['studies','Études']]],
    ['Comparaisons',[['sport','Séances de sport',1],['steps','Pas du mois',1],
        ['income','Revenus',.01],['expenses','Dépenses',.01],['surahs','Sourates apprises',1]]],
    ['Projection',[['lesson','À améliorer']]]
];
const fields = chapters.flatMap(([,list])=>list);
const types = new Map(fields.map(([name,,step])=>[name,step]));
export function validEpisodes(table){
    const record = value=>value && typeof value==='object' && !Array.isArray(value);
    return !!record(table) && Object.entries(table).every(([month,entry])=>
        /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && record(entry) && Object.entries(entry).every(([key,value])=>{
            if(key==='includeNotes') return typeof value==='boolean';
            if(!types.has(key)) return false;
            const step=types.get(key);
            if(!step) return typeof value==='string' && value.length<=46;
            return Number.isFinite(value) && value>=0 && value<=999999999 &&
                (step===1 ? Number.isInteger(value) : Number(value.toFixed(2))===value);
        }));
}

function el(tag,cls,text){
    const node = document.createElement(tag);
    node.className = cls;
    if(text !== undefined) node.textContent = text;
    return node;
}

export function prepareEpisode({period,read,save,t,locale,hasNotes,goalUI,cover,launch}){
    const dialog = el('dialog','glass work-dialog episode-dialog');
    const form = el('form','work-form');
    form.autocomplete = 'off';
    dialog.setAttribute('aria-labelledby','episodeTitle');
    const header = el('header','episode-toolbar');
    const heading = el('h2','',t('Préparer l’émission'));
    heading.id = 'episodeTitle';
    heading.tabIndex = -1;
    const close = el('button','close-button');
    close.type = 'button';
    close.setAttribute('aria-label',t('Fermer'));
    close.onclick = ()=>dialog.close();
    header.append(heading,close);
    const monthFormat = new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'});
    const date = monthFormat.format(new Date(period+'-01'));
    const nextMonth = shiftMonth(period,1);
    const nextLabel = monthFormat.format(new Date(nextMonth+'-01'));
    const info = el('p','episode-info',t('Épisode')+' '+period.slice(5)+' · '+date);
    const grid = el('div','work-fields');
    const history = read(), {number,money} = formats(locale);
    let draft = history[period] || {};
    // The last known value of each field, as a landmark while typing.
    const earlier = Object.keys(history).filter(month=>month<period).sort().reverse();
    const shortMonth = new Intl.DateTimeFormat(locale,{month:'short',timeZone:'UTC'});
    function landmark(name,step){
        const month = earlier.find(key=>history[key][name]!=null);
        if(!month) return '';
        const value = history[month][name];
        return shortMonth.format(new Date(month+'-01'))+' · '+(step ? (step===1 ? number : money).format(value) : value);
    }
    for(const [title,list] of chapters){
        grid.append(el('h3','work-wide',t(title)));
        list.forEach(([name,label,step],index)=>{
            const wide = !step || (index===list.length-1 && index%2===0);
            const field = el('label',wide ? 'work-wide' : '',t(label)+(step===.01?' (€)':''));
            const input = el('input','app-input');
            input.name = name;
            if(step){
                input.type = 'number';
                input.min = 0;
                input.max = 999999999;
                input.step = step;
                input.inputMode = step===1?'numeric':'decimal';
            } else {
                input.maxLength = 46;
            }
            input.value = draft[name] ?? '';
            input.placeholder = landmark(name,step);
            field.append(input);
            grid.append(field);
        });
    }
    const goals = el('button','app-button work-wide episode-goals');
    goals.type='button';
    function refreshGoals(){
        const titles = goalUI.titles(nextMonth);
        goals.replaceChildren(el('span','',t('Objectifs du mois')+' · '+nextLabel),icon('edit'));
        if(titles.length) goals.append(el('small','',titles.join(' · ')));
    }
    goals.onclick=()=>goalUI.editForEpisode(nextMonth,refreshGoals);
    refreshGoals();
    grid.append(goals);
    function toggle(text,checked){
        const input = el('input','');
        input.type = 'checkbox';
        input.checked = checked;
        const label = el('label','work-wide compact-setting episode-notes');
        label.append(el('span','',t(text)),input);
        return [label,input];
    }
    const [notesRow,include] = toggle('Inclure mes notes du mois',!!hasNotes && draft.includeNotes!==false);
    if(hasNotes) grid.prepend(notesRow);
    // The last episode closes the month and the year in one go.
    const december = period.endsWith('-12');
    const [yearRow,withYear] = toggle('Enchaîner avec le bilan de l’année',december);
    if(december) grid.prepend(yearRow);
    const actions = el('footer','');
    const submit = el('button','app-button app-button--primary',t('Lancer l’émission'));
    submit.type='submit';
    actions.append(submit);
    const status = el('span','episode-help',t('Rien n’est obligatoire'));
    status.setAttribute('role','status');
    info.append(' · ',status);
    form.append(header,info,grid,actions);
    dialog.append(form);
    document.body.append(dialog);
    // A refused value is shown, never dropped with the window.
    dismissOutside(dialog,()=>{ persist(); if(form.reportValidity()) dialog.close(); });
    let timer, pending = Promise.resolve(true), invalid = false;
    const full = ()=>{ const {maxLength,value} = document.activeElement; return maxLength>0 && value.length>=maxLength; };
    function persist(){
        clearTimeout(timer);
        const values = {...draft};
        invalid = false;
        for(const [name,,step] of fields){
            const input = form.elements.namedItem(name);
            const refused = !input.validity.valid;
            input.setAttribute('aria-invalid',String(refused));
            invalid ||= refused;
            if(refused) continue;
            const value = input.value.trim();
            if(value) values[name] = step ? Number(value) : value;
            else delete values[name];
        }
        if(hasNotes){
            if(include.checked) delete values.includeNotes;
            else values.includeNotes=false;
        }
        if(invalid) status.textContent=t('Une valeur n’est pas valide : elle n’est pas enregistrée.');
        if(JSON.stringify(values)===JSON.stringify(draft)) return pending;
        const result = save(period,values,draft);
        const previous = draft;
        draft = values;
        pending = Promise.resolve(result).then(ok=>{
            if(draft!==values) return ok;
            if(!ok) draft=previous;
            if(!ok || !invalid && !full()) status.textContent=t(ok?'Enregistré':'Impossible d’enregistrer. Rouvre le formulaire pour réessayer.');
            return ok;
        });
        return pending;
    }
    form.oninput=event=>{
        clearTimeout(timer);
        timer=setTimeout(persist,650);
        if(full()) status.textContent=t('46 caractères au maximum');
    };
    form.onchange=persist;
    window.addEventListener('pagehide',persist);
    dialog.onclose=()=>{
        window.removeEventListener('pagehide',persist);
        persist();
        if(!launching) cover(false);
        afterClose(()=>dialog.remove());
    };
    let launching = false;
    form.onsubmit=async event=>{
        event.preventDefault();
        if(!await persist() || !dialog.open) return;
        launching = true;
        dialog.close();
        const show = {...draft,includeNotes:include.checked,withYear:withYear.checked,nextLabel,goals:goalUI.titles(nextMonth)};
        // The window leaves first, the pages are composed in the next frame.
        requestAnimationFrame(()=>setTimeout(()=>launch(show)));
    };
    cover(true);
    openPopup(dialog);
    heading.focus({preventScroll:true});
}

const formats = locale=>({
    number:new Intl.NumberFormat(locale,{maximumFractionDigits:2}),
    money:new Intl.NumberFormat(locale,{style:'currency',currency:'EUR',trailingZeroDisplay:'stripIfInteger'})
});
const balanceOf = entry=>entry.income!=null && entry.expenses!=null ? Number((entry.income-entry.expenses).toFixed(2)) : null;

// Words open the show, figures are only shown against the month before.
export function episodeMetrics(stats,data,locale,t){
    const {number,money} = formats(locale);
    const history = data.history || {};
    const months = Object.keys(history).filter(month=>month<stats.period).sort().reverse();
    const monthLabel = new Intl.DateTimeFormat(locale,{month:'short',year:'numeric',timeZone:'UTC'});
    const nameOf = month=>monthLabel.format(new Date(month+'-01'));
    const words = [], figures = [];
    for(const [name,label,step] of fields){
        if(!step && name!=='lesson' && data[name]) words.push({name,label:t(label),value:data[name]});
    }
    const lesson = months.find(month=>history[month].lesson);
    if(words.length && lesson) words.push({name:'lesson',label:t('À améliorer')+' · '+nameOf(lesson),value:history[lesson].lesson});

    const daysIn = month=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
    const elapsed = Number(stats.end.slice(-2));
    const partial = elapsed<daysIn(stats.period);
    function figure(name,label,read,format,{rate=false,cost=false}={}){
        const value = read(data);
        if(value==null) return;
        const item = {name,label:t(label),value:format(value)};
        if(rate) item.note = number.format(Math.round(value/elapsed))+' '+t('pas par jour');
        const month = months.find(key=>read(history[key])!=null);
        if(month){
            const before = read(history[month]);
            item.previous = format(before)+' · '+nameOf(month);
            // A running month is compared per day for steps, never on an unfinished total.
            const [now,then] = rate ? [value/elapsed,before/daysIn(month)] : [value,before];
            const top = Math.max(Math.abs(now),Math.abs(then));
            item.levels = top ? [now,then].map(level=>Math.max(0,Math.round(100*level/top))) : [0,0];
            if(rate || !partial){
                const diff = rate ? Math.round(now)-Math.round(then) : Number((now-then).toFixed(2));
                item.delta = (diff>0?'+':'')+format(diff)+(rate ? ' '+t('par jour') : '');
                item.tone = !diff ? '' : (diff>0)!==cost ? 'is-up' : 'is-down';
            }
        }
        figures.push(item);
    }
    const of = name=>entry=>entry[name];
    figure('sport','Séances de sport',of('sport'),number.format);
    figure('steps','Pas du mois',of('steps'),number.format,{rate:true});
    figure('surahs','Sourates apprises',of('surahs'),number.format);
    figure('income','Revenus',of('income'),money.format);
    figure('expenses','Dépenses',of('expenses'),money.format,{cost:true});
    figure('balance','Solde',balanceOf,money.format);
    return {words,figures};
}

// The twelve months at once: totals, the shape of the year and its best month.
export function yearFigures(year,history,locale,t,running = ''){
    const {number,money} = formats(locale);
    const monthName = new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'});
    const keys = of=>Array.from({length:12},(_,i)=>of+'-'+String(i+1).padStart(2,'0'));
    const add = list=>Number(list.reduce((sum,value)=>sum+value,0).toFixed(2));
    const figures = [];
    function figure(name,label,read,format,{cost=false,record=false}={}){
        const values = keys(year).map(key=>history[key] ? read(history[key]) ?? null : null);
        const known = values.filter(value=>value!=null);
        if(!known.length) return;
        const total = add(known), top = Math.max(...known.map(Math.abs)), best = values.indexOf(Math.max(...known));
        const item = {name,label:t(label),value:format(total),best:record && known.length>1 && top ? best : -1,
            bars:values.map(value=>({level:top ? Math.round(100*Math.abs(value || 0)/top) : 0,below:value<0}))};
        if(item.best>=0) item.note = t('Record')+' · '+monthName.format(new Date(year+'-'+String(best+1).padStart(2,'0')+'-01'))+' · '+format(values[best]);
        else if(known.length>1) item.note = format(Math.round(total/known.length))+' '+t('par mois');
        // Only the months known in both years are fair to compare.
        const before = keys(Number(year)-1).map(key=>history[key] ? read(history[key]) ?? null : null);
        // A month still running is left out on both sides, or it would always look like a fall.
        const both = values.map((value,index)=>value!=null && keys(year)[index]!==running);
        if(both.some(Boolean) && both.every((kept,index)=>!kept || before[index]!=null)){
            const diff = Number((add(values.filter((_,index)=>both[index]))-add(before.filter((_,index)=>both[index]))).toFixed(2));
            item.delta = (diff>0?'+':'')+format(diff);
            item.tone = !diff ? '' : (diff>0)!==cost ? 'is-up' : 'is-down';
        }
        figures.push(item);
    }
    figure('sport','Séances de sport',entry=>entry.sport,number.format,{record:true});
    figure('steps','Pas de l’année',entry=>entry.steps,number.format,{record:true});
    figure('surahs','Sourates apprises',entry=>entry.surahs,number.format,{record:true});
    figure('income','Revenus',entry=>entry.income,money.format);
    figure('expenses','Dépenses',entry=>entry.expenses,money.format,{cost:true});
    // The balance must be the difference of the two totals above it.
    const complete = keys(year).every(key=>(history[key]?.income==null)===(history[key]?.expenses==null));
    if(complete) figure('balance','Solde',balanceOf,money.format);
    return figures;
}

function word(label,value){
    const item = el('div','episode-word');
    const strong = el('strong','',value);
    strong.dir = 'auto';
    item.append(el('span','',label),strong);
    return item;
}
function figureCard(item){
    const card = el('article','episode-figure');
    const head = el('header','',item.label);
    if(item.delta) head.append(el('bdi','recap-delta '+item.tone,item.delta));
    card.append(head,el('strong','',item.value));
    if(item.note) card.append(el('small','',item.note));
    return card;
}
function figurePage(build,title,figures,draw){
    if(!figures.length) return;
    const body = build(title);
    body.classList.add('episode-figures');
    body.dataset.count = figures.length;
    for(const item of figures){
        const card = figureCard(item), drawing = draw(item);
        if(drawing) card.append(drawing);
        body.append(card);
    }
}
export const capital = (text,locale)=>text.charAt(0).toLocaleUpperCase(locale)+text.slice(1);
// Every part opens on its own bars: one per day for a month, one per month for a year.
function cover(build,label,title,year,bars){
    const page = build(label);
    page.parentElement.classList.add('episode-cover');
    const days = el('div','episode-days');
    days.setAttribute('aria-hidden','true');
    bars.forEach(({height,strong},index)=>{
        const bar = el('i',strong ? 'is-perfect' : '');
        bar.style.height = height+'%';
        bar.style.setProperty('--i',index);
        days.append(bar);
    });
    const name = el('h2','',title);
    if(year) name.append(el('span','',year));
    page.append(el('strong','',label),name,days);
    return page;
}
const barHeight = point=>point.planned ? Math.max(4,point.percent) : 2;

export function renderMonth({stats,data,locale,t,period,finale,build,statistics,notes}){
    const [month,year] = [capital(period.replace(/\s*(de\s*)?\d{4}\s*$/u,''),locale),period.match(/\d{4}/u)?.[0]];
    const alone = !month || month===period;
    cover(build,t('Épisode')+' '+Number(stats.period.slice(5))+(finale ? ' · '+t('Le mois, puis l’année') : ''),
        alone ? period : month,alone ? '' : year,
        stats.points.map(point=>({height:barHeight(point),strong:point.planned && point.done===point.planned})));

    const {words,figures} = episodeMetrics(stats,data,locale,t);
    if(words.length){
        const body = build(t('Mental'));
        body.classList.add('episode-words');
        for(const {label,value} of words) body.append(word(label,value));
    }
    statistics();
    figurePage(build,t('Comparaisons'),figures,item=>{
        if(!item.levels) return null;
        const versus = el('div','episode-versus');
        item.levels.forEach((level,index)=>{
            const track = el('i','');
            track.style.setProperty('--level',level+'%');
            versus.append(track);
            if(index) versus.append(el('span','',item.previous));
        });
        return versus;
    });
    notes();
}

export function renderYear({stats,history,locale,t,finale,build,statistics}){
    const year = stats.period, best = Math.max(...stats.points.map(point=>point.percent || 0));
    const lastDay = new Date(Date.UTC(+stats.end.slice(0,4),+stats.end.slice(5,7),0)).toISOString().slice(0,10);
    const running = stats.current && stats.end!==lastDay ? stats.end.slice(0,7) : '';
    cover(build,t(finale ? 'Et maintenant, l’année' : 'Bilan annuel'),year,'',
        stats.points.map(point=>({height:barHeight(point),strong:best>0 && point.percent===best})))
        .parentElement.classList.add('is-year');
    statistics(['overview','regularity']);
    figurePage(build,t('L’année en chiffres'),yearFigures(year,history,locale,t,running),item=>{
        const bars = el('div','episode-months');
        bars.setAttribute('aria-hidden','true');
        item.bars.forEach(({level,below},index)=>{
            const bar = el('i',index===item.best ? 'is-best' : below ? 'is-below' : '');
            bar.style.height = Math.max(4,level)+'%';
            bars.append(bar);
        });
        return bars;
    });
    const name = new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'});
    const moods = Object.keys(history).filter(month=>month.startsWith(year) && history[month].mood).sort();
    if(moods.length>1){
        const body = build(t('L’année en mots'));
        body.classList.add('episode-moods');
        for(const month of moods) body.append(word(name.format(new Date(month+'-01')),history[month].mood));
    }
    statistics(['details']);
}

export function renderNext({data,t,build}){
    const body = build(t('Projection'));
    if(!data.lesson && !data.goals.length){
        body.append(el('p','episode-prompt',t('Que vais-je faire différemment le mois prochain ?')));
        return;
    }
    body.classList.add('episode-next');
    if(data.lesson) body.append(word(t('À améliorer'),data.lesson));
    if(data.goals.length){
        const item = el('div','episode-plan');
        const list = el('ol','');
        for(const text of data.goals){
            const line = el('li','',text);
            line.dir = 'auto';
            list.append(line);
        }
        item.append(el('span','',t('Objectifs du mois')+' · '+data.nextLabel),list);
        body.append(item);
    }
}
