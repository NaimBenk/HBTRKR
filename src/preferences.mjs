export const preferenceKey = 'hbtrk:appearance';
export const languages = { fr:'fr-FR', en:'en-GB', ar:'ar', es:'es-ES' };
const translations = new Map([
    ['Habitudes','Habits','العادات','Hábitos'], ['Tâches','Tasks','المهام','Tareas'],
    ['Calendrier','Calendar','التقويم','Calendario'], ['Vue Jour','Day view','عرض اليوم','Vista diaria'],
    ['Menu','Menu','القائمة','Menú'], ['Apparence','Appearance','المظهر','Apariencia'],
    ['Clair','Light','فاتح','Claro'], ['Sombre','Dark','داكن','Oscuro'],
    ['Langue','Language','اللغة','Idioma'], ['Réussi','Done','تمّ','Hecho'],
    ['Raté','Missed','لم يتم','No hecho'], ['À faire','To do','للقيام به','Pendiente'],
    ['Fait','Done','تمّ','Hecho'], ['Non fait','Missed','لم يتم','No hecho'],
    ['Importer','Import','استيراد','Importar'], ['Exporter','Export','تصدير','Exportar'],
    ["Installer l’application",'Install app','تثبيت التطبيق','Instalar aplicación'],
    ['Soutenir HBTRK','Support HBTRK','ادعم HBTRK','Apoyar HBTRK'],
    ['Contactez-moi','Contact me','تواصل معي','Contáctame'], ['Se déconnecter','Sign out','تسجيل الخروج','Cerrar sesión'],
    ['Objectifs du mois','Monthly goals','أهداف الشهر','Objetivos del mes'],
    ['Réussites','Achievements','الإنجازات','Logros'], ['Fermer','Close','إغلاق','Cerrar'],
    ['Modifier','Edit','تعديل','Editar'],
    ['Ajouter des tâches','Add tasks','إضافة مهام','Añadir tareas'],
    ['Ajouter la liste','Add list','إضافة القائمة','Añadir lista'],
    ['Ajouter une habitude','Add a habit','إضافة عادة','Añadir hábito'],
    ['+ Habitude','+ Habit','+ عادة','+ Hábito'], ['+ Tâche','+ Task','+ مهمة','+ Tarea'],
    ['Aucune tâche prévue.','No tasks planned.','لا توجد مهام مخططة.','No hay tareas previstas.'],
    ['Aujourd’hui','Today','اليوم','Hoy'], ['Jour précédent','Previous day','اليوم السابق','Día anterior'],
    ['Jour suivant','Next day','اليوم التالي','Día siguiente'],
    ['Renommer','Rename','إعادة التسمية','Renombrar'],
    ['Dupliquer au lendemain','Duplicate to next day','نسخ إلى اليوم التالي','Duplicar al día siguiente'],
    ['Annuler','Cancel','إلغاء','Cancelar'], ['Enregistrer','Save','حفظ','Guardar'],
    ['Ajouter','Add','إضافة','Añadir'], ['Nom','Name','الاسم','Nombre'],
    ['Connexion','Sign in','تسجيل الدخول','Iniciar sesión'], ['Se connecter','Sign in','تسجيل الدخول','Iniciar sesión'],
    ['Créer un compte','Create an account','إنشاء حساب','Crear una cuenta'],
    ['Connecte-toi pour accéder à tes données.','Sign in to access your data.','سجّل الدخول للوصول إلى بياناتك.','Inicia sesión para acceder a tus datos.'],
    ['Mot de passe','Password','كلمة المرور','Contraseña'], ['Mot de passe oublié ?', 'Forgot your password?', 'نسيت كلمة المرور؟', '¿Olvidaste tu contraseña?'],
    ['Bilan mensuel','Monthly recap','ملخص الشهر','Resumen mensual'],
    ['Bilan annuel','Yearly recap','ملخص السنة','Resumen anual'],
    ['Télécharger PNG','Download PNG','تنزيل PNG','Descargar PNG'], ['Beau visuel','Presentation view','عرض تقديمي','Vista de presentación'],
    ['Vue normale','Standard view','العرض العادي','Vista normal'],
    ['Validations','Completions','المرات المكتملة','Cumplimientos'],
    ['Tâches terminées','Tasks done','المهام المكتملة','Tareas completadas'],
    ['Objectifs réussis','Goals met','الأهداف المحققة','Objetivos logrados'],
    ['À revoir','To review','للمراجعة','Por revisar'], ['Bilan des objectifs','Goal review','مراجعة الأهداف','Revisión de objetivos'],
    ['Poursuivre le mois suivant','Continue next month','المتابعة الشهر المقبل','Continuar el próximo mes'],
    ['Un objectif par ligne.','One goal per line.','هدف واحد في كل سطر.','Un objetivo por línea.'],
    ['Plus tard','Later','لاحقًا','Más tarde'], ['Aucun objectif','No goals','لا توجد أهداف','Sin objetivos'],
    ['Aucune réussite pour le moment.','No achievements yet.','لا توجد إنجازات بعد.','Aún no hay logros.'],
    ['Trois mois consécutifs réussis','Three successful months in a row','ثلاثة أشهر ناجحة متتالية','Tres meses consecutivos logrados'],
    ['Aucune habitude planifiée','No habits scheduled','لا توجد عادات مجدولة','No hay hábitos programados'],
    ['Comparaison avec les deux mois précédents','Compared with the previous two months','مقارنة بالشهرين السابقين','Comparación con los dos meses anteriores'],
    ['Record','Personal best','أفضل نتيجة','Récord'], ['Terminé','Completed','مكتمل','Completado'],
    ['Aperçu local','Local preview','معاينة محلية','Vista previa local'],
    ['Sauvegardé','Saved','تم الحفظ','Guardado'], ['Sauvegarde…','Saving…','جارٍ الحفظ…','Guardando…'],
    ['Connexion…','Connecting…','جارٍ الاتصال…','Conectando…'],
    ['Hors ligne','Offline','غير متصل','Sin conexión'], ['À vérifier','Needs review','يحتاج إلى مراجعة','Por revisar'],
    ['Erreur sync','Sync error','خطأ في المزامنة','Error de sincronización'],
    ['Annuler la dernière modification','Undo last change','التراجع عن آخر تعديل','Deshacer el último cambio'],
    ['Contenu du jour','Day content','محتوى اليوم','Contenido del día'],
    ['Contenu du mois','Month content','محتوى الشهر','Contenido del mes'],
    ['Calendrier annuel','Year calendar','التقويم السنوي','Calendario anual'],
    ['Actions sur la sélection','Selection actions','إجراءات التحديد','Acciones de selección'],
    ['Maintenir pour sélectionner','Hold to select','اضغط مطولًا للتحديد','Mantén pulsado para seleccionar'],
    ['Une tâche par ligne. « . » pour un titre, « - » pour une sous-tâche.','One task per line. “.” for a heading, “-” for a subtask.','مهمة واحدة في كل سطر. «.» للعنوان و«-» للمهمة الفرعية.','Una tarea por línea. «.» para un título y «-» para una subtarea.'],
    ['Une ligne vide crée une séparation.','An empty line adds a divider.','السطر الفارغ يضيف فاصلًا.','Una línea vacía añade un separador.'],
    ['Ajouter une tâche','Add a task','إضافة مهمة','Añadir tarea'],
    ['Changer la couleur','Change color','تغيير اللون','Cambiar color'],
    ['Gris de base','Default gray','رمادي افتراضي','Gris predeterminado'],
    ['Vert','Green','أخضر','Verde'], ['Rouge','Red','أحمر','Rojo'], ['Bleu','Blue','أزرق','Azul'],
    ['Violet','Purple','بنفسجي','Morado'], ['Orange','Orange','برتقالي','Naranja'], ['Gris','Gray','رمادي','Gris'],
    ['Voir le bilan','View recap','عرض الملخص','Ver resumen'],
    ['Développer','Expand','توسيع','Ampliar'], ['Renommer la tâche','Rename task','إعادة تسمية المهمة','Renombrar tarea'],
    ['Renommer le titre','Rename heading','إعادة تسمية العنوان','Renombrar encabezado'],
    ['Séparation','Divider','فاصل','Separador'], ['Titre','Heading','عنوان','Encabezado'],
    ['Liste de tâches','Task list','قائمة المهام','Lista de tareas'],
    ['Nom de la tâche','Task name','اسم المهمة','Nombre de la tarea'],
    ['Création…','Creating…','جارٍ الإنشاء…','Creando…'],
    ['PNG téléchargé avec succès.','PNG downloaded.','تم تنزيل PNG.','PNG descargado.'],
    ['Fréquence','Frequency','التكرار','Frecuencia'], ['Date de début','Start date','تاريخ البدء','Fecha de inicio'],
    ['Chaque semaine','Every week','كل أسبوع','Cada semana'], ['Chaque mois','Every month','كل شهر','Cada mes'],
    ['Réessayer','Retry','إعادة المحاولة','Reintentar'], ['Connexion à tes données','Connecting to your data','الاتصال ببياناتك','Conectando con tus datos'],
    ['Les objectifs ont changé sur un autre appareil. Rouvre le formulaire.','Goals changed on another device. Reopen this form.','تغيّرت الأهداف على جهاز آخر. أعد فتح النموذج.','Los objetivos cambiaron en otro dispositivo. Vuelve a abrir el formulario.'],
    ['Impossible d’enregistrer. Rouvre le formulaire pour réessayer.','Could not save. Reopen this form to try again.','تعذّر الحفظ. أعد فتح النموذج للمحاولة مجددًا.','No se pudo guardar. Vuelve a abrir el formulario para intentarlo de nuevo.'],
].map(([key,...values]) => [key,values]));

export function translate(key, language){
    return translations.get(key)?.[['en','ar','es'].indexOf(language)] || key;
}

export const colorPalettes = {
    green:{dark:['#174731','#e4ffec','#63c99a'],light:['#dbf5e5','#143c2b','#408363']},
    red:{dark:['#522627','#fff0f0','#e3898e'],light:['#fce4e5','#611e2d','#b45061']},
    blue:{dark:['#213c62','#e8f4ff','#7eade5'],light:['#e0eeff','#1c3761','#5078ad']},
    purple:{dark:['#44315f','#f4eaff','#b499dc'],light:['#efe5fb','#432661','#8761ae']},
    orange:{dark:['#523822','#fff0dc','#dba367'],light:['#fae9d8','#623411','#ad7445']},
    gray:{dark:['#384150','#f1f5fb','#a5b0c1'],light:['#e6ebf2','#283344','#68778c']}
};

export function readPreferences(storage){
    let value;
    try { value = JSON.parse(storage.getItem(preferenceKey)); } catch {}
    return {
        theme:value?.theme === 'light' ? 'light' : 'dark',
        language:Object.hasOwn(languages,value?.language) ? value.language : 'fr',
        success:Object.hasOwn(colorPalettes,value?.success) ? value.success : 'green',
        missed:Object.hasOwn(colorPalettes,value?.missed) ? value.missed : 'red'
    };
}
