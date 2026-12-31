// Twelve letters and digits: as unique in practice as a 36-character UUID (62^12
// combinations) for a third of the room, in every task, note and link to it.
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function shortId(){
    let id = '';
    // Skip the last bytes so that every character is equally likely.
    while(id.length < 12) for(const byte of crypto.getRandomValues(new Uint8Array(16))){
        if(byte < 248 && id.length < 12) id += letters[byte%62];
    }
    return id;
}

// Both notebooks and task lists allow two levels below a root. A bounded
// walk also rejects cycles, missing links and parents on a different day.
const maxDepth = 2;
const isSpacer = row=>row.kind==='separator' && !(row.name ?? row.text)?.trim();
export function taskParent(task, byId){
    let current = task;
    for(let depth = 0; current.parentId; depth++){
        const parent = byId.get(current.parentId);
        if(depth >= maxDepth || !parent || parent.date !== task.date ||
            isSpacer(parent) || isSpacer(current)) return null;
        current = parent;
    }
    return byId.get(task.parentId) || null;
}

// v4 clients flatten a second level of tasks and reject it in notes.
// Keep only these extra links separately on the wire, scoped by notebook.
// Backups and local changes always use ordinary parentId links.
export function encodeNestedParents(data){
    const links = {};
    function encode(rows,scope){
        const children = new Set(rows.filter(row=>row.parentId).map(row=>row.id));
        if(!children.size) return rows;
        return rows.map(row=>{
            if(!children.has(row.parentId)) return row;
            const {parentId,...flat} = row;
            links[scope+'/'+row.id] = parentId;
            return flat;
        });
    }
    data.tasks = encode(data.tasks,'tasks');
    if(data.temporaryNotes) data.temporaryNotes = encode(data.temporaryNotes,'temporary');
    if(data.permanentNotes) data.permanentNotes = encode(data.permanentNotes,'permanent');
    if(data.monthlyNotes){
        data.monthlyNotes = Object.fromEntries(Object.entries(data.monthlyNotes).map(([month,rows])=>[month,encode(rows,month)]));
    }
    if(data.nestedParents || Object.keys(links).length) data.nestedParents = links;
}

export function restoreNestedParents(rows,scope,links){
    if(!links) return;
    const byId = new Map(rows.map(row=>[row.id,row]));
    const parents = new Set(rows.map(row=>row.parentId));
    for(const row of rows){
        const parentId = links[scope+'/'+row.id];
        // An older device may have moved or deleted a member of this branch.
        if(!parentId || row.parentId || parents.has(row.id) || !byId.get(parentId)?.parentId) continue;
        if(taskParent({...row,parentId},byId)) row.parentId = parentId;
    }
}

export function repairTaskParents(tasks){
    const byId = new Map(tasks.map(task => [task.id, task]));
    // Promote immediate orphans first, keeping their own children attached.
    for(const task of tasks) if(task.parentId && !byId.has(task.parentId)) delete task.parentId;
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
    const rows = [];
    function append(row){
        rows.push(row);
        children.get(row.id)?.forEach(append);
    }
    roots.forEach(append);
    return rows;
}

export function selectedTaskGroup(tasks, ids){
    const moving = new Set(ids);
    // Keep source order even for a backup with a child before its parent.
    for(let depth = 0; depth < maxDepth; depth++){
        for(const row of tasks) if(moving.has(row.parentId)) moving.add(row.id);
    }
    return tasks.filter(task => moving.has(task.id));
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
    const parents = [];
    return lines.map((line, index) => {
        const name = line.trim().replace(/[ \t]+/g, ' ');
        if(!name || name==='.'){
            parents.length = 0;
            return { kind:'separator', name:name.slice(1).trim() };
        }
        const depth = name.startsWith('--') ? 2 : Number(name.startsWith('-'));
        const raw = name.slice(depth).trim();
        const heading = raw.startsWith('.');
        const title = heading ? raw.slice(1).trim() : raw;
        parents.length = depth;
        const parentIndex = parents[depth-1] ?? null;
        if(title && (!depth || parentIndex !== null)) parents[depth] = index;
        return { kind:heading?'separator':'task', name:title, ...(depth ? {parentIndex} : {}) };
    });
}

export function planTaskDrop(tasks, ids, anchorId, options = {}){
    const {before = false, indent = false, destination, depth = maxDepth} = options;
    const moving = selectedTaskGroup(tasks, ids);
    const movingIds = new Set(moving.map(task => task.id));
    const remaining = destination ?? tasks.filter(task => !movingIds.has(task.id));
    const byId = new Map(remaining.map(row => [row.id,row]));
    const anchor = byId.get(anchorId);
    if(!moving.length || (!anchor && !(destination && !remaining.length))) return null;

    if(anchor?.parentId && !taskParent(anchor,byId)) return null;
    let parentId = options.parentId;
    let lineTask = anchor;
    if(indent){
        if(before || !anchor || isSpacer(anchor)) return null;
        // A short drag nests at level one, a longer one at level two.
        let parent = anchor;
        while(parent.parentId && (depth === 1 || byId.get(parent.parentId)?.parentId)){
            parent = byId.get(parent.parentId);
        }
        parentId = parent.id;
    }
    if(anchor && anchor.id !== parentId){
        // Insert beside the entire branch, never between a parent and its children.
        while(lineTask.parentId && lineTask.parentId !== parentId) lineTask = byId.get(lineTask.parentId);
        if(!before) lineTask = selectedTaskGroup(remaining,new Set([lineTask.id])).at(-1);
    }
    const moved = moving.map(task => ({
        task, parentId:movingIds.has(task.parentId) ? task.parentId : parentId
    }));
    if(parentId){
        // Judged on the day of arrival: a parent holds only the rows of its own day.
        for(const {task,parentId} of moved) byId.set(task.id,{...task,parentId,date:anchor.date});
        if(moved.some(({task}) => !taskParent(byId.get(task.id),byId))) return null;
    }
    const insertion = lineTask ? remaining.indexOf(lineTask) + (before ? 0 : 1) : 0;
    return {
        order:[...remaining.slice(0, insertion), ...moving, ...remaining.slice(insertion)].map(task => task.id),
        moved, lineId:lineTask?.id, before, indent:!!parentId,
        depth:parentId ? (byId.get(parentId)?.parentId ? 2 : 1) : 0
    };
}

// Where a drag points, in the words of planTaskDrop(). Between two rows, the level of the dragged one
// is kept as far as its new neighbours allow, and moving sideways changes it. On the heart of a title,
// or of a row that already holds others, it goes inside, at the end.
export function dropPlace(rows, moving, {above, below, over, start = 0, shift = 0}){
    const byId = new Map(rows.map(row=>[row.id,row]));
    const lineage = id=>{ const list = []; for(let row = byId.get(id);row;row = byId.get(row.parentId)) list.unshift(row.id); return list; };
    const flat = row=>isSpacer(row) || row.kind==='reflection';
    const inside = new Map(moving.map(row=>[row.id,row]));
    const height = Math.max(0,...moving.map(row=>{ let depth = 0; while((row = inside.get(row.parentId))) depth++; return depth; }));
    const deepest = moving.some(flat) ? 0 : maxDepth-height;
    const holds = id=>byId.get(id).kind==='separator' ? !flat(byId.get(id)) : rows.some(row=>row.parentId===id);
    if(over && holds(over) && lineage(over).length<=deepest){
        const last = rows.findLast(row=>row.parentId===over);
        return {anchor:last?.id ?? over,before:false,parentId:over,depth:lineage(over).length,into:true};
    }
    if(!above) return {anchor:below,before:true,depth:0,min:0,max:0};
    const line = lineage(above);
    const max = Math.min(deepest,flat(byId.get(above)) ? 0 : line.length);
    const min = Math.min(max,below ? lineage(below).length-1 : 0);
    // Only a move sideways turns a plain row into a parent.
    const kept = Math.min(start,holds(above) ? line.length : line.length-1);
    const depth = Math.max(min,Math.min(max,kept+shift));
    // At the margin, the group just left behind, if any.
    const out = !depth && (line.length>1 || holds(line[0])) ? line[0] : undefined;
    return {anchor:above,before:false,parentId:line[depth-1],depth,min,max,out};
}

export function planTreeStep(rows, ids, direction, drop = planTaskDrop){
    const group = selectedTaskGroup(rows,ids);
    const movingIds = new Set(group.map(row => row.id));
    const moving = group.filter(row => !movingIds.has(row.parentId));
    if(!moving.length) return null;
    const first = moving[0];
    if(direction === 'outdent'){
        const parent = rows.find(row=>row.id === first.parentId);
        return parent ? drop(rows,ids,parent.id,{parentId:parent.parentId}) : null;
    }
    const up = direction === 'up' || direction === 'indent';
    const reference = up ? first : moving.at(-1);
    const candidates = up ? rows.slice(0,rows.indexOf(first)).reverse() : rows.slice(rows.indexOf(reference)+1);
    const target = candidates.find(row => !movingIds.has(row.id) && row.parentId === reference.parentId);
    if(!target) return null;
    if(direction === 'indent'){
        if(target.parentId && rows.find(row=>row.id === target.parentId)?.parentId) return null;
        // Stay in place: join the end of the group, not the slot under its title.
        const last = rows.findLast(row=>row.parentId === target.id && !movingIds.has(row.id));
        return last ? drop(rows,ids,last.id,{parentId:target.id}) : drop(rows,ids,target.id,{indent:true});
    }
    return drop(rows,ids,target.id,{before:up,parentId:reference.parentId});
}

export function treeActions(step){
    const actions = [['up','Monter'],['down','Descendre'],['indent','Indenter'],['outdent','Désindenter']];
    return actions.map(([name,label])=>[name,label,step(name)]);
}
