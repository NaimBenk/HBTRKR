import { icon } from './icons.mjs';
import { animateOrder } from './motion.mjs';

// A fold belongs to this tab, never to the synced item or its undo history.
// Tasks share their ID between day and calendar. Note IDs are scoped to a notebook.
const collapsed = new Set();
let childId = 0;
const key = (scope,id)=>scope+'/'+id;

export function revealParent(scope,id){
    collapsed.delete(key(scope,id));
}

// Keep children in the DOM for progress counts and the original data order.
// The disclosure is separate from the check/edit and swipe targets.
export function treeRows(items,render,t,scope,clearSelection){
    const rows = items.map(render);
    const groups = new Map();
    items.forEach((item,index)=>{
        if(!item.parentId) return;
        const row = rows[index];
        row.id = 'child-row-'+(++childId);
        row.dataset.parentId = item.parentId;
        if(!groups.has(item.parentId)) groups.set(item.parentId,[]);
        groups.get(item.parentId).push(row);
    });
    if(!groups.size) return rows;
    items.forEach((item,index)=>{
        const children = groups.get(item.id);
        if(!children) return;
        const row = rows[index];
        const id = key(scope,item.id);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tree-toggle';
        button.setAttribute('aria-controls',children.map(child=>child.id).join(' '));
        button.append(icon('chevron'));
        row.classList.add('tree-parent');
        row.append(button);
        const labels = scope === 'tasks' ? ['Déployer les sous-tâches','Replier les sous-tâches']
            : ['Déployer les sous-notes','Replier les sous-notes'];
        const apply = ()=>{
            const open = !collapsed.has(id);
            button.setAttribute('aria-expanded',String(open));
            button.title = t(labels[Number(open)])+' · '+children.length;
            button.setAttribute('aria-label',button.title+' · '+(item.name ?? item.text).slice(0,100));
            for(const child of children) child.hidden = !open;
        };
        button.onclick = event=>{
            event.stopPropagation();
            if(collapsed.has(id)) collapsed.delete(id);
            else {
                if(children.some(child=>child.matches('.is-selected,.is-task-selected'))) clearSelection();
                collapsed.add(id);
            }
            animateOrder(row.parentElement,apply);
        };
        apply();
    });
    return rows;
}
