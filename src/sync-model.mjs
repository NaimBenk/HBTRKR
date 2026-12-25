import { repairTaskParents, taskParent } from './task-tree.mjs';
import { documentPatch, encodeDocument, exceedsBudget, storageBytes } from './firestore-storage.mjs';

// Pure, replayable changes. A missing item in a stale device is never a deletion.
export const SYNC_DOCUMENT = 'fourpill-v3';
export const SYNC_VERSION = 3;
// Keep the existing document and pending queue. Only the writer contract changes.
export const WRITER_VERSION = 4;
export const supportsDocument = data => data._syncVersion === SYNC_VERSION &&
    (data._writerVersion === undefined || data._writerVersion === WRITER_VERSION);
export const clone = value => JSON.parse(JSON.stringify(value));
export function equal(a, b){
    if((a ?? null) === (b ?? null)) return true;
    if(!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const ak = Object.keys(a), bk = Object.keys(b);
    return ak.length === bk.length && ak.every(key => Object.hasOwn(b, key) && equal(a[key], b[key]));
}
const put = (object, key, value) => Object.defineProperty(object, key, { value, enumerable:true, writable:true, configurable:true });
const records = entries => Object.assign(Object.create(null), Object.fromEntries(entries));
export const habitId = habit => typeof habit.id === 'string' && habit.id ? habit.id : `legacy:${encodeURIComponent(String(habit.name).trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr-FR'))}`;

function withinSchedule(habit,date){
    return habit && (!habit.deletedAt || date < habit.deletedAt) &&
        (date >= habit.startDate || habit.periods?.some(p=>date >= p.startDate && date < p.deletedAt));
}

function model(data){
    const habits = records((data.habits || []).map(h => [habitId(h), { ...h, id:habitId(h) }]));
    const names = new Map(Object.values(habits).map(h => [h.name, h.id]));
    const completions = {};
    for(const [date, values] of Object.entries(data.completions || {})){
        for(const [name, status] of Object.entries(values)){
            if(names.has(name)) put(completions, JSON.stringify([date, names.get(name)]), status);
        }
    }
    const skips = {};
    for(const [date, ids] of Object.entries(data.taskRolloverSkips || {})){
        for(const id of ids) put(skips, JSON.stringify([date, id]), true);
    }
    const taskOrder = {};
    for(const task of data.tasks || []){
        taskOrder[task.date] ||= [];
        taskOrder[task.date].push(task.id);
    }
    // Share per-note merges and ordering, while keeping permanent notes in a
    // separate field on the wire so existing monthly clients preserve them.
    const notes = Object.create(null), noteOrder = {};
    const notebooks = Object.entries(data.monthlyNotes || {});
    if(data.temporaryNotes) notebooks.push(['temporary',data.temporaryNotes]);
    if(data.permanentNotes) notebooks.push(['permanent',data.permanentNotes]);
    for(const [month, list] of notebooks){
        noteOrder[month] = list.map(({id,...entry}) => {
            const key = month + '/' + id;
            notes[key] = { ...entry, month };
            return key;
        });
    }
    return { notes, noteOrder, habits, tasks:records((data.tasks || []).map(t => [t.id, t])),
        completions, skips, dayColors:data.dayColors || {}, monthlyGoals:data.monthlyGoals || {}, work:data.work || {}, episodes:data.episodes || {}, yearGoals:data.yearGoals || {},
        habitOrder:Object.keys(habits), taskOrder };
}

export function changesBetween(beforeData, afterData){
    const before = model(beforeData), after = model(afterData), changes = [];
    for(const table of ['habits', 'tasks', 'notes']){
        for(const id of new Set([...Object.keys(before[table]), ...Object.keys(after[table])])){
            const old = before[table][id], next = after[table][id];
            const listFor = (state, value) => table === 'habits' ? state.habitOrder
                : table === 'notes' ? state.noteOrder[value?.month] || [] : state.taskOrder[value?.date] || [];
            const previous = (state, value) => {
                const list = listFor(state, value);
                return list[list.indexOf(id)-1] || null;
            };
            if(!old || !next){
                changes.push({ kind:next ? 'add' : 'remove', table, id, before:old || null, after:next || null,
                    beforePrevious:previous(before, old), afterPrevious:previous(after, next) });
                continue;
            }
            for(const field of new Set([...Object.keys(old), ...Object.keys(next)])){
                if(equal(old[field], next[field])) continue;
                const change = { kind:'field', table, id, field, before:old[field] ?? null, after:next[field] ?? null };
                if(table === 'tasks' && field === 'date'){
                    change.beforePrevious = previous(before, old);
                    change.afterPrevious = previous(after, next);
                    change.beforeIndex = listFor(before, old).indexOf(id);
                    change.afterIndex = listFor(after, next).indexOf(id);
                }
                changes.push(change);
            }
        }
    }
    for(const table of ['completions', 'skips', 'dayColors', 'monthlyGoals', 'work', 'episodes', 'yearGoals']){
        for(const id of new Set([...Object.keys(before[table]), ...Object.keys(after[table])])){
            if(!equal(before[table][id], after[table][id])) changes.push({ kind:'value', table, id, before:before[table][id] ?? null, after:after[table][id] ?? null });
        }
    }
    // Only emit an order change if existing items actually moved, not on add/delete.
    const order = (table, id, old, next) => {
        const nextIds = new Set(next);
        const shared = new Set(old.filter(key => nextIds.has(key)));
        if(!equal(old.filter(key => shared.has(key)), next.filter(key => shared.has(key)))){
            changes.push({ kind:'order', table, id, before:old, after:next });
        }
    };
    order('habits', '', before.habitOrder, after.habitOrder);
    for(const date of new Set([...Object.keys(before.taskOrder), ...Object.keys(after.taskOrder)])){
        order('tasks', date, before.taskOrder[date] || [], after.taskOrder[date] || []);
    }
    for(const month of new Set([...Object.keys(before.noteOrder), ...Object.keys(after.noteOrder)])){
        order('notes', month, before.noteOrder[month] || [], after.noteOrder[month] || []);
    }
    return changes;
}

export function inverseChanges(changes){
    const inverses = [...changes].reverse().map(change => ({ ...change,
        kind:change.kind === 'add' ? 'remove' : change.kind === 'remove' ? 'add' : change.kind,
        restore:change.kind === 'remove', beforePrevious:change.afterPrevious ?? null, afterPrevious:change.beforePrevious ?? null,
        ...(change.afterIndex === undefined ? {} : { beforeIndex:change.afterIndex, afterIndex:change.beforeIndex }),
        before:change.after, after:change.before }));
    // Restore neighbours in their original order, so every insertion anchor
    // exists when undoing a bulk deletion/import (including separators).
    const restored = inverses.filter(change => change.kind === 'add');
    const ordered = [], remaining = [...restored];
    while(remaining.length){
        let index = remaining.findIndex(change => !remaining.some(other => other.table === change.table && other.id === change.afterPrevious));
        if(index < 0) index = 0;
        ordered.push(...remaining.splice(index, 1));
    }
    let index = 0;
    return inverses.map(change => change.kind === 'add' ? ordered[index++] : change);
}

export function applyChanges(source, changes, { optimistic = false } = {}){
    const next = model(clone(source)), conflicts = [];
    const accept = (current, change) => optimistic || equal(current, change.before) || equal(current, change.after);
    const flagged = new Set();
    const conflict = (change, reason) => {
        if(flagged.has(change)) return;
        flagged.add(change);
        conflicts.push(reason ? { ...change, reason } : change);
    };
    const taskMoves = new Map(changes.filter(change => change.table === 'tasks' && change.kind === 'field' && change.field === 'date')
        .map(change => [change.id, change]));
    const parentChanges = new Map(changes.filter(change => change.table === 'tasks' &&
        ((change.kind === 'field' && change.field === 'parentId') || (change.kind === 'add' && change.after.parentId)))
        .map(change => [change.id, change]));
    const hasUnseenCompletions = (hid, cutoff = '') => Object.entries(next.completions).some(([key, status]) => {
        const [date, habit] = JSON.parse(key);
        return habit === hid && date >= cutoff && !changes.some(change => change.table === 'completions'
            && change.id === key && change.after === null && equal(change.before, status));
    });
    // A name this batch is about to change is free for another habit of the same batch.
    const renames = changes.filter(change => change.table === 'habits' && change.kind === 'field' && change.field === 'name'
        && equal(next.habits[change.id]?.name, change.before));
    const leaving = new Set(renames.map(change => change.id));
    const nameTaken = (name, id) => Object.values(next.habits).some(habit => habit.id !== id && !leaving.has(habit.id)
        && habit.name.toLocaleLowerCase('fr-FR') === name.toLocaleLowerCase('fr-FR'));
    // Restore entities/definitions before their completions; apply skips before
    // rollover additions and order only after membership is settled.
    const priority = change => change.table === 'skips' ? 0 : ({ remove:1, add:2, field:3, value:4, order:5 })[change.kind];
    const ordered = [...changes].sort((a, b) => priority(a) - priority(b) || (a.afterIndex ?? -1) - (b.afterIndex ?? -1));
    for(const change of ordered){
        const { kind, table, id } = change;
        if(kind === 'order'){
            const byPeriod = table === 'notes' ? next.noteOrder : next.taskOrder;
            const current = table === 'habits' ? next.habitOrder : byPeriod[id] || [];
            const currentIds = new Set(current);
            const shared = new Set(change.before.filter(key => currentIds.has(key)));
            const currentShared = current.filter(key => shared.has(key));
            if(!optimistic && !equal(currentShared, change.before.filter(key => shared.has(key)))
                && !equal(currentShared, change.after.filter(key => shared.has(key)))){
                conflict(change); continue;
            }
            const desired = change.after.filter(key => currentIds.has(key));
            const movable = new Set(desired);
            let index = 0;
            const result = current.map(key => movable.has(key) ? desired[index++] : key);
            if(table === 'habits') next.habitOrder = result;
            else byPeriod[id] = result;
            continue;
        }
        const current = next[table][id];
        if(kind === 'add'){
            if(current){ if(!equal(current, change.after)) conflict(change); continue; }
            if(table === 'tasks' && change.after.rolloverFromId && !change.restore){
                const root = change.after.rolloverRootId || change.after.rolloverFromId;
                if(next.skips[JSON.stringify([change.after.date, root])]) continue;
                if(Object.values(next.tasks).some(t => t.date === change.after.date && (t.rolloverRootId || t.id) === root)) continue;
                const origin = next.tasks[change.after.rolloverFromId];
                if(!origin || origin.status !== 'later') continue;
            }
            if(table === 'habits' && nameTaken(change.after.name, id)){
                conflict(change); continue;
            }
            put(next[table], id, clone(change.after));
            const list = table === 'habits' ? next.habitOrder
                : table === 'notes' ? (next.noteOrder[change.after.month] ||= []) : (next.taskOrder[change.after.date] ||= []);
            const position = change.afterPrevious ? list.indexOf(change.afterPrevious) + 1 : 0;
            list.splice(position, 0, id);
        } else if(kind === 'remove'){
            if(!current) continue;
            if(!accept(current, change)){ conflict(change); continue; }
            if(!optimistic && table === 'habits' && hasUnseenCompletions(id)){ conflict(change); continue; }
            delete next[table][id];
        } else if(kind === 'field'){
            const placement = parentChanges.get(id) === change;
            if(!current){ conflict(change, placement ? 'task-missing' : undefined); continue; }
            if(!accept(current[change.field], change)){
                conflict(change, placement ? 'task-parent-changed' : undefined);
                continue;
            }
            if(!optimistic && table === 'habits' && change.field === 'deletedAt' && change.after
                && hasUnseenCompletions(id, change.after)){ conflict(change); continue; }
            if(table === 'habits' && change.field === 'name' && nameTaken(change.after, id)){
                conflict(change); continue;
            }
            if(taskMoves.get(id) === change && current.date !== change.after){
                next.taskOrder[current.date] = (next.taskOrder[current.date] || []).filter(key => key !== id);
                const destination = next.taskOrder[change.after] ||= [];
                const anchor = destination.indexOf(change.afterPrevious);
                const index = change.afterPrevious ? (anchor < 0 ? destination.length : anchor + 1) : 0;
                destination.splice(index, 0, id);
            }
            if(change.after === null) delete current[change.field];
            else put(current, change.field, clone(change.after));
        } else if(kind === 'value'){
            if(!accept(current, change)){ conflict(change); continue; }
            if(table === 'completions' && change.after !== null){
                const [date, hid] = JSON.parse(id), habit = next.habits[hid];
                if(!withinSchedule(habit,date)){
                    conflict(change);
                    continue;
                }
            }
            if(change.after === null) delete next[table][id];
            else put(next[table], id, clone(change.after));
        }
    }
    // Checks are stored by name: two habits must never end up sharing one.
    if(leaving.size){
        const names = Object.values(next.habits).map(habit => habit.name.toLocaleLowerCase('fr-FR'));
        if(new Set(names).size < names.length){
            for(const change of renames) conflict(change);
            return {data:clone(source),conflicts};
        }
    }
    // Undoing a historical insertion must not orphan a check made on another device.
    if(!optimistic){
        for(const change of changes){
            if(change.table !== 'habits' || change.field !== 'periods' || !change.before?.length) continue;
            const habit = next.habits[change.id];
            if(Object.keys(next.completions).some(key=>{
                const [date,id] = JSON.parse(key);
                return id === change.id && change.before.some(p=>date >= p.startDate && date < p.deletedAt)
                    && !withinSchedule(habit,date);
            })) conflict(change);
        }
    }
    // Changing schedules on resumption is indivisible, even when undoing it.
    if(conflicts.length && changes.some(change=>change.table === 'habits' && change.kind === 'field'
        && ['periods','startDate','mode','daysOfWeek','dayOfMonth','everyXDays'].includes(change.field))){
        return {data:clone(source),conflicts};
    }
    // A new habit and its monthly star are one action. Reject both if a
    // concurrent edit changed the plan, claimed the name or removed the habit.
    const planChanges = changes.filter(change => change.table === 'monthlyGoals');
    for(const change of planChanges){
        const previous = new Set((change.before?.entries || []).map(goal=>goal.habitId));
        for(const {habitId} of change.after?.entries || []){
            if(habitId && !previous.has(habitId) && !Object.hasOwn(next.habits,habitId)){
                conflict(change,'goal-habit-missing');
            }
        }
    }
    const removed = changes.filter(change=>change.table === 'habits' && change.kind === 'remove');
    if(removed.length){
        const linked = new Set(Object.values(next.monthlyGoals).flatMap(plan=>(plan?.entries || []).map(goal=>goal.habitId)));
        for(const change of removed) if(linked.has(change.id)) conflict(change,'habit-still-linked');
    }
    if(conflicts.length && (planChanges.length || conflicts.some(change=>change.reason === 'habit-still-linked'))){
        return {data:clone(source),conflicts};
    }
    // A notebook gesture (such as moving a selection with its children)
    // must not partially apply when another session changed a selected entry.
    if(conflicts.some(c => c.table === 'notes')) return {data:clone(source), conflicts};
    const habits = next.habitOrder.map(id => next.habits[id]).filter(Boolean);
    const tasks = [], used = new Set();
    for(const ids of Object.values(next.taskOrder)){
        for(const id of ids){ if(next.tasks[id] && !used.has(id)){ tasks.push(next.tasks[id]); used.add(id); } }
    }
    for(const task of Object.values(next.tasks)){ if(!used.has(task.id)) tasks.push(task); }
    // A group move is one action. A concurrent change to its placement must
    // never leave only part of the selection at the destination.
    if(taskMoves.size || parentChanges.size){
        const byId = new Map(tasks.map(task => [task.id, task]));
        for(const child of tasks){
            if(!child.parentId) continue;
            if(taskParent(child, byId)) continue;
            const grandparent = byId.get(child.parentId)?.parentId;
            const placement = taskMoves.get(child.id) || taskMoves.get(child.parentId) || taskMoves.get(grandparent)
                || parentChanges.get(child.id) || parentChanges.get(child.parentId) || parentChanges.get(grandparent);
            if(placement) conflict(placement, byId.has(child.parentId) ? 'task-parent-invalid' : 'task-parent-missing');
        }
        if(!optimistic && taskMoves.size){
            const destinations = new Set();
            for(const task of tasks){
                if(task.rolloverFromId && !taskMoves.has(task.id)) destinations.add(JSON.stringify([task.date, task.rolloverRootId]));
            }
            for(const [id, move] of taskMoves){
                const task = byId.get(id);
                if(task?.rolloverFromId && destinations.has(JSON.stringify([task.date, task.rolloverRootId]))) conflict(move);
            }
        }
        if(conflicts.length) return { data:clone(source), conflicts };
    }
    repairTaskParents(tasks);
    const completions = {}, taskRolloverSkips = {};
    for(const [key, value] of Object.entries(next.completions)){
        const [date, id] = JSON.parse(key), habit = next.habits[id];
        if(!habit) continue;
        completions[date] ||= {};
        put(completions[date], habit.name, value);
    }
    for(const key of Object.keys(next.skips)){
        const [date, root] = JSON.parse(key);
        taskRolloverSkips[date] ||= [];
        taskRolloverSkips[date].push(root);
    }
    const data = { ...source, habits, tasks, completions, taskRolloverSkips, dayColors:next.dayColors };
    if(source.monthlyNotes || source.temporaryNotes || source.permanentNotes || Object.keys(next.notes).length){
        if(source.monthlyNotes) data.monthlyNotes = {};
        if(source.temporaryNotes) data.temporaryNotes = [];
        if(source.permanentNotes) data.permanentNotes = [];
        for(const [month,ids] of Object.entries(next.noteOrder)){
            const list = ids.filter(key => next.notes[key]).map(key => {
                const {month:period, ...entry} = next.notes[key];
                return {id:key.slice(month.length+1), ...entry};
            });
            const byId = new Map(list.map(entry => [entry.id, entry]));
            for(const note of list){
                if(!note.parentId) continue;
                if(!taskParent(note,byId)){
                    const branch = [note.id,note.parentId,byId.get(note.parentId)?.parentId]
                        .filter(Boolean).map(id=>month+'/'+id);
                    const placement = changes.find(c => c.table === 'notes' && branch.includes(c.id));
                    if(placement) conflict(placement,'note-parent-invalid');
                    return {data:clone(source),conflicts};
                }
            }
            if(month === 'permanent' || month === 'temporary') data[month+'Notes'] = list;
            else if(list.length) (data.monthlyNotes ??= {})[month] = list;
        }
    }
    // Stopping a timer removes it and creates a shift together.
    if(conflicts.some(change=>change.table==='work')) return {data:clone(source),conflicts};
    if(source.work || Object.keys(next.work).length) data.work = next.work;
    if(source.yearGoals || Object.keys(next.yearGoals).length) data.yearGoals = next.yearGoals;
    if(source.episodes || Object.keys(next.episodes).length) data.episodes = next.episodes;
    if(source.monthlyGoals || Object.keys(next.monthlyGoals).length) data.monthlyGoals = next.monthlyGoals;
    return { data, conflicts };
}

export async function initializeDocument({ run, target, legacy, marker, normalize }){
    return run(async transaction => {
        const existing = await transaction.get(target);
        if(existing.exists()){
            if(!supportsDocument(existing.data())) throw new Error('unsupported-sync-version');
            return existing.data();
        }
        const migratedBefore = await transaction.get(marker);
        if(migratedBefore.exists()) throw new Error('sync-document-missing');
        // Never migrate an offline cache. The original document is retained.
        const source = await transaction.get(legacy);
        const migrated = encodeDocument({ ...normalize(source.exists() ? source.data() : {}), _syncVersion:SYNC_VERSION, _writerVersion:WRITER_VERSION, _rev:1 });
        transaction.set(target, migrated);
        transaction.set(marker, { version:SYNC_VERSION });
        return migrated;
    });
}

// Both reads and both writes share ONE Firestore transaction. Receipt high-water
// marks make a retry after a lost acknowledgement harmless, even weeks later.
export function isCheck(change){
    return (change.kind==='value' && ['completions','yearGoals','dayColors'].includes(change.table)) ||
        (change.kind==='field' && change.table==='tasks' && change.field==='status');
}

// A receipt may advance past multiple edits only when every edit succeeded.
// Never cross another tab or a sequence gap. Neighbouring independent checks are
// applied in one pass; any other edit gets its own, on top of the previous ones.
function groupedChanges(first,following){
    const groups=[];
    let seen=null, count=0;
    for(const entry of [first,...following.slice(0,19)]){
        if(entry.stream!==first.stream || entry.sequence!==first.sequence+count) break;
        const change=entry.changes[0], key=change?.table+'/'+change?.id;
        const check=entry.changes.length===1 && isCheck(change);
        if(check && seen && !seen.has(key)){
            seen.add(key);
            groups.at(-1).changes.push(change);
            groups.at(-1).count++;
        } else {
            seen=check ? new Set([key]) : null;
            groups.push({changes:[...entry.changes],count:1});
        }
        count++;
    }
    return groups;
}

export async function commitBatch({ run, target, receipt, batch, following=[], normalize, encode = encodeDocument, deleteField }){
    return run(async transaction => {
        const [snapshot,acknowledgement] = await Promise.all([transaction.get(target),transaction.get(receipt)]);
        if(!snapshot.exists()) throw new Error('sync-document-missing');
        const remote = snapshot.data();
        if(!supportsDocument(remote)) throw new Error('unsupported-sync-version');
        const receipted = acknowledgement.data()?.sequence || 0;
        if(receipted >= batch.sequence){
            const conflicts = acknowledgement.data().conflicts || [];
            if(receipted === batch.sequence) return {data:remote,conflicts};
            // A lost answer: every batch the receipt covers leaves the journal at once. The last
            // one is asked again when it had conflicts, so that they are still reported.
            const covered = groupedChanges(batch,following).reduce((sum,group)=>sum+group.count,0);
            return {data:remote,conflicts:[],accepted:Math.min(covered,receipted-batch.sequence+(conflicts.length ? 0 : 1))};
        }
        const baseline = normalize(remote);
        function prepare(next,conflicts=[]){
            if(equal(baseline,next)) return {data:remote,conflicts};
            const data=encode({...remote,...next,_syncVersion:SYNC_VERSION,
                _writerVersion:WRITER_VERSION,_rev:(remote._rev || 0)+1});
            // Another device may have filled the calendar since local admission.
            if(exceedsBudget(data,remote)) return {data:remote,conflicts:[{reason:'calendar-full'}]};
            return {data,conflicts};
        }
        // Stop at the first conflict: its own transaction records it for its gesture.
        let count=0, view=baseline;
        for(const group of groupedChanges(batch,following)){
            const step=applyChanges(view,group.changes);
            if(step.conflicts.length) break;
            view=step.data;
            count+=group.count;
        }
        let result=count>1 && prepare(view);
        if(!result || result.conflicts.length){
            count=1;
            const single=applyChanges(baseline,batch.changes);
            result=prepare(single.data,single.conflicts);
        }
        let {data,conflicts}=result;
        if(data!==remote) transaction.update(target,documentPatch(remote,data,equal,deleteField));
        if(storageBytes(conflicts)>1_000_000) conflicts = [{reason:'large-conflict'}];
        transaction.set(receipt,{sequence:batch.sequence+count-1,conflicts});
        return count>1 ? {data,conflicts,accepted:count} : {data,conflicts};
    });
}
