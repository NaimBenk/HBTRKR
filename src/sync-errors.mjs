// Keep infrastructure failures distinct from an empty calendar or local quota.
export function syncErrorMessage(error){
    const code = String(error?.code || error?.message || '');
    if(code === 'permission-denied' || code.endsWith('/permission-denied')){
        return 'Le serveur refuse l’accès à tes données. Tes changements restent sur cet appareil. Vérifie les règles Firestore puis réessaie.';
    }
    if(code === 'unauthenticated' || code.endsWith('/unauthenticated')){
        return 'La session Firebase a expiré. Reconnecte-toi au même compte ; les changements locaux en attente sont conservés.';
    }
    if(code === 'sync-document-missing'){
        return 'Le document de synchronisation est introuvable sur le serveur. La copie locale est conservée : ne réimporte pas une sauvegarde pour contourner cette erreur.';
    }
    if(code === 'unsupported-sync-version') return 'Cette version des données nécessite une mise à jour de HBTRK. Recharge la page sans effacer les données du site.';
    if(code === 'resource-exhausted' || code.endsWith('/resource-exhausted')){
        return 'Le quota Firebase du jour est atteint. Tes changements restent sur cet appareil et partiront automatiquement après la remise à zéro du quota.';
    }
    if(code === 'invalid-argument' || code.endsWith('/invalid-argument')){
        return 'Le serveur refuse cette modification, sans doute parce que le calendrier est trop volumineux. Tout reste sur cet appareil : archive tes anciennes tâches depuis Options → Stockage estimé.';
    }
    if(typeof error === 'string') return error;
    return 'Le serveur est temporairement inaccessible. Les changements locaux sont conservés et l’envoi sera retenté automatiquement.';
}

// Retrying every 30 seconds against an exhausted quota or refused rules only
// burns more operations. Those states need minutes, a network blip seconds.
export function retryDelay(error, attempt){
    const code = String(error?.code || error?.message || '').split('/').at(-1);
    if(['resource-exhausted','permission-denied','unauthenticated','invalid-argument','failed-precondition','not-found','out-of-range','sync-document-missing','unsupported-sync-version'].includes(code)) return Math.min(900000, 60000 * 2 ** Math.min(attempt,4));
    return Math.min(30000, 1000 * 2 ** Math.min(attempt,5));
}
