import { dismissOutside } from './dialog.mjs';

const fields = [
    ['mood','État d’esprit'],['studies','Études'],
    ['sport','Séances de sport',1],['steps','Pas du mois',1],
    ['surahs','Sourates apprises',1],['income','Revenus',.01],['expenses','Dépenses',.01],
    ['lesson','À améliorer'],['goals','Objectifs du mois prochain']
];
const two = n=>String(n).padStart(2,'0');
const drafts = new Map();

function el(tag,cls,text){
    const node = document.createElement(tag);
    node.className = cls;
    if(text !== undefined) node.textContent = text;
    return node;
}

export function prepareEpisode({period,account,t,locale,hasNotes,fromNotes,launch}){
    const key = account+'/'+period;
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
    const date = new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(period+'-01'));
    const info = el('p','episode-info',t('Épisode')+' '+period.slice(5)+' · '+date);
    const grid = el('div','work-fields');
    const draft = drafts.get(key) || {};
    for(const [name,label,step] of fields){
        const field = el('label',step ? '' : 'work-wide',t(label)+(step===.01?' (€)':''));
        const input = el(name==='goals'?'textarea':'input','app-input');
        input.name = name;
        if(step){
            input.type = 'number';
            input.min = 0;
            input.max = 999999999;
            input.step = step;
            input.inputMode = step===1?'numeric':'decimal';
        } else {
            input.maxLength = name==='goals'?140:46;
            if(name==='goals') input.rows=2;
        }
        input.value = draft[name] ?? '';
        field.append(input);
        grid.append(field);
    }
    const include = el('input','');
    include.type='checkbox';
    include.checked=hasNotes && fromNotes;
    if(hasNotes){
        const label = el('label','work-wide');
        label.append(include,t('Inclure mes notes et réflexions du mois'));
        grid.append(label);
    }
    const actions = el('div','episode-toolbar');
    const skip = el('button','app-button',t('Passer'));
    skip.type='button';
    const submit = el('button','app-button app-button--primary',t('Lancer l’émission'));
    submit.type='submit';
    const classic = el('button','episode-classic',t('Présentation classique'));
    classic.type='button';
    actions.append(skip,submit);
    form.append(header,info,el('p','episode-help',t('Tout est facultatif. Seuls les champs remplis seront affichés.')),grid,actions,classic);
    dialog.append(form);
    document.body.append(dialog);
    dismissOutside(dialog);
    dialog.onclose=()=>dialog.remove();
    function start(data){
        dialog.close();
        launch(data);
    }
    classic.onclick=()=>start(null);
    skip.onclick=()=>start({includeNotes:include.checked});
    form.onsubmit=event=>{
        event.preventDefault();
        const values = {};
        for(const [name,,step] of fields){
            const value = form.elements.namedItem(name).value.trim();
            if(value) values[name] = step ? Number(value) : value;
        }
        drafts.set(key,values);
        start({...values,includeNotes:include.checked});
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
    const habits = stats.percent==null ? null : [t('Habitudes'),stats.percent+'%',
        stats.delta==null ? '' : (stats.delta>0?'+':'')+stats.delta+' '+t('pts')];
    const steps = rows.steps;
    if(steps){
        const days = Number(stats.end.slice(-2));
        steps.push(number.format(Math.round(data.steps/days))+' '+t('pas par jour'));
    }
    return [
        [rows.mood,rows.sport,rows.income,rows.expenses,rows.studies],
        [habits,steps,rows.surahs],
        [rows.lesson,rows.goals]
    ].map(group=>group.filter(Boolean));
}

export function renderEpisode({stats,data,locale,t,period,build,sections,notes}){
    const number = stats.period.slice(5);
    const episode = t('Épisode')+' '+number;
    const cover = build('',episode);
    cover.parentElement.classList.add('episode-cover');
    const strip = el('div','episode-strip');
    strip.setAttribute('aria-hidden','true');
    for(let i=1;i<=12;i++) strip.append(el('i',i<=Number(number)?'elapsed':''));
    cover.append(el('strong','',episode),el('h2','',period),strip);
    const [mental,comparisons,projection] = episodeMetrics(stats,data,locale,t);
    function chapter(n,title,items,prompt){
        const name = two(n)+' · '+t(title);
        if(n===3 || n===4){
            const group = sections.filter(section=>section.reflection===(n===4));
            if(group.length){
                for(const section of group) notes({...section,title:name});
                return;
            }
        }
        const body = build(name);
        if(!items.length){
            body.append(el('p','episode-prompt',t(prompt)));
            return;
        }
        body.classList.add('episode-metrics');
        for(const [label,value,detail] of items){
            const row = el('div','episode-metric');
            const strong = el('strong','',String(value).split('\n').length>8 ? value.replaceAll('\n',' · ') : value);
            strong.dir='auto';
            row.append(el('span','',label),strong);
            if(detail) row.append(el('small',detail.startsWith('-')?'negative':'',detail));
            body.append(row);
        }
    }
    chapter(1,'Mental',mental,'Comment je me sens ce mois-ci ?');
    chapter(2,'Comparaisons',comparisons,'Qu’est-ce qui a changé ce mois-ci ?');
    chapter(3,'Anecdotes',[],'Quels moments ai-je envie de retenir ?');
    chapter(4,'Réflexions',[],'Qu’est-ce que ce mois m’a appris ?');
    chapter(5,'Projection',projection,'Que vais-je faire différemment le mois prochain ?');
}
