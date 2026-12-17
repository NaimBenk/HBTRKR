import { parseTaskLines, groupTaskRows, planTaskDrop, planTreeStep } from './task-tree.mjs';

export function parseNotes(input, reflection = false, makeId = () => crypto.randomUUID()){
    if(!input.trim()) return [];
    if(reflection) return [{id:makeId(),text:input.trim(),kind:'reflection'}];
    const notes = [];
    for(const {kind,name,parentIndex} of parseTaskLines(input)){
        const note = {id:makeId(), text:name};
        if(kind === 'separator' || !name) note.kind = 'separator';
        else if(Number.isInteger(parentIndex)) note.parentId = notes[parentIndex].id;
        notes.push(note);
    }
    return notes;
}

// Adapt the common tree layout without persisting task status or a fictitious day.
export function orderedNotes(list){
    return groupTaskRows(list.map(note => ({...note,kind:note.kind === 'separator' ? 'separator' : 'task',note})))
        .map(row => row.note);
}

export function noteDrop(list, ids, anchor, options){
    const rows = orderedNotes(list).map(note => ({...note,kind:note.kind === 'separator' ? 'separator' : 'task'}));
    const plan = planTaskDrop(rows,ids,anchor,options);
    if(!plan) return null;
    const entries = new Map(list.map(note => [note.id,note]));
    for(const {task,parentId} of plan.moved){
        const note = {...entries.get(task.id)};
        if(parentId) note.parentId = parentId;
        else delete note.parentId;
        entries.set(task.id,note);
    }
    return { ...plan, list:plan.order.map(id => entries.get(id)) };
}

export function noteStep(list, ids, direction){
    return planTreeStep(orderedNotes(list),ids,direction,noteDrop);
}

export function withoutNote(list, id){
    // Deleting a parent keeps the text of its children.
    return list.filter(note => note.id !== id).map(note => {
        if(note.parentId !== id) return note;
        const {parentId,...root} = note;
        return root;
    });
}
