import { storageBreakdown } from './src/firestore-storage.mjs';
import { validWork, isWorkMode, offsetDate, weekday } from './src/work.mjs';
import { createWorkUI } from './src/work-ui.mjs';
import { followShifts, followShiftLine, markShifts, scheduleTasks, writeFormerShifts } from './src/work.mjs';
import { writeTime } from './src/task-time.mjs';
import { firstVisit, showWelcome } from './src/welcome.mjs';
import { bindWheel, modeOrderControls, createDrum } from './src/mode-wheel.mjs';
import { holidayName } from './src/holidays.mjs';
import { copyAction, renderActions, selectionActions, shiftSelection, toggleSelection, selectionHead, allAction, bindSelection, bindSelectionKeys, returnFocus } from './src/selection.mjs';
import { createNotesUI } from './src/notes-ui.mjs';
import { reduced, vibrate, setMotionPreference, animateOrder, enter, feedback, markChange, move, morphPanel, slideBar, slidePage, leave, leaveCopy, enterWeeks, pullDay, revealMonth, swipeBounds, swipeExit, trackDial, dialMomentum, createDock, dropStrip } from './src/motion.mjs';
import { icon } from './src/icons.mjs';
import { runLaunch } from './src/launch.mjs';
import { saveFile, bindDevice } from './src/device.mjs';
import { afterClose, askConfirm, dismissOutside, openPopup, popupOrigin, syncWindows } from './src/dialog.mjs';
import { treeRows, revealParent } from './src/disclosure.mjs';
import { bindHabitForm } from './src/habit-form.mjs';
import { stylePicker } from './src/picker.mjs';
import { SyncClient } from './src/sync-client.mjs';
import { SYNC_DOCUMENT, supportsDocument, habitId, commitBatch, initializeDocument, equal } from './src/sync-model.mjs';
import { syncErrorMessage, retryDelay } from './src/sync-errors.mjs';
import { duplicateTaskGroup, groupTaskRows, parseTaskLines, planTaskDrop, planTreeStep, repairTaskParents, restoreNestedParents, selectedTaskGroup, shortId, taskParent, treeActions } from './src/task-tree.mjs';
import { forgetHabit, normalizeMonthlyGoals, unstarFrom } from './src/monthly-goals.mjs';
import { customSwatch, pickColor } from './src/color-picker.mjs';
import { bindCalendarPan } from './src/calendar-pan.mjs';
import { gestureAction, gestureLabels, colorPalettes, statusColors, isHex, darkPalettes, palettes, fontNames, textSizes, languages, preferenceKey, readPreferences, translate } from './src/preferences.mjs';
import { buildRecap } from './src/recap.mjs';
import { prayerLabels, prayerNames, prayerTimes } from './src/prayer.mjs';

import { validEpisodes } from './src/episode.mjs';
let recapModules;
function loadRecap(){
    return recapModules ??= Promise.all([import('./src/recap-ui.mjs'),import('./src/presentation.mjs')])
        .catch(error=>{ recapModules=null; throw error; });
}
import { openAlbums } from './src/photos.mjs';
import { watchRelease } from './src/release.mjs';
import { createGoalUI } from './src/goal-ui.mjs';
import { validYearGoals, applyGoalPatch, goalPatch, goalNotes, yearTrophies } from './src/year-goals.mjs';
import { createYearGoalsUI } from './src/year-goals-ui.mjs';

const preferences = readPreferences({ getItem:key => window.localStorage.getItem(key) });
let welcomePending = firstVisit();
let launched = Promise.resolve();
const t = key => translate(key, preferences.language);
const locale = () => languages[preferences.language];

let initializeApp;
let initializeFirestore, memoryLocalCache, doc, onSnapshot, runTransaction, getDocFromServer, deleteField;
let initializeAuth, onAuthStateChanged, browserLocalPersistence, indexedDBLocalPersistence;
let signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail;

async function loadFirestore(){
    if(initializeFirestore) return;
    const firestoreModule=await import('https://www.gstatic.com/firebasejs/10.12.4/firebase-firestore.js');
    ({ initializeFirestore, memoryLocalCache, doc, onSnapshot, runTransaction, getDocFromServer, deleteField } = firestoreModule);
}

async function loadFirebaseSdk(){
    const [appModule, authModule] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.12.4/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.12.4/firebase-auth.js')
    ]);
    ({ initializeApp } = appModule);
    ({
        initializeAuth, onAuthStateChanged, browserLocalPersistence, indexedDBLocalPersistence,
        signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail
    } = authModule);
}


const firebaseConfig = { apiKey: "AIzaSyBptpMFEMc7ikXM0PtDOeWUHnMegKQ6hcs", authDomain: "habit-8d57f.firebaseapp.com", projectId: "habit-8d57f", storageBucket: "habit-8d57f.firebasestorage.app", messagingSenderId: "934416417831", appId: "1:934416417831:web:63f2f0554daa6d3ff23a02" };

let data = { habits: [], tasks: [], taskRolloverSkips: {}, dayColors: {}, completions: {}, _rev: 0 };
let initialSynced = false;
let localPreviewMode = false;
let syncClient = null;

const HABIT_STATUS = Object.freeze({
    PENDING: 'pending',
    DONE: 'done'
});
const TASK_STATUS = Object.freeze({
    PENDING: 'pending',
    DONE: 'done',
    SKIPPED: 'skipped'
});
const TASK_STATUS_CYCLE = [TASK_STATUS.DONE, TASK_STATUS.SKIPPED, TASK_STATUS.PENDING];
const DAY_COLOR_CYCLE = ['default', 'green', 'blue', 'purple', 'orange', 'red', 'gray'];
const isDayColor = color => DAY_COLOR_CYCLE.includes(color) || isHex(color);
const DAY_COLOR_LABELS = Object.freeze({
    default: 'Gris de base',
    green: 'Vert',
    blue: 'Bleu',
    purple: 'Violet',
    orange: 'Orange',
    red: 'Rouge',
    gray: 'Gris'
});
let activeDayColorPicker = null;
let activeDayColorAnchor = null;

const HBTRK_BACKUP_FORMAT = 'HBTRK_BACKUP';
const HBTRK_BACKUP_VERSION = 2;
const MAX_BACKUP_BYTES = 8 * 1024 * 1024;

function isStrictDateKey(value){
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if(!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function normalizeTaskStatus(status){
    if(status === true || status === TASK_STATUS.DONE) return TASK_STATUS.DONE;
    if(status === TASK_STATUS.SKIPPED) return TASK_STATUS.SKIPPED;
    return TASK_STATUS.PENDING;
}

function normalizedTaskName(name){
    return String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');
}

function taskRolloverRootId(task){
    return String(task?.rolloverRootId || task?.id || '');
}

function normalizeTaskRolloverSkips(rawSkips){
    const normalized = {};
    if(!rawSkips || typeof rawSkips !== 'object' || Array.isArray(rawSkips)) return normalized;
    Object.entries(rawSkips).forEach(([dateKey, rootIds]) => {
        if(!isStrictDateKey(dateKey) || !Array.isArray(rootIds)) return;
        const uniqueIds = [...new Set(rootIds.map(String).filter(Boolean))];
        if(uniqueIds.length) normalized[dateKey] = uniqueIds;
    });
    return normalized;
}

function resumeHabit(previous, schedule){
    // A past goal can fill a closed gap without replacing the current routine.
    if(schedule.deletedAt && schedule.deletedAt <= previous.startDate &&
        (!previous.deletedAt || schedule.deletedAt <= previous.deletedAt)){
        const periods = previous.periods || [];
        if(periods.some(p => schedule.startDate < p.deletedAt && schedule.deletedAt > p.startDate)) return null;
        const inserted = [...periods,schedule].sort((a,b)=>a.startDate.localeCompare(b.startDate));
        return normalizeHabitRecord({...previous,periods:inserted});
    }
    if(!previous.deletedAt || schedule.startDate < previous.deletedAt) return null;
    const {id,name,bestStreak,periods=[],...last} = previous;
    const closed = periods.filter(period=>period.startDate < previous.deletedAt)
        .map(period=>period.deletedAt <= previous.deletedAt ? period : {...period,deletedAt:previous.deletedAt});
    if(last.startDate < last.deletedAt) closed.push(last);
    return normalizeHabitRecord({...schedule,id,name,bestStreak,periods:closed});
}

function normalizeHabitRecord(rawHabit){
    if(!rawHabit || typeof rawHabit !== 'object') return null;
    const name = String(rawHabit.name || '').trim().replace(/\s+/g, ' ');
    const startDate = String(rawHabit.startDate || '');
    if(!name || !isStrictDateKey(startDate)) return null;

    let mode = rawHabit.mode;
    if(!['weekly', 'interval', 'monthly'].includes(mode)){
        if(rawHabit.frequency === 'daily') mode = 'weekly';
        else if(rawHabit.frequency === 'weekly') mode = 'weekly';
        else if(rawHabit.frequency === 'monthly') mode = 'monthly';
        else return null;
    }

    const habit = { id:habitId({ ...rawHabit, name }), name, startDate, mode, daysOfWeek:null, everyXDays:null, dayOfMonth:null };
    if(mode === 'weekly'){
        const fallbackDays = rawHabit.frequency === 'daily' ? [0,1,2,3,4,5,6] : rawHabit.frequency === 'weekly' ? [1] : [];
        const sourceDays = Array.isArray(rawHabit.daysOfWeek) ? rawHabit.daysOfWeek : fallbackDays;
        habit.daysOfWeek = [...new Set(sourceDays.map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6))];
        if(!habit.daysOfWeek.length) return null;
    } else if(mode === 'interval'){
        const everyXDays = Number(rawHabit.everyXDays);
        if(!Number.isInteger(everyXDays) || everyXDays < 1) return null;
        habit.everyXDays = everyXDays;
    } else {
        const dayOfMonth = Number(rawHabit.dayOfMonth ?? (rawHabit.frequency === 'monthly' ? 1 : NaN));
        if(!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) return null;
        habit.dayOfMonth = dayOfMonth;
    }
    if(isStrictDateKey(rawHabit.deletedAt)) habit.deletedAt = String(rawHabit.deletedAt);
    // Closed periods retain their original cadence. The active schedule stays
    // in the usual fields for existing records, queries and exports.
    if(Array.isArray(rawHabit.periods)){
        const periods = [];
        for(const item of rawHabit.periods){
            if(!item || !isStrictDateKey(item.deletedAt) || item.deletedAt > startDate ||
                item.startDate >= item.deletedAt || item.startDate < (periods.at(-1)?.deletedAt || '')) continue;
            const closed = normalizeHabitRecord({...item,periods:null,id:habit.id,name});
            if(!closed) continue;
            const {id:unusedId,name:unusedName,bestStreak:unusedBest,...period} = closed;
            periods.push(period);
        }
        if(periods.length) habit.periods = periods;
    }
    if(Number.isFinite(Number(rawHabit.bestStreak)) && Number(rawHabit.bestStreak) > 0) habit.bestStreak = Math.floor(Number(rawHabit.bestStreak));
    return habit;
}

function normalizeHabitCompletions(rawCompletions, habits){
    const completions = {};
    if(!rawCompletions || typeof rawCompletions !== 'object' || Array.isArray(rawCompletions)) return completions;
    const canonicalNames = new Map(habits.map(habit => [normalizeHabitName(habit.name), habit.name]));
    // The same few names come back on every day of every year.
    const known = new Map();
    const canonical = rawName => {
        if(!known.has(rawName)) known.set(rawName,canonicalNames.get(normalizeHabitName(rawName)));
        return known.get(rawName);
    };
    Object.entries(rawCompletions).forEach(([dateKey, dayValues]) => {
        if(!isStrictDateKey(dateKey) || !dayValues || typeof dayValues !== 'object' || Array.isArray(dayValues)) return;
        const normalizedDay = Object.create(null);
        Object.entries(dayValues).forEach(([rawName, status]) => {
            const habitName = canonical(rawName);
            if(habitName && (status === true || status === HABIT_STATUS.DONE)) normalizedDay[habitName] = HABIT_STATUS.DONE;
        });
        if(Object.keys(normalizedDay).length) completions[dateKey] = normalizedDay;
    });
    return completions;
}

function normalizeData(raw){
    const safe = raw && typeof raw === 'object' ? raw : {};
    if(safe.work !== undefined && !validWork(safe.work)) throw new Error('invalid-work');
    if(safe.episodes !== undefined && !validEpisodes(safe.episodes)) throw new Error('invalid-episodes');
    if(safe.yearGoals !== undefined && !validYearGoals(safe.yearGoals)) throw new Error('invalid-yearGoals');
    const sourceHabits = Array.isArray(safe.habits) ? safe.habits.filter(Boolean) : [];
    const seenHabitNames = new Set();
    const recurringHabits = sourceHabits.filter(habit => habit.mode !== 'once').map(habit=>{
        const periods = safe.habitPeriods?.[habitId(habit)];
        return normalizeHabitRecord(periods ? {...habit,periods} : habit);
    }).filter(habit => {
        if(!habit) return false;
        const nameKey = normalizeHabitName(habit.name);
        if(seenHabitNames.has(nameKey)) return false;
        seenHabitNames.add(nameKey);
        return true;
    });
    const storedTasks = Array.isArray(safe.tasks) ? safe.tasks.filter(Boolean) : [];
    const migratedOneOffTasks = sourceHabits
        .filter(habit => habit.mode === 'once' && habit.name && habit.startDate)
        .map((habit, index) => ({
            id: `legacy-${habit.startDate}-${normalizeHabitName(habit.name)}-${index}`,
            name: String(habit.name).trim(),
            date: habit.startDate,
            status: normalizeTaskStatus(safe.completions?.[habit.startDate]?.[habit.name])
        }));
    const seenTasks = new Set();
    const tasks = [...storedTasks, ...migratedOneOffTasks].map((task, index) => ({
        id: String(task.id || `task-${task.date || task.dateKey || task.startDate || 'unknown'}-${index}`),
        name: String(task.name || '').trim().replace(/\r\n?/g,'\n').replace(/[^\S\n]+/g,' '),
        date: String(task.date || task.dateKey || task.startDate || ''),
        kind: task.kind === 'separator' ? 'separator' : 'task',
        status: normalizeTaskStatus(task.status),
        important: task.important === true,
        groupBreakBefore: task.groupBreakBefore === true,
        ...(task.parentId ? { parentId:String(task.parentId) } : {}),
        rolloverFromId: task.rolloverFromId ? String(task.rolloverFromId) : null,
        rolloverRootId: task.rolloverRootId ? String(task.rolloverRootId) : null
    })).filter(task => {
        if((task.kind !== 'separator' && !task.name) || !isStrictDateKey(task.date) || seenTasks.has(task.id)) return false;
        seenTasks.add(task.id);
        return true;
    });
    const tasksById = new Map(tasks.map(task => [task.id, task]));
    const latestTaskByName = new Map();
    [...tasks].sort((a, b) => a.date.localeCompare(b.date)).forEach(task => {
        const nameKey = normalizedTaskName(task.name);
        if(task.kind === 'separator'){
            task.rolloverRootId = null;
            return;
        }
        if(task.rolloverFromId && !task.rolloverRootId){
            let ancestor = tasksById.get(task.rolloverFromId);
            const visited = new Set([task.id]);
            while(ancestor && !visited.has(ancestor.id)){
                visited.add(ancestor.id);
                if(ancestor.rolloverRootId){
                    task.rolloverRootId = ancestor.rolloverRootId;
                    break;
                }
                if(!ancestor.rolloverFromId){
                    task.rolloverRootId = ancestor.id;
                    break;
                }
                ancestor = tasksById.get(ancestor.rolloverFromId);
            }
            if(!task.rolloverRootId){
                const previousSameName = latestTaskByName.get(nameKey);
                task.rolloverRootId = previousSameName ? taskRolloverRootId(previousSameName) : task.id;
            }
        }
        if(task.rolloverFromId) task.rolloverRootId ||= task.id;
        else task.rolloverRootId = null;
        const previousSameName = latestTaskByName.get(nameKey);
        if(!previousSameName || previousSameName.date < task.date) latestTaskByName.set(nameKey, task);
    });

    const taskStatusPriority = {
        [TASK_STATUS.PENDING]: 1,
        [TASK_STATUS.SKIPPED]: 2,
        [TASK_STATUS.DONE]: 3
    };
    const uniqueTasks = [];
    const taskByRolloverKey = new Map();
    const mergedTaskIds = new Map();
    tasks.forEach(task => {
        if(task.kind === 'separator'){
            uniqueTasks.push(task);
            return;
        }
        const duplicateKey = task.rolloverFromId ? JSON.stringify([task.date, taskRolloverRootId(task)]) : null;
        const existing = taskByRolloverKey.get(duplicateKey);
        if(!existing){
            if(duplicateKey) taskByRolloverKey.set(duplicateKey, task);
            uniqueTasks.push(task);
            return;
        }
        mergedTaskIds.set(task.id, existing.id);
        if(!existing.parentId && task.parentId) existing.parentId = task.parentId;
        existing.important ||= task.important;
        if(existing.rolloverFromId && taskStatusPriority[task.status] > taskStatusPriority[existing.status]) existing.status = task.status;
        if(!existing.rolloverRootId && task.rolloverRootId) existing.rolloverRootId = task.rolloverRootId;
    });

    for(const task of uniqueTasks){
        if(mergedTaskIds.has(task.parentId)) task.parentId = mergedTaskIds.get(task.parentId);
    }
    restoreNestedParents(uniqueTasks,'tasks',safe.nestedParents);
    repairTaskParents(uniqueTasks);
    const taskRolloverSkips = normalizeTaskRolloverSkips(safe.taskRolloverSkips);
    const tasksWithSeparators = [];
    uniqueTasks.forEach(task => {
        if(task.kind !== 'separator' && task.groupBreakBefore){
            const separatorId = `separator-before-${task.id}`;
            if(!seenTasks.has(separatorId)){
                tasksWithSeparators.push({ id:separatorId, name:'', date:task.date, kind:'separator', status:TASK_STATUS.PENDING, important:false, groupBreakBefore:false, rolloverFromId:null, rolloverRootId:null });
                seenTasks.add(separatorId);
            }
            task.groupBreakBefore = false;
        }
        tasksWithSeparators.push(task);
    });
    const dayColors = {};
    if(safe.dayColors && typeof safe.dayColors === 'object' && !Array.isArray(safe.dayColors)){
        Object.entries(safe.dayColors).forEach(([dateKey, color]) => {
            if(isStrictDateKey(dateKey) && isDayColor(color) && color !== 'default') dayColors[dateKey] = color;
        });
    }
    const completions = normalizeHabitCompletions(safe.completions, recurringHabits);
    return {
        habits: recurringHabits,
        tasks: tasksWithSeparators,
        taskRolloverSkips,
        dayColors,
        completions,
        ...(safe.temporaryNotes !== undefined ? { temporaryNotes:normalizeNoteList(safe.temporaryNotes,'temporary',safe.nestedParents) } : {}),
        ...(safe.permanentNotes !== undefined ? { permanentNotes:normalizeNoteList(safe.permanentNotes,'permanent',safe.nestedParents) } : {}),
        ...(safe.monthlyNotes !== undefined ? { monthlyNotes:normalizeNotes(safe.monthlyNotes,safe.nestedParents) } : {}),
        ...(safe.work !== undefined ? {work:safe.work} : {}),
        ...(safe.yearGoals !== undefined ? {yearGoals:safe.yearGoals} : {}),
        ...(safe.episodes !== undefined ? {episodes:safe.episodes} : {}),
        ...(safe.monthlyGoals ? { monthlyGoals:normalizeMonthlyGoals(safe.monthlyGoals) } : {}),
        _rev: Number.isFinite(Number(safe._rev)) ? Number(safe._rev) : 0,
        ...(typeof safe._lastWriteId === 'string' ? { _lastWriteId:safe._lastWriteId } : {})
    };
}

function normalizeNoteList(list,scope,links){
    if(!Array.isArray(list)) throw new Error('invalid-note-list');
    const ids = new Set();
    const entries = list.map(entry => {
        if(typeof entry?.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(entry.id) || ids.has(entry.id)
            || typeof entry.text !== 'string' || (!entry.text.trim() && entry.kind !== 'separator')) throw new Error('invalid-note');
        ids.add(entry.id);
        if(entry.kind !== undefined && !['separator','reflection'].includes(entry.kind)) throw new Error('invalid-note-kind');
        return { id:entry.id, text:entry.text,
            ...(entry.kind ? {kind:entry.kind} : {}),
            ...(entry.important === true ? {important:true} : {}),
            ...(entry.parentId ? {parentId:entry.parentId} : {}) };
    });
    restoreNestedParents(entries,scope,links);
    const byId = new Map(entries.map(note => [note.id,note]));
    entries.forEach(note => {
        if(!note.parentId) return;
        if(!taskParent(note,byId)) throw new Error('invalid-note-parent');
    });
    return entries;
}

function normalizeNotes(raw,links){
    const months = {};
    if(!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid-notes');
    for(const [key, list] of Object.entries(raw)){
        if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) throw new Error('invalid-period');
        const entries = normalizeNoteList(list,key,links);
        if(entries.length) months[key] = entries;
    }
    return months;
}

function exportableData(source = data){
    const normalized = normalizeData(source);
    return {
        habits: normalized.habits.map(habit => ({
            id: habit.id,
            name: habit.name,
            startDate: habit.startDate,
            mode: habit.mode,
            daysOfWeek: habit.daysOfWeek ?? null,
            everyXDays: habit.everyXDays ?? null,
            dayOfMonth: habit.dayOfMonth ?? null,
            ...(habit.deletedAt ? { deletedAt:habit.deletedAt } : {}),
            ...(habit.periods ? { periods:habit.periods } : {}),
            ...(habit.bestStreak ? { bestStreak:habit.bestStreak } : {})
        })),
        tasks: normalized.tasks.map(task => ({
            id: task.id,
            name: task.name,
            date: task.date,
            kind: task.kind,
            status: task.status,
            important: task.important,
            groupBreakBefore: false,
            rolloverFromId: task.rolloverFromId ?? null,
            ...(task.parentId ? { parentId:task.parentId } : {}),
            rolloverRootId: task.rolloverRootId ?? null
        })),
        taskRolloverSkips: normalized.taskRolloverSkips,
        dayColors: normalized.dayColors,
        completions: normalized.completions,
        ...(normalized.temporaryNotes ? { temporaryNotes:normalized.temporaryNotes } : {}),
        ...(normalized.permanentNotes ? { permanentNotes:normalized.permanentNotes } : {}),
        ...(normalized.monthlyNotes ? { monthlyNotes:normalized.monthlyNotes } : {}),
        ...(normalized.work ? {work:normalized.work} : {}),
        ...(normalized.episodes ? {episodes:normalized.episodes} : {}),
        ...(normalized.yearGoals ? {yearGoals:normalized.yearGoals} : {}),
        ...(normalized.monthlyGoals ? { monthlyGoals:normalized.monthlyGoals } : {})
    };
}

function createBackupPayload(){
    return {
        format: HBTRK_BACKUP_FORMAT,
        version: HBTRK_BACKUP_VERSION,
        app: 'HBTRK',
        exportedAt: new Date().toISOString(),
        data: exportableData(data)
    };
}

function unwrapBackupPayload(payload){
    if(!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('invalid-backup');
    if(payload.format !== HBTRK_BACKUP_FORMAT) return payload;
    if(!Number.isInteger(payload.version) || payload.version < 1 || payload.version > HBTRK_BACKUP_VERSION) throw new Error('unsupported-backup-version');
    if(!payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data)) throw new Error('invalid-backup-data');
    return payload.data;
}

function validateBackupData(payload){
    if(!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
    if(!Array.isArray(payload.habits)) return false;
    if(payload.tasks !== undefined && !Array.isArray(payload.tasks)) return false;
    if(!payload.completions || typeof payload.completions !== 'object' || Array.isArray(payload.completions)) return false;
    if(payload.taskRolloverSkips !== undefined && (!payload.taskRolloverSkips || typeof payload.taskRolloverSkips !== 'object' || Array.isArray(payload.taskRolloverSkips))) return false;
    if(payload.dayColors !== undefined && (!payload.dayColors || typeof payload.dayColors !== 'object' || Array.isArray(payload.dayColors))) return false;
    if(payload.temporaryNotes !== undefined){
        try { normalizeNoteList(payload.temporaryNotes); } catch { return false; }
    }
    if(payload.permanentNotes !== undefined){
        try { normalizeNoteList(payload.permanentNotes); } catch { return false; }
    }
    if(payload.monthlyNotes !== undefined){
        try { normalizeNotes(payload.monthlyNotes); } catch { return false; }
    }
    if(payload.work !== undefined && !validWork(payload.work)) return false;
    if(payload.episodes !== undefined && !validEpisodes(payload.episodes)) return false;
    if(payload.yearGoals !== undefined && !validYearGoals(payload.yearGoals)) return false;
    if(payload.monthlyGoals !== undefined && (!payload.monthlyGoals || typeof payload.monthlyGoals !== 'object' || Array.isArray(payload.monthlyGoals))) return false;
    const habitsValid = payload.habits.every(habit => {
        if(habit?.mode === 'once') return Boolean(String(habit.name || '').trim()) && isStrictDateKey(habit.startDate);
        const normalized = normalizeHabitRecord(habit);
        return normalized && (habit.periods === undefined || (Array.isArray(habit.periods)
            && (normalized.periods?.length || 0) === habit.periods.length));
    });
    if(!habitsValid) return false;
    const validTaskStatuses = new Set([undefined, false, true, TASK_STATUS.PENDING, TASK_STATUS.DONE, TASK_STATUS.SKIPPED, 'later']);
    const tasksValid = (payload.tasks || []).every(task => task && typeof task === 'object'
        && isStrictDateKey(task.date || task.dateKey || task.startDate)
        && (task.kind === 'separator' || Boolean(String(task.name || '').trim()))
        && validTaskStatuses.has(task.status));
    if(!tasksValid) return false;
    const completionsValid = Object.entries(payload.completions).every(([dateKey, values]) => isStrictDateKey(dateKey)
        && values && typeof values === 'object' && !Array.isArray(values)
        && Object.values(values).every(status => [false, true, TASK_STATUS.PENDING, TASK_STATUS.DONE, TASK_STATUS.SKIPPED, 'later'].includes(status)));
    if(!completionsValid) return false;
    const skipsValid = Object.entries(payload.taskRolloverSkips || {}).every(([dateKey, ids]) => isStrictDateKey(dateKey) && Array.isArray(ids) && ids.every(id => typeof id === 'string' || typeof id === 'number'));
    if(!skipsValid) return false;
    const colorsValid = Object.entries(payload.dayColors || {}).every(([dateKey, color]) => isStrictDateKey(dateKey) && isDayColor(color));
    if(!colorsValid) return false;
    return true;
}

function backupSummary(source){
    const tasks = source.tasks.filter(task => task.kind !== 'separator').length;
    const separators = source.tasks.length - tasks;
    const completedHabits = Object.values(source.completions).reduce((total, day) => total + Object.keys(day).length, 0);
    const notes = Object.values(source.monthlyNotes || {}).reduce((total,list)=>total+list.length,(source.permanentNotes?.length || 0)+(source.temporaryNotes?.length || 0));
    const counts = [['Habitudes',source.habits.length],['Tâches',tasks],['Séparateurs',separators],['Validations',completedHabits],['Notes',notes]];
    if(source.work) counts.push(['Salaire et planning',Object.keys(source.work).length]);
    return counts.filter(([,n])=>n).map(([label,n])=>t(label)+' '+n).join(' · ');
}

function getHabitStatus(dateKey, habitName){
    const raw = data.completions?.[dateKey]?.[habitName];
    if (raw === true || raw === HABIT_STATUS.DONE) return HABIT_STATUS.DONE;
    return HABIT_STATUS.PENDING;
}

function isHabitDone(dateKey, habitName){
    return getHabitStatus(dateKey, habitName) === HABIT_STATUS.DONE;
}

function setHabitStatus(dateKey, habitName, status){
    if (!data.completions[dateKey]) data.completions[dateKey] = Object.create(null);
    if (status === HABIT_STATUS.PENDING) {
        delete data.completions[dateKey][habitName];
        if (Object.keys(data.completions[dateKey]).length === 0) delete data.completions[dateKey];
        return;
    }
    data.completions[dateKey][habitName] = status;
}

function showToast(message, tone = 'info'){
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    if(stack.lastElementChild?.textContent === message) return;
    // A new success supersedes the last one. Keep errors visible.
    stack.querySelector('.app-toast:not(.app-toast--error)')?.remove();
    const toast = document.createElement('div');
    toast.className = `app-toast${tone === 'error' ? ' app-toast--error' : ''}`;
    toast.textContent = message;
    stack.appendChild(toast);
    window.setTimeout(() => {
        if(!toast.isConnected) return;
        const fade = move(toast,[{opacity:1},{opacity:0,transform:'translateY(4px)'}],140);
        if(fade) fade.finished.then(()=>toast.remove(),()=>toast.remove());
        else toast.remove();
    },tone === 'error' ? 3600 : 2100);
}

function bindInputEnterSubmit(form, submitButton){
    if(!form || !submitButton) return;
    form.addEventListener('keydown', (event) => {
        const target = event.target;
        const isSubmittableInput = target instanceof HTMLInputElement && !['radio', 'checkbox', 'file', 'button', 'submit'].includes(target.type);
        if(event.key !== 'Enter' || event.isComposing || !isSubmittableInput) return;
        event.preventDefault();
        form.requestSubmit(submitButton);
    });
}

// How each window that is not a <dialog> closes when one presses beside it, or goes back.
const windowClosers = new Map();
const textInputModal = document.getElementById('textInputModal');
const textInputForm = document.getElementById('textInputForm');
const textInputTitle = document.getElementById('textInputTitle');
const textInputDescription = document.getElementById('textInputDescription');
const textInputValue = document.getElementById('textInputValue');
const textInputMultiline = document.getElementById('textInputMultiline');
const textInputMultilineHint = document.getElementById('textInputMultilineHint');
const textInputConfirm = document.getElementById('textInputConfirm');
const textInputCancel = document.getElementById('textInputCancel');
let textInputResolver = null;
// What was being added when one went back, by window title: found again at the next opening.
const textDrafts = new Map();
let textInputAdds = false;
let textInputUsesMultiline = false;

function closeTextInputModal(value = null){
    textInputModal.classList.add('hidden');
    textInputModal.classList.remove('flex');
    const resolve = textInputResolver;
    textInputResolver = null;
    resolve?.(value);
}

function requestTextInput({ title, description = '', value = '', placeholder = 'Nom', confirmLabel = 'Ajouter', multiline = false }){
    if(textInputResolver) closeTextInputModal(null);
    textInputUsesMultiline = multiline;
    const listInput = multiline && !value;
    textInputAdds = !value;
    const draft = textInputAdds && textDrafts.get(title) || '';
    textDrafts.delete(title);
    textInputForm.dataset.list = String(listInput);
    textInputTitle.textContent = title;
    textInputDescription.textContent = description;
    const activeInput = multiline ? textInputMultiline : textInputValue;
    const inactiveInput = multiline ? textInputValue : textInputMultiline;
    activeInput.value = value || draft;
    activeInput.placeholder = placeholder;
    activeInput.classList.remove('hidden');
    inactiveInput.classList.add('hidden');
    textInputMultilineHint.classList.toggle('hidden', !listInput);
    if(multiline) textInputMultiline.setAttribute('aria-label',listInput ? t('Liste de tâches') : title);
    textInputConfirm.textContent = confirmLabel;
    popupOrigin(textInputModal);
    textInputModal.classList.remove('hidden');
    textInputModal.classList.add('flex');
    // Focus within the original tap so mobile keyboards open on the first attempt.
    dialogOpeners.set(textInputModal, document.activeElement);
    activeInput.focus({ preventScroll:true });
    if(value) activeInput.select();
    return new Promise(resolve => { textInputResolver = resolve; });
}

textInputForm?.addEventListener('submit', event => {
    event.preventDefault();
    closeTextInputModal(textInputUsesMultiline ? textInputMultiline.value : textInputValue.value);
});
bindInputEnterSubmit(textInputForm, textInputConfirm);
textInputMultiline?.addEventListener('keydown', event => {
    if(event.key !== 'Enter' || event.isComposing || (!event.ctrlKey && !event.metaKey)) return;
    event.preventDefault();
    textInputForm.requestSubmit(textInputConfirm);
});
textInputCancel?.addEventListener('click', () => closeTextInputModal(null));
bindOverlayClose(textInputModal,()=>{
    const input = textInputUsesMultiline ? textInputMultiline : textInputValue;
    if(input.value.trim() || (textInputUsesMultiline && input.value.includes('\n'))) textInputForm.requestSubmit(textInputConfirm);
    else closeTextInputModal(null);
},()=>{
    const {value} = textInputUsesMultiline ? textInputMultiline : textInputValue;
    if(textInputAdds && value.trim()) textDrafts.set(textInputTitle.textContent,value);
    closeTextInputModal(null);
});

const caches = { streaks:new Map(), bestStreak:new Map(), monthRate:new Map() };
const clearAllCaches = ()=>{ for(const cache of Object.values(caches)) cache.clear(); };
const clearHabitCaches = (habitName)=>{ caches.streaks.delete(habitName); caches.bestStreak.delete(habitName); for(const k of caches.monthRate.keys()){ if(k.startsWith(habitName+'|')) caches.monthRate.delete(k); } };

const homePage = document.getElementById('homePage');
const yearsContainer = homePage;
const addHabitBtn = document.getElementById('addHabitBtn');

const dayPage = document.getElementById('dayPage');
const dayTitle = document.getElementById('dayTitle');
const dayTitleSub = document.getElementById('dayTitleSub');
const dayAdd = document.getElementById('dayAdd');
dayAdd.append(icon('add'));
const mobileDayColor = document.getElementById('mobileDayColor');
const dayHabitsList = document.getElementById('dayHabitsList');


const monthModal = document.getElementById('modalMonth');
const monthSummary = document.getElementById('monthSummary');
const monthModalTitle = document.getElementById('monthModalTitle');

const yearModal = document.getElementById('modalYear');
const yearSummary = document.getElementById('yearSummary');
const yearModalTitle = document.getElementById('yearModalTitle');

const burgerBtn   = document.getElementById('burgerBtn');
const navPanel    = document.getElementById('navPanel');
const navOverlay  = document.getElementById('navOverlay');
const menuImport  = document.getElementById('menuImport');
// Gestion de l'import JSON
const fileInput = document.getElementById('fileInput');

fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if(!initialSynced){ fileInput.value = ''; showToast(t('Attends le chargement de tes données avant un import.'), 'error'); return; }

    try {
    if(file.size > MAX_BACKUP_BYTES) throw new Error('backup-too-large');
    const imported = unwrapBackupPayload(JSON.parse(await file.text()));
    if(!validateBackupData(imported)) throw new Error('invalid-backup');

    const previousRevision = Number.isFinite(Number(data._rev)) ? Number(data._rev) : 0;
    const normalized = normalizeData(imported);
    // Announce what the file holds, not what is kept from this account.
    const incoming = backupSummary(normalized) || '';
    if(imported.temporaryNotes === undefined && data.temporaryNotes) normalized.temporaryNotes = data.temporaryNotes;
    if(imported.permanentNotes === undefined && data.permanentNotes) normalized.permanentNotes = data.permanentNotes;
    if(imported.monthlyNotes === undefined && data.monthlyNotes) normalized.monthlyNotes = data.monthlyNotes;
    if(imported.work === undefined && data.work) normalized.work = data.work;
    if(imported.episodes === undefined && data.episodes) normalized.episodes = data.episodes;
    if(imported.yearGoals === undefined && data.yearGoals) normalized.yearGoals = data.yearGoals;
    // Goals kept from this account cannot follow a habit the file does not have.
    if(imported.monthlyGoals === undefined && data.monthlyGoals) normalized.monthlyGoals = data.habits
        .filter(habit=>!normalized.habits.some(({id})=>id === habit.id))
        .reduce((plans,{id})=>forgetHabit(plans,{id,name:''}),data.monthlyGoals);
    if(imported.habits.length && !normalized.habits.length) throw new Error('invalid-habits');
    if(imported.tasks?.length && !normalized.tasks.length) throw new Error('invalid-tasks');
    const question=t('Remplacer les données actuelles par cette sauvegarde ?');
    if(!await askConfirm({title:question,text:incoming,action:t('Remplacer'),cancel:t('Annuler'),symbol:'download'})){
        fileInput.value='';
        return;
    }
    normalized._rev = previousRevision;
    delete normalized._lastWriteId;
    data = normalized;
    clearAllCaches();
    closeDayColorPicker();
    renderVisibleDataAfterFullChange();
    // The file is the truth: a task once carried over comes back even without its origin.
    if(!await persistDebounced(SAVE_DELAY,{restoring:true})) return;
    showToast([t('Importation réussie'),backupSummary(data)].filter(Boolean).join(' · '));

    } catch (err) {
    console.error("Erreur d'import JSON :", err);
    const message = err?.message === 'backup-too-large'
        ? 'Ce fichier dépasse la taille maximale de 8 Mo.'
        : err?.message === 'unsupported-backup-version'
            ? 'Cette sauvegarde provient d’une version plus récente de HBTRK.'
            : 'Impossible de lire ce fichier. Vérifie qu’il s’agit bien d’un export HBTRK.';
    showToast(t(message), 'error');
    } finally {
    fileInput.value = '';
    }
});


const menuExport  = document.getElementById('menuExport');
const menuCalendar = document.getElementById('menuCalendar');
const menuLogout  = document.getElementById('menuLogout');
const menuInstall = document.getElementById('menuInstall');
// Opened from its icon, there is nothing left to install.
const installed = navigator.standalone===true || matchMedia('(display-mode: standalone)').matches;
menuInstall.hidden = installed;
// Its offline copy and its photos are not a cache the browser may empty.
if(installed) navigator.storage?.persist?.().catch(()=>{});

const modalInstall = document.getElementById('modalInstall');
const closeInstall = document.getElementById('closeInstall');
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    menuInstall.hidden = true;
    showToast(t('HBTRK est installé.'));
});

const appTitle = document.getElementById('appTitle');
const syncStatus = document.getElementById('syncStatus');
const syncStatusLabel = document.getElementById('syncStatusLabel');
const syncNotice = document.getElementById('syncNotice');
const syncNoticeMessage = document.getElementById('syncNoticeMessage');
const syncRetry = document.getElementById('syncRetry');
const undoButton = document.getElementById('undoButton');
const taskSelectionBar = document.getElementById('taskSelectionBar');

let focusedDateKey = null;
let taskSelection = null;
let habitSelection = null;
const habitSelectionBar = document.getElementById('habitSelectionBar');
let taskDrag = null;
const now = new Date(); let currentYear = now.getFullYear(); let currentMonth = now.getMonth();
const phoneViewport = window.matchMedia('(max-width:639px), (pointer:coarse) and (orientation:landscape) and (max-height:639px)');
// The year of goals is a page of its own: the wheel only shows it while it is open.
// Only habits and tasks have a calendar. Notes, pay and the schedule open as pages.
const calendarModes = ()=>preferences.modes.filter(mode=>['habits','tasks'].includes(mode));
const calendarMode = mode => calendarModes().includes(mode) ? mode : calendarModes()[0] || 'tasks';
const isPageMode = mode => mode === 'notes' || isWorkMode(mode);
const visibleMode = mode => mode === 'goals' || preferences.modes.includes(mode) ? mode : preferences.modes[0];
let mobileDayMode = visibleMode('tasks');
let preferredNoteDay = null;
let expandedMonthKey = null, lastMonthKey = null;
let expandedMonthMode = calendarMode('tasks');
let expandedMonthFocusDateKey = null;
let homeRenderDirty = false;
let homeCellsDirty = false; // only checks changed: the months stay, their days are repainted
let calendarYearObserver = null;
let dayCellRefreshToken = 0;
let minYear = 2025; let maxYear = currentYear + 5;
const isSmall = () => phoneViewport.matches;

const formatDateKey = (d)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
let calendarDateLabel = new Intl.DateTimeFormat(locale(), { weekday:'long', day:'numeric', month:'long', year:'numeric' });
const calendarScrollBehavior = () => reduced.matches ? 'instant' : 'smooth';
let renderedTodayKey = formatDateKey(now);
const parseDateKey = (s)=> new Date(s+'T00:00:00');
const isValidDateKey = (value)=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    const parsed = parseDateKey(value);
    return !Number.isNaN(parsed.getTime()) && formatDateKey(parsed) === value;
};
const undatedScope = scope => scope === 'permanent' || scope === 'temporary';
const notebookLabel = scope => t(scope === 'temporary' ? 'Notes temporaires' : 'Notes permanentes');
const updateRouteHash = (hash, replace = false, state = null)=>{
    if(window.location.hash === hash) return;
    history[replace ? 'replaceState' : 'pushState'](state, '', hash);
};
const calendarDayNumber = (d)=> Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
const localizedMonths = width => {
    const formatter = new Intl.DateTimeFormat(locale(), { month:width });
    return Array.from({length:12},(_,month) => formatter.format(new Date(2026,month,1)));
};
let shortMonths = localizedMonths('short'), longMonths = localizedMonths('long');
const monthNameShort = month => shortMonths[month];
const monthNameLong = month => longMonths[month];
const localizedWeekdays = width => {
    const formatter = new Intl.DateTimeFormat(locale(), { weekday:width });
    return Array.from({length:7},(_,day) => formatter.format(new Date(2026,5,1 + day)));
};
let shortWeekdays = localizedWeekdays('short'), narrowWeekdays = localizedWeekdays('narrow');

const isHabitActiveOn = (h, dateKey, date) => {
    if(h.deletedAt && dateKey >= h.deletedAt) return false;
    if(dateKey < h.startDate){
        h = h.periods?.find(period=>dateKey >= period.startDate && dateKey < period.deletedAt);
        if(!h) return false;
    }
    // Calendar and recap loops share one local date across all habits in a day.
    const d = date || parseDateKey(dateKey);
    if(h.mode === 'weekly') return Array.isArray(h.daysOfWeek) && h.daysOfWeek.includes(d.getDay());
    if(h.mode === 'interval'){
        if(typeof h.everyXDays !== 'number' || h.everyXDays < 1) return false;
        const days = calendarDayNumber(d) - calendarDayNumber(parseDateKey(h.startDate));
        return days >= 0 && days % h.everyXDays === 0;
    }
    if(h.mode === 'monthly') return d.getDate() === h.dayOfMonth;
    // Legacy schedules without an explicit mode.
    return h.frequency === 'daily' || (h.frequency === 'weekly' && d.getDay() === 1)
        || (h.frequency === 'monthly' && d.getDate() === 1);
};

const getCompletionRate = (dateKey)=>{ const activeHabits = data.habits.filter(h=>isHabitActiveOn(h,dateKey)); if(activeHabits.length===0) return 0; const completed = activeHabits.filter(h=>isHabitDone(dateKey, h.name)).length; return completed / activeHabits.length; };

const headerEl = document.querySelector('header');
const userBadge = document.getElementById('userBadge');
const userNamePart = document.getElementById('userNamePart');

function extractLocalPart(email){
    if(!email || typeof email !== 'string') return '';
    const at = email.indexOf('@');
    return at > 0 ? email.slice(0, at) : email;
}

const hideAppForAuth = (hide) => {
    document.documentElement.classList.add('opening');
    const method = hide ? 'add' : 'remove';
    headerEl.classList[method]('hidden');
    homePage.classList[method]('hidden');
    dayPage.classList[method]('hidden');

    navIsOpen = false;
    // Signing out is done from the menu: left behind, this class kept the column of the phone invisible.
    document.documentElement.classList.remove('has-menu');
    navOverlay.classList.add('hidden');
    navPanel.classList.add('hidden');
    navPanel.setAttribute('aria-hidden','true');
    navPanel.style.visibility = 'hidden';
    burgerBtn?.setAttribute('aria-expanded', 'false');

    modalAddHabit.classList.add('hidden'); modalAddHabit.classList.remove('flex');
    monthModal.classList.add('hidden');    monthModal.classList.remove('flex');
    yearModal.classList.add('hidden');     yearModal.classList.remove('flex');
    modalInstall.classList.add('hidden');  modalInstall.classList.remove('flex');
    if(textInputModal.classList.contains('flex')) closeTextInputModal(null);
};

const cmpDateStr = (a,b)=> (a<b? -1 : a>b? 1 : 0);

function normalizeHabitName(name){
    return String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr-FR');
}

function findHabitNameConflict(name, excludedHabit = null){
    const normalized = normalizeHabitName(name);
    return data.habits.find(h => h !== excludedHabit && normalizeHabitName(h.name) === normalized) || null;
}

function addHabitSmart(habitObj){
    const cleanName = String(habitObj.name || '').trim().replace(/\s+/g, ' ');
    if (!cleanName) return { action: 'invalid' };
    const duplicate = findHabitNameConflict(cleanName);
    if(duplicate){
        const resumed = resumeHabit(duplicate,habitObj);
        if(!resumed) return {action:'duplicate',target:duplicate};
        data.habits[data.habits.indexOf(duplicate)] = resumed;
        return {action:'resumed',target:resumed};
    }
    const created = normalizeHabitRecord({...habitObj,id:makeTaskId(),name:cleanName});
    if(!created) return {action:'invalid'};
    data.habits.push(created);
    return {action:'added',target:created};
}

let navIsOpen = false;           // vrai si le menu est censé être ouvert

const menuPane = document.getElementById('menuPane');
const optionsPane = document.getElementById('optionsPane');
const menuOptions = document.getElementById('menuOptions');
const optionsBack = document.getElementById('optionsBack');
const usage=document.getElementById('storageUsage');
usage.ontoggle=()=>{
    const body=usage.querySelector('div');
    body.replaceChildren();
    if(!usage.open || !initialSynced) return;
    const {size,limit,groups}=storageBreakdown(data);
    const meter=document.createElement('meter');
    meter.max=limit;
    meter.value=size;
    meter.setAttribute('aria-label',t('Stockage estimé'));
    body.append(meter);
    const format=new Intl.NumberFormat(locale(),{style:'unit',unit:'kilobyte',maximumFractionDigits:1});
    for(const [label,bytes] of [[t('Total')+' · '+Math.ceil(100*size/limit)+' %',size],...groups]){
        const row=document.createElement('div');
        const value=document.createElement('bdi');
        value.textContent=format.format(bytes/1000);
        row.append(t(label),value);
        body.append(row);
    }
    // Tasks are the first cause of growth: two years stay, the backup keeps the rest.
    const year=new Date().getFullYear()-1, old=data.tasks.filter(task=>task.date<year+'-01-01').length;
    if(!old) return;
    const button=document.createElement('button');
    button.type='button';
    button.className='app-button';
    button.append(icon('download'),t('Archiver les tâches d’avant {n}').replace('{n}',year));
    button.onclick=()=>archiveTasks(year,old);
    body.append(button);
};
async function archiveTasks(year,count){
    const sure=await askConfirm({title:t('Archiver les tâches d’avant {n}').replace('{n}',year)+' ?',
        text:t('{n} lignes quittent HBTRK, après l’export d’une sauvegarde complète. Habitudes, notes et salaire ne changent pas.').replace('{n}',count),
        action:t('Archiver'),cancel:t('Annuler'),symbol:'download',danger:false});
    if(!sure || !await exportBackup()) return;
    // A browser never says whether a download was kept: only the owner can.
    if(!await askConfirm({title:t('La sauvegarde est bien enregistrée ?'),
        text:t('Vérifie le fichier avant de continuer : les tâches retirées ne se retrouvent que dedans.'),
        action:t('Retirer les tâches'),cancel:t('Annuler'),symbol:'trash'})) return;
    data.tasks=data.tasks.filter(task=>task.date>=year+'-01-01');
    clearAllCaches();
    renderVisibleDataAfterFullChange();
    if(await persistDebounced()) showToast(t('Tâches archivées dans la sauvegarde.'));
    usage.ontoggle();
}
function displayMenuOptions(open,animate=true){
    usage.open=false;
    usage.querySelector('summary').textContent=t('Stockage estimé');
    if(openStatusPalette){ openStatusPalette = null; renderStatusSettings(); }
    menuPane.hidden = open;
    optionsPane.hidden = !open;
    if(open) workUI.renderJobOrder();
    menuOptions.setAttribute('aria-expanded',String(open));
    navPanel.scrollTop = 0;
    if(!animate) return;
    const direction = (open ? -1 : 1) * (document.documentElement.dir === 'rtl' ? -1 : 1);
    move(open ? optionsPane : menuPane,[
        {opacity:.25,transform:'translateX('+direction*26+'px)'},{opacity:1,transform:'none'}
    ],210);
    (open ? optionsBack : menuOptions).focus({preventScroll:true});
}
for(const [id,symbol] of Object.entries({optionsLook:'palette',optionsModes:'list',optionsGestures:'move',optionsData:'download',optionsApp:'tip'})){
    const group = document.getElementById(id), summary = group.firstElementChild;
    summary.prepend(icon(symbol));
    summary.append(icon('chevron'));
    group.addEventListener('toggle',()=>{
        if(!group.open || optionsPane.hidden) return;
        enter(group.lastElementChild,-1,true);
        group.scrollIntoView({block:'nearest'});
    });
}
menuOptions.onclick = () => displayMenuOptions(true);
optionsBack.onclick = () => displayMenuOptions(false);
document.getElementById('closeOptions').onclick = closeNavPanel;
const morphMenu = open => morphPanel(navPanel,burgerBtn,open,[optionsPane.hidden ? menuPane : optionsPane]);

function openNavPanel() {
    const shade = navOverlay.classList.contains('hidden') ? 0 : getComputedStyle(navOverlay).opacity;
    closeDayColorPicker();
    displayMenuOptions(false,false);
    navIsOpen = true;
    navPanel.classList.remove('hidden');
    document.documentElement.classList.add('has-menu');
    navOverlay.classList.remove('hidden');
    navOverlay.style.pointerEvents = '';
    navPanel.style.visibility = 'visible';
    navPanel.scrollTop = 0;
    navPanel.inert = false;
    navPanel.setAttribute('aria-hidden','false');
    burgerBtn.setAttribute('aria-expanded','true');
    morphMenu(true);
    move(navOverlay,[{opacity:shade},{opacity:1}],170);
    document.getElementById('closeMenu').focus({preventScroll:true});
}

function closeNavPanel() {
    if(!navIsOpen) return;
    navIsOpen = false;
    if(openStatusPalette){
        openStatusPalette = null;
        renderStatusSettings();
    }
    burgerBtn.setAttribute('aria-expanded','false');
    if(navPanel.contains(document.activeElement)) burgerBtn.focus({preventScroll:true});
    navPanel.inert = true;
    navPanel.setAttribute('aria-hidden','true');
    // What the menu had covered comes back while it shrinks, not after.
    document.documentElement.classList.remove('has-menu');
    navOverlay.style.pointerEvents = 'none';
    move(navOverlay,[{opacity:getComputedStyle(navOverlay).opacity},{opacity:0}],150)?.effect.updateTiming({fill:'forwards'});
    const hide = () => {
        if(navIsOpen) return;
        navOverlay.classList.add('hidden');
        for(const fade of navOverlay.getAnimations()) fade.cancel();
        navPanel.classList.add('hidden');
        navPanel.style.visibility = 'hidden';
    };
    const animation = morphMenu(false);
    if(animation) animation.finished.then(hide,hide);
    else hide();
}

burgerBtn.addEventListener('click',event=>{
    event.stopPropagation(); // The outside-click handler would close it at once.
    if(navIsOpen) return closeNavPanel();
    menuCalendar.querySelector('span').textContent = t(dayPage.classList.contains('hidden') ? 'Vue Jour' : 'Calendrier');
    openNavPanel();
});

document.getElementById('closeMenu').onclick = closeNavPanel;
const stepBackInMenu = ()=>optionsPane.hidden ? closeNavPanel() : displayMenuOptions(false);
windowClosers.set(navPanel,stepBackInMenu);
navOverlay.onclick = closeNavPanel;
document.addEventListener('keydown', event => {
    if(!navIsOpen || document.querySelector('dialog[open]')) return;
    if(event.key === 'Escape'){
        event.preventDefault();
        stepBackInMenu();
    }
    if(event.key === 'Tab'){
        const targets = [...navPanel.querySelectorAll('button:enabled,input:enabled,a[href],select:enabled')].filter(el=>el.getClientRects().length);
        const first = targets[0], last = targets.at(-1);
        if((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)){
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        }
    }
});

// The button answers in the frame of the press, the page is built in the next one.
let viewFrame = 0;
menuCalendar.onclick = () => {
    closeNavPanel();
    if(!calendarSwitch.hidden) feedback(calendarSwitch.querySelector('svg'));
    cancelAnimationFrame(viewFrame);
    viewFrame = requestAnimationFrame(()=>setTimeout(switchView));
};
function switchView(){
    if(dayPage.classList.contains('hidden')){
        mobileDayMode = expandedMonthMode;
        const now = formatDateKey(new Date());
        const [year,month] = (expandedMonthKey || lastMonthKey || '').split('-').map(Number);
        const first = year ? formatDateKey(new Date(year,month,1)) : now;
        const sameMonth = key => key?.slice(0,7) === first.slice(0,7);
        showDayPage([expandedMonthFocusDateKey,focusedDateKey,now].find(sameMonth) || first);
    } else {
        if(!calendarModes().length) return;
        leaveYearGoals();
        expandedMonthMode = calendarMode(calendarModes().includes(mobileDayMode) ? mobileDayMode : expandedMonthMode);
        goHome(focusedDateKey);
    }
}

menuImport.onclick = () => {
    if(!initialSynced) return;
    document.getElementById('fileInput').click();
    closeNavPanel();
};

async function exportBackup(){
    const backup = createBackupPayload();
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
    const saved=await saveFile(blob,`HBTRK-backup-${formatDateKey(new Date())}.json`);
    if(saved) showToast([t('Sauvegarde exportée'),backupSummary(backup.data)].filter(Boolean).join(' · '));
    return saved;
}
menuExport.onclick = () => {
    if(!initialSynced) return;
    exportBackup();
    closeNavPanel();
};

menuLogout.onclick = async () => {
    if(!auth) return forgetSession();
    try { await signOut(auth); } catch(e){ console.error(e); }
    closeNavPanel();
};

menuInstall.onclick = async () => {
    closeNavPanel();
    if(deferredInstallPrompt){
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if(choice.outcome === 'accepted') showToast(t('Installation lancée.'));
        return;
    }
    const device = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.maxTouchPoints>1 && /Macintosh/.test(navigator.userAgent) ? 'ios'
        : /Android/.test(navigator.userAgent) ? 'android' : 'desktop';
    for(const step of modalInstall.querySelectorAll('[data-device]')) step.hidden = step.dataset.device!==device;
    popupOrigin(modalInstall);
    modalInstall.classList.remove('hidden');
    modalInstall.classList.add('flex');
    requestAnimationFrame(()=>closeInstall?.focus({ preventScroll:true }));
};

closeInstall.onclick = () => {
    modalInstall.classList.add('hidden');
    modalInstall.classList.remove('flex');
};

function habitStreakHistory(habitName, throughDateKey){
    let history = caches.streaks.get(habitName);
    if(history?.values.has(throughDateKey)) return history;
    const habit = data.habits.find(h=>h.name===habitName);
    if(!habit) return null;
    if(!history){
        history = { next:parseDateKey(habit.periods?.[0]?.startDate || habit.startDate), values:new Map(), current:0, best:0 };
        caches.streaks.set(habitName, history);
    }
    const through = parseDateKey(throughDateKey);
    // Each scheduled day is evaluated once per data revision, not once for
    // every calendar cell/badge. Local dates also handle DST and rest days.
    while(history.next <= through){
        const key = formatDateKey(history.next);
        if(isHabitActiveOn(habit, key, history.next)){
            history.current = isHabitDone(key, habitName) ? history.current + 1 : 0;
            history.best = Math.max(history.best, history.current);
        }
        history.values.set(key, history.current);
        history.next.setDate(history.next.getDate() + 1);
    }
    return history;
}

function computeStreakForHabit(habitName, asOfDateKey){
    return habitStreakHistory(habitName, asOfDateKey)?.values.get(asOfDateKey) || 0;
}

function computeBestStreakCached(habitName){
    if(caches.bestStreak.has(habitName)) return caches.bestStreak.get(habitName);
    let last = '';
    for(const key of Object.keys(data.completions)) if(key > last) last = key;
    const best = last ? habitStreakHistory(habitName,last)?.best || 0 : 0;
    caches.bestStreak.set(habitName,best); return best;
}

function monthRateCached(h, year, month){ const key=`${h.name}|${year}-${month}`; if(caches.monthRate.has(key)) return caches.monthRate.get(key); const r = monthRate(h, year, month); caches.monthRate.set(key,r); return r; }
function monthRate(h, year, month){
    const days = new Date(year, month+1, 0).getDate();
    let planned = 0, done = 0;
    for(let d=1;d<=days;d++){
        const date = new Date(year,month,d);
        const key = formatDateKey(date);
        if(!isHabitActiveOn(h,key,date)) continue;
        planned++;
        if(isHabitDone(key,h.name)) done++;
    }
    return planned ? done/planned : 0;
}

function expandedMonthCard(year, month){
    return document.querySelector(`.month-task-card[data-year="${year}"][data-month="${month}"]`);
}

function refreshHomeMonthCard(year, month, { animate = true, placed = false } = {}){
    const current = expandedMonthCard(year, month);
    if(!current) return null;
    // Reading the position lays out the month about to be replaced: skip it when a day is scrolled to next.
    const scrollLeft = !placed && current.querySelector('.compact-calendar-wrap')?.scrollLeft || 0;
    const replacement = makeHomeMonthCard(year, month);
    if(!animate) replacement.classList.add('is-local-refresh');
    current.replaceWith(replacement);
    if(animate) revealMonth(replacement,replacement.classList.contains('is-expanded'));
    const wrap = replacement.querySelector('.compact-calendar-wrap');
    // Writing the default position would force a layout of the whole calendar.
    if(wrap && scrollLeft) wrap.scrollLeft = scrollLeft;
    return replacement;
}

// The calendar and the day share the window's scroll. Coming back, the month is
// placed in the same task that shows it, so no frame ever shows another year.
let calendarShownAt = 0;
function placeExpandedMonth(year, month, dateKey = null, smooth = false){
    const card = expandedMonthCard(year, month);
    if(!card?.classList.contains('is-expanded') || homePage.classList.contains('hidden')) return;
    const focusedDay = dateKey ? card.querySelector(`.compact-day[data-date-key="${dateKey}"]`) : null;
    if(focusedDay){
        const previous = card.querySelector('.is-focused-day');
        if(previous && previous !== focusedDay){
            previous.classList.remove('is-focused-day');
            previous.removeAttribute('tabindex');
        }
        focusedDay.classList.add('is-focused-day');
        focusedDay.tabIndex = -1;
    }
    const target = focusedDay || card;
    // Don't animate through years of lazy calendar placeholders.
    const near = Math.abs(target.getBoundingClientRect().top) <= window.innerHeight * 1.5;
    const behavior = smooth && near ? calendarScrollBehavior() : 'instant';
    const tall = focusedDay && focusedDay.offsetHeight > window.innerHeight-180;
    target.scrollIntoView({ block:focusedDay && !tall ? 'center' : 'start', inline:'nearest', behavior });
    const wrap = focusedDay?.closest('.compact-calendar-wrap');
    if(wrap && wrap.scrollWidth > wrap.clientWidth){
        const day = focusedDay.getBoundingClientRect(), box = wrap.getBoundingClientRect();
        wrap.scrollTo({ left:wrap.scrollLeft + day.left - box.left - (wrap.clientWidth - day.width) / 2, behavior });
    }
    focusedDay?.querySelector('.compact-day-number')?.focus({ preventScroll:true });
}

function syncHomeModeControl(){
    placeControls();
    actionDock.dataset.monthAdd = String(expandedMonthMode === 'habits');
    if(homePage.classList.contains('hidden')) return;
    dayMode.setAttribute('aria-label', t('Contenu du mois'));
    dayMode.renderMode(expandedMonthMode);
}

function openExpandedMonth(year, month, mode = 'tasks', dateKey = null, unfold = false){
    if(!calendarModes().length) return openPageFromCalendar(year,month,dateKey,preferences.modes[0]);
    notesUI.clear();
    clearHabitSelection();
    clearTaskSelection();
    const todayKey = formatDateKey(new Date());
    const today = parseDateKey(todayKey);
    const targetDateKey = dateKey || (today.getFullYear() === year && today.getMonth() === month ? todayKey : null);
    const previousMonthKey = expandedMonthKey;
    lastMonthKey = expandedMonthKey = `${year}-${month}`;
    expandedMonthMode = calendarMode(mode);
    expandedMonthFocusDateKey = targetDateKey;
    if(previousMonthKey && previousMonthKey !== expandedMonthKey){
        const [previousYear, previousMonth] = previousMonthKey.split('-').map(Number);
        refreshHomeMonthCard(previousYear, previousMonth);
    }
    refreshHomeMonthCard(year, month, {animate:unfold,placed:!!targetDateKey});
    syncHomeModeControl();
    placeExpandedMonth(year, month, targetDateKey, unfold);
}

function setExpandedMonthMode(mode, year, month){
    if(isPageMode(mode)) return openPageFromCalendar(year,month,expandedMonthFocusDateKey,mode);
    notesUI.clear();
    clearHabitSelection();
    if(expandedMonthKey !== `${year}-${month}`) return openExpandedMonth(year, month, mode);
    if(expandedMonthMode === mode) return;
    clearTaskSelection();
    expandedMonthMode = calendarMode(mode);
    closeDayColorPicker();
    refreshHomeMonthCard(year, month, {animate:false});
    syncHomeModeControl();
    placeExpandedMonth(year, month, expandedMonthFocusDateKey);
}

function closeExpandedMonth(year, month){
    notesUI.clear();
    clearHabitSelection();
    if(expandedMonthKey !== `${year}-${month}`) return;
    clearTaskSelection();
    expandedMonthKey = null;
    expandedMonthFocusDateKey = null;
    closeDayColorPicker();
    refreshHomeMonthCard(year, month);
    syncHomeModeControl();
    requestAnimationFrame(() => expandedMonthCard(year, month)?.scrollIntoView({ block:'center', inline:'nearest', behavior:calendarScrollBehavior() }));
}

function makeHomeMonthCard(y, m){
    const expanded = expandedMonthKey === `${y}-${m}`;
    const month=document.createElement('div');
    month.className='p-3 rounded-lg month-task-card';
    month.dataset.year=y;
    month.dataset.month=m;
    month.classList.toggle('is-current-month', y === currentYear && m === currentMonth);
    if(expanded) month.classList.add('compact-month-card','is-expanded');

    const titleRow=document.createElement('div');
    titleRow.className='month-title-row';
    const mtitle=document.createElement('button');
    mtitle.type='button';
    mtitle.className='month-name-button';
    mtitle.textContent=expanded ? monthNameLong(m)+' '+y : monthNameShort(m);
    mtitle.dataset.year=y;
    mtitle.dataset.month=m;
    mtitle.setAttribute('aria-label', (expanded ? mtitle.textContent : mtitle.textContent+' '+y)+' · '+t('Voir le bilan'));
    mtitle.title=monthNameLong(m)+' '+y+' · '+t('Voir le bilan');
    mtitle.onclick=()=>openMonthModal(y,m);

    if(expanded){
        const controls=document.createElement('div');
        controls.className='expanded-month-controls';
        const close=document.createElement('button');
        close.type='button';
        close.className='close-button';
        close.setAttribute('aria-label', `${t('Fermer')} · ${monthNameLong(m)} ${y}`);
        close.title=close.getAttribute('aria-label');
        close.onclick=()=>closeExpandedMonth(y,m);
        controls.append(close);
        titleRow.append(mtitle, controls);
    } else {
        const expand=document.createElement('button');
        expand.type='button';
        expand.className='month-expand-button';
        expand.setAttribute('aria-label', `${t('Développer')} · ${monthNameLong(m)} ${y}`);
        expand.title=expand.getAttribute('aria-label');
        expand.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        // Keep the title dedicated to the recap. The rest of the card is one target.
        month.onclick = event => {
            if(event.target.closest('.month-name-button') || !month.isConnected) return;
            const key = event.target.closest('.day-cell')?.dataset.dateKey;
            openExpandedMonth(y,m,expandedMonthMode,key,true);
        };
        titleRow.append(mtitle, expand);
    }
    month.appendChild(titleRow);

    if(expanded){

        const meta=document.createElement('div');
        meta.className='compact-month-meta';
        meta.textContent=expandedMonthMeta(y,m,expandedMonthMode);
        month.append(meta, makeCompactCalendarWrap(y,m,expandedMonthMode));
    } else {
        const weekdays=document.createElement('div');
        weekdays.className='grid grid-cols-7 gap-1 mb-1 text-[9px] frost-muted text-center';
        narrowWeekdays.forEach(label=>{
            const weekday=document.createElement('div');
            weekday.textContent=label;
            weekdays.appendChild(weekday);
        });
        month.appendChild(weekdays);
        const days=document.createElement('div');
        days.className='grid grid-cols-7 gap-1 text-xs';
        const first=new Date(y,m,1);
        const total=new Date(y,m+1,0).getDate();
        const offset=(first.getDay() + 6) % 7;
        const entryDay = y===currentYear && m===currentMonth ? new Date().getDate() : 1;
        for(let i=0;i<offset;i++) days.appendChild(Object.assign(document.createElement('div'),{innerHTML:'\u00A0'}));
        for(let d=1; d<=total; d++){
            const date=new Date(y,m,d);
            const dk=formatDateKey(date);
            const btn=document.createElement('button');
            btn.className='day-cell text-[11px]';
            btn.tabIndex = d === entryDay ? 0 : -1;
            btn.textContent=d;
            btn.dataset.dateKey=dk;
            btn.setAttribute('aria-label', calendarDateLabel.format(date));
            markHoliday(btn,dk);
            applyDayCellStyle(btn, dk, date);
            syncCurrentDayMarker(btn, dk);
            days.appendChild(btn);
        }
        month.appendChild(days);
    }
    return month;
}

// One tab stop per mini-calendar. Arrow keys also work on the expanded day headers.
yearsContainer.addEventListener('keydown',event=>{
    if(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const day = event.target.closest('.day-cell,.compact-day-number');
    if(!day) return;
    const direction = document.dir==='rtl' ? -1 : 1;
    const moves = {ArrowLeft:-direction,ArrowRight:direction,ArrowUp:-7,ArrowDown:7};
    if(!Object.hasOwn(moves,event.key) && !['Home','End'].includes(event.key)) return;
    event.preventDefault();
    const mini = day.classList.contains('day-cell');
    const days = [...day.closest('.month-task-card').querySelectorAll(mini ? '.day-cell' : '.compact-day-number')];
    const index = event.key==='Home' ? 0 : event.key==='End' ? days.length-1 : days.indexOf(day)+moves[event.key];
    const next = days[index];
    if(!next || next===day) return;
    if(mini){
        day.tabIndex = -1;
        next.tabIndex = 0;
    }
    next.focus({preventScroll:true});
    next.scrollIntoView({block:'nearest',inline:'nearest'});
});

function ensureYearRendered(y, parent = yearsContainer){
    if(document.getElementById('year-'+y) || parent.querySelector?.(`#year-${y}`)) return;
    const el = document.createElement('section');
    el.id='year-'+y;
    el.className='year-block p-4';
    el.dataset.calendarYear = y;
    const title=document.createElement('h2');
    title.className='year-title';
    const titleButton=document.createElement('button');
    titleButton.type='button';
    titleButton.className='year-title-button';
    titleButton.textContent=y;
    titleButton.dataset.year=y;
    titleButton.setAttribute('aria-label', `${t('Bilan annuel')} · ${y}`);
    titleButton.title=t('Bilan annuel')+' · '+t('Objectifs de l’année');
    titleButton.onclick=()=>openYearModal(y);
    title.appendChild(titleButton);
    el.appendChild(title);
    const placeholder = document.createElement('div');
    placeholder.className = 'year-placeholder';
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'app-button app-button--ghost';
    load.textContent = t('Afficher le calendrier')+' · '+y;
    load.onclick = () => {
        mountYearCalendar(el);
        el.querySelector('.month-name-button')?.focus();
    };
    placeholder.append(load);
    el.append(placeholder);
    parent.appendChild(el);
    if(y === currentYear || !calendarYearObserver) mountYearCalendar(el);
    else calendarYearObserver.observe(el);
}

function yearGrid(){
    const grid = document.createElement('div');
    grid.className = 'grid month-grid gap-4';
    return grid;
}
// A year coming up while scrolling is built one month at a time, between two frames.
function mountYearGently(yearSection){
    const placeholder = yearSection.querySelector('.year-placeholder');
    if(!placeholder) return;
    calendarYearObserver?.unobserve(yearSection);
    const year = Number(yearSection.dataset.calendarYear), grid = yearGrid();
    const step = ()=>{
        // The year may have been asked for at once in the meantime.
        if(!placeholder.isConnected) return;
        grid.appendChild(makeHomeMonthCard(year,grid.childElementCount));
        if(grid.childElementCount < 12) requestAnimationFrame(()=>setTimeout(step));
        else mountYearCalendar(yearSection,grid);
    };
    step();
}
function mountYearCalendar(yearSection,ready = null){
    const placeholder = yearSection?.querySelector('.year-placeholder');
    if(!placeholder) return;
    calendarYearObserver?.unobserve(yearSection);
    const year = Number(yearSection.dataset.calendarYear);
    const grid = ready || yearGrid();
    if(!ready) for(let month = 0; month < 12; month++) grid.appendChild(makeHomeMonthCard(year, month));
    const hadFocus = placeholder.contains(document.activeElement);
    placeholder.replaceWith(grid);
    if(hadFocus) grid.querySelector('.month-name-button')?.focus({ preventScroll:true });
}

function tasksForDate(dateKey){
    return groupTaskRows(data.tasks.filter(task => task.date === dateKey));
}

function tasksByDate(tasks){
    const dates = new Map();
    for(const task of tasks){
        if(!dates.has(task.date)) dates.set(task.date, []);
        dates.get(task.date).push(task);
    }
    return dates;
}

function nextDateKey(dateKey){
    const next = parseDateKey(dateKey);
    next.setDate(next.getDate() + 1);
    return formatDateKey(next);
}

function dayColorFor(dateKey){
    return data.dayColors?.[dateKey] || 'default';
}

function paintDayColor(element,color){
    element.dataset.dayColor = isHex(color) ? 'custom' : color;
    if(isHex(color)) element.style.setProperty('--day-custom',color);
}

function isPastDateKey(dateKey){
    return dateKey < formatDateKey(new Date());
}

function applyExpandedDayAppearance(element, dateKey, mode = null){
    const resolvedMode = mode || element.closest('.compact-calendar-wrap')?.dataset.monthMode || 'tasks';
    paintDayColor(element,dayColorFor(dateKey));
    element.classList.toggle('is-past', resolvedMode === 'tasks' && isPastDateKey(dateKey));
}

function setDayColor(dateKey, color){
    const nextColor = isDayColor(color) ? color : 'default';
    if(nextColor === 'default') delete data.dayColors[dateKey];
    else data.dayColors[dateKey] = nextColor;
    document.querySelectorAll(`.compact-day[data-date-key="${dateKey}"]`).forEach(day => applyExpandedDayAppearance(day, dateKey));
    if(focusedDateKey === dateKey) applyMobileDayAppearance(dateKey);
    persistDebounced();
}

function closeDayColorPicker(){
    if(!activeDayColorPicker) return;
    if(activeDayColorPicker.contains(document.activeElement)) activeDayColorAnchor?.focus({preventScroll:true});
    burgerBtn.style.removeProperty('--palette-lift');
    burgerBtn.removeAttribute('data-covered');
    leave(activeDayColorPicker,activeDayColorPicker.classList.contains('is-column') ? 'scale(.8,.3)' : 'scale(.3,.8)');
    activeDayColorAnchor?.setAttribute('aria-expanded', 'false');
    activeDayColorPicker = null;
    activeDayColorAnchor = null;
}

function openDayColorPicker(anchor, dateKey, onApplied){
    if(activeDayColorAnchor === anchor){
        closeDayColorPicker();
        return;
    }
    closeDayColorPicker();
    const picker = document.createElement('div');
    picker.className = 'day-color-picker';
    picker.setAttribute('role', 'menu');
    picker.setAttribute('aria-label', t('Changer la couleur'));
    const currentColor = dayColorFor(dateKey);
    DAY_COLOR_CYCLE.forEach(color => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'day-color-option';
        option.dataset.color = color;
        option.classList.toggle('is-selected', color === currentColor);
        option.title = t(DAY_COLOR_LABELS[color]);
        option.setAttribute('aria-label', option.title);
        option.setAttribute('aria-checked', String(color === currentColor));
        option.setAttribute('role', 'menuitemradio');
        option.onclick = event => {
            event.stopPropagation();
            setDayColor(dateKey, color);
            paintDayColor(anchor,dayColorFor(dateKey));
            feedback(anchor);
            onApplied?.();
            closeDayColorPicker();
        };
        picker.appendChild(option);
    });
    const free = customSwatch(currentColor,t('Couleur libre'));
    free.classList.add('day-color-option');
    free.classList.toggle('is-selected',isHex(currentColor));
    free.setAttribute('role','menuitem');
    free.onclick = event=>{
        event.stopPropagation();
        closeDayColorPicker();
        const days = [anchor,...document.querySelectorAll(`.compact-day[data-date-key="${dateKey}"]`),...(focusedDateKey === dateKey && !dayPage.classList.contains('hidden') ? [dayPage] : [])];
        pickColor(anchor,{value:currentColor,t,
            input:color=>{ for(const element of days) paintDayColor(element,color || currentColor); },
            change:color=>{
                setDayColor(dateKey,color);
                paintDayColor(anchor,color);
                onApplied?.();
            }});
    };
    picker.appendChild(free);
    document.body.appendChild(picker);
    activeDayColorPicker = picker;
    activeDayColorAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    const anchorRect = anchor.getBoundingClientRect();
    const vertical = isSmall();
    picker.classList.toggle('is-column',vertical);
    if(vertical && Math.max(anchorRect.top,innerHeight-anchorRect.bottom) < picker.offsetHeight+16){
        picker.classList.add('is-grid');
    }
    const width = picker.offsetWidth;
    const height = picker.offsetHeight;
    // A column above the thumb on a phone, a line under the pointer on a computer,
    // which ends where the bar ends.
    const left = anchorRect.x+(anchorRect.width-width)/2;
    const gap = vertical ? 6 : 10, end = !vertical && deskTools.contains(anchor) ? deskTools.getBoundingClientRect() : null;
    const above = anchorRect.top >= height+12 && (vertical || anchorRect.bottom+height+6 > innerHeight);
    const edge = vertical ? 4 : 12, x = Math.max(end ? Math.min(edge,end.left) : edge,Math.min(left,(end ? end.right : innerWidth-edge)-width));
    picker.style.left = x+'px';
    picker.style.top = Math.max(4,Math.min(above ? anchorRect.top-height-gap : anchorRect.bottom+gap,innerHeight-height-4))+'px';
    if(vertical){
        if(anchor === mobileDayColor && above && phoneViewport.matches){
            if(anchorRect.top > height+68) burgerBtn.style.setProperty('--palette-lift',-(height+6)+'px');
            else burgerBtn.dataset.covered = 'true';
        }
    }
    picker.style.transformOrigin = (anchorRect.x+anchorRect.width/2-x)+'px '+(above ? '100%' : '0');
    move(picker,[{opacity:0,transform:vertical ? 'scale(.7,.12)' : 'scale(.12,.7)'},{opacity:1,transform:'none'}],200);
    [...picker.children].forEach((option,index,all)=>move(option,[{opacity:0},{opacity:1}],130)
        ?.effect.updateTiming({delay:40+(vertical && above ? all.length-1-index : index)*12,fill:'backwards'}));
    picker.onkeydown = event => {
        if(event.key === 'Tab'){ closeDayColorPicker(); return; }
        const items = [...picker.children];
        const dir = document.dir==='rtl' ? -1 : 1;
        const columns = picker.classList.contains('is-grid') ? 4 : 1;
        const delta = {ArrowUp:-columns,ArrowDown:columns,ArrowLeft:-dir,ArrowRight:dir}[event.key];
        if(!delta) return;
        event.preventDefault();
        items[(items.indexOf(event.target)+delta+items.length)%items.length].focus({preventScroll:true});
    };
    picker.querySelector('.is-selected')?.focus({ preventScroll:true });
}

function bindDayColorPicker(button, getDateKey, onApplied){
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', event => {
        event.stopPropagation();
        const dateKey = typeof getDateKey === 'function' ? getDateKey() : getDateKey;
        if(dateKey) openDayColorPicker(button, dateKey, onApplied);
    });
}

document.addEventListener('pointerdown', event => {
    if(!activeDayColorPicker) return;
    if(activeDayColorPicker.contains(event.target) || activeDayColorAnchor?.contains(event.target)) return;
    closeDayColorPicker();
});
document.addEventListener('keydown', event => {
    if(event.key === 'Escape' && activeDayColorPicker) closeDayColorPicker();
});
window.addEventListener('resize', closeDayColorPicker);
window.addEventListener('scroll', closeDayColorPicker, true);

function taskPosition(task){
    const siblings = tasksForDate(task.date).filter(candidate => candidate.parentId === task.parentId);
    return { siblings, index: siblings.findIndex(candidate => candidate.id === task.id) };
}

function applyDayTaskOrder(dateKey, orderedIds){
    const positions = [];
    const currentTasks = [];
    data.tasks.forEach((task, index) => {
        if(task.date !== dateKey) return;
        positions.push(index);
        currentTasks.push(task);
    });
    const byId = new Map(currentTasks.map(task => [task.id, task]));
    const ordered = [];
    for(const id of orderedIds){
        if(!byId.has(id)) continue;
        ordered.push(byId.get(id));
        byId.delete(id);
    }
    ordered.push(...byId.values());
    groupTaskRows(ordered).forEach((task, index) => { data.tasks[positions[index]] = task; });
}

function moveTaskToDayIndex(task, targetIndex){
    const { siblings, index:currentIndex } = taskPosition(task);
    if(currentIndex < 0) return false;
    const boundedTarget = Math.max(0, Math.min(targetIndex, siblings.length - 1));
    if(currentIndex === boundedTarget) return false;
    siblings.splice(currentIndex, 1);
    siblings.splice(boundedTarget, 0, task);
    let index = 0;
    const ordered = tasksForDate(task.date).map(candidate => candidate.parentId === task.parentId ? siblings[index++] : candidate);
    applyDayTaskOrder(task.date, ordered.map(candidate => candidate.id));
    return true;
}

async function moveTaskWithinDay(task, direction){
    const { siblings, index } = taskPosition(task);
    const targetIndex = index + direction;
    if(index < 0 || targetIndex < 0 || targetIndex >= siblings.length) return;
    moveTaskToDayIndex(task, targetIndex);
    reorderRenderedTaskRows(task.date);
    persistDebounced();
}

async function setTaskImportant(task, important){
    if(task.kind === 'separator') return;
    task.important = important;
    syncRenderedTaskState(task,true);
    persistDebounced();
}

// A day without any task shows no figure rather than a failure.
const rateLabel = rate => rate === null ? '' : Math.round(rate*100)+'%';
function taskCompletionRate(dateKey, dayTasks = tasksForDate(dateKey)){
    const tasks = dayTasks.filter(task => task.kind !== 'separator');
    if(!tasks.length) return null;
    return tasks.filter(task => task.status === TASK_STATUS.DONE).length / tasks.length;
}

function taskMonthStats(year, month){
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const tasks = data.tasks.filter(task => task.kind !== 'separator' && task.date.startsWith(prefix));
    const done = tasks.filter(task => task.status === TASK_STATUS.DONE).length;
    return { total: tasks.length, done, rate: tasks.length ? done / tasks.length : 0 };
}

function compactMonthMeta(year, month){
    const stats = taskMonthStats(year, month);
    return stats.total ? monthProgress(t('Tâches terminées'),stats) : t('Aucune tâche');
}

function habitMonthStats(year, month){
    const totalDays = new Date(year, month + 1, 0).getDate();
    let total = 0;
    let done = 0;
    for(let day = 1; day <= totalDays; day++){
        const date = new Date(year, month, day);
        const dateKey = formatDateKey(date);
        for(const habit of data.habits){
            if(!isHabitActiveOn(habit,dateKey,date)) continue;
            total++;
            if(isHabitDone(dateKey,habit.name)) done++;
        }
    }
    return { total, done, rate:total ? done / total : 0 };
}

function expandedMonthMeta(year, month, mode){
    if(mode === 'tasks') return compactMonthMeta(year, month);
    const stats = habitMonthStats(year, month);
    return stats.total ? monthProgress(t('Habitudes réalisées'),stats) : t('Aucune habitude planifiée');
}

function monthProgress(label,stats){
    return label+' · \u2066'+stats.done+' / '+stats.total+'\u2069 · '+Math.round(stats.rate*100)+'%';
}

const taskStatusLabel = {
    [TASK_STATUS.PENDING]: 'À faire',
    [TASK_STATUS.DONE]: 'Fait',
    [TASK_STATUS.SKIPPED]: 'Non fait'
};

function makeTaskId(){
    return shortId();
}

function findTaskNameConflict(name, dateKey, parentId, excludedTask = null){
    const normalized = normalizeHabitName(name);
    return data.tasks.find(task => task.kind !== 'separator' && task !== excludedTask && task.date === dateKey
        && task.parentId === parentId && normalizeHabitName(task.name) === normalized) || null;
}

async function renameTask(task){
    if(!task) return false;
    const isTitle = task.kind === 'separator';
    const originalName = task.name;
    const proposed = await requestTextInput({
        title:t(isTitle ? 'Renommer le titre' : 'Renommer la tâche'),
        description:isTitle ? '' : t('Le nom doit rester unique dans cette liste.'),
        value:task.name,
        multiline:task.name.includes('\n'),
        placeholder:t(isTitle ? 'Titre' : 'Nom de la tâche'),
        confirmLabel:t('Enregistrer')
    });
    if(proposed === null) return false;
    task = data.tasks.find(current => current.id === task.id);
    if(!task){ showToast(t('Cette tâche a été supprimée sur un autre appareil.'), 'error'); return false; }
    if(task.name !== originalName){ showToast(t('Nom modifié sur un autre appareil.'),'error'); return false; }
    const nextName = proposed.trim().replace(/[^\S\n]+/g, ' ');
    if(nextName === task.name) return false;
    if(!nextName && !isTitle){
        await deleteTaskDirect(task);
        return true;
    }
    if(!isTitle && findTaskNameConflict(nextName, task.date, task.parentId, task)){
        showToast(t('Cette tâche existe déjà dans cette liste.'), 'error');
        return false;
    }
    task.name = nextName;
    if(isTitle && !nextName){
        delete task.parentId;
        for(const child of data.tasks) if(child.parentId===task.id) delete child.parentId;
    }
    if(!isTitle && data.work) data.work = followShiftLine(data.work,task,originalName);
    if(isTitle) rerenderTaskViews(task.date);
    else syncRenderedTaskState(task);
    if(!await persistDebounced()) return false;
    showToast(t(isTitle ? 'Titre renommé.' : 'Tâche renommée.'));
    return true;
}

function refreshCompactProgress(dateKey){
    const dayCell = document.querySelector(`.compact-day[data-date-key="${dateKey}"]`);
    if(dayCell){
        const rateEl = dayCell.querySelector('.compact-day-rate');
        if(rateEl) rateEl.textContent = rateLabel(taskCompletionRate(dateKey));
    }
    const date = parseDateKey(dateKey);
    const monthCard = document.querySelector(`.compact-month-card[data-year="${date.getFullYear()}"][data-month="${date.getMonth()}"]`);
    const meta = monthCard?.querySelector('.compact-month-meta');
    if(meta) meta.textContent = compactMonthMeta(date.getFullYear(), date.getMonth());
}

function setTaskButtonContent(button, task){
    button.replaceChildren();
    if(task.status === TASK_STATUS.DONE || task.status === TASK_STATUS.SKIPPED){
        const status = document.createElement('span');
        status.className = 'task-status-mark';
        status.setAttribute('aria-hidden', 'true');
        button.appendChild(status);
    }
    if(task.rolloverFromId){
        const rollover = document.createElement('span');
        rollover.className = 'task-rollover-mark';
        rollover.setAttribute('aria-hidden', 'true');
        rollover.textContent = '↪';
        button.appendChild(rollover);
    }
    const name = document.createElement('span');
    name.className = 'task-name';
    name.textContent = task.name;
    button.appendChild(name);
    const label = [task.name,task.important && t('Prioritaire'),t(taskStatusLabel[task.status])].filter(Boolean).join(', ');
    button.setAttribute('aria-label', `${label}. ${t('Appuyer pour changer le statut')}. ${t('Maintenir pour sélectionner')}.`);
    if(button.classList.contains('compact-task')) button.title = label;
}

// When the row that had the focus goes away, the keyboard continues in the list.
function keepFocus(update){
    const inside = [dayHabitsList,taskSelectionBar,habitSelectionBar].some(place=>place.contains(document.activeElement));
    update();
    if(inside && document.activeElement === document.body) (dayHabitsList.querySelector('button') || dayAdd).focus({preventScroll:true});
}

function renderedTaskRows(taskId){
    return Array.from(document.querySelectorAll('[data-task-id]')).filter(row => row.dataset.taskId === taskId);
}

// The hidden calendar holds the same tasks: the keyboard needs the row on screen.
const visibleTaskRow = id=>renderedTaskRows(id).find(row=>row.getClientRects().length);

function isTaskInSelection(task){
    return taskSelection?.date === task.date && taskSelection.ids.has(task.id);
}

function applyTaskSelectionToRow(row, task){
    const active = Boolean(taskSelection);
    const selected = isTaskInSelection(task);
    row.classList.toggle('is-task-selected', selected);
    const button = row.querySelector('button');
    if(active) button.setAttribute('aria-pressed', String(selected));
    else if(task.kind === 'task') button.setAttribute('aria-pressed', String(task.status === TASK_STATUS.DONE));
    else button.removeAttribute('aria-pressed');
}

function refreshTaskSelection(){
    const byId = new Map(data.tasks.map(task => [task.id, task]));
    if(taskSelection){
        for(const id of taskSelection.ids){
            if(byId.get(id)?.date !== taskSelection.date) taskSelection.ids.delete(id);
        }
        if(!taskSelection.ids.size) taskSelection = null;
    }
    if(!taskSelection){
        leaveCopy(taskSelectionBar);
        taskSelectionBar.hidden = true;
        taskSelectionBar.replaceChildren();
    }
    else {
        const { ids, date } = taskSelection;
        const tasks = tasksForDate(date);
        const first = tasks.find(task => ids.has(task.id));
        const single = ids.size === 1 ? first : null;
        const editing = ['edit','Renommer',async ()=>{ if(await renameTask(first)) clearTaskSelection(); }];
        const actions = single ? [editing,copyAction(single.name,t,showToast)] : selectionActions(tasks,ids,'name',next=>{
            const updated = new Map(next.map(row=>[row.id,row]));
            const merged = updated.get(first.id);
            if(merged && merged.name !== first.name && findTaskNameConflict(merged.name,date,merged.parentId,first)){
                showToast(t('Cette tâche existe déjà dans cette liste.'),'error');
                return;
            }
            clearTaskSelection();
            data.tasks = data.tasks.filter(row=>!ids.has(row.id) || updated.has(row.id))
                .map(row=>updated.get(row.id) ?? row);
            keepFocus(()=>rerenderTaskViews(date,true));
            persistDebounced();
        },t,showToast);
        // A title selected with its group can still be renamed.
        if(!single && selectionHead(tasks,ids)) actions[0] = editing;
        if(tasks.length > 1) actions.push(allAction(tasks,ids,next=>{ taskSelection.ids = next; refreshTaskSelection(); }));
        if(!single){
            const checkable = tasks.filter(task=>ids.has(task.id) && task.kind === 'task');
            const done = checkable.length > 0 && checkable.every(task=>task.status === TASK_STATUS.DONE);
            actions.push(['check',done ? 'Décocher' : 'Cocher',()=>{
                clearTaskSelection();
                const live = new Set(checkable.map(task=>task.id));
                for(const task of data.tasks) if(live.has(task.id)){
                    task.status = done ? TASK_STATUS.PENDING : TASK_STATUS.DONE;
                    syncRenderedTaskState(task);
                }
                refreshCompactProgress(date);
                persistDebounced();
            },!checkable.length,done]);
        }
        for(const [name,label,plan] of treeActions(direction=>planTreeStep(tasks,ids,direction))){
            actions.push([name,label,()=>{
                commitTaskDrop(date,{...plan,date},true);
                for(const row of renderedTaskRows(first.id)) feedback(row.querySelector('button'));
            },!plan]);
        }
        if(single) actions.push(['flag',single.important ? 'Retirer le drapeau' : 'Marquer comme important',()=>{
            clearTaskSelection();
            setTaskImportant(single,!single.important);
        },single.kind !== 'task',!!single.important]);
        actions.push(['duplicate','Dupliquer au lendemain',duplicateSelectedTasksTomorrow]);
        if(single) actions.push(['trash','Supprimer',()=>deleteTaskDirect(single)]);
        renderActions(taskSelectionBar,t,actions);
    }
    document.querySelectorAll('[data-task-id]').forEach(row => {
        const task = byId.get(row.dataset.taskId);
        if(task) applyTaskSelectionToRow(row, task);
    });
}

function clearTaskSelection(){
    endTaskDrag();
    if(!taskSelection) return;
    returnFocus(taskSelectionBar,visibleTaskRow(taskSelection.anchor));
    taskSelection = null;
    refreshTaskSelection();
}

function toggleTaskSelection(task,range = false){
    if(taskSelection?.date !== task.date) taskSelection = { date:task.date, ids:new Set(), anchor:null };
    taskSelection.ids = toggleSelection(tasksForDate(task.date),taskSelection.ids,task.id,range ? taskSelection.anchor : null);
    taskSelection.anchor = task.id;
    refreshTaskSelection();
}

function beginTaskDrag(row, task, startX){
    if(!row.isConnected || !isTaskInSelection(task)) return;
    const tasks = tasksForDate(task.date);
    const moving = selectedTaskGroup(tasks, taskSelection.ids);
    const ids = new Set(moving.map(item => item.id));
    const list = row.parentElement;
    const rows = new Map(Array.from(list.querySelectorAll('[data-task-id]'), item => [item.dataset.taskId, item]));
    const badge = document.createElement('div');
    badge.className = 'task-drag-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = moving.length === 1 ? (task.name || 'Séparation') : `${moving.length} éléments`;
    document.body.append(badge);
    for(const id of ids) rows.get(id)?.classList.add('is-task-drag-source');
    const calendar = list.closest('.compact-calendar-wrap');
    taskDrag = { row, list, tasks, ids, rows, badge, badgeWidth:badge.offsetWidth, startX, frame:0,
        pointerFrame:0, calendar, date:task.date, destinations:new Map() };
}

function scheduleTaskDragPosition(x, y){
    const drag = taskDrag;
    drag.x = x;
    drag.y = y;
    if(drag.pointerFrame) return;
    drag.pointerFrame = requestAnimationFrame(() => {
        drag.pointerFrame = 0;
        if(taskDrag === drag) positionTaskDrag(drag.x, drag.y);
    });
}

function positionTaskDrag(x, y){
    const drag = taskDrag;
    if(!drag) return;
    if(!drag.row.isConnected){ endTaskDrag(); return; }
    drag.x = x;
    drag.y = y;
    drag.badge.style.transform = `translate3d(${Math.min(x + 12, window.innerWidth - drag.badgeWidth - 8)}px,${Math.max(0, y - 42)}px,0)`;
    drag.line?.classList.remove('task-drop-before', 'task-drop-after', 'task-drop-indent', 'task-drop-deep');
    drag.day?.classList.remove('is-task-drop-day');
    drag.line = null;
    drag.day = null;
    drag.plan = null;
    if(!drag.frame) drag.frame = requestAnimationFrame(scrollDuringTaskDrag);

    const day = drag.calendar && document.elementFromPoint(x, y)?.closest('.compact-day[data-date-key]');
    if(drag.calendar && (!day || !drag.calendar.contains(day))) return;
    const date = day?.dataset.dateKey || drag.date;
    const crossDay = date !== drag.date;
    const list = day ? day.querySelector('.compact-task-list') : drag.list;
    if(!list) return;
    if(!day){
        const bounds = list.getBoundingClientRect();
        if(x < bounds.left - 10 || x > bounds.right + 10 || y < bounds.top - 12 || y > bounds.bottom + 12) return;
    }

    const rows = crossDay ? Array.from(list.children) : drag.rows.values();
    let anchor = null;
    let before = true;
    for(const row of rows){
        if(row.hidden || drag.ids.has(row.dataset.taskId)) continue;
        const bounds = row.getBoundingClientRect();
        if(!anchor) anchor = row;
        if(y < bounds.top + bounds.height / 2) break;
        anchor = row;
        before = false;
    }
    const distance = (x - drag.startX) * (document.documentElement.dir === 'rtl' ? -1 : 1);
    const step = day ? 16 : 24;
    const indent = !crossDay && !before && distance >= step;
    if(crossDay && !drag.destinations.has(date)) drag.destinations.set(date, tasksForDate(date));
    const plan = planTaskDrop(drag.tasks, taskSelection.ids, anchor?.dataset.taskId, {
        before, indent, depth:distance >= 2*step ? 2 : 1, destination:crossDay ? drag.destinations.get(date) : null
    });
    if(!plan) return;
    drag.plan = { ...plan, date };
    if(crossDay){
        drag.day = day;
        day.classList.add('is-task-drop-day');
    }
    drag.line = crossDay ? rows.find(row => row.dataset.taskId === plan.lineId) : drag.rows.get(plan.lineId);
    while(drag.line?.hidden){
        const parent = drag.line.dataset.parentId;
        drag.line = crossDay ? rows.find(row=>row.dataset.taskId === parent) : drag.rows.get(parent);
    }
    if(drag.line){
        drag.line.classList.add(plan.before ? 'task-drop-before' : 'task-drop-after');
        drag.line.classList.toggle('task-drop-indent',plan.indent);
        drag.line.classList.toggle('task-drop-deep',plan.depth === 2);
    }
}

function scrollDuringTaskDrag(){
    const drag = taskDrag;
    if(!drag) return;
    drag.frame = 0;
    const scroller = document.scrollingElement;
    const delta = drag.y < 42 ? -8 : drag.y > window.innerHeight - 42 ? 8 : 0;
    const before = scroller.scrollTop;
    if(delta) window.scrollBy({ top:delta, behavior:'instant' });
    const wrap = drag.calendar;
    const left = wrap?.scrollLeft;
    if(wrap){
        const bounds = wrap.getBoundingClientRect();
        if(drag.y >= bounds.top && drag.y <= bounds.bottom && drag.x >= bounds.left - 10 && drag.x <= bounds.right + 10){
            const dx = drag.x < bounds.left + 28 ? -8 : drag.x > bounds.right - 28 ? 8 : 0;
            if(dx) wrap.scrollLeft += dx;
        }
    }
    if(scroller.scrollTop !== before || wrap?.scrollLeft !== left) positionTaskDrag(drag.x, drag.y);
}

function endTaskDrag(){
    if(!taskDrag) return;
    cancelAnimationFrame(taskDrag.frame);
    cancelAnimationFrame(taskDrag.pointerFrame);
    taskDrag.line?.classList.remove('task-drop-before', 'task-drop-after', 'task-drop-indent', 'task-drop-deep');
    taskDrag.day?.classList.remove('is-task-drop-day');
    taskDrag.rows.forEach(row => row.classList.remove('is-task-drag-source'));
    taskDrag.badge.remove();
    taskDrag = null;
}

function setTaskParent(task, parentId){
    if(parentId) task.parentId = parentId;
    else delete task.parentId;
}

function commitTaskDrop(dateKey, plan, closeSelection){
    const tasks = tasksForDate(dateKey);
    const crossDay = plan.date !== dateKey;
    if(!crossDay && plan.moved.every(({ task, parentId }) => task.parentId === parentId)
        && plan.order.every((id, index) => id === tasks[index]?.id)) return;
    for(const { task, parentId } of plan.moved){
        if(parentId && task.parentId !== parentId) revealParent('tasks',parentId);
        task.date = plan.date;
        setTaskParent(task, parentId);
        if(crossDay){
            // A manually rescheduled legacy copy is independent of the old automatic report.
            task.rolloverFromId = null;
            task.rolloverRootId = null;
        }
    }
    applyDayTaskOrder(plan.date, plan.order);
    if(closeSelection) clearTaskSelection();
    else if(crossDay) taskSelection.date = plan.date;
    const calendar = crossDay && homePage.querySelector('.is-expanded .compact-calendar');
    if(calendar){
        animateOrder(calendar,()=>{
            rerenderTaskViews(dateKey);
            rerenderTaskViews(plan.date);
        },[dateKey,plan.date].map(day=>`.compact-day[data-date-key="${day}"] .compact-task-row`).join(','));
    } else {
        rerenderTaskViews(dateKey,true);
        if(crossDay) rerenderTaskViews(plan.date,true);
    }
    if(taskSelection) refreshTaskSelection();
    persistDebounced();
}

async function duplicateSelectedTasksTomorrow(){
    if(!taskSelection) return;
    const { date, ids } = taskSelection;
    const tomorrow = nextDateKey(date);
    const copies = duplicateTaskGroup(tasksForDate(date), ids, tomorrow, makeTaskId);
    if(!copies.length) return;
    data.tasks.push(...copies);
    clearTaskSelection();
    rerenderTaskViews(tomorrow,true);
    if(!await persistDebounced()) return;
    const label = parseDateKey(tomorrow).toLocaleDateString(locale(), { day:'numeric', month:'long' });
    showToast(t('Sélection dupliquée')+' · '+label);
}

function clearHabitSelection(){
    if(!habitSelection) return;
    returnFocus(habitSelectionBar,[...document.querySelectorAll('[data-habit-row].is-habit-selected')].find(row=>row.getClientRects().length));
    habitSelection = null;
    leaveCopy(habitSelectionBar);
    habitSelectionBar.hidden = true;
    habitSelectionBar.replaceChildren();
    for(const button of document.querySelectorAll('.habit-toggle-button[data-selecting]')){
        button.closest('[data-habit-row]')?.classList.remove('is-habit-selected');
        button.setAttribute('aria-pressed',String(isHabitDone(button.dataset.dateKey,button.dataset.habitName)));
        delete button.dataset.selecting;
    }
}

function toggleHabitSelection(habit,date,range = false,all = false){
    if(habitSelection?.date !== date){
        clearHabitSelection();
        habitSelection = {date,ids:new Set(),anchor:null};
    }
    const month = date.slice(0,7);
    const featured = goalUI.featured(month);
    const rows = activeHabitRows(date,featured);
    const ids = habitSelection.ids = all ? new Set(rows.map(item=>item.id))
        : toggleSelection(rows,habitSelection.ids,habit.id,range ? habitSelection.anchor : null);
    habitSelection.anchor = habit.id;
    if(!ids.size) return clearHabitSelection();
    const selected = rows.filter(item => ids.has(item.id));
    if(!selected.length) return clearHabitSelection();
    const single = selected.length === 1 ? selected[0] : null;
    const names = new Set(selected.map(item => item.name));
    for(const button of document.querySelectorAll('.habit-toggle-button')){
        if(button.dataset.dateKey !== date) continue;
        const active = names.has(button.dataset.habitName);
        button.closest('[data-habit-row]')?.classList.toggle('is-habit-selected',active);
        button.dataset.selecting = '';
        button.setAttribute('aria-pressed',String(active));
    }
    const refresh = () => {
        refreshHomeAfterHabitDefinitionChange();
        if(!dayPage.classList.contains('hidden') && mobileDayMode === 'habits') populateHabits(date,dayHabitsList);
    };
    const withSingle = fn => () => {
        if(!single) return;
        const current = data.habits.find(item => item.id === single.id);
        clearHabitSelection();
        if(current) fn(current);
    };
    const actions = [copyAction(selected.map(item=>item.name).join('\n'),t,showToast)];
    actions.unshift(['edit','Renommer l’habitude',withSingle(item => renameHabit(item,refresh,date)),!single]);
    if(rows.length > 1) actions.push(allAction(rows,ids,()=>toggleHabitSelection(habit,date,false,true)));
    const starred = selected.every(item=>featured.has(item.id));
    actions.push(['star',starred ? 'Retirer des objectifs' : 'Objectif du mois',()=>{
        clearHabitSelection();
        for(const item of selected){
            if(featured.has(item.id) === starred) data.monthlyGoals = {...data.monthlyGoals,[month]:goalUI.toggle(month,item)};
        }
        persistDebounced();
        repaintGoals(true);
    },false,starred]);
    const peers = rows.filter(item => featured.has(item.id) === featured.has(habit.id));
    for(const direction of ['up','down']){
        const next = selected.every(item=>featured.has(item.id) === featured.has(habit.id)) && shiftSelection(peers,ids,direction);
        actions.push([direction,direction === 'up' ? 'Monter' : 'Descendre',()=>{
            clearHabitSelection();
            if(applyHabitOrder(next.map(item=>item.name))){
                persistDebounced();
                orderVisibleHabits();
            }
        },!next]);
    }
    actions.push(['trash','Supprimer à partir de cette date',async ()=>{
        if(!single && !await askConfirm({title:t('Supprimer ces habitudes à partir de cette date ?'),action:t('Supprimer'),cancel:t('Annuler')})) return;
        clearHabitSelection();
        deleteHabitsFromDate(selected,date,refresh);
    }]);
    renderActions(habitSelectionBar,t,actions);
}

function orderVisibleHabits(){
    // Reuse live buttons so dragging a habit never rebuilds an entire month.
    const order = new Map(data.habits.map((habit,index)=>[habit.name,index]));
    const sort = list => {
        const rows = [...list.querySelectorAll(':scope > [data-habit-row]')];
        if(rows.length < 2) return;
        const pinned = new Set(rows.filter(row=>row.querySelector('.is-goal')));
        const next = rows.slice().sort((a,b)=>Number(pinned.has(b))-Number(pinned.has(a)) ||
            order.get(a.dataset.habitName)-order.get(b.dataset.habitName));
        if(next.every((row,index)=>row === rows[index])) return;
        const tail = rows.at(-1).nextSibling;
        next.forEach(row=>list.insertBefore(row,tail));
    };
    if(homePage.classList.contains('hidden')){
        animateOrder(dayHabitsList,()=>sort(dayHabitsList));
        markHomeRenderDirty();
        return;
    }
    const calendar = homePage.querySelector('.is-expanded .compact-calendar');
    if(calendar) animateOrder(calendar,()=>calendar.querySelectorAll('.compact-habit-list').forEach(sort),'.compact-habit-row');
}

bindSelectionKeys();
bindSelection(()=>{ clearTaskSelection(); clearHabitSelection(); });
for(const view of [homePage, dayPage]){
    view.addEventListener('click', event => {
        if(habitSelection && !event.target.closest('.habit-toggle-button')) clearHabitSelection();
        if(taskSelection && !event.target.closest('[data-task-id] button')) clearTaskSelection();
    });
}
document.addEventListener('keydown', event => {
    if(event.key === 'Escape' && habitSelection && !textInputResolver) clearHabitSelection();
    if(event.key === 'Escape' && taskSelection && !textInputResolver){
        event.preventDefault();
        clearTaskSelection();
    }
});

function syncRenderedTaskState(task,flagChanged=false){
    renderedTaskRows(task.id).forEach(row => {
        row.classList.toggle('is-important', task.important);
        const button = row.querySelector('button');
        if(!button) return;
        if(task.kind === 'separator'){
            if(task.name) setTaskTitle(button, task.name);
            return;
        }
        button.classList.toggle('is-important', task.important);
        setTaskButtonContent(button, task);
        const disclosure = row.querySelector('.tree-toggle');
        if(disclosure) disclosure.setAttribute('aria-label',disclosure.title+' · '+task.name.slice(0,100));
        button.dataset.status = normalizeTaskStatus(task.status);
        if(flagChanged) feedback(button);
        applyTaskSelectionToRow(row, task);
    });
}

function reorderRowsInContainer(container, rowSelector, dateKey, beforeSelector = null){
    if(!container) return;
    const rows = new Map(Array.from(container.querySelectorAll(rowSelector)).map(row => [row.dataset.taskId, row]));
    const anchor = beforeSelector ? container.querySelector(beforeSelector) : null;
    const focused = container.contains(document.activeElement) && document.activeElement;
    animateOrder(container,()=>tasksForDate(dateKey).forEach(task => {
        const row = rows.get(task.id);
        if(row) container.insertBefore(row, anchor);
    }));
    if(focused) focused.focus({preventScroll:true});
}

function reorderRenderedTaskRows(dateKey){
    if(!dayPage.classList.contains('hidden') && mobileDayMode === 'tasks' && focusedDateKey === dateKey){
        reorderRowsInContainer(dayHabitsList, '.mobile-task-row', dateKey, '.mobile-task-gesture-hint');
    }
    const date = parseDateKey(dateKey);
    const card = expandedMonthCard(date.getFullYear(), date.getMonth());
    const day = card?.querySelector(`.compact-day[data-date-key="${dateKey}"]`);
    reorderRowsInContainer(day?.querySelector('.compact-task-list'), '.compact-task-row', dateKey);
}

function suppressTaskClick(row){
    row.dataset.suppressClick = 'true';
}

function releaseTaskClickSuppression(row){
    window.setTimeout(() => { delete row.dataset.suppressClick; }, 120);
}

async function deleteTaskDirect(task){
    const taskDate = task.date;
    const row = visibleTaskRow(task.id);
    // On the keyboard, continue from the task that takes its place.
    const near = (row?.contains(document.activeElement) || taskSelectionBar.contains(document.activeElement))
        && (row?.nextElementSibling?.dataset.taskId || row?.previousElementSibling?.dataset.taskId);
    data.tasks = data.tasks.filter(candidate => candidate.id !== task.id);
    for(const child of data.tasks){
        if(child.parentId !== task.id) continue;
        setTaskParent(child,task.parentId);
    }
    keepFocus(()=>{ rerenderTaskViews(taskDate,true); if(taskSelection) refreshTaskSelection(); });
    if(near) visibleTaskRow(near)?.querySelector('button')?.focus({preventScroll:true});
    if(!await persistDebounced()) return;
    showToast(t(task.kind !== 'separator' ? 'Tâche supprimée.' : task.name ? 'Titre supprimé.' : 'Séparation supprimée.'));
}

function previewSwipe(state,row,surface,reveal,deltaX,kind,important=false){
    const side = deltaX > 0 ? 'right' : 'left';
    const action = swipeAction(side,kind);
    const distance = Math.abs(deltaX);
    const ready = action !== 'none' && distance >= state.activationThreshold;
    state.action = action;
    const dx = action === 'none' ? Math.sign(deltaX)*Math.min(14,distance*.15) : deltaX;
    surface.style.transform = 'translate3d('+dx+'px,0,0)';
    row.classList.add('is-swiping');
    row.classList.toggle('is-swipe-ready',ready);
    if(ready !== state.thresholdReady) vibrate(ready ? 10 : 4);
    state.thresholdReady = ready;
    if(action === 'none' || distance < state.revealThreshold){
        for(const key of ['swipeDirection','swipeSide','swipeVariant','swipeReady']) delete reveal.dataset[key];
        return;
    }
    reveal.dataset.swipeDirection = action;
    reveal.dataset.swipeSide = side;
    reveal.dataset.swipeVariant = action === 'flag' && important ? 'unflag' : action;
    reveal.dataset.swipeReady = String(ready);
}

function scrollingCalendarGesture(event,row){
    if(event.pointerType !== 'touch') return false;
    const scroller = row.closest('.compact-calendar-wrap');
    return !!scroller && scroller.scrollWidth > scroller.clientWidth;
}

// The first deliberate movement owns the gesture until release. A diagonal
// pan must never turn into a delete when the finger straightens near the end.
function calendarKeepsPan(state,dx,dy,action){
    if(Math.hypot(dx,dy) <= 8) return true;
    state.panning ??= action === 'none' || Math.abs(dx) <= Math.abs(dy)*2.4;
    return state.panning;
}

function bindTaskPointerGestures({ row, activationElement:surface, revealElement:reveal, task }){
    let pointerState = null;
    let holdTimer = null;
    let detachWindowListeners = () => {};
    const preventTouchScrollWhileDragging = event => {
        // A scroll already under way can no longer be stopped: Chrome reports the attempt.
        if(pointerState?.selecting && event.cancelable) event.preventDefault();
    };
    const resetSwipe = () => {
        surface.style.transform = '';
        surface.style.opacity = '';
        row.classList.remove('is-swiping');
        row.classList.remove('is-swipe-ready');
        delete reveal.dataset.swipeDirection;
        delete reveal.dataset.swipeSide;
        delete reveal.dataset.swipeVariant;
        delete reveal.dataset.swipeReady;
    };
    const clearGesture = () => {
        clearTimeout(holdTimer);
        holdTimer = null;
        detachWindowListeners();
        detachWindowListeners = () => {};
        surface.removeEventListener('touchmove', preventTouchScrollWhileDragging);
        pointerState = null;
    };
    const startSelection = () => {
        if(!pointerState || pointerState.swiping || !row.isConnected) return;
        // Holding a second row extends the selection up to it.
        if(!isTaskInSelection(task)) toggleTaskSelection(task,!!taskSelection);
        pointerState.selecting = true;
        suppressTaskClick(row);
        surface.addEventListener('touchmove', preventTouchScrollWhileDragging, { passive:false });
        vibrate(12);
    };

    const updateSwipeFeedback = dx => previewSwipe(pointerState,row,surface,reveal,dx,task.kind,task.important);

    const animateSwipeDelete = async deltaX => {
        await swipeExit(row,surface,deltaX);
        await deleteTaskDirect(task);
    };

    const onPointerMove = event => {
        if(!pointerState || pointerState.id !== event.pointerId) return;
        const deltaX = event.clientX - pointerState.startX;
        const deltaY = event.clientY - pointerState.startY;
        const verticalIntent = Math.abs(deltaY) > Math.abs(deltaX);
        if(isTaskInSelection(task)){
            if(!taskDrag && Math.hypot(deltaX, deltaY) >= 8){
                clearTimeout(holdTimer);
                beginTaskDrag(row, task, pointerState.startX);
                if(taskDrag) suppressTaskClick(row);
            }
            if(taskDrag?.row === row) scheduleTaskDragPosition(event.clientX, event.clientY);
            event.preventDefault();
            return;
        }
        if(pointerState.panCalendar){
            if(Math.hypot(deltaX,deltaY) > 8) clearTimeout(holdTimer);
            const action = taskSelection ? 'none' : swipeAction(deltaX > 0 ? 'right' : 'left',task.kind);
            if(calendarKeepsPan(pointerState,deltaX,deltaY,action)) return;
        }
        // Any real movement gives up the long press, a slanted one too.
        const moved = Math.hypot(deltaX, deltaY) > (pointerState.pointerType === 'mouse' ? 9 : 18);
        if(moved) clearTimeout(holdTimer);
        if(moved && (verticalIntent || taskSelection)) return;
        if(!taskSelection && Math.abs(deltaX) > 8 && Math.abs(deltaX) > Math.abs(deltaY) * 1.15){
            clearTimeout(holdTimer);
            holdTimer = null;
            pointerState.swiping = true;
            suppressTaskClick(row);
            updateSwipeFeedback(deltaX);
            event.preventDefault();
        }
    };

    const onPointerUp = async event => {
        if(!pointerState || pointerState.id !== event.pointerId) return;
        clearTimeout(holdTimer);
        const deltaX = event.clientX - pointerState.startX;
        if(taskDrag?.row === row || pointerState.selecting){
            if(taskDrag?.row === row) positionTaskDrag(event.clientX, event.clientY);
            const plan = taskDrag?.row === row ? taskDrag.plan : null;
            const closeSelection = pointerState.selecting && (taskSelection?.ids.size === 1 || !!selectionHead(tasksForDate(task.date),taskSelection?.ids || new Set()));
            endTaskDrag();
            releaseTaskClickSuppression(row);
            clearGesture();
            if(plan) commitTaskDrop(task.date, plan, closeSelection);
            return;
        }
        if(pointerState.swiping){
            const action = swipeAction(deltaX > 0 ? 'right' : 'left',task.kind);
            const thresholdReached = Math.abs(deltaX) >= pointerState.activationThreshold &&
                (!pointerState.panCalendar || Math.abs(deltaX) > Math.abs(event.clientY-pointerState.startY)*1.5);
            if(thresholdReached && action === 'delete'){
                clearGesture();
                await animateSwipeDelete(deltaX);
                return;
            }
            if(thresholdReached && action === 'edit'){
                clearGesture();
                resetSwipe();
                releaseTaskClickSuppression(row);
                await renameTask(task);
                return;
            }
            if(thresholdReached && action === 'flag' && task.kind !== 'separator'){
                const nextImportant = !task.important;
                clearGesture();
                resetSwipe();
                releaseTaskClickSuppression(row);
                await setTaskImportant(task, nextImportant);
                showToast(t(nextImportant ? 'Tâche marquée comme importante.' : 'Priorité retirée.'));
                return;
            }
            resetSwipe();
            releaseTaskClickSuppression(row);
        }
        clearGesture();
    };

    const onPointerCancel = event => {
        if(event && pointerState?.id !== event.pointerId) return;
        if(taskDrag?.row === row) endTaskDrag();
        resetSwipe();
        releaseTaskClickSuppression(row);
        clearGesture();
    };

    surface.addEventListener('pointerdown', event => {
        if(!event.isPrimary || event.button !== 0) return;
        if(pointerState) onPointerCancel();
        if(row.dataset.suppressClick === 'true') delete row.dataset.suppressClick;
        const surfaceWidth = Math.max(1, reveal.getBoundingClientRect().width);
        pointerState = {
            id:event.pointerId,
            pointerType:event.pointerType,
            startX:event.clientX,
            startY:event.clientY,
            panCalendar:scrollingCalendarGesture(event,row),
            selecting:false,
            swiping:false,
            action:null,
            ...swipeBounds(surfaceWidth)
        };
        try { surface.setPointerCapture(event.pointerId); } catch(error){}
        window.addEventListener('pointermove', onPointerMove, { capture:true, passive:false });
        window.addEventListener('pointerup', onPointerUp, { capture:true });
        window.addEventListener('pointercancel', onPointerCancel, { capture:true });
        detachWindowListeners = () => {
            window.removeEventListener('pointermove', onPointerMove, true);
            window.removeEventListener('pointerup', onPointerUp, true);
            window.removeEventListener('pointercancel', onPointerCancel, true);
        };
        holdTimer = window.setTimeout(startSelection, 360);
    });
    surface.addEventListener('contextmenu', event => event.preventDefault());
}

function bindTaskKeyboardShortcuts(button, task){
    button.addEventListener('keydown', event => {
        if(event.ctrlKey || event.metaKey || event.isComposing) return;
        if(event.shiftKey && event.code === 'Space'){
            event.preventDefault();
            toggleTaskSelection(task);
            taskSelectionBar.querySelector('button:enabled')?.focus({preventScroll:true});
            return;
        }
        if(taskSelection) return;
        if(event.key === 'Delete'){
            event.preventDefault();
            deleteTaskDirect(task);
        } else if(event.key.toLowerCase() === 'f' && task.kind !== 'separator'){
            event.preventDefault();
            setTaskImportant(task, !task.important);
        } else if(event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')){
            event.preventDefault();
            moveTaskWithinDay(task, event.key === 'ArrowUp' ? -1 : 1);
        }
    });
}


function setTaskTitle(button, name){
    const text = document.createElement('strong');
    text.className = 'task-section-title';
    text.textContent = name;
    button.replaceChildren(text);
    button.setAttribute('aria-label', `${t('Titre')} ${name}. ${t('Maintenir pour sélectionner')}.`);
}

function bindTaskRow(row, task, shell, button){
    row.dataset.taskId = task.id;
    button.setAttribute('aria-keyshortcuts','Shift+Space Alt+ArrowUp Alt+ArrowDown Delete');
    row.classList.toggle('is-subtask', Boolean(task.parentId));
    row.classList.toggle('is-important', task.important);
    if(task.kind === 'task'){
        setTaskButtonContent(button, task);
        button.dataset.status = task.status;
        button.classList.toggle('is-important', task.important);
    } else if(task.name){
        setTaskTitle(button, task.name);
        row.classList.add('task-section-row');
    } else {
        button.setAttribute('aria-label', `${t('Séparation')}. ${t('Maintenir pour sélectionner')}.`);
        button.innerHTML = '<span></span><span></span>';
    }
    shell.append(button);
    row.append(shell);
    applyTaskSelectionToRow(row, task);
    button.onclick = event => {
        if(row.dataset.suppressClick === 'true'){ event.preventDefault(); return; }
        if(taskSelection || event.shiftKey || event.ctrlKey || event.metaKey){ toggleTaskSelection(task,event.shiftKey); return; }
        if(task.kind === 'separator') return renameTask(task);
        const currentIndex = TASK_STATUS_CYCLE.indexOf(task.status);
        task.status = TASK_STATUS_CYCLE[(currentIndex + 1) % TASK_STATUS_CYCLE.length];
        syncRenderedTaskState(task);
        markChange(button,task.status === TASK_STATUS.DONE);
        refreshCompactProgress(task.date);
        persistDebounced(GROUPED_DELAY,{check:{task:task.id}});
    };
    bindTaskKeyboardShortcuts(button, task);
    bindTaskPointerGestures({ row, activationElement:button, revealElement:shell, task });
    return row;
}

function makeCompactTaskRow(task){
    const row = document.createElement('div');
    const shell = document.createElement('div');
    const button = document.createElement('button');
    button.type = 'button';
    row.className = 'compact-task-row';
    shell.className = 'task-swipe-shell';
    button.className = 'compact-task';
    if(task.kind === 'separator'){
        row.classList.add('task-separator-row');
        shell.classList.add('task-separator-swipe-shell');
        button.className = 'compact-task-separator task-separator-line';
    }
    return bindTaskRow(row, task, shell, button);
}

async function addCompactTask(dateKey){
    clearTaskSelection();
    const dateLabel = parseDateKey(dateKey).toLocaleDateString(locale(), { weekday:'long', day:'numeric', month:'long' });
    const rawTasks = await requestTextInput({
        title: t('Ajouter des tâches'),
        description: dateLabel,
        placeholder: t('Une tâche par ligne'),
        confirmLabel: t('Ajouter la liste'),
        multiline: true
    });
    if(!rawTasks) return;
    const added = { task:0, child:0, title:0, separator:0 };
    const parents = new Map();
    let skippedDuplicates = 0;
    let skippedChildren = 0;
    for(const [index, { kind, name, parentIndex }] of parseTaskLines(rawTasks).entries()){
        const isChild = parentIndex !== undefined;
        const parent = parents.get(parentIndex);
        const parentId = parent?.id;
        if(isChild && (!parentId || !name)){
            skippedChildren++;
            continue;
        }
        const existing = kind === 'task' && findTaskNameConflict(name, dateKey, parentId);
        if(existing){
            parents.set(index,existing);
            skippedDuplicates++;
            continue;
        }
        const id = makeTaskId();
        const item = { id, name, date: dateKey, kind, status: TASK_STATUS.PENDING, important: false, groupBreakBefore: false,
            rolloverFromId: null, rolloverRootId: null, ...(parentId ? { parentId } : {}) };
        data.tasks.push(item);
        if(name) parents.set(index,item);
        if(parentId){
            revealParent('tasks',parentId);
            if(parent.parentId) revealParent('tasks',parent.parentId);
        }
        added[isChild ? 'child' : kind === 'separator' && name ? 'title' : kind]++;
    }
    const count = Object.values(added).reduce((sum,n)=>sum+n,0);
    const messages = [];
    if(count){
        rerenderTaskViews(dateKey,true);
        if(!await persistDebounced()) return;
        const tasks = added.task + added.child;
        messages.push(tasks > 1 ? t('Tâches ajoutées')+' · '+tasks : t(tasks ? 'Tâche ajoutée' : 'Liste mise à jour'));
    }
    if(skippedDuplicates) messages.push(t('Doublons ignorés')+' · '+skippedDuplicates);
    if(skippedChildren) messages.push(t('Chaque sous-tâche doit avoir un nom et suivre une tâche.'));
    if(messages.length) showToast(messages.join('  ·  '),count ? 'info' : 'error');
}

function rerenderTaskViews(dateKey,animate=false){
    if(mobileDayMode === 'schedule') workUI.refreshTasks();
    if(!dayPage.classList.contains('hidden') && mobileDayMode === 'tasks'){
        if((focusedDateKey || dateKey) === dateKey){
            const update = () => populateMobileTasks(dateKey,dayHabitsList);
            if(animate) animateOrder(dayHabitsList,update);
            else update();
        }
    }
    const date = parseDateKey(dateKey);
    const year = date.getFullYear();
    const monthIndex = date.getMonth();
    if(expandedMonthKey !== `${year}-${monthIndex}` || expandedMonthMode !== 'tasks') return;
    const card = expandedMonthCard(year, monthIndex);
    if(!card) return;
    const currentDay = card.querySelector(`.compact-day[data-date-key="${dateKey}"]`);
    const list = currentDay?.querySelector('.compact-task-list');
    if(list){
        const tasks = tasksForDate(dateKey);
        const update = () => list.replaceChildren(...treeRows(tasks,makeCompactTaskRow,t,'tasks',clearTaskSelection));
        if(animate) animateOrder(list,update);
        else update();
        currentDay.querySelector('.compact-day-rate').textContent = rateLabel(taskCompletionRate(dateKey,tasks));
    }
    const meta = card.querySelector('.compact-month-meta');
    if(meta) meta.textContent = compactMonthMeta(year, monthIndex);
}

function decorateExpandedMonthDay(day, dateKey, mode){
    applyExpandedDayAppearance(day, dateKey, mode);
    syncCurrentDayMarker(day, dateKey);
    if(dateKey === expandedMonthFocusDateKey){
        day.classList.add('is-focused-day');
        day.tabIndex = -1;
    }
}

function markHoliday(element,key){
    const holiday = holidayName(key) && t(holidayName(key));
    if(!holiday) return;
    const mark = icon('flag');
    mark.classList.add('holiday-mark');
    element.append(mark);
    element.title = [element.title,holiday].filter(Boolean).join(' · ');
    element.setAttribute('aria-label',element.getAttribute('aria-label')+' · '+holiday);
}

function makeCompactDayHead(date, dateKey, completionRate){
    const head = document.createElement('div');
    head.className = 'compact-day-head';
    const number = document.createElement('button');
    number.type = 'button';
    number.className = 'compact-day-number';
    number.textContent = date.getDate();
    number.dataset.weekday = shortWeekdays[(date.getDay()+6)%7];
    number.dataset.today = t('Auj.');
    number.title = t('Ouvrir la vue Jour')+' · '+calendarDateLabel.format(date);
    number.setAttribute('aria-label',number.title);
    markHoliday(number,dateKey);
    number.onclick = event=>{
        expandedMonthFocusDateKey = dateKey;
        mobileDayMode = expandedMonthMode;
        showDayPage(dateKey);
        if(!event.detail) dayTitle.focus({preventScroll:true});
    };
    const rate = document.createElement('span');
    rate.className = 'compact-day-rate';
    rate.textContent = rateLabel(completionRate);
    const headTools = document.createElement('div');
    headTools.className = 'compact-day-head-tools';
    const color = document.createElement('button');
    color.type = 'button';
    color.className = 'compact-day-color';
    color.textContent = '●';
    paintDayColor(color,dayColorFor(dateKey));
    color.title = `${t('Changer la couleur')} · ${date.toLocaleDateString(locale())}`;
    color.setAttribute('aria-label', color.title);
    bindDayColorPicker(color, dateKey, () => paintDayColor(color,dayColorFor(dateKey)));
    headTools.append(rate, color);
    head.append(number, headTools);
    return head;
}

function makeCompactTaskDay(date, dayTasks = tasksForDate(formatDateKey(date))){
    const dateKey = formatDateKey(date);
    const day = document.createElement('div');
    day.className = 'compact-day';
    day.dataset.dateKey = dateKey;
    decorateExpandedMonthDay(day, dateKey, 'tasks');
    day.setAttribute('role','group');
    day.setAttribute('aria-label', `${calendarDateLabel.format(date)} · ${t('Tâches')}`);

    const list = document.createElement('div');
    list.className = 'compact-task-list';
    list.append(...treeRows(dayTasks,makeCompactTaskRow,t,'tasks',clearTaskSelection));

    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'compact-add-task';
    add.textContent = t('+ Tâche');
    add.setAttribute('aria-label', `${t('Ajouter une tâche')} · ${date.toLocaleDateString(locale())}`);
    add.onclick = () => addCompactTask(dateKey);

    day.append(makeCompactDayHead(date, dateKey, taskCompletionRate(dateKey, dayTasks)), list, add);
    return day;
}

function refreshExpandedHabitMetrics(dateKey){
    if(expandedMonthMode !== 'habits') return;
    const date = parseDateKey(dateKey);
    const card = expandedMonthCard(date.getFullYear(), date.getMonth());
    const current = card?.querySelector(`.compact-day[data-date-key="${dateKey}"]`);
    if(current){
        const rate = current.querySelector('.compact-day-rate');
        if(rate) rate.textContent = rateLabel(getCompletionRate(dateKey));
        applyExpandedDayAppearance(current, dateKey, 'habits');
    }
    const meta = card?.querySelector('.compact-month-meta');
    if(meta) meta.textContent = expandedMonthMeta(date.getFullYear(), date.getMonth(), 'habits');
}

function activeHabitRows(date,featured){
    const day = parseDateKey(date);
    const active = data.habits.filter(habit=>isHabitActiveOn(habit,date,day));
    return active.sort((a,b)=>Number(featured.has(b.id))-Number(featured.has(a.id)));
}

function makeCompactHabitRow(habit, dateKey, featured){
    const row = document.createElement('div');
    row.className = 'compact-habit-row';
    row.dataset.motionKey = dateKey+'/'+habit.id;
    row.dataset.habitRow = '';
    row.dataset.habitName = habit.name;
    const swipeShell = document.createElement('div');
    swipeShell.className = 'habit-swipe-shell';
    const button = makeHabitToggleButton(
        habit,
        dateKey,
        null,
        { isCompactMonth:true, featured:featured.has(habit.id) }
    );
    bindHabitPointerGestures({
        row,
        activationElement:button,
        swipeSurface:button,
        revealElement:swipeShell,
        habit,
        dateKey,
        rowSelector:'.compact-habit-row',
        enableDrag:true,
        enableSwipe:true,
        onDeleted:()=>refreshHomeAfterHabitDefinitionChange(),
        onReordered:orderVisibleHabits
    });
    swipeShell.appendChild(button);
    row.append(swipeShell);
    return row;
}

function makeCompactHabitDay(date,featured){
    const dateKey = formatDateKey(date);
    const day = document.createElement('div');
    day.className = 'compact-day';
    day.dataset.dateKey = dateKey;
    decorateExpandedMonthDay(day, dateKey, 'habits');
    day.setAttribute('role','group');
    day.setAttribute('aria-label', `${calendarDateLabel.format(date)} · ${t('Habitudes')}`);

    const list = document.createElement('div');
    list.className = 'compact-habit-list';
    const activeHabits = activeHabitRows(dateKey,featured);
    if(!activeHabits.length){
        const empty = document.createElement('div');
        empty.className = 'compact-habit-empty';
        empty.textContent = t('Repos');
        list.appendChild(empty);
    } else {
        activeHabits.forEach(habit => list.appendChild(makeCompactHabitRow(habit, dateKey,featured)));
    }

    const rate = activeHabits.length ? activeHabits.filter(h=>isHabitDone(dateKey,h.name)).length/activeHabits.length : 0;
    day.append(makeCompactDayHead(date, dateKey, rate), list);
    return day;
}

function makeCompactCalendarWrap(year, month, mode = 'tasks'){
    const wrap = document.createElement('div');
    wrap.className = 'compact-calendar-wrap';
    bindCalendarPan(wrap);
    wrap.dataset.monthMode = mode;
    wrap.tabIndex = 0;
    wrap.setAttribute('role','region');
    wrap.setAttribute('aria-label',monthNameLong(month)+' '+year+' · '+t(mode === 'habits' ? 'Habitudes' : 'Tâches'));
    const calendar = document.createElement('div');
    calendar.className = 'compact-calendar';
    shortWeekdays.forEach(dayName => {
        const weekday = document.createElement('div');
        weekday.className = 'compact-weekday';
        weekday.textContent = dayName;
        calendar.appendChild(weekday);
    });
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7;
    for(let i = 0; i < offset; i++){
        const outside = document.createElement('div');
        outside.className = 'compact-day is-outside';
        outside.setAttribute('aria-hidden', 'true');
        calendar.appendChild(outside);
    }
    const total = new Date(year, month + 1, 0).getDate();
    const monthTasks = mode === 'tasks' ? tasksByDate(data.tasks) : null;
    const featured = monthTasks ? null : goalUI.featured(formatDateKey(first).slice(0,7));
    for(let day = 1; day <= total; day++){
        const date = new Date(year, month, day);
        calendar.appendChild(monthTasks
            ? makeCompactTaskDay(date, groupTaskRows(monthTasks.get(formatDateKey(date)) || []))
            : makeCompactHabitDay(date,featured));
    }
    wrap.appendChild(calendar);
    return wrap;
}

function applyDayCellStyle(btn, dk, date){
    // Empty dates cannot have progress or a record, including after an undo.
    if(!data.completions[dk]){
        btn.classList.remove('gold','has-progress');
        btn.style.removeProperty('--completion');
        return;
    }
    const day = date || parseDateKey(dk);
    const active = data.habits.filter(habit => isHabitActiveOn(habit, dk,day));
    const completed = active.filter(habit => isHabitDone(dk, habit.name));
    const rate = active.length ? completed.length / active.length : 0;
    const allGold = rate === 1 && completed.every(habit =>
        computeStreakForHabit(habit.name, dk) >= Math.max(habit.bestStreak || 0, computeBestStreakCached(habit.name)));
    btn.classList.toggle('gold', allGold);
    btn.style.setProperty('--completion', String(rate));
    btn.classList.toggle('has-progress', rate > 0);
}

function updateDayCell(dk){ const el = document.querySelector(`button.day-cell[data-date-key="${dk}"]`); if(el) applyDayCellStyle(el, dk); }

function renderYears(){
    homeRenderDirty = homeCellsDirty = false;
    dayCellRefreshToken++;
    calendarYearObserver?.disconnect();
    calendarYearObserver = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
        for(const entry of entries){
            if(!entry.isIntersecting) continue;
            // A neighbouring year waits for the arrival to finish. While scrolling it is built ahead.
            const arriving = performance.now()-calendarShownAt < 450;
            setTimeout(()=>{ if(entry.target.isConnected && !homePage.classList.contains('hidden')) mountYearGently(entry.target); },arriving ? 480 : 0);
        }
    }, { rootMargin:'500px 0px' }) : null;
    yearsContainer.replaceChildren();
    yearsContainer.classList.add('space-y-10');
    const fragment = document.createDocumentFragment();
    for(let y=minYear;y<=maxYear;y++) ensureYearRendered(y, fragment);
    yearsContainer.appendChild(fragment);
    syncHomeModeControl();
}

// The first visit to the calendar is prepared while nothing else happens: its month is
// built and laid out once out of sight, so the browser already knows its styles.
function prepareCalendar(){
    window.requestIdleCallback?.(()=>{
        if(!homePage.classList.contains('hidden') || !focusedDateKey || !calendarModes().length) return;
        if(homeRenderDirty) renderYears();
        const [year,month] = focusedDateKey.split('-').map(Number);
        expandedMonthKey ??= `${year}-${month-1}`;
        mountYearCalendar(document.getElementById('year-'+year));
        homePage.classList.add('is-preparing');
        void homePage.offsetHeight;
        homePage.classList.remove('is-preparing');
    },{timeout:5000});
}
// The first report too: its words are measured once, out of sight.
async function prepareReport(){
    const [{renderRecap}] = await loadRecap().catch(()=>[{}]);
    window.requestIdleCallback?.(()=>{
        const {root,host} = monthConfig;
        if(!renderRecap || !initialSynced || recapTicket) return;
        renderRecap(host,recapStats(formatDateKey(new Date()).slice(0,7)),{t,locale:locale(),goalsPanel:goalUI.panel,record:()=>null,monthlyNotes:data.monthlyNotes});
        host.dataset.slide = 'overview';
        root.classList.add('is-preparing');
        void host.offsetHeight;
        root.classList.remove('is-preparing');
    });
}

function markHomeRenderDirty(){
    homeRenderDirty = true;
}

function refreshRenderedDayCells(fromDateKey = null, { completedOnly = false } = {}){
    const token = ++dayCellRefreshToken;
    const cells = Array.from(document.querySelectorAll('button.day-cell[data-date-key]'))
        .filter(cell => (!fromDateKey || cell.dataset.dateKey >= fromDateKey)
            && (!completedOnly || cell.classList.contains('gold') || Object.keys(data.completions[cell.dataset.dateKey] || {}).length));
    let index = 0;
    const renderBatch = () => {
        if(token !== dayCellRefreshToken || homePage.classList.contains('hidden')) return;
        const limit = Math.min(cells.length, index + 140);
        const started = performance.now();
        while(index < limit && (index === 0 || performance.now() - started < 6)){
            const cell = cells[index++];
            applyDayCellStyle(cell, cell.dataset.dateKey);
        }
        if(index < cells.length) requestAnimationFrame(renderBatch);
    };
    requestAnimationFrame(renderBatch);
}

function refreshExpandedHomeMonth(){
    if(!expandedMonthKey) return;
    const [year, month] = expandedMonthKey.split('-').map(Number);
    refreshHomeMonthCard(year, month, { animate:false });
}

function refreshHomeAfterHabitDefinitionChange(){
    if(homePage.classList.contains('hidden')){
        markHomeRenderDirty();
        return;
    }
    refreshExpandedHomeMonth();
    // Archiving can lower a record and change gold on dates BEFORE the cut.
    refreshRenderedDayCells();
}

function renderVisibleDataAfterFullChange(){
    clearHabitSelection();
    endTaskDrag();
    if(taskSelection) refreshTaskSelection();
    refreshOpenSummaries();
    if(!dayPage.classList.contains('hidden') && focusedDateKey){
        markHomeRenderDirty();
        if(mobileDayMode === 'notes') refreshNotes(dayHabitsList.querySelector('.month-notes')?.dataset.month);
        else showDayPage(focusedDateKey);
        return;
    }
    refreshExpandedHomeMonth();
    refreshRenderedDayCells();
}

const clamp3 = (n)=>{ const s = String(Math.max(0, n|0)); return s.length>3 ? s.slice(0,3) : s; };

let persistTimer = null;

const redoButton = document.getElementById('redoButton');
const dockCapsule = document.getElementById('dockCapsule');
const actionDock = document.getElementById('actionDock');
const dock = createDock(actionDock);
const deskTools = document.getElementById('deskTools');
// The bar of a computer moves as the column of the phone does.
const deskBar = createDock(deskTools,{flat:true,content:()=>[...deskTools.children].flatMap(item=>item === actionDock ? [...item.children] : item)});
const sideRail = document.getElementById('sideRail');
const headerBrand = document.querySelector('.app-header-brand');
const calendarContext = document.getElementById('calendarContext');
function syncCalendarContext(){
    if(homePage.classList.contains('is-covered')) return;
    if(homePage.classList.contains('hidden')){
        // On a computer the bar repeats the title once it has scrolled away.
        const gone = !phoneViewport.matches && dayTitle.getBoundingClientRect().bottom < deskTools.getBoundingClientRect().top+20;
        showContext(gone ? dayTitle.textContent.replace(/\s+/g,' ').trim() : '');
        return;
    }
    const card = expandedMonthKey && homePage.querySelector('.is-expanded.month-task-card');
    let label = '';
    if(card){
        const title = card.querySelector('.month-name-button');
        const edge = deskTools.parentElement.getBoundingClientRect().bottom;
        if(title.getBoundingClientRect().bottom <= edge && card.getBoundingClientRect().bottom > edge){
            label = title.textContent;
        }
    }
    showContext(label);
}
// The title comes and goes by the top edge, like the controls beside it.
let contextLabel = '';
function showContext(label){
    if(contextLabel === label) return;
    const appears = !contextLabel;
    contextLabel = label;
    const away = {transform:'translateY(-130%) scale(.86)',opacity:0}, still = {transform:'none',opacity:1};
    const out = !label && !phoneViewport.matches && move(calendarContext,[still,away],120,'ease-in');
    if(out){
        out.effect.updateTiming({fill:'forwards'});
        out.onfinish = ()=>{ calendarContext.textContent = calendarContext.title = ''; out.cancel(); };
        return;
    }
    calendarContext.textContent = label;
    calendarContext.title = label && t('Bilan du mois');
    if(!phoneViewport.matches && label) move(calendarContext,appears ? [away,{opacity:1,offset:.35},still] : [still,still],appears ? 320 : 1,'cubic-bezier(.25,1.2,.4,1)');
}
calendarContext.onclick = ()=>recapButtons[0].click();
window.addEventListener('scroll',syncCalendarContext,{passive:true});
window.addEventListener('resize',syncCalendarContext);
const bottomModes = document.querySelector('.mobile-day-mode');
const bottomStack = bottomModes.parentElement;
const dayMode = document.getElementById('mobileDayModeToggle');
const sharePay = document.createElement('button');
sharePay.type = 'button';
sharePay.className = 'app-button share-pay';
sharePay.append(icon('share'));
const workFilter = document.createElement('div');
workFilter.id = 'workFilter';
const expandSchedule = document.createElement('button');
expandSchedule.type = 'button';
expandSchedule.className = 'expand-schedule';
function placeWorkFilter(){
    const host = dayHabitsList.querySelector('.work-panel');
    workFilter.hidden = dayPage.classList.contains('hidden') || !host || !workFilter.childElementCount;
    const card = host?.querySelector('.pay-card');
    const showShare = card && !workFilter.hidden;
    if(!showShare) sharePay.remove();
    const showExpand = phoneViewport.matches && host?.classList.contains('schedule') && !workFilter.hidden;
    if(!showExpand) expandSchedule.remove();
    if(phoneViewport.matches){
        // Same seats as in Notes: the action under the thumb, where + stands, then the switches.
        const action = showShare ? sharePay : showExpand && expandSchedule;
        if(action && actionDock.firstElementChild!==action) actionDock.prepend(action);
        if(noteScope.nextElementSibling!==workFilter) noteScope.after(workFilter);
    } else if(card){
        card.classList.toggle('can-share',!!showShare);
        if(showShare && sharePay.parentElement!==card) card.append(sharePay);
        card.after(workFilter);
    } else workFilter.remove();
}
const workScope = document.createElement('div');
workScope.id = 'workScope';
const noteScope = document.getElementById('noteScope');
noteScope.children[0].prepend(icon('calendar'));
noteScope.children[1].prepend(icon('pin'));
noteScope.children[2].prepend(icon('clock'));
noteScope.dataset.selectedMode = preferences.noteScope;
function setNoteScope(scope){
    if(scope !== preferences.noteScope) savePreference('noteScope',scope);
    syncModeToggleVisual(noteScope,scope);
}

// The date is only a return address: these modes have no calendar of their own.
function openPageFromCalendar(year,month,anchor,mode){
    const first = formatDateKey(new Date(year,month,1));
    // The planning opens on the present; the arrows take it from there.
    const key = mode === 'schedule' ? formatDateKey(new Date()) : [anchor,focusedDateKey,formatDateKey(new Date())].find(date=>date?.slice(0,7) === first.slice(0,7)) || first;
    mobileDayMode = mode;
    if(mode === 'notes') preferredNoteDay = null;
    closeDayColorPicker();
    showDayPage(key,true,false,true);
}
function returnToCalendar(mode){
    expandedMonthMode = calendarMode(mode);
    goHome(focusedDateKey,true);
}
// Phone: everything under the thumb. Computer: modes and menu in a side rail, and
// the date, the scope and the actions on one line beside the title.
let layout;
function applyLayout(){
    const phone = phoneViewport.matches;
    if(layout === phone) return;
    layout = phone;
    document.documentElement.classList.toggle('desktop-layout',!phone);
    sideRail.hidden = phone;
    burgerBtn.classList.toggle('rail-button',!phone);
    const bottomNav = document.querySelector('.day-bottom-nav');
    if(phone){
        bottomModes.prepend(dayMode);
        bottomModes.after(bottomNav,actionDock);
        // From the thumb upwards: the action, the switches, and the menu always on top.
        actionDock.append(noteScope,workScope,burgerBtn);
        railToggle.remove();
        deskTools.before(headerBrand);
    } else {
        sideRail.append(dayMode.rail,recapGroup,calendarSwitch,burgerBtn);
        syncRail();
        deskTools.append(noteScope,workScope,bottomNav,actionDock);
    }
}
// The side rail folds down to its icons. The page slides to its new place in one move:
// its layout is only worked out once.
const narrowRail = window.matchMedia('(max-width:1120px)');
const railToggle = document.createElement('button');
railToggle.type = 'button';
railToggle.id = 'railToggle';
railToggle.append(icon('sidebar'));
function syncRail(){
    const slim = narrowRail.matches || preferences.railSlim;
    document.documentElement.classList.toggle('rail-slim',slim);
    // Folded, the rail only keeps its buttons: the name and its light move out to the bar.
    if(slim){
        if(headerBrand.parentElement === sideRail || !headerBrand.isConnected) deskTools.parentElement.prepend(headerBrand);
        if(railToggle.parentElement !== sideRail) sideRail.prepend(railToggle);
    } else if(headerBrand.parentElement !== sideRail || railToggle.parentElement !== headerBrand){
        sideRail.prepend(headerBrand);
        headerBrand.append(railToggle);
    }
    railToggle.title = t(slim ? 'Développer le volet' : 'Réduire le volet');
    railToggle.setAttribute('aria-label',railToggle.title);
    railToggle.setAttribute('aria-expanded',String(!slim));
}
railToggle.onclick = ()=>{
    const page = homePage.classList.contains('hidden') ? dayPage : homePage;
    // The page itself stays put: its fixed backdrop would follow a transform.
    const parts = [...page.children].filter(part=>part.offsetWidth), before = parts.map(part=>part.getBoundingClientRect().left);
    const width = sideRail.offsetWidth;
    savePreference('railSlim',!preferences.railSlim);
    syncRail();
    railToggle.focus({preventScroll:true});
    parts.map(part=>part.getBoundingClientRect().left).forEach((left,index)=>
        move(parts[index],[{transform:'translateX('+(before[index]-left)+'px)'},{transform:'none'}],230));
    if(reduced.matches) return;
    // The edge of the rail follows the page; what it carries settles in its new place.
    sideRail.animate([{transform:'scaleX('+width/sideRail.offsetWidth+')'},{transform:'none'}],
        {duration:230,easing:'cubic-bezier(.2,.8,.25,1)',pseudoElement:'::before'});
    for(const [index,item] of [appTitle,syncStatus,railToggle,...sideRail.querySelectorAll('.rail-button')].entries()){
        move(item,[{opacity:0,transform:'translateX('+(preferences.railSlim ? 10 : -10)+'px)'},{opacity:1,transform:'none'}],170)?.effect.updateTiming({delay:Math.max(0,index-2)*12,fill:'backwards'});
    }
};
narrowRail.addEventListener('change',syncRail);
const calendarSwitch = document.createElement('button');
calendarSwitch.type = 'button';
calendarSwitch.className = 'rail-button rail-switch';
calendarSwitch.onclick = ()=>menuCalendar.onclick();
// The reports of the period on screen, one click away on a computer.
const recapGroup = document.createElement('div');
recapGroup.className = 'rail-group';
recapGroup.setAttribute('role','group');
const recapButtons = ['chart','trend'].map((name,yearly)=>{
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rail-button';
    button.append(icon(name),'');
    button.onclick = ()=>{
        if(!initialSynced) return;
        const [year,month] = shownPeriod();
        if(yearly) openYearModal(year);
        else openMonthModal(year,month);
    };
    recapGroup.append(button);
    return button;
});
// The phone has no side bar: the same report opens from the menu, under the thumb.
const menuRecap = document.getElementById('menuRecap');
menuRecap.prepend(icon('chart'));
menuRecap.onclick = ()=>{ closeNavPanel(); recapButtons[0].click(); };
const menuYearRecap = document.getElementById('menuYearRecap');
menuYearRecap.prepend(icon('trend'));
menuYearRecap.onclick = ()=>{ closeNavPanel(); recapButtons[1].click(); };
function shownPeriod(){
    if(!dayPage.classList.contains('hidden') && focusedDateKey) return [Number(focusedDateKey.slice(0,4)),Number(focusedDateKey.slice(5,7))-1];
    if(expandedMonthKey) return expandedMonthKey.split('-').map(Number);
    const now = new Date();
    return [now.getFullYear(),now.getMonth()];
}

function placeControls(){
    const day = !dayPage.classList.contains('hidden');
    const phone = phoneViewport.matches;
    const showNotes = day && mobileDayMode === 'notes';
    applyLayout();
    const root = document.documentElement;
    root.dataset.view = day ? 'day' : 'home';
    root.dataset.mode = day ? mobileDayMode : expandedMonthMode;
    const away = !day || (dayPage.hasAttribute('data-permanent') && mobileDayMode !== 'schedule');
    const moves = phone && bottomStack.classList.contains('is-away') !== away && !root.classList.contains('opening') && initialSynced;
    bottomStack.classList.toggle('is-away',away);
    if(moves) dropStrip(bottomStack.querySelector('.day-nav-pill'),dayMode,!away);
    deskTools.classList.toggle('is-away',away);
    requestAnimationFrame(syncCalendarContext);
    actionDock.hidden = false;
    menuCalendar.hidden = day && !calendarModes().length;
    noteScope.hidden = !showNotes;
    const notes = showNotes && dayHabitsList.querySelector('.month-notes');
    const erase = notes?.eraseButton;
    const previous = actionDock.querySelector('.erase-notes');
    if(previous && previous!==erase) previous.remove();
    if(erase && phone && erase.nextElementSibling!==noteScope) noteScope.before(erase);
    if(erase && !phone && erase.parentElement!==notes) notes.append(erase);
    placeWorkFilter();
    workScope.hidden = !day || !isWorkMode(mobileDayMode) || !workScope.childElementCount;
    (phone ? dock : deskBar).sync();
    if(!phone){
        syncRail();
        recapGroup.setAttribute('aria-label',t('Bilans'));
        ['Bilan du mois','Bilan de l’année'].forEach((name,index)=>{
            const button = recapButtons[index];
            button.title = t(name);
            button.lastChild.data = t(name);
        });
        const label = t(day ? 'Calendrier' : 'Vue Jour');
        calendarSwitch.hidden = day && !calendarModes().length;
        if(calendarSwitch.title !== label){
            calendarSwitch.title = label;
            calendarSwitch.replaceChildren(icon(day ? 'calendar' : 'clock'),label);
        }
    }
}
phoneViewport.addEventListener('change',()=>{
    placeControls();
    dayMode.renderMode(dayMode.dataset.selectedMode);
});

function updateUndoButton(){
    try {
        undoButton.disabled = !syncClient?.view || !syncClient.history().length;
        redoButton.disabled = !syncClient?.view || !syncClient.history('redo').length;
    } catch { undoButton.disabled = redoButton.disabled = true; }
    const steps = Number(!undoButton.disabled)+Number(!redoButton.disabled);
    if(dockCapsule.dataset.steps === String(steps)) return;
    dockCapsule.dataset.steps = steps;
    dockCapsule.style.setProperty('--steps', steps);
    // The neighbours make room by sliding.
    (phoneViewport.matches ? dock : deskBar).sync();
}

function showInitialSyncState(showNotice=false){
    if(initialSynced || localPreviewMode) return;
    dayPage.classList.add('hidden');
    homePage.classList.remove('hidden');
    if(showNotice){
        placeControls();
        document.documentElement.classList.remove('opening');
    }
    if(homePage.querySelector('[data-sync-placeholder]')) return;
    homePage.innerHTML = '<div data-sync-placeholder class="sync-placeholder"><h1></h1><p></p></div>';
    homePage.querySelector('h1').textContent = t('Connexion à tes données');
    homePage.querySelector('p').textContent = t('Ton calendrier s’affichera dès que ses données seront accessibles. Un échec de connexion ne signifie pas que tes habitudes ou tes tâches ont été supprimées.');
}

function setSyncStatus(state, detail = ''){
    if(localPreviewMode) state = 'local';
    if(!syncStatus || !syncStatusLabel) return;
    const labels = { loading:'Connexion…', saving:'Sauvegarde…', saved:'Sauvegardé',
        offline:'Hors ligne', error:'Erreur sync', local:'Aperçu local', conflict:'À vérifier' };
    syncStatus.dataset.state = state;
    const actionable = ['conflict', 'error', 'offline'].includes(state);
    syncStatus.tabIndex = actionable ? 0 : -1;
    syncStatus.setAttribute('role', actionable ? 'button' : 'status');
    syncStatusLabel.textContent = t(labels[state] || labels.loading);
    const descriptions = {
        saved:'Toutes les modifications ont été confirmées par le serveur.',
        saving:'Changements enregistrés sur cet appareil, en attente du serveur.',
        offline:'Hors ligne. Les changements seront envoyés automatiquement à la reconnexion.',
        error:'Synchronisation interrompue. Les changements restent sur cet appareil et seront retentés.',
        loading:'Vérification de la version serveur…',
        conflict:'Des modifications concurrentes ont été conservées. Appuie pour les exporter.'
    };
    syncStatus.title = t(typeof detail === 'string' && detail ? detail : descriptions[state] || labels[state]);
    syncStatus.setAttribute('aria-label', syncStatus.title);
    const blocked = !initialSynced && !localPreviewMode;
    addHabitBtn.disabled = dayAdd.disabled = blocked;
    menuImport.disabled = blocked;
    menuExport.disabled = blocked;
    const showNotice = !localPreviewMode && (state === 'error' || (state === 'offline' && blocked));
    syncNotice.hidden = !showNotice;
    if(showNotice) syncNoticeMessage.textContent = syncStatus.title;
    if(blocked) showInitialSyncState(showNotice);
    updateUndoButton();
}

// Every flush costs two reads, two writes and one listener read, however many
// checks it carries. Wait for a short pause between checks: the local journal is
// already durable, and hiding or closing the page still sends immediately.
const SAVE_DELAY = 800;
const GROUPED_DELAY = 1500;
const GROUPED_LIMIT = 6000;
let persistSince = 0;
function cancelScheduledPersistence(){
    clearTimeout(persistTimer);
    persistTimer = null;
    persistSince = 0;
}

function schedulePersistenceFlush(delay = 120){
    const now = Date.now();
    const since = persistTimer ? persistSince : now;
    clearTimeout(persistTimer);
    persistSince = since;
    persistTimer = window.setTimeout(flushPersistence, Math.max(0, Math.min(delay, since + GROUPED_LIMIT - now)));
}

function resetScheduledPersistence(){
    cancelScheduledPersistence();
    syncClient?.stop();
    syncClient = null;
    updateUndoButton();
}

function flushPersistence(){
    cancelScheduledPersistence();
    return syncClient?.flush() || Promise.resolve(false);
}

// Capture only this action's delta, synchronously, before the browser can freeze.
// Network debounce never delays the durable local journal.
function persistDebounced(delay = SAVE_DELAY, options = {}){
    try {
        if(!syncClient) throw new Error('sync-not-ready');
        syncClient.record(data, options);
        updateUndoButton();
        schedulePersistenceFlush(delay);
        return Promise.resolve(true);
    } catch(error){
        console.error('local persistence error', error);
        if(syncClient?.view){
            data = normalizeData(syncClient.view);
            clearAllCaches();
            renderVisibleDataAfterFullChange();
        }
        if(error.message==='calendar-full'){
            showToast(t('Stockage presque plein. Exporte une sauvegarde avant de libérer de la place.'),'error');
            return Promise.resolve(false);
        }
        setSyncStatus('error', 'Le changement n’a pas pu être conservé localement. Libère de l’espace puis réessaie.');
        showToast(t('Modification non enregistrée : stockage local indisponible.'), 'error');
        return Promise.resolve(false);
    }
}

function changeHistory(action){
    if(!syncClient?.view) return;
    try {
        let applied;
        keepFocus(()=>{ applied = syncClient[action](); });
        updateUndoButton();
        if(applied){
            schedulePersistenceFlush(0);
            showToast(t(action === 'undo' ? 'Dernière modification annulée.' : 'Modification rétablie.'));
            const next = action === 'undo' ? redoButton : undoButton;
            feedback(next.querySelector('svg'));
        }
    } catch(error){
        console.error('history error',error);
        if(error.message==='calendar-full'){
            showToast(t('Stockage presque plein. Exporte une sauvegarde avant de libérer de la place.'),'error');
            return;
        }
        setSyncStatus('error',t('Enregistrement impossible. Garde une copie du texte et réessaie.'));
    }
}
undoButton.onclick = ()=>changeHistory('undo');
redoButton.onclick = ()=>changeHistory('redo');
document.addEventListener('keydown', event => {
    if(!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
    if(event.target.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open],[aria-modal="true"].flex')) return;
    const key = event.key.toLowerCase();
    if(key !== 'z' && key !== 'y') return;
    const button = event.shiftKey || key === 'y' ? redoButton : undoButton;
    if(button.disabled) return;
    event.preventDefault();
    button.click();
});
syncStatus.addEventListener('click', () => {
    const conflicts = syncClient?.savedConflicts();
    if(!conflicts?.length){ retrySynchronization(); return; }
    const blob = new Blob([JSON.stringify({ format:'HBTRK_SYNC_RECOVERY', conflicts }, null, 2)], { type:'application/json' });
    saveFile(blob,'HBTRK-modifications-en-conflit.json');
});
syncStatus.addEventListener('keydown', event => {
    if(syncStatus.tabIndex !== 0 || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    syncStatus.click();
});
function retrySynchronization(){
    if(!currentUser || localPreviewMode) return;
    if(!docRef) return reconnectFirebase();
    clearRealtimeSubscription();
    ensureRealtimeSubscription();
    flushPersistence();
}
syncRetry.addEventListener('click', retrySynchronization);

let calendarDateTimer = null;

function syncCurrentDayMarker(element, dateKey, todayKey = formatDateKey(new Date())){
    const current = dateKey === todayKey;
    element.classList.toggle('is-today', current);
    if(current) element.setAttribute('aria-current', 'date');
    else element.removeAttribute('aria-current');
}

function syncDayNavigationState(){
    if(!focusedDateKey) return;
    const todayButton = document.getElementById('todayBtn');
    const schedule = dayPage.dataset.contentMode === 'schedule';
    if(dayPage.dataset.permanent !== undefined && !schedule){
        todayButton.onclick = null;
        todayButton.removeAttribute('aria-current');
        todayButton.removeAttribute('aria-label');
        return;
    }
    const today = formatDateKey(new Date());
    const yearMode = dayPage.dataset.contentMode === 'goals';
    const monthMode = yearMode || ['notes','badging'].includes(dayPage.dataset.contentMode);
    const size = yearMode ? 4 : monthMode ? 7 : 10;
    const monday = key=>offsetDate(key,-weekday(key));
    const selected = schedule && scheduleWeek ? monday(focusedDateKey) === monday(today) : focusedDateKey.slice(0,size) === today.slice(0,size);
    const date = parseDateKey(focusedDateKey);
    const resetLabel = t(yearMode ? 'Cette année' : monthMode ? 'Ce mois' : 'Aujourd’hui');
    const label = date.toLocaleDateString(locale(),yearMode ? {year:'numeric'} : monthMode ? {month:'long',year:'numeric'} : {dateStyle:'long'});
    const stamp = preferences.compactDay
        ? (monthMode ? label : date.toLocaleDateString(locale(),{weekday:'short',day:'numeric',month:'short'}))
        : resetLabel;
    todayButton.syncDrum(focusedDateKey,stamp);
    todayButton.setAttribute('aria-label',preferences.compactDay ? stamp+' · '+resetLabel : resetLabel+' · '+label);
    dayPage.classList.toggle('is-current-day', selected);
    todayButton.classList.toggle('is-selected-day', selected);
    todayButton.setAttribute('aria-pressed', String(selected));
    if(selected) todayButton.setAttribute('aria-current', monthMode ? 'time' : 'date');
    else todayButton.removeAttribute('aria-current');
    // Resolve on click, not when this page was first opened before midnight.
    todayButton.onclick = schedule ? centerToday : () => {
        if(monthMode) preferredNoteDay = null;
        showDayPage(formatDateKey(new Date()),false,true);
    };
}

function refreshCalendarDate(){
    workUI.updateTime();
    const current = new Date();
    const todayKey = formatDateKey(current);
    if(todayKey === renderedTodayKey) return false;
    renderedTodayKey = todayKey;
    currentYear = current.getFullYear();
    currentMonth = current.getMonth();
    const previousMaxYear = maxYear;
    maxYear = Math.max(maxYear, currentYear + 5);
    clearAllCaches();
    if(!initialSynced && !localPreviewMode) return true;
    if(maxYear > previousMaxYear && !homeRenderDirty){
        const fragment = document.createDocumentFragment();
        for(let year = previousMaxYear + 1; year <= maxYear; year++) ensureYearRendered(year, fragment);
        yearsContainer.appendChild(fragment);
    }
    document.querySelectorAll('.month-task-card').forEach(card => {
        card.classList.toggle('is-current-month', Number(card.dataset.year) === currentYear && Number(card.dataset.month) === currentMonth);
    });
    document.querySelectorAll('.day-cell[data-date-key], .compact-day[data-date-key]').forEach(day => {
        syncCurrentDayMarker(day, day.dataset.dateKey, todayKey);
        if(day.classList.contains('compact-day')) applyExpandedDayAppearance(day, day.dataset.dateKey);
    });
    // Keep the user's chosen date and scroll position; only "today" moves.
    if(focusedDateKey){ applyMobileDayAppearance(focusedDateKey); syncDayNavigationState(); }
    workUI.refresh();
    if(initialSynced) queueMicrotask(() => goalUI.maybePrompt());
    return true;
}

function scheduleCalendarDateRefresh(){
    clearTimeout(calendarDateTimer);
    const nowDate = new Date();
    const nextMidnight = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() + 1);
    calendarDateTimer = window.setTimeout(() => {
        refreshCalendarDate();
        scheduleCalendarDateRefresh();
    }, Math.max(50, Math.min(60000, nextMidnight.getTime() - nowDate.getTime() + 50)));
}

document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'hidden'){
        flushPersistence();
        return;
    }
    refreshCalendarDate();
    scheduleCalendarDateRefresh();
    ensureRealtimeSubscription();
    flushPersistence();
});
window.addEventListener('pagehide', () => { flushPersistence(); });
window.addEventListener('pageshow', () => {
    refreshCalendarDate();
    scheduleCalendarDateRefresh();
    ensureRealtimeSubscription();
    flushPersistence();
});
window.addEventListener('focus', () => {
    refreshCalendarDate();
    scheduleCalendarDateRefresh();
});
window.addEventListener('online', () => {
    setSyncStatus('loading');
    reconnectFirebase();
    ensureRealtimeSubscription();
    flushPersistence();
});
window.addEventListener('offline', () => {
    if(currentUser) setSyncStatus('offline');
});
document.addEventListener('freeze', () => { flushPersistence(); });
// A tab left in the background would otherwise download the whole calendar again
// for every change made on another device. Returning costs a single read.
const BACKGROUND_LISTEN = 5 * 60000;
let backgroundTimer = null;
function pauseBackgroundListener(){
    clearTimeout(backgroundTimer);
    if(!document.hidden) return;
    backgroundTimer = window.setTimeout(() => {
        if(document.hidden && unsubSnap && !syncClient?.inFlight) clearRealtimeSubscription();
    }, BACKGROUND_LISTEN);
}
document.addEventListener('visibilitychange', pauseBackgroundListener);
// One transaction can publish a cache revision and acknowledge many journal
// keys. Fold those notifications into one reconciliation per receiving tab.
let syncStorageTimer;
window.addEventListener('storage', event => {
    if(!syncClient || !event.key?.startsWith(syncClient.prefix)) return;
    const suffix=event.key.slice(syncClient.prefix.length);
    if(suffix==='undo' || suffix==='redo'){ updateUndoButton(); return; }
    if(suffix==='conflicts'){ syncClient.status();return; }
    if(!/^(op4?:|cache-v4$|cache$)/.test(suffix)) return;
    const client=syncClient;
    client.journal.delete(event.key);
    if(syncStorageTimer?.client===client) return;
    const pending=syncStorageTimer={client};
    setTimeout(()=>{
        if(pending!==syncStorageTimer) return;
        syncStorageTimer=null;
        if(client!==syncClient || client.stopped) return;
        try {
            const cached=client.read('cache-v4');
            if(cached && (!client.remote || cached._rev>client.remote._rev)) client.receive(cached,false);
            else client.rebase();
            // The writing tab groups its own checks; this one is only a safety net.
            schedulePersistenceFlush(GROUPED_LIMIT);
        } catch(error){ console.error('local journal error',error);setSyncStatus('error'); }
    },16);
});

function syncHabitToggleButtonState(btn, h, dateKey, opts = {}){
    const { isCompactMonth = false } = opts;
    const done = isHabitDone(dateKey, h.name);
    const currentStreak = computeStreakForHabit(h.name, dateKey);
    const bestStreak = Math.max(h.bestStreak || 0, computeBestStreakCached(h.name));
    const isBestStreak = currentStreak > 0 && currentStreak >= bestStreak;
    const state = done ? HABIT_STATUS.DONE : HABIT_STATUS.PENDING;
    if(btn.dataset.status!==state){
        btn.dataset.status = state;
        btn.setAttribute('aria-pressed', String(done));
    }
    btn.classList.toggle('is-best-streak', isBestStreak);
    btn.dataset.bestStreak = String(isBestStreak);
    const prefix = btn.classList.contains('is-goal') ? t('Objectif du mois')+' · ' : '';
    const status = t(done ? 'Fait' : 'À faire');
    const record = isBestStreak ? ', '+t('Meilleure série')+' · '+currentStreak : '';
    const streakText = clamp3(currentStreak)+'/'+clamp3(bestStreak);
    const help = t('Appuyer pour changer le statut')+'. '+t('Maintenir pour sélectionner')+'.';
    if(isCompactMonth){
        btn.setAttribute('aria-label',prefix+h.name+' '+streakText);
        btn.setAttribute('aria-description',t('Série actuelle / meilleur record')+', '+status+record+'. '+help);
    } else btn.setAttribute('aria-label',prefix+h.name+', '+status+record+'. '+help);
    if(isCompactMonth){
        const streak = btn.querySelector('.compact-habit-streak');
        if(streak && streak.textContent!==streakText) streak.textContent = streakText;
        return;
    }
    btn.classList.toggle('habit-is-done', done);
}

function syncRenderedHabitState(h){
    document.querySelectorAll('.habit-toggle-button').forEach(button => {
        if(button.dataset.habitName !== h.name) return;
        syncHabitToggleButtonState(button, h, button.dataset.dateKey, {
            isCompactMonth:button.classList.contains('compact-habit'),
            isDayView:button.classList.contains('habit-day-button')
        });
    });
}

const pendingHabitRefreshes = new Set();
const pendingHabitMetricDates = new Set();
let habitRefreshFrame = null;

function scheduleHabitRefresh(habit, dateKey){
    pendingHabitRefreshes.add(habit.id || habit.name);
    pendingHabitMetricDates.add(dateKey);
    if(habitRefreshFrame !== null) return;
    habitRefreshFrame = requestAnimationFrame(() => {
        habitRefreshFrame = null;
        const habits = new Set(pendingHabitRefreshes);
        const dates = new Set(pendingHabitMetricDates);
        pendingHabitRefreshes.clear();
        pendingHabitMetricDates.clear();
        for(const h of data.habits){ if(habits.has(h.id || h.name)) syncRenderedHabitState(h); }
        dates.forEach(refreshExpandedHabitMetrics);
        // A changed personal best also changes gold on EARLIER days. This
        // refresh is chunked and coalesced, never a full calendar replacement.
        if(homePage.classList.contains('hidden')) homeCellsDirty = true;
        else refreshRenderedDayCells(null, { completedOnly:true });
        refreshOpenSummaries();
    });
}

function makeHabitToggleButton(h, dateKey, onChanged, opts = {}) {
    const { isDayView = false, isCompactMonth = false } = opts;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.habitName = h.name;
    btn.dataset.dateKey = dateKey;
    if(isCompactMonth){
        btn.className = 'compact-habit';
        const name = document.createElement('span');
        name.className = 'compact-habit-name';
        name.textContent = h.name;
        const streak = document.createElement('span');
        streak.className = 'compact-habit-streak';
        streak.title = t('Série actuelle / meilleur record');
        btn.append(name,' ',streak);
    } else {
        const width = isDayView ? ['w-4/5'] : ['w-auto'];
        const textSize = isDayView ? 'text-xl' : 'text-xs';
        btn.className = [ ...width,'px-4','py-3','rounded-full','border','transition', textSize,'font-semibold' ].join(' ');
        if(isDayView) btn.classList.add('habit-day-button');
        btn.textContent = h.name;
    }
    if(opts.featured){
        btn.classList.add('is-goal');
        const badge = document.createElement('span');
        badge.className = 'habit-goal-badge';
        badge.append(icon('star'));
        if(!isCompactMonth) badge.append(t('Objectif du mois'));
        btn.prepend(badge);
    }
    btn.classList.add('habit-toggle-button');
    syncHabitToggleButtonState(btn, h, dateKey, opts);
    btn.setAttribute('aria-keyshortcuts','Shift+Space');
    btn.onkeydown = event => {
        if(event.shiftKey && event.code === 'Space'){
            event.preventDefault();
            toggleHabitSelection(h,dateKey);
            habitSelectionBar.querySelector('button:enabled')?.focus({preventScroll:true});
        }
    };
    btn.onclick = event => {
        const row = btn.closest('[data-habit-row]');
        if(row?.dataset.suppressClick === 'true') return;
        if(habitSelection || event.shiftKey || event.ctrlKey || event.metaKey){ toggleHabitSelection(h,dateKey,event.shiftKey); return; }
        const done = isHabitDone(dateKey, h.name);
        setHabitStatus(dateKey, h.name, done ? HABIT_STATUS.PENDING : HABIT_STATUS.DONE);
        clearHabitCaches(h.name);
        syncHabitToggleButtonState(btn, h, dateKey, opts);
        markChange(btn,!done,!done && btn.classList.contains('is-best-streak'));
        scheduleHabitRefresh(h, dateKey);
        if (typeof onChanged === 'function') onChanged();
        updateDayCell(dateKey);
        persistDebounced(GROUPED_DELAY,{check:{name:h.name,date:dateKey}});
    };
    return btn;
}

async function renameHabit(habit, onChanged, dateKey){
    const originalName = habit.name;
    const proposed = await requestTextInput({
        title:t('Renommer l’habitude'),
        description:t('Le nom doit rester unique parmi tes habitudes.'),
        value:habit.name,
        placeholder:t('Nom de l’habitude'),
        confirmLabel:t('Enregistrer')
    });
    if(proposed === null) return false;
    habit = data.habits.find(current => current.id === habit.id);
    if(!habit){ showToast(t('Cette habitude a été supprimée sur un autre appareil.'), 'error'); return false; }
    if(habit.name !== originalName){ showToast(t('Nom modifié sur un autre appareil.'),'error'); return false; }
    const newName = proposed.trim().replace(/\s+/g, ' ');
    if(newName === habit.name) return false;
    if(!newName){
        await deleteHabitFromDate(habit,dateKey,onChanged);
        return true;
    }
    if(findHabitNameConflict(newName, habit)){
        showToast(t('Ce nom est déjà utilisé.'), 'error');
        return false;
    }
    const oldName = habit.name;
    habit.name = newName;
    for(const dateKey in data.completions){
        if(data.completions[dateKey] && Object.prototype.hasOwnProperty.call(data.completions[dateKey], oldName)){
            Object.defineProperty(data.completions[dateKey], newName, {
                value:data.completions[dateKey][oldName], enumerable:true, writable:true, configurable:true
            });
            delete data.completions[dateKey][oldName];
        }
    }
    clearHabitCaches(oldName);
    clearHabitCaches(newName);
    if(typeof onChanged === 'function') onChanged();
    else renderYears();
    if(!await persistDebounced()) return false;
    showToast(t('Habitude renommée.'));
    return true;
}

function deleteHabitFromDate(habit,dateKey,onChanged){
    return deleteHabitsFromDate([habit],dateKey,onChanged);
}

async function deleteHabitsFromDate(habits, dateKey, onChanged){
    const cut = isValidDateKey(dateKey) ? dateKey : formatDateKey(new Date());
    for(const habit of habits){
        if(data.monthlyGoals) data.monthlyGoals = unstarFrom(data.monthlyGoals,habit,cut.slice(0,7));
        if(!habit.deletedAt || cmpDateStr(cut, habit.deletedAt) < 0) habit.deletedAt = cut;
        clearHabitCaches(habit.name);
    }
    for(const completionDate of Object.keys(data.completions)){
        if(cmpDateStr(completionDate, cut) < 0) continue;
        for(const habit of habits) delete data.completions[completionDate][habit.name];
        if(Object.keys(data.completions[completionDate]).length === 0) delete data.completions[completionDate];
    }
    if(typeof onChanged === 'function') keepFocus(onChanged);
    else renderYears();
    syncHomeModeControl();
    syncMobileDayMode();
    refreshOpenSummaries();
    if(!await persistDebounced()) return;
    showToast(t(habits.length === 1 ? 'Habitude supprimée à partir de cette date.' : 'Habitudes supprimées à partir de cette date.'));
}

function applyHabitOrder(orderedNames){
    const uniqueNames = [...new Set(orderedNames.filter(Boolean))];
    const byName = new Map(data.habits.map(habit => [habit.name, habit]));
    const orderedHabits = uniqueNames.map(name => byName.get(name)).filter(Boolean);
    if(orderedHabits.length < 2) return false;
    const orderedSet = new Set(orderedHabits);
    const activeSlots = [];
    data.habits.forEach((habit, index) => { if(orderedSet.has(habit)) activeSlots.push(index); });
    activeSlots.forEach((slot, index) => { data.habits[slot] = orderedHabits[index]; });
    return true;
}

function persistRenderedHabitOrder(rows, onReordered){
    const orderedNames = rows.map(row => row.dataset.habitName).filter(Boolean);
    if(!applyHabitOrder(orderedNames)) return;
    clearAllCaches();
    persistDebounced();
    if(typeof onReordered === 'function') requestAnimationFrame(onReordered);
}

function bindHabitPointerGestures({ row, activationElement, swipeSurface, revealElement, habit, dateKey, rowSelector, holdDelay=320, enableDrag=true, enableSwipe=true, onDeleted, onReordered }){
    let state = null;
    let holdTimer = null;
    const surface = swipeSurface || activationElement;
    const reveal = revealElement || row;
    let detachWindowListeners = () => {};
    const suppressClick = () => { row.dataset.suppressClick = 'true'; };
    const releaseClick = () => window.setTimeout(() => { delete row.dataset.suppressClick; }, 120);
    const resetSwipe = () => {
        surface.style.transform = '';
        surface.style.opacity = '';
        row.classList.remove('is-swiping', 'is-swipe-ready');
        delete reveal.dataset.swipeDirection;
        delete reveal.dataset.swipeSide;
        delete reveal.dataset.swipeVariant;
        delete reveal.dataset.swipeReady;
    };
    const clearGesture = () => {
        clearTimeout(holdTimer);
        holdTimer = null;
        detachWindowListeners();
        detachWindowListeners = () => {};
        activationElement.style.touchAction = '';
        state = null;
    };
    const startDrag = () => {
        if(!state || state.dragging || state.swiping || !row.isConnected) return;
        if(!habitSelection?.ids.has(habit.id) || habitSelection.date !== dateKey) toggleHabitSelection(habit,dateKey,!!habitSelection);
        if(!habitSelection) return;
        state.dragging = true;
        suppressClick();
        resetSwipe();
        activationElement.style.touchAction = 'none';
        const names = new Set(data.habits.filter(item=>habitSelection.ids.has(item.id)).map(item=>item.name));
        const featured = activationElement.classList.contains('is-goal');
        state.rows = Array.from(row.parentElement.querySelectorAll(rowSelector)).filter(item =>
            item.querySelector('.habit-toggle-button').classList.contains('is-goal') === featured);
        state.group = state.rows.filter(item=>names.has(item.dataset.habitName));
        state.others = names.size === state.group.length ? state.rows.filter(item=>!names.has(item.dataset.habitName)) : [];
        vibrate(12);
    };
    const finishDrag = accept => {
        if(!state?.dragging) return;
        state.group.forEach(item=>item.classList.remove('is-dragging'));
        state.marker?.classList.remove('task-drop-before','task-drop-after');
        if(!accept || !state.marker || !row.isConnected || !habitSelection) return;
        const parent = row.parentElement;
        const next = state.others.slice();
        next.splice(next.indexOf(state.marker)+(state.before ? 0 : 1),0,...state.group);
        if(next.every((item,i)=>state.rows[i] === item)) return;
        const tail = state.rows.at(-1).nextSibling;
        animateOrder(parent,()=>next.forEach(item=>parent.insertBefore(item,tail)));
        clearHabitSelection();
        persistRenderedHabitOrder(next,onReordered);
    };
    const updateSwipe = dx => previewSwipe(state,row,surface,reveal,dx,'habit');
    const animateSwipeDelete = async dx => {
        await swipeExit(row,surface,dx);
        await deleteHabitFromDate(habit, dateKey, onDeleted);
    };
    const onPointerMove = event => {
        if(!state || state.id !== event.pointerId) return;
        const deltaX = event.clientX - state.startX;
        const deltaY = event.clientY - state.startY;
        const verticalIntent = Math.abs(deltaY) > Math.abs(deltaX);
        if(!row.isConnected){ cancel(); return; }
        if(!state.dragging && row.classList.contains('is-habit-selected') && Math.abs(deltaY) >= 6) startDrag();
        if(state.dragging){
            event.preventDefault();
            if(Math.abs(deltaY) < 6 && !state.marker) return;
            state.group.forEach(item=>item.classList.add('is-dragging'));
            state.marker?.classList.remove('task-drop-before','task-drop-after');
            const after = state.others.find(item=>{
                const rect = item.getBoundingClientRect();
                return event.clientY < rect.top + rect.height/2;
            });
            state.marker = after || state.others.at(-1);
            state.before = !!after;
            state.marker?.classList.add(after ? 'task-drop-before' : 'task-drop-after');
            return;
        }
        if(state.panCalendar){
            if(Math.hypot(deltaX,deltaY) > 8) clearTimeout(holdTimer);
            const action = enableSwipe && !habitSelection ? swipeAction(deltaX > 0 ? 'right' : 'left','habit') : 'none';
            if(calendarKeepsPan(state,deltaX,deltaY,action)) return;
        }
        const moved = Math.hypot(deltaX,deltaY) > (state.pointerType === 'mouse' ? 9 : 18);
        if(moved) clearTimeout(holdTimer);
        if(moved && verticalIntent) return;
        if(enableSwipe && !habitSelection && Math.abs(deltaX) > 8 && Math.abs(deltaX) > Math.abs(deltaY) * 1.15){
            clearTimeout(holdTimer);
            holdTimer = null;
            state.swiping = true;
            suppressClick();
            updateSwipe(deltaX);
            event.preventDefault();
        }
    };
    const onPointerUp = async event => {
        if(!state || state.id !== event.pointerId) return;
        clearTimeout(holdTimer);
        const deltaX = event.clientX - state.startX;
        if(state.dragging){
            finishDrag(true);
            releaseClick();
            clearGesture();
            return;
        }
        if(state.swiping){
            const action = Math.abs(deltaX) >= state.activationThreshold &&
                (!state.panCalendar || Math.abs(deltaX) > Math.abs(event.clientY-state.startY)*1.5) &&
                swipeAction(deltaX > 0 ? 'right' : 'left','habit');
            if(action === 'edit'){
                resetSwipe();
                releaseClick();
                clearGesture();
                await renameHabit(habit,()=>renderVisibleDataAfterFullChange(),dateKey);
                return;
            }
            if(action === 'delete'){
                clearGesture();
                await animateSwipeDelete(deltaX);
                return;
            }
            resetSwipe();
            releaseClick();
            clearGesture();
            return;
        }
        clearGesture();
    };
    const cancel = () => {
        finishDrag(false);
        resetSwipe();
        releaseClick();
        clearGesture();
    };
    activationElement.addEventListener('contextmenu', event=>event.preventDefault());
    activationElement.addEventListener('touchmove',event=>{
        if(state?.dragging && event.cancelable) event.preventDefault();
    },{passive:false});
    activationElement.addEventListener('pointerdown', event => {
        if(!event.isPrimary) return;
        if(event.pointerType === 'mouse' && event.button !== 0) return;
        if(state) cancel();
        const width = Math.max(1, reveal.getBoundingClientRect().width);
        state = {
            id:event.pointerId,
            pointerType:event.pointerType,
            startX:event.clientX,
            startY:event.clientY,
            panCalendar:scrollingCalendarGesture(event,row),
            dragging:false,
            swiping:false,
            action:null,
            thresholdReady:false,
            revealThreshold:Math.min(38, Math.max(24, width * .09)),
            activationThreshold:Math.min(88, Math.max(58, width * .23))
        };
        try { activationElement.setPointerCapture(event.pointerId); } catch(error){}
        window.addEventListener('pointermove', onPointerMove, { capture:true, passive:false });
        window.addEventListener('pointerup', onPointerUp, { capture:true });
        window.addEventListener('pointercancel', cancel, { capture:true });
        detachWindowListeners = () => {
            window.removeEventListener('pointermove', onPointerMove, true);
            window.removeEventListener('pointerup', onPointerUp, true);
            window.removeEventListener('pointercancel', cancel, true);
        };
        if(enableDrag) holdTimer = window.setTimeout(startDrag, holdDelay);
    });
}

function populateHabits(dateKey, container){
    container.replaceChildren();
    const featured = goalUI.featured(dateKey.slice(0,7));
    const actives = activeHabitRows(dateKey,featured);
    if(actives.length===0){
        const empty = document.createElement('div');
        empty.className = 'mobile-habit-empty';
        empty.append(icon('calendar'),t('Aucune habitude planifiée'));
        container.append(empty);
        return;
    }
    actives.forEach(h=>{
        const row=document.createElement('div');
        row.className='mobile-habit-row';
        row.dataset.habitRow='';
        row.dataset.habitName=h.name;
        const main=document.createElement('div');
        main.className='mobile-habit-main';
        const button=makeHabitToggleButton(h, dateKey, null, { isDayView:true, featured:featured.has(h.id) });
        main.appendChild(button);
        row.appendChild(main);
        const removeDeletedRow = () => {
            row.remove();
            markHomeRenderDirty();
            if(!container.querySelector('.mobile-habit-row')) populateHabits(dateKey, container);
        };
        bindHabitPointerGestures({
            row,
            activationElement:button,
            swipeSurface:button,
            revealElement:main,
            habit:h,
            dateKey,
            rowSelector:'.mobile-habit-row',
            enableDrag:true,
            enableSwipe:true,
            onDeleted:removeDeletedRow,
            onReordered:markHomeRenderDirty
        });
        container.appendChild(row);
    });
    const hint=document.createElement('div');
    hint.className='mobile-task-gesture-hint mobile-habit-gesture-hint';
    hint.textContent=gestureHint('habit');
    container.appendChild(hint);
}

function makeMobileTaskRow(task){
    const row = document.createElement('div');
    const shell = document.createElement('div');
    const button = document.createElement('button');
    button.type = 'button';
    row.className = 'mobile-task-row w-full flex flex-col items-center';
    shell.className = 'mobile-task-main';
    button.className = 'mobile-task-button px-4 py-3 rounded-full border transition text-xl font-semibold';
    if(task.kind === 'separator'){
        row.classList.add('task-separator-row');
        shell.classList.add('task-separator-main');
        button.className = 'mobile-task-separator';
    }
    return bindTaskRow(row, task, shell, button);
}

function populateMobileTasks(dateKey, container){
    container.innerHTML = '';
    const tasks = tasksForDate(dateKey);
    if(!tasks.length){
        const empty = document.createElement('div');
        empty.className = 'mobile-task-empty';
        empty.append(icon('list'),t('Aucune tâche prévue.'));
        container.appendChild(empty);
        return;
    }
    container.append(...treeRows(tasks,makeMobileTaskRow,t,'tasks',clearTaskSelection));
    const hint = document.createElement('div');
    hint.className = 'mobile-task-gesture-hint';
    hint.textContent = gestureHint('task');
    container.appendChild(hint);
}

dayAdd.onclick = () => {
    if(!focusedDateKey) return;
    if(isWorkMode(mobileDayMode)) return;
    else if(mobileDayMode === 'habits') addHabitBtn.click();
    else if(['notes','goals'].includes(mobileDayMode)) notesUI.add(dayHabitsList.querySelector('.month-notes').dataset.month);
    else addCompactTask(focusedDateKey);
};

function syncMobileDayMode(){
    dayAdd.title = isWorkMode(mobileDayMode) ? '' : t({notes:'Nouvelle note',habits:'Ajouter une habitude',tasks:'Ajouter une tâche',goals:'Nouvel objectif'}[mobileDayMode]);
    dayAdd.setAttribute('aria-label',dayAdd.title);
    dayPage.dataset.contentMode = mobileDayMode;
    dayMode.setAttribute('aria-label', t('Contenu du jour'));
    dayMode.hidden = wheelModes().length === 1;
    dayMode.renderMode(mobileDayMode);
}

function syncModeToggleVisual(toggle, mode){
    if(toggle?.renderMode) return toggle.renderMode(mode);
    if(!toggle) return;
    const options = [...toggle.querySelectorAll('.mobile-mode-option:not([hidden])')];
    const index = options.findIndex(option => option.dataset.mode === mode);
    if(index < 0) return;
    toggle.dataset.selectedMode = mode;
    toggle.style.setProperty('--mode-count', options.length);
    toggle.style.setProperty('--mode-position', index);
    options.forEach((option, position) => option.setAttribute('aria-pressed', String(position === index)));
}

// The column only has room for icons: the name of a choice shows beside it for a moment.
const choiceName = document.createElement('output');
choiceName.id = 'choiceName';
choiceName.setAttribute('aria-hidden','true');
document.body.append(choiceName);
function nameChoice(option){
    for(const animation of choiceName.getAnimations()) animation.cancel();
    const text = option.dataset.rest ?? (option.title || option.getAttribute('aria-label') || option.textContent);
    if(!text) return;
    const box = option.getBoundingClientRect(), left = box.left > innerWidth/2;
    choiceName.textContent = text;
    choiceName.style.top = box.top+box.height/2+'px';
    choiceName.style.right = left ? innerWidth-box.left+12+'px' : 'auto';
    choiceName.style.left = left ? 'auto' : box.right+12+'px';
    const shift = reduced.matches ? 'none' : 'translateX('+(left ? 8 : -8)+'px)';
    choiceName.animate([{opacity:0,transform:shift},{opacity:1,transform:'none',offset:.1},{opacity:1,transform:'none',offset:.82},{opacity:0,transform:'none'}],1300);
}

function bindModeToggleSwipe(toggle, onModeChange, vertical = ()=>false){
    if(!toggle) return;
    const buttons = [...toggle.querySelectorAll('.mobile-mode-option')];
    const options = () => buttons.filter(option=>!option.hidden);
    let pointer = null, suppressClick = false;
    const selected = () => options().findIndex(option => option.dataset.mode === toggle.dataset.selectedMode);
    const direction = () => document.documentElement.dir === 'rtl' ? -1 : 1;
    const commit = index => {
        const option = options()[index], from = selected();
        if(!option) return;
        if(vertical()) nameChoice(option);
        const live = getComputedStyle(toggle,'::before').transform;
        if(index !== from) syncModeToggleVisual(toggle, option.dataset.mode);
        slideBar(toggle,from,index,vertical(),live);
        if(index !== from) onModeChange(option.dataset.mode);
    };
    syncModeToggleVisual(toggle, toggle.dataset.selectedMode || options()[0].dataset.mode);
    toggle.addEventListener('keydown', event => {
        if(toggle.closest('.is-presenting')) return;
        const offsets = vertical() ? { ArrowUp:-1, ArrowDown:1 } : { ArrowLeft:-direction(), ArrowRight:direction() };
        if(!Object.hasOwn(offsets,event.key) && !['Home','End'].includes(event.key)) return;
        event.preventDefault();
        const visible = options();
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1
            : Math.min(visible.length - 1, Math.max(0, visible.indexOf(event.target) + offsets[event.key]));
        commit(index);
        visible[index].focus();
    });
    toggle.addEventListener('click', event => {
        if(suppressClick && event.detail){ event.preventDefault(); return; }
        const index = options().indexOf(event.target.closest('.mobile-mode-option'));
        commit(index);
    });
    toggle.addEventListener('pointerdown', event => {
        if(!event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        const start = selected();
        pointer = { id:event.pointerId, x:event.clientX, y:event.clientY, count:options().length, start, position:start, dragging:false };
    });
    const restore = () => {
        pointer = null;
        toggle.classList.remove('is-swipe-tracking');
        syncModeToggleVisual(toggle,toggle.dataset.selectedMode);
    };
    toggle.addEventListener('pointermove', event => {
        if(pointer?.id !== event.pointerId) return;
        const dx = (event.clientX - pointer.x) * direction(), dy = event.clientY - pointer.y;
        const [distance,across,length] = vertical() ? [dy,dx,toggle.clientHeight] : [dx,dy,toggle.clientWidth];
        if(!pointer.dragging && (Math.abs(distance) < 8 || Math.abs(distance) <= Math.abs(across) * 1.15)) return;
        if(!pointer.dragging){
            pointer.dragging = true;
            toggle.setPointerCapture(event.pointerId);
        }
        const segment = Math.max(1,(length - 6.4) / pointer.count);
        pointer.position = Math.max(0,Math.min(pointer.count - 1,pointer.start + distance / segment));
        toggle.classList.add('is-swipe-tracking');
        toggle.style.setProperty('--mode-position',pointer.position);
    });
    toggle.addEventListener('pointerup', event => {
        if(pointer?.id !== event.pointerId) return;
        const index = Math.round(pointer.position);
        suppressClick = pointer.dragging;
        restore();
        if(suppressClick) commit(index);
    });
    toggle.addEventListener('pointercancel', restore);
}

const fontChoice = document.getElementById('fontChoice');
const glassRange = document.getElementById('glassRange');
const glassLevel = document.getElementById('glassLevel');
const compactDay = document.getElementById('compactDay');
const reverseScroll = document.getElementById('reverseScroll');
const tutorial = document.getElementById('tutorial');
const tutorialDescriptions = [
    [compactDay,'compactHelp'],
    [document.getElementById('todayBtn'),'compactHelp'],
    [textInputMultiline,'textInputMultilineHint']
];
function previewGlass(value,preview=false){
    const percent = value+'%';
    if(!preview){
        document.documentElement.style.setProperty('--transparency',value/100);
        document.documentElement.classList.toggle('no-glass',value===0);
    }
    glassRange.style.setProperty('--transparency',value/100);
    glassRange.style.setProperty('--level',percent);
    glassRange.setAttribute('aria-valuetext',percent);
    glassLevel.value = percent;
}
const themeSlider = document.getElementById('themeSlider');
const motionSlider = document.getElementById('motionSlider');
const sizeSlider = document.getElementById('sizeSlider');
const languageSlider = document.getElementById('languageSlider');
const statusSettings = document.getElementById('statusSettings');
const staticTranslations = [];
for(const element of document.querySelectorAll('button, label, summary, h1, h2, h3, p, a, li, strong, span, h4, [aria-label], [placeholder], [data-i18n-label]')){
    const text = element.dataset.i18n || (!element.children.length ? element.textContent.trim() : '');
    if(text && ['en','ar','es'].some(language => translate(text,language) !== text)) staticTranslations.push(() => { element.textContent = t(text); });
    for(const attr of ['aria-label','placeholder','title']){
        const key = (attr === 'aria-label' && element.dataset.i18nLabel) || element.getAttribute(attr);
        if(key && ['en','ar','es'].some(language => translate(key,language) !== key)) staticTranslations.push(() => element.setAttribute(attr,t(key)));
    }
}
let openStatusPalette = null;
function renderStatusSettings(){
    statusSettings.replaceChildren();
    statusSettings.parentElement.parentElement.querySelector('.status-palette')?.remove();
    for(const [key,label,css] of [['success','Réussi','status-success'],['missed','Raté','status-missed']]){
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `status-setting ${css}`;
        button.title = t(label);
        button.setAttribute('aria-label', t(label));
        button.setAttribute('aria-expanded', String(openStatusPalette === key));
        if(openStatusPalette === key) button.setAttribute('aria-controls', 'statusPalette');
        button.onclick = () => {
            openStatusPalette = openStatusPalette === key ? null : key;
            renderStatusSettings();
            statusSettings.querySelector(`.${css}`)?.focus();
        };
        statusSettings.append(button);
    }
    if(!openStatusPalette) return;
    const key = openStatusPalette;
    const palette = document.createElement('div');
    palette.id = 'statusPalette';
    palette.className = 'status-palette frost-surface';
    palette.setAttribute('role','group');
    palette.setAttribute('aria-label',t(key === 'success' ? 'Réussi' : 'Raté'));
    for(const [color,variants] of Object.entries(colorPalettes)){
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'day-color-option';
        option.style.background = variants[preferences.theme][2];
        option.title = t(DAY_COLOR_LABELS[color]);
        option.setAttribute('aria-label', option.title);
        option.setAttribute('aria-pressed',String(color === preferences[key]));
        option.onclick = () => {
            openStatusPalette = null;
            savePreference(key,color);
            const target = statusSettings.querySelector(key === 'success' ? '.status-success' : '.status-missed');
            target.focus({preventScroll:true});
            feedback(target);
        };
        palette.append(option);
    }
    const free = customSwatch(preferences[key],t('Couleur libre'));
    free.classList.add('day-color-option');
    free.setAttribute('aria-pressed',String(isHex(preferences[key])));
    free.onclick = ()=>{
        const before = preferences[key];
        pickColor(free,{value:before,t,
            // The page tries the colour on; it is only saved once the panel closes.
            input:color=>{ preferences[key] = color || before; applyStatusColors(document.documentElement); },
            change:color=>{ savePreference(key,color); renderStatusSettings(); }});
    };
    palette.append(free);
    statusSettings.parentElement.after(palette);
}

function applyPreferences(changed){
    const root = document.documentElement;
    const init = !changed;
    const translate = init || changed === 'language';
    if(init || changed === 'font') root.dataset.font = preferences.font;
    if(init || changed === 'size') root.style.setProperty('--text-size',textSizes[preferences.size]);
    if(init || changed === 'compactDay'){
        root.classList.toggle('compact-date',preferences.compactDay);
        compactDay.checked = preferences.compactDay;
    }
    if(init) reverseScroll.checked = preferences.reverseScroll;
    if(init || changed === 'tutorial'){
        tutorial.checked = preferences.tutorial;
        root.classList.toggle('tutorial-off',!preferences.tutorial);
        for(const [control,id] of tutorialDescriptions){
            if(preferences.tutorial) control.setAttribute('aria-describedby',id);
            else control.removeAttribute('aria-describedby');
        }
    }
    if(init || changed === 'transparency'){
        glassRange.value = preferences.transparency;
        previewGlass(preferences.transparency);
    }
    if(translate){
        root.lang = preferences.language;
        root.dir = preferences.language === 'ar' ? 'rtl' : 'ltr';
        for(const update of staticTranslations) update();
        fontChoice.replaceChildren(...Object.entries(fontNames).map(([id,name])=>new Option(t(name),id)));
        fontChoice.value = preferences.font;
        stylePicker(fontChoice,t('Police'));
        syncModeToggleVisual(languageSlider, preferences.language);
    }
    if(init || ['theme','palette','lightPalette'].includes(changed)){
        root.dataset.theme = preferences.theme;
        root.dataset.palette = preferences.theme === 'dark' ? preferences.palette : preferences.lightPalette;
        document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
    }
    if(translate || changed === 'theme') syncModeToggleVisual(themeSlider, preferences.theme);
    if(init || changed === 'motion') setMotionPreference(preferences.motion);
    if(translate || changed === 'motion') syncModeToggleVisual(motionSlider, preferences.motion);
    if(translate || changed === 'size') syncModeToggleVisual(sizeSlider, preferences.size);
    if(init || ['theme','success','missed'].includes(changed)) applyStatusColors(root);
    if(translate || ['theme','success','missed'].includes(changed)) renderStatusSettings();
    if(translate || ['modes','modeOrder','theme','palette','lightPalette','swipeLeft','swipeRight'].includes(changed)) updateOptions(translate);
    if(init || ['theme','palette','lightPalette','success','missed'].includes(changed)) paintTabIcon(root);
    if(init || ['theme','palette','lightPalette','success','missed','size'].includes(changed)) rememberBootColors(root);
}

// The browser tab wears the current theme: its background, and the logo in the main colour.
function paintTabIcon(root){
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const paint = canvas.getContext('2d');
    if(!paint) return;
    const style = getComputedStyle(root);
    paint.fillStyle = style.getPropertyValue('--bg').trim();
    paint.beginPath();
    paint.roundRect?.(0,0,64,64,15);
    paint.fill();
    paint.translate(8.4,7.5);
    paint.scale(1.75,1.75);
    paint.strokeStyle = 'rgb('+style.getPropertyValue('--accent-rgb')+')';
    paint.lineWidth = 5;
    paint.lineCap = paint.lineJoin = 'round';
    paint.stroke(new Path2D('M3 15.5 10 23 24 5'));
    paint.globalAlpha = .5;
    paint.stroke(new Path2D('M4 6.5 8.5 11'));
    const link = document.querySelector('link[rel=icon]');
    link.removeAttribute('sizes');
    link.href = canvas.toDataURL('image/png');
    // The canvas writes any colour as #rrggbb.
    const hex = name=>{ paint.fillStyle = name; return paint.fillStyle.slice(1); };
    root.dataset.look = hex(style.getPropertyValue('--bg').trim())+'-'+hex('rgb('+style.getPropertyValue('--accent-rgb')+')');
    clearTimeout(appIconTimer);
    appIconTimer = setTimeout(dressApp,1200);
}
// The installed application wears it too: its address changes with the theme, and the
// browser offers the new icon. A colour being chosen settles first.
let appIconTimer;
function dressApp(){
    const at = '/icons/theme/'+document.documentElement.dataset.look;
    for(const [rel,path] of [['manifest',at+'.webmanifest'],['apple-touch-icon',at+'-full-180.png']]){
        const link = document.querySelector('link[rel='+rel+']');
        if(link.getAttribute('href')!==path) link.setAttribute('href',path);
    }
}

// Read by the inline script of index.html, before any module is loaded.
function rememberBootColors(root){
    // The style sheets are here now and follow every change of palette.
    root.style.removeProperty('--boot-bg');
    root.style.removeProperty('--boot-ink');
    const vars = {};
    for(const name of ['--success-bg','--success-ink','--success-edge','--missed-bg','--missed-ink','--missed-edge','--accent-rgb','--text-size']){
        vars[name] = root.style.getPropertyValue(name);
    }
    const boot = JSON.stringify({theme:root.dataset.theme,palette:root.dataset.palette,vars,
        ink:getComputedStyle(root).getPropertyValue('--frost-ink').trim(),
        bg:document.querySelector('meta[name="theme-color"]').content,look:root.dataset.look,icon:document.querySelector('link[rel=icon]').href});
    try { if(localStorage.getItem('hbtrk:boot')!==boot) localStorage.setItem('hbtrk:boot',boot); } catch {}
}

function applyStatusColors(root){
    for(const key of ['success','missed']){
        const colors = statusColors(preferences[key])[preferences.theme];
        ['bg','ink','edge'].forEach((part,index) => root.style.setProperty(`--${key}-${part}`,colors[index]));
    }
    const edge = statusColors(preferences.success)[preferences.theme][2];
    const rgb = edge.slice(1).match(/../g).map(hex => parseInt(hex,16));
    root.style.setProperty('--accent-rgb', rgb.join(','));
}

const modeChecks = [...document.querySelectorAll('.mode-choices input')];
const orderControls = modeOrderControls(modeChecks,preferences,t,savePreference);
function centerToday(){
    if(dayPage.classList.contains('hidden')) return goHome();
    if(mobileDayMode==='schedule') return workUI.centerToday();
    if(dayPage.hasAttribute('data-permanent')){
        window.scrollTo({top:0,behavior:calendarScrollBehavior()});
        return;
    }
    document.getElementById('todayBtn').onclick?.();
}

function slideModeContent(step,vertical){
    if(!dayPage.classList.contains('hidden')) return slidePage(dayHabitsList,dayTitle,step,vertical);
    enter(homePage.querySelector('.month-task-card.is-expanded'),Math.sign(step),vertical);
}
// On a computer there is room for the yearly goals. A phone shows them while they are open.
const wheelModes = ()=>!phoneViewport.matches || (mobileDayMode === 'goals' && !dayPage.classList.contains('hidden')) ? [...preferences.modes,'goals'] : preferences.modes;
bindWheel(dayMode,mode=>{
    if(mode === 'goals') return openYearGoals(String(new Date().getFullYear()));
    if(!dayPage.classList.contains('hidden')) return setMobileDayMode(mode);
    const [year,month] = (expandedMonthKey || lastMonthKey || currentYear+'-'+currentMonth).split('-').map(Number);
    if(mode===expandedMonthMode && expandedMonthKey) return goHome();
    setExpandedMonthMode(mode,year,month);
},{modes:wheelModes,t,phone:isSmall,bindDial,centerToday,slideContent:slideModeContent});
const paletteButtons = Object.values(palettes).flatMap(Object.entries).map(([id,name])=>{
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.palette = id;
    button.dataset.name = name;
    return button;
});
document.querySelector('.palette-grid').append(...paletteButtons);
const swipeSettings = ['swipeLeft','swipeRight'].map(id=>document.getElementById(id));

function updateOptions(translate = false){
    orderControls();
    const modes = preferences.modes;
    for(const input of modeChecks){
        input.checked = modes.includes(input.value);
        input.disabled = input.checked && modes.length === 1;
    }
    for(const button of paletteButtons){
        button.hidden = darkPalettes.includes(button.dataset.palette) !== (preferences.theme === 'dark');
        button.textContent = t(button.dataset.name);
        button.setAttribute('aria-pressed',String(button.dataset.palette === document.documentElement.dataset.palette));
    }
    if(translate) for(const select of swipeSettings){
        select.replaceChildren(...Object.entries(gestureLabels).map(([action,label])=>new Option(t(label),action)));
        select.value = preferences[select.id];
        stylePicker(select,t(select.id === 'swipeLeft' ? 'Vers la gauche' : 'Vers la droite'));
    }
    document.getElementById('gestureHelp').hidden = !swipeSettings.some(select=>select.value === 'flag');
    document.getElementById('menuPlans').hidden = !modes.includes('schedule');
    document.querySelector('.prayer-links').hidden = !modes.includes('schedule');
    document.getElementById('menuJobs').hidden = !modes.includes('badging');
    for(const id of ['menuGoals','addHabitBtn']){
        document.getElementById(id).hidden = !modes.includes('habits');
    }
    dayMode.hidden = wheelModes().length === 1;
    dayMode.renderMode(visibleMode(dayPage.classList.contains('hidden') ? expandedMonthMode : mobileDayMode));
}

for(const input of modeChecks) input.onchange = () => {
    const modes = preferences.modeOrder.filter(mode=>modeChecks.some(item=>item.checked && item.value===mode));
    setVisibleModes(modes);
};
function setVisibleModes(modes){
    if(!modes.length) return updateOptions();
    savePreference('modes',modes);
    const nextDay = visibleMode(mobileDayMode);
    const nextMonth = visibleMode(expandedMonthMode);
    if(!dayPage.classList.contains('hidden') && nextDay !== mobileDayMode) setMobileDayMode(nextDay);
    if(!homePage.classList.contains('hidden') && nextMonth !== expandedMonthMode && expandedMonthKey){
        const [year, month] = expandedMonthKey.split('-').map(Number);
        setExpandedMonthMode(nextMonth,year,month);
    }
    mobileDayMode = nextDay;
    expandedMonthMode = nextMonth;
    syncHomeModeControl();
}
const replayWelcome = document.getElementById('replayWelcome');
replayWelcome.prepend(icon('tip'));
replayWelcome.onclick = ()=>{
    closeNavPanel();
    showWelcome({preferences,t,apply:setVisibleModes,replay:true});
};
function startPrompts(){
    const user=currentUser?.uid;
    launched.then(()=>{
        if(initialSynced && currentUser?.uid===user && !document.querySelector('dialog[open]')) showOpeningPrompt();
        warnStorage();
    });
}
// Said once a month from 70 %, long before an edit has to be refused.
function warnStorage(){
    const {size,limit}=storageBreakdown(data), month=formatDateKey(new Date()).slice(0,7);
    if(size < .7*limit) return;
    try {
        if(localStorage.getItem('hbtrk:storage-warning') === month) return;
        localStorage.setItem('hbtrk:storage-warning',month);
    } catch { /* A repeated reminder is harmless. */ }
    showToast(t('Stockage rempli à {n} %. Archive tes anciennes tâches depuis Options → Données.').replace('{n}',Math.round(100*size/limit)));
}
function showOpeningPrompt(){
    if(!welcomePending) return goalUI.maybePrompt();
    welcomePending=false;
    showWelcome({preferences,t,apply:setVisibleModes});
}
for(const button of paletteButtons) button.onclick = () => {
    savePreference(preferences.theme === 'dark' ? 'palette' : 'lightPalette',button.dataset.palette);
    feedback(button);
};
for(const select of swipeSettings) select.onchange = () => {
    savePreference(select.id,select.value);
    for(const hint of document.querySelectorAll('.mobile-task-gesture-hint')){
        hint.textContent = gestureHint(hint.classList.contains('mobile-habit-gesture-hint') ? 'habit' : 'task');
    }
};

function swipeAction(side,kind){
    return gestureAction(preferences,side,kind);
}
function gestureHint(kind){
    const labels = [t('Maintenir pour sélectionner')];
    if(document.documentElement.classList.contains('desktop-layout')) labels.push(t('Maj + clic : tout l’intervalle'));
    for(const side of ['left','right']){
        const action = swipeAction(side,kind);
        if(action !== 'none') labels.push((side === 'left' ? '← ' : '→ ')+t(gestureLabels[action]));
    }
    // A line never starts with the dot.
    return labels.join('\u00a0· ');
}

function savePreference(key,value){
    preferences[key] = value;
    if(key === 'modeOrder'){
        preferences.orderChosen = true;
        preferences.modes = value.filter(mode=>preferences.modes.includes(mode));
    }
    try { window.localStorage.setItem(preferenceKey,JSON.stringify(preferences)); } catch {}
    applyPreferences(key);
    if(key !== 'language') return;
    if(!optionsPane.hidden) workUI.renderJobOrder();
    clearTaskSelection();
    clearHabitSelection();
    notesUI.clear();
    syncViewButton();
    calendarDateLabel = new Intl.DateTimeFormat(locale(), { weekday:'long', day:'numeric', month:'long', year:'numeric' });
    shortMonths = localizedMonths('short');
    longMonths = localizedMonths('long');
    shortWeekdays = localizedWeekdays('short');
    narrowWeekdays = localizedWeekdays('narrow');
    if(localPreviewMode) menuLogout.querySelector('span').textContent = t('Aperçu local');
    if(menuCalendar) menuCalendar.querySelector('span').textContent = t(dayPage.classList.contains('hidden') ? 'Vue Jour' : 'Calendrier');
    if(syncStatus.dataset.state) setSyncStatus(syncStatus.dataset.state);
    if(!initialSynced) return;
    if(!dayPage.classList.contains('hidden') && focusedDateKey){
        markHomeRenderDirty();
        showDayPage(focusedDateKey);
    } else if(expandedMonthKey){
        const [year,month] = expandedMonthKey.split('-').map(Number);
        renderYears();
        mountYearCalendar(document.getElementById(`year-${year}`));
        placeExpandedMonth(year,month,expandedMonthFocusDateKey);
    } else goHome();
    refreshOpenSummaries();
}

applyPreferences();
bindModeToggleSwipe(themeSlider, mode => savePreference('theme',mode));
bindModeToggleSwipe(motionSlider, mode => savePreference('motion',mode));
bindModeToggleSwipe(sizeSlider, mode => savePreference('size',mode));
bindModeToggleSwipe(languageSlider, mode => savePreference('language',mode));
fontChoice.onchange = () => savePreference('font',fontChoice.value);
reverseScroll.onchange = () => savePreference('reverseScroll',reverseScroll.checked);
tutorial.onchange = () => savePreference('tutorial',tutorial.checked);
compactDay.onchange = () => {
    savePreference('compactDay',compactDay.checked);
    syncDayNavigationState();
};
glassRange.oninput = () => previewGlass(glassRange.valueAsNumber,true);
glassRange.onchange = () => savePreference('transparency',glassRange.valueAsNumber);

function setMobileDayMode(mode){
    clearTaskSelection();
    // Only habits and tasks go back to the calendar they were opened from.
    const goalsOpen = leaveYearGoals();
    const fromCalendar = !!history.state?.returnToCalendar && (goalsOpen || isPageMode(mobileDayMode));
    if(fromCalendar && !isPageMode(mode)) return returnToCalendar(mode);
    preferredNoteDay = mode === 'notes' && focusedDateKey ? parseDateKey(focusedDateKey).getDate() : null;
    mobileDayMode = mode;
    closeDayColorPicker();
    if(focusedDateKey){
        showDayPage(focusedDateKey,true,false,fromCalendar);
        if(!dayMode.classList.contains('is-scrubbing')) feedback(dayAdd);
    }
}

bindModeToggleSwipe(noteScope,scope=>{
    const place = name=>[...noteScope.children].findIndex(item=>item.dataset.mode===name);
    const direction = place(scope)-place(preferences.noteScope);
    notesUI.clear();
    setNoteScope(scope);
    showDayPage(focusedDateKey,true,false,!!history.state?.returnToCalendar);
    slidePage(dayHabitsList,dayTitle,direction,phoneViewport.matches);
},()=>phoneViewport.matches);

function applyMobileDayAppearance(dateKey){
    if(!dayPage || dayPage.dataset.permanent !== undefined) return;
    const color = dayColorFor(dateKey);
    paintDayColor(dayPage,color);
    dayPage.classList.toggle('is-past-day', isPastDateKey(dateKey));
    if(dayPage.dataset.contentMode==='badging') delete dayPage.dataset.dayColor;
    if(mobileDayColor){
        paintDayColor(mobileDayColor,color);
        mobileDayColor.title = `${t('Changer la couleur')} · ${parseDateKey(dateKey).toLocaleDateString(locale())}`;
        mobileDayColor.setAttribute('aria-label', mobileDayColor.title);
    }
}

if(mobileDayColor){
    bindDayColorPicker(mobileDayColor, () => focusedDateKey, () => {
        if(focusedDateKey) applyMobileDayAppearance(focusedDateKey);
    });
}

function navigateDay(step,replace=false,dial=null){
    if(!focusedDateKey || dayPage.classList.contains('hidden') || (dayPage.hasAttribute('data-permanent') && mobileDayMode !== 'schedule')) return;
    const next = parseDateKey(focusedDateKey);
    const yearly = mobileDayMode === 'goals';
    const monthly = yearly || ['notes','badging'].includes(mobileDayMode);
    if(monthly){
        const day = preferredNoteDay ?? next.getDate();
        next.setMonth(next.getMonth()+step*(yearly ? 12 : 1),1);
        next.setDate(Math.min(new Date(next.getFullYear(),next.getMonth()+1,0).getDate(),day));
    } else next.setDate(next.getDate()+step*(dialUnit()==='week' ? 7 : 1));
    const key = formatDateKey(next);
    if(!isValidDateKey(key)) return;
    if(mobileDayMode === 'schedule') return workUI.goTo(key);
    showDayPage(key,replace);
    if(!monthly) return; // Day changes also include Today and browser navigation.
    if(dial){
        pullDay(dayHabitsList,dayTitle,dial.dragged && !dial.vertical ? -step : step,dial);
    } else slidePage(dayHabitsList,dayTitle,step);
}

const dialUnit = ()=>mobileDayMode==='goals' ? 'year' : ['notes','badging'].includes(mobileDayMode) ? 'month' : mobileDayMode==='schedule' && scheduleWeek ? 'week' : 'day';
function bindDateDial(button){
    // The slim strip is the mode wheel's twin: its drum always holds the label,
    // so touching it changes neither the type size nor the ticks around it.
    const {viewport,drum,preview} = createDrum();
    const text = button.querySelector('span');
    let lastDate, timer, stampKey;
    function labels(key){
        const unit = dialUnit();
        const compact=preferences.compactDay;
        const narrow=button.clientWidth<66;
        const id=[key,unit,compact,narrow,locale()].join('/');
        if(stampKey===id) return;
        stampKey=id;
        const format=unit==='year' ? {year:'numeric'} : unit==='month'
            ? (compact ? {month:'long',year:'numeric'} : narrow ? {month:'numeric'} : {month:'short',year:'numeric'})
            : (compact ? {weekday:'short',day:'numeric',month:'short'} : narrow ? {day:'numeric'} : {day:'numeric',month:'short'});
        const formatter=new Intl.DateTimeFormat(locale(),format);
        for(const [i,node] of [...drum.children].entries()){
            const date=parseDateKey(key);
            // Mirror the neighbouring labels with the animation, independently of navigation.
            const offset=1-i;
            if(unit==='year') date.setFullYear(date.getFullYear()+offset,0,1);
            else if(unit==='month') date.setMonth(date.getMonth()+offset,1);
            else date.setDate(date.getDate()+offset*(unit==='week' ? 7 : 1));
            node.textContent=formatter.format(date);
        }
    }
    function roll(offset,finish,vertical){
        clearTimeout(timer);
        if(!focusedDateKey) return;
        labels(focusedDateKey);
        if(preferences.compactDay) return preview(-offset,finish,vertical);
        button.classList.add('rolling');
        preview(-offset,finish,vertical);
        if(finish) timer=setTimeout(()=>button.classList.remove('rolling'),450);
    }
    button.syncDrum=(key,stamp)=>{
        const old=lastDate;
        lastDate=key;
        if(!preferences.compactDay){
            if(viewport.parentElement!==button) button.append(viewport);
            text.textContent=stamp;
            return;
        }
        if(viewport.parentElement!==text) text.replaceChildren(viewport);
        labels(key);
        if(!old || key===old || button.parentElement.classList.contains('is-scrubbing')) return;
        const size={year:4,month:7}[dialUnit()] || 10;
        if(key.slice(0,size)!==old.slice(0,size)){
            roll(key>old?-1:1,false,true);
            roll(0,true,true);
        }
    };
    bindDial(button,null,roll);
}

function bindDial(button,modeStep=null,preview=null){
    let press, blockClick = false, wheel = 0, reset, lastTick = -Infinity;
    function turn(step,replace,vertical=false){
        if(modeStep) return modeStep(step,vertical);
        const now = performance.now();
        const before=focusedDateKey;
        navigateDay(step,replace,{vertical,dragged:!!press?.active,elapsed:now-lastTick});
        if(!press?.active && before!==focusedDateKey){
            preview(-Math.sign(step),false,vertical);
            preview(0,true,vertical);
        }
        lastTick = now;
    }
    const direction = () => document.documentElement.dir === 'rtl' ? -1 : 1;
    const scrollDirection = () => modeStep || preferences.reverseScroll ? 1 : -1;
    const stepWidth = 32;
    const pill = modeStep ? button : button.parentElement;
    button.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight');
    button.addEventListener('keydown',event=>{
        if(modeStep || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
        event.preventDefault();
        turn((event.key === 'ArrowRight' ? 1 : -1)*direction(),event.repeat);
    });
    button.addEventListener('pointerdown',event=>{
        if(!event.isPrimary || event.button !== 0) return;
        blockClick = false;
        if(modeStep && !isSmall()) return;
        press = {id:event.pointerId,x:event.clientX,y:event.clientY,count:0,active:false,time:event.timeStamp};
        button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointermove',event=>{
        if(press?.id !== event.pointerId) return;
        const horizontal = (event.clientX - press.x)*direction();
        const vertical = press.y - event.clientY;
        if(!press.active){
            if(Math.max(Math.abs(horizontal),Math.abs(vertical)) < 9) return;
            press.vertical = Math.abs(vertical) > Math.abs(horizontal);
            if(press.vertical && !modeStep && !preferences.compactDay) return;
            press.active = blockClick = true;
            pill.classList.add('is-scrubbing');
        }
        const dx = (press.vertical ? vertical : horizontal)*scrollDirection();
        trackDial(press,dx/stepWidth,event.timeStamp);
        const count = Math.round(dx/stepWidth);
        if(count !== press.count && Math.abs(dx-press.count*stepWidth) > stepWidth*.58){
            turn(count-press.count,press.moved === true,press.vertical);
            press.moved = true;
            press.count = count;
        }
        preview?.(dx/stepWidth-press.count,false,press.vertical);
        pill.style.setProperty('--scrub-offset',dx*direction()+'px');
    });
    function finish(event){
        if(press?.id !== event.pointerId) return;
        const active = press.active;
        if(active && event.type==='pointerup'){
            const drift=dialMomentum(press,event.timeStamp);
            const distance=press.position-press.count;
            if(distance*drift>0 && Math.abs(distance+drift)>.58){
                const extra=Math.sign(drift);
                turn(extra,press.moved===true,press.vertical);
                preview?.(distance-extra,false,press.vertical);
            }
        }
        press = null;
        pill.classList.remove('is-scrubbing');
        if(active) preview(0,true);
    }
    for(const name of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(name,finish);
    button.addEventListener('click',event=>{
        if(blockClick && event.detail){
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        blockClick = false;
    },true);
    button.addEventListener('wheel',event=>{
        if((modeStep && !isSmall()) || event.ctrlKey || event.metaKey) return;
        const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
        const delta = horizontal ? event.deltaX*direction() : event.deltaY;
        if(!delta) return;
        if(event.cancelable) event.preventDefault();
        wheel += delta * (event.deltaMode ? 30 : 1);
        clearTimeout(reset);
        reset = setTimeout(()=>{wheel=0;},180);
        if(Math.abs(wheel) < 64) return;
        turn(Math.sign(wheel)*scrollDirection(),true,!horizontal);
        wheel = 0;
    },{passive:false});
}
bindDateDial(document.getElementById('todayBtn'));

// Observe only the current list so history, remote patches and local edits all
// update the same count without scanning the calendar or rebuilding the view.
const dayProgress = document.getElementById('dayProgress');
function syncDayProgress(){
    if(dayPage.classList.contains('hidden')) return;
    const items = mobileDayMode==='notes' ? [] : dayHabitsList.querySelectorAll('button[data-status]');
    dayProgress.hidden = !items.length;
    if(!items.length) return;
    let done = 0;
    for(const button of items) if(button.dataset.status === 'done') done++;
    const label = t({tasks:'Tâches terminées',goals:'Objectifs atteints'}[mobileDayMode] || 'Habitudes réalisées');
    const count = done+' / '+items.length;
    if(dayProgress.title === label+' · '+count) return;
    dayProgress.title = label+' · '+count;
    dayProgress.setAttribute('aria-label',label);
    dayProgress.setAttribute('aria-valuenow',done);
    dayProgress.setAttribute('aria-valuemax',items.length);
    dayProgress.setAttribute('aria-valuetext',count);
    dayProgress.style.setProperty('--day-progress',done/items.length*100+'%');
    dayProgress.querySelector('bdi').textContent = count;
}
new MutationObserver(syncDayProgress).observe(dayHabitsList,{
    subtree:true,childList:true,attributeFilter:['data-status']
});

function nameDayArrows(){
    const names = {year:['Année précédente','Année suivante'],month:['Mois précédent','Mois suivant'],
        week:['Semaine précédente','Semaine suivante'],day:['Jour précédent','Jour suivant']}[dialUnit()];
    ['prevDay','nextDay'].forEach((id,index)=>{
        const button = document.getElementById(id);
        button.setAttribute('aria-label',t(names[index]));
        button.onclick = () => navigateDay(index ? 1 : -1);
    });
}

function showDayPage(dateKey,replaceRoute = false,goToday = false,returnToCalendar = false){
    if(!initialSynced && !localPreviewMode){ showInitialSyncState(); return; }
    document.documentElement.classList.remove('opening');
    mobileDayMode = visibleMode(mobileDayMode);
    notesUI.clear();
    workUI.clearSelection();
    clearHabitSelection();
    if(!isValidDateKey(dateKey)) dateKey = formatDateKey(new Date());
    const fromCalendar = dayPage.classList.contains('hidden');
    const previousDay = fromCalendar ? null : focusedDateKey;
    if(fromCalendar || focusedDateKey !== dateKey) clearTaskSelection();
    homePage.classList.add('hidden'); dayPage.classList.remove('hidden');
    // A mode without dates is a short detour: keep the calendar ready for the way back.
    if(!returnToCalendar && yearsContainer.querySelectorAll('.month-grid').length>3){
        calendarYearObserver?.disconnect();
        yearsContainer.replaceChildren();
        calendarAnchor=null;
        markHomeRenderDirty();
    }
    if(fromCalendar || focusedDateKey !== dateKey || replaceRoute) window.scrollTo({ top:0, behavior:'instant' });
    syncViewButton();
    const notes = mobileDayMode === 'notes';
    const schedule = mobileDayMode==='schedule';
    const goals = mobileDayMode === 'goals';
    const monthly = notes || goals || mobileDayMode==='badging';
    const permanent = schedule || (notes && undatedScope(preferences.noteScope));
    if(!isWorkMode(mobileDayMode)){ workScope.replaceChildren(); workFilter.replaceChildren(); }
    document.getElementById('menuReport').hidden = true;
    dayPage.toggleAttribute('data-permanent',permanent);
    dayTitle.removeAttribute('title');
    if(permanent){
        dayTitle.textContent = schedule ? t('Planning') : notebookLabel(preferences.noteScope);
        dayTitle.removeAttribute('aria-label');
        dayTitleSub.textContent = '';
        dayPage.classList.remove('is-current-day','is-past-day');
        delete dayPage.dataset.dayColor;
    } else {
        const d = parseDateKey(dateKey);
        const parts = calendarDateLabel.formatToParts(d);
        const {weekday,day,month,year} = Object.fromEntries(parts.map(({type,value})=>[type,value]));
        if(notes) preferredNoteDay ??= d.getDate();
        const firstLine = goals ? t('Objectifs') : monthly ? month : weekday+' '+day;
        const secondLine = monthly ? year : (preferences.language === 'es' ? 'de ' : '')+month;
        dayTitle.replaceChildren(firstLine+' ',document.createElement('br'),secondLine);
        dayTitle.setAttribute('aria-label',monthly ? firstLine+' '+year : parts.map(part=>part.value).join(''));
        dayTitleSub.textContent = monthly ? '' : year;
        if(!monthly) markHoliday(dayTitle,dateKey);
        if(goals || mobileDayMode==='badging') delete dayPage.dataset.dayColor;
        else applyMobileDayAppearance(dateKey);
    }
    dayHabitsList.className='w-full max-w-2xl mx-auto mb-4 space-y-3 flex flex-col items-center';
    focusedDateKey=dateKey;
    syncMobileDayMode();
    if(notes || goals) dayHabitsList.replaceChildren(notesUI.panel(permanent ? preferences.noteScope : dateKey.slice(0,goals ? 4 : 7)));
    else if(isWorkMode(mobileDayMode)){
        dayHabitsList.classList.add('work-host');
        const entering = fromCalendar || !dayHabitsList.querySelector('.work-panel.'+mobileDayMode);
        dayHabitsList.replaceChildren(workUI.panel(mobileDayMode,dateKey,entering));
    }
    else if(mobileDayMode === 'tasks') populateMobileTasks(dateKey, dayHabitsList);
    else populateHabits(dateKey, dayHabitsList);
    syncDayNavigationState();
    nameDayArrows();
    syncHomeModeControl();
    const changedDay = !monthly && !schedule && previousDay && previousDay!==dateKey;
    if(changedDay) document.getElementById('viewStatus').textContent = dayTitle.textContent.replace(/\s+/g,' ').trim();
    if(changedDay) pullDay(dayHabitsList,dayTitle,dateKey>previousDay ? 1 : -1,{daily:true});
    if(goToday){
        feedback(document.getElementById('todayBtn'));
        if(!changedDay) slidePage(dayHabitsList,dayTitle,0);
        window.scrollTo({top:0,behavior:calendarScrollBehavior()});
    }
    if(fromCalendar){
        slidePage(dayHabitsList,dayTitle,0,false,true);
        feedback(dayAdd);
    }
    if(isWorkMode(mobileDayMode)){
        returnToCalendar ||= !!history.state?.returnToCalendar;
        updateRouteHash(schedule?'#/schedule':'#/badging/'+dateKey.slice(0,7),replaceRoute,{returnToCalendar,dateKey});
    } else if(goals) updateRouteHash('#/goals/'+dateKey.slice(0,4),replaceRoute,{returnToCalendar:returnToCalendar || !!history.state?.returnToCalendar,dateKey});
    else if(permanent) updateRouteHash('#/notes/'+preferences.noteScope,replaceRoute,{returnToCalendar,dateKey});
    else if(notes) updateRouteHash('#/notes/'+dateKey,replaceRoute,{returnToCalendar:returnToCalendar || !!history.state?.returnToCalendar,dateKey});
    else updateRouteHash('#/day/'+dateKey,replaceRoute);
}

// The calendar changes its column count on rotation. Preserve a visible day
// or month instead of reusing a pixel offset from the old layout.
let calendarAnchor = null;
function rememberCalendarPosition(){
    // A window on top would be read in place of the day behind it.
    if(homePage.classList.contains('hidden') || document.documentElement.classList.contains('has-window')) return;
    const x = window.innerWidth / 2;
    const y = window.innerHeight / 2;
    const center = document.elementFromPoint(x, y);
    const month = center?.closest('.month-task-card');
    if(month?.classList.contains('is-expanded')){
        calendarAnchor = center.closest('.compact-day') || document.elementFromPoint(x + 10, y + 10)?.closest('.compact-day') || month;
    } else {
        calendarAnchor = month || document.elementFromPoint(x + 20, y)?.closest('.month-task-card');
    }
}
document.addEventListener('scrollend', event => {
    if(event.target === document || event.target.classList?.contains('compact-calendar-wrap')) rememberCalendarPosition();
}, { capture:true, passive:true });
if(!('onscrollend' in window)){
    let idle;
    document.addEventListener('scroll', event => {
        clearTimeout(idle);
        if(event.target === document || event.target.classList?.contains('compact-calendar-wrap')) idle = setTimeout(rememberCalendarPosition,160);
    }, { capture:true, passive:true });
}
let turnedWhileCovered = false;
function returnToAnchor(){
    // Behind the show nothing is laid out: the day comes back with the calendar.
    turnedWhileCovered = homePage.classList.contains('is-covered');
    if(!turnedWhileCovered && homePage.contains(calendarAnchor) && !homePage.classList.contains('hidden')) calendarAnchor.scrollIntoView({ block:'center', inline:'center', behavior:'instant' });
}
window.matchMedia('(orientation:landscape)').addEventListener('change', () => {
    // Anything read before the new layout would name another day.
    const anchor = calendarAnchor;
    requestAnimationFrame(() => { calendarAnchor = anchor; returnToAnchor(); });
});

function syncViewButton(){
    placeControls();
    appTitle.title = t(dayPage.classList.contains('hidden') ? 'Ouvrir la vue Jour' : 'Revenir au calendrier');
    appTitle.setAttribute('aria-label', 'HBTRK · ' + appTitle.title);
}

syncViewButton();
appTitle.onclick = menuCalendar.onclick;
appTitle.addEventListener('click',() => {
    const toDay = !dayPage.classList.contains('hidden');
    // Mobile browsers often drop :active on a quick tap, especially during layout changes.
    move(appTitle.querySelector('.brand-wordmark'),[
        {transform:'scale(.89)',opacity:.68},
        {transform:'scale(1.035)',opacity:1,offset:.55},
        {transform:'scale(1)',opacity:1}
    ],310);
    move(appTitle.querySelector('.brand-mark'),[
        {transform:'rotate('+(toDay ? -24 : 24)+'deg) scale(.65)'},
        {transform:'none'}
    ],340);
});

function refreshOpenSummaries(){
    yearGoalsUI.refresh();
    if(!monthModal.classList.contains('hidden') && monthModal.dataset.year){
        const scrollTop = monthSummary.scrollTop;
        openMonthModal(Number(monthModal.dataset.year), Number(monthModal.dataset.month), { focus:false });
        monthSummary.scrollTop = scrollTop;
    }
    if(!yearModal.classList.contains('hidden') && yearModal.dataset.year){
        const scrollTop = yearSummary.scrollTop;
        openYearModal(Number(yearModal.dataset.year), { focus:false });
        yearSummary.scrollTop = scrollTop;
    }
}

function recapNode(tag, text, className = ''){
    const element = document.createElement(tag);
    element.className = className;
    if(text !== undefined) element.textContent = text;
    return element;
}

function recapStats(period,today = formatDateKey(new Date())){
    const stats = buildRecap({period,today,habits:data.habits,
        goals:goalUI.overview(),yearGoals:data.yearGoals,isActive:isHabitActiveOn,isDone:isHabitDone});
    if(stats.yearGoals) stats.yearGoalsTitle = t('Objectifs')+' '+period.slice(0,4);
    return stats;
}
function refreshYearStats(config){
    const {year,month} = config.root.dataset;
    const annual = config===yearConfig;
    const stats = recapStats(annual ? year : formatDateKey(new Date(year,month,1)).slice(0,7));
    if(!stats.yearGoals) return;
    config.presentation?.update(stats,data.monthlyNotes || {});
}

let recapTicket=0;
async function displayRecap(period, config, focus){
    const ticket=++recapTicket,owner=currentUser?.uid;
    let modules;
    try{ modules=await loadRecap(); }
    catch{ showToast(t('Impossible de charger le bilan.'),'error'); return; }
    if(ticket!==recapTicket || owner!==currentUser?.uid) return;
    const [{renderRecap},{createPresentation}]=modules;
    config.prepare(createPresentation,year=>{
        // December also shows its year: same report, drawn aside.
        const stats = recapStats(year), source = document.createElement('div');
        renderRecap(source,stats,{t,locale:locale(),record:()=>null});
        return {stats,source};
    });
    const today = formatDateKey(new Date());
    const stats = recapStats(period,today);
    const {root,host,title,closeBtn} = config;
    title.textContent = stats.annual ? period : monthNameLong(Number(period.slice(5)) - 1) + ' ' + period.slice(0,4);
    root.dataset.year = period.slice(0,4);
    config.subtitle.replaceChildren(recapNode('span',t(stats.annual ? 'Bilan annuel' : 'Bilan mensuel')));
    if(stats.current){
        const dateFormat = new Intl.DateTimeFormat(locale(),{day:'numeric', month:'short',timeZone:'UTC'});
        config.subtitle.append(recapNode('bdi',dateFormat.format(new Date(stats.start)) + ' – ' + dateFormat.format(new Date(stats.end))));
    }
    if(focus){
        syncModeToggleVisual(config.tabs,'overview');
        setActionLabel(config.prettyBtn,t('Présentation'));
        host.dataset.slide = 'overview';
    }
    if(!stats.annual) root.dataset.month = Number(period.slice(5)) - 1;
    // Only completed months with a check-in can set a non-zero historical record.
    const months = new Set();
    if(!stats.annual){
        for(const key of Object.keys(data.completions)){
            const month = key.slice(0,7);
            if(month <= period && month < today.slice(0,7)) months.add(month);
        }
    }
    const record = habit => {
        let best = 0;
        for(const key of months){
            if(key < (habit.periods?.[0]?.startDate || habit.startDate).slice(0,7) || (habit.deletedAt && key > habit.deletedAt.slice(0,7))) continue;
            best = Math.max(best,monthRateCached(habit,Number(key.slice(0,4)),Number(key.slice(5))-1));
            if(best === 1) break;
        }
        return best ? Math.round(best * 100) : null;
    };
    renderRecap(host, stats, {t,locale:locale(),goalsPanel:goalUI.panel,yearPanel:yearGoalsUI.panel,record,monthlyNotes:data.monthlyNotes,
        answer:(question,text)=>answerPrompt(stats,config,question,text)});
    // The bars grow once the window has opened, not while it does.
    host.style.setProperty('--opening',root.classList.contains('hidden') ? '200ms' : '0ms');
    if(root.classList.contains('hidden')) popupOrigin(root);
    root.classList.remove('hidden');
    root.classList.add('flex');
    config.presentation.update(stats,data.monthlyNotes || {});
    config.syncLabels();
    config.syncSteps();
    if(focus){
        host.querySelector('[data-view=overview]')?.classList.add('play-chart');
        host.scrollTop = 0;
        requestAnimationFrame(() => closeBtn.focus({preventScroll:true}));
    }
}

// The question and its answer become one reflection of the month they are about.
async function answerPrompt(stats,config,question,text){
    if(!initialSynced) return false;
    const month = stats.end.slice(0,7);
    const list = [...(data.monthlyNotes?.[month] || []),{id:makeTaskId(),text:question+'\n'+text,kind:'reflection'}];
    data.monthlyNotes = {...data.monthlyNotes,[month]:list};
    if(!await persistDebounced()) return false;
    refreshNotes(month);
    showToast(t('Réponse ajoutée aux notes du mois.'));
    displayRecap(stats.period,config,false);
    return true;
}

function openMonthModal(year, month, {focus=true} = {}){
    displayRecap(formatDateKey(new Date(year,month,1)).slice(0,7),monthConfig,focus);
}

function openYearModal(year, {focus=true} = {}){
    displayRecap(String(year),yearConfig,focus);
}

function goHome(targetDate,replaceRoute = false){
    if(!initialSynced && !localPreviewMode){ showInitialSyncState(); return; }
    // Without habits nor tasks there is no calendar to show.
    if(!calendarModes().length){
        mobileDayMode = visibleMode(mobileDayMode);
        return showDayPage(targetDate || focusedDateKey || formatDateKey(new Date()),true);
    }
    document.documentElement.classList.remove('opening');
    workUI.clearSelection();
    const today = targetDate ? parseDateKey(targetDate) : new Date();
    const dateKey = formatDateKey(today);
    const year = today.getFullYear(), month = today.getMonth();
    if(homeRenderDirty) renderYears();
    mountYearCalendar(document.getElementById(`year-${year}`));
    const arriving = homePage.classList.contains('hidden');
    if(arriving) calendarShownAt = performance.now();
    homePage.classList.remove('hidden');
    dayPage.classList.add('hidden');
    document.getElementById('menuReport').hidden = true;
    updateRouteHash('#/home', replaceRoute || !window.location.hash);
    // The new month first: the controls then measure the page once, as it will be seen.
    openExpandedMonth(year, month, expandedMonthMode, dateKey);
    syncViewButton();
    if(homeCellsDirty){
        homeCellsDirty = false;
        refreshRenderedDayCells(null, { completedOnly:true });
    }
    if(arriving && !homePage.classList.contains('hidden')) enterWeeks(expandedMonthCard(year, month));
}

const modalAddHabit = document.getElementById('modalAddHabit');
const addHabitForm = document.getElementById('addHabitForm');
const confirmAddHabit = document.getElementById('confirmAddHabit');
const habitEditor = bindHabitForm(addHabitForm,{t,locale,isValidDateKey,bindModeToggleSwipe,syncModeToggleVisual});
addHabitBtn.onclick = ()=>{
    if(!initialSynced && !localPreviewMode) return;
    clearHabitSelection();
    const monthStart = expandedMonthKey && formatDateKey(new Date(...expandedMonthKey.split('-').map(Number),1));
    const date = !dayPage.classList.contains('hidden') ? focusedDateKey : expandedMonthFocusDateKey || monthStart;
    habitEditor.reset(date || formatDateKey(new Date()),data.habits.filter(habit=>habit.deletedAt));
    dialogOpeners.set(modalAddHabit,document.activeElement);
    popupOrigin(modalAddHabit);
    modalAddHabit.classList.remove('hidden');
    modalAddHabit.classList.add('flex');
    document.getElementById('habitNameInput').focus({preventScroll:true});
};

let habitSubmitBusy = false;
bindInputEnterSubmit(addHabitForm, confirmAddHabit);

document.getElementById('cancelAddHabit').onclick=()=>{ modalAddHabit.classList.add('hidden'); modalAddHabit.classList.remove('flex'); };
addHabitForm.addEventListener('submit', async (event)=>{
    event.preventDefault();
    if(habitSubmitBusy) return;

    const habitPayload = habitEditor.read();
    if(!habitPayload) return;
    const res = addHabitSmart(habitPayload);
    if(res.action === 'invalid') return habitEditor.report(t('Vérifie le nom et la date de début.'));
    if(res.action === 'duplicate'){
        return habitEditor.report(res.target.deletedAt
            ? t('Reprise possible à partir du')+' '+parseDateKey(res.target.deletedAt).toLocaleDateString(locale())
            : t('Cette habitude est déjà active.'));
    }

    if(document.getElementById('habitGoalInput').checked){
        const month = res.target.startDate.slice(0,7);
        data.monthlyGoals = {...data.monthlyGoals,[month]:goalUI.toggle(month,res.target,true)};
    }
    habitSubmitBusy = true;
    confirmAddHabit.disabled = true;
    try {
        clearHabitCaches(res.target.name);
        modalAddHabit.classList.add('hidden');
        modalAddHabit.classList.remove('flex');
        if (dayPage.classList.contains('hidden')) refreshHomeAfterHabitDefinitionChange();
        else {
            markHomeRenderDirty();
            // The page may have changed behind the window, with the back button for instance.
            if(mobileDayMode === 'habits') animateOrder(dayHabitsList,()=>populateHabits(focusedDateKey, dayHabitsList));
        }
        if(await persistDebounced() && res.action === 'resumed') showToast(t('Habitude reprise, historique conservé.'));
    } finally {
        habitSubmitBusy = false;
        confirmAddHabit.disabled = false;
    }
});


function router(){
    if(!initialSynced && !localPreviewMode){ showInitialSyncState(); return; }
    const hash = window.location.hash || '';
    const [, route, a] = hash.split('/');
    try {
        const resume = JSON.parse(sessionStorage.getItem('hbtrk:resume') || 'null');
        sessionStorage.removeItem('hbtrk:resume');
        if(resume?.hash === hash && preferences.modes.includes(resume.mode)){
            if(route === 'day') mobileDayMode = resume.mode;
            if(route === 'home'){
                expandedMonthMode = calendarMode(resume.mode);
                const [y,m] = (resume.month || '').split('-').map(Number);
                if(y && m >= 0 && m < 12) return goHome(isValidDateKey(resume.date) ? resume.date : formatDateKey(new Date(y,m,1)));
            }
        }
    } catch {}
    const small = isSmall();
    const today = formatDateKey(new Date());

    if(isWorkMode(route) && preferences.modes.includes(route)){
        mobileDayMode = route;
        const key = route==='badging' && isValidDateKey(a+'-01') ? a+'-01' : today;
        showDayPage(key,true,false,!!history.state?.returnToCalendar);
        return;
    }
    if(route === 'goals'){
        openYearGoals(a,true);
        return;
    }
    if(route === 'day' || route === 'notes'){
        if(route === 'notes'){
            if(mobileDayMode !== 'notes') preferredNoteDay = null;
            mobileDayMode = 'notes';
            setNoteScope(undatedScope(a) ? a : 'monthly');
        } else if(['notes','goals'].includes(mobileDayMode) || isWorkMode(mobileDayMode)) mobileDayMode = 'tasks';
        const dateKey = route === 'notes' && undatedScope(a) ? history.state?.dateKey : a;
        showDayPage(isValidDateKey(dateKey) ? dateKey : today,true);
        return;
    }

    if (small && route !== 'home') {
    history.replaceState(null, '', `#/day/${today}`);
    showDayPage(today);
    return;
    }

    goHome(route==='home' ? expandedMonthFocusDateKey : null);
}

window.addEventListener('popstate', router);

// Pressing beside a form saves what was typed; going back saves nothing, like Escape.
function bindOverlayClose(overlayEl, closeFn, backFn = closeFn){
    windowClosers.set(overlayEl,backFn);
    let outside = false;
    overlayEl.addEventListener('pointerdown',event=>{ outside = event.target === overlayEl; });
    overlayEl.addEventListener('click',event=>{
        if(outside && event.target === overlayEl) closeFn();
        outside = false;
    });
}
document.getElementById('closeHabit').onclick = () => document.getElementById('cancelAddHabit').click();
bindOverlayClose(modalAddHabit,()=>{
    if(document.getElementById('habitNameInput').value.trim()) addHabitForm.requestSubmit(confirmAddHabit);
    else document.getElementById('cancelAddHabit').click();
},()=>document.getElementById('cancelAddHabit').click());
bindOverlayClose(modalInstall, ()=>{ modalInstall.classList.add('hidden'); modalInstall.classList.remove('flex'); });

let app, db, docRef, unsubSnap, auth, currentUser;
let snapshotRetryTimer = null;
let snapshotRetryAttempt = 0;
let snapshotGeneration = 0;

const authModal   = document.getElementById('authModal');
const authForm    = document.getElementById('authForm');
const authEmail   = document.getElementById('authEmail');
const authPass    = document.getElementById('authPassword');
const authErrorEl = document.getElementById('authError');
const authSubmit  = document.getElementById('authSubmit');
const authCreate  = document.getElementById('authCreate');
const forgotPassword = document.getElementById('forgotPassword');
bindInputEnterSubmit(authForm, authSubmit);

const showAuthModal = () => {
    popupOrigin(authModal);
    authModal.classList.remove('hidden');
    authModal.classList.add('flex');
    requestAnimationFrame(() => (authEmail.value ? authPass : authEmail).focus());
};
const hideAuthModal = () => { authModal.classList.add('hidden'); authModal.classList.remove('flex'); };
function setActionLabel(button,label){
    button.querySelector('span').textContent = label;
    button.title = label;
    button.setAttribute('aria-label',label);
}
function exportLabel(host){
    return t(host.closest('.is-presenting') ? 'PNG de cette page' : 'Télécharger PNG');
}

function bindRecap(root,host,title,prefix){
    const prettyBtn = document.getElementById(prefix + 'PrettyBtn');
    const downloadBtn = document.getElementById(prefix + 'DownloadBtn');
    const closeBtn = root.querySelector('.close-button');
    const tabs = root.querySelector('.recap-tabs');
    const subtitle = recapNode('p', '', 'recap-subtitle');
    const heading = recapNode('div', undefined, 'recap-title-group');
    title.replaceWith(heading);
    const names = recapNode('div');
    names.append(title,subtitle);
    const steps = [-1,1].map(step=>{
        const button = recapNode('button',undefined,'note-action');
        button.type = 'button';
        button.append(icon('next'));
        button.onclick = ()=>displayRecap(shiftPeriod(step),config,false);
        return button;
    });
    heading.append(steps[0],names,steps[1]);
    function shiftPeriod(step){
        const {year,month} = root.dataset;
        return prefix === 'year' ? String(Number(year)+step) : formatDateKey(new Date(Number(year),Number(month)+step,1)).slice(0,7);
    }
    // Reports read the past: nothing to open beyond the current period.
    function syncSteps(){
        const today = formatDateKey(new Date());
        steps.forEach((button,index)=>{
            const label = t(index ? 'Période suivante' : 'Période précédente');
            button.title = label;
            button.setAttribute('aria-label',label);
            const target = shiftPeriod(index ? 1 : -1);
            button.disabled = target > today.slice(0,target.length);
        });
    }
    prettyBtn.prepend(icon('screen'));
    downloadBtn.prepend(icon('download'));
    const symbols = { overview:'chart',regularity:'rhythm',details:'list',notes:'notes' };
    for(const button of tabs.children) button.prepend(icon(symbols[button.dataset.mode]));
    let presentation, annualReport;
    function prepare(createPresentation,report){
        annualReport = report;
        presentation ??= createPresentation({root,host,tabs,t,locale,mark,exit:()=>present(false)});
    }
    // The tab of the page on screen; a cover belongs to none.
    function mark(mode){
        tabs.classList.toggle('is-idle',!mode);
        if(mode) return syncModeToggleVisual(tabs,mode);
        tabs.dataset.selectedMode = '';
        for(const tab of tabs.children) tab.setAttribute('aria-pressed','false');
    }
    function syncLabels(){
        const presenting = root.classList.contains('is-presenting');
        setActionLabel(prettyBtn,t(presenting ? 'Vue normale' : host.dataset.slide==='notes' ? 'Présenter les notes':'Présentation'));
        if(!downloadBtn.disabled) setActionLabel(downloadBtn,exportLabel(host));
    }
    function select(mode){
        if(root.classList.contains('is-presenting')) return presentation.jump(mode);
        const previous = host.dataset.slide;
        host.dataset.slide = mode;
        if(tabs.dataset.selectedMode!==mode) syncModeToggleVisual(tabs,mode);
        syncLabels();
        host.scrollTop = 0;
        const panel = Array.from(host.children).find(child => child.getClientRects().length);
        if(panel){
            host.style.setProperty('--opening','0ms');
            panel.classList.add('play-chart');
            enter(panel,Math.sign(Object.keys(symbols).indexOf(mode)-Object.keys(symbols).indexOf(previous)));
        }
    }
    bindModeToggleSwipe(tabs,select);
    host.addEventListener('click',event=>{
        if(!event.target.closest('.goal-more')) return;
        const details = tabs.querySelector('[data-mode=details]');
        details.click();
        details.focus({preventScroll:true});
    });
    // On a phone the show hides the calendar entirely: it is spared the style work of each window.
    function cover(active){
        homePage.classList.toggle('is-covered',active && phoneViewport.matches);
        if(!active && turnedWhileCovered) returnToAnchor();
    }
    function present(active,deck){
        cover(active);
        root.classList.toggle('is-presenting',active);
        prettyBtn.setAttribute('aria-pressed',String(active));
        if(!active) presentation?.stop();
        syncLabels();
        if(active){
            presentation.show(deck);
            return presentation.start();
        }
        mark(host.dataset.slide);
        if(root.classList.contains('hidden')) return;
        select(host.dataset.slide);
        prettyBtn.focus({preventScroll:true});
    }
    prettyBtn.onclick = () => {
        if(root.classList.contains('is-presenting')) return present(false);
        const history = ()=>data.episodes || {}, yearGoals = ()=>data.yearGoals;
        if(host.dataset.slide==='notes') return present(true,{notesOnly:true});
        const owner = currentUser?.uid, {year} = root.dataset;
        presentation.prepare({
            goalUI, cover, albums:openAlbums(owner || 'local'), read:history, yearGoals, annual:()=>annualReport(year),
            save(month,values,previous){
                if(!initialSynced || owner!==currentUser?.uid || !equal(data.episodes?.[month] || {},previous)) return false;
                const episodes = {...data.episodes};
                if(Object.keys(values).length) episodes[month]=values;
                else delete episodes[month];
                data.episodes=episodes;
                return persistDebounced();
            }
        },deck=>present(true,deck));
    };
    closeBtn.onclick = () => {
        root.classList.add('hidden');
        root.classList.remove('flex');
        present(false);
    };
    bindOverlayClose(root,() => root.classList.contains('is-presenting') ? present(false) : closeBtn.click());
    downloadBtn.onclick = () => {
        const page = host.querySelector('.stage-sheet');
        const suffix = page ? '-'+page.querySelector('.stage-number').textContent.split(' / ')[0] : '';
        return downloadSummaryPng({host,downloadBtn,page,filename:'HBTRK-'+title.textContent.trim()+suffix+'.png'});
    };
    const config = {root,host,title,subtitle,closeBtn,tabs,prettyBtn,downloadBtn,prepare,get presentation(){return presentation;},syncLabels,syncSteps};
    return config;
}
const monthConfig = bindRecap(monthModal,monthSummary,monthModalTitle,'month');
const yearConfig = bindRecap(yearModal,yearSummary,yearModalTitle,'year');

function canvasToDownload(canvas, filename){
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
            if(!blob){ reject(new Error('Image vide')); return; }
            saveFile(blob,filename).then(resolve,reject);
        }, 'image/png');
    });
}

let imageExportLibrary;
function loadImageExportLibrary(){
    if(typeof window.html2canvas === 'function') return Promise.resolve(window.html2canvas);
    imageExportLibrary ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL('./dist/html2canvas-pro.min.js?v=20260803-1', import.meta.url);
        const failed = () => {
            script.remove();
            reject(new Error('Le module PNG est indisponible.'));
        };
        script.addEventListener('load', () => {
            if(typeof window.html2canvas === 'function') resolve(window.html2canvas);
            else failed();
        }, { once:true });
        script.addEventListener('error', failed, { once:true });
        document.head.appendChild(script);
    }).catch(error => {
        imageExportLibrary = null;
        throw error;
    });
    return imageExportLibrary;
}

async function downloadSummaryPng({host,downloadBtn,filename,page}){
    if(page) host.focus({preventScroll:true});
    downloadBtn.disabled = true;
    setActionLabel(downloadBtn,t('Création…'));
    downloadBtn.dataset.exportState = 'loading';
    const exportRoot = (page || host).cloneNode(true);
    try {
        const renderImage = await loadImageExportLibrary();
        exportRoot.classList.add('exporting');
        exportRoot.style.removeProperty('transform');
        exportRoot.removeAttribute('id');
        exportRoot.removeAttribute('aria-labelledby');
        exportRoot.setAttribute('aria-hidden','true');
        exportRoot.inert = true;
        exportRoot.querySelectorAll('.no-export').forEach(element => element.remove());
        document.body.appendChild(exportRoot);
        await document.fonts.ready;
        const width = page ? exportRoot.offsetWidth : 1280;
        const height = page ? exportRoot.offsetHeight : exportRoot.scrollHeight;
        const canvas = await renderImage(exportRoot, {
            backgroundColor:getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
            scale:Math.min(1.5,16000 / height),
            ignoreElements:node=>node===homePage,
            logging:false,width,height,windowWidth:width,windowHeight:height
        });
        await canvasToDownload(canvas, filename);
        downloadBtn.dataset.exportState = 'success';
        showToast(t('PNG téléchargé avec succès.'));
    } catch(error){
        console.error('export png error', error);
        downloadBtn.dataset.exportState = 'error';
        showToast(t('Impossible de générer l’image pour le moment.'), 'error');
    } finally {
        exportRoot?.remove();
        downloadBtn.disabled = false;
        setActionLabel(downloadBtn,exportLabel(host));
    }
}

const dialogs = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]'));
const dialogOpeners = new WeakMap();
let activeDialog = null;
function dialogControls(dialog){
    return Array.from(dialog.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex]'))
        .filter(control => !control.disabled && control.tabIndex >= 0 && control.getClientRects().length
            && getComputedStyle(control).visibility === 'visible');
}
// The back gesture of the phone closes the window on top, as it does for a <dialog>.
let backWatcher = null;
function watchBack(dialog){
    backWatcher?.destroy();
    backWatcher = null;
    if(!windowClosers.has(dialog) || typeof CloseWatcher !== 'function') return;
    backWatcher = new CloseWatcher();
    backWatcher.onclose = ()=>{
        backWatcher = null;
        windowClosers.get(dialog)();
        // One level only: the menu behind the options, the report behind its presentation.
        setTimeout(()=>{ if(!backWatcher && activeDialog === dialog) watchBack(dialog); });
    };
}
const dialogObserver = new MutationObserver(() => {
    syncWindows();
    const next = dialogs.findLast(dialog => !dialog.classList.contains('hidden') && dialog.getAttribute('aria-hidden') !== 'true');
    if(next === activeDialog) return;
    const previous = activeDialog;
    activeDialog = next || null;
    watchBack(activeDialog);
    const opener = previous && dialogOpeners.get(previous);
    if(opener?.isConnected && (!next || next.contains(opener))
        && (document.activeElement === document.body || previous.contains(document.activeElement))){
        opener.focus({ preventScroll:true });
    }
    if(!next || next.contains(document.activeElement)) return;
    dialogOpeners.set(next, document.activeElement);
    dialogControls(next)[0]?.focus({ preventScroll:true });
});
for(const dialog of dialogs) dialogObserver.observe(dialog, { attributes:true, attributeFilter:['class', 'aria-hidden'] });

document.addEventListener('keydown', event => {
    if(event.target instanceof Element && event.target.closest('dialog[open]')) return;
    if(event.key === 'Tab' && activeDialog){
        const controls = dialogControls(activeDialog);
        const first = controls[0];
        const last = controls.at(-1);
        if(!activeDialog.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)){
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }
        return;
    }
    if(event.key !== 'Escape' || !activeDialog || activeDialog === navPanel) return;
    event.preventDefault();
    windowClosers.get(activeDialog)?.();
});

function monthLabel(key){
    const [year,month] = key.split('-').map(Number);
    return `${monthNameLong(month - 1)} ${year}`;
}
function refreshNotes(month, focusId, action){
    for(const panel of document.querySelectorAll('.month-notes')){
        if(month && panel.dataset.month !== month) continue;
        panel.updateNotes(focusId,action);
    }
}
function readNotes(month,source=data){
    if(month.length === 4) return goalNotes(source.yearGoals,month);
    return (undatedScope(month) ? source[month+'Notes'] : source.monthlyNotes?.[month]) || [];
}
const notesUI = createNotesUI({
    t,label:month=>undatedScope(month) ? notebookLabel(month) : month.length === 4 ? t('Objectifs')+' · '+month : monthLabel(month),
    notify:showToast,bindModeToggleSwipe,previewSwipe,gestureHint,read:readNotes,
    goal:{paint:(list,year)=>yearGoalsUI.paint(list,year),check:checkYearGoal,checkable:(note,rows)=>note.kind !== 'separator' && !rows.some(row=>row.parentId === note.id)},
    write:async (month,list,focusId,action) => {
        if(!initialSynced) return false;
        if(month.length === 4) return writeYearGoals(month,list,focusId,action);
        const change = undatedScope(month) ? {[month+'Notes']:list} : {monthlyNotes:{...data.monthlyNotes}};
        if(change.monthlyNotes){
            if(list.length) change.monthlyNotes[month] = list;
            else delete change.monthlyNotes[month];
        }
        Object.assign(data,change);
        if(!await persistDebounced()) return false;
        refreshNotes(month,focusId,action);
        return true;
    }
});

const shiftLines = ()=>({today:formatDateKey(new Date()),separator:preferences.language === 'fr' ? 'h' : ':'});
// Shifts older than their line in the tasks. Only over data the server has confirmed, and
// outside the undo history: nobody made this change by hand.
let formerShiftsRefused = false;
async function addFormerShifts(){
    if(!initialSynced || formerShiftsRefused || !syncClient?.serverConfirmed) return;
    const work = data.work || {}, marked = markShifts(work);
    if(marked === work) return;
    const former = data.tasks, tasks = writeFormerShifts(former,work,shiftLines());
    data.work = marked;
    data.tasks = tasks;
    if(!await persistDebounced(SAVE_DELAY,{undoable:false})){ formerShiftsRefused = true; return; }
    for(const date of new Set(tasks.slice(former.length).map(task=>task.date))) rerenderTaskViews(date);
}
// The planning reads the hours written in the tasks, and changes them where they are written.
const plannedTasks = {
    read:dates=>scheduleTasks(data.tasks,data.work || {},dates),
    // Without hours, the mention leaves the task. Returns what went wrong, if anything.
    async write({id,name,date},time){
        const task = initialSynced && data.tasks.find(item=>item.id === id);
        if(!task || task.name !== name || task.date !== date) return t('Modification sur un autre appareil. Rouvre le formulaire.');
        const next = writeTime(name,time), day = time?.date ?? date;
        if(!next){ await deleteTaskDirect(task); return ''; }
        if(findTaskNameConflict(next,day,day === date ? task.parentId : undefined,task)) return t('Cette tâche existe déjà dans cette liste.');
        task.name = next;
        if(day !== date){
            for(const item of selectedTaskGroup(tasksForDate(date),new Set([id]))) Object.assign(item,{date:day,rolloverFromId:null,rolloverRootId:null});
            delete task.parentId;
            rerenderTaskViews(day);
        }
        rerenderTaskViews(date);
        return await persistDebounced() ? '' : t('Impossible d’enregistrer. Rouvre le formulaire pour réessayer.');
    }
};
let scheduleWeek = true;
const workUI = createWorkUI({
    tasks:plannedTasks,
    onDate:(key,week)=>{
        scheduleWeek = week;
        focusedDateKey = key;
        nameDayArrows();
        syncDayNavigationState();
    },
    syncModeToggleVisual,bindModeToggleSwipe,
    t,locale,today:()=>formatDateKey(new Date()),id:makeTaskId,notify:showToast,
    read:()=>data.work || {},
    prayers:date=>{
        if(!preferences.prayer.on) return [];
        const times = prayerTimes(date,preferences.prayer);
        return prayerNames.map(name=>({name:t(prayerLabels[name]),minutes:times[name]}));
    },
    preferences,savePreference,workScope,workFilter,sharePay,expandSchedule,placeWorkFilter,vertical:()=>phoneViewport.matches,
    write:async work=>{
        if(!initialSynced) return false;
        // The shift and its task leave together: one save, one undo.
        const former = data.tasks;
        const tasks = followShifts(former,data.work || {},work,shiftLines());
        data.work = markShifts(work);
        if(tasks !== former){
            const known = new Set(former), kept = new Set(tasks);
            data.tasks = tasks;
            const dates = [...tasks.filter(task=>!known.has(task)),...former.filter(task=>!kept.has(task))].map(task=>task.date);
            for(const date of new Set(dates)) rerenderTaskViews(date);
        }
        return persistDebounced();
    }
});

const menuReport = document.getElementById('menuReport');
menuReport.prepend(icon('download'));
menuReport.addEventListener('click',closeNavPanel);
const menuPlans = document.getElementById('menuPlans');
const menuStudio = document.getElementById('menuStudio');
const studioDialog = document.getElementById('studioDialog');
menuStudio.prepend(icon('studio'));
studioDialog.querySelector('header').prepend(icon('studio'));
studioDialog.querySelector('.close-button').onclick=()=>studioDialog.close();
dismissOutside(studioDialog);
menuStudio.onclick=()=>{
    closeNavPanel();
    const month = !dayPage.classList.contains('hidden') ? focusedDateKey?.slice(0,7)
        : expandedMonthKey ? formatDateKey(new Date(...expandedMonthKey.split('-').map(Number),1)).slice(0,7) : null;
    const frame=document.createElement('iframe');
    frame.title=t('Studio OBS');
    frame.src='./src/studio.html?month='+(month || formatDateKey(new Date()).slice(0,7));
    studioDialog.append(frame);
    studioDialog.onclose=()=>afterClose(()=>frame.remove());
    openPopup(studioDialog);
};
menuPlans.prepend(icon('calendar'));
menuPlans.onclick = ()=>{ closeNavPanel(); if(initialSynced) workUI.managePlans(); };
const menuPrayer = document.getElementById('menuPrayer');
const prayerToggle = document.getElementById('prayerToggle');
menuPrayer.prepend(icon('prayer'));
function savePrayer(value){
    savePreference('prayer',value);
    syncPrayer();
    workUI.refresh();
}
function syncPrayer(){
    prayerToggle.checked = preferences.prayer.on;
    menuPrayer.querySelector('small').textContent = preferences.prayer.place?.name || '';
}
async function openPrayer(){
    closeNavPanel();
    try {
        const {openPrayerSettings} = await import('./src/prayer-ui.mjs');
        openPrayerSettings({t,read:()=>preferences.prayer,save:savePrayer,today:()=>formatDateKey(new Date())});
    } catch { showToast(t('Recherche indisponible. Vérifie ta connexion.'),'error'); }
}
menuPrayer.onclick = openPrayer;
// Without a town there is nothing to show yet: the switch opens the search.
prayerToggle.onchange = ()=>{
    if(!preferences.prayer.place){ prayerToggle.checked = false; openPrayer(); return; }
    savePrayer({...preferences.prayer,on:prayerToggle.checked});
};
syncPrayer();
const menuJobs = document.getElementById('menuJobs');
menuJobs.prepend(icon('clock'));
menuJobs.onclick = ()=>{ closeNavPanel(); if(initialSynced) workUI.manageJobs(); };

const goalDialog = document.getElementById('goalDialog');
function refreshYearGoals(){
    yearGoalsUI.refresh();
    // The open report keeps its scroll; only its presentation needs new figures.
    for(const config of [monthConfig,yearConfig]){
        if(!config.root.classList.contains('hidden')) refreshYearStats(config);
    }
}
async function writeYearGoals(year,list,focusId,action){
    if(list.some(note=>note.text.trim().length > 200)) throw new RangeError(t('Un objectif tient en 200 caractères.'));
    const goals = applyGoalPatch(data.yearGoals || {},goalPatch(data.yearGoals,year,list));
    if(!validYearGoals(goals)) return false;
    data.yearGoals = goals;
    if(!await persistDebounced()) return false;
    refreshNotes(year,focusId,action);
    refreshYearGoals();
    return true;
}
function checkYearGoal(id,button){
    const goal = data.yearGoals?.[id];
    if(!goal || !initialSynced) return;
    data.yearGoals = {...data.yearGoals,[id]:{...goal,done:!goal.done}};
    refreshYearGoals();
    markChange(button,!goal.done);
    persistDebounced(GROUPED_DELAY);
}
// Browsing the years never moves the day you came from.
let goalsReturn = null;
function leaveYearGoals(){
    if(mobileDayMode !== 'goals') return false;
    if(goalsReturn) focusedDateKey = goalsReturn;
    return true;
}
function openYearGoals(year,replace=false){
    for(const {root,closeBtn} of [monthConfig,yearConfig]) if(!root.classList.contains('hidden')) closeBtn.click();
    const today = formatDateKey(new Date());
    const day = focusedDateKey || today;
    const key = [day,today].find(date=>date.slice(0,4) === year) || (isValidDateKey(year+day.slice(4)) ? year+day.slice(4) : today);
    const calendar = (!replace && dayPage.classList.contains('hidden')) || !!history.state?.returnToCalendar;
    if(mobileDayMode !== 'goals') goalsReturn = focusedDateKey;
    mobileDayMode = 'goals';
    showDayPage(key,replace,false,calendar);
}
const yearGoalsUI = createYearGoalsUI({
    t,read:() => data.yearGoals || {},setContent:setTaskButtonContent,setTitle:setTaskTitle,
    check:checkYearGoal,open:openYearGoals
});
const goalUI = createGoalUI({
    dialog:goalDialog, translate:t, monthName:monthNameLong,
    today:()=>formatDateKey(new Date()),
    todayMonth:() => formatDateKey(new Date()).slice(0,7),
    monthLabel,
    readPlans:() => data.monthlyGoals,
    readHabits:() => data.habits,
    progress:month => recapStats(month).goal.rows,
    rates:month => new Map(recapStats(month).rows.map(row=>[row.habit.id,row])),
    validations:habit => Object.values(data.completions).filter(day=>Object.hasOwn(day,habit.name)).length,
    eraseHabit:async habit => {
        if(!initialSynced || !data.habits.some(item=>item.id === habit.id)) return false;
        clearHabitSelection();
        data.habits = data.habits.filter(item=>item.id !== habit.id);
        const completions = {};
        for(const [date,day] of Object.entries(data.completions)){
            const {[habit.name]:gone,...left} = day;
            if(Object.keys(left).length) completions[date] = left;
        }
        data.completions = completions;
        if(data.monthlyGoals) data.monthlyGoals = forgetHabit(data.monthlyGoals,habit);
        clearAllCaches();
        if(!await persistDebounced()) return false;
        renderVisibleDataAfterFullChange();
        showToast(t('Habitude supprimée. La flèche retour permet encore d’annuler.'));
        return true;
    },
    yearTrophies:() => yearTrophies(data.yearGoals),
    hideYearTrophy:async (id,hidden) => {
        const goal = data.yearGoals?.[id];
        if(!goal) return false;
        const {trophy,...rest} = goal;
        data.yearGoals = {...data.yearGoals,[id]:hidden ? {...rest,trophy:false} : rest};
        return persistDebounced();
    },
    enabled:() => preferences.modes.includes('habits'),
    createId:makeTaskId,
    savePlan:async (month,plan,previous,additions=[]) => {
        if(!equal(data.monthlyGoals?.[month],previous)){
            showToast(t('Les objectifs ont changé sur un autre appareil. Rouvre le formulaire.'),'error');
            return false;
        }
        if(additions.length){
            const habits = data.habits.slice();
            for(const item of additions){
                const known = findHabitNameConflict(item.name);
                if(known){
                    if(known.id !== item.id || (known.deletedAt ?? null) !== item.resumeAt) return false;
                    const resumed = resumeHabit(known,item);
                    if(!resumed) return false;
                    habits[habits.indexOf(known)] = resumed;
                } else {
                    if(Object.hasOwn(item,'resumeAt')) return false;
                    habits.push(normalizeHabitRecord(item));
                }
            }
            data.habits = habits;
            clearAllCaches();
        }
        data.monthlyGoals = { ...data.monthlyGoals,[month]:plan };
        const saved = await persistDebounced();
        repaintGoals(true);
        if(additions.length && !homePage.classList.contains('hidden')) refreshRenderedDayCells();
        return saved;
    }
});
goalDialog.addEventListener('close', () => {
    if(goalDialog.returnValue === 'saved' && initialSynced && (currentUser || localPreviewMode)) goalUI.maybePrompt();
});
document.getElementById('menuGoals').onclick = () => { closeNavPanel(); if(initialSynced) goalUI.start(!dayPage.classList.contains('hidden') ? focusedDateKey?.slice(0,7) : expandedMonthKey ? formatDateKey(new Date(...expandedMonthKey.split('-').map(Number),1)).slice(0,7) : null); };
document.getElementById('menuYearGoals').onclick = () => { closeNavPanel(); if(initialSynced) openYearGoals(String(new Date().getFullYear())); };
document.getElementById('menuAchievements').onclick = () => { closeNavPanel(); if(initialSynced) goalUI.achievements(); };

function repaintGoals(animate=false){
    clearHabitSelection();
    if(!dayPage.classList.contains('hidden') && mobileDayMode === 'habits' && focusedDateKey){
        const update = () => populateHabits(focusedDateKey,dayHabitsList);
        if(animate) animateOrder(dayHabitsList,update);
        else update();
    }
    if(homePage.classList.contains('hidden')) markHomeRenderDirty();
    else if(expandedMonthMode === 'habits') refreshExpandedHomeMonth();
    refreshOpenSummaries();
}

// Firebase codes in the words of the user.
function friendlyAuthError(code) {
    switch (code) {
        case 'auth/invalid-email':
            return t('Email invalide.');
        case 'auth/missing-password':
        case 'auth/invalid-credential':
        case 'auth/wrong-password':
            return t('Email ou mot de passe incorrect.');
        case 'auth/user-not-found':
            return t('Aucun compte trouvé avec cet email.');
        case 'auth/email-already-in-use':
            return t('Cet email est déjà utilisé.');
        case 'auth/weak-password':
            return t('Mot de passe trop faible (6 caractères minimum).');
        default:
            return t('Une erreur est survenue. Réessaie.');
    }
}

let authSubmitBusy = false;

// The sign-in button and Enter in its fields.
authForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (authSubmitBusy) return;
    delete authErrorEl.dataset.success;
    authErrorEl.textContent = "";

    const email = authEmail.value.trim();
    const pass  = authPass.value;

    if (!email || !pass) {
        authErrorEl.textContent = t("Entre ton email et ton mot de passe.");
        return;
    }

    authSubmitBusy = true;
    const authSubmitLabel = authSubmit.textContent;
    authSubmit.disabled = true;
    authSubmit.textContent = t('Connexion…');
    authCreate.disabled = true;
    try {
        await signInWithEmailAndPassword(auth, email, pass);
    } catch (err) {
        console.error("login error:", err);
        authErrorEl.textContent = friendlyAuthError(err.code);
    } finally {
        authSubmitBusy = false;
        authSubmit.disabled = false;
        authSubmit.textContent = authSubmitLabel;
        authCreate.disabled = false;
    }
});

authCreate.onclick = async () => {
    delete authErrorEl.dataset.success;
    authErrorEl.textContent = "";

    const email = authEmail.value.trim();
    const pass  = authPass.value;

    if (!email || !pass) {
        authErrorEl.textContent = t("Choisis un email et un mot de passe (6+ caractères).");
        return;
    }

    try {
        await createUserWithEmailAndPassword(auth, email, pass);
        // The new account is signed in: openAccount() takes over.
    } catch (err) {
        console.error("signup error:", err);
        authErrorEl.textContent = friendlyAuthError(err.code);
    }
};

forgotPassword.onclick = async () => {
    delete authErrorEl.dataset.success;
    authErrorEl.textContent = "";

    const email = authEmail.value.trim();
    if (!email) {
        authErrorEl.textContent = t("Entre d'abord ton email, puis reclique.");
        return;
    }

    try {
        await sendPasswordResetEmail(auth, email);
        authErrorEl.dataset.success = "";
        authErrorEl.textContent = t("Email de réinitialisation envoyé.");
    } catch (err) {
        console.error("reset error:", err);
        authErrorEl.textContent = friendlyAuthError(err.code);
    }
};

function setAuthedUI(authed){
    const local = authed ? extractLocalPart(currentUser?.email || auth?.currentUser?.email || '') : '';
    userNamePart.textContent = local || '—';
    userBadge.classList.toggle('hidden',!local);
    burgerBtn?.classList.toggle('hidden',!authed);
    hideAppForAuth(!authed);
    if(authed){
        hideAuthModal();
        return;
    }
    syncNotice.hidden = true;
    clearTaskSelection();
    showAuthModal();
    closeNavPanel();
}

function clearRealtimeSubscription(){
    snapshotGeneration++;
    clearTimeout(snapshotRetryTimer);
    snapshotRetryTimer = null;
    if(unsubSnap){
        try { unsubSnap(); } catch(error){}
        unsubSnap = null;
    }
}

function scheduleRealtimeReconnect(error){
    clearTimeout(snapshotRetryTimer);
    const delay = retryDelay(error, snapshotRetryAttempt++);
    snapshotRetryTimer = window.setTimeout(() => {
        snapshotRetryTimer = null;
        ensureRealtimeSubscription();
    }, delay);
}

function receiveSyncedView(value){
    const next = normalizeData(value);
    const tasksChanged = !equal(data.tasks, next.tasks);
    const habitsChanged = !equal(data.habits, next.habits);
    const checksChanged = !equal(data.completions, next.completions);
    const colorsChanged = !equal(data.dayColors, next.dayColors);
    const goalsChanged = !equal(data.monthlyGoals, next.monthlyGoals);
    const monthlyChanged = !equal(data.monthlyNotes,next.monthlyNotes);
    const notesChanged = monthlyChanged || !equal(data.temporaryNotes,next.temporaryNotes) || !equal(data.permanentNotes,next.permanentNotes);
    const workChanged = !equal(data.work,next.work);
    const changed = workChanged || notesChanged || tasksChanged || habitsChanged || checksChanged || colorsChanged || goalsChanged || !equal(data.yearGoals,next.yearGoals) || !equal(data.episodes,next.episodes) || !equal(data.taskRolloverSkips, next.taskRolloverSkips);
    if(initialSynced && !changed){ data._rev = next._rev; updateUndoButton(); return; }
    if(initialSynced && !habitsChanged && !colorsChanged){
        const previous = data;
        const dates = tasksChanged ? reconcileTaskDays(next) : [];
        next.habits = data.habits;
        if(!tasksChanged) next.tasks = data.tasks;
        data = next;
        updateUndoButton();
        if(checksChanged) refreshSyncedChecks(previous.completions);
        if(dates.length){
            endTaskDrag();
            if(taskSelection) refreshTaskSelection();
            for(const date of dates) rerenderTaskViews(date);
        }
        // Editing another notebook on a different device must not interrupt
        // a selection or gesture in this one.
        if(notesChanged) for(const panel of document.querySelectorAll('.month-notes')){
            const key = panel.dataset.month;
            if(!equal(readNotes(key,previous),readNotes(key))) panel.updateNotes();
        }
        if(!equal(previous.yearGoals,next.yearGoals)){
            const panel = dayHabitsList.querySelector('.goal-notes');
            const year = panel?.dataset.month;
            const outline = source=>goalNotes(source.yearGoals,year).map(({done,...note})=>note);
            if(panel && !equal(outline(previous),outline(next))) panel.updateNotes();
        }
        if(workChanged) workUI.refresh();
        if(goalsChanged) repaintGoals();
        else if(monthlyChanged || dates.length || !equal(previous.yearGoals,next.yearGoals)) refreshOpenSummaries();
        return;
    }
    data = next;
    updateUndoButton();
    if(!initialSynced || habitsChanged || checksChanged) clearAllCaches();
    if(!initialSynced){
        initialSynced = true;
        markHomeRenderDirty();
        router();
        prepareCalendar();
        prepareReport();
        queueMicrotask(startPrompts);
    } else {
        renderVisibleDataAfterFullChange();
    }
}

// Keep the mounted controls, scroll position and current gesture when only
// completion values change. Use the same coalesced refresh as a local click.
function refreshSyncedChecks(previous){
    const habits=new Map(data.habits.map(h=>[h.name,h]));
    const current=data.completions;
    for(const date of new Set([...Object.keys(previous),...Object.keys(current)])){
        const before=previous[date] || {}, after=current[date] || {};
        if(equal(before,after)) continue;
        for(const name of new Set([...Object.keys(before),...Object.keys(after)])){
            if(before[name]===after[name] || !habits.has(name)) continue;
            clearHabitCaches(name);
            scheduleHabitRefresh(habits.get(name),date);
        }
        updateDayCell(date);
    }
}

function reconcileTaskDays(next){
    const previousDays = tasksByDate(data.tasks);
    const nextDays = tasksByDate(next.tasks);
    const changedDates = [];
    const unchangedTasks = new Map();
    for(const date of new Set([...previousDays.keys(), ...nextDays.keys()])){
        const previous = previousDays.get(date);
        if(equal(previous, nextDays.get(date))){
            // Existing controls close over these task objects until the day rerenders.
            previous.forEach(task => unchangedTasks.set(task.id, task));
        } else changedDates.push(date);
    }
    next.tasks = next.tasks.map(task => unchangedTasks.get(task.id) || task);
    return changedDates;
}

// The last account opened on this device. Its verified copy is shown at once and
// edits are journalled; nothing is sent before Firebase has confirmed the session.
const LAST_ACCOUNT = 'hbtrk:account';
function rememberAccount(user){
    try {
        if(user) localStorage.setItem(LAST_ACCOUNT,JSON.stringify({uid:user.uid,email:extractLocalPart(user.email || '')}));
        else localStorage.removeItem(LAST_ACCOUNT);
    } catch { /* The next start simply waits for the server. */ }
}
// Signing out while Firebase cannot be loaded: its session is dropped from this device.
function forgetSession(){
    rememberAccount(null);
    try { for(const key of Object.keys(localStorage)) if(key.startsWith('firebase:authUser:')) localStorage.removeItem(key); } catch {}
    location.reload();
}
function openLocalCopy(){
    try {
        const account = JSON.parse(localStorage.getItem(LAST_ACCOUNT) || 'null');
        if(!account?.uid || !localStorage.getItem('hbtrk:sync:v3:'+encodeURIComponent(account.uid)+':cache-v4')) return;
        currentUser = account;
        setAuthedUI(true);
        setSyncStatus(navigator.onLine ? 'loading' : 'offline');
        syncClient = createSyncClient(account.uid,null);
        updateUndoButton();
    } catch(error){
        console.error('local copy',error);
        resetScheduledPersistence();
        currentUser = null;
    }
}
// Until the server answers, the copy stays usable and the connection is tried again
// after 1, 2, 4… up to 30 seconds, and at once when the page or the network comes back.
let connectTimer = null, connectAttempt = 0, connecting = false;
async function reconnectFirebase(){
    clearTimeout(connectTimer);
    if(localPreviewMode || docRef || connecting || document.hidden || !navigator.onLine) return;
    connecting = true;
    try {
        if(!auth) await initFirebaseAll();
        else if(auth.currentUser) await openAccount(auth.currentUser);
    } catch(error){ connectionFailed(error); }
    finally { connecting = false; }
}
function connectionFailed(error){
    console.error('connection error',error);
    if(syncClient) syncClient.failRead(error);
    else setSyncStatus(navigator.onLine ? 'error' : 'offline');
    clearTimeout(connectTimer);
    connectTimer = setTimeout(()=>{
        // Some browsers remember that a module failed until the page is loaded again.
        if(!auth && connectAttempt > 3 && releaseReady() && reloadOnce()) return;
        reconnectFirebase();
    },retryDelay(error,connectAttempt++));
}
function reloadOnce(){
    try {
        if(Date.now()-Number(sessionStorage.getItem('hbtrk:reconnect')) < 600000) return false;
        sessionStorage.setItem('hbtrk:reconnect',Date.now());
    } catch { return false; }
    location.reload();
    return true;
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) reconnectFirebase(); });

function createSyncClient(uid, send, storage = window.localStorage){
    return new SyncClient({
        uid, storage, send, normalize:normalizeData, online:() => localPreviewMode || navigator.onLine,
        onView:receiveSyncedView,
        onStatus:(state, error) => {
            if(error instanceof Error) console.error('sync error', error);
            setSyncStatus(state, error ? syncErrorMessage(error) : '');
            if(state === 'saved' || state === 'conflict') queueMicrotask(addFormerShifts);
        },
        onConflict:conflicts => {
            setSyncStatus('conflict');
            if(conflicts.some(change => change.reason === 'writer-downgrade')){
                showToast(t('Ancienne version détectée. Exporte la copie précédente via « À vérifier ».'),'error');
                return;
            }
            if(conflicts.some(change => change.reason === 'notes-omitted')){
                showToast(t('Ancienne version détectée. Exporte la copie locale de tes notes via « À vérifier ».'),'error');
                return;
            }
            const placement = conflicts.find(change => change.table === 'tasks' && change.field === 'parentId');
            const reasons = {
                'task-missing':'Une tâche sélectionnée a été supprimée sur un autre appareil.',
                'task-parent-changed':'Une tâche sélectionnée a déjà été déplacée sous une autre tâche.',
                'task-parent-missing':'La tâche parente a été supprimée sur un autre appareil.',
                'task-parent-invalid':'La tâche parente a changé de jour ou est devenue une sous-tâche.'
            };
            const detail = conflicts.some(change=>change.reason==='calendar-full')
                ? t('Stockage presque plein. Exporte une sauvegarde avant de libérer de la place.')
                : t(reasons[placement?.reason] || 'Une modification concurrente a été détectée.');
            showToast(detail+' '+t('Clique sur « À vérifier » pour exporter le conflit.'), 'error');
        }
    });
}

async function initializeSyncDocument(target, legacy){
    return initializeDocument({ run:callback => runTransaction(db, callback), target, legacy,
        marker:doc(db, 'users', currentUser.uid, 'data', 'sync-v3-migration'), normalize:normalizeData });
}

function applyRealtimeSnapshot(snap){
    if(!syncClient) return;
    if(snap.metadata.fromCache || snap.metadata.hasPendingWrites){
        // Our own verified cache/outbox handles offline use. Never seed or
        // overwrite anything from an unconfirmed Firestore cache snapshot.
        syncClient.status();
        return;
    }
    if(!snap.exists()){
        if(initialSynced){
            syncClient.failRead(new Error('sync-document-missing'));
        }
        return;
    }
    const value = snap.data();
    if(!supportsDocument(value)){
        syncClient.failRead(new Error('unsupported-sync-version'));
        return;
    }
    syncClient.receive(value, true);
    schedulePersistenceFlush(0);
}

function ensureRealtimeSubscription(){
    // The first load may start hidden; later reconnections wait for the user.
    if(!currentUser || !docRef || unsubSnap || (document.hidden && initialSynced)) return;
    const subscribedRef = docRef;
    const generation = snapshotGeneration;
    const isCurrent = () => docRef === subscribedRef && generation === snapshotGeneration && syncClient;
    let initializing = false;
    const started = performance.now();
    let measured = false;
    unsubSnap = onSnapshot(subscribedRef, { includeMetadataChanges:true }, snap => {
        if(!isCurrent()) return;
        const confirmed = !snap.metadata.fromCache && !snap.metadata.hasPendingWrites;
        if(confirmed){
            snapshotRetryAttempt = 0;
            if(!measured && snap.exists()){
                performance.measure('hbtrk:firestore-first-server-snapshot', { start:started, end:performance.now() });
                measured = true;
            }
        }
        // The normal sign-in path is a single listener. Only a confirmed
        // missing document requires the migration transaction.
        if(confirmed && !snap.exists() && !initialSynced){
            if(initializing) return;
            initializing = true;
            const legacy = doc(db, 'users', currentUser.uid, 'data', 'fourpill');
            initializeSyncDocument(subscribedRef, legacy).then(value => {
                if(!isCurrent()) return;
                syncClient.receive(value, true);
                flushPersistence();
            }).catch(error => {
                if(!isCurrent()) return;
                syncClient.failRead(error);
                clearTimeout(snapshotRetryTimer);
                snapshotRetryTimer = setTimeout(() => {
                    clearRealtimeSubscription();
                    ensureRealtimeSubscription();
                }, 15000);
            });
            return;
        }
        try { applyRealtimeSnapshot(snap); }
        catch(error){ console.error('snapshot error', error); syncClient?.failRead(error); }
    }, error => {
        if(!isCurrent()) return;
        console.error('onSnapshot error', error);
        unsubSnap = null;
        syncClient?.failRead(error);
        scheduleRealtimeReconnect(error);
    });
}

async function initFirebaseAll(){
    await loadFirebaseSdk();
    app = initializeApp(firebaseConfig);
    // Returning sessions fetch Firestore in parallel with auth restoration.
    try {
        if(Object.keys(localStorage).some(key=>key.startsWith('hbtrk:sync:') && key.endsWith(':cache-v4'))){
            loadFirestore().catch(()=>{ /* The auth callback reports any load error. */ });
        }
    } catch { /* Storage access is checked again by the journal. */ }
    // HBTRK only signs in by email. getAuth() would also load the Google popup
    // frame at every start on Safari and phones. IndexedDB keeps older sessions.
    auth = initializeAuth(app,{persistence:[browserLocalPersistence,indexedDBLocalPersistence]});
    onAuthStateChanged(auth, openAccount);
}

let authEpoch = 0;
async function openAccount(user){
    const previousUserId = currentUser?.uid || null;
    const nextUserId = user?.uid || null;
    rememberAccount(user);
    if(previousUserId === nextUserId && currentUser && docRef){
        currentUser = user;
        ensureRealtimeSubscription();
        return;
    }
    const epoch=++authEpoch;
    // The copy of this device is already on screen, only the server is missing.
    const opened = previousUserId === nextUserId && Boolean(syncClient);
    if(!opened){
        clearRealtimeSubscription();
        resetScheduledPersistence();
        initialSynced = false;
        goalUI.reset();
        workUI.clearSelection();
        clearHabitSelection();
        notesUI.close();
        textDrafts.clear();
        preferredNoteDay = null;
        focusedDateKey = null;
        docRef = null;
        data = normalizeData({});
        clearAllCaches();
    }
    currentUser = user || null;
    if(!currentUser){ setAuthedUI(false); return; }
    if(!opened){
        setAuthedUI(true);
        setSyncStatus(navigator.onLine ? 'loading' : 'offline');
        showInitialSyncState();
    }
    const uid = currentUser.uid;
    try {
        await loadFirestore();
        if(epoch!==authEpoch) return;
        db ??= initializeFirestore(app,{localCache:memoryLocalCache()});
    } catch(error){
        if(epoch!==authEpoch) return;
        connectionFailed(error);
        if(!initialSynced) homePage.textContent=t('Connexion impossible. Recharge la page.');
        return;
    }
    const target = doc(db, 'users', uid, 'data', SYNC_DOCUMENT);
    docRef = target;
    connectAttempt = 0;
    try {
        const send = (batch,following) => commitBatch({
            run:callback => runTransaction(db, callback),
            target, receipt:doc(db, 'users', uid, 'data', 'sync-v3-' + batch.stream),
            batch, following, normalize:normalizeData, deleteField
        });
        if(opened) syncClient.send = send;
        else syncClient = createSyncClient(uid, send);
        updateUndoButton();
        ensureRealtimeSubscription();
    } catch(error){
        console.error('local journal unavailable', error);
        setSyncStatus('error', 'Le stockage local est indisponible. Aucune donnée serveur n’a été remplacée.');
        homePage.textContent = t('Impossible d’ouvrir le stockage local. Vérifie l’espace disponible puis recharge HBTRK.');
    }
}

async function showFirebaseDiagnostic(){
    headerEl.classList.add('hidden');
    homePage.classList.remove('hidden');
    const report = recapNode('section',undefined,'sync-placeholder frost-surface');
    const status = recapNode('p','Connexion à Firebase…');
    status.setAttribute('role','status');
    report.append(recapNode('h1','Diagnostic Firebase en lecture seule'),status);
    homePage.replaceChildren(report);
    try {
        await loadFirebaseSdk();
        const diagnosticApp = initializeApp(firebaseConfig);
        const diagnosticAuth = initializeAuth(diagnosticApp, { persistence:browserLocalPersistence });
        await diagnosticAuth.authStateReady();
        const user = diagnosticAuth.currentUser;
        if(!user){
            status.textContent = 'Une session HBTRK ouverte dans ce navigateur est nécessaire.';
            return;
        }
        await loadFirestore();
        const database = initializeFirestore(diagnosticApp, { localCache:memoryLocalCache() });
        const target = doc(database,'users',user.uid,'data',SYNC_DOCUMENT);
        const samples = [];
        for(let index = 0; index < 5; index++){
            status.textContent = `Lecture serveur ${index + 1} / 5…`;
            const start = performance.now();
            const snapshot = await getDocFromServer(target);
            if(!snapshot.exists()){
                status.textContent = 'Le document de suivi est absent.';
                return;
            }
            samples.push(Math.round(performance.now() - start));
        }
        const median = [...samples].sort((a,b) => a-b)[2];
        status.textContent = `Médiane ${median} ms · 5 lectures confirmées · ${samples.join(' / ')} ms`;
    } catch(error){
        status.textContent = `Lecture indisponible (${error?.code || 'connexion'}).`;
    }
}

// The sample account is served by the development server only: it is never published.
async function initLocalPreview(){
    const { previewData } = await import('./scripts/preview-data.mjs');
    localPreviewMode = true;
    data = normalizeData(previewData(formatDateKey(new Date()),isHabitActiveOn));
    clearAllCaches();
    setAuthedUI(true);
    userNamePart.textContent = 'Démo HBTRK';
    userBadge.classList.remove('hidden');
    menuLogout.disabled = true;
    menuLogout.querySelector('span').textContent = t('Aperçu local');
    setSyncStatus('local');
    markHomeRenderDirty();
    router();
    initialSynced = true;
    prepareCalendar();
    prepareReport();
    // In-memory adapter for preview only; production always uses transactions.
    let previewServer = { ...structuredClone(data), _rev:1 };
    const values = new Map();
    const storage = { get length(){return values.size;}, key:i => [...values.keys()][i],
        getItem:key => values.get(key) ?? null, setItem:(key,value) => values.set(key,value), removeItem:key => values.delete(key) };
    syncClient = createSyncClient('preview', async batch => {
        const { applyChanges } = await import('./src/sync-model.mjs');
        const result = applyChanges(previewServer, batch.changes);
        previewServer = { ...result.data, _rev:previewServer._rev + 1 };
        return { ...result, data:previewServer };
    }, storage);
    syncClient.receive(previewServer, true);
    updateUndoButton();
    queueMicrotask(startPrompts);
}

// Never reload under an editor, a selection or a gesture.
function releaseReady(){
    return !taskSelection && !habitSelection && !taskDrag && !syncClient?.inFlight &&
        !document.querySelector('.exporting, .is-scrubbing, dialog[open], [role="dialog"]:not(.hidden):not([hidden]):not([aria-hidden="true"]), .is-dragging, .note-tools:not([hidden]), .is-swipe-tracking') &&
        !document.activeElement?.matches('input, textarea, [contenteditable=true]');
}

// sw.js keeps one complete copy per release. Without a stamped release a new version
// could not be told from the old one, so nothing is kept (local server, manual upload).
function keepOffline(){
    const stamped = /^[a-f0-9]{40,64}$/i.test(document.documentElement.dataset.release);
    if(!navigator.serviceWorker) return;
    if(!stamped){ offlineCopy().then(registration=>registration?.unregister()).catch(()=>{}); return; }
    addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(error=>console.warn('offline copy',error)),{once:true});
}
const reached = (worker,...states)=>new Promise(resolve=>{
    const check = ()=>{ if([...states,'redundant'].includes(worker.state)) resolve(); };
    worker.addEventListener('statechange',check);
    check();
});
const within = (delay,promise)=>Promise.race([promise,new Promise(resolve=>setTimeout(resolve,delay))]).catch(()=>{});
const offlineCopy = async()=>navigator.serviceWorker?.getRegistration().catch(()=>null);
// Downloads the copy of the next release while the page goes on with its own.
// False keeps the page as it is: the next check tries again.
let failedInstalls = 0;
async function prepareRelease(){
    const registration = await offlineCopy();
    if(!registration) return;
    await within(20000,registration.update());
    const next = registration.installing;
    if(!next) return;
    await within(20000,reached(next,'installed','activated'));
    if(next.state !== 'redundant') return;
    if(++failedInstalls < 3) return false;
    // A copy that never installs must not hold back the site: back to the network.
    await registration.unregister();
}
// Only a few milliseconds: everything is already on the device.
async function takeRelease(){
    const next = (await offlineCopy())?.waiting;
    if(!next) return;
    next.postMessage('take-over');
    await within(1500,reached(next,'activated'));
}

(async function initApp(){
    if(new URLSearchParams(window.location.search).get('diagnostic') === 'firebase'){
        await showFirebaseDiagnostic();
        return;
    }
    const release = watchRelease({
        current:document.documentElement.dataset.release,
        ready:releaseReady,
        prepare:prepareRelease,
        reload:async () => {
            try {
                sessionStorage.setItem('hbtrk:resume',JSON.stringify({hash:location.hash,
                    mode:dayPage.classList.contains('hidden') ? expandedMonthMode : mobileDayMode,
                    month:expandedMonthKey, date:expandedMonthFocusDateKey}));
            } catch {}
            await takeRelease();
            location.reload();
        }
    });
    // Another tab has moved on to the next release: this one follows when it is free.
    if(navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange',()=>release.check());
    bindDevice();
    launched = runLaunch({
        mark:document.getElementById('launchMark'),
        calm:document.documentElement.dataset.motion === 'reduced',
        ready:() => !document.documentElement.classList.contains('opening') || authModal.classList.contains('flex'),
        target:() => headerEl.classList.contains('hidden') ? null : appTitle.querySelector('.brand-wordmark'),
        reveal:() => {
            if(dayPage.classList.contains('hidden')) return;
            slidePage(dayHabitsList,dayTitle,0,false,true);
            (phoneViewport.matches ? dock : deskBar).replay();
        }
    });
    // Warm up the same transform/opacity path as a real page entry, off the input path.
    const warm=()=>{
        if(reduced.matches || document.hidden) return;
        const sample=document.createElement('span');
        sample.style.cssText='position:fixed;top:0;left:0;pointer-events:none;width:1px;height:1px;background:var(--bg)';
        sample.setAttribute('aria-hidden','true');
        document.body.append(sample);
        enter(sample,1);
        setTimeout(()=>sample.remove(),300);
    };
    requestAnimationFrame(()=>window.requestIdleCallback ? requestIdleCallback(warm,{timeout:1500}) : setTimeout(warm,100));
    scheduleCalendarDateRefresh();
    const localPreview = ['127.0.0.1', 'localhost'].includes(window.location.hostname) && new URLSearchParams(window.location.search).has('preview');
    if(localPreview){
        await initLocalPreview();
        return;
    }
    keepOffline();
    openLocalCopy();
    connecting = true;
    try {
        await initFirebaseAll();
    } catch(error){
        connectionFailed(error);
        if(initialSynced) return;
        document.documentElement.classList.remove('opening');
        headerEl?.classList.remove('hidden');
        homePage?.classList.remove('hidden');
        const report = recapNode('div',undefined,'compact-empty');
        report.append(recapNode('strong',t('HBTRK ne peut pas démarrer.')),document.createElement('br'),t('Vérifie ta connexion internet puis recharge la page.'));
        homePage.replaceChildren(report);
    } finally { connecting = false; }
})();
