import { encodeNestedParents } from './task-tree.mjs';

// https://firebase.google.com/docs/firestore/storage-size
// Leave space for the document path, metadata and concurrent changes.
const budget = 1_000_000;
function stringSize(text){
    let bytes = 1;
    for(let i=0;i<text.length;i++){
        const code = text.codePointAt(i);
        bytes += code<128 ? 1 : code<2048 ? 2 : code<65536 ? 3 : 4;
        if(code>65535) i++;
    }
    return bytes;
}

export function storageBytes(value){
    if(typeof value === 'string') return stringSize(value);
    if(typeof value === 'number') return 8;
    if(!value || typeof value !== 'object') return 1;
    if(Array.isArray(value)) return value.reduce((size,item)=>size+storageBytes(item),0);
    let size = 32;
    for(const key of Object.keys(value)) size += stringSize(key)+storageBytes(value[key]);
    return size;
}

export function exceedsBudget(next,previous){
    const size = storageBytes(next);
    return size > budget && size > storageBytes(previous);
}

export function checkStorage(before,after){
    // Expanded rows are larger in normal use. Only build a second wire image
    // near the limit, including compatibility maps for nested items.
    if(storageBytes(after) < budget/2) return;
    if(exceedsBudget(encodeDocument(after),encodeDocument(before))) throw new RangeError('calendar-full');
}

// Only omit defaults restored by every v4 reader. Backups and the offline
// journal keep the expanded model, including explicit statuses and flags.
function compactTask(task){
    const row = {...task};
    if(row.kind === 'task') delete row.kind;
    if(row.status === 'pending') delete row.status;
    if(row.important === false) delete row.important;
    if(row.groupBreakBefore === false) delete row.groupBreakBefore;
    if(row.rolloverFromId === null) delete row.rolloverFromId;
    if(row.rolloverRootId === null) delete row.rolloverRootId;
    return row;
}

export function encodeDocument(source){
    const data = {...source};
    const periods = data.habits.filter(h=>h.periods?.length);
    if(data.habitPeriods || periods.length){
        data.habitPeriods = Object.fromEntries(periods.map(h=>[h.id,h.periods]));
    }
    data.habits = data.habits.map(({periods,...habit})=>{
        for(const key of ['daysOfWeek','dayOfMonth','everyXDays']){
            if(habit[key] === null) delete habit[key];
        }
        return habit;
    });
    encodeNestedParents(data);
    data.tasks = data.tasks.map(compactTask);
    return data;
}

// Replace a changed bucket (one day, notebook, job, etc.) as a unit.
// Never interpolate user text such as habit names into a field path.
const buckets = new Set(['completions','dayColors','taskRolloverSkips','monthlyNotes',
    'work','yearGoals','episodes','monthlyGoals','habitPeriods','nestedParents']);
export function documentPatch(before,after,equal,deleteField){
    const patch = {};
    for(const [field,value] of Object.entries(after)){
        const old = before[field];
        if(equal(old,value)) continue;
        if(buckets.has(field) && old && value && !Array.isArray(old) && !Array.isArray(value)){
            const keys = Object.keys(value).filter(key=>!Object.hasOwn(old,key) || !equal(old[key],value[key]));
            const removed = Object.keys(old).filter(key=>!Object.hasOwn(value,key));
            const count = keys.length + removed.length;
            if(count && count<=64 && (!removed.length || deleteField) && Object.keys(value).length
                && [...keys,...removed].every(key=>/^[a-zA-Z0-9_-]{1,128}$/.test(key))){
                for(const key of keys) patch[field+'.'+key] = value[key];
                for(const key of removed) patch[field+'.'+key] = deleteField();
                continue;
            }
        }
        // Full replacement also handles clearing the last entry and unsafe keys.
        patch[field] = value;
    }
    return patch;
}

export function storageBreakdown(source){
    const doc=encodeDocument(source),size=storageBytes(doc);
    const groups=[];
    let other=size;
    for(const [name,fields] of [
        ['Tâches',['tasks','taskRolloverSkips']],
        ['Habitudes',['habits','habitPeriods','completions']],
        ['Notes',['monthlyNotes','permanentNotes','temporaryNotes']],
        ['Salaire et planning',['work']],
        ['Objectifs',['monthlyGoals','yearGoals']]
    ]){
        const bytes=fields.reduce((sum,key)=>sum+(key in doc ? stringSize(key)+storageBytes(doc[key]) : 0),0);
        other-=bytes;
        if(bytes) groups.push([name,bytes]);
    }
    groups.push(['Autres données',other]);
    return {size,limit:budget,groups:groups.sort((a,b)=>b[1]-a[1])};
}
