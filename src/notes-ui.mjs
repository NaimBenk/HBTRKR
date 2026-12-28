import { treeRows, revealParent } from './disclosure.mjs';
import { selectedTaskGroup, shortId, treeActions } from './task-tree.mjs';
import { copyAction, renderActions, selectionActions, toggleSelection, selectionHead, allAction, returnFocus } from './selection.mjs';
import { parseNotes, orderedNotes, noteDrop, noteStep, withoutNote } from './notebook.mjs';
import { icon } from './icons.mjs';
import { askConfirm, dismissOutside, openPopup } from './dialog.mjs';
import { animateOrder, enter, move, swipeBounds, swipeExit } from './motion.mjs';

function el(tag, name, text){
    const node = document.createElement(tag);
    if(name) node.className = name;
    if(text !== undefined) node.textContent = text;
    return node;
}

// A four-digit key is a year of goals: same input and gestures as the notes, with
// the rows and the check of a task. A goal holding others is a title.
const isYear = key => /^\d{4}$/.test(key);
const copyOf = row => row.querySelector('.note-copy,.goal-copy');

export function createNotesUI({ read, write, t, label, notify, bindModeToggleSwipe, previewSwipe, gestureHint, goal }){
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

    // Legacy permanent reflections keep their original paragraphs and IDs.
    function notebook(month){
        const list = read(month);
        if(month !== 'permanent') return list;
        return list.map(entry=>{
            if(entry.kind !== 'reflection') return entry;
            const {kind,...note} = entry;
            return note;
        });
    }

    function edit(month, original){
        const goals = isYear(month);
        const form = el('form');
        const head = el('div','menu-head input-heading');
        const title = el('h2','',t(goals ? original ? 'Modifier l’objectif' : 'Nouvel objectif' : original ? 'Modifier la note' : 'Nouvelle note'));
        title.id = 'noteDialogTitle';
        const copy = el('div');
        copy.append(title,el('p','note-caption',label(month)));
        const close = control(null,t('Fermer'),cancel);
        close.className = 'close-button';
        head.append(icon(goals ? 'summit' : 'notes'),copy,close);
        const input = el('textarea','app-input');
        input.name = 'note-text';
        input.dir = 'auto';
        input.value = original?.text || '';
        const monthly = !goals && month !== 'permanent' && month !== 'temporary';
        input.placeholder = t(goals ? 'Ce que je veux accomplir cette année…' : monthly ? 'Une anecdote, une idée ou une réflexion…' : 'Une idée, une liste…');
        input.setAttribute('aria-label',t(goals ? 'Texte de l’objectif' : 'Texte de la note'));
        if(goals && original) input.maxLength = 200;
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
        const hint = el('p','note-caption tutorial-hint');
        function describe(){
            hint.textContent = t(goals ? 'Un objectif par ligne. « - » et « -- » pour ranger dessous : la ligne au-dessus devient un titre.'
                : !format.hidden && format.dataset.selectedMode === 'reflection'
                ? 'Un seul bloc, avec les sauts de ligne.'
                : 'Une note par ligne. « . » pour un titre, « - » et « -- » pour deux niveaux de sous-notes. Une ligne vide crée une séparation.');
        }
        if(monthly && !original) bindModeToggleSwipe(format,describe);
        describe();
        const actions = el('div','note-actions');
        const message = el('p','note-error');
        message.setAttribute('role','alert');
        const save = control(null,t('Enregistrer'),null,true);
        save.type = 'submit';
        save.classList.add('app-button--primary');
        const dismiss = control(null,t('Annuler'),cancel,true);
        actions.append(dismiss,save);
        form.append(head,input);
        if(!original && monthly) form.append(format);
        if(!original) form.append(hint);
        form.append(message,actions);
        function cancel(){ dialog.close(); }
        const valid = () => !!original || !!input.value.trim() || (!original && input.value.includes('\n'));
        input.oninput = () => {
            if(!original){
                format.hidden = !monthly || !input.value.trim();
                describe();
            }
            message.textContent = '';
            save.disabled = !valid();
        };
        input.onkeydown = event => {
            if(event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)){
                event.preventDefault();
                if(!save.disabled) form.requestSubmit();
            }
        };
        form.onsubmit = async event => {
            event.preventDefault();
            if(save.disabled || !valid()) return;
            let list = notebook(month).slice();
            const idx = list.findIndex(entry => entry.id === original?.id);
            if(original && list[idx]?.text !== original.text){
                message.textContent = t('Cette note a changé ailleurs. Copie ton texte avant de rouvrir la note.');
                return;
            }
            let id = original?.id;
            if(original && (goals || original.kind !== 'separator') && !input.value.trim()){
                list = withoutNote(list,original.id);
                id = null;
            } else if(original){
                list[idx] = {...list[idx],text:input.value.trim()};
                if(!list[idx].text){
                    delete list[idx].parentId;
                    list=list.map(note=>{
                        if(note.parentId!==id) return note;
                        const {parentId,...root}=note;
                        return root;
                    });
                }
            }
            else {
                const entries = parseNotes(input.value,!format.hidden && format.dataset.selectedMode === 'reflection',
                    goals ? ()=>month+'-'+shortId() : undefined);
                id = entries[0].id;
                list.push(...entries);
            }
            save.disabled = true;
            try {
                const ok = await write(month,list,id);
                if(!ok) throw new Error('save-failed');
            } catch(error){
                save.disabled = false;
                message.textContent = error instanceof RangeError ? error.message : t('Enregistrement impossible. Garde une copie du texte et réessaie.');
                return;
            }
            clear();
            dialog.close();
        };
        dialog.replaceChildren(form);
        dialog.oncancel = event => { event.preventDefault(); cancel(); };
        dismissOutside(dialog,()=>{
            if(!valid() || (original && !input.value.trim()) || input.value === original?.text) cancel();
            else if(!save.disabled) form.requestSubmit();
        });
        save.disabled = !valid();
        openPopup(dialog);
        input.focus();
        enter(form);
    }

    const tools = el('div','note-tools selection-tools glass-toolbar');
    tools.hidden = true;
    tools.setAttribute('role','group');
    document.querySelector('.mobile-day-mode').append(tools);
    let active = null;
    function clear(){
        if(active) returnFocus(tools,active.list.querySelector('.is-selected,.is-task-selected') || active.list.firstElementChild);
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
        const goals = isYear(month);
        const temporary = month === 'temporary';
        const permanent = month === 'permanent' || temporary;
        if(goals) section.classList.add('goal-notes');
        section.setAttribute('aria-label',permanent || goals ? label(month) : t('Notes du mois')+' · '+label(month));
        const list = el('ol','notes-list');
        const empty = el('p','notes-empty');
        empty.append(
            icon(goals ? 'summit' : temporary ? 'clock' : permanent ? 'pin' : 'notes'),
            el('span','tutorial-hint',t(goals ? 'Appuie sur + pour écrire ce que tu veux accomplir.' : temporary ? 'Ajoute une note avec +. Tu peux vider ce carnet en une fois.' : permanent ? 'Ajoute avec + une note à garder d’un mois à l’autre.' : 'Appuie sur + pour ajouter une note à ce mois.')),
            el('span','tutorial-alt',t(goals ? 'Aucun objectif pour cette année.' : temporary ? 'Aucune note temporaire.' : permanent ? 'Aucune note permanente.' : 'Aucune note pour cette période.'))
        );
        const hint = el('p','mobile-task-gesture-hint',gestureHint('note'));
        section.append(list,empty,hint);
        const erase = temporary && control('trash',t('Tout effacer'),async ()=>{
            if(await askConfirm({title:t('Effacer toutes les notes temporaires ?'),action:t('Tout effacer'),cancel:t('Annuler')})) await save([],null);
        },true);
        if(erase){
            erase.classList.add('erase-notes');
            section.eraseButton = erase;
            section.append(erase);
        }
        const ids = new Set();
        let anchor = null;
        const state = {list,reset:()=>{ ids.clear(); anchor = null; paint(); }};
        const entries = () => orderedNotes(notebook(month));
        // A title is never flagged; in the goals, whatever holds others is one.
        const isTitle = note => note.kind === 'separator' || (goals && !goal.checkable(note,entries()));

        async function save(next,id){
            try {
                if(!await write(month,next,id)) throw new Error();
                clear();
                return true;
            } catch(error){
                notify(error instanceof RangeError ? error.message : t('Enregistrement impossible. Garde une copie du texte et réessaie.'),'error');
            }
        }
        async function remove(note){
            const rows = entries();
            const index = rows.findIndex(row => row.id === note.id);
            if(index < 0 || rows[index].text !== note.text) return;
            const next = withoutNote(rows,note.id);
            if(await save(next,next[index]?.id ?? next.at(-1)?.id ?? null)) notify(t(goals ? 'Objectif supprimé' : 'Note supprimée'));
        }
        function flag(note){
            if(isTitle(note)) return;
            const next = notebook(month).map(item => {
                if(item.id !== note.id) return item;
                const changed = {...item};
                if(changed.important) delete changed.important;
                else changed.important = true;
                return changed;
            });
            return save(next,note.id);
        }
        function paint(){
            const rows = entries();
            for(const row of list.children){
                const selected = ids.has(row.dataset.id);
                row.classList.toggle(goals ? 'is-task-selected' : 'is-selected',selected);
                const copy = copyOf(row);
                if(ids.size) copy.setAttribute('aria-pressed',String(selected));
                else copy.removeAttribute('aria-pressed');
            }
            if(!ids.size) return;
            const note = rows.find(item => ids.has(item.id));
            const single = ids.size === 1;
            const editing = ['edit',goals ? 'Modifier l’objectif' : 'Modifier la note',()=>edit(month,note)];
            const actions = single ? [editing,copyAction(note.text,t,notify)] : selectionActions(rows,ids,'text',save,t,notify,isTitle);
            // A title selected with its group can still be renamed.
            if(!single && selectionHead(rows,ids)) actions[0] = editing;
            if(rows.length > 1) actions.push(allAction(rows,ids,next=>{ for(const id of next) ids.add(id); paint(); }));
            if(goals){
                const checkable = rows.filter(item=>ids.has(item.id) && goal.checkable(item,rows));
                const done = checkable.length > 0 && checkable.every(item=>item.done);
                actions.push(['check',done ? 'Décocher' : 'Cocher',()=>save(rows.map(item=>checkable.includes(item) ? {...item,done:!done} : item),note.id),!checkable.length,done]);
            }
            for(const [name,key,plan] of treeActions(direction=>noteStep(rows,ids,direction))){
                actions.push([name,key,()=>save(plan.list,note.id),!plan]);
            }
            if(single) actions.push(['flag',note.important ? 'Retirer le drapeau' : goals ? 'Marquer comme important' : 'Marquer la note',()=>flag(note),
                isTitle(note),!!note.important],['trash','Supprimer',()=>remove(note),!single]);
            renderActions(tools,t,actions);
        }
        function select(id,range = false){
            if(active !== state){ clear(); active = state; }
            const next = toggleSelection(entries(),ids,id,range ? anchor : null);
            ids.clear();
            for(const key of next) ids.add(key);
            anchor = id;
            if(ids.size) paint();
            else clear();
        }
        const cachedRows=new WeakMap();
        function noteParts(note){
            const row = el('li','note-row');
            row.dataset.kind = note.kind || 'note';
            row.classList.toggle('is-spacer',!note.text);
            row.classList.toggle('is-child',!!note.parentId);
            row.classList.toggle('is-flagged',!!note.important);
            const line = el('div','note-line');
            const copy = el('button','note-copy');
            copy.type = 'button';
            const body = el('span','',note.text);
            body.dir = 'auto';
            if(note.important) copy.setAttribute('aria-label',note.text+' · '+t('Prioritaire'));
            if(!note.text) copy.setAttribute('aria-label',t('Séparateur'));
            copy.append(body);
            line.append(copy);
            const reveal = el('div','note-reveal');
            row.append(reveal,line);
            return {row,line,copy,reveal};
        }
        // The button slides over its shell, exactly like a task of the day.
        function goalParts(note){
            const row = el('li','mobile-task-row');
            const reveal = el('div','mobile-task-main');
            const copy = el('button','goal-copy');
            copy.type = 'button';
            row.classList.toggle('is-subtask',!!note.parentId);
            reveal.append(copy);
            row.append(reveal);
            return {row,line:copy,copy,reveal};
        }
        section.paintGoals = ()=>goal.paint(list,month);
        function rowFor(note){
            const cached=cachedRows.get(note);
            if(cached && !cached.matches('.is-swiping,.is-swipe-committing,.is-dragging,.is-selected,.is-task-selected')){
                cached.querySelector('.tree-toggle')?.remove();
                cached.classList.remove('tree-parent');
                cached.hidden=false;
                return cached;
            }
            const {row,line,copy,reveal} = goals ? goalParts(note) : noteParts(note);
            cachedRows.set(note,row);
            row.dataset.id = note.id;
            const preview = (state,dx)=>{
                previewSwipe(state,row,line,reveal,dx,isTitle(note) ? 'separator' : note.kind,note.important);
                if(!goals) reveal.style.width = Math.abs(dx)+'px';
            };
            copy.setAttribute('aria-keyshortcuts','Shift+Space Alt+ArrowUp Alt+ArrowDown Delete');
            copy.onkeydown = event => {
                if(event.shiftKey && event.code === 'Space'){
                    event.preventDefault();
                    select(note.id);
                    if(ids.size) tools.querySelector('button:enabled')?.focus({preventScroll:true});
                    return;
                }
                if(event.key === 'Delete' && !ids.size){ event.preventDefault(); remove(note); return; }
                if(!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                const group = ids.has(note.id) ? ids : new Set([note.id]);
                const plan = noteStep(entries(),group,event.key === 'ArrowUp' ? 'up' : 'down');
                if(plan) save(plan.list,note.id);
            };
            // A title folds what is indented below it, holding it gives the pencil. Anything else opens.
            copy.onclick = event => {
                if(ids.size || event.shiftKey || event.ctrlKey || event.metaKey) select(note.id,event.shiftKey);
                else if(copy.dataset.status) goal.check(note.id,copy);
                else if(!goals && row.classList.contains('tree-parent') && note.kind === 'separator') row.querySelector('.tree-toggle').click();
                else edit(month,note);
            };
            copy.oncontextmenu = event => event.preventDefault();
            gestures({row,copy,line,reveal,marks:goals ? goalMarks : noteMarks,list,ids,select,note,entries,
                commit:plan => save(plan.list,note.id),
                preview, swipe:async (action,dx)=>{
                    if(action === 'delete'){
                        await swipeExit(row,line,dx);
                        if(row.isConnected) await remove(note);
                        if(row.isConnected){
                            row.classList.remove('is-swipe-committing');
                            line.style.opacity = line.style.transform = '';
                        }
                    } else if(action === 'flag'){
                        await flag(note);
                        const next = Array.from(list.children).find(item=>item.dataset.id === note.id);
                        move(next?.querySelector('.note-line'),[{transform:'translateX('+dx+'px)'},{transform:'none'}],190);
                    } else if(action === 'edit') edit(month,note);
                }});
            return row;
        }
        let building;
        section.updateNotes = focusId => {
            building?.abort();
            if(active === state) clear();
            const notes = entries();
            empty.hidden = !!notes.length;
            if(erase) erase.hidden = !notes.length;
            hint.hidden = !notes.length;
            const parent = focusId && notes.find(item=>item.id === focusId)?.parentId;
            if(parent){
                revealParent(month,parent);
                const root = notes.find(item=>item.id === parent)?.parentId;
                if(root) revealParent(month,root);
            }
            // Populate flat notebooks incrementally on first open. Selection, drag and
            // search can request the complete list before the next painting opportunity.
            const render = () => {
                if(goals){
                    list.replaceChildren(...treeRows(notes,rowFor,t,month,clear));
                    return section.paintGoals();
                }
                if(focusId!==undefined || notes.length<100 || list.childElementCount || notes.some(n=>n.parentId)){
                    list.replaceChildren(...treeRows(notes,rowFor,t,month,clear));
                    return;
                }
                const life=building=new AbortController();
                let index=0,frame;
                const append=end=>{
                    list.append(...notes.slice(index,end).map(rowFor));
                    index=end;
                    if(index>=notes.length) life.abort();
                };
                function step(){
                    if(!section.isConnected) return life.abort();
                    append(index+48);
                    if(!life.signal.aborted) frame=requestAnimationFrame(step);
                }
                const finish=()=>append(notes.length);
                life.signal.onabort=()=>cancelAnimationFrame(frame);
                for(const type of ['pointerdown','keydown','focusin']) list.addEventListener(type,finish,{capture:true,signal:life.signal});
                append(24);
                frame=requestAnimationFrame(step);
            };
            if(focusId !== undefined) animateOrder(list,render);
            else render();
            if(focusId !== undefined) requestAnimationFrame(()=>{
                if(!section.isConnected || dialog.open || section.closest('.hidden')) return;
                const target = Array.from(list.children).find(row => row.dataset.id === focusId)?.querySelector('.note-copy,.goal-copy') || document.getElementById(section.closest('.month-task-card') ? 'monthNoteAdd' : 'dayAdd');
                target.focus({preventScroll:true});
                target.scrollIntoView({block:'nearest',behavior:'instant'});
            });
        };
        section.updateNotes();
        return section;
    }
    return {panel,add:month=>edit(month),clear,close(){ clear(); dialog.close(); dialog.replaceChildren(); }};
}

const noteMarks = ['note-before','note-after','note-indent','note-deep'];
const goalMarks = ['task-drop-before','task-drop-after','task-drop-indent','task-drop-deep'];
function gestures({row,copy,line,reveal,marks,list,ids,select,note,entries,commit,preview,swipe}){
    let press, frame, timer, suppress = false;
    copy.addEventListener('click',event => {
        if(suppress && event.detail){ event.preventDefault(); event.stopImmediatePropagation(); }
    },true);
    copy.addEventListener('touchmove',event => {
        if(press?.selected && event.cancelable) event.preventDefault();
    },{passive:false});
    function locate(){
        const {x,y} = press;
        press.marker?.classList.remove(...marks);
        const remaining = press.targets;
        let target = remaining.find(item=>item.getBoundingClientRect().bottom > y) || remaining.at(-1);
        if(!target) return;
        const rect = target.getBoundingClientRect();
        const rtl = document.documentElement.dir === 'rtl';
        let before = y < rect.top + rect.height/2;
        const distance = (x-press.x0)*(rtl ? -1 : 1);
        const indent = distance >= 24;
        if(indent && before && remaining.indexOf(target) > 0){
            target = remaining[remaining.indexOf(target)-1];
            before = false;
        }
        const plan = noteDrop(press.rows,ids,target.dataset.id,{before,indent,depth:distance >= 48 ? 2 : 1});
        press.plan = plan;
        if(!plan) return;
        // A drop after a folded group points to its last (hidden) child.
        const marker = remaining.find(entry => entry.dataset.id === plan.lineId) || target;
        press.marker = marker;
        marker.classList.add(marks[before ? 0 : 1]);
        marker.classList.toggle(marks[2],plan.indent);
        marker.classList.toggle(marks[3],plan.depth === 2);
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
        const {id,plan,dx,dragging,swiping,marker,thresholdReady,action} = press;
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        press = null;
        if(copy.hasPointerCapture(id)) copy.releasePointerCapture(id);
        marker?.classList.remove(...marks);
        row.classList.remove('is-moving','is-swiping','is-swipe-ready');
        for(const key of ['swipeDirection','swipeSide','swipeVariant','swipeReady']) delete reveal.dataset[key];
        if(!(accept && thresholdReady && action === 'delete')) line.style.transform = '';
        if(!accept || !row.isConnected) return;
        if(dragging && plan && ids.size) commit(plan);
        else if(swiping && thresholdReady) swipe(action,dx);
    }
    copy.onpointerdown = event => {
        if(!event.isPrimary || event.button !== 0 || press) return;
        suppress = false;
        const {pointerId:id, clientX:x0, clientY:y0} = event;
        press = {id,x0,y0,selected:ids.has(note.id),...swipeBounds(line.offsetWidth)};
        copy.setPointerCapture(id);
        if(!press.selected) timer = setTimeout(()=>{
            if(!row.isConnected) return finish(false);
            // Holding a second row extends the selection up to it.
            select(note.id,ids.size > 0);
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
                const moving = new Set(selectedTaskGroup(press.rows,ids).map(item=>item.id));
                press.targets = Array.from(list.children).filter(el=>!el.hidden && !moving.has(el.dataset.id));
                row.classList.add('is-moving');
            }
            press.x = event.clientX;
            press.y = event.clientY;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(paint);
        } else if(!ids.size && (press.swiping || Math.abs(dx) > Math.abs(dy))){
            press.swiping = true;
            press.dx = dx;
            preview(press,dx);
        }
    };
    copy.onpointerup = event => {
        if(event.pointerId !== press?.id) return;
        if(press.dragging){ press.x = event.clientX; press.y = event.clientY; locate(); }
        finish(true);
    };
    copy.onpointercancel = copy.onlostpointercapture = () => finish(false);
}
