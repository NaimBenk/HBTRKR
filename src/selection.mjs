import { icon } from './icons.mjs';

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
const slots = ['edit','copy','star','up','down','indent','outdent','flag','move','duplicate','trash'];
const slot = name => slots.indexOf(name === 'merge' ? 'edit' : name);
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
