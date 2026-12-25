import { icon } from './icons.mjs';

const text = row => (row.name ?? row.text ?? '').trim();
const isTitle = row => row.kind === 'separator' && !row.parentId && !!text(row);

// What a title announces: the rows that follow, up to the next title or blank line.
export function sectionOf(rows,id){
    const start = rows.findIndex(row=>row.id === id);
    if(start < 0 || !isTitle(rows[start])) return [];
    const members = [];
    for(const row of rows.slice(start+1)){
        if(row.kind === 'reflection' || (row.kind === 'separator' && !row.parentId)) break;
        members.push(row.id);
    }
    return members;
}

// A row and everything that belongs to it, at any depth.
export function groupOf(rows,id){
    const ids = new Set([id,...sectionOf(rows,id)]);
    let size;
    do {
        size = ids.size;
        for(const row of rows) if(ids.has(row.parentId)) ids.add(row.id);
    } while(ids.size > size);
    return ids;
}

// One tap adds a row with its group, a second one keeps the row alone, a third
// one removes it. A range adds everything in between.
export function toggleSelection(rows,ids,id,anchor = null){
    const next = new Set(ids);
    if(anchor !== null && anchor !== id && rows.some(row=>row.id === anchor)){
        const [from,to] = [anchor,id].map(key=>rows.findIndex(row=>row.id === key)).sort((a,b)=>a-b);
        for(const row of rows.slice(from,to+1)) for(const key of groupOf(rows,row.id)) next.add(key);
        return next;
    }
    const group = [...groupOf(rows,id)];
    if(!next.has(id)) for(const key of group) next.add(key);
    else if(group.length > 1 && group.every(key=>next.has(key))) for(const key of group.slice(1)) next.delete(key);
    else next.delete(id);
    return next;
}

// The row at the head of the selection, when nothing else than its group is selected.
export function selectionHead(rows,ids){
    const head = rows.find(row=>ids.has(row.id));
    return head && groupOf(rows,head.id).size === ids.size ? head : null;
}

export function allAction(rows,ids,run){
    return ['all','Tout sélectionner',()=>run(new Set(rows.map(row=>row.id))),rows.every(row=>ids.has(row.id))];
}

export function copyAction(text,t,notify){
    return ['copy','Copier le texte',async ()=>{
        try {
            await navigator.clipboard.writeText(text);
            notify(t('Copié'));
        } catch {
            notify(t('Copie impossible.'),'error');
        }
    },!text.trim()];
}

// Only explicitly selected rows are removed. Promote their remaining children
// to the nearest surviving ancestor, even for nested selections.
export function selectionActions(rows,ids,field,commit,t,notify){
    const selected = rows.filter(row=>ids.has(row.id));
    const first = selected[0];
    const text = selected.map(row=>row[field]).join('\n');
    const flaggable = selected.filter(row=>row.kind !== 'separator');
    const marked = flaggable.length > 0 && flaggable.every(row=>row.important);
    function remove(merge){
        const removed = new Map(selected.slice(merge ? 1 : 0).map(row=>[row.id,row.parentId]));
        const next = rows.filter(row=>!removed.has(row.id)).map(row=>{
            if(merge && row === first){
                const merged = {...row,[field]:text};
                if(flaggable.some(item=>item.important)) merged.important = true;
                return merged;
            }
            if(!removed.has(row.parentId)) return row;
            const child = {...row};
            while(removed.has(child.parentId)) child.parentId = removed.get(child.parentId);
            if(!child.parentId) delete child.parentId;
            return child;
        });
        return commit(next,merge ? first.id : next[rows.indexOf(first)]?.id ?? next.at(-1)?.id ?? null);
    }
    return [
        ['merge','Fusionner',()=>remove(true),selected.length<2 || flaggable.length!==selected.length],
        copyAction(text,t,notify),
        ['flag',marked ? 'Retirer le drapeau' : 'Marquer comme important',()=>{
            const next = rows.map(row=>{
                if(!ids.has(row.id) || row.kind === 'separator') return row;
                const item = {...row,important:true};
                if(marked) delete item.important;
                return item;
            });
            return commit(next,first.id);
        },!flaggable.length,marked],
        ['trash','Supprimer la sélection',()=>remove(false)]
    ];
}

// Merge takes the edit slot so the remaining controls never shift.
const slots = ['edit','all','check','copy','star','up','down','indent','outdent','flag','move','duplicate','trash'];
const slot = name => slots.indexOf(name === 'merge' ? 'edit' : name);
// The bar goes away with its buttons: whoever used the keyboard continues from the row.
export function returnFocus(bar,row){
    if(bar.contains(document.activeElement)) row?.querySelector('button')?.focus({preventScroll:true});
}

export function renderActions(bar, translate, actions){
    actions.sort(([a],[b])=>slot(a)-slot(b));
    bar.setAttribute('aria-label',translate('Actions sur la sélection'));
    // Keep focus and in-progress animations when a second row is selected.
    const reuse = actions.length === bar.children.length &&
        actions.every(([name],index)=>bar.children[index].dataset.action === name);
    const buttons = actions.map(([name,label,run,disabled,pressed],index)=>{
        const button = reuse ? bar.children[index] : document.createElement('button');
        button.type = 'button';
        button.dataset.action = name;
        button.title = translate(label);
        button.setAttribute('aria-label',button.title);
        if(!reuse) button.append(icon(name));
        button.disabled = !!disabled;
        if(pressed !== undefined) button.setAttribute('aria-pressed',String(pressed));
        if(name === 'edit') button.setAttribute('aria-haspopup','dialog');
        if(bar.id === 'taskSelectionBar'){
            if(name === 'edit') button.dataset.selectionRename = '';
            if(name === 'duplicate') button.dataset.selectionTomorrow = '';
        }
        button.onclick = run;
        return button;
    });
    if(!reuse) bar.replaceChildren(...buttons);
    bar.style.setProperty('--shown',actions.filter(([name])=>!['up','down','indent','outdent'].includes(name)).length);
    bar.hidden = false;
}

// Shift selected siblings without changing their order or touching inactive rows.
export function shiftSelection(rows,ids,direction){
    const up = direction === 'up';
    const index = up ? rows.findIndex(row => ids.has(row.id)) : rows.findLastIndex(row => ids.has(row.id));
    if(index < 0 || (up ? index === 0 : index === rows.length-1)) return null;
    const result = rows.slice();
    const through = up ? rows : rows.slice().reverse();
    through.forEach((row,i)=>{
        if(!ids.has(row.id)) return;
        const source = up ? i : rows.length-1-i;
        const target = up ? source-1 : source+1;
        [result[target],result[source]] = [result[source],result[target]];
    });
    return result;
}

// While something is selected, a phone lends the place of the date strip to its actions.
// On a computer, a click anywhere outside the rows puts the selection away.
export function bindSelection(clear){
    const bars = document.querySelector('.mobile-day-mode');
    const rows = '[data-task-id],[data-habit-row],.selection-tools,dialog,[aria-modal=true],.dayToggle,.choice-panel';
    new MutationObserver(()=>{
        document.body.classList.toggle('is-selecting',!!bars.querySelector('.selection-tools:not([hidden])'));
    }).observe(bars,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
    let outside = false;
    document.addEventListener('pointerdown',event=>{ outside = !event.target.closest?.(rows); },true);
    document.addEventListener('click',event=>{
        // Both ends of the click count: letting go of a dragged row keeps it selected.
        if(outside && event.detail && !event.target.closest?.(rows) && document.body.classList.contains('is-selecting')) clear();
        outside = false;
    },true);
}

// The keyboard drives whichever selection is open.
export function bindSelectionKeys(){
    document.addEventListener('keydown',event=>{
        if(event.defaultPrevented || event.target.closest?.('input,textarea,select,dialog,[aria-modal=true]')) return;
        const name = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' ? 'all'
            : ['Delete','Backspace'].includes(event.key) ? 'trash' : null;
        const button = name && document.querySelector('.selection-tools:not([hidden]) [data-action='+name+']');
        if(!button) return;
        event.preventDefault();
        if(!button.disabled) button.click();
    });
}
