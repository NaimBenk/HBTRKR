import { dismissOutside } from './dialog.mjs';
import { shiftMonth } from './monthly-goals.mjs';
import { icon } from './icons.mjs';

const fields = [
    ['mood','État d’esprit'],['studies','Études'],
    ['sport','Séances de sport',1],['steps','Pas du mois',1],
    ['surahs','Sourates apprises',1],['income','Revenus',.01],['expenses','Dépenses',.01],
    ['lesson','À améliorer']
];
const two = n=>String(n).padStart(2,'0');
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

export function prepareEpisode({period,read,save,t,locale,hasNotes,goalUI,launch}){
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
    let draft = read()[period] || {};
    for(const [name,label,step] of fields){
        const field = el('label',step ? '' : 'work-wide',t(label)+(step===.01?' (€)':''));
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
        field.append(input);
        grid.append(field);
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
    grid.prepend(goals);
    const include = el('input','');
    include.type='checkbox';
    include.checked=!!hasNotes && draft.includeNotes!==false;
    if(hasNotes){
        const label = el('label','work-wide');
        label.append(include,t('Inclure mes notes et réflexions du mois'));
        grid.prepend(label);
    }
    const actions = el('div','episode-toolbar');
    const skip = el('button','app-button',t('Passer'));
    skip.type='button';
    const submit = el('button','app-button app-button--primary',t('Lancer l’émission'));
    submit.type='submit';
    const classic = el('button','episode-classic',t('Présentation classique'));
    classic.type='button';
    actions.append(skip,submit);
    const status = el('p','episode-help',t('Champs facultatifs · Enregistrement automatique'));
    status.setAttribute('role','status');
    form.append(header,info,status,grid,actions,classic);
    dialog.append(form);
    document.body.append(dialog);
    dismissOutside(dialog);
    let timer, pending = Promise.resolve(true);
    function persist(){
        clearTimeout(timer);
        const values = {...draft};
        for(const [name,,step] of fields){
            const input = form.elements.namedItem(name);
            if(!input.validity.valid) continue;
            const value = input.value.trim();
            if(value) values[name] = step ? Number(value) : value;
            else delete values[name];
        }
        if(hasNotes){
            if(include.checked) delete values.includeNotes;
            else values.includeNotes=false;
        }
        if(JSON.stringify(values)===JSON.stringify(draft)) return pending;
        const result = save(period,values,draft);
        const previous = draft;
        draft = values;
        pending = Promise.resolve(result).then(ok=>{
            if(draft!==values) return ok;
            if(!ok) draft=previous;
            status.textContent=t(ok?'Enregistré':'Impossible d’enregistrer. Rouvre le formulaire pour réessayer.');
            return ok;
        });
        return pending;
    }
    form.oninput=()=>{clearTimeout(timer);timer=setTimeout(persist,650);};
    form.onchange=persist;
    window.addEventListener('pagehide',persist);
    dialog.onclose=()=>{
        window.removeEventListener('pagehide',persist);
        persist();
        dialog.remove();
    };
    function start(data){
        dialog.close();
        launch(data && {...data,history:read(),nextLabel,goals:goalUI.titles(nextMonth)});
    }
    classic.onclick=()=>start(null);
    skip.onclick=()=>start({includeNotes:include.checked});
    form.onsubmit=async event=>{
        event.preventDefault();
        if(!await persist() || !dialog.open) return;
        start({...draft,includeNotes:include.checked});
    };
    dialog.showModal();
    heading.focus({preventScroll:true});
}

export function episodeMetrics(stats,data,locale,t){
    const number = new Intl.NumberFormat(locale);
    const money = new Intl.NumberFormat(locale,{style:'currency',currency:'EUR',minimumFractionDigits:0});
    const rows = {};
    for(const [name,label,step] of fields){
        if(data[name]==null) continue;
        const value = step ? (step===1?number:money).format(data[name]) : data[name].replace(/\n+/g,'\n');
        rows[name] = [t(label),value];
    }
    const steps = rows.steps;
    if(steps){
        const days = Number(stats.end.slice(-2));
        steps.push(number.format(Math.round(data.steps/days))+' '+t('pas par jour'));
    }
    const months=Object.keys(data.history || {}).filter(month=>month<stats.period).sort().reverse();
    const monthLabel=new Intl.DateTimeFormat(locale,{month:'short',year:'numeric',timeZone:'UTC'});
    for(const [name,,step] of fields){
        if(!step || !rows[name]) continue;
        const month=months.find(key=>data.history[key][name]!=null);
        if(!month) continue;
        const diff=Number((data[name]-data.history[month][name]).toFixed(2));
        const change=(diff>0?'+':'')+(step===1?number:money).format(diff);
        rows[name].push(change+' '+t('vs')+' '+monthLabel.format(new Date(month+'-01')));
    }
    return [
        [rows.mood,rows.sport,rows.income,rows.expenses,rows.studies],
        [steps,rows.surahs]
    ].map(group=>group.filter(Boolean));
}

export function renderEpisode({stats,data,locale,t,period,build,sections,notes,statistics}){
    const number = stats.period.slice(5);
    const episode = t('Épisode')+' '+number;
    const cover = build('',episode);
    cover.parentElement.classList.add('episode-cover');
    const strip = el('div','episode-strip');
    strip.setAttribute('aria-hidden','true');
    for(let i=1;i<=12;i++) strip.append(el('i',i<=Number(number)?'elapsed':''));
    cover.append(el('strong','',episode),el('h2','',period),strip);
    const [mental,comparisons] = episodeMetrics(stats,data,locale,t);
    function chapter(title,items){
        if(!items.length) return;
        const body = build(t(title));
        body.classList.add('episode-metrics');
        for(const [label,value,...details] of items){
            const row = el('div','episode-metric');
            const strong = el('strong','',value);
            strong.dir='auto';
            row.append(el('span','',label),strong);
            if(details.length) row.append(el('small','',details.join('\n')));
            body.append(row);
        }
    }
    chapter('Mental',mental);
    statistics();
    chapter('Comparaisons',comparisons);
    for(const section of sections) notes({...section,title:section.title || t('Notes')});
    const rows = [];
    if(data.lesson) rows.push({heading:true,text:t('À améliorer')},{text:data.lesson});
    if(data.goals.length){
        rows.push({heading:true,gap:rows.length>0,text:t('Objectifs du mois')+' · '+data.nextLabel});
        data.goals.forEach((text,i)=>rows.push({text,index:two(i+1)}));
    }
    if(rows.length) notes({title:t('Projection'),period,rows});
    else build(t('Projection')).append(el('p','episode-prompt',t('Que vais-je faire différemment le mois prochain ?')));
}
