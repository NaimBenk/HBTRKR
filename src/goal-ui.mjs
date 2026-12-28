import { stylePicker } from './picker.mjs';
import { icon } from './icons.mjs';
import { askConfirm, dismissOutside, openPopup } from './dialog.mjs';
import { shiftMonth, goalsByMonth, nextGoalPrompt, updateGoals, hasHabitPeriod } from './monthly-goals.mjs';

function node(tag, label, className){
    const element = document.createElement(tag);
    if(label) element.textContent = label;
    if(className) element.className = className;
    return element;
}

export function createGoalUI({ dialog, translate:t, today, todayMonth, monthLabel, monthName, readPlans, readHabits, progress, rates = () => new Map(), validations = () => 0, eraseHabit, yearTrophies = () => [], hideYearTrophy, enabled, savePlan, createId }){
    const prompted = new Set();
    dismissOutside(dialog,()=>{
        const form = dialog.querySelector('form');
        const submit = form?.querySelector('[type=submit]');
        if(!submit || form.dataset.edited !== 'true') dialog.close();
        else if(!submit.disabled) form.requestSubmit(submit);
    });
    const plans = () => readPlans() || {};
    const overview = () => goalsByMonth(plans(),todayMonth(),readHabits());
    const goalsFor = month => goalsByMonth(plans(),month,readHabits()).periods.get(month) || [];
    const key = name => name.trim().replace(/\s+/g,' ').toLocaleLowerCase('fr-FR');
    const findHabit = goal => readHabits().find(habit => goal.habitId ? habit.id === goal.habitId : key(habit.name) === key(goal.title));
    const titleFor = goal => findHabit(goal)?.name || goal.title;
    function toggle(month,habit,ensureSelected=false){
        const current = goalsFor(month);
        const existing = current.find(goal => findHabit(goal)?.id === habit.id);
        const selected = current.filter(goal => goal !== existing);
        if(!existing || ensureSelected) selected.push({id:existing?.id || createId(),title:habit.name,habitId:habit.id});
        return updateGoals(plans()[month],current,selected);
    }
    const open = (title, month, body, save = null) => {
        dialog.returnValue = '';
        const heading = node('h2', title);
        heading.id = 'goalDialogTitle';
        const header = node('header', null, 'goal-dialog-header');
        header.append(heading);
        if(month) header.append(node('p', monthLabel(month), 'frost-muted'));
        const form = node('form', null, 'goal-form');
        const changed = event=>{
            if(event.target.type !== 'month') form.dataset.edited = 'true';
        };
        form.oninput = form.onchange = changed;
        const actions = node('div', null, 'goal-actions');
        const close = node('button', null, 'close-button');
        close.type = 'button';
        close.setAttribute('aria-label', t('Fermer'));
        close.onclick = () => dialog.close();
        header.append(close);
        const feedback = node('p',null,'goal-feedback');
        feedback.setAttribute('role','alert');
        if(save){
            const submit = node('button', t('Enregistrer'), 'app-button app-button--primary');
            submit.type = 'submit';
            form.onsubmit = async event => {
                event.preventDefault();
                submit.disabled = true;
                feedback.textContent = '';
                try {
                    const result = await save();
                    if(!form.isConnected) return;
                    if(typeof result === 'string') feedback.textContent = t(result);
                    else if(result) dialog.close('saved');
                    else feedback.textContent = t('Impossible d’enregistrer. Rouvre le formulaire pour réessayer.');
                }
                finally { submit.disabled = false; }
            };
            const later = node('button', t('Plus tard'), 'app-button app-button--ghost');
            later.type = 'button';
            later.onclick = close.onclick;
            actions.append(later,submit);
        }
        form.append(header, body, feedback);
        if(save) form.append(actions);
        dialog.replaceChildren(form);
        openPopup(dialog);
        (form.querySelector('input[type=checkbox],.goal-review .choice-trigger,select:not([hidden])') || close).focus({preventScroll:true});
    };

    const drafts = new Map();
    function setup(month = todayMonth(), fixedMonth = false){
        const plan = plans()[month];
        const current = goalsFor(month);
        const previous = JSON.stringify(current);
        const past = month < todayMonth();
        const draft = drafts.get(month);
        const inMonth = habit => hasHabitPeriod(habit,month);
        const canResume = habit => past ? !inMonth(habit) : habit.deletedAt && habit.deletedAt <= today();
        const choices = node('div',null,'goal-choices');
        const options = [];
        const byHabit = new Map(current.map(item=>[findHabit(item)?.id,item]));
        const archived = node('details',null,'archived-choices');
        archived.append(node('summary',t('Reprendre une habitude')));
        const scores = month <= todayMonth() ? rates(month) : new Map();
        for(const habit of readHabits()){
            const goal = byHabit.get(habit.id);
            const resume = !goal && canResume(habit) && habit.deletedAt && habit.deletedAt <= (past ? month+'-01' : today());
            if(!goal && !inMonth(habit) && !resume) continue;
            const label = node('label',null,'goal-choice');
            const check = node('input');
            check.type = 'checkbox';
            check.name = 'goal-habit';
            check.checked = draft?.snapshot === previous && draft.checks.has(habit.id) ? draft.checks.get(habit.id) : !!goal;
            const name = node('span',habit.name);
            name.dir = 'auto';
            label.append(check,icon('star'),name);
            const score = scores.get(habit.id);
            if(score?.planned) label.append(node('bdi',score.done+' / '+score.planned,'goal-choice-rate'));
            check.addEventListener('change',()=>count());
            if(resume && eraseHabit){
                const row = node('div',null,'goal-archived');
                const erase = node('button',null,'note-action');
                erase.type = 'button';
                erase.title = t('Supprimer définitivement');
                erase.setAttribute('aria-label',erase.title+' · '+habit.name);
                erase.append(icon('trash'));
                erase.onclick = ()=>forget(habit);
                row.append(label,erase);
                archived.append(row);
            } else (resume ? archived : choices).append(label);
            options.push({check,habit,goal,resume});
        }
        async function forget(habit){
            const count = validations(habit);
            const sure = await askConfirm({title:t('Supprimer « {name} » et son historique ?').replace('{name}',habit.name),
                text:(count ? count+' '+t('validations')+'. ' : '')+t('Elle disparaîtra de tes bilans, de tes objectifs et de tes réussites, sur tous tes appareils.'),
                action:t('Supprimer'),cancel:t('Annuler')});
            if(!sure || !await eraseHabit(habit) || !dialog.open) return;
            drafts.delete(month);
            setup(month,fixedMonth);
            const list = dialog.querySelector('.archived-choices');
            if(list) list.open = true;
            (list?.querySelector('summary') || dialog.querySelector('.close-button')).focus({preventScroll:true});
        }
        const body = node('div',null,'goal-setup');
        if(archived.children.length > 1) choices.append(archived);
        const chosen = node('bdi',null,'goal-count');
        const count = ()=>{ chosen.textContent = options.filter(({check})=>check.checked).length || ''; };
        if(options.length){
            const lead = node('p',t('Choisis tes habitudes à mettre en avant.'),'frost-muted');
            lead.append(chosen);
            body.append(lead,choices);
            count();
        }
        const input = node('textarea', null, 'goal-input');
        input.name = 'goal-new';
        input.rows = 2;
        const initialText = current.filter(item=>!item.habitId && !findHabit(item)).map(item=>item.title).join('\n');
        input.value = draft?.text ?? initialText;
        const label = node('label', t('Nouvelles habitudes quotidiennes'), 'goal-input-label');
        input.placeholder = t(past ? 'Une par ligne, uniquement pour ce mois.' : month > todayMonth()
            ? 'Une habitude par ligne, à partir du premier jour du mois.' : 'Une habitude par ligne, à partir d’aujourd’hui.');
        label.append(input);
        // New habits stay folded: most months only need a star or two.
        const fresh = node('details',null,'goal-fresh');
        const summary = node('summary',t('Nouvelles habitudes quotidiennes'));
        summary.prepend(icon('add'));
        label.firstChild.remove();
        input.setAttribute('aria-label',t('Nouvelles habitudes quotidiennes'));
        fresh.open = !options.length || !!input.value;
        fresh.ontoggle = ()=>{ if(fresh.open && dialog.open) input.focus({preventScroll:true}); };
        fresh.append(summary,label);
        body.append(fresh);
        function navigate(target){
            if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(target) || target > todayMonth() || target < '1900-01' || target === month) return;
            if(input.value !== initialText || options.some(({check,goal})=>check.checked !== !!goal)){
                drafts.set(month,{text:input.value,snapshot:previous,checks:new Map(options.map(({habit,check})=>[habit.id,check.checked]))});
            } else drafts.delete(month);
            setup(target);
        }
        const nav = node('div',null,'goal-month-nav');
        const picker = node('input');
        picker.type = 'month';
        picker.name = 'goal-month';
        picker.value = month;
        picker.min = '1900-01';
        picker.max = todayMonth();
        picker.setAttribute('aria-label',t('Mois des objectifs'));
        picker.onchange = () => { const target = picker.value; picker.value = month; navigate(target); };
        function arrow(step){
            const button = node('button',null,'note-action');
            button.type = 'button';
            button.append(icon('next'));
            button.setAttribute('aria-label',t(step < 0 ? 'Mois précédent' : 'Mois suivant'));
            button.disabled = step < 0 ? month <= picker.min : !past;
            button.onclick = () => navigate(shiftMonth(month,step));
            return button;
        }
        nav.append(arrow(-1),picker,arrow(1));
        if(!fixedMonth){
            stylePicker(picker,t('Mois des objectifs'),{t,label:monthLabel,month:monthName});
            body.prepend(nav);
        }
        if(!fixedMonth && past && current.length){
            const reviewButton = node('button',t('Bilan des objectifs'),'app-button app-button--compact');
            reviewButton.type = 'button';
            reviewButton.onclick = ()=>review(month);
            body.append(reviewButton);
        }
        open(t('Objectifs du mois'), fixedMonth ? month : null, body, async () => {
            if(JSON.stringify(goalsFor(month)) !== previous) return 'Les objectifs ont changé sur un autre appareil. Rouvre le formulaire.';
            const selected = current.filter(item => item.habitId && !findHabit(item));
            const additions = [];
            const add = (id,name,known) => additions.push({id,name,frequency:'daily',
                startDate:month===todayMonth() ? today() : month+'-01',...(past ? {deletedAt:shiftMonth(month,1)+'-01'} : {}),
                ...(known ? {resumeAt:known.deletedAt ?? null} : {})});
            for(const {check,habit,goal,resume} of options){
                if(!check.checked) continue;
                if(!readHabits().some(item => item.id === habit.id && item.name === habit.name && item.deletedAt === habit.deletedAt)) return false;
                selected.push({id:goal?.id || createId(),title:habit.name,habitId:habit.id});
                if(resume) add(habit.id,habit.name,habit);
            }
            const names = new Set(selected.map(item => key(item.title)));
            for(const line of input.value.split(/\r?\n/)){
                const title = line.trim().replace(/\s+/g,' ');
                if(!title) continue;
                if(title.length > 200) return 'Limite chaque nom à 200 caractères.';
                const known = readHabits().find(habit => key(habit.name) === key(title));
                // Typing the archived name explicitly also resumes a goal that
                // is already starred. Saving unrelated goals never restarts it.
                if(known && canResume(known) && !additions.some(item=>item.id === known.id)){
                    add(known.id,known.name,known);
                }
                if(names.has(key(title))) continue;
                const habitId = known?.id || createId();
                if(!known) add(habitId,title);
                const goal = current.find(item => key(item.title) === key(title));
                selected.push({id:goal?.id || createId(),title:known?.name || title,habitId});
                names.add(key(title));
            }
            const saved = await savePlan(month,updateGoals(plan,current,selected),plan,additions);
            if(saved){
                drafts.delete(month);
                if(drafts.size) setup(drafts.keys().next().value);
            }
            return saved;
        });
        if(draft) dialog.querySelector('form').dataset.edited = 'true';
        (choices.querySelector(':scope > label input') || nav.querySelector('.choice-trigger,button:enabled'))?.focus({preventScroll:true});
        dialog.scrollTop = 0;
    }

    function rateLabel(row){
        return node('bdi',row.done+' / '+row.planned+' · '+row.percent+'%','goal-rate');
    }

    function review(month){
        const plan = plans()[month];
        const goals = overview().periods.get(month) || [];
        const snapshot = JSON.stringify(goals);
        const list = node('div', null, 'goal-review-list');
        const scores = progress(month);
        const controls = [];
        for(const goal of goals){
            const field = node('fieldset', null, 'goal-review');
            field.append(node('legend', titleFor(goal)));
            const score = scores.find(row=>row.id === goal.id);
            if(score?.planned) field.append(rateLabel(score));
            const result = node('select', null, 'goal-select');
            result.name = 'goal-result';
            result.required = true;
            result.setAttribute('aria-label', titleFor(goal));
            for(const [value,name] of [['','À revoir'],['yes','Réussi'],['no','Raté']]){
                const option = node('option', t(name));
                option.value = value;
                result.append(option);
            }
            result.value = goal.success === null ? '' : goal.success ? 'yes' : 'no';
            const carry = node('input');
            carry.type = 'checkbox';
            carry.name = 'goal-carry';
            carry.checked = goal.carry;
            const label = node('label', null, 'goal-carry');
            label.append(carry, t('Poursuivre le mois suivant'));
            field.append(result,label);
            stylePicker(result,titleFor(goal));
            list.append(field);
            controls.push({goal,result,carry});
        }
        if(!goals.length) list.append(node('p', t('Aucun objectif'), 'frost-muted'));
        open(t('Bilan des objectifs'), month, list, controls.length ? () => {
            const missing = controls.find(({result})=>!result.value);
            if(missing){
                (missing.result.nextElementSibling || missing.result).focus();
                return 'Évalue chaque objectif avant d’enregistrer.';
            }
            if(JSON.stringify(goalsFor(month)) !== snapshot) return 'Les objectifs ont changé sur un autre appareil. Rouvre le formulaire.';
            return savePlan(month, {
                ...plan, configured:plan?.configured === true,
                entries:plan?.entries || [],
                review:Object.fromEntries(controls.map(({goal,result,carry})=>[goal.id,{success:result.value === 'yes',carry:carry.checked}]))
            },plan);
        } : null);
    }

    function panel(month, rows){
        const list = node('section', null, 'goal-panel frost-surface');
        const header = node('div', null, 'goal-panel-header');
        header.append(node('h3', t('Objectifs du mois')));
        const current = todayMonth();
        const goals = overview().periods.get(month) || [];
        if(enabled() && (month === current || (month < current && goals.length))){
            const button = node('button', t(month < current ? 'Bilan des objectifs' : 'Objectifs du mois'), 'app-button app-button--compact');
            button.type = 'button';
            button.classList.add('no-export');
            if(month === current) button.textContent = t('Modifier');
            button.onclick = () => month < current ? review(month) : setup(month);
            header.append(button);
        }
        list.append(header);
        if(!goals.length) list.append(node('p', t('Aucun objectif'), 'frost-muted'));
        else{
            const items = node('ul', null, 'goal-items');
            for(const goal of goals){
                const item = node('li');
                const score = rows.find(row=>row.id === goal.id);
                item.append(node('span',titleFor(goal)));
                if(score?.planned) item.append(rateLabel(score));
                if(goal.success !== null || !score?.planned) item.append(node('span',t(goal.success === null ? (month === current ? 'À faire' : 'À revoir') : goal.success ? 'Réussi' : 'Raté'),
                    `goal-status ${goal.success === null ? '' : goal.success ? 'goal-success' : 'goal-missed'}`));
                items.append(item);
            }
            list.append(items);
        }
        return list;
    }

    function prompt(manual){
        const next = nextGoalPrompt(plans(),todayMonth(),prompted,{manual,habits:readHabits()});
        if(!next) return;
        prompted.add(next.kind+'/'+next.month);
        if(next.kind === 'review') review(next.month);
        else setup(next.month);
    }

    return {
        panel, overview, toggle,
        titles(month){ return goalsFor(month).map(titleFor); },
        editForEpisode(month,onClose){
            drafts.clear();
            dialog.addEventListener('close',onClose,{once:true});
            setup(month,true);
        },
        featured(month){
            return new Set(goalsFor(month).map(goal=>findHabit(goal)?.id).filter(Boolean));
        },
        achievements(){
            const body = node('div',null,'trophies');
            let folded = true;
            // Taking one down only touches this wall: the goal keeps its own page.
            async function setHidden(trophy,hidden){
                if(trophy.year) return hideYearTrophy(trophy.id,hidden);
                const plan = plans()[trophy.month];
                const ids = (plan?.hidden || []).filter(id=>id !== trophy.id);
                if(hidden) ids.push(trophy.id);
                const {hidden:_,...rest} = plan;
                return savePlan(trophy.month,ids.length ? {...rest,hidden:ids} : rest,plan);
            }
            function rows(trophies){
                const list = node('ul',null,'goal-items trophy-list');
                for(const trophy of trophies){
                    const item = node('li');
                    item.dataset.id = trophy.id;
                    const medal = node('span',null,'trophy-mark');
                    medal.append(icon(trophy.year ? 'summit' : 'trophy'));
                    const button = node('button',null,'note-action');
                    button.type = 'button';
                    const label = t(trophy.hidden ? 'Remettre dans les réussites' : 'Retirer des réussites');
                    button.title = label;
                    button.setAttribute('aria-label',label+' · '+trophy.title);
                    button.append(icon(trophy.hidden ? 'add' : 'cross'));
                    button.onclick = async ()=>{
                        button.disabled = true;
                        const near = (item.nextElementSibling || item.previousElementSibling)?.dataset.id;
                        if(await setHidden(trophy,!trophy.hidden) === false){ button.disabled = false; return; }
                        paint();
                        ([...body.querySelectorAll('li')].find(row=>row.dataset.id === near)?.querySelector('button')
                            || dialog.querySelector('.close-button'))?.focus({preventScroll:true});
                    };
                    const name = node('span',trophy.title,'trophy-name');
                    name.dir = 'auto';
                    item.append(medal,name,node('span',trophy.year || monthLabel(trophy.month),'goal-status'),button);
                    list.append(item);
                }
                return list;
            }
            function paint(){
                const all = [...yearTrophies(),...overview().achievements];
                const shown = all.filter(trophy=>!trophy.hidden), hidden = all.filter(trophy=>trophy.hidden);
                body.replaceChildren();
                for(const [title,help,trophies] of [
                    ['Objectifs de l’année','',shown.filter(trophy=>trophy.year)],
                    ['Objectifs du mois','Trois mois consécutifs réussis',shown.filter(trophy=>!trophy.year)]
                ]){
                    if(!trophies.length) continue;
                    const head = node('h3',t(title));
                    head.append(node('bdi',String(trophies.length),'goal-count'));
                    body.append(head);
                    if(help) body.append(node('p',t(help),'frost-muted'));
                    body.append(rows(trophies));
                }
                if(!shown.length) body.append(node('p',t('Aucune réussite pour le moment.'),'frost-muted'));
                if(!hidden.length) return;
                const details = node('details',null,'archived-choices');
                details.open = !folded;
                details.ontoggle = ()=>{ folded = !details.open; };
                details.append(node('summary',t('Retirées')+' · '+hidden.length),rows(hidden));
                body.append(details);
            }
            paint();
            open(t('Réussites'), null, body);
        },
        start(month){
            drafts.clear();
            setup(month && month <= todayMonth() ? month : todayMonth());
        },
        maybePrompt(){
            if(!enabled() || document.querySelector('dialog[open],#navPanel[aria-hidden="false"],[aria-modal="true"].flex')) return;
            prompt(false);
        },
        reset(){ drafts.clear(); prompted.clear(); if(dialog.open) dialog.close(); }
    };
}
