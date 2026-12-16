import { goalsByMonth } from './monthly-goals.mjs';

function node(tag, label, className){
    const element = document.createElement(tag);
    if(label) element.textContent = label;
    if(className) element.className = className;
    return element;
}

export function createGoalUI({ dialog, translate:t, todayMonth, monthLabel, readPlans, savePlan, createId }){
    const prompted = new Set();
    function outside(event){
        const box = dialog.getBoundingClientRect();
        return event.target === dialog && (event.clientX < box.left || event.clientX > box.right
            || event.clientY < box.top || event.clientY > box.bottom);
    }
    let startedOutside = false;
    dialog.addEventListener('pointerdown', event => { startedOutside = outside(event); });
    dialog.addEventListener('click', event => {
        if(startedOutside && outside(event)) dialog.close();
        startedOutside = false;
    });
    const plans = () => readPlans() || {};
    const overview = () => goalsByMonth(plans(), todayMonth());
    const open = (title, month, body, save = null) => {
        const heading = node('h2', title);
        heading.id = 'goalDialogTitle';
        const header = node('header', null, 'goal-dialog-header');
        header.append(heading);
        if(month) header.append(node('p', monthLabel(month), 'frost-muted'));
        const form = node('form', null, 'goal-form');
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
                    if(await save()) dialog.close();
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
        if(!dialog.open) dialog.showModal();
        (form.querySelector('textarea, select') || close).focus();
    };

    function setup(month = todayMonth()){
        const plan = plans()[month];
        const input = node('textarea', null, 'goal-input');
        input.rows = 5;
        input.value = plan?.entries.map(entry => entry.title).join('\n') || '';
        const label = node('label', t('Un objectif par ligne.'), 'goal-input-label');
        label.append(input);
        open(t('Objectifs du mois'), month, label, () => {
            const existing = new Map((plan?.entries || []).map(goal => [goal.title, goal]));
            const titles = [...new Set(input.value.split(/\r?\n/).map(line => line.trim().slice(0,200)).filter(Boolean))].slice(0,60);
            return savePlan(month, {
                ...plans()[month], configured:true,
                entries:titles.map(title => existing.get(title) || {id:createId(),title}),
                review:plans()[month]?.review || {}
            },plan);
        });
    }

    function review(month){
        const plan = plans()[month];
        const goals = overview().periods.get(month) || [];
        const list = node('div', null, 'goal-review-list');
        const controls = [];
        for(const goal of goals){
            const field = node('fieldset', null, 'goal-review');
            field.append(node('legend', goal.title));
            const result = node('select', null, 'goal-select');
            result.required = true;
            result.setAttribute('aria-label', goal.title);
            for(const [value,name] of [['','À revoir'],['yes','Réussi'],['no','Raté']]){
                const option = node('option', t(name));
                option.value = value;
                result.append(option);
            }
            result.value = goal.success === null ? '' : goal.success ? 'yes' : 'no';
            const carry = node('input');
            carry.type = 'checkbox';
            carry.checked = goal.carry;
            const label = node('label', null, 'goal-carry');
            label.append(carry, t('Poursuivre le mois suivant'));
            field.append(result,label);
            list.append(field);
            controls.push({goal,result,carry});
        }
        if(!goals.length) list.append(node('p', t('Aucun objectif'), 'frost-muted'));
        open(t('Bilan des objectifs'), month, list, controls.length ? () => savePlan(month, {
            configured:plan?.configured === true,
            entries:plan?.entries || [],
            review:Object.fromEntries(controls.map(({goal,result,carry}) => [goal.id,{success:result.value === 'yes',carry:carry.checked}]))
        },plan) : null);
    }

    function panel(month, { allowAction = true } = {}){
        const list = node('section', null, 'goal-panel frost-surface');
        const header = node('div', null, 'goal-panel-header');
        header.append(node('h3', t('Objectifs du mois')));
        const current = todayMonth();
        if(allowAction && month <= current){
            const button = node('button', t(month < current ? 'Bilan des objectifs' : 'Objectifs du mois'), 'app-button app-button--compact');
            button.type = 'button';
            button.classList.add('no-export');
            if(month === current) button.textContent = t('Modifier');
            button.onclick = () => month < current ? review(month) : setup(month);
            header.append(button);
        }
        list.append(header);
        const goals = overview().periods.get(month) || [];
        if(!goals.length) list.append(node('p', t('Aucun objectif'), 'frost-muted'));
        else{
            const items = node('ul', null, 'goal-items');
            for(const goal of goals){
                const item = node('li');
                item.append(node('span',goal.title), node('span',t(goal.success === null ? (month === current ? 'À faire' : 'À revoir') : goal.success ? 'Réussi' : 'Raté'),
                    `goal-status ${goal.success === null ? '' : goal.success ? 'goal-success' : 'goal-missed'}`));
                items.append(item);
            }
            list.append(items);
        }
        return list;
    }

    return {
        panel,
        overview,
        achievements(){
            const list = node('ul',null,'goal-items');
            for(const {title,month} of overview().achievements){
                const item = node('li');
                item.append(node('span',title),node('span',monthLabel(month),'goal-status goal-success'));
                list.append(item);
            }
            const body = node('div');
            body.append(node('p',t('Trois mois consécutifs réussis'),'frost-muted'),list);
            if(!list.children.length) body.append(node('p',t('Aucune réussite pour le moment.')));
            open(t('Réussites'), null, body);
        },
        start(){
            const month = todayMonth();
            const previous = [...overview().periods].find(([key,goals]) => key < month && goals.some(goal => goal.success === null));
            if(previous) review(previous[0]);
            else setup(month);
        },
        maybePrompt(){
            if(dialog.open || document.querySelector('[aria-modal="true"].flex')) return;
            const month = todayMonth();
            const previous = [...overview().periods].find(([key,goals]) => key < month && !prompted.has(key) && goals.some(goal => goal.success === null));
            if(previous){ prompted.add(previous[0]); review(previous[0]); }
            else if(!plans()[month]?.configured && !prompted.has(month)){ prompted.add(month); setup(month); }
        },
        reset(){ prompted.clear(); if(dialog.open) dialog.close(); }
    };
}
