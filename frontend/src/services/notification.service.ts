import { Injectable } from '@angular/core';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { VAPID_KEY } from '../environments/environment';
import { isPushConfigured } from './push-config';
import { MessagePopupsService, toPopupText } from '../shared/components/message-popups/message-popups.service';

@Injectable({
    providedIn: 'root'
})
export class NotificationService {

    /** Off until the Firebase values are filled in; nothing below runs then. */
    private enabled = isPushConfigured();
    private listening = false;

    constructor(private popups: MessagePopupsService) { }

    async requestPermission() {
        if (!this.enabled) return;

        const permission = await Notification.requestPermission();

        if (permission === 'granted') {

            // Register the worker relative to the app's base address, so it is
            // found both at '/' locally and under '/tech-lab/' on GitHub Pages.
            // (Firebase's default looks only at the site root.) The scope is the
            // one Firebase uses by default, so it never replaces the Web Push
            // page's own worker (sw-push.js), which owns scope '/'.
            const serviceWorkerRegistration = await navigator.serviceWorker.register(
                'firebase-messaging-sw.js',
                { scope: 'firebase-cloud-messaging-push-scope' },
            );

            const token = await getToken(getMessaging(), {
                vapidKey: VAPID_KEY.key,
                serviceWorkerRegistration,
            });

            console.log('FCM Token:', token);
        }
    }


    listenForegroundMessages() {
        // The Dev Guide page calls this each time it opens. Listening twice
        // would show every message twice, so only the first call subscribes.
        if (!this.enabled || this.listening) return;
        this.listening = true;

        onMessage(getMessaging(), payload => this.popups.show(toPopupText(payload)));
    }
}
