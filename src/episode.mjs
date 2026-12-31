import { dismissOutside, openPopup, afterClose } from './dialog.mjs';
import { shiftMonth } from './monthly-goals.mjs';
import { icon } from './icons.mjs';

// The form follows the running order of the show.
const back = [['worked','Ce qui a marché'],['failed','Ce qui n’a pas marché'],['lesson','Ce que je change']];
const monthChapters = [
    ['Comment je vais',[['mood','État d’esprit'],['studies','Études']]],
    ['Le mois en chiffres',[['sport','Séances de sport',1],['steps','Pas du mois',1],
        ['income','Revenus',.01],['expenses','Dépenses',.01],['surahs','Sourates apprises',1]]],
    ['Avec le recul',back]
];
// What was accomplished without being a goal, one line each. Short separate fields: a version
// that does not know them yet still accepts the account.
const wins = Array.from({length:20},(_,index)=>'win'+(index+1));
const yearFields = wins.map(name=>[name,'']);
const monthFields = monthChapters.flatMap(([,list])=>list);
const fieldsOf = period=>period.length===4 ? yearFields : monthFields;
const textLimit = 80, draftLimit = 8000;
// The draft of the year is only for its author. It is cut into short fields for the same reason as
// the lines above, and never in the middle of an emoji.
const isDraft = name=>/^draft\d+$/.test(name);
export function splitDraft(text){
    const parts = {};
    for(let start = 0, index = 1;start<text.length;index++){
        let end = Math.min(text.length,start+200);
        if(end<text.length && /[\uD800-\uDBFF]/.test(text[end-1])) end--;
        parts['draft'+index] = text.slice(start,end);
        start = end;
    }
    return parts;
}
export function joinDraft(entry){
    let text = '';
    for(let index = 1;typeof entry['draft'+index]==='string';index++) text += entry['draft'+index];
    return text;
}
// A field added by a later version is kept as it is: an older one must not refuse the whole account.
export function validEpisodes(table){
    const record = value=>value && typeof value==='object' && !Array.isArray(value);
    return !!record(table) && Object.entries(table).every(([period,entry])=>{
        if(!/^\d{4}(-(0[1-9]|1[0-2]))?$/.test(period) || !record(entry)) return false;
        const types = new Map(fieldsOf(period).map(([name,,step])=>[name,step]));
        return Object.entries(entry).every(([key,value])=>{
            if(typeof value==='boolean') return !types.has(key);
            const step = types.get(key);
            if(step===undefined && typeof value==='string') return value.length<=(types.has(key) ? textLimit : 200);
            if(types.has(key) && !step) return false;
            return Number.isFinite(value) && value>=0 && value<=999999999 &&
                (step===1 ? Number.isInteger(value) : Number(value.toFixed(2))===value);
        });
    });
}
// The table also holds one record per year, which is never « the month before ».
const monthsBefore = (history,period)=>Object.keys(history).filter(key=>key.length===7 && key<period).sort().reverse();

function el(tag,cls,text){
    const node = document.createElement(tag);
    node.className = cls;
    if(text !== undefined) node.textContent = text;
    return node;
}

// The year at a glance: what was reached, what was missed, then what was never a goal. The goals of
// the year count once, those of the month after three identical months in a row. Nothing is missed
// before December. What was taken off the achievements stays off here too.
export const yearCloses = stats=>!stats.future && stats.end.slice(5,7)==='12';
export function lookBack(stats,own = {}){
    const goals = (stats.yearGoals || []).filter(({group})=>!group).map(({goal})=>goal);
    const line = text=>({text}), month = text=>({text,months:true});
    return [
        {kind:'reached',title:'Accompli',list:[...goals.filter(goal=>goal.done && goal.trophy!==false).map(goal=>line(goal.text)),
            ...stats.goal.achievements.filter(item=>!item.hidden).map(item=>month(item.title))]},
        {kind:'missed',title:'Non accompli',list:yearCloses(stats) ? [...goals.filter(goal=>!goal.done).map(goal=>line(goal.text)),...stats.goal.missed.map(month)] : []},
        {kind:'extra',title:'Sans l’avoir prévu',list:wins.map(name=>own[name]).filter(Boolean).map(line)}
    ].filter(({list})=>list.length);
}

// Without photos the show goes on.
const shots = async read=>{ try { return (await read()).map(({blob,month})=>({url:URL.createObjectURL(blob),month})); } catch { return []; } };
const monthName = (month,locale)=>new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01'));
const january = (year,goalUI,locale)=>{ const month = Number(year)+1+'-01'; return {goals:goalUI.titles(month),nextLabel:monthName(month,locale)}; };
// The yearly report is the end of the December episode: nothing to fill in twice.
export async function yearEpisode({period,goalUI,albums,locale}){
    return {...january(period,goalUI,locale),yearPhotos:await shots(()=>albums.year(period))};
}
export function prepareEpisode({period,read,save,annual,t,locale,hasNotes,goalUI,albums,cover,launch}){
    const year = period.slice(0,4), december = period.endsWith('-12');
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
    const info = el('p','episode-info',t('Épisode')+' '+period.slice(5)+' · '+monthName(period,locale));
    const grid = el('div','work-fields');
    const history = read(), {number,money} = formats(locale);
    // The last known value of each field, as a landmark while typing.
    const earlier = monthsBefore(history,period);
    const shortMonth = new Intl.DateTimeFormat(locale,{month:'short',timeZone:'UTC'});
    function landmark(name,step){
        const month = earlier.find(key=>history[key][name]!=null);
        if(!month) return '';
        const value = history[month][name];
        return shortMonth.format(new Date(month+'-01'))+' · '+(step ? (step===1 ? number : money).format(value) : value);
    }
    // One record per period: the month, and in December its year.
    const records = [];
    function addRecord(key){
        const record = {key,draft:history[key] || {},inputs:[]};
        records.push(record);
        return record;
    }
    function addMonth(host){
        const record = addRecord(period);
        for(const [title,list] of monthChapters){
            // December looks back on its whole year instead, see addYear().
            if(december && list===back) continue;
            host.append(el('h3','work-wide',t(title)));
            list.forEach(([name,label,step],index)=>{
                const wide = !step || step && index===list.length-1 && index%2===0;
                const field = el('label',wide ? 'work-wide' : '',t(label)+(step===.01 ? ' (€)' : ''));
                const input = el('input','app-input');
                input.name = period+'.'+name;
                if(step){
                    input.type = 'number';
                    input.min = 0;
                    input.max = 999999999;
                    input.step = step;
                    input.inputMode = step===1?'numeric':'decimal';
                } else input.maxLength = textLimit;
                input.value = record.draft[name] ?? '';
                input.placeholder = landmark(name,step);
                record.inputs.push([name,step,input]);
                field.append(input);
                host.append(field);
            });
        }
        return record;
    }
    // One frame for the year: what the application already knows, a draft to sort one's thoughts,
    // and a line for each thing reached without being a goal.
    function addYear(host){
        const record = addRecord(year);
        // A line emptied last time leaves no hole.
        const lines = wins.map(name=>record.draft[name]).filter(Boolean);
        host.append(el('h3','work-wide',t('Avec le recul')+' · '+year));
        const frame = el('div','work-wide episode-year');
        for(const {kind,title,list} of lookBack(annual().stats)){
            const items = el('ul','episode-reached is-'+kind);
            items.setAttribute('aria-label',t(title));
            for(const {text} of list){
                const item = el('li','');
                item.append(icon(kind==='missed' ? 'cross' : 'check'),el('bdi','',text));
                items.append(item);
            }
            frame.append(items);
        }
        // What the three former fields held opens the draft, then leaves its old place in persist().
        const former = back.map(([name])=>record.draft[name] ?? own.draft[name]);
        const thoughts = el('label','',t('Mon brouillon')), area = el('textarea','app-input');
        area.name = year+'.draft';
        area.rows = 7;
        area.maxLength = draftLimit;
        area.dir = 'auto';
        area.value = [joinDraft(record.draft),...former].filter(Boolean).join('\n');
        area.placeholder = t('Pourquoi c’est raté, ce dont je suis fier, ce que je veux dire…');
        thoughts.append(area,el('small','',t('Pour toi seulement : il n’est jamais affiché.')));
        record.area = area;
        frame.append(thoughts);
        const box = el('div','work-wide episode-wins');
        box.setAttribute('role','group');
        const label = el('span','',t('Accompli sans l’avoir prévu, même tout petit'));
        label.id = 'episodeWins';
        box.setAttribute('aria-labelledby',label.id);
        box.append(label);
        // There is always one empty line left at the end.
        function grow(){
            const index = record.inputs.length;
            if(index===wins.length || index && !record.inputs[index-1][2].value.trim()) return;
            const input = el('input','app-input');
            input.name = year+'.'+wins[index];
            input.maxLength = textLimit;
            input.dir = 'auto';
            input.enterKeyHint = 'next';
            input.setAttribute('aria-label',label.textContent+' · '+(index+1));
            input.value = lines[index] ?? '';
            input.addEventListener('input',grow);
            input.onkeydown = event=>{
                if(event.key!=='Enter' || event.isComposing) return;
                event.preventDefault();
                record.inputs[index+1]?.[2].focus();
            };
            record.inputs.push([wins[index],0,input]);
            box.append(input);
        }
        for(let count = -1;count<record.inputs.length;){ count = record.inputs.length; grow(); }
        frame.append(box);
        host.append(frame);
    }
    function toggle(text,checked){
        const input = el('input','');
        input.type = 'checkbox';
        input.name = 'episode-option';
        input.checked = checked;
        const label = el('label','work-wide compact-setting episode-notes');
        label.append(el('span','',t(text)),input);
        return [label,input];
    }
    const own = addMonth(grid);
    const status = el('span','episode-help',t('Rien n’est obligatoire'));
    status.setAttribute('role','status');
    info.append(' · ',status);
    const [notesRow,include] = toggle('Inclure mes notes du mois',!!hasNotes && own.draft.includeNotes!==false);
    const nextMonth = shiftMonth(period,1), nextLabel = monthName(nextMonth,locale);
    if(hasNotes) grid.prepend(notesRow);
    grid.append(el('h3','work-wide',t('Le mois en photos')),photoStrip({period,albums,t,status}));
    if(december) addYear(grid);
    const goals = el('button','app-button work-wide episode-goals');
    goals.type = 'button';
    const refreshGoals = ()=>{
        const titles = goalUI.titles(nextMonth);
        goals.replaceChildren(el('span','',t('Objectifs du mois')+' · '+nextLabel),icon('edit'));
        if(titles.length) goals.append(el('small','',titles.join(' · ')));
    };
    goals.onclick = ()=>goalUI.editForEpisode(nextMonth,refreshGoals);
    refreshGoals();
    grid.append(goals);
    const actions = el('footer','');
    const submit = el('button','app-button app-button--primary',t('Lancer l’émission'));
    submit.type='submit';
    actions.append(submit);
    form.append(header,info,grid,actions);
    dialog.append(form);
    document.body.append(dialog);
    // A refused value is shown, never dropped with the window.
    dismissOutside(dialog,()=>{ persist(); if(form.reportValidity()) dialog.close(); });
    let timer, pending = Promise.resolve(true), invalid = false;
    const full = ()=>{ const {maxLength,value} = document.activeElement; return maxLength>0 && value.length>=maxLength; };
    const inOrder = values=>JSON.stringify(Object.entries(values).sort(([a],[b])=>a<b ? -1 : 1));
    function persist(){
        clearTimeout(timer);
        invalid = false;
        const changed = [];
        for(const record of records){
            const values = {...record.draft};
            if(record!==own) for(const name of wins) delete values[name];
            if(december) for(const [name] of back) delete values[name];
            if(record.area){
                for(const name of Object.keys(values)) if(isDraft(name)) delete values[name];
                Object.assign(values,splitDraft(record.area.value.trim()));
            }
            for(const [name,step,input] of record.inputs){
                const refused = !input.validity.valid;
                input.setAttribute('aria-invalid',String(refused));
                invalid ||= refused;
                if(refused) continue;
                const value = input.value.trim();
                if(value) values[name] = step ? Number(value) : value;
                else delete values[name];
            }
            if(record===own && hasNotes){
                if(include.checked) delete values.includeNotes;
                else values.includeNotes = false;
            }
            if(inOrder(values)!==inOrder(record.draft)) changed.push([record,values,record.draft]);
        }
        if(invalid) status.textContent=t('Une valeur n’est pas valide : elle n’est pas enregistrée.');
        if(!changed.length) return pending;
        const results = changed.map(([record,values,previous])=>{ record.draft = values; return save(record.key,values,previous); });
        const current = pending = Promise.all(results).then(answers=>{
            const ok = answers.every(Boolean);
            changed.forEach(([record,values,previous],index)=>{ if(!answers[index] && record.draft===values) record.draft = previous; });
            if(pending===current && (!ok || !invalid && !full())) status.textContent=t(ok?'Enregistré':'Impossible d’enregistrer. Rouvre le formulaire pour réessayer.');
            return ok;
        });
        return pending;
    }
    form.oninput=event=>{
        if(event.target.type==='file') return;
        clearTimeout(timer);
        timer=setTimeout(persist,650);
        if(full()) status.textContent=t('{n} caractères au maximum').replace('{n}',document.activeElement.maxLength);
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
        const show = {...own.draft,includeNotes:include.checked,nextLabel,goals:goalUI.titles(nextMonth),
            // The photos of December were just seen.
            photos:await shots(()=>albums.list(period)),yearPhotos:december ? (await shots(()=>albums.year(year))).filter(photo=>photo.month!==period) : []};
        // The window leaves first, the pages are composed in the next frame.
        requestAnimationFrame(()=>setTimeout(()=>launch(show)));
    };
    cover(true);
    openPopup(dialog);
    heading.focus({preventScroll:true});
}

// Small pictures with a cross each, and a last square to add more.
function photoStrip({period,albums,t,status}){
    const strip = el('div','work-wide episode-photos');
    const add = el('label','episode-photo-add');
    const input = el('input','sr-only');
    input.type = 'file';
    input.name = 'episode-photos';
    input.accept = 'image/*';
    input.multiple = true;
    input.setAttribute('aria-label',t('Ajouter des photos'));
    add.append(icon('add'),input);
    const urls = new Set();
    async function refresh(){
        const photos = await albums.list(period);
        for(const url of urls) URL.revokeObjectURL(url);
        urls.clear();
        strip.replaceChildren(...photos.map(({id,blob},index)=>{
            const box = el('div',''), image = el('img',''), cross = el('button','close-button');
            image.src = URL.createObjectURL(blob);
            urls.add(image.src);
            image.alt = t('Photo')+' '+(index+1);
            cross.type = 'button';
            cross.setAttribute('aria-label',t('Retirer')+' · '+image.alt);
            cross.onclick = async()=>{ await albums.remove(id); await refresh(); input.focus({preventScroll:true}); };
            box.append(image,cross);
            return box;
        }),...(photos.length<albums.limit ? [add] : []),el('small','',t('Six photos au maximum. Elles restent sur cet appareil.')));
    }
    input.onchange = async event=>{
        event.stopPropagation();
        strip.setAttribute('aria-busy','true');
        const refused = await albums.add(period,input.files).catch(()=>input.files.length);
        input.value = '';
        strip.removeAttribute('aria-busy');
        if(refused) status.textContent = t('{n} photo(s) non ajoutée(s) : format illisible ou album complet.').replace('{n}',refused);
        await refresh().catch(()=>{});
    };
    refresh().catch(()=>strip.replaceChildren(el('small','',t('Les photos ne sont pas disponibles dans ce navigateur.'))));
    return strip;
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
    const months = monthsBefore(history,stats.period);
    const monthLabel = new Intl.DateTimeFormat(locale,{month:'short',year:'numeric',timeZone:'UTC'});
    const nameOf = month=>monthLabel.format(new Date(month+'-01'));
    const words = [], figures = [];
    for(const [name,label] of monthChapters[0][1]) if(data[name]) words.push({name,label:t(label),value:data[name]});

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
            if(rate || !partial){
                const top = Math.max(Math.abs(now),Math.abs(then));
                item.levels = top ? [now,then].map(level=>Math.max(0,Math.round(100*level/top))) : [0,0];
                const diff = rate ? Math.round(now)-Math.round(then) : Number((now-then).toFixed(2));
                item.delta = (diff>0?'+':'')+format(diff)+(rate ? ' '+t('par jour') : '');
                item.tone = !diff ? '' : (diff>0)!==cost ? 'is-up' : 'is-down';
            }
        }
        figures.push(item);
        return item;
    }
    const of = name=>entry=>entry[name];
    figure('sport','Séances de sport',of('sport'),number.format);
    figure('steps','Pas du mois',of('steps'),number.format,{rate:true});
    figure('surahs','Sourates apprises',of('surahs'),number.format);
    // Money tells one story: what is left, then where it comes from.
    if(balanceOf(data)==null){
        figure('income','Revenus',of('income'),money.format);
        figure('expenses','Dépenses',of('expenses'),money.format,{cost:true});
    } else figure('balance','Solde',balanceOf,money.format).parts = moneyParts(data.income,data.expenses,money.format,t);
    return {words,figures};
}

function moneyParts(income,expenses,format,t){
    const top = Math.max(income,expenses) || 1;
    return [['Revenus',income],['Dépenses',expenses]].map(([label,value])=>({label:t(label),value:format(value),level:Math.round(100*value/top)}));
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
        return item;
    }
    figure('sport','Séances de sport',entry=>entry.sport,number.format,{record:true});
    figure('steps','Pas de l’année',entry=>entry.steps,number.format,{record:true});
    figure('surahs','Sourates apprises',entry=>entry.surahs,number.format,{record:true});
    // The balance must be the difference of the two totals it stands for.
    const known = name=>keys(year).filter(key=>history[key]?.[name]!=null);
    const months = known('income'), total = name=>add(months.map(key=>history[key][name]));
    if(months.length && months.join()===known('expenses').join())
        figure('balance','Solde',balanceOf,money.format).parts = moneyParts(total('income'),total('expenses'),money.format,t);
    else {
        figure('income','Revenus',entry=>entry.income,money.format);
        figure('expenses','Dépenses',entry=>entry.expenses,money.format,{cost:true});
    }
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
    if(item.note && !item.parts) card.append(el('small','',item.note));
    if(item.parts){
        card.classList.add('is-money');
        const parts = el('div','episode-money');
        for(const {label,value,level} of item.parts){
            const track = el('i','');
            track.style.setProperty('--level',level+'%');
            parts.append(el('span','',label),el('bdi','',value),track);
        }
        card.append(parts);
    }
    return card;
}
function figurePage(build,title,figures,draw){
    if(!figures.length) return;
    const body = build(title);
    body.classList.add('episode-figures');
    body.dataset.count = figures.length;
    for(const item of figures){
        const card = figureCard(item), drawing = !item.parts && draw(item);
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

// Two columns to look back: what to keep, what to drop.
function renderBack({data,t,build}){
    const sides = back.slice(0,2).filter(([name])=>data[name]);
    if(!sides.length) return;
    const body = build(t('Avec le recul'));
    body.classList.add('episode-back');
    for(const [name,label] of sides){
        const item = word(t(label),data[name]);
        item.classList.add('is-'+name);
        item.prepend(icon(name==='worked' ? 'check' : 'cross'));
        body.append(item);
    }
}
function renderWords(build,title,words){
    if(!words.length) return;
    const body = build(title);
    body.classList.add('episode-words');
    for(const {label,value} of words) body.append(word(label,value));
}
// One picture at a time, as large as the page.
function renderPhotos({photos,build,title,label}){
    for(const {url,month} of photos || []){
        const body = build(title);
        body.parentElement.classList.add('episode-photo');
        const image = el('img','');
        image.src = url;
        image.alt = label(month);
        body.append(image);
        if(month) body.append(el('span','',image.alt));
    }
}
// What was planned a month ago, next to what became of it.
function renderPlan({stats,data,locale,t,build}){
    const month = shiftMonth(stats.period,-1), {history = {}} = data;
    // December used to leave its lesson in the year.
    const lesson = history[month]?.lesson || month.endsWith('-12') && history[month.slice(0,4)]?.lesson, rows = stats.goal.rows;
    if(!lesson && !rows.length) return;
    const name = new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'}).format(new Date(month+'-01'));
    const body = build(t('Le plan du mois dernier'));
    body.classList.add('episode-next');
    if(lesson) body.append(word(t('Ce que je voulais changer')+' · '+name,lesson));
    if(!rows.length) return;
    const list = el('ol','');
    for(const row of rows){
        const known = typeof row.success==='boolean';
        const line = el('li',known ? row.success ? 'is-worked' : 'is-failed' : '');
        const title = el('bdi','',row.title);
        if(known) line.append(icon(row.success ? 'check' : 'cross'));
        line.append(title);
        if(row.percent!=null) line.append(el('strong','',row.percent+'%'));
        if(known) line.append(el('span','sr-only',t(row.success ? 'Réussi' : 'Raté')));
        list.append(line);
    }
    const plan = el('div','episode-plan');
    plan.append(el('span','',t('Objectifs du mois')),list);
    body.append(plan);
}

export function renderMonth({stats,data,locale,t,period,finale,build,statistics,notes}){
    const [month,year] = [capital(period.replace(/\s*(de\s*)?\d{4}\s*$/u,''),locale),period.match(/\d{4}/u)?.[0]];
    const alone = !month || month===period;
    cover(build,t('Épisode')+' '+Number(stats.period.slice(5))+(finale ? ' · '+t('Le mois, puis l’année') : ''),
        alone ? period : month,alone ? '' : year,
        stats.points.map(point=>({height:barHeight(point),strong:point.planned && point.done===point.planned})));

    const {words,figures} = episodeMetrics(stats,data,locale,t);
    renderWords(build,t('Comment je vais'),words);
    renderPlan({stats,data,locale,t,build});
    // In December the habits are told once, with the year.
    statistics(finale ? ['overview'] : ['overview','details']);
    figurePage(build,t('Le mois en chiffres'),figures,item=>{
        if(!item.previous) return null;
        const versus = el('div','episode-versus');
        (item.levels || []).forEach(level=>{
            const track = el('i','');
            track.style.setProperty('--level',level+'%');
            versus.append(track);
        });
        versus.append(el('span','',item.previous));
        return versus;
    });
    notes(false);
    renderPhotos({photos:data.photos,build,title:t('Le mois en photos'),label:()=>t('Photo')+' · '+period});
    renderBack({data,t,build});
    notes(true);
}

export function renderYear({stats,data = {},history,moments,locale,t,finale,build,statistics}){
    const year = stats.period, best = Math.max(...stats.points.map(point=>point.percent || 0));
    const lastDay = new Date(Date.UTC(+stats.end.slice(0,4),+stats.end.slice(5,7),0)).toISOString().slice(0,10);
    const running = stats.current && stats.end!==lastDay ? stats.end.slice(0,7) : '';
    cover(build,t(finale ? 'Et maintenant, l’année' : 'Bilan annuel'),year,'',
        stats.points.map(point=>({height:barHeight(point),strong:best>0 && point.percent===best})))
        .parentElement.classList.add('is-year');
    const name = new Intl.DateTimeFormat(locale,{month:'long',timeZone:'UTC'});
    const monthName = month=>capital(name.format(new Date(month+'-01')),locale);
    const moods = Object.keys(history).filter(month=>month.length===7 && month.startsWith(year) && history[month].mood).sort();
    if(moods.length>1){
        const body = build(t('L’année en mots'));
        body.classList.add('episode-moods');
        for(const month of moods) body.append(word(monthName(month),history[month].mood));
    }
    statistics(['overview','details']);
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
    for(const months of moments){
        const body = build(t('Les moments de l’année'));
        body.classList.add('episode-moments');
        body.classList.toggle('is-single',months.length<2);
        for(const [month,texts] of months){
            const item = el('div','');
            item.append(el('span','',monthName(month)));
            for(const text of texts){ const line = el('p','',text); line.dir = 'auto'; item.append(line); }
            body.append(item);
        }
    }
    renderPhotos({photos:data.yearPhotos,build,title:t('L’année en photos'),label:monthName});
    // Once the year closes its goals are told in the look back, ticked or not.
    if(!yearCloses(stats)) statistics(['goals']);
}

export function renderNext({data,t,build}){
    const body = build(t('Le mois prochain'));
    if(!data.lesson && !data.goals.length){
        body.append(el('p','episode-prompt',t('Que vais-je faire différemment le mois prochain ?')));
        return;
    }
    body.classList.add('episode-next');
    if(data.lesson) body.append(word(t('Ce que je change'),data.lesson));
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
