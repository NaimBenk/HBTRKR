// Phrases are selected from actual counts. A missing comparison isn't a zero.
// Each one states what was seen, then asks one question: the answer joins the notes.
const ofMonth = [
    'Quelle fierté de ce mois les chiffres ne montrent-ils pas ?',
    'Qu’est-ce qui t’a pris du temps sans rien t’apporter ?',
    'Qui a compté pour toi ce mois-ci, et comment le lui dire ?',
    'Quelle décision de ce mois referais-tu sans hésiter ?',
    'Qu’est-ce qui t’a donné de l’énergie, et qu’est-ce qui t’en a pris ?',
    'Qu’as-tu remis à plus tard, et pourquoi ?',
    'Quel moment de ce mois aimerais-tu revivre ?',
    'À quoi veux-tu dire non le mois prochain ?',
    'Qu’as-tu appris sur toi ce mois-ci ?',
    'Quelle conversation t’a fait changer d’avis ?',
    'Qu’est-ce qui comptait il y a un mois et ne compte plus vraiment ?',
    'Si ce mois avait un titre, lequel lui donnerais-tu ?'
];
const ofYear = [
    'Quelle décision a le plus changé ton année ?',
    'Qu’as-tu arrêté cette année, et qu’est-ce que cela t’a rendu ?',
    'Qu’aurais-tu aimé savoir en janvier ?',
    'Quelle habitude de cette année veux-tu encore avoir dans cinq ans ?'
];
// Two open questions a month, never those of the month before.
function open(period){
    if(period.length === 4) return ofYear;
    const month = Number(period.slice(5))-1;
    return [ofMonth[month],ofMonth[(month+Number(period.slice(0,4))%5*2+3)%12]];
}
function half(points,from,to){
    const total = {done:0,planned:0};
    for(const point of points.slice(from,to)){ total.done += point.done; total.planned += point.planned; }
    return {...total,percent:total.planned ? Math.round(100*total.done/total.planned) : null};
}

export function insights(stats, t, dayName = String, monthName = String){
    const overview = [], rhythm = [];
    function add(list, key, values = {}){
        let template = t(key);
        if(values.n === 1) template = template.replace('{n} points','{n} point').replace('{n} puntos','{n} punto');
        list.push(template.replace(/\{(\w+)\}/g, (_,name) => String(values[name])));
    }
    const {planned,done,delta,rise,fall,goal,workweek,weekend,recovery,longest,period = '',rows = [],points = []} = stats;
    if(stats.future){
        add(overview,'Quel changement concret aimerais-tu raconter à la fin de cette période ?');
        add(overview,'Si tu ne pouvais avancer que sur une seule chose, laquelle choisirais-tu ?');
        add(overview,'Qu’est-ce qui pourrait te gêner, et que peux-tu préparer dès maintenant ?');
        return {overview,rhythm};
    }
    if(!planned) add(overview,'Aucune habitude prévue sur cette période. Quel petit geste aimerais-tu voir revenir chaque semaine ?');
    else if(planned < 3) add(overview,'Encore peu d’occasions. Qu’est-ce qui t’aide à faire le premier pas ?');
    else if(!done) add(overview,'Rien n’est coché sur cette période. Est-ce un oubli de saisie, ou un programme à revoir ?');
    else if(done === planned) add(overview,'Toutes les occasions ont été validées. Quel détail de ta routine veux-tu préserver ?');
    else if(delta === null || stats.previous.planned < 3) add(overview,'Ce bilan te sert de point de départ. Quelle habitude a été la plus facile à répéter ?');
    else if(delta >= 5) add(overview,'Tu gagnes {n} points. Quel changement de contexte a rendu tes habitudes plus faciles ?', {n:delta});
    else if(delta <= -5) add(overview,'Tu perds {n} points. Quel obstacle est revenu le plus souvent, et que peux-tu raccourcir ?',{n:-delta});
    else add(overview,'Ton taux varie de moins de cinq points. Qu’est-ce qui a changé derrière cette stabilité ?');

    // Three months in the same direction say more than one.
    const trend = (row,sign)=>row.earlier?.planned >= 3 && row.previous?.planned >= 3 && (row.previous.percent-row.earlier.percent)*sign > 0 &&
        {name:row.habit.name,a:row.earlier.percent,b:row.previous.percent,c:row.percent};
    if(rise){
        const steady = trend(rise,1);
        if(steady) add(overview,'« {name} » monte depuis trois mois : {a} %, {b} %, {c} %. Qu’est-ce qui l’entretient ?',steady);
        else add(overview,'« {name} » progresse de {n} points. Quelle méthode pourrais-tu reprendre ailleurs ?',{name:rise.habit.name,n:rise.delta});
    }
    if(fall){
        const steady = trend(fall,-1);
        if(steady) add(overview,'« {name} » baisse depuis trois mois : {a} %, {b} %, {c} %. Faut-il l’alléger, la déplacer ou l’arrêter ?',steady);
        else add(overview,'« {name} » recule de {n} points. À quel geste déjà régulier pourrais-tu l’accrocher ?',{name:fall.habit.name,n:-fall.delta});
    }
    const asleep = done && rows.find(row=>row.planned >= 4 && !row.done && row.habit !== fall?.habit);
    if(asleep) add(overview,'« {name} » n’a pas été cochée une seule fois. Qu’est-ce qui bloque : le moment, la durée ou l’envie ?',{name:asleep.habit.name});
    const near = !stats.current && rows.filter(row=>row.planned >= 8 && row.planned > row.done && row.planned-row.done <= 2)
        .sort((a,b)=>(a.planned-a.done)-(b.planned-b.done))[0];
    if(near) add(overview,'« {name} » : {done} sur {planned}. Qu’est-ce qui a rendu cette habitude presque automatique ?',{name:near.habit.name,done:near.done,planned:near.planned});
    if(rows.length >= 7 && done/planned < .6) add(overview,'Tu suis {n} habitudes en même temps. Si tu n’en gardais que trois, lesquelles ?',{n:rows.length});
    const missed = !stats.annual && goal.rows?.find(row=>row.success === false);
    if(goal.pending) add(overview,'Il reste des objectifs à évaluer. Quel résultat concret te permettra de trancher ?');
    else if(goal.planned && goal.done === goal.planned) add(overview,'Tous les objectifs évalués sont atteints. Quelle routine veux-tu garder ?');
    else if(missed) add(overview,'L’objectif « {name} » n’est pas atteint. Quelle serait la plus petite étape faisable cette semaine ?',{name:missed.title});
    else if(goal.planned) add(overview,'Un objectif a été manqué. Quelle serait la plus petite étape faisable cette semaine ?');
    if(period) for(const question of open(period)) add(overview,question);

    if(recovery.planned < 3) add(rhythm,'Trop peu d’écarts pour juger tes reprises. Qu’est-ce qui te fait revenir quand tu rates un jour ?');
    else if(recovery.percent >= 75) add(rhythm,'Après un écart, tu reprends au moins trois fois sur quatre. Comment prépares-tu ce retour ?');
    else if(recovery.percent < 40) add(rhythm,'Après un écart, tu reprends {rate} % du temps. À quoi ressemblerait une version de deux minutes pour ce jour-là ?',{rate:recovery.percent});
    else add(rhythm,'Compare une reprise réussie à une occasion manquée. Quel signal a fait la différence ?');
    if(workweek.planned >= 3 && weekend.planned >= 3){
        const gap = workweek.percent - weekend.percent;
        if(gap >= 10) add(rhythm,'Le week-end est en retrait de {n} points. Quel repère, comme le réveil ou un repas, remplacerait l’heure fixe ?',{n:gap});
        else if(gap <= -10) add(rhythm,'Le week-end est en avance de {n} points. Quel créneau peux-tu aussi protéger en semaine ?',{n:-gap});
        else add(rhythm,'Semaine et week-end sont proches. Quelle routine fonctionne dans les deux contextes ?');
    }
    const days = (stats.weekdays || []).map((day,index)=>({...day,index})).filter(day=>day.planned >= 3);
    if(days.length >= 5){
        const low = days.reduce((a,b)=>b.percent < a.percent ? b : a), high = days.reduce((a,b)=>b.percent > a.percent ? b : a);
        if(high.percent-low.percent >= 15) add(rhythm,'Ton point fragile : {low}, {n} %. Ton meilleur jour : {high}, {top} %. Que peux-tu alléger le premier ?',
            {low:dayName(low.index),high:dayName(high.index),n:low.percent,top:high.percent});
    }
    if(stats.annual){
        const months = points.filter(point=>point.planned >= 8);
        if(months.length >= 3){
            const low = months.reduce((a,b)=>b.percent < a.percent ? b : a), high = months.reduce((a,b)=>b.percent > a.percent ? b : a);
            if(high.percent-low.percent >= 10) add(rhythm,'Ton meilleur mois : {high}, {top} %. Le plus difficile : {low}, {n} %. Qu’est-ce qui les sépare ?',
                {low:monthName(low.key),high:monthName(high.key),n:low.percent,top:high.percent});
        }
    } else if(!stats.current && points.length){
        const first = half(points,0,15), last = half(points,15);
        const gap = last.percent-first.percent;
        if(first.planned >= 6 && last.planned >= 6 && Math.abs(gap) >= 12) add(rhythm,gap < 0 ?
            'La fin du mois est {n} points sous le début. Qu’est-ce qui s’essouffle en route ?' :
            'La fin du mois est {n} points au-dessus du début. Qu’est-ce qui s’est mis en place ?',{n:Math.abs(gap)});
    }
    const empty = stats.plannedDays-stats.active;
    if(done && empty >= 3) add(rhythm,'{n} jours prévus sont restés vides. Qu’avaient-ils en commun ?',{n:empty});
    if(longest >= 2) add(rhythm,'Ta meilleure série compte {n} jours complets. Que s’est-il passé juste avant cette série ?',{n:longest});
    const streak = rows.filter(row=>row.best >= 7).sort((a,b)=>b.best-a.best)[0];
    if(streak) add(rhythm,'« {name} » a tenu {n} fois de suite. Qu’est-ce qui t’a fait revenir à chaque fois ?',{name:streak.habit.name,n:streak.best});
    return {overview,rhythm};
}
