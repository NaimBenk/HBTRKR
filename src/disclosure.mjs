import { icon } from './icons.mjs';
import { animateOrder } from './motion.mjs';

// A fold belongs to this tab, never to the synced item or its undo history.
// Tasks share their ID between day and calendar. Note IDs are scoped to a notebook.
const expanded = new Map();
let childId = 0;
const key = (scope,id)=>scope+'/'+id;

export function revealParent(scope,id){
    expanded.set(key(scope,id),true);
}

// Keep children in the DOM for progress counts and the original data order.
// The disclosure is separate from the check/edit and swipe targets.
export function treeRows(items,render,t,scope,clearSelection){
    const rows = items.map(render);
    const groups = new Map();
    const byId = new Map(items.map(item=>[item.id,item]));
    items.forEach((item,index)=>{
        if(!item.parentId) return;
        const row = rows[index];
        row.id = 'child-row-'+(++childId);
        row.dataset.parentId = item.parentId;
        const parent = byId.get(item.parentId), above = byId.get(parent?.parentId);
        // A title already says what belongs to it: its tasks keep the full width, as yearly goals do.
        const titled = scope === 'tasks' && (above || parent)?.kind === 'separator';
        row.dataset.depth = (above ? 2 : 1)-titled;
        if(!groups.has(item.parentId)) groups.set(item.parentId,[]);
        groups.get(item.parentId).push(row);
    });
    if(!groups.size) return rows;
    const isOpen = id=>expanded.get(key(scope,id)) ?? scope !== 'permanent';
    function updateChildren(id,hidden){
        const fold = hidden || !isOpen(id);
        for(const child of groups.get(id) || []){
            if(fold && child.matches('.is-selected,.is-task-selected')) clearSelection();
            child.hidden = fold;
            updateChildren(child.dataset.taskId || child.dataset.id,fold);
        }
    }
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
        const labels = item.kind === 'separator' ? ['Déplier ce titre','Replier ce titre'] : scope === 'tasks' ? ['Déployer les sous-tâches','Replier les sous-tâches']
            : /^\d{4}$/.test(scope) ? ['Déployer le groupe','Replier le groupe']
            : ['Déployer les sous-notes','Replier les sous-notes'];
        const apply = ()=>{
            const open = isOpen(item.id);
            button.setAttribute('aria-expanded',String(open));
            button.title = t(labels[Number(open)])+' · '+children.length;
            button.setAttribute('aria-label',button.title+' · '+(item.name ?? item.text).slice(0,100));
            updateChildren(item.id,row.hidden);
        };
        button.onclick = event=>{
            event.stopPropagation();
            expanded.set(id,!isOpen(item.id));
            animateOrder(row.parentElement,apply);
        };
        apply();
    });
    return rows;
}
