import { orderedNotes } from './notebook.mjs';
import { insights } from './insights.mjs';
import { icon } from './icons.mjs';
import { enter } from './motion.mjs';

function node(tag, className, text){
    const element = document.createElement(tag);
    if(className) element.className = className;
    if(text !== undefined) element.textContent = text;
    return element;
}
const pct = value => value === null ? '—' : value + '%';
const ratio = item => item.planned ? item.done + ' / ' + item.planned : '—';
const fraction = (done,total) => total ? done + ' / ' + total : '—';
const tone = delta => delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : '';

export function renderRecap(host, stats, {t,locale,goalsPanel,yearPanel,record,answer,monthlyNotes = {}}){
    const {annual,task,goal,previous,earlier,points} = stats;
    const format = options => new Intl.DateTimeFormat(locale,{timeZone:'UTC',...options});
    const short = format({month:'short'});
    const period = format(annual ? {year:'numeric'} : {month:'long',year:'numeric'});
    const date = format({day:'numeric',month:'short'});
    const full = format({day:'numeric',month:'short',year:'numeric'});
    const asDate = key => new Date(key.length === 7 ? key + '-01' : key);
    const periodName = item => {
        const label = period.format(asDate(item.start));
        return label[0].toLocaleUpperCase(locale) + label.slice(1);
    };
    const dateRange = item => stats.current ? date.format(asDate(item.start)) + ' – ' + full.format(asDate(item.end)) : periodName(item);
    const delta = value => '\u2066' + (value > 0 ? '+' : '') + value + '\u2069 ' + t('pts');
    const badge = value => node('bdi','recap-delta ' + tone(value),delta(value));

    const slide = node('section','recap-slide');
    slide.dataset.view = 'overview';
    const heading = node('header','recap-heading');
    const brand = node('div','recap-brand');
    const logo = document.querySelector('#appTitle .brand-wordmark');
    if(logo) brand.append(logo.cloneNode(true));
    else brand.textContent = 'HBTRK';
    brand.append(node('span','',t(annual ? 'Bilan annuel' : 'Bilan mensuel')));
    heading.append(brand,node('h3','',dateRange(stats)));
    slide.append(heading);
    host.replaceChildren(slide);
    const tips = insights(stats,t,index=>format({weekday:'long'}).format(new Date(Date.UTC(2026,5,index+1))));
    function tip(items){
        const box = node('aside','recap-tip no-export');
        const head = node('header');
        head.append(icon('tip'),node('strong','',t('Piste de réflexion')));
        const text = node('p');
        text.setAttribute('aria-live','polite');
        const reply = node('button','app-button app-button--compact',t('Y répondre'));
        reply.type = 'button';
        reply.prepend(icon('edit'));
        const counter = node('bdi','');
        const next = node('button','tip-next');
        let index = 0;
        function update(){
            text.textContent = items[index];
            counter.textContent = (index+1)+' / '+items.length;
            next.setAttribute('aria-label',t('Piste suivante')+' · '+counter.textContent);
        }
        update();
        if(items.length > 1){
            next.type = 'button';
            next.title = t('Piste suivante');
            next.append(counter,icon('next'));
            next.onclick = () => {
                index = (index+1)%items.length;
                box.querySelector('form')?.replaceWith(reply);
                update();
                enter(text,1);
            };
            head.append(next);
        }
        box.append(head,text);
        if(!answer || stats.future) return box;
        reply.onclick = () => {
            const form = node('form');
            const input = node('textarea','app-input');
            input.maxLength = 1500;
            input.required = true;
            input.placeholder = t('Quelques mots suffisent. Ta réponse rejoint les notes du mois.');
            input.setAttribute('aria-label',items[index]);
            const row = node('div');
            const cancel = node('button','app-button app-button--ghost app-button--compact',t('Annuler'));
            const save = node('button','app-button app-button--primary app-button--compact',t('Enregistrer'));
            cancel.type = 'button';
            save.type = 'submit';
            cancel.onclick = () => { form.replaceWith(reply); reply.focus({preventScroll:true}); };
            form.onsubmit = async event => {
                event.preventDefault();
                if(!input.value.trim()) return;
                save.disabled = true;
                if(!await answer(items[index],input.value.trim())) save.disabled = false;
            };
            row.append(cancel,save);
            form.append(input,row);
            reply.replaceWith(form);
            input.focus();
            form.scrollIntoView({block:'nearest'});
        };
        box.append(reply);
        return box;
    }
    function emptySection(className,text){
        const section = node('section',className+' no-export');
        section.append(node('p','recap-empty',t(text)));
        host.append(section);
    }
    const notebook = node('section','recap-stories no-export');
    for(const [month, list] of Object.entries(monthlyNotes).sort(([a],[b]) => a.localeCompare(b))){
        if(!month.startsWith(stats.period) || !list.length) continue;
        const group = node('article','recap-detail');
        const heading = node('h3','',format({month:'long',year:'numeric'}).format(asDate(month)));
        const entries = node('ol','story-list');
        const children = new Set(list.filter(note=>note.parentId).map(note=>note.id));
        for(const note of orderedNotes(list)){
            const item = node('li','story-copy',note.text);
            item.dataset.kind = note.kind || 'note';
            item.classList.toggle('is-child',!!note.parentId);
            item.classList.toggle('is-grandchild',children.has(note.parentId));
            if(note.important){
                item.classList.add('is-flagged');
                item.prepend(node('span','sr-only',t('Prioritaire')+' · '));
            }
            item.dir = 'auto';
            entries.append(item);
        }
        group.append(heading,entries);
        notebook.append(group);
    }
    if(!notebook.children.length){
        const empty = node('p','recap-empty');
        empty.append(
            node('span','tutorial-hint',t('Aucune note pour cette période. Ajoute une réflexion depuis le volet Notes du calendrier.')),
            node('span','tutorial-alt',t('Aucune note pour cette période.'))
        );
        notebook.append(empty);
    }
    host.append(notebook);
    // The year stays with the other details; the summary opens on the month itself.
    const checklist = stats.yearGoals && yearPanel?.(stats.period.slice(0,4),stats.yearGoalsTitle);
    if(stats.future){
        slide.append(node('p','recap-empty',t('Cette période n’a pas encore commencé.')));
        slide.append(tip(tips.overview));
        emptySection('recap-rhythm','Cette période n’a pas encore commencé.');
        if(checklist){
            const later = node('div','recap-details');
            later.append(checklist);
            host.append(later);
        } else emptySection('recap-details','Cette période n’a pas encore commencé.');
        return;
    }
    const scores = node('div','recap-scores');
    function score(label,value,caption,container = scores){
        const cell = node('div','recap-score');
        const small = node('small','',caption);
        if(typeof caption === 'string' && /^\d+ \/ /.test(caption)) small.dir = 'ltr';
        cell.append(node('span','',t(label)),node('bdi','recap-value',value),small);
        container.append(cell);
        return cell;
    }
    const main = score('Habitudes réalisées',pct(stats.percent),stats.planned ? '\u2066' + ratio(stats) + '\u2069 ' + t('validations') : t('Aucune habitude planifiée'));
    if(stats.delta !== null) main.querySelector('.recap-value').append(badge(stats.delta));
    score('Jours complets',fraction(stats.perfect,stats.plannedDays),t('Toutes les habitudes'));
    score('Tâches terminées',ratio(task),task.planned ? pct(task.percent) : t('Aucune tâche'));
    if(goal.rows.length){
        // Keep the podcast slide readable. The full list leads the detail tab.
        slide.classList.add('has-goals');
        const spotlight = node('section','recap-goals');
        const lead = node('div','goal-lead');
        const title = node('h4','',t(annual ? 'Objectifs mensuels' : 'Objectifs du mois'));
        title.prepend(icon('star'));
        lead.append(title,node('strong','',pct(goal.activity.percent)),
            node('bdi','',goal.activity.planned ? ratio(goal.activity)+' '+t('validations') : t('À évaluer')));
        spotlight.append(lead);
        const metrics = node('div','goal-progress');
        for(const row of goal.rows.slice(0,3)){
            const line = node('div','goal-line');
            const name = node('bdi','',row.title);
            name.title = row.title;
            const meter = node('div','recap-meter');
            const bar = node('i');
            bar.style.width = (row.percent ?? 0)+'%';
            meter.append(bar);
            line.append(name,node('span','',ratio(row)),node('strong','',pct(row.percent)),meter);
            metrics.append(line);
        }
        spotlight.append(metrics);
        if(goal.rows.length > 3){
            const more = node('button','goal-more','+'+(goal.rows.length-3));
            more.type = 'button';
            more.title = t('Détail');
            more.setAttribute('aria-label',t('Détail')+' · '+title.textContent+' (+'+(goal.rows.length-3)+')');
            spotlight.append(more);
        }
        slide.append(spotlight);
    } else score('Objectifs réussis',ratio(goal),t('Aucun objectif'));
    slide.append(scores);

    const weekday = format({weekday:'short'});
    function drawChart(series,isWeek = false){
        const figure = node('figure','recap-figure');
        const legend = node('figcaption','recap-legend');
        legend.append(node('strong','',t(isWeek ? 'Habitudes par jour de la semaine' : annual ? 'Habitudes par mois' : 'Habitudes par jour')));
        const benchmark = isWeek ? stats : previous;
        if(benchmark.planned) legend.append(node('span','recap-reference',(isWeek ? t('Moyenne') : dateRange(previous)) + ' · ' + pct(benchmark.percent)));
        figure.append(legend);
        const chart = node('div','recap-plot' + (isWeek ? ' is-week' : annual ? ' is-year' : ''));
        const labels = node('div','recap-axis');
        labels.setAttribute('aria-hidden','true');
        labels.append(...['100%','50%','0%'].map(label => node('span','',label)));
        const columns = node('div','recap-columns');
        columns.append(node('span','recap-gridline'));
        const tooltip = node('output','recap-tooltip no-export');
        tooltip.hidden = true;
        const available = [];
        for(const [index,point] of series.entries()){
            const day = index + 1;
            // 1 June 2026 is a Monday. The caption follows the same Monday-first order as the calendar.
            const key = isWeek ? new Date(Date.UTC(2026,5,day)) : asDate(point.key);
            const label = isWeek ? weekday.format(key) : annual ? short.format(key) : String(day);
            const value = point.planned ? pct(point.percent) + ' · ' + ratio(point) :
                !isWeek && point.key > stats.end.slice(0,point.key.length) ? t('À venir') : t('Aucune habitude planifiée');
            const title = (annual || isWeek ? label : date.format(key)) + ' · ' + value;
            const col = node(point.planned ? 'button' : 'span','recap-col');
            col.setAttribute('aria-label',title);
            if(!point.planned){
                col.setAttribute('role','img');
                col.classList.add('is-empty');
            } else {
                const position = available.length;
                available.push(col);
                col.type = 'button';
                col.tabIndex = position ? -1 : 0;
                const reveal = () => {
                    tooltip.textContent = title;
                    tooltip.hidden = false;
                };
                col.onpointerenter = reveal;
                col.onclick = reveal;
                col.onfocus = () => {
                    for(const button of available) button.tabIndex = button === col ? 0 : -1;
                    reveal();
                };
                col.onblur = () => { tooltip.hidden = true; };
                col.onpointerleave = event => { if(event.pointerType !== 'touch') tooltip.hidden = true; };
                col.onkeydown = event => {
                    const step = document.documentElement.dir === 'rtl' ? -1 : 1;
                    const target = {ArrowLeft:position-step,ArrowRight:position+step,Home:0,End:available.length-1}[event.key];
                    if(!Number.isInteger(target)) return;
                    event.preventDefault();
                    available[target]?.focus({preventScroll:true});
                };
            }
            const bar = node('span','recap-bar');
            bar.style.setProperty('--delay',Math.min(14,index)*9+'ms');
            if(point.planned){
                bar.style.height = point.percent + '%';
                if(!point.done) bar.classList.add('is-zero');
                else if(point.done === point.planned) bar.classList.add('is-perfect');
            }
            const tick = node('span','recap-tick',label);
            if(annual && !isWeek) tick.dataset.month = String(day);
            if(!annual && !isWeek && day !== 1 && day % 5 !== 0) tick.classList.add('minor');
            col.append(bar,tick);
            if((annual || isWeek) && point.planned) col.append(node('bdi','recap-point',pct(point.percent)));
            columns.append(col);
        }
        if(benchmark.planned){
            const reference = node('span','recap-baseline');
            reference.style.bottom = benchmark.percent + '%';
            reference.setAttribute('aria-hidden','true');
            columns.append(reference);
        }
        chart.append(labels,columns);
        figure.append(chart,tooltip);
        return figure;
    }
    if(stats.planned) slide.append(drawChart(points));
    else slide.append(node('p','recap-empty',t('Aucune habitude planifiée')));
    const notes = node('div','recap-notes');
    function note(label,title,value,trend = 0){
        const card = node('div','recap-note ' + tone(trend));
        const name = node('strong','',title);
        name.dir = 'auto';
        card.append(node('span','',t(label)),name,node('bdi','',value));
        notes.append(card);
    }
    if(stats.planned){
        const best = stats.rows.reduce((a,b) => a.percent > b.percent || (a.percent === b.percent && a.planned >= b.planned) ? a : b);
        const least = stats.rows.reduce((a,b) => a.planned - a.done >= b.planned - b.done ? a : b);
        const movement = (label,row) => note(label,row.habit.name,delta(row.delta),row.delta);
        if(stats.rise) movement('Plus forte progression',stats.rise);
        else if(stats.fall !== best) note('Meilleur taux',best.habit.name,pct(best.percent));
        if(stats.fall) movement('Plus fort recul',stats.fall);
        else if(least !== (stats.rise || best) && least.planned > least.done)
            note('Le plus de validations manquées',least.habit.name,String(least.planned - least.done),-1);
        note('Meilleure série',t('Jours complets'),String(stats.longest));
    } else if(task.planned){
        note('Tâches',t('Fait'),String(task.done));
        note('Tâches',t('Non fait'),String(task.missed),-1);
    }
    if(notes.children.length) slide.append(notes);
    slide.append(tip(tips.overview));

    if(stats.planned){
        const rhythm = node('section','recap-slide recap-rhythm');
        rhythm.dataset.view = 'regularity';
        const rhythmTitle = heading.cloneNode(true);
        rhythmTitle.querySelector('.recap-brand span').textContent = t('Régularité');
        const metrics = node('div','recap-scores');
        const {recovery,workweek,weekend} = stats;
        const rebound = score('Reprise après un écart',pct(recovery.percent),ratio(recovery),metrics);
        if(recovery.delta !== null) rebound.querySelector('.recap-value').append(badge(recovery.delta));
        score('Du lundi au vendredi',pct(workweek.percent),ratio(workweek),metrics);
        score('Samedi et dimanche',pct(weekend.percent),ratio(weekend),metrics);
        score('Jours actifs',pct(Math.round(100 * stats.active / stats.plannedDays)),fraction(stats.active,stats.plannedDays),metrics);
        const info = node('div','recap-definition');
        info.append(node('strong','',t('Reprise après un écart')),node('p','',
            t('Après une habitude manquée, à quelle fréquence l’as-tu validée dès la prochaine occasion prévue ?')));
        if(previous.recovery.planned) info.append(node('bdi','',dateRange(previous) + ' · ' + pct(previous.recovery.percent)));
        rhythm.append(rhythmTitle,metrics,drawChart(stats.weekdays,true),info);
        rhythm.append(tip(tips.rhythm));
        host.append(rhythm);
    } else emptySection('recap-rhythm','Aucune habitude planifiée');

    const details = node('div','recap-details');
    const section = label => {
        const card = node('section','recap-detail');
        card.append(node('h3','',t(label)));
        details.append(card);
        return card;
    };
    if(stats.rows.length){
        const card = section('Détail des habitudes');
        const comparison = [previous,earlier].filter(item => item?.planned).map(dateRange);
        if(comparison.length) card.append(node('p','recap-explain',t('Comparaison') + ' · ' + comparison.join(' / ')));
        for(const row of stats.rows){
            const item = node('article','recap-habit');
            const header = node('header','recap-row');
            const name = node('h4','',row.habit.name);
            name.dir = 'auto';
            header.append(name,node('bdi','',ratio(row)),node('strong','',pct(row.percent)));
            if(row.delta !== null) header.append(badge(row.delta));
            item.append(header);
            if(annual){
                const months = node('div','recap-months');
                row.months.forEach((month,index) => {
                    const cell = node('div','recap-month');
                    const label = short.format(asDate(points[index].key));
                    const track = node('span','recap-track');
                    const bar = node('i');
                    bar.style.height = (month.percent || 0) + '%';
                    track.append(bar);
                    cell.title = label + ' · ' + ratio(month);
                    cell.append(node('bdi','',pct(month.percent)),track,node('span','',label));
                    months.append(cell);
                });
                item.append(months);
            } else {
                const track = node('div','recap-meter');
                const fill = node('i');
                fill.style.width = row.percent + '%';
                track.append(fill);
                item.append(track);
            }
            const facts = node('div','recap-facts');
            for(const [index,other] of [row.previous,row.earlier].entries()){
                if(other?.planned) facts.append(node('span','',periodName([previous,earlier][index]) + ' · ' + pct(other.percent)));
            }
            facts.append(node('span','',t('Série de validations') + ' · ' + row.best));
            if(!annual){
                const high = record(row.habit);
                if(high !== null) facts.append(node('span','',t('Record mensuel') + ' · ' + pct(high)));
            }
            item.append(facts);
            card.append(item);
        }
        card.append(node('p','recap-explain',t('Seuls les jours planifiés comptent. Les progressions et reculs mis en avant exigent trois occasions par période.')));
    }
    if(task.planned){
        const card = section('Tâches');
        const track = node('div','recap-meter');
        const facts = node('div','recap-facts');
        for(const [key,label] of [['done','Fait'],['missed','Non fait']]){
            const segment = node('i',key);
            segment.style.width = 100 * task[key] / task.planned + '%';
            track.append(segment);
            facts.append(node('span',key,t(label) + ' · ' + task[key]));
        }
        if(task.priority.planned) facts.append(node('span','',t('Prioritaires terminées') + ' · ' + ratio(task.priority)));
        card.append(track,facts,tip(tips.tasks));
    }
    if(!annual && goal.rows.length) details.prepend(goalsPanel(stats.period,goal.rows));
    else if(goal.planned || goal.pending){
        const card = section('Objectifs mensuels');
        details.prepend(card);
        const facts = [];
        if(goal.planned) facts.push(t('Objectifs réussis')+' · '+ratio(goal));
        if(goal.pending) facts.push(goal.pending+' '+t('à évaluer'));
        card.append(node('p','recap-explain',facts.join('  ·  ')));
        const activity = node('ul','goal-items');
        for(const row of goal.rows){
            const li = node('li');
            li.append(node('span','',row.title),node('bdi','goal-rate',ratio(row)+(row.planned ? ' · '+pct(row.percent) : '')));
            activity.append(li);
        }
        card.append(activity);
        if(goal.achievements.length){
            card.append(node('h4','',t('Trois mois consécutifs réussis')));
            const list = node('ul','goal-items');
            for(const item of goal.achievements){
                const li = node('li');
                li.append(node('span','',item.title),node('span','goal-status goal-success',short.format(asDate(item.month))));
                list.append(li);
            }
            card.append(list);
        }
    }
    if(checklist) details.prepend(checklist);
    if(!details.children.length) details.append(node('p','recap-empty',t('Aucune donnée pour cette période.')));
    host.append(details);
}
