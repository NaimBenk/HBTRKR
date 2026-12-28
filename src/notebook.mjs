import { shortId, parseTaskLines, groupTaskRows, planTaskDrop, planTreeStep } from './task-tree.mjs';

export function parseNotes(input, reflection = false, makeId = shortId){
    if(!input.trim() && (reflection || !/[\r\n]/.test(input))) return [];
    if(reflection) return [{id:makeId(),text:input.trim(),kind:'reflection'}];
    const notes = [];
    for(const {kind,name,parentIndex} of parseTaskLines(input)){
        const note = {id:makeId(), text:name};
        if(kind === 'separator' || !name) note.kind = 'separator';
        if(name && Number.isInteger(parentIndex)) note.parentId = notes[parentIndex].id;
        notes.push(note);
    }
    return notes;
}

// Adapt the common tree layout without persisting task status or a fictitious day.
export function orderedNotes(list){
    const roots = list.map(note => {
        if(note.kind !== 'reflection' || !note.parentId) return note;
        const {parentId,...root} = note;
        return root;
    });
    const partition = [...roots.filter(note=>note.kind !== 'reflection'),...roots.filter(note=>note.kind === 'reflection')];
    return groupTaskRows(partition.map(note => ({...note,kind:note.kind === 'separator' ? 'separator' : 'task',note})))
        .map(row => row.note);
}

// What was flagged in the monthly notebooks of a year. A title is never flagged.
export function flaggedNotes(notes,year){
    return Object.keys(notes).filter(key=>key.startsWith(year+'-')).sort().map(key=>[key,
        orderedNotes(notes[key]).filter(note=>note.important && note.kind !== 'separator' && note.text.trim())]).filter(([,list])=>list.length);
}

export function noteDrop(list, ids, anchor, options){
    const ordered = orderedNotes(list);
    const rows = ordered.map(note => ({...note,kind:note.kind === 'separator' ? 'separator' : 'task'}));
    const plan = planTaskDrop(rows,ids,anchor,options);
    if(!plan) return null;
    const entries = new Map(ordered.map(note => [note.id,note]));
    if(plan.indent && (plan.moved.some(({task})=>entries.get(task.id).kind === 'reflection')
        || entries.get(plan.moved[0].parentId)?.kind === 'reflection')) return null;
    for(const {task,parentId} of plan.moved){
        const note = {...entries.get(task.id)};
        if(parentId) note.parentId = parentId;
        else delete note.parentId;
        entries.set(task.id,note);
    }
    const next = plan.order.map(id=>entries.get(id));
    // Reject a drop outside its section, instead of snapping it back after save.
    if(orderedNotes(next).some((item,index)=>item.id !== plan.order[index])) return null;
    return {...plan,list:next};
}

export function noteStep(list, ids, direction){
    return planTreeStep(orderedNotes(list),ids,direction,noteDrop);
}

export function withoutNote(list, id){
    // Deleting a parent keeps the text of its children.
    const parent = list.find(note=>note.id === id)?.parentId;
    return list.filter(note => note.id !== id).map(note => {
        if(note.parentId !== id) return note;
        if(parent) return {...note,parentId:parent};
        const {parentId,...root} = note;
        return root;
    });
}
