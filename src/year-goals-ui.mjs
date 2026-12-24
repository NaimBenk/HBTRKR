import { icon } from './icons.mjs';
import { renderActions } from './selection.mjs';
import { animateOrder, enter } from './motion.mjs';
import { yearRows, yearCount, addGoals, indentGoal, outdentGoal, stepGoal, dropGoal, removeGoal } from './year-goals.mjs';

function el(tag,css,text){
    const node = document.createElement(tag);
    if(css) node.className = css;
    if(text!==undefined) node.textContent = text;
    return node;
}
function roundButton(name,label,run,css='note-action'){
    const node = el('button',css);
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label',label);
    node.append(icon(name));
    node.onclick = run;
    return node;
}

// The menu dialog and both recaps mount the same checklist. A write updates
// every mounted copy in place, so focus and scroll survive.
export function createYearGoalsUI({dialog,t,read,write,currentYear,createId}){
    const mounted = new Set();
    const drafts = new Map();

    function panel(year,title,heading='h3'){
        const box = el('section','year-checklist');
        const head = el('header');
        const name = el(heading,'',title);
        const count = el('bdi');
        const bar = el('span','year-progress');
        bar.setAttribute('role','progressbar');
        bar.setAttribute('aria-label',title);
        head.append(name,count);
        const list = el('ol','year-goals');
        const empty = el('p','frost-muted',t('Aucun objectif pour cette année.'));
        const tools = el('div','selection-tools glass-toolbar no-export');
        tools.setAttribute('role','group');
        tools.hidden = true;
        const form = el('form','no-export');
        const input = el('textarea','app-input');
        input.rows = 1;
        input.placeholder = t('Ajouter un objectif');
        input.setAttribute('aria-label',input.placeholder);
        input.enterKeyHint = 'done';
        input.dir = 'auto';
        input.value = drafts.get(year) || '';
        const add = roundButton('add',input.placeholder,null,'app-button app-button--primary');
        add.type = 'submit';
        form.append(input,add);
        const hint = el('p','tutorial-hint frost-muted no-export',t('Glisse la poignée vers la droite pour ranger un objectif dans un groupe. Celui du dessus devient un titre, sans case à cocher. Tu peux aussi commencer une ligne par « - ».'));
        box.append(head,bar,list,empty,tools,form,hint);
        let selected = null, editing = null, press = null;

        const rows = () => yearRows(read(),year);
        async function commit(patch,focus){
            if(!patch || !Object.keys(patch).length) return false;
            if(!await write(patch)) return false;
            refresh(true);
            focus?.();
            return true;
        }
        const rowOf = key => [...list.children].find(row=>row.dataset.id===key);
        function select(key){
            selected = selected===key ? null : key;
            paintSelection();
        }
        function paintSelection(){
            const goals = read();
            if(selected && !goals[selected]) selected = null;
            for(const row of list.children){
                const active = row.dataset.id===selected;
                row.classList.toggle('is-selected',active);
                row.querySelector('.year-grip')?.setAttribute('aria-pressed',String(active));
            }
            tools.hidden = !selected;
            box.classList.toggle('is-selecting',!!selected);
            if(!selected) return tools.replaceChildren();
            const key = selected;
            const act = change => ()=>commit(change(read(),key));
            const step = direction => goals_=>stepGoal(goals_,key,direction);
            renderActions(tools,t,[
                ['edit','Modifier l’objectif',()=>edit(key)],
                ['up','Monter',()=>commit(step('up')(read())),!step('up')(goals)],
                ['down','Descendre',()=>commit(step('down')(read())),!step('down')(goals)],
                ['indent','Mettre dans le groupe',act(indentGoal),!indentGoal(goals,key)],
                ['outdent','Sortir du groupe',act(outdentGoal),!outdentGoal(goals,key)],
                ['trash','Supprimer',()=>remove(key)]
            ]);
        }
        async function remove(key){
            const keys = rows().map(row=>row.key);
            const next = keys[keys.indexOf(key)+1] || keys[keys.indexOf(key)-1];
            if(selected===key) selected = null;
            await commit(removeGoal(read(),key),()=>(rowOf(next)?.querySelector('.year-grip') || input).focus({preventScroll:true}));
        }
        function edit(key){
            editing = key;
            refresh();
            const field = rowOf(key)?.querySelector('.year-edit');
            field?.focus({preventScroll:true});
            field?.select();
        }
        function editor({key,goal}){
            const field = el('input','app-input year-edit');
            field.value = goal.text;
            field.maxLength = 200;
            field.dir = 'auto';
            field.enterKeyHint = 'done';
            field.setAttribute('aria-label',t('Modifier l’objectif'));
            let closed = false;
            async function finish(save){
                if(closed) return;
                closed = true;
                editing = null;
                const text = field.value.trim().replace(/\s+/g,' ');
                const focus = ()=>rowOf(key)?.querySelector('.year-grip')?.focus({preventScroll:true});
                if(save && !text) return remove(key);
                if(save && text!==goal.text && await commit({[key]:{...read()[key],text}},focus)) return;
                refresh();
                focus();
            }
            field.onkeydown = event=>{
                if(event.isComposing) return;
                if(event.key==='Enter' || event.key==='Escape'){
                    event.preventDefault();
                    event.stopPropagation();
                    finish(event.key==='Enter');
                }
            };
            field.onblur = ()=>finish(true);
            return field;
        }

        // Drag from the grip only: vertical scrolling stays free on the rows.
        function clearMarkers(){
            for(const row of list.children) row.classList.remove('drop-before','drop-after','drop-indent');
        }
        function locate(event){
            clearMarkers();
            press.patch = null;
            const own = new Set([press.key,...rows().filter(row=>row.parent===press.key).map(row=>row.key)]);
            const targets = [...list.children].filter(row=>!own.has(row.dataset.id));
            if(!targets.length) return;
            const rtl = document.documentElement.dir==='rtl' ? -1 : 1;
            const shift = (event.clientX-press.x)*rtl;
            let target = targets.find(row=>row.getBoundingClientRect().bottom>event.clientY) || targets.at(-1);
            const rect = target.getBoundingClientRect();
            let before = event.clientY<rect.top+rect.height/2;
            const indent = shift>=24, outdent = shift<=-24;
            if((indent || before) && before && targets.indexOf(target)>0){
                target = targets[targets.indexOf(target)-1];
                before = false;
            }
            let anchor = target.dataset.id;
            const goals = read();
            const root = rows().find(row=>row.key===anchor);
            if(outdent && root?.parent) anchor = root.parent;
            // The first slot of a group belongs to that group, not below it.
            const inside = indent || (!before && !outdent && root?.group);
            if(root?.group && inside){
                const first = rows().find(row=>row.parent===anchor && row.key!==press.key);
                press.patch = first ? dropGoal(goals,press.key,first.key,{before:true}) : dropGoal(goals,press.key,anchor,{indent:true});
            } else press.patch = dropGoal(goals,press.key,anchor,{before,indent});
            if(!press.patch) return;
            target.classList.add(before ? 'drop-before' : 'drop-after');
            target.classList.toggle('drop-indent',!!press.patch[press.key]?.parent);
        }
        function grip(row,item){
            const handle = roundButton('grip',t('Déplacer ou modifier')+' · '+item.goal.text,null,'note-action year-grip no-export');
            handle.setAttribute('aria-pressed','false');
            handle.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown Alt+ArrowRight Alt+ArrowLeft');
            handle.onpointerdown = event=>{
                if(!event.isPrimary || event.button!==0) return;
                press = {key:item.key,id:event.pointerId,x:event.clientX,y:event.clientY,active:false};
                handle.setPointerCapture(event.pointerId);
            };
            handle.onpointermove = event=>{
                if(press?.id!==event.pointerId) return;
                if(!press.active && Math.hypot(event.clientX-press.x,event.clientY-press.y)<7) return;
                press.active = true;
                row.classList.add('is-dragging');
                locate(event);
            };
            const finish = accept => event=>{
                if(press?.id!==event.pointerId) return;
                const {active,patch} = press;
                press = null;
                clearMarkers();
                row.classList.remove('is-dragging');
                if(accept && active && patch) commit(patch);
                handle.dataset.dragged = active ? '1' : '';
            };
            handle.onpointerup = finish(true);
            handle.onpointercancel = finish(false);
            handle.onclick = event=>{
                const dragged = handle.dataset.dragged && event.detail;
                handle.dataset.dragged = '';
                if(!dragged) select(item.key);
            };
            handle.onkeydown = event=>{
                const rtl = document.documentElement.dir==='rtl';
                const change = {ArrowUp:goals=>stepGoal(goals,item.key,'up'),ArrowDown:goals=>stepGoal(goals,item.key,'down'),
                    [rtl ? 'ArrowLeft' : 'ArrowRight']:goals=>indentGoal(goals,item.key),
                    [rtl ? 'ArrowRight' : 'ArrowLeft']:goals=>outdentGoal(goals,item.key)}[event.key];
                if(event.key==='Delete'){ event.preventDefault(); remove(item.key); }
                if(!event.altKey || !change) return;
                event.preventDefault();
                commit(change(read()),()=>rowOf(item.key)?.querySelector('.year-grip')?.focus({preventScroll:true}));
            };
            return handle;
        }
        function rowFor(item,all){
            const row = el('li');
            row.dataset.id = item.key;
            row.classList.toggle('is-child',!!item.parent);
            row.classList.toggle('is-group',item.group);
            if(editing===item.key){
                row.append(editor(item));
                return row;
            }
            if(item.group){
                const label = el('strong','',item.goal.text);
                label.dir = 'auto';
                const {done,total} = yearCount(all,item.key);
                row.append(label,el('bdi','',done+' / '+total));
            } else {
                const label = el('label');
                const check = el('input');
                check.type = 'checkbox';
                check.checked = item.goal.done;
                check.onchange = async ()=>{
                    if(!await commit({[item.key]:{...read()[item.key],done:check.checked}})) check.checked = item.goal.done;
                };
                const text = el('span','',item.goal.text);
                text.dir = 'auto';
                label.append(check,text);
                row.append(label);
            }
            row.append(grip(row,item));
            return row;
        }
        let shown;
        function refresh(animate=false){
            const all = rows();
            const state = JSON.stringify([all,editing]);
            const {done,total} = yearCount(all);
            count.textContent = done+' / '+total;
            count.hidden = bar.hidden = !total;
            bar.style.setProperty('--level',total ? done/total : 0);
            bar.setAttribute('aria-valuemax',total);
            bar.setAttribute('aria-valuenow',done);
            empty.hidden = !!all.length;
            hint.hidden = !all.length;
            if(state!==shown && !press?.active){
                shown = state;
                // Keep the focused control when a row is rebuilt under it.
                const active = list.contains(document.activeElement) ? document.activeElement : null;
                const key = active?.closest('li')?.dataset.id, type = active?.type;
                const update = ()=>list.replaceChildren(...all.map(item=>rowFor(item,all)));
                if(animate) animateOrder(list,update);
                else update();
                if(key) rowOf(key)?.querySelector(type==='checkbox' ? 'input[type=checkbox]' : '.year-grip')?.focus({preventScroll:true});
            }
            paintSelection();
        }
        function grow(){
            input.style.height = 'auto';
            if(input.scrollHeight) input.style.height = Math.min(input.scrollHeight+2,160)+'px';
        }
        input.oninput = ()=>{ drafts.set(year,input.value); grow(); };
        input.onkeydown = event=>{
            if(event.key!=='Enter' || event.shiftKey || event.isComposing) return;
            event.preventDefault();
            form.requestSubmit();
        };
        form.onsubmit = async event=>{
            event.preventDefault();
            const patch = addGoals(read(),year,input.value,createId);
            if(!await commit(patch)) return;
            input.value = '';
            drafts.delete(year);
            grow();
            input.focus({preventScroll:true});
            form.scrollIntoView({block:'nearest'});
        };
        box.addEventListener('keydown',event=>{
            if(event.key!=='Escape' || !selected) return;
            event.preventDefault();
            event.stopPropagation();
            const key = selected;
            select(key);
            rowOf(key)?.querySelector('.year-grip')?.focus({preventScroll:true});
        });
        refresh();
        mounted.add({box,refresh});
        return box;
    }

    function refresh(){
        for(const entry of mounted){
            if(entry.box.isConnected) entry.refresh();
            else mounted.delete(entry);
        }
    }

    function start(year = currentYear()){
        const form = el('div','goal-form');
        const header = el('header','goal-dialog-header');
        const title = el('h2','',t('Objectifs de l’année'));
        title.id = 'goalDialogTitle';
        const close = el('button','close-button');
        close.type = 'button';
        close.setAttribute('aria-label',t('Fermer'));
        close.onclick = ()=>dialog.close();
        header.append(title,close);
        const nav = el('div','goal-month-nav');
        const label = el('strong','goal-year',year);
        label.setAttribute('aria-live','polite');
        const body = el('div','year-body');
        function show(next,step=0){
            year = next;
            label.textContent = year;
            previous.disabled = Number(year)<=2000;
            following.disabled = Number(year)>=Number(currentYear())+10;
            body.replaceChildren(panel(year,t('Objectifs atteints')));
            if(step) enter(body,step);
        }
        const previous = roundButton('next',t('Année précédente'),()=>show(String(Number(year)-1),-1));
        const following = roundButton('next',t('Année suivante'),()=>show(String(Number(year)+1),1));
        nav.append(previous,label,following);
        show(year);
        form.append(header,nav,body);
        dialog.returnValue = '';
        dialog.replaceChildren(form);
        if(!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
        close.focus({preventScroll:true});
    }
    return {panel,start,refresh,reset(){ drafts.clear(); mounted.clear(); }};
}
