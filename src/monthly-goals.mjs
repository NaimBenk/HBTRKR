export function shiftMonth(month, offset){
    const [year, number] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, number - 1 + offset, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function normalizeMonthlyGoals(value){
    if(!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const months = {};
    for(const [month, plan] of Object.entries(value)){
        if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !plan || typeof plan !== 'object') continue;
        const entries = Array.isArray(plan.entries) ? plan.entries.filter(entry => entry && typeof entry.id === 'string'
            && /^[a-zA-Z0-9-]+$/.test(entry.id) && typeof entry.title === 'string' && entry.title.trim())
            .map(({id,title,habitId}) => ({id,title:title.trim().slice(0,200),
                ...(typeof habitId === 'string' && habitId ? {habitId} : {})})) : [];
        const review = Object.fromEntries(Object.entries(plan.review || {}).filter(([id, result]) => /^[a-zA-Z0-9-]+$/.test(id)
            && result && typeof result.success === 'boolean').map(([id,result]) => [id, {success:result.success, carry:result.carry === true}]));
        const dismissed = Array.isArray(plan.dismissed) ? plan.dismissed.filter(id => typeof id === 'string') : [];
        // Achievements the person took off the wall. The goal and its review stay.
        const hidden = Array.isArray(plan.hidden) ? plan.hidden.filter(id => typeof id === 'string') : [];
        months[month] = { configured:plan.configured === true, entries, review, ...(dismissed.length ? {dismissed} : {}), ...(hidden.length ? {hidden} : {}) };
    }
    return months;
}

export function hasHabitPeriod(habit,month){
    const from = month+'-01';
    if(habit.deletedAt && habit.deletedAt <= from) return false;
    const overlaps = p => p.startDate.slice(0,7) <= month &&
        (!p.deletedAt || (p.deletedAt > from && p.deletedAt > p.startDate));
    return overlaps(habit) || !!habit.periods?.some(overlaps);
}

// Archive and unstar as a single operation. An explicit dismissal prevents a
// reviewed goal from reappearing via carry from the previous month.
export function unstarFrom(plans,habit,month){
    if(!plans) return plans;
    const next = {...plans};
    const months = Object.keys(plans).filter(key=>key >= month);
    if(!months.includes(month)) months.push(month);
    const periods = goalsByMonth(plans,months.sort().at(-1)).periods;
    for(const key of months){
        const current = periods.get(key) || [];
        const keep = current.filter(g=>g.habitId ? g.habitId !== habit.id : g.title.toLocaleLowerCase('fr-FR') !== habit.name.toLocaleLowerCase('fr-FR'));
        if(keep.length === current.length) continue;
        const plan = updateGoals(plans[key],current,keep);
        const review = {...plan.review};
        for(const goal of current) if(!keep.includes(goal)) delete review[goal.id];
        next[key] = {...plan,review,configured:plans[key]?.configured === true};
    }
    return next;
}

// Permanently forget a habit: its stars, reviews and achievements, in every month.
export function forgetHabit(plans,habit){
    const name = habit.name.toLocaleLowerCase('fr-FR');
    const ids = new Set();
    for(const plan of Object.values(plans || {})) for(const entry of plan.entries || []){
        if(entry.habitId ? entry.habitId === habit.id : entry.title.toLocaleLowerCase('fr-FR') === name) ids.add(entry.id);
    }
    if(!ids.size) return plans;
    return Object.fromEntries(Object.entries(plans).map(([month,plan])=>{
        const next = {...plan,entries:(plan.entries || []).filter(entry=>!ids.has(entry.id)),
            review:Object.fromEntries(Object.entries(plan.review || {}).filter(([id])=>!ids.has(id)))};
        for(const key of ['dismissed','hidden']){
            const left = (plan[key] || []).filter(id=>!ids.has(id));
            if(left.length) next[key] = left;
            else delete next[key];
        }
        return [month,next];
    }));
}

export function goalsByMonth(plans, through, habits){
    const byId = new Map((habits || []).map(h=>[h.id,h]));
    const periods = new Map(), achievements = new Map();
    let previousMonth, previous = [];
    const months = new Set(Object.keys(plans));
    if(through){
        // A carried goal can be awaiting review in a month with no saved plan.
        for(const [month,plan] of Object.entries(plans)){
            if(month < through && Object.values(plan.review || {}).some(result=>result.carry)) months.add(shiftMonth(month,1));
        }
        months.add(through);
    }
    for(const month of [...months].sort()){
        if(through && month > through) break;
        const plan = plans[month];
        const carried = previousMonth === shiftMonth(month, -1) ? previous.filter(goal => goal.carry && !achievements.has(goal.id) && !plan?.dismissed?.includes(goal.id)) : [];
        const entries = new Map(carried.map(({success,carry,...goal}) => [goal.id,goal]));
        for(const entry of plan?.entries || []){
            // A late review can carry a habit already selected in the following month.
            const prior = entry.habitId && carried.find(goal => goal.habitId === entry.habitId);
            if(prior) entries.delete(prior.id);
            entries.set(entry.id,{...entry,streak:prior?.streak || entries.get(entry.id)?.streak || 0,
                ...(prior ? {carriedId:prior.id} : {})});
        }
        // Old releases could leave a star on an instantly archived habit.
        // Ignore zero-length schedules without editing the saved document.
        previous = [...entries.values()].filter(entry=>{
            const habit = byId.get(entry.habitId);
            return !habit || hasHabitPeriod(habit,month);
        }).map(({streak,...entry}) => {
            const {id,title} = entry;
            const result = plan?.review && Object.hasOwn(plan.review,id) ? plan.review[id] : undefined;
            const nextStreak = result?.success ? streak + 1 : result ? 0 : streak;
            if(nextStreak >= 3 && !achievements.has(id)) achievements.set(id,{id,title,month,streak:nextStreak,
                ...(plan.hidden?.includes(id) ? {hidden:true} : {})});
            const goal = {...entry,streak:nextStreak,success:result?.success ?? null,carry:result?.carry === true};
            if(carried.some(item=>item.id === id)) goal.carriedId = id;
            return goal;
        });
        periods.set(month,previous);
        previousMonth = month;
    }
    return {periods, achievements:[...achievements.values()].reverse()};
}
// The mirror of an achievement: a goal unticked three reviewed months in a row.
export function missedGoals(periods,period){
    const missed = new Map();
    let before = new Map(), last;
    for(const month of [...periods.keys()].sort()){
        const runs = new Map();
        for(const {title,habitId,success} of periods.get(month)){
            if(success!==false) continue;
            const key = habitId || title?.toLowerCase();
            const run = (last===shiftMonth(month,-1) && before.get(key) || 0)+1;
            runs.set(key,run);
            if(run>=3 && month.startsWith(period)) missed.set(key,title);
        }
        before = runs;
        last = month;
    }
    return [...missed.values()];
}
// Preserve manual reviews and the identity of carried goals. Clearing a star
// only changes this month, never the underlying habit or an earlier review.
export function updateGoals(plan, current, selected){
    const keep = new Set(selected.map(item => item.id));
    const dismissed = new Set(plan?.dismissed || []);
    for(const goal of current) if(!keep.has(goal.id) && goal.carriedId) dismissed.add(goal.carriedId);
    for(const id of keep) dismissed.delete(id);
    return {
        configured:true,
        entries:selected.map(({id,title,habitId})=>({id,title,...(habitId ? {habitId} : {})})),
        review:plan?.review || {},
        ...(dismissed.size ? {dismissed:[...dismissed]} : {}),
        ...(plan?.hidden ? {hidden:plan.hidden} : {})
    };
}
export function nextGoalPrompt(plans,month,seen,{manual=false,habits}={}){
    const periods = goalsByMonth(plans,month,habits).periods;
    for(const [key,goals] of periods){
        if(key >= month || (!manual && seen.has('review/'+key))) continue;
        if(goals.some(goal=>goal.success === null)) return {kind:'review',month:key};
    }
    if(manual || (!plans[month]?.configured && !seen.has('setup/'+month))) return {kind:'setup',month};
    return null;
}
