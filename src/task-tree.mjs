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
