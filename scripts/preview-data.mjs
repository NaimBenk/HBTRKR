// A year of a sample account, for http://127.0.0.1:4173/?preview=1. Same figures on every visit.
const formatDateKey = d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
export function previewData(today,isHabitActiveOn){
    const year = Number(today.slice(0,4)), month = Number(today.slice(5,7))-1;
    const previewStart = formatDateKey(new Date(year - 1, 0, 1));
    const habits = [
        { name:'Hydratation', startDate:previewStart, mode:'weekly', daysOfWeek:[0,1,2,3,4,5,6] },
        { name:'Lecture', startDate:previewStart, mode:'weekly', daysOfWeek:[0,1,2,3,4,5,6] },
        { name:'Sport', startDate:previewStart, mode:'weekly', daysOfWeek:[1,3,5] },
        { name:'Méditation', startDate:previewStart, mode:'interval', everyXDays:2 }
    ];
    const preview = { habits, tasks:[], taskRolloverSkips:{}, dayColors:{}, completions:{}, _rev:0 };
    // Exercise comparisons and weekday charts in local preview without reading a real account.
    let seed = 41;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for(const date = new Date(year - 1,0,1);formatDateKey(date) <= today;date.setDate(date.getDate()+1)){
        const key = formatDateKey(date);
        const recent = date.getFullYear() === year;
        const liveMonth = recent && date.getMonth() === month;
        const rates = [recent ? .9 : .7,liveMonth ? .93 : .58,liveMonth ? .52 : .87,.65];
        habits.forEach((habit,index) => {
            if(isHabitActiveOn(habit,key) && random() < rates[index]){
                preview.completions[key] ??= {};
                preview.completions[key][habit.name] = 'done';
            }
        });
    }
    const taskNames = ['Envoyer le dossier', 'Appeler le garage', 'Réserver le train', 'Acheter les courses'];
    const taskStates = ['pending', 'done', 'skipped'];
    preview.tasks.push({
        id: 'preview-rollover-long-task',
        name: 'Préparer la présentation complète pour la réunion de lancement avec toute l’équipe',
        date: formatDateKey(new Date(year, month, 1)),
        status: 'pending',
        important: true,
        groupBreakBefore: false,
        rolloverFromId: null,
        rolloverRootId: null
    });
    for(let day = 1; day <= Math.min(14, new Date(year, month + 1, 0).getDate()); day++){
        const dateKey = formatDateKey(new Date(year, month, day));
        if(day === 3){
            preview.tasks.push({ id:'preview-separator-3', name:'', date:dateKey, kind:'separator', status:'pending', important:false, groupBreakBefore:false, rolloverFromId:null, rolloverRootId:null });
        }
        preview.tasks.push({
            id: `preview-task-${day}-1`,
            name: taskNames[(day - 1) % taskNames.length],
            date: dateKey,
            status: taskStates[(day - 1) % taskStates.length],
            important: day % 4 === 0,
            groupBreakBefore: false
        });
        if(day % 3 === 0){
            preview.tasks.push({
                id: `preview-task-${day}-2`,
                name: `Finaliser le point ${day}`,
                date: dateKey,
                status: taskStates[day % taskStates.length],
                important: false,
                groupBreakBefore: day % 6 === 0
            });
        }
    }
    const colorSamples = ['green', 'purple', 'blue', 'orange'];
    colorSamples.forEach((color, index) => {
        const day = index + 1;
        if(day <= new Date(year, month + 1, 0).getDate()) preview.dayColors[formatDateKey(new Date(year, month, day))] = color;
    });
    const key = (offset,day)=>formatDateKey(new Date(year,month+offset,Math.min(day,new Date(year,month+offset+1,0).getDate())));
    const period = offset=>key(offset,1).slice(0,7);
    [['Relire le montage',null,'done'],['Écrire les remerciements','today-1','pending'],['Choisir la miniature','today-1','done'],['Appeler Mamie',null,'pending'],['Ranger le bureau',null,'skipped']]
        .forEach(([name,parentId,status],index)=>preview.tasks.push({id:'today-'+(index+1),name,date:today,status,important:index===3,...(parentId ? {parentId} : {})}));

    const note = (id,text,more)=>({id,text,...more});
    preview.monthlyNotes = Object.fromEntries(Array.from({length:month+1},(_,index)=>index-month).map(offset=>[period(offset),[
        note('n1','Anecdotes',{kind:'separator'}),
        note('n2','Le train raté de Lyon, et la rencontre sur le quai',{important:offset===0}),
        note('n3','Reparti deux heures plus tard avec un nouveau contact',{parentId:'n2'}),
        note('n4','Première sortie à vélo sous la pluie'),
        note('n5','Qu’est-ce qui t’a le plus aidé ce mois-ci ?\nPréparer mes affaires la veille : la séance du matin ne se discute plus.',{kind:'reflection'})
    ]]));
    preview.permanentNotes = [note('p1','Idées d’épisodes',{kind:'separator'}),note('p2','Une semaine sans téléphone'),note('p3','Apprendre à cuisiner cinq plats')];
    preview.temporaryNotes = [note('t1','Code du portail : demander au voisin'),note('t2','Taille des étagères : 80 × 30')];

    const terms = (name,rate,premium)=>({name,rate,premium,from:1260,until:360,doubleHoliday:true,hoursOnly:false});
    const jobs = {cafe:terms('☕ Café du Port',1240,1550),cours:terms('Cours particuliers',2200,2200)};
    preview.work = {'plan-1':{type:'plan',plan:1,name:'Vacances'}};
    for(const [id,job] of Object.entries(jobs)) preview.work[id] = {type:'job',...job};
    for(const offset of [-1,0]) for(const [index,day] of [2,4,9,11,16,18,23].entries()){
        const date = key(offset,day), job = index%3===2 ? 'cours' : 'cafe';
        if(date<=today) preview.work['shift'+offset+'-'+day] = {type:'shift',job,terms:jobs[job],date,start:job==='cours' ? 1020 : 960,end:job==='cours' ? 1140 : 1410,pause:job==='cours' ? 0 : 30};
    }
    [['Lecture',[0,1,2,3,4],450,495,2,0],['Sport',[0,2,4],1080,1170,0,0],['Arabe',[1,3],1110,1200,4,0],['Montage',[5],600,780,1,0],['Marché',[6],570,630,3,0],['Randonnée',[5,6],540,900,0,1]]
        .forEach(([name,days,start,end,color,plan],index)=>{ preview.work['slot'+index] = {type:'slot',plan,name,date:today,start,end,color,days,until:''}; });

    preview.monthlyGoals = {};
    for(let offset=-month;offset<=1;offset++) preview.monthlyGoals[period(offset)] = {configured:true,
        entries:offset===1 ? [{id:'g3',title:'Dormir avant 23 h'},{id:'g4',title:'Lire deux livres'}] : [{id:'g1',title:'Lecture'},{id:'g2',title:'Sport'}],
        review:offset<0 ? {g1:{success:offset%4!==0},g2:{success:offset%3===0}} : {}};
    preview.yearGoals = {};
    for(const [at,[text,parent,done]] of [['Santé',null,false],['Courir 10 km',0,true],['Dormir 8 h',0,false],['Émission',null,false],['Douze épisodes',3,true],['Un nouveau micro',3,true],['Lire 20 livres',null,false],['Apprendre l’arabe',null,true]].entries()){
        preview.yearGoals[year+'-g'+at] = {text,done,created:at+1,...(parent===null ? {} : {parent:year+'-g'+parent})};
    }
    // The current month has no figures yet, as on the evening of the show.
    preview.episodes = {};
    for(let offset=-month;offset<0;offset++){
        const step = offset+month;
        preview.episodes[period(offset)] = {mood:['Motivé','Fatigué mais content','Serein'][step%3],studies:'Module '+(step+1)+' validé',lesson:['Me coucher plus tôt','Dire non plus souvent','Préparer mes repas'][step%3],
            sport:8+step*7%6,steps:182000+step*37000%90000,income:980+step*53%240,expenses:760+step*97%310,surahs:step%3};
    }
    return preview;
}

