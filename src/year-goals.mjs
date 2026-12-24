import { orderedNotes } from './notebook.mjs';
import { repairTaskParents } from './task-tree.mjs';

// Yearly goals are edited like a notebook but stored one key per goal
// ("2027-<id>"), so two devices can change different goals without conflict.
// A goal with something below it is a title: it is neither checked nor counted.
const rank = goal => goal.order ?? goal.created;
const optional = (value,check) => value===undefined || check(value);
const flag = value => typeof value==='boolean';

export function validYearGoals(goals){
    return !!goals && typeof goals==='object' && !Array.isArray(goals) &&
        Object.entries(goals).every(([key,g])=>/^\d{4}-[\w-]{1,128}$/.test(key) &&
            typeof g?.text==='string' && g.text.trim() && g.text.length<=200 && flag(g.done) &&
            Number.isSafeInteger(g.created) && optional(g.order,Number.isSafeInteger) && optional(g.important,flag) &&
            // false: reached, but kept off the achievements.
            optional(g.trophy,flag) &&
            optional(g.kind,value=>value==='separator') && optional(g.parent,value=>typeof value==='string'));
}

const keysOf = (goals,year) => Object.keys(goals).filter(key=>key.startsWith(year+'-'));

// The notes' own shape, so the same gestures, folding and moves apply.
export function goalNotes(goals = {},year){
    const list = keysOf(goals,year)
        .sort((a,b)=>rank(goals[a])-rank(goals[b]) || goals[a].created-goals[b].created || a.localeCompare(b))
        .map(id=>{
            const {text,done,important,kind,parent} = goals[id];
            return {id,text,done,...(important ? {important} : {}),...(kind ? {kind} : {}),...(parent ? {parentId:parent} : {})};
        });
    // Another device may have deleted or moved the title in the meantime.
    repairTaskParents(list);
    return orderedNotes(list);
}

export function yearRows(goals,year){
    const list = goalNotes(goals,year);
    const parents = new Map(list.map(note=>[note.id,note.parentId || null]));
    const titles = new Set(parents.values());
    return list.map(note=>{
        const parent = parents.get(note.id);
        return {key:note.id,goal:goals[note.id],group:note.kind==='separator' || titles.has(note.id),parent,
            depth:parent ? parents.get(parent) ? 2 : 1 : 0};
    });
}

// Every goal reached, latest year first, in the order of its page.
export function yearTrophies(goals = {}){
    const years = [...new Set(Object.keys(goals).map(key=>key.slice(0,4)))].sort().reverse();
    return years.flatMap(year=>yearRows(goals,year).filter(({group,goal})=>!group && goal.done)
        .map(({key,goal})=>({id:key,title:goal.text,year,...(goal.trophy === false ? {hidden:true} : {})})));
}

export function yearCount(rows,title){
    const parents = new Map(rows.map(row=>[row.key,row.parent]));
    const inside = key=>{
        for(let parent = parents.get(key);parent;parent = parents.get(parent)) if(parent===title) return true;
        return false;
    };
    const items = rows.filter(row=>!row.group && (title===undefined || inside(row.key)));
    return {done:items.filter(row=>row.goal.done).length,total:items.length};
}

// Keep the ranks of the longest run already in order: moving one goal writes one goal.
function ranks(ids,goals,now){
    const known = ids.map(id=>goals[id] ? rank(goals[id]) : null);
    const best = ids.map(()=>0), from = ids.map(()=>-1);
    let last = -1;
    for(let i=0;i<ids.length;i++){
        if(known[i]===null) continue;
        best[i] = 1;
        for(let j=0;j<i;j++) if(best[j] && known[j]<known[i] && best[j]>=best[i]){ best[i] = best[j]+1; from[i] = j; }
        if(last<0 || best[i]>best[last]) last = i;
    }
    const result = ids.map(()=>null);
    for(let i=last;i>=0;i=from[i]) result[i] = known[i];
    for(let i=0;i<ids.length;i++){
        if(result[i]!==null) continue;
        let end = i;
        while(end<ids.length && result[end]===null) end++;
        const count = end-i;
        const before = i ? result[i-1] : null, after = end<ids.length ? result[end] : null;
        let start, step = 1;
        if(after===null) start = Math.max(now,(before ?? now-1)+1);
        else if(before===null) start = after-count;
        else {
            step = Math.floor((after-before)/(count+1));
            if(step<1){
                const base = Math.min(...known.filter(value=>value!==null));
                return ids.map((_,index)=>base+index*1000);
            }
            start = before+step;
        }
        for(let k=0;k<count;k++) result[i+k] = start+k*step;
    }
    return result;
}

// Only the goals that changed, for a write that merges with other devices.
export function goalPatch(goals = {},year,list,now = Date.now()){
    const patch = {};
    const rows = list.map(note=>({...note,text:note.text.trim().replace(/\s+/g,' ')})).filter(note=>note.text);
    const ids = new Set(rows.map(note=>note.id));
    for(const key of keysOf(goals,year)) if(!ids.has(key)) patch[key] = null;
    const order = ranks(rows.map(note=>note.id),goals,now);
    rows.forEach((note,index)=>{
        const old = goals[note.id];
        const created = old?.created ?? order[index];
        const goal = {text:note.text,done:!!note.done,created};
        if(order[index]!==created) goal.order = order[index];
        if(ids.has(note.parentId)) goal.parent = note.parentId;
        if(note.important) goal.important = true;
        if(note.kind) goal.kind = note.kind;
        if(old?.trophy === false) goal.trophy = false;
        if(!old || ['text','done','order','parent','important','kind'].some(key=>old[key]!==goal[key])) patch[note.id] = goal;
    });
    return patch;
}

export function applyGoalPatch(goals,patch){
    const next = {...goals,...patch};
    for(const [key,goal] of Object.entries(patch)) if(!goal) delete next[key];
    return next;
}
