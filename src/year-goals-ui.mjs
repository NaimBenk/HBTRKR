import { yearRows, yearCount } from './year-goals.mjs';

// The year page and the reports paint goals alike: a title over its group, and the
// tasks' own button for everything that can be checked. Rows are updated in place.
export function createYearGoalsUI({t,read,setContent,setTitle,check,open}){
    const progress = rows => { const {done,total} = yearCount(rows); return done+' / '+total; };

    function paintRow(row,item,rows,compact){
        const button = row.querySelector('button:not(.tree-toggle)');
        const {goal,group,key} = item;
        row.classList.toggle('task-separator-row',group);
        row.classList.toggle('task-section-row',group);
        row.classList.toggle('is-important',!group && !!goal.important);
        button.parentElement.classList.toggle('task-separator-main',group && !compact);
        button.className = 'goal-copy '+(compact ? group ? 'compact-task-separator task-separator-line' : 'compact-task'
            : group ? 'mobile-task-separator' : 'mobile-task-button px-4 py-3 rounded-full border transition text-xl font-semibold');
        if(group){
            delete button.dataset.status;
            const {done,total} = yearCount(rows,key);
            setTitle(button,goal.text);
            if(total){
                const count = document.createElement('bdi');
                count.className = 'goal-count';
                count.textContent = done+'/'+total;
                count.toggleAttribute('data-complete',done===total);
                button.firstChild.append(' ',count);
                button.setAttribute('aria-label',button.getAttribute('aria-label')+' '+done+' / '+total);
            }
        } else {
            button.dataset.status = goal.done ? 'done' : 'pending';
            button.classList.toggle('is-important',!!goal.important);
            setContent(button,{name:goal.text,status:button.dataset.status,important:goal.important});
        }
    }
    function paint(list,year,compact=false){
        const rows = yearRows(read(),year);
        const byKey = new Map(rows.map(item=>[item.key,item]));
        for(const row of list.children){
            const item = byKey.get(row.dataset.id);
            if(item) paintRow(row,item,rows,compact);
        }
    }

    // Reports: the same goals, checkable, with the page one tap away for the rest.
    function panel(year,title,heading='h3'){
        const box = document.createElement('section');
        box.className = 'year-summary';
        const head = document.createElement('header');
        const name = document.createElement(heading);
        name.textContent = title;
        const count = document.createElement('bdi');
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'app-button app-button--compact no-export';
        edit.textContent = t('Modifier');
        edit.setAttribute('aria-label',t('Modifier les objectifs'));
        edit.onclick = ()=>open(year);
        head.append(name,count,edit);
        const list = document.createElement('ol');
        list.className = 'compact-task-list';
        const empty = document.createElement('p');
        empty.className = 'frost-muted';
        empty.textContent = t('Aucun objectif pour cette année.');
        box.append(head,empty,list);
        box.refreshGoals = ()=>{
            const rows = yearRows(read(),year);
            const keys = rows.map(row=>row.key+row.depth).join();
            if(list.dataset.keys!==keys){
                list.dataset.keys = keys;
                list.replaceChildren(...rows.map(item=>{
                    const row = document.createElement('li');
                    row.className = 'compact-task-row';
                    row.dataset.id = item.key;
                    row.classList.toggle('is-subtask',item.depth>0);
                    row.dataset.depth = item.depth;
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.onclick = ()=>button.dataset.status ? check(item.key,button) : open(year);
                    row.append(button);
                    return row;
                }));
            }
            count.textContent = progress(rows);
            count.hidden = !rows.length;
            empty.hidden = !!rows.length;
            paint(list,year,true);
        };
        box.refreshGoals();
        return box;
    }
    function refresh(year){
        for(const section of document.querySelectorAll('.goal-notes')) if(!year || section.dataset.month===year) section.paintGoals();
        // The picture being exported is a plain copy of the report: nothing to refresh in it.
        for(const section of document.querySelectorAll('.year-summary')) section.refreshGoals?.();
    }
    return {paint,panel,refresh};
}
