import { parseTaskLines, groupTaskRows, planTaskDrop } from './task-tree.mjs';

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
    const rows = orderedNotes(list);
    const moving = rows.filter(note => ids.has(note.id));
    if(!moving.length) return null;
    const first = moving[0], last = moving.at(-1);
    const up = direction === 'up';
    const reference = up ? first : last;
    const skip = note => ids.has(note.id) || ids.has(note.parentId);
    if(direction === 'indent'){
        if(first.parentId) return noteDrop(rows,ids,first.parentId);
        const previous = rows.slice(0,rows.indexOf(first)).findLast(note => !skip(note));
        return previous && noteDrop(rows,ids,previous.id,{indent:true});
    }
    const candidates = up ? rows.slice(0,rows.indexOf(first)).reverse() : rows.slice(rows.indexOf(last)+1);
    const target = candidates.find(note => !skip(note) && note.parentId === reference.parentId);
    if(!target) return null;
    if(reference.parentId && up){
        const before = rows.slice(0,rows.indexOf(target)).findLast(note => !skip(note));
        return before && noteDrop(rows,ids,before.id,{indent:true});
    }
    return noteDrop(rows,ids,target.id,{before:up,indent:!!reference.parentId});
}

export function withoutNote(list, id){
    // Deleting a parent keeps the text of its children.
    return list.filter(note => note.id !== id).map(note => {
        if(note.parentId !== id) return note;
        const {parentId,...root} = note;
        return root;
    });
}
