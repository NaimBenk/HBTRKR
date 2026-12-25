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
    const include = el('input','');
    include.type='checkbox';
    include.checked=!!hasNotes && draft.includeNotes!==false;
    if(hasNotes){
        const label = el('label','work-wide compact-setting episode-notes');
        label.append(el('span','',t('Inclure mes notes du mois')),include);
        grid.prepend(label);
    }
    const actions = el('footer','');
    const submit = el('button','app-button app-button--primary',t('Lancer l’émission'));
    submit.type='submit';
    const classic = el('button','app-button',t('Classique'));
    classic.type='button';
    actions.append(classic,submit);
    const status = el('span','episode-help',t('Champs facultatifs'));
    status.setAttribute('role','status');
    info.append(' · ',status);
    form.append(header,info,grid,actions);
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
        afterClose(()=>dialog.remove());
    };
    function start(data){
        dialog.close();
        launch(data && {...data,history:read(),nextLabel,goals:goalUI.titles(nextMonth)});
    }
    classic.onclick=()=>start(null);
    form.onsubmit=async event=>{
        event.preventDefault();
        if(!await persist() || !dialog.open) return;
        start({...draft,includeNotes:include.checked});
    };
    openPopup(dialog);
    heading.focus({preventScroll:true});
}

// Words open the show, figures are only shown against the month before.
export function episodeMetrics(stats,data,locale,t){
    const number = new Intl.NumberFormat(locale,{maximumFractionDigits:2});
    const money = new Intl.NumberFormat(locale,{style:'currency',currency:'EUR',minimumFractionDigits:0,maximumFractionDigits:2});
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
    figure('balance','Solde',entry=>entry.income!=null && entry.expenses!=null
        ? Number((entry.income-entry.expenses).toFixed(2)) : null,money.format);
    return {words,figures};
}

export function renderEpisode({stats,data,locale,t,period,build,sections,notes,statistics}){
    const number = stats.period.slice(5);
    const episode = t('Épisode')+' '+Number(number);
    const cover = build(episode);
    cover.parentElement.classList.add('episode-cover');
    // The month draws its own cover: one bar per day, from the habits themselves.
    const days = el('div','episode-days');
    days.setAttribute('aria-hidden','true');
    stats.points.forEach((point,index)=>{
        const bar = el('i',point.planned && point.done===point.planned ? 'is-perfect' : '');
        bar.style.height = point.planned ? Math.max(4,point.percent)+'%' : '2%';
        bar.style.setProperty('--i',index);
        days.append(bar);
    });
    const [month,year] = [period.replace(/\s*\d{4}\s*$/u,''),period.match(/\d{4}/u)?.[0]];
    const title = el('h2','',month || period);
    if(month && year && month!==period) title.append(el('span','',year));
    cover.append(el('strong','',episode),title,days);

    const {words,figures} = episodeMetrics(stats,data,locale,t);
    if(words.length){
        const body = build(t('Mental'));
        body.classList.add('episode-words');
        for(const {label,value} of words){
            const item = el('div','episode-word');
            const strong = el('strong','',value);
            strong.dir = 'auto';
            item.append(el('span','',label),strong);
            body.append(item);
        }
    }
    statistics();
    if(figures.length){
        const body = build(t('Comparaisons'));
        body.classList.add('episode-figures');
        body.dataset.count = figures.length;
        for(const item of figures){
            const card = el('article','episode-figure');
            const head = el('header','',item.label);
            if(item.delta) head.append(el('bdi','recap-delta '+item.tone,item.delta));
            card.append(head,el('strong','',item.value));
            if(item.note) card.append(el('small','',item.note));
            if(item.levels){
                const versus = el('div','episode-versus');
                item.levels.forEach((level,index)=>{
                    const track = el('i','');
                    track.style.setProperty('--level',level+'%');
                    versus.append(track);
                    if(index) versus.append(el('span','',item.previous));
                });
                card.append(versus);
            }
            body.append(card);
        }
    }
    for(const section of sections) notes({...section,title:section.title || t('Notes')});

    const body = build(t('Projection'));
    if(!data.lesson && !data.goals.length){
        body.append(el('p','episode-prompt',t('Que vais-je faire différemment le mois prochain ?')));
        return;
    }
    body.classList.add('episode-next');
    if(data.lesson){
        const item = el('div','episode-word');
        const strong = el('strong','',data.lesson);
        strong.dir = 'auto';
        item.append(el('span','',t('À améliorer')),strong);
        body.append(item);
    }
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
