// Phrases are selected from actual counts. A missing comparison isn't a zero.
export function insights(stats, t, dayName = String){
    const overview = [], rhythm = [], tasks = [];
    function add(list, key, values = {}){
        let template = t(key);
        if(values.n === 1) template = template.replace('{n} points','{n} point').replace('{n} puntos','{n} punto');
        list.push(template.replace(/\{(\w+)\}/g, (_,name) => String(values[name])));
    }
    const {planned,done,delta,rise,fall,goal,task,workweek,weekend,recovery,longest} = stats;
    if(stats.future){
        add(overview,'Quel changement concret aimerais-tu raconter à la fin de cette période ?');
        return {overview,rhythm,tasks};
    }
    if(!planned) add(overview,'Choisis une habitude observable et un jour précis pour commencer.');
    else if(planned < 3) add(overview,'Encore peu d’occasions. Note ce qui facilite le premier pas avant de comparer les taux.');
    else if(!done) add(overview,'Aucune validation enregistrée. Vérifie les oublis de saisie avant de revoir ton programme.');
    else if(done === planned) add(overview,'Toutes les occasions ont été validées. Quel détail de ta routine veux-tu préserver ?');
    else if(delta === null || stats.previous.planned < 3) add(overview,'Ce bilan te sert de point de départ. Quelle habitude a été la plus facile à répéter ?');
    else if(delta >= 5) add(overview,'Tu gagnes {n} points. Quel changement de contexte a rendu tes habitudes plus faciles ?', {n:delta});
    else if(delta <= -5) add(overview,'Tu perds {n} points. Repère un obstacle récurrent et teste une version plus courte de la routine.',{n:-delta});
    else add(overview,'Ton taux varie de moins de cinq points. Qu’est-ce qui a changé derrière cette stabilité ?');
    if(rise) add(overview,'« {name} » progresse de {n} points. Quelle méthode pourrais-tu reprendre ailleurs ?',{name:rise.habit.name,n:rise.delta});
    if(fall) add(overview,'« {name} » recule de {n} points. Essaie de l’associer à un geste déjà régulier.',{name:fall.habit.name,n:-fall.delta});
    const near = !stats.current && (stats.rows || []).filter(row=>row.planned >= 8 && row.planned > row.done && row.planned-row.done <= 2)
        .sort((a,b)=>(a.planned-a.done)-(b.planned-b.done))[0];
    if(near) add(overview,'« {name} » : {done} sur {planned}. Qu’est-ce qui a rendu cette habitude presque automatique ?',{name:near.habit.name,done:near.done,planned:near.planned});
    if(goal.pending) add(overview,'Il reste des objectifs à évaluer. Quel résultat concret te permettra de trancher ?');
    else if(goal.planned && goal.done === goal.planned) add(overview,'Tous les objectifs évalués sont atteints. Quelle routine veux-tu garder ?');
    else if(goal.planned) add(overview,'Pour un objectif manqué, définis la plus petite étape réalisable cette semaine.');
    if(recovery.planned < 3) add(rhythm,'Il faut plusieurs occasions après un écart pour interpréter le taux de reprise.');
    else if(recovery.percent >= 75) add(rhythm,'Après un écart, tu reprends au moins trois fois sur quatre. Comment prépares-tu ce retour ?');
    else if(recovery.percent < 40) add(rhythm,'Prévois une version de deux minutes pour la première occasion après un écart.');
    else add(rhythm,'Compare une reprise réussie à une occasion manquée. Quel signal a fait la différence ?');
    if(workweek.planned >= 3 && weekend.planned >= 3){
        const gap = workweek.percent - weekend.percent;
        if(gap >= 10) add(rhythm,'Le week-end est en retrait de {n} points. Essaie un repère lié au réveil plutôt qu’à une heure fixe.',{n:gap});
        else if(gap <= -10) add(rhythm,'Le week-end est en avance de {n} points. Quel créneau peux-tu aussi protéger en semaine ?',{n:-gap});
        else add(rhythm,'Semaine et week-end sont proches. Quelle routine fonctionne dans les deux contextes ?');
    }
    const days = (stats.weekdays || []).map((day,index)=>({...day,index})).filter(day=>day.planned >= 3);
    if(days.length >= 5){
        const low = days.reduce((a,b)=>b.percent < a.percent ? b : a), high = days.reduce((a,b)=>b.percent > a.percent ? b : a);
        if(high.percent-low.percent >= 15) add(rhythm,'Ton point fragile : {low}, {n} %. Ton meilleur jour : {high}, {top} %. Que peux-tu alléger le premier ?',
            {low:dayName(low.index),high:dayName(high.index),n:low.percent,top:high.percent});
    }
    if(longest >= 2) add(rhythm,'Ta meilleure série compte {n} jours complets. Que s’est-il passé juste avant cette série ?',{n:longest});
    if(task.planned){
        if(task.priority.planned > task.priority.done) add(tasks,'Certaines priorités restent ouvertes. Choisis la première action à leur consacrer.');
        if(task.missed) add(tasks,'Passe en revue les tâches en attente et écarte celles qui ne servent plus tes objectifs.');
        if(task.missed) add(tasks,'Parmi les tâches non faites, lesquelles étaient trop grandes pour une seule journée ?');
        if(task.done === task.planned) add(tasks,'Toutes tes tâches sont terminées. Laquelle a eu le plus d’impact ?');
        if(!planned || overview.length === 1) overview.push(tasks[0]);
    }
    return {overview,rhythm,tasks};
}
