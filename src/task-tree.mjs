export function taskParent(task, byId){
    const parent = byId.get(task.parentId);
    return parent && parent.id !== task.id && parent.date === task.date
        && parent.kind === 'task' && task.kind === 'task' && !parent.parentId ? parent : null;
}

export function repairTaskParents(tasks){
    const byId = new Map(tasks.map(task => [task.id, task]));
    const invalid = tasks.filter(task => task.parentId && !taskParent(task, byId));
    for(const task of invalid) delete task.parentId;
}

export function groupTaskRows(tasks){
    const byId = new Map(tasks.map(task => [task.id, task]));
    const roots = [], children = new Map();
    for(const task of tasks){
        const parent = taskParent(task, byId);
        if(!parent){ roots.push(task); continue; }
        if(!children.has(parent.id)) children.set(parent.id, []);
        children.get(parent.id).push(task);
    }
    return roots.flatMap(task => [task, ...(children.get(task.id) || [])]);
}

export function selectedTaskGroup(tasks, ids){
    return tasks.filter(task => ids.has(task.id) || ids.has(task.parentId));
}

export function duplicateTaskGroup(tasks, ids, date, makeId){
    const group = selectedTaskGroup(tasks, ids);
    const newIds = new Map(group.map(task => [task.id, makeId()]));
    return group.map(({ parentId, ...task }) => ({
        ...task, id:newIds.get(task.id), date, status:'pending',
        rolloverFromId:null, rolloverRootId:null,
        ...(newIds.has(parentId) ? { parentId:newIds.get(parentId) } : {})
    }));
}

export function parseTaskLines(text){
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    if(lines.length > 1 && lines.at(-1) === '') lines.pop();
    let parentIndex = null;
    return lines.map((line, index) => {
        const name = line.trim().replace(/[ \t]+/g, ' ');
        if(!name || name.startsWith('.')){
            parentIndex = null;
            return { kind:'separator', name:name.slice(1).trim() };
        }
        if(name.startsWith('-')){
            const childName = name.slice(1).trim();
            return { kind:'task', name:childName, parentIndex };
        }
        parentIndex = index;
        return { kind:'task', name };
    });
}

export function planTaskDrop(tasks, ids, anchorId, { before = false, indent = false, destination = null } = {}){
    const moving = selectedTaskGroup(tasks, ids);
    const movingIds = new Set(moving.map(task => task.id));
    const remaining = destination ?? tasks.filter(task => !movingIds.has(task.id));
    const anchor = remaining.find(task => task.id === anchorId);
    if(!moving.length || (!anchor && !(destination && !remaining.length))) return null;

    let parentId;
    let lineTask = anchor;
    if(indent){
        if(before || !anchor || anchor.kind === 'separator'
            || moving.some(task => task.kind === 'separator' || movingIds.has(task.parentId))) return null;
        parentId = anchor.parentId || anchor.id;
    } else if(anchor){
        const rootId = anchor.parentId || anchor.id;
        lineTask = before ? remaining.find(task => task.id === rootId)
            : remaining.findLast(task => task.id === rootId || task.parentId === rootId);
    }

    const insertion = lineTask ? remaining.indexOf(lineTask) + (before ? 0 : 1) : 0;
    const moved = moving.map(task => ({
        task, parentId:movingIds.has(task.parentId) ? task.parentId : parentId
    }));
    return {
        order:[...remaining.slice(0, insertion), ...moving, ...remaining.slice(insertion)].map(task => task.id),
        moved, lineId:lineTask?.id, before, indent
    };
}

export function planTreeStep(rows, ids, direction, drop = planTaskDrop){
    const moving = rows.filter(row => ids.has(row.id) && !ids.has(row.parentId));
    if(!moving.length) return null;
    const first = moving[0], last = moving.at(-1);
    const up = direction === 'up';
    const reference = up ? first : last;
    const skip = row => ids.has(row.id) || ids.has(row.parentId);
    if(direction === 'indent'){
        if(first.parentId) return drop(rows,ids,first.parentId);
        const previous = rows.slice(0,rows.indexOf(first)).findLast(row => !skip(row));
        return previous && drop(rows,ids,previous.id,{indent:true});
    }
    const candidates = up ? rows.slice(0,rows.indexOf(first)).reverse() : rows.slice(rows.indexOf(last)+1);
    const target = candidates.find(row => !skip(row) && row.parentId === reference.parentId);
    if(!target) return null;
    if(reference.parentId && up){
        const before = rows.slice(0,rows.indexOf(target)).findLast(row => !skip(row));
        return before && drop(rows,ids,before.id,{indent:true});
    }
    return drop(rows,ids,target.id,{before:up,indent:!!reference.parentId});
}
