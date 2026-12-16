import { parseNotes, orderedNotes, noteDrop, noteStep, withoutNote } from './notebook.mjs';
import { icon } from './icons.mjs';
import { animateOrder, enter } from './motion.mjs';

function el(tag, name, text){
    const node = document.createElement(tag);
    if(name) node.className = name;
    if(text !== undefined) node.textContent = text;
    return node;
}

export function createNotesUI({ read, write, t, label, notify, bindModeToggleSwipe }){
    const dialog = el('dialog','glass note-dialog');
    dialog.setAttribute('aria-labelledby','noteDialogTitle');
    document.body.append(dialog);
    function control(symbol, title, action, visible = false){
        const button = el('button',visible ? 'app-button' : 'note-action');
        button.type = 'button';
        button.setAttribute('aria-label', title);
        button.title = title;
        if(symbol) button.append(icon(symbol));
        if(visible) button.append(el('span','',title));
        button.onclick = action;
        return button;
    }

    function edit(month, original, deleting = false){
        const form = el('form');
        const head = el('div','menu-head input-heading');
        const title = el('h2','',t(deleting ? 'Supprimer cette note ?' : original ? 'Modifier la note' : 'Nouvelle note'));
        title.id = 'noteDialogTitle';
        const copy = el('div');
        copy.append(title,el('p','note-caption',label(month)));
        const close = control(null,t('Fermer'),cancel);
        close.className = 'close-button';
        head.append(icon(deleting ? 'trash' : 'notes'),copy,close);
        const input = el('textarea','app-input');
        input.dir = 'auto';
        input.value = original?.text || '';
        input.placeholder = t('Une anecdote, une idée ou une réflexion…');
        input.setAttribute('aria-label',t('Texte de la note'));
        const format = el('div','mobile-mode-toggle note-format');
        format.setAttribute('role','group');
        format.setAttribute('aria-label',t('Format de la note'));
        format.hidden = true;
        for(const [mode,key] of [['notes','Notes'],['reflection','Réflexion']]){
            const button = el('button','mobile-mode-option',t(key));
            button.type = 'button';
            button.dataset.mode = mode;
            format.append(button);
        }
        const hint = el('p','note-caption');
        function describe(){
            hint.textContent = t(!format.hidden && format.dataset.selectedMode === 'reflection'
                ? 'Un seul bloc, avec les sauts de ligne.'
                : 'Une note par ligne. « . » pour un titre, « - » pour une sous-note.');
        }
        bindModeToggleSwipe(format,describe);
        describe();
        const actions = el('div','note-actions');
        const message = el('p','note-error');
        message.setAttribute('role','alert');
        const save = control(null,t(deleting ? 'Supprimer' : 'Enregistrer'),null,true);
        save.type = 'submit';
        save.classList.add(deleting ? 'note-danger' : 'app-button--primary');
        const dismiss = control(null,t('Annuler'),cancel,true);
        actions.append(dismiss,save);
        const preview = el('p','note-preview',original?.text);
        preview.dir = 'auto';
        form.append(head,deleting ? preview : input);
        if(!original) form.append(format,hint);
        form.append(message,actions);
        let discard = false;
        function cancel(){
            if(!deleting && !discard && input.value !== (original?.text || '')){
                discard = true;
                message.textContent = t('Abandonner les modifications ?');
                dismiss.textContent = t('Abandonner');
                dismiss.classList.add('note-danger');
                dismiss.setAttribute('aria-label',dismiss.textContent);
                dismiss.focus();
                return;
            }
            dialog.close();
        }
        input.oninput = () => {
            if(!original){
                format.hidden = !input.value.includes('\n');
                describe();
            }
            discard = false;
            message.textContent = '';
            dismiss.textContent = t('Annuler');
            dismiss.setAttribute('aria-label',dismiss.textContent);
            dismiss.classList.remove('note-danger');
            save.disabled = !input.value.trim();
        };
        input.onkeydown = event => {
            if(event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)){
                event.preventDefault();
                if(!save.disabled) form.requestSubmit();
            }
        };
        form.onsubmit = async event => {
            event.preventDefault();
            if(save.disabled || (!deleting && !input.value.trim())) return;
            let list = read(month).slice();
            const idx = list.findIndex(entry => entry.id === original?.id);
            if(original && list[idx]?.text !== original.text){
                message.textContent = t('Cette note a changé ailleurs. Copie ton texte avant de rouvrir la note.');
                return;
            }
            let id = original?.id;
            if(deleting) list = withoutNote(list,id);
            else if(original) list[idx] = {...list[idx],text:input.value.trim()};
            else {
                const entries = parseNotes(input.value,!format.hidden && format.dataset.selectedMode === 'reflection');
                id = entries[0].id;
                list.push(...entries);
            }
            save.disabled = true;
            try {
                const ok = await write(month,list,deleting ? (list[idx]?.id ?? list[idx-1]?.id ?? null) : id);
                if(!ok) throw new Error('save-failed');
            } catch(error){
                save.disabled = false;
                message.textContent = error instanceof RangeError ? error.message : t('Enregistrement impossible. Garde une copie du texte et réessaie.');
                return;
            }
            clear();
            dialog.close();
            if(deleting) notify(t('Note supprimée'));
        };
        dialog.replaceChildren(form);
        dialog.oncancel = event => { event.preventDefault(); cancel(); };
        dialog.onclick = event => {
            const rect = dialog.getBoundingClientRect();
            if(event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right ||
                event.clientY < rect.top || event.clientY > rect.bottom)) cancel();
        };
        save.disabled = !deleting && !input.value;
        dialog.showModal();
        (deleting ? dismiss : input).focus();
        enter(form);
    }

    const tools = el('div','note-tools glass-toolbar');
    tools.hidden = true;
    tools.setAttribute('role','group');
    document.querySelector('.mobile-day-mode').append(tools);
    let active = null;
    function clear(){
        active?.reset();
        active = null;
        tools.hidden = true;
        tools.replaceChildren();
    }
    document.addEventListener('pointerdown',event => {
        if(active && !active.list.contains(event.target) && !tools.contains(event.target) && !dialog.open) clear();
    },true);
    document.addEventListener('keydown',event => {
        if(event.key === 'Escape' && active && !dialog.open) clear();
    });

    function panel(month){
        const section = el('section','month-notes');
        section.dataset.month = month;
        section.setAttribute('aria-label',t('Notes du mois')+' · '+label(month));
        const head = el('div','notes-head');
        const title = el('h3','',t('Notes du mois'));
        const count = el('span','notes-count');
        title.prepend(icon('notes'));
        title.append(count);
        const add = control('add',t('Nouvelle note'),()=>edit(month));
        add.classList.add('note-add');
        head.append(title,add);
        const list = el('ol','notes-list');
        const empty = el('p','notes-empty',t('Garde ici les anecdotes et les réflexions à raconter pendant l’émission.'));
        const hint = el('p','mobile-task-gesture-hint',t('Maintenir pour sélectionner')+' · '+t('Glisser à gauche pour marquer, à droite pour supprimer'));
        section.append(head,list,empty,hint);
        const ids = new Set();
        const state = {list,reset:()=>{ ids.clear(); paint(); }};
        const entries = () => orderedNotes(read(month));

        async function save(next,id){
            try {
                if(!await write(month,next,id)) throw new Error();
                clear();
            } catch(error){
                notify(error instanceof RangeError ? error.message : t('Enregistrement impossible. Garde une copie du texte et réessaie.'),'error');
            }
        }
        function flag(note){
            const next = read(month).map(item => {
                if(item.id !== note.id) return item;
                const changed = {...item};
                if(changed.important) delete changed.important;
                else changed.important = true;
                return changed;
            });
            save(next,note.id);
        }
        function paint(){
            const rows = entries();
            for(const row of list.children){
                const selected = ids.has(row.dataset.id);
                row.classList.toggle('is-selected',selected);
                row.querySelector('.note-more').setAttribute('aria-pressed',String(selected));
            }
            if(!ids.size) return;
            const note = rows.find(item => ids.has(item.id));
            const single = ids.size === 1;
            const actions = [];
            function action(name,title,fn,disabled){
                const button = control(name,t(title),fn);
                button.disabled = !!disabled;
                button.dataset.action = name;
                actions.push(button);
            }
            action('edit','Modifier la note',()=>edit(month,note),!single);
            for(const [name,key] of [['up','Monter'],['down','Descendre'],['indent',note.parentId ? 'Désindenter' : 'Indenter']]){
                const plan = noteStep(rows,ids,name);
                action(name,key,()=>save(plan.list,note.id),!plan);
            }
            action('flag',note.important ? 'Retirer le drapeau' : 'Marquer la note',()=>flag(note),!single || note.kind === 'separator');
            action('trash','Supprimer',()=>edit(month,note,true),!single);
            tools.setAttribute('aria-label',t('Actions sur la sélection'));
            tools.replaceChildren(...actions);
            tools.hidden = false;
        }
        function select(id){
            if(active !== state){ clear(); active = state; }
            if(ids.has(id)) ids.delete(id);
            else ids.add(id);
            if(ids.size) paint();
            else clear();
        }
        function rowFor(note){
            const row = el('li','note-row');
            row.dataset.id = note.id;
            row.dataset.kind = note.kind || 'note';
            row.classList.toggle('is-child',!!note.parentId);
            row.classList.toggle('is-flagged',!!note.important);
            const line = el('div','note-line');
            const copy = el('button','note-copy');
            copy.type = 'button';
            const body = el('span','',note.text);
            body.dir = 'auto';
            if(note.important) copy.append(icon('flag'));
            if(!note.text) copy.setAttribute('aria-label',t('Séparateur'));
            copy.append(body);
            const more = control('more',t('Réorganiser')+' · '+(note.text.slice(0,55) || t('Séparateur')),()=>{
                select(note.id);
                if(ids.size) tools.querySelector('button:enabled')?.focus({preventScroll:true});
            });
            more.classList.add('note-more');
            more.setAttribute('aria-pressed','false');
            line.append(copy,more);
            row.append(line);
            const reveal = el('div','note-reveal');
            reveal.append(icon('trash'),icon(note.kind === 'separator' ? 'trash' : 'flag'));
            row.prepend(reveal);
            copy.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
            copy.onkeydown = event => {
                if(!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                const group = ids.has(note.id) ? ids : new Set([note.id]);
                const plan = noteStep(entries(),group,event.key === 'ArrowUp' ? 'up' : 'down');
                if(plan) save(plan.list,note.id);
            };
            copy.onclick = () => ids.size ? select(note.id) : edit(month,note);
            copy.oncontextmenu = event => event.preventDefault();
            gestures({row,copy,line,list,ids,select,note,entries,
                commit:plan => save(plan.list,note.id),
                swipe:dx => dx > 0 || note.kind === 'separator' ? edit(month,note,true) : flag(note)});
            return row;
        }
        section.updateNotes = focusId => {
            if(active === state) clear();
            const notes = entries();
            count.textContent = notes.filter(n => n.kind !== 'separator').length;
            empty.hidden = !!notes.length;
            hint.hidden = !notes.length;
            const render = () => list.replaceChildren(...notes.map(rowFor));
            if(focusId !== undefined) animateOrder(list,render);
            else render();
            if(focusId !== undefined) requestAnimationFrame(()=>{
                if(!section.isConnected || dialog.open || section.closest('.hidden')) return;
                const target = Array.from(list.children).find(row => row.dataset.id === focusId)?.querySelector('.note-copy') || (add.getClientRects().length ? add : document.getElementById('dayAdd'));
                target.focus({preventScroll:true});
                target.scrollIntoView({block:'nearest',behavior:'instant'});
            });
        };
        section.updateNotes();
        return section;
    }
    return {panel,add:month=>edit(month),clear,close(){ clear(); dialog.close(); dialog.replaceChildren(); }};
}

function gestures({row,copy,line,list,ids,select,note,clear,entries,commit,swipe}){
    let press, frame, timer, suppress = false;
    copy.addEventListener('click',event => {
        if(suppress && event.detail){ event.preventDefault(); event.stopImmediatePropagation(); }
    },true);
    copy.addEventListener('touchmove',event => {
        if(press?.selected && event.cancelable) event.preventDefault();
    },{passive:false});
    function locate(){
        const {x,y} = press;
        press.marker?.classList.remove('note-before','note-after','note-indent');
        const remaining = press.targets;
        let target = remaining.find(item=>item.getBoundingClientRect().bottom > y) || remaining.at(-1);
        if(!target) return;
        const rect = target.getBoundingClientRect();
        const rtl = document.documentElement.dir === 'rtl';
        let before = y < rect.top + rect.height/2;
        const indent = (x-press.x0)*(rtl ? -1 : 1) >= 24;
        if(indent && before && remaining.indexOf(target) > 0){
            target = remaining[remaining.indexOf(target)-1];
            before = false;
        }
        const plan = noteDrop(press.rows,ids,target.dataset.id,{before,indent});
        press.plan = plan;
        if(!plan) return;
        const marker = remaining.find(entry => entry.dataset.id === plan.lineId);
        press.marker = marker;
        marker.classList.add(before ? 'note-before' : 'note-after');
        marker.classList.toggle('note-indent',indent);
    }
    function paint(){
        if(!row.isConnected || !ids.size) return finish(false);
        const speed = press.y < 95 ? -9 : press.y > innerHeight-145 ? 9 : 0;
        if(speed) window.scrollBy({top:speed,behavior:'instant'});
        locate();
        if(speed) frame = requestAnimationFrame(paint);
    }
    function finish(accept){
        if(!press) return;
        const {id,plan,dx,dragging,swiping,marker} = press;
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        press = null;
        if(copy.hasPointerCapture(id)) copy.releasePointerCapture(id);
        marker?.classList.remove('note-before','note-after','note-indent');
        row.classList.remove('is-moving','is-swiping','is-ready');
        delete row.dataset.swipe;
        line.style.transform = '';
        if(!accept || !row.isConnected) return;
        if(dragging && plan && ids.size) commit(plan);
        else if(swiping && Math.abs(dx) >= 68) swipe(dx);
    }
    copy.onpointerdown = event => {
        if(!event.isPrimary || event.button !== 0 || press) return;
        suppress = false;
        const {pointerId:id, clientX:x0, clientY:y0} = event;
        press = {id,x0,y0,selected:ids.has(note.id)};
        copy.setPointerCapture(id);
        if(!press.selected) timer = setTimeout(()=>{
            if(!row.isConnected) return finish(false);
            select(note.id);
            press.selected = suppress = true;
        },380);
    };
    copy.onpointermove = event => {
        if(press?.id !== event.pointerId) return;
        const dx = event.clientX-press.x0, dy = event.clientY-press.y0;
        if(!press.dragging && !press.swiping && Math.hypot(dx,dy) < 8) return;
        clearTimeout(timer);
        suppress = true;
        if(press.selected){
            if(!press.dragging){
                press.dragging = true;
                press.rows = entries();
                const remaining = new Set(press.rows.filter(item=>!ids.has(item.id) && !ids.has(item.parentId)).map(n=>n.id));
                press.targets = Array.from(list.children).filter(el=>remaining.has(el.dataset.id));
                row.classList.add('is-moving');
            }
            press.x = event.clientX;
            press.y = event.clientY;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(paint);
        } else if(!ids.size && (press.swiping || Math.abs(dx) > Math.abs(dy))){
            press.swiping = true;
            press.dx = dx;
            row.dataset.swipe = dx > 0 ? 'right' : 'left';
            row.classList.add('is-swiping');
            row.classList.toggle('is-ready',Math.abs(dx) >= 68);
            line.style.transform = 'translateX('+Math.min(96,Math.max(-96,dx))+'px)';
        }
    };
    copy.onpointerup = event => {
        if(event.pointerId !== press?.id) return;
        if(press.dragging){ press.x = event.clientX; press.y = event.clientY; locate(); }
        finish(true);
    };
    copy.onpointercancel = copy.onlostpointercapture = () => finish(false);
}
