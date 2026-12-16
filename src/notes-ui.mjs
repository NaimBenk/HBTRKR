import { icon } from './icons.mjs';
import { animateOrder, enter } from './motion.mjs';

function el(tag, name, text){
    const node = document.createElement(tag);
    if(name) node.className = name;
    if(text !== undefined) node.textContent = text;
    return node;
}

export function createNotesUI({ read, write, t, label, notify }){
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
        form.append(head,deleting ? preview : input,message,actions);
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
            const list = read(month).slice();
            const idx = list.findIndex(entry => entry.id === original?.id);
            if(original && list[idx]?.text !== original.text){
                message.textContent = t('Cette note a changé ailleurs. Copie ton texte avant de rouvrir la note.');
                return;
            }
            const id = original?.id || crypto.randomUUID();
            if(deleting) list.splice(idx,1);
            else if(original) list[idx] = {id,text:input.value.trim()};
            else list.push({id,text:input.value.trim()});
            save.disabled = true;
            try {
                const ok = await write(month,list,deleting ? (list[idx]?.id ?? list[idx-1]?.id ?? null) : id);
                if(!ok) throw new Error('save-failed');
            } catch(error){
                save.disabled = false;
                message.textContent = error instanceof RangeError ? error.message : t('Enregistrement impossible. Garde une copie du texte et réessaie.');
                return;
            }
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

    function panel(month){
        const section = el('section','month-notes');
        section.dataset.month = month;
        section.setAttribute('aria-label',t('Notes du mois')+' · '+label(month));
        const head = el('div','notes-head');
        const title = el('h3','',t('Notes du mois'));
        const count = el('span','notes-count');
        title.prepend(icon('notes'));
        title.append(count);
        const add = control('add', t('Ajouter'), () => edit(month),true);
        add.setAttribute('aria-label',t('Nouvelle note'));
        add.classList.add('app-button--primary');
        head.append(title,add);
        const list = el('ol','notes-list');
        const empty = el('p','notes-empty',t('Garde ici les anecdotes et les réflexions à raconter pendant l’émission.'));
        section.append(head,list,empty);
        const status = el('span','sr-only');
        status.setAttribute('role','status');
        section.append(status);

        function reorder(id, target){
            const entries = read(month).slice();
            const from = entries.findIndex(item => item.id === id);
            if(from < 0 || target < 0 || target >= entries.length || from === target) return;
            entries.splice(target,0,...entries.splice(from,1));
            write(month,entries,id,'grip').then(ok => {
                if(ok) status.textContent = t('Position')+' '+(target+1)+' / '+entries.length;
            });
        }
        function render(focusId, action = 'edit'){
            const items = read(month);
            count.textContent = items.length;
            empty.hidden = items.length > 0;
            const rows = items.map(({id,text}, index) => {
                const row = el('li','note-row');
                row.dataset.id = id;
                row.classList.toggle('long-note',text.length > 78 || text.includes('\n'));
                const line = el('div','note-line');
                const body = el('p','note-copy',text);
                body.dir = 'auto';
                const entry = {id,text};
                const move = el('div','note-moves');
                move.hidden = true;
                const accessible = key => t(key)+' · '+(index+1);
                const grip = control('grip',accessible('Réorganiser'),()=>{
                    move.hidden = !move.hidden;
                    grip.setAttribute('aria-expanded', String(!move.hidden));
                    if(!move.hidden) enter(move);
                });
                grip.dataset.action = 'grip';
                grip.setAttribute('aria-expanded','false');
                grip.setAttribute('aria-keyshortcuts','Alt+ArrowUp Alt+ArrowDown');
                grip.onkeydown = event => {
                    if(event.altKey && ['ArrowDown','ArrowUp'].includes(event.key)){
                        event.preventDefault();
                        reorder(id,index+(event.key === 'ArrowUp' ? -1 : 1));
                    }
                };
                grip.disabled = items.length < 2;
                grip.onpointerdown = event => drag(event,list,row,target => reorder(id,target));
                const up = control('up',t('Monter'),()=>reorder(id,index-1),true);
                const down = control('down',t('Descendre'),()=>reorder(id,index+1),true);
                up.disabled = index === 0;
                down.disabled = index === items.length-1;
                move.append(up,down);
                const pencil = control('edit',accessible('Modifier la note'),()=>edit(month,entry));
                pencil.dataset.action = 'edit';
                const remove = control('trash',accessible('Supprimer'),()=>edit(month,entry,true));
                remove.classList.add('remove-note');
                line.append(grip,body,pencil,remove);
                row.append(line,move);
                return row;
            });
            const update = () => list.replaceChildren(...rows);
            if(focusId !== undefined) animateOrder(list,update);
            else update();
            if(focusId !== undefined){
                const row = rows.find(item => item.dataset.id === focusId);
                requestAnimationFrame(()=>{
                    if(!section.isConnected || dialog.open || section.closest('.hidden')) return;
                    const target = row?.querySelector('[data-action="'+action+'"]') || add;
                    target.focus({preventScroll:true});
                    target.scrollIntoView({block:'nearest',behavior:'instant'});
                });
            }
        }
        section.updateNotes = render;
        render();
        return section;
    }
    return {panel,close:()=>dialog.close()};
}

// Only the handle captures touch. The paragraph stays selectable and scrollable.
function drag(event,list,row,commit){
    if(event.button !== 0 || !event.isPrimary) return;
    const grip = event.currentTarget;
    const rows = Array.from(list.children);
    const start = rows.indexOf(row);
    let y = event.clientY, target = start, active = false, frame;
    grip.setPointerCapture(event.pointerId);
    function locate(){
        const next = rows.reduce((i, item, idx)=>{
            const r = item.getBoundingClientRect();
            return idx !== start && y > r.top+r.height/2 ? i+1 : i;
        },0);
        if(next !== target){
            rows[target].classList.remove('note-before','note-after');
            target = next;
            if(target !== start) rows[target].classList.add(target < start ? 'note-before' : 'note-after');
        }
    }
    function paint(){
        if(!row.isConnected) return finish(false);
        const speed = y < 96 ? -10 : y > innerHeight-115 ? 10 : 0;
        if(speed) window.scrollBy({top:speed,behavior:'instant'});
        locate();
        if(speed) frame = requestAnimationFrame(paint);
    }
    function finish(accept){
        cancelAnimationFrame(frame);
        document.removeEventListener('keydown',escape);
        grip.onlostpointercapture = grip.onpointerup = grip.onpointermove = grip.onpointercancel = null;
        if(grip.hasPointerCapture(event.pointerId)) grip.releasePointerCapture(event.pointerId);
        if(!active) return;
        rows[target].classList.remove('note-before','note-after');
        row.classList.remove('is-moving');
        const click = grip.onclick;
        grip.onclick = null;
        setTimeout(()=>{ grip.onclick = click; },0);
        if(accept && target !== start) commit(target);
    }
    function escape(e){ if(e.key === 'Escape') finish(false); }
    document.addEventListener('keydown',escape);
    grip.onpointermove = e => {
        y = e.clientY;
        if(!active && Math.abs(y-event.clientY)>5){
            active = true;
            row.classList.add('is-moving');
        }
        if(active){
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(paint);
        }
    };
    grip.onpointerup = e => {
        if(active){ y = e.clientY; locate(); }
        finish(true);
    };
    grip.onlostpointercapture = grip.onpointercancel = () => finish(false);
}
