import { icon } from './icons.mjs';

// Each mode supplies only the actions that make sense for its current selection.
export function renderActions(bar, translate, actions){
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
