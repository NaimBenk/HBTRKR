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
            .map(({id,title}) => ({id,title:title.trim().slice(0,200)})) : [];
        const review = Object.fromEntries(Object.entries(plan.review || {}).filter(([id, result]) => /^[a-zA-Z0-9-]+$/.test(id)
            && result && typeof result.success === 'boolean').map(([id,result]) => [id, {success:result.success, carry:result.carry === true}]));
        months[month] = { configured:plan.configured === true, entries, review };
    }
    return months;
}

export function goalsByMonth(plans, through){
    const periods = new Map(), achievements = new Map();
    let previousMonth, previous = [];
    const months = new Set(Object.keys(plans));
    if(through) months.add(through);
    for(const month of [...months].sort()){
        if(through && month > through) break;
        const plan = plans[month];
        const carried = previousMonth === shiftMonth(month, -1) ? previous.filter(goal => goal.carry && !achievements.has(goal.id)) : [];
        const entries = new Map(carried.map(({id,title,streak}) => [id,{id,title,streak}]));
        for(const entry of plan?.entries || []) entries.set(entry.id,{...entry,streak:entries.get(entry.id)?.streak || 0});
        previous = [...entries.values()].map(({id,title,streak}) => {
            const result = plan?.review && Object.hasOwn(plan.review,id) ? plan.review[id] : undefined;
            const nextStreak = result?.success ? streak + 1 : result ? 0 : streak;
            if(nextStreak >= 3 && !achievements.has(id)) achievements.set(id,{id,title,month,streak:nextStreak});
            return {id,title,streak:nextStreak,success:result?.success ?? null,carry:result?.carry === true};
        });
        periods.set(month,previous);
        previousMonth = month;
    }
    return {periods, achievements:[...achievements.values()].reverse()};
}
