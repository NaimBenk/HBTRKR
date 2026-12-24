// Yearly goals are stored one key per goal ("2027-<id>"), so two devices can
// edit different goals without conflict. A goal with children is only the title
// of its group: it has no checkbox and never counts in the total.
const rank = goal => goal.order ?? goal.created;
const optional = (value,check) => value===undefined || check(value);

export function validYearGoals(goals){
    return !!goals && typeof goals==='object' && !Array.isArray(goals) &&
        Object.entries(goals).every(([key,g])=>/^\d{4}-[\w-]{1,128}$/.test(key) &&
            typeof g?.text==='string' && g.text.trim() && g.text.length<=200 && typeof g.done==='boolean' &&
            Number.isSafeInteger(g.created) && optional(g.order,Number.isSafeInteger) &&
            optional(g.parent,value=>typeof value==='string'));
}

// Another device may have deleted or indented the title in the meantime. Follow
// the links up to a surviving root, and promote the goal if there is none.
function rootOf(goals,key){
    let current = goals[key]?.parent, found = null;
    for(const seen = new Set([key]);current && Object.hasOwn(goals,current);current = goals[current].parent){
        if(seen.has(current) || current.slice(0,5)!==key.slice(0,5)) return null;
        seen.add(current);
        found = current;
    }
    return found;
}

function tree(goals,year){
    const keys = Object.keys(goals).filter(key=>key.startsWith(year+'-'))
        .sort((a,b)=>rank(goals[a])-rank(goals[b]) || goals[a].created-goals[b].created || a.localeCompare(b));
    const roots = [], children = new Map();
    for(const key of keys){
        const root = rootOf(goals,key);
        if(!root){ roots.push(key); continue; }
        if(!children.has(root)) children.set(root,[]);
        children.get(root).push(key);
    }
    return {roots,children};
}

export function yearRows(goals = {},year){
    const {roots,children} = tree(goals,year);
    return roots.flatMap(key=>{
        const inside = children.get(key) || [];
        return [
            {key,goal:goals[key],group:inside.length>0,parent:null},
            ...inside.map(child=>({key:child,goal:goals[child],group:false,parent:key}))
        ];
    });
}

export function yearCount(rows,parent){
    const items = rows.filter(row=>!row.group && (parent===undefined || row.parent===parent));
    return {done:items.filter(row=>row.goal.done).length,total:items.length};
}

function withParent(goal,parent){
    const {parent:old,...rest} = goal;
    return parent ? {...rest,parent} : rest;
}

// Return only the changed keys. Siblings keep their stored rank unless there is
// no free integer left between the neighbours.
function place(goals,siblings,keys,index,parent){
    const patch = {};
    const others = siblings.filter(key=>!keys.includes(key));
    const before = index>0 ? rank(goals[others[index-1]]) : null;
    const after = index<others.length ? rank(goals[others[index]]) : null;
    const gap = keys.length+1;
    let start, step;
    if(after===null){ start = before ?? rank(goals[keys[0]])-1; step = 1; }
    else if(before===null){ start = after-gap; step = 1; }
    else { start = before; step = Math.floor((after-before)/gap); }
    if(step<1){
        const order = [...others.slice(0,index),...keys,...others.slice(index)];
        const base = Math.min(...order.map(key=>rank(goals[key])));
        order.forEach((key,i)=>{
            patch[key] = {...(keys.includes(key) ? withParent(goals[key],parent) : goals[key]),order:base+i*1000};
        });
        return patch;
    }
    keys.forEach((key,i)=>{ patch[key] = {...withParent(goals[key],parent),order:start+step*(i+1)}; });
    return patch;
}

// Drop a goal beside another one, or inside its group with a horizontal drag.
export function dropGoal(goals,key,anchor,{before=false,indent=false} = {}){
    const {roots,children} = tree(goals,key.slice(0,4));
    const own = children.get(key) || [];
    if(!goals[key] || !goals[anchor] || anchor===key || own.includes(anchor)) return null;
    const anchorRoot = rootOf(goals,anchor);
    const parent = anchorRoot || (indent ? anchor : null);
    if(parent===key) return null;
    if(parent){
        const siblings = (children.get(parent) || []);
        const others = siblings.filter(item=>item!==key);
        const index = anchorRoot ? others.indexOf(anchor)+Number(!before) : others.length;
        // A group joining another group brings its goals to the same level.
        return place(goals,siblings,[key,...own],index,parent);
    }
    const others = roots.filter(item=>item!==key);
    return place(goals,roots,[key],others.indexOf(anchor)+Number(!before),null);
}

export function indentGoal(goals,key){
    const {roots} = tree(goals,key.slice(0,4));
    const index = roots.indexOf(key);
    return index>0 ? dropGoal(goals,key,roots[index-1],{indent:true}) : null;
}

export function outdentGoal(goals,key){
    const parent = rootOf(goals,key);
    if(!parent) return null;
    const {roots} = tree(goals,key.slice(0,4));
    return place(goals,roots,[key],roots.indexOf(parent)+1,null);
}

export function stepGoal(goals,key,direction){
    const {roots,children} = tree(goals,key.slice(0,4));
    const siblings = children.get(rootOf(goals,key)) || roots;
    const target = siblings[siblings.indexOf(key)+(direction==='up' ? -1 : 1)];
    return target ? dropGoal(goals,key,target,{before:direction==='up'}) : null;
}

// Removing a title keeps the goals of its group.
export function removeGoal(goals,key){
    const {roots,children} = tree(goals,key.slice(0,4));
    const inside = children.get(key);
    if(!inside) return {[key]:null};
    const others = roots.filter(item=>item!==key);
    return {...place(goals,others,inside,roots.indexOf(key),null),[key]:null};
}

// One goal per line. A leading dash groups it under the previous title.
export function addGoals(goals,year,input,makeId,now = Date.now()){
    const {roots} = tree(goals,year);
    const patch = {};
    let title = roots.at(-1);
    let order = Math.max(now,...Object.keys(goals).filter(key=>key.startsWith(year+'-')).map(key=>rank(goals[key])+1));
    for(const line of input.split(/\r?\n/)){
        const child = /^\s*[-–•]/.test(line);
        const text = line.replace(/^\s*[-–•]+/,'').trim().replace(/\s+/g,' ').slice(0,200);
        if(!text) continue;
        const key = year+'-'+makeId();
        patch[key] = {text,done:false,created:order++,...(child && title ? {parent:title} : {})};
        if(!patch[key].parent) title = key;
    }
    return patch;
}

export function applyGoalPatch(goals,patch){
    const next = {...goals,...patch};
    for(const [key,goal] of Object.entries(patch)) if(!goal) delete next[key];
    return next;
}
