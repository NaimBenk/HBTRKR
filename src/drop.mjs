import { dropPlace } from './task-tree.mjs';

const el = (tag,cls)=>{ const node = document.createElement(tag); node.className = cls; return node; };
const face = row=>row.querySelector('button:not(.tree-toggle)').getBoundingClientRect();
const idOf = row=>row.dataset.taskId || row.dataset.id;

// Shows where a dragged row would land: a line at its level, the title or the row that would hold it,
// and the same thing in words beside the finger. Shared by the tasks, the notes and the goals.
export function createDropGuide(name,t){
    const badge = el('div','task-drag-badge'), line = el('div','drop-line'), where = el('span','');
    badge.setAttribute('aria-hidden','true');
    badge.append(el('b',''),where);
    badge.firstChild.textContent = name;
    line.hidden = true;
    document.body.append(line,badge);
    document.body.classList.add('is-dropping');
    let holder;
    function clear(){
        holder?.classList.remove('is-drop-parent');
        holder = null;
        line.hidden = true;
        where.textContent = '';
    }
    return {
        clear,
        remove(){ clear(); badge.remove(); line.remove(); document.body.classList.remove('is-dropping'); },
        // `elements`: the visible rows left in place, from top to bottom. `rows`: what they show.
        locate({elements,rows,moving,start,x,x0,y,step}){
            clear();
            badge.style.transform = `translate3d(${Math.max(8,Math.min(x+12,innerWidth-badge.offsetWidth-8))}px,${Math.max(0,y-badge.offsetHeight-14)}px,0)`;
            const at = elements.findIndex(row=>{ const box = row.getBoundingClientRect(); return y<box.top+box.height/2; });
            const next = at<0 ? elements.length : at;
            const [above,below] = [elements[next-1],elements[next]];
            // The heart of a row, as opposed to its edges.
            const over = [above,below].find(row=>{
                const box = row?.getBoundingClientRect();
                return box && Math.abs(y-box.top-box.height/2)<box.height/4;
            });
            const rtl = document.documentElement.dir==='rtl';
            return dropPlace(rows,moving,{above:above && idOf(above),below:below && idOf(below),over:over && idOf(over),
                start,shift:Math.trunc((x-x0)*(rtl ? -1 : 1)/step)});
        },
        show({elements,rows,place,plan}){
            const rtl = document.documentElement.dir==='rtl';
            const byId = new Map(rows.map(row=>[row.id,row])), shown = new Map(elements.map(row=>[idOf(row),row]));
            const {parentId,out,min,max,depth,into} = place;
            holder = shown.get(parentId);
            holder?.classList.add('is-drop-parent');
            const title = id=>(byId.get(id).name ?? byId.get(id).text).replace(/\s+/g,' ').trim().slice(0,40);
            const text = parentId ? t('Dans')+' · '+title(parentId) : out ? t('Hors de')+' · '+title(out) : '';
            // The arrows tell that moving sideways changes the level.
            const [less,more] = rtl ? ['→','←'] : ['←','→'];
            where.textContent = text && [!into && depth>min && less,text,!into && depth<max && more].filter(Boolean).join('  ');
            badge.dataset.inside = String(!!parentId);
            // A folded row stands for what it hides.
            let edge = plan.lineId;
            while(edge && !shown.has(edge)) edge = byId.get(edge)?.parentId;
            const row = shown.get(edge);
            if(!row) return;
            const peer = elements.find(item=>(byId.get(idOf(item))?.parentId || undefined)===parentId);
            const box = face(peer || holder || row), end = face(row);
            // The goals keep the full width at every level, the tasks of a day under a title only.
            const flush = holder?.dataset.taskId ? byId.get(parentId).kind==='separator' : !holder?.matches('.note-row');
            const offset = peer || flush ? 0 : 24;
            const left = rtl ? box.left : box.left+offset, right = rtl ? box.right-offset : box.right;
            const outer = row.getBoundingClientRect();
            line.hidden = false;
            line.dataset.inside = String(!!parentId);
            line.style.width = Math.max(24,right-left)+'px';
            line.style.transform = `translate3d(${left}px,${(plan.before ? Math.min(outer.top,end.top)-3 : Math.max(outer.bottom,end.bottom)+1)}px,0)`;
        }
    };
}
